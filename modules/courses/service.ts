import { createHash } from "node:crypto";
import { persistPublicFile } from "@/lib/cloudinary";
import { prisma } from "@/lib/prisma";
import { detectProofMime, MAX_PROOF_FILE_BYTES } from "./proofs";
import { coursesRepository, mapEnrollmentToDTO } from "./repository";
import {
  buildWhatsAppLink,
  notifyEnrollmentCreated,
  notifyEnrollmentReviewed,
} from "./notifications";
import {
  COURSE_LEVEL_LABELS,
  CourseDTO,
  CourseEnrollmentDTO,
  CourseLevel,
  CoursePricingType,
  CourseWithEnrollmentsDTO,
  EnrollmentStatus,
  GroupedCourses,
  PaymentMethodDTO,
  PublicCourseDTO,
  PublicPaymentMethodDTO,
  UpsertPaymentMethodInput,
} from "./types";
import {
  assertEnrollmentStatus,
  CourseValidationError,
  validateCreateCourseInput,
  validateEnrollmentInput,
  validatePaymentMethodInput,
  validateUpdateCourseInput,
} from "./validators";

export function groupCoursesByLevel<T extends { level: CourseLevel }>(
  courses: T[]
): GroupedCourses<T> {
  return {
    BASIC_INTERMEDIATE: courses.filter(
      (c) => c.level === "BASIC_INTERMEDIATE"
    ),
    ADVANCED: courses.filter((c) => c.level === "ADVANCED"),
  };
}

type PublicEnrollmentResult = {
  enrollment: CourseEnrollmentDTO;
  whatsappUrl: string | null;
  trackingUrl: string | null;
};

const IDEMPOTENCY_PENDING_TTL_MS = 15 * 60 * 1000;

function isPublicEnrollmentResult(
  value: unknown
): value is PublicEnrollmentResult {
  if (typeof value !== "object" || value === null) return false;
  const result = value as Record<string, unknown>;
  if (
    (result.whatsappUrl !== null && typeof result.whatsappUrl !== "string") ||
    (result.trackingUrl !== null && typeof result.trackingUrl !== "string") ||
    typeof result.enrollment !== "object" ||
    result.enrollment === null
  ) {
    return false;
  }
  const enrollment = result.enrollment as Record<string, unknown>;
  return (
    typeof enrollment.id === "string" &&
    typeof enrollment.courseId === "string" &&
    typeof enrollment.status === "string" &&
    typeof enrollment.createdAt === "string"
  );
}

async function reserveEnrollmentIdempotency(
  key: string,
  scopeKey: string,
  requestHash: string
): Promise<{ owner: true } | { owner: false; result: PublicEnrollmentResult }> {
  for (let attempt = 0; attempt < 3; attempt += 1) {
    const now = new Date();
    const inserted = await prisma.$queryRaw<Array<{ key: string }>>`
      INSERT INTO "IdempotencyRecord"
        ("key", "scopeKey", "requestHash", "createdAt", "updatedAt")
      VALUES (${key}, ${scopeKey}, ${requestHash}, ${now}, ${now})
      ON CONFLICT DO NOTHING
      RETURNING "key"
    `;
    if (inserted.length > 0) return { owner: true };

    const existing = await prisma.idempotencyRecord.findFirst({
      where: { OR: [{ key }, { scopeKey }] },
    });
    if (!existing) continue;

    if (!existing.responseJson) {
      const staleBefore = new Date(now.getTime() - IDEMPOTENCY_PENDING_TTL_MS);
      if (existing.updatedAt < staleBefore) {
        await prisma.idempotencyRecord.deleteMany({
          where: {
            key: existing.key,
            requestHash: existing.requestHash,
            responseJson: null,
            updatedAt: { lt: staleBefore },
          },
        });
        continue;
      }

      if (existing.requestHash !== requestHash) {
        throw new CourseValidationError(
          "Esta inscrição ainda está a ser processada. Tente novamente em instantes.",
          409
        );
      }

      throw new CourseValidationError(
        "Esta inscrição já está a ser processada. Tente novamente em instantes.",
        409
      );
    }

    const cached: unknown = JSON.parse(existing.responseJson);
    if (!isPublicEnrollmentResult(cached)) {
      throw new Error("Stored enrollment idempotency response is invalid.");
    }

    const enrollment = await prisma.courseEnrollment.findUnique({
      where: { id: cached.enrollment.id },
      select: { id: true },
    });
    if (!enrollment) {
      await prisma.idempotencyRecord.deleteMany({
        where: {
          key: existing.key,
          requestHash: existing.requestHash,
          responseJson: existing.responseJson,
        },
      });
      continue;
    }

    if (existing.requestHash !== requestHash) {
      throw new CourseValidationError(
        "Esta chave de idempotência já foi usada com dados diferentes. Gere uma chave nova para esta inscrição.",
        409
      );
    }

    return { owner: false, result: cached };
  }

  throw new CourseValidationError(
    "Não foi possível iniciar a inscrição. Tente novamente.",
    409
  );
}

