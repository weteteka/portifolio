import { persistPublicFile } from "@/lib/cloudinary";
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

async function persistEnrollmentProof(
  proofUrl: string | null
): Promise<string | null> {
  if (!proofUrl) return null;
  if (!proofUrl.startsWith("data:")) return proofUrl;

  const match = /^data:([^;]+);base64,([a-z0-9+/=\s]+)$/i.exec(proofUrl);
  if (!match) return proofUrl;

  try {
    const bytes = Buffer.from(match[2].replace(/\s/g, ""), "base64");
    const result = await persistPublicFile(
      bytes,
      match[1].toLowerCase(),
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
    frontendOrigin?: string | null
  ): Promise<{
    enrollment: CourseEnrollmentDTO;
    whatsappUrl: string | null;
    trackingUrl: string | null;
  }> {
    const course = await coursesRepository.findPublicByIdOrSlug(courseIdOrSlug);
    if (!course) {
      throw new CourseValidationError(
        "Formação não encontrada ou indisponível para inscrição.",
        404
      );
    }

    if (course.spotsRemaining !== null && course.spotsRemaining <= 0) {
      throw new CourseValidationError(
        "As vagas para esta formação estão esgotadas.",
        409
      );
    }

    const input = validateEnrollmentInput(rawInput);
    input.proofUrl = await persistEnrollmentProof(input.proofUrl ?? null);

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

    const created = await coursesRepository.createEnrollment(course.id, input);
    const trackingUrl = buildTrackingUrl(created.id, frontendOrigin);

    const [paymentMethods] = await Promise.all([
      coursesRepository.findActivePaymentMethods(),
      notifyEnrollmentCreated(
        course,
        created,
        process.env.COURSES_ADMIN_NOTIFY_EMAIL || null,
        trackingUrl
      ),
    ]);

    const configuredWhatsApp =
      process.env.COURSES_WHATSAPP_NUMBER?.trim() ||
      process.env.WHATSAPP_NUMBER?.trim() ||
      paymentMethods.find((m) => Boolean(m.phone))?.phone ||
      null;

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

    const whatsappUrl = buildWhatsAppLink(configuredWhatsApp, waMessage);

    return { enrollment: created, whatsappUrl, trackingUrl };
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
