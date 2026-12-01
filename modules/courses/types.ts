export type CourseLevel = "BASIC_INTERMEDIATE" | "ADVANCED";

export type CoursePricingType = "FREE" | "PAID";

export type EnrollmentStatus = "PENDING" | "APPROVED" | "REJECTED";

export const COURSE_LEVEL_LABELS: Record<CourseLevel, string> = {
  BASIC_INTERMEDIATE: "Nível Básico ao Intermediário",
  ADVANCED: "Nível Avançado",
};

export const COURSE_PRICING_LABELS: Record<CoursePricingType, string> = {
  FREE: "Grátis",
  PAID: "Pago",
};

export const ENROLLMENT_STATUS_LABELS: Record<EnrollmentStatus, string> = {
  PENDING: "Pendente",
  APPROVED: "Aprovada",
  REJECTED: "Recusada",
};

export interface EnrollmentCounts {
  total: number;
  pending: number;
  approved: number;
  rejected: number;
}

export interface CourseDTO {
  id: string;
  slug: string;
  name: string;
  description: string;
  level: CourseLevel;
  levelLabel: string;
  technologies: string[];
  pricingType: CoursePricingType;
  price: number;
  discount: number;
  finalPrice: number;
  location: string;
  modality: string;
  schedule: string;
  classDays: string[];
  classStartTime: string | null;
  classEndTime: string | null;
  startDate: string | null;
  endDate: string | null;
  duration: string | null;
  totalHours: number | null;
  hoursPerDay: number | null;
  calculatedDays: number | null;
  maxStudents: number | null;
  imageUrl: string | null;
  published: boolean;
  enrollmentCounts: EnrollmentCounts;
  createdAt: string;
  updatedAt: string;
}

export interface PublicCourseDTO {
  id: string;
  slug: string;
  name: string;
  description: string;
  level: CourseLevel;
  levelLabel: string;
  technologies: string[];
  pricingType: CoursePricingType;
  price: number;
  discount: number;
  finalPrice: number;
  location: string;
  modality: string;
  schedule: string;
  classDays: string[];
  classStartTime: string | null;
  classEndTime: string | null;
  startDate: string | null;
  endDate: string | null;
  duration: string | null;
  totalHours: number | null;
  hoursPerDay: number | null;
  calculatedDays: number | null;
  maxStudents: number | null;
  spotsRemaining: number | null;
  imageUrl: string | null;
  createdAt: string;
}

export interface CourseEnrollmentDTO {
  id: string;
  courseId: string;
  studentName: string;
  studentEmail: string;
  studentPhone: string | null;
  notes: string | null;
  status: EnrollmentStatus;
  reviewedAt: string | null;
  reviewMessage: string | null;
  proofUrl: string | null;
  hasProof: boolean;
  proofKind: "image" | "pdf" | null;
  createdAt: string;
  updatedAt: string;
}

export interface CourseWithEnrollmentsDTO extends CourseDTO {
  enrollments: CourseEnrollmentDTO[];
}

export interface GroupedCourses<T> {
  BASIC_INTERMEDIATE: T[];
  ADVANCED: T[];
}

export interface CreateCourseInput {
  slug?: string;
  name: string;
  description: string;
  level: CourseLevel;
  technologies: string[];
  pricingType: CoursePricingType;
  price: number;
  discount: number;
  location: string;
  modality?: string;
  schedule: string;
  classDays?: string[];
  classStartTime?: string | null;
  classEndTime?: string | null;
  startDate?: string | null;
  endDate?: string | null;
  duration?: string | null;
  totalHours?: number | null;
  hoursPerDay?: number | null;
  maxStudents?: number | null;
  imageUrl?: string | null;
  published?: boolean;
}

export type UpdateCourseInput = Partial<CreateCourseInput>;

export interface CreateEnrollmentInput {
  studentName: string;
  studentEmail: string;
  studentPhone?: string | null;
  notes?: string | null;
  proofUrl?: string | null;
}

// ---- Payment Methods ----

export type PaymentMethodType = "EXPRESS" | "UNITEL_MONEY" | "IBAN";

export const PAYMENT_METHOD_LABELS: Record<PaymentMethodType, string> = {
  EXPRESS: "Express",
  UNITEL_MONEY: "Unitel Money",
  IBAN: "IBAN",
};

export interface PaymentMethodDTO {
  id: string;
  type: PaymentMethodType;
  label: string;
  phone: string | null;
  iban: string | null;
  holderName: string | null;
  active: boolean;
  position: number;
  createdAt: string;
  updatedAt: string;
}

export interface PublicPaymentMethodDTO {
  id: string;
  type: PaymentMethodType;
  label: string;
  phone: string | null;
  iban: string | null;
  holderName: string | null;
}

export interface UpsertPaymentMethodInput {
  type: PaymentMethodType;
  label: string;
  phone?: string | null;
  iban?: string | null;
  holderName?: string | null;
  active?: boolean;
  position?: number;
}