async function persistEnrollmentProof(
  proofUrl: string | null
): Promise<string | null> {
  if (!proofUrl) return null;
  if (!proofUrl.startsWith("data:")) return proofUrl;

  const maxDataUriLength = Math.ceil(MAX_PROOF_FILE_BYTES / 3) * 4 + 64;
  const match = /^data:([^;]+);base64,([a-z0-9+/=]+)$/i.exec(proofUrl);
  if (!match || proofUrl.length > maxDataUriLength) {
    throw new CourseValidationError("O comprovativo enviado é inválido.");
  }

  const bytes = Buffer.from(match[2], "base64");
  const detectedMime = detectProofMime(bytes);
  const declaredMime =
    match[1].toLowerCase() === "image/jpg"
      ? "image/jpeg"
      : match[1].toLowerCase();
  if (
    bytes.length > MAX_PROOF_FILE_BYTES ||
    !detectedMime ||
    detectedMime !== declaredMime
  ) {
    throw new CourseValidationError(
      "Formato de comprovativo inválido. Envie PNG, JPG, WEBP ou PDF."
    );
  }

  try {
    const result = await persistPublicFile(
      bytes,
      detectedMime,
      "portfolio/proofs"
    );
    return result.url;
  } catch (error) {
    const message = (error as Error).message;
    if (message === "CLOUDINARY_INCOMPLETE" || message === "CLOUDINARY_REQUIRED") {
      if (process.env.VERCEL) {
        throw new CourseValidationError(
          "Não foi possível guardar o comprovativo. Configure o Cloudinary neste ambiente.",
          503
        );
      }
      return proofUrl;
    }
    console.error("Enrollment proof upload error:", error);
    throw new CourseValidationError(
      "Erro ao enviar o comprovativo de pagamento.",
      502
    );
  }
}

function buildTrackingUrl(
  enrollmentId: string,
  frontendOrigin?: string | null
): string | null {
  const configured = process.env.COURSES_FRONTEND_URL?.trim();
  const candidate =
    configured ||
    (frontendOrigin && /^https?:\/\/[^/\s]+$/i.test(frontendOrigin.trim())
      ? frontendOrigin.trim()
      : null);

  if (!candidate) return null;
  return `${candidate.replace(/\/+$/, "")}/acompanhar/${enrollmentId}`;
}

