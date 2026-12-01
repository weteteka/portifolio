import { prisma } from "@/lib/prisma";
import { DEFAULT_COURSE_IMAGE_URL } from "@/lib/media";
import { Course, CourseEnrollment, Prisma } from "@prisma/client";
import {
  COURSE_LEVEL_LABELS,
  CourseDTO,
  CourseEnrollmentDTO,
  CourseLevel,
  CoursePricingType,
  CourseWithEnrollmentsDTO,
  CreateCourseInput,
  CreateEnrollmentInput,
  EnrollmentCounts,
  EnrollmentStatus,
  PaymentMethodDTO,
  PaymentMethodType,
  PublicCourseDTO,
  PublicPaymentMethodDTO,
  UpdateCourseInput,
  UpsertPaymentMethodInput,
} from "./types";
import { calculateFinalPrice } from "./validators";

type CourseWithEnrollmentStatuses = Course & {
  enrollments: { status: string }[];
};

type CourseWithFullEnrollments = Course & {
  enrollments: CourseEnrollment[];
};

function computeCounts(statuses: { status: string }[]): EnrollmentCounts {
  const counts: EnrollmentCounts = {
    total: statuses.length,
    pending: 0,
    approved: 0,
    rejected: 0,
  };
  for (const item of statuses) {
    if (item.status === "PENDING") counts.pending += 1;
    else if (item.status === "APPROVED") counts.approved += 1;
    else if (item.status === "REJECTED") counts.rejected += 1;
  }
  return counts;
}

function computeCalculatedDays(
  totalHours: number | null,
  hoursPerDay: number | null
): number | null {
  if (!totalHours || !hoursPerDay || hoursPerDay <= 0) return null;
  return Math.ceil(totalHours / hoursPerDay);
}

function mapCourseToDTO(
  course: Course,
  counts: EnrollmentCounts
): CourseDTO {
  const level = course.level as CourseLevel;
  const pricingType = course.pricingType as CoursePricingType;
  const price = Number(course.price);

  return {
    id: course.id,
    slug: course.slug,
    name: course.name,
    description: course.description,
    level,
    levelLabel: COURSE_LEVEL_LABELS[level],
    technologies: course.technologies,
    pricingType,
    price,
    discount: course.discount,
    finalPrice: calculateFinalPrice(pricingType, price, course.discount),
    location: course.location,
    modality: course.modality,
    schedule: course.schedule,
    classDays: course.classDays ?? [],
    classStartTime: course.classStartTime ?? null,
    classEndTime: course.classEndTime ?? null,
    startDate: course.startDate ? course.startDate.toISOString() : null,
    endDate: course.endDate ? course.endDate.toISOString() : null,
    duration: course.duration,
    totalHours: course.totalHours ?? null,
    hoursPerDay: course.hoursPerDay ?? null,
    calculatedDays: computeCalculatedDays(
      course.totalHours ?? null,
      course.hoursPerDay ?? null
    ),
    maxStudents: course.maxStudents,
    imageUrl: course.imageUrl?.trim() || DEFAULT_COURSE_IMAGE_URL,
    published: course.published,
    enrollmentCounts: counts,
    createdAt: course.createdAt.toISOString(),
    updatedAt: course.updatedAt.toISOString(),
  };
}

function mapCourseToPublicDTO(
  course: CourseWithEnrollmentStatuses
): PublicCourseDTO {
  const level = course.level as CourseLevel;
  const pricingType = course.pricingType as CoursePricingType;
  const price = Number(course.price);
  const approvedCount = course.enrollments.filter(
    (e) => e.status === "APPROVED"
  ).length;

  const spotsRemaining =
    course.maxStudents !== null
      ? Math.max(0, course.maxStudents - approvedCount)
      : null;

  return {
    id: course.id,
    slug: course.slug,
    name: course.name,
    description: course.description,
    level,
    levelLabel: COURSE_LEVEL_LABELS[level],
    technologies: course.technologies,
    pricingType,
    price,
    discount: course.discount,
    finalPrice: calculateFinalPrice(pricingType, price, course.discount),
    location: course.location,
    modality: course.modality,
    schedule: course.schedule,
    classDays: course.classDays ?? [],
    classStartTime: course.classStartTime ?? null,
    classEndTime: course.classEndTime ?? null,
    startDate: course.startDate ? course.startDate.toISOString() : null,
    endDate: course.endDate ? course.endDate.toISOString() : null,
    duration: course.duration,
    totalHours: course.totalHours ?? null,
    hoursPerDay: course.hoursPerDay ?? null,
    calculatedDays: computeCalculatedDays(
      course.totalHours ?? null,
      course.hoursPerDay ?? null
    ),
    maxStudents: course.maxStudents,
    spotsRemaining,
    imageUrl: course.imageUrl?.trim() || DEFAULT_COURSE_IMAGE_URL,
    createdAt: course.createdAt.toISOString(),
  };
}