export const coursesService = {
  // ---- Admin operations ----
  async listAdminCourses(): Promise<{
    courses: CourseDTO[];
    grouped: GroupedCourses<CourseDTO>;
  }> {
    const courses = await coursesRepository.findAllAdmin();
    return {
      courses,
      grouped: groupCoursesByLevel(courses),
    };
  },

  async getAdminCourse(id: string): Promise<CourseWithEnrollmentsDTO> {
    const course = await coursesRepository.findByIdAdmin(id);
    if (!course) {
      throw new CourseValidationError("Formação não encontrada.", 404);
    }
    return course;
  },

  async getAdminEnrollment(courseId: string, enrollmentId: string) {
    const course = await this.getAdminCourse(courseId);
    const row = await coursesRepository.findEnrollmentById(enrollmentId);
    if (!row || row.courseId !== course.id) {
      throw new CourseValidationError("Inscrição não encontrada.", 404);
    }
    return {
      course,
      enrollment: mapEnrollmentToDTO(row),
    };
  },

  async getEnrollmentProof(enrollmentId: string): Promise<{
    redirectUrl?: string;
    bytes?: Buffer;
    mimeType?: string;
    filename: string;
    kind: "pdf" | "image";
  }> {
    const row = await coursesRepository.findEnrollmentById(enrollmentId);
    if (!row) {
      throw new CourseValidationError("Inscrição não encontrada.", 404);
    }

    const proofUrl =
      (row as { proofUrl?: string | null }).proofUrl?.trim() || null;
    if (!proofUrl) {
      throw new CourseValidationError("Nenhum comprovativo foi enviado.", 404);
    }

    const isPdf =
      proofUrl.startsWith("data:application/pdf") ||
      /\/raw\/upload\//i.test(proofUrl) ||
      /\.pdf(?:[?#]|$)/i.test(proofUrl);
    const kind = isPdf ? "pdf" : "image";
    const filename = `comprovativo-${row.id}.${isPdf ? "pdf" : "jpg"}`;

    if (proofUrl.startsWith("data:")) {
      const match =
        /^data:([^;]+);base64,([a-z0-9+/=\s]+)$/i.exec(proofUrl);
      if (!match) {
        throw new CourseValidationError("Comprovativo inválido.", 422);
      }
      return {
        bytes: Buffer.from(match[2].replace(/\s/g, ""), "base64"),
        mimeType: match[1],
        filename,
        kind,
      };
    }

    return { redirectUrl: proofUrl, filename, kind };
  },

  async replaceEnrollmentProof(
    enrollmentId: string,
    bytes: Buffer
  ): Promise<CourseEnrollmentDTO> {
    const existing = await coursesRepository.findEnrollmentById(enrollmentId);
    if (!existing) {
      throw new CourseValidationError("Inscrição não encontrada.", 404);
    }

    try {
      const result = await persistPublicFile(
        bytes,
        "application/pdf",
        "portfolio/proofs"
      );
      return await coursesRepository.updateEnrollmentProof(
        enrollmentId,
        result.url
      );
    } catch (error) {
      const message = (error as Error).message;
      if (message === "CLOUDINARY_INCOMPLETE" || message === "CLOUDINARY_REQUIRED") {
        throw new CourseValidationError(
          "Não foi possível guardar o comprovativo. Configure o Cloudinary neste ambiente.",
          503
        );
      }

      console.error("Enrollment proof replacement error:", error);
      throw new CourseValidationError(
        "Erro ao substituir o comprovativo de pagamento.",
        502
      );
    }
  },

  async createCourse(rawInput: Record<string, unknown>): Promise<CourseDTO> {
    const input = validateCreateCourseInput(rawInput);

    const existingSlug = await coursesRepository.findBySlug(input.slug ?? "");
    if (existingSlug) {
      throw new CourseValidationError(
        `Já existe uma formação com a slug "${input.slug}".`,
        409
      );
    }

    return coursesRepository.create(input);
  },

  async updateCourse(
    id: string,
    rawInput: Record<string, unknown>
  ): Promise<CourseDTO> {
    const existing = await coursesRepository.findRawById(id);
    if (!existing) {
      throw new CourseValidationError("Formação não encontrada.", 404);
    }

    const update = validateUpdateCourseInput(rawInput, {
      pricingType: existing.pricingType as CoursePricingType,
      price: Number(existing.price),
      discount: existing.discount,
    });

    const effectiveStart =
      update.startDate !== undefined
        ? update.startDate
        : existing.startDate?.toISOString() ?? null;
    const effectiveEnd =
      update.endDate !== undefined
        ? update.endDate
        : existing.endDate?.toISOString() ?? null;

    if (
      effectiveStart &&
      effectiveEnd &&
      new Date(effectiveEnd) < new Date(effectiveStart)
    ) {
      throw new CourseValidationError(
        "A data de término deve ser posterior à data de início."
      );
    }

    if (update.slug && update.slug !== existing.slug) {
      const slugConflict = await coursesRepository.findBySlug(update.slug);
      if (slugConflict && slugConflict.id !== id) {
        throw new CourseValidationError(
          `Já existe outra formação com a slug "${update.slug}".`,
          409
        );
      }
    }

    return coursesRepository.update(id, update);
  },

  async deleteCourse(id: string): Promise<void> {
    const existing = await coursesRepository.findRawById(id);
    if (!existing) {
      throw new CourseValidationError("Formação não encontrada.", 404);
    }
    await coursesRepository.delete(id);
  },

  async reviewEnrollment(
    enrollmentId: string,
    rawStatus: unknown,
    reviewMessage?: string | null
  ): Promise<CourseEnrollmentDTO> {
    const status: EnrollmentStatus = assertEnrollmentStatus(rawStatus);
    const existing = await coursesRepository.findEnrollmentById(enrollmentId);
    if (!existing) {
      throw new CourseValidationError("Inscrição não encontrada.", 404);
    }

    const course = await coursesRepository.findRawById(existing.courseId);

    if (status === "APPROVED" && existing.status !== "APPROVED") {
      if (course && course.maxStudents !== null) {
        const approvedCount = await coursesRepository.countApprovedEnrollments(
          existing.courseId
        );
        if (approvedCount >= course.maxStudents) {
          throw new CourseValidationError(
            "O limite máximo de vagas aprovadas para este curso já foi atingido.",
            409
          );
        }
      }
    }

    const updated = await coursesRepository.updateEnrollmentStatus(
      enrollmentId,
      status,
      reviewMessage
    );

    if (
      course &&
      status !== "PENDING" &&
      (status !== existing.status || Boolean(reviewMessage?.trim()))
    ) {
      const level = course.level as CourseLevel;
      const trackingUrl = buildTrackingUrl(updated.id);
      await notifyEnrollmentReviewed(
        {
          name: course.name,
          slug: course.slug,
          level,
          levelLabel: COURSE_LEVEL_LABELS[level],
          modality: course.modality,
          location: course.location,
          schedule: course.schedule,
          startDate: course.startDate ? course.startDate.toISOString() : null,
        },
        updated,
        reviewMessage ?? null,
        trackingUrl
      );
    }

    return updated;
  },

  // ---- Public API operations ----
  async listPublicCourses(levelParam?: string | null): Promise<{
    courses: PublicCourseDTO[];
    grouped: GroupedCourses<PublicCourseDTO>;
    paymentMethods: PublicPaymentMethodDTO[];
  }> {
    let level: CourseLevel | undefined;
    if (levelParam) {
      if (levelParam !== "BASIC_INTERMEDIATE" && levelParam !== "ADVANCED") {
        throw new CourseValidationError(
          "Parâmetro 'level' inválido. Use 'BASIC_INTERMEDIATE' ou 'ADVANCED'."
        );
      }
      level = levelParam;
    }

    const [courses, paymentMethods] = await Promise.all([
      coursesRepository.findAllPublic(level),
      coursesRepository.findActivePaymentMethods(),
    ]);
    return {
      courses,
      grouped: groupCoursesByLevel(courses),
      paymentMethods,
    };
  },

  async getPublicCourse(idOrSlug: string): Promise<PublicCourseDTO> {
    const course = await coursesRepository.findPublicByIdOrSlug(idOrSlug);
    if (!course) {
      throw new CourseValidationError("Formação não encontrada.", 404);
    }
    return course;
  },

  async createPublicEnrollment(
    courseIdOrSlug: string,
    rawInput: Record<string, unknown>,
    frontendOrigin?: string | null,
    rawIdempotencyKey?: string | null
  ): Promise<PublicEnrollmentResult> {
    const course = await coursesRepository.findPublicByIdOrSlug(courseIdOrSlug);
    if (!course) {
      throw new CourseValidationError(
        "Formação não encontrada ou indisponível para inscrição.",
        404
      );
    }

    const input = validateEnrollmentInput(rawInput);
    const suppliedKey = rawIdempotencyKey?.trim();
    if (
      suppliedKey &&
      (suppliedKey.length > 128 || !/^[\x21-\x7e]+$/.test(suppliedKey))
    ) {
      throw new CourseValidationError(
        "O cabeçalho Idempotency-Key deve ter até 128 caracteres ASCII.",
        400
      );
    }

    const keyMaterial = `${course.id}:${input.studentEmail}:${suppliedKey || ""}`;
    const key = createHash("sha256")
      .update(`public-course-enrollment:${keyMaterial}`)
      .digest("hex");
    const scopeKey = createHash("sha256")
      .update(`public-course-enrollment:${course.id}:${input.studentEmail}`)
      .digest("hex");
    const requestHash = createHash("sha256")
      .update(
        JSON.stringify({
          courseId: course.id,
          input,
          frontendOrigin: frontendOrigin ?? null,
        })
      )
      .digest("hex");
    const reservation = await reserveEnrollmentIdempotency(
      key,
      scopeKey,
      requestHash
    );
    if (!reservation.owner) return reservation.result;

    let responseStored = false;
    try {
      if (course.spotsRemaining !== null && course.spotsRemaining <= 0) {
        throw new CourseValidationError(
          "As vagas para esta formação estão esgotadas.",
          409
        );
      }

      const existing = await coursesRepository.findEnrollmentByCourseAndEmail(
        course.id,
        input.studentEmail
      );
      if (existing) {
        throw new CourseValidationError(
          "Já existe uma inscrição registrada com este e-mail para esta formação.",
          409
        );
      }

      const paymentMethods = await coursesRepository.findActivePaymentMethods();
      const configuredWhatsApp =
        process.env.COURSES_WHATSAPP_NUMBER?.trim() ||
        process.env.WHATSAPP_NUMBER?.trim() ||
        paymentMethods.find((m) => Boolean(m.phone))?.phone ||
        null;

      input.proofUrl = await persistEnrollmentProof(input.proofUrl ?? null);
      const result = await prisma.$transaction(async (transaction) => {
        const created = await coursesRepository.createEnrollment(
          course.id,
          input,
          transaction
        );
        const trackingUrl = buildTrackingUrl(created.id, frontendOrigin);

        const waMessage = [
          `Olá! Acabei de me inscrever na formação *${course.name}* (${course.modality}).`,
          `ID da Inscrição: ${created.id}`,
          `Nome: ${created.studentName}`,
          `E-mail: ${created.studentEmail}`,
          created.studentPhone ? `Telefone: ${created.studentPhone}` : null,
          created.hasProof
            ? created.proofUrl
              ? `Comprovativo: ${created.proofUrl}`
              : "Comprovativo: enviado"
            : null,
          trackingUrl ? `Acompanhar inscrição: ${trackingUrl}` : null,
        ]
          .filter(Boolean)
          .join("\n");

        const result = {
          enrollment: created,
          whatsappUrl: buildWhatsAppLink(configuredWhatsApp, waMessage),
          trackingUrl,
        };

        await transaction.idempotencyRecord.update({
          where: { key },
          data: { responseJson: JSON.stringify(result) },
        });

        return result;
      });
      responseStored = true;

      await notifyEnrollmentCreated(
        course,
        result.enrollment,
        process.env.COURSES_ADMIN_NOTIFY_EMAIL || null,
        result.trackingUrl
      );

      return result;
    } catch (error) {
      if (!responseStored) {
        await prisma.idempotencyRecord.deleteMany({
          where: { key, requestHash, responseJson: null },
        });
      }
      throw error;
    }
  },

  async getPublicEnrollment(id: string) {
    const data = await coursesRepository.findEnrollmentWithCourseById(id);
    if (!data) {
      throw new CourseValidationError("Inscrição não encontrada.", 404);
    }
    return data;
  },

  // ---- Payment Methods ----

  async listPaymentMethods(): Promise<PaymentMethodDTO[]> {
    return coursesRepository.findAllPaymentMethods();
  },

  async listPublicPaymentMethods(): Promise<PublicPaymentMethodDTO[]> {
    return coursesRepository.findActivePaymentMethods();
  },

  async upsertPaymentMethod(
    rawInput: Record<string, unknown>
  ): Promise<PaymentMethodDTO> {
    const input: UpsertPaymentMethodInput = validatePaymentMethodInput(rawInput);
    return coursesRepository.upsertPaymentMethod(input);
  },

  async deletePaymentMethod(id: string): Promise<void> {
    return coursesRepository.deletePaymentMethod(id);
  },
};