function resolveProofFields(rawProof: string | null | undefined): {
  proofUrl: string | null;
  hasProof: boolean;
  proofKind: "image" | "pdf" | null;
} {
  if (!rawProof) {
    return { proofUrl: null, hasProof: false, proofKind: null };
  }

  const isPdf =
    rawProof.startsWith("data:application/pdf") ||
    /\/raw\/upload\//i.test(rawProof) ||
    /\.pdf(?:[?#]|$)/i.test(rawProof);

  return {
    // Data URIs são demasiado grandes para o RSC/admin; o admin lê via /proof.
    proofUrl: rawProof.startsWith("data:") ? null : rawProof,
    hasProof: true,
    proofKind: isPdf ? "pdf" : "image",
  };
}

export function mapEnrollmentToDTO(
  enrollment: CourseEnrollment
): CourseEnrollmentDTO {
  const row = enrollment as CourseEnrollment & {
    proofUrl?: string | null;
    reviewMessage?: string | null;
  };
  const proof = resolveProofFields(row.proofUrl ?? null);

  return {
    id: enrollment.id,
    courseId: enrollment.courseId,
    studentName: enrollment.studentName,
    studentEmail: enrollment.studentEmail,
    studentPhone: enrollment.studentPhone,
    notes: enrollment.notes,
    status: enrollment.status as EnrollmentStatus,
    reviewedAt: enrollment.reviewedAt ? enrollment.reviewedAt.toISOString() : null,
    reviewMessage: row.reviewMessage ?? null,
    proofUrl: proof.proofUrl,
    hasProof: proof.hasProof,
    proofKind: proof.proofKind,
    createdAt: enrollment.createdAt.toISOString(),
    updatedAt: enrollment.updatedAt.toISOString(),
  };
}

export const coursesRepository = {
  async findAllAdmin(): Promise<CourseDTO[]> {
    const rows = await prisma.course.findMany({
      include: {
        enrollments: {
          select: { status: true },
        },
      },
      orderBy: [{ level: "asc" }, { createdAt: "desc" }],
    });

    return rows.map((row) =>
      mapCourseToDTO(row, computeCounts(row.enrollments))
    );
  },

  async findByIdAdmin(id: string): Promise<CourseWithEnrollmentsDTO | null> {
    const row: CourseWithFullEnrollments | null = await prisma.course.findUnique({
      where: { id },
      include: {
        enrollments: {
          orderBy: { createdAt: "desc" },
          omit: { proofUrl: true },
        },
      },
    });

    if (!row) return null;

    const counts = computeCounts(row.enrollments);
    return {
      ...mapCourseToDTO(row, counts),
      enrollments: row.enrollments.map(mapEnrollmentToDTO),
    };
  },

  async findRawById(id: string): Promise<Course | null> {
    return prisma.course.findUnique({ where: { id } });
  },

  async findBySlug(slug: string): Promise<Course | null> {
    return prisma.course.findUnique({ where: { slug } });
  },

  async create(input: CreateCourseInput): Promise<CourseDTO> {
    const created = await prisma.course.create({
      data: {
        slug: input.slug ?? "",
        name: input.name,
        description: input.description,
        level: input.level,
        technologies: input.technologies,
        pricingType: input.pricingType,
        price: new Prisma.Decimal(input.price),
        discount: input.discount,
        location: input.location,
        modality: input.modality ?? "Online",
        schedule: input.schedule,
        classDays: input.classDays ?? [],
        classStartTime: input.classStartTime ?? null,
        classEndTime: input.classEndTime ?? null,
        startDate: input.startDate ? new Date(input.startDate) : null,
        endDate: input.endDate ? new Date(input.endDate) : null,
        duration: input.duration ?? null,
        totalHours: input.totalHours ?? null,
        hoursPerDay: input.hoursPerDay ?? null,
        maxStudents: input.maxStudents ?? null,
        imageUrl: input.imageUrl ?? null,
        published: input.published ?? true,
      },
    });

    return mapCourseToDTO(created, {
      total: 0,
      pending: 0,
      approved: 0,
      rejected: 0,
    });
  },

  async update(id: string, input: UpdateCourseInput): Promise<CourseDTO> {
    const data: Prisma.CourseUpdateInput = {};

    if (input.slug !== undefined) data.slug = input.slug;
    if (input.name !== undefined) data.name = input.name;
    if (input.description !== undefined) data.description = input.description;
    if (input.level !== undefined) data.level = input.level;
    if (input.technologies !== undefined) data.technologies = input.technologies;
    if (input.pricingType !== undefined) data.pricingType = input.pricingType;
    if (input.price !== undefined) data.price = new Prisma.Decimal(input.price);
    if (input.discount !== undefined) data.discount = input.discount;
    if (input.location !== undefined) data.location = input.location;
    if (input.modality !== undefined) data.modality = input.modality;
    if (input.schedule !== undefined) data.schedule = input.schedule;
    if (input.classDays !== undefined) data.classDays = input.classDays;
    if (input.classStartTime !== undefined) {
      data.classStartTime = input.classStartTime;
    }
    if (input.classEndTime !== undefined) {
      data.classEndTime = input.classEndTime;
    }
    if (input.startDate !== undefined) {
      data.startDate = input.startDate ? new Date(input.startDate) : null;
    }
    if (input.endDate !== undefined) {
      data.endDate = input.endDate ? new Date(input.endDate) : null;
    }
    if (input.duration !== undefined) data.duration = input.duration;
    if (input.totalHours !== undefined) data.totalHours = input.totalHours;
    if (input.hoursPerDay !== undefined) data.hoursPerDay = input.hoursPerDay;
    if (input.maxStudents !== undefined) data.maxStudents = input.maxStudents;
    if (input.imageUrl !== undefined) data.imageUrl = input.imageUrl;
    if (input.published !== undefined) data.published = input.published;

    const updated = await prisma.course.update({
      where: { id },
      data,
      include: {
        enrollments: {
          select: { status: true },
        },
      },
    });

    return mapCourseToDTO(updated, computeCounts(updated.enrollments));
  },

  async delete(id: string): Promise<void> {
    await prisma.course.delete({ where: { id } });
  },

  async findAllPublic(level?: CourseLevel): Promise<PublicCourseDTO[]> {
    const rows = await prisma.course.findMany({
      where: {
        published: true,
        ...(level ? { level } : {}),
      },
      include: {
        enrollments: {
          select: { status: true },
        },
      },
      orderBy: [{ level: "asc" }, { createdAt: "desc" }],
    });

    return rows.map(mapCourseToPublicDTO);
  },

  async findPublicByIdOrSlug(idOrSlug: string): Promise<PublicCourseDTO | null> {
    const row = await prisma.course.findFirst({
      where: {
        published: true,
        OR: [{ id: idOrSlug }, { slug: idOrSlug }],
      },
      include: {
        enrollments: {
          select: { status: true },
        },
      },
    });

    return row ? mapCourseToPublicDTO(row) : null;
  },

  async findEnrollmentById(id: string): Promise<CourseEnrollment | null> {
    return prisma.courseEnrollment.findUnique({ where: { id } });
  },

  async updateEnrollmentProof(
    id: string,
    proofUrl: string
  ): Promise<CourseEnrollmentDTO> {
    const updated = await prisma.courseEnrollment.update({
      where: { id },
      data: { proofUrl },
    });

    return mapEnrollmentToDTO(updated);
  },

  async findEnrollmentWithCourseById(id: string): Promise<{
    enrollment: CourseEnrollmentDTO;
    course: {
      id: string;
      slug: string;
      name: string;
      modality: string;
      location: string;
      schedule: string;
      startDate: string | null;
      endDate: string | null;
      pricingType: CoursePricingType;
      finalPrice: number;
    };
  } | null> {
    const row = await prisma.courseEnrollment.findUnique({
      where: { id },
      include: { course: true },
    });
    if (!row) return null;

    const pricingType = row.course.pricingType as CoursePricingType;
    const price = Number(row.course.price);

    return {
      enrollment: mapEnrollmentToDTO(row),
      course: {
        id: row.course.id,
        slug: row.course.slug,
        name: row.course.name,
        modality: row.course.modality,
        location: row.course.location,
        schedule: row.course.schedule,
        startDate: row.course.startDate ? row.course.startDate.toISOString() : null,
        endDate: row.course.endDate ? row.course.endDate.toISOString() : null,
        pricingType,
        finalPrice: calculateFinalPrice(pricingType, price, row.course.discount),
      },
    };
  },

  async findEnrollmentByCourseAndEmail(
    courseId: string,
    studentEmail: string
  ): Promise<CourseEnrollment | null> {
    return prisma.courseEnrollment.findUnique({
      where: {
        courseId_studentEmail: {
          courseId,
          studentEmail,
        },
      },
    });
  },

  async countApprovedEnrollments(courseId: string): Promise<number> {
    return prisma.courseEnrollment.count({
      where: {
        courseId,
        status: "APPROVED",
      },
    });
  },

  async createEnrollment(
    courseId: string,
    input: CreateEnrollmentInput,
    transaction: Prisma.TransactionClient
  ): Promise<CourseEnrollmentDTO> {
    const created = await transaction.courseEnrollment.create({
      data: {
        courseId,
        studentName: input.studentName,
        studentEmail: input.studentEmail,
        studentPhone: input.studentPhone ?? null,
        notes: input.notes ?? null,
        proofUrl: input.proofUrl ?? null,
        status: "PENDING",
      },
    });

    return mapEnrollmentToDTO(created);
  },

  async updateEnrollmentStatus(
    id: string,
    status: EnrollmentStatus,
    reviewMessage?: string | null
  ): Promise<CourseEnrollmentDTO> {
    const updated = await prisma.courseEnrollment.update({
      where: { id },
      data: {
        status,
        reviewedAt: status === "PENDING" ? null : new Date(),
        ...(reviewMessage !== undefined ? { reviewMessage } : {}),
      },
    });

    return mapEnrollmentToDTO(updated);
  },

  // ---- Payment Methods ----

  async findAllPaymentMethods(): Promise<PaymentMethodDTO[]> {
    const rows = await prisma.paymentMethod.findMany({
      orderBy: [{ position: "asc" }, { createdAt: "asc" }],
    });
    return rows.map((r) => ({
      id: r.id,
      type: r.type as PaymentMethodType,
      label: r.label,
      phone: r.phone ?? null,
      iban: r.iban ?? null,
      holderName: r.holderName ?? null,
      active: r.active,
      position: r.position,
      createdAt: r.createdAt.toISOString(),
      updatedAt: r.updatedAt.toISOString(),
    }));
  },

  async findActivePaymentMethods(): Promise<PublicPaymentMethodDTO[]> {
    const rows = await prisma.paymentMethod.findMany({
      where: { active: true },
      orderBy: [{ position: "asc" }, { createdAt: "asc" }],
    });
    return rows.map((r) => ({
      id: r.id,
      type: r.type as PaymentMethodType,
      label: r.label,
      phone: r.phone ?? null,
      iban: r.iban ?? null,
      holderName: r.holderName ?? null,
    }));
  },

  async upsertPaymentMethod(
    input: UpsertPaymentMethodInput
  ): Promise<PaymentMethodDTO> {
    const row = await prisma.paymentMethod.upsert({
      where: { type: input.type },
      update: {
        label: input.label,
        phone: input.phone ?? null,
        iban: input.iban ?? null,
        holderName: input.holderName ?? null,
        active: input.active ?? true,
        position: input.position ?? 0,
      },
      create: {
        type: input.type,
        label: input.label,
        phone: input.phone ?? null,
        iban: input.iban ?? null,
        holderName: input.holderName ?? null,
        active: input.active ?? true,
        position: input.position ?? 0,
      },
    });
    return {
      id: row.id,
      type: row.type as PaymentMethodType,
      label: row.label,
      phone: row.phone ?? null,
      iban: row.iban ?? null,
      holderName: row.holderName ?? null,
      active: row.active,
      position: row.position,
      createdAt: row.createdAt.toISOString(),
      updatedAt: row.updatedAt.toISOString(),
    };
  },

  async deletePaymentMethod(id: string): Promise<void> {
    await prisma.paymentMethod.delete({ where: { id } });
  },
};
