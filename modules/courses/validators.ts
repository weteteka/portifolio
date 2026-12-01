import { PROOF_UPLOAD_FOLDERS } from "@/lib/cloudinary";
import {
  CourseLevel,
  CoursePricingType,
  CreateCourseInput,
  CreateEnrollmentInput,
  EnrollmentStatus,
  PaymentMethodType,
  UpdateCourseInput,
  UpsertPaymentMethodInput,
} from "./types";

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const SLUG_REGEX = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const TIME_REGEX = /^([01]\d|2[0-3]):[0-5]\d$/;

function parseOptionalTime(value: unknown, label: string): string | null {
  if (value === undefined || value === null || value === "") return null;
  if (typeof value !== "string" || !TIME_REGEX.test(value.trim())) {
    throw new CourseValidationError(`${label} inválida. Use o formato HH:MM.`);
  }
  return value.trim();
}

function parseOptionalPositiveNumber(value: unknown, label: string): number | null {
  if (value === undefined || value === null || value === "") return null;
  const parsed = Number(value);
  if (!Number.isFinite(parsed) || parsed <= 0) {
    throw new CourseValidationError(`${label} deve ser um número maior que zero.`);
  }
  return Math.round(parsed * 100) / 100;
}

function parseClassDays(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  return Array.from(
    new Set(
      value
        .map((item) => (typeof item === "string" ? item.trim() : ""))
        .filter(Boolean)
    )
  );
}

export class CourseValidationError extends Error {
  statusCode: number;

  constructor(message: string, statusCode = 400) {
    super(message);
    this.name = "CourseValidationError";
    this.statusCode = statusCode;
  }
}

export function normalizeSlug(raw: string): string {
  return raw
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9\s-]/g, "")
    .replace(/\s+/g, "-")
    .replace(/-+/g, "-")
    .replace(/^-|-$/g, "");
}

export function calculateFinalPrice(
  pricingType: CoursePricingType,
  price: number,
  discount: number
): number {
  if (pricingType === "FREE" || price <= 0) return 0;
  const clampedDiscount = Math.min(100, Math.max(0, discount));
  const rawFinal = price * (1 - clampedDiscount / 100);
  return Math.round(rawFinal * 100) / 100;
}

function parseOptionalDate(value: unknown, fieldLabel: string): string | null {
  if (value === undefined || value === null || value === "") return null;
  if (typeof value !== "string") {
    throw new CourseValidationError(`${fieldLabel} inválida.`);
  }
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) {
    throw new CourseValidationError(`${fieldLabel} inválida.`);
  }
  return date.toISOString();
}

function parseTechnologies(value: unknown): string[] {
  if (Array.isArray(value)) {
    return Array.from(
      new Set(
        value
          .map((item) => (typeof item === "string" ? item.trim() : ""))
          .filter(Boolean)
      )
    );
  }
  if (typeof value === "string") {
    return Array.from(
      new Set(
        value
          .split(",")
          .map((item) => item.trim())
          .filter(Boolean)
      )
    );
  }
  return [];
}

function assertLevel(value: unknown): CourseLevel {
  if (value === "BASIC_INTERMEDIATE" || value === "ADVANCED") {
    return value;
  }
  throw new CourseValidationError(
    "Nível inválido. Use 'BASIC_INTERMEDIATE' ou 'ADVANCED'."
  );
}

function assertPricingType(value: unknown): CoursePricingType {
  if (value === "FREE" || value === "PAID") {
    return value;
  }
  throw new CourseValidationError("Tipo inválido. Use 'FREE' ou 'PAID'.");
}

export function validateCreateCourseInput(raw: Record<string, unknown>): CreateCourseInput {
  const name = typeof raw.name === "string" ? raw.name.trim() : "";
  if (name.length < 2 || name.length > 140) {
    throw new CourseValidationError("O nome do curso deve ter entre 2 e 140 caracteres.");
  }

  const rawSlug = typeof raw.slug === "string" && raw.slug.trim() ? raw.slug : name;
  const slug = normalizeSlug(rawSlug);
  if (!slug || !SLUG_REGEX.test(slug) || slug.length > 140) {
    throw new CourseValidationError("Slug inválido. Use apenas letras minúsculas, números e hífens.");
  }

  const description = typeof raw.description === "string" ? raw.description.trim() : "";
  if (description.length < 5) {
    throw new CourseValidationError("Informe uma descrição para o curso (mínimo 5 caracteres).");
  }

  const level = assertLevel(raw.level ?? "BASIC_INTERMEDIATE");
  const pricingType = assertPricingType(raw.pricingType ?? "FREE");

  const parsedPrice = Number(raw.price ?? 0);
  if (Number.isNaN(parsedPrice) || parsedPrice < 0) {
    throw new CourseValidationError("O preço do curso não pode ser negativo.");
  }
  const price = pricingType === "FREE" ? 0 : Math.round(parsedPrice * 100) / 100;

  if (pricingType === "PAID" && price <= 0) {
    throw new CourseValidationError("Cursos pagos devem ter um preço maior que zero.");
  }

  const parsedDiscount = Number(raw.discount ?? 0);
  if (!Number.isFinite(parsedDiscount) || parsedDiscount < 0 || parsedDiscount > 100) {
    throw new CourseValidationError("O desconto deve estar entre 0% e 100%.");
  }
  const discount = pricingType === "FREE" ? 0 : Math.round(parsedDiscount);

  const technologies = parseTechnologies(raw.technologies);
  const location = typeof raw.location === "string" ? raw.location.trim() : "";
  if (location.length < 2) {
    throw new CourseValidationError("Informe o local do curso.");
  }

  const classDays = parseClassDays(raw.classDays);
  const classStartTime = parseOptionalTime(raw.classStartTime, "Hora de início da aula");
  const classEndTime = parseOptionalTime(raw.classEndTime, "Hora de fim da aula");
  if (classStartTime && classEndTime && classEndTime <= classStartTime) {
    throw new CourseValidationError("A hora de fim da aula deve ser posterior à hora de início.");
  }

  const totalHours = parseOptionalPositiveNumber(raw.totalHours, "Carga horária total");
  const hoursPerDay = parseOptionalPositiveNumber(raw.hoursPerDay, "Horas por dia");

  const rawSchedule = typeof raw.schedule === "string" ? raw.schedule.trim() : "";
  const autoSchedule =
    classDays.length > 0 && classStartTime && classEndTime
      ? `${classDays.join(", ")} • ${classStartTime} - ${classEndTime}`
      : "";
  const schedule = rawSchedule || autoSchedule;
  if (schedule.length < 2) {
    throw new CourseValidationError("Informe o horário / agenda do curso.");
  }

  const modality =
    typeof raw.modality === "string" && raw.modality.trim()
      ? raw.modality.trim()
      : "Online";

  const startDate = parseOptionalDate(raw.startDate, "Data de início");
  const endDate = parseOptionalDate(raw.endDate, "Data de término");
  if (startDate && endDate && new Date(endDate) < new Date(startDate)) {
    throw new CourseValidationError("A data de término deve ser posterior à data de início.");
  }

  let maxStudents: number | null = null;
  if (raw.maxStudents !== undefined && raw.maxStudents !== null && raw.maxStudents !== "") {
    const parsedMax = Number(raw.maxStudents);
    if (!Number.isInteger(parsedMax) || parsedMax < 1) {
      throw new CourseValidationError("O número máximo de vagas deve ser um inteiro positivo.");
    }
    maxStudents = parsedMax;
  }

  const duration =
    typeof raw.duration === "string" && raw.duration.trim() ? raw.duration.trim() : null;
  const imageUrl =
    typeof raw.imageUrl === "string" && raw.imageUrl.trim() ? raw.imageUrl.trim() : null;
  const published = typeof raw.published === "boolean" ? raw.published : true;

  return {
    slug,
    name,
    description,
    level,
    technologies,
    pricingType,
    price,
    discount,
    location,
    modality,
    schedule,
    classDays,
    classStartTime,
    classEndTime,
    startDate,
    endDate,
    duration,
    totalHours,
    hoursPerDay,
    maxStudents,
    imageUrl,
    published,
  };
}

export function validateUpdateCourseInput(
  raw: Record<string, unknown>,
  existing: { pricingType: CoursePricingType; price: number; discount: number }
): UpdateCourseInput {
  const update: UpdateCourseInput = {};

  if (raw.name !== undefined) {
    const name = typeof raw.name === "string" ? raw.name.trim() : "";
    if (name.length < 2 || name.length > 140) {
      throw new CourseValidationError("O nome do curso deve ter entre 2 e 140 caracteres.");
    }
    update.name = name;
  }

  if (raw.slug !== undefined) {
    const slug = normalizeSlug(typeof raw.slug === "string" ? raw.slug : "");
    if (!slug || !SLUG_REGEX.test(slug) || slug.length > 140) {
      throw new CourseValidationError("Slug inválido. Use apenas letras minúsculas, números e hífens.");
    }
    update.slug = slug;
  }

  if (raw.description !== undefined) {
    const description = typeof raw.description === "string" ? raw.description.trim() : "";
    if (description.length < 5) {
      throw new CourseValidationError("Informe uma descrição para o curso (mínimo 5 caracteres).");
    }
    update.description = description;
  }

  if (raw.level !== undefined) {
    update.level = assertLevel(raw.level);
  }

  if (raw.technologies !== undefined) {
    update.technologies = parseTechnologies(raw.technologies);
  }

  const nextPricingType =
    raw.pricingType !== undefined ? assertPricingType(raw.pricingType) : existing.pricingType;
  if (raw.pricingType !== undefined) {
    update.pricingType = nextPricingType;
  }

  const nextPrice =
    raw.price !== undefined ? Number(raw.price) : existing.price;
  if (Number.isNaN(nextPrice) || nextPrice < 0) {
    throw new CourseValidationError("O preço do curso não pode ser negativo.");
  }

  const nextDiscount =
    raw.discount !== undefined ? Number(raw.discount) : existing.discount;
  if (!Number.isFinite(nextDiscount) || nextDiscount < 0 || nextDiscount > 100) {
    throw new CourseValidationError("O desconto deve estar entre 0% e 100%.");
  }

  if (nextPricingType === "FREE") {
    update.price = 0;
    update.discount = 0;
  } else {
    if (nextPrice <= 0) {
      throw new CourseValidationError("Cursos pagos devem ter um preço maior que zero.");
    }
    if (raw.price !== undefined) update.price = Math.round(nextPrice * 100) / 100;
    if (raw.discount !== undefined) update.discount = Math.round(nextDiscount);
  }

  if (raw.location !== undefined) {
    const location = typeof raw.location === "string" ? raw.location.trim() : "";
    if (location.length < 2) {
      throw new CourseValidationError("Informe o local do curso.");
    }
    update.location = location;
  }

  if (raw.modality !== undefined) {
    update.modality =
      typeof raw.modality === "string" && raw.modality.trim()
        ? raw.modality.trim()
        : "Online";
  }

  if (raw.schedule !== undefined) {
    const schedule = typeof raw.schedule === "string" ? raw.schedule.trim() : "";
    if (schedule.length < 2) {
      throw new CourseValidationError("Informe o horário / agenda do curso.");
    }
    update.schedule = schedule;
  }

  if (raw.classDays !== undefined) {
    update.classDays = parseClassDays(raw.classDays);
  }

  if (raw.classStartTime !== undefined) {
    update.classStartTime = parseOptionalTime(raw.classStartTime, "Hora de início da aula");
  }

  if (raw.classEndTime !== undefined) {
    update.classEndTime = parseOptionalTime(raw.classEndTime, "Hora de fim da aula");
  }

  if (raw.totalHours !== undefined) {
    update.totalHours = parseOptionalPositiveNumber(raw.totalHours, "Carga horária total");
  }

  if (raw.hoursPerDay !== undefined) {
    update.hoursPerDay = parseOptionalPositiveNumber(raw.hoursPerDay, "Horas por dia");
  }

  if (raw.startDate !== undefined) {
    update.startDate = parseOptionalDate(raw.startDate, "Data de início");
  }

  if (raw.endDate !== undefined) {
    update.endDate = parseOptionalDate(raw.endDate, "Data de término");
  }

  if (raw.duration !== undefined) {
    update.duration =
      typeof raw.duration === "string" && raw.duration.trim() ? raw.duration.trim() : null;
  }

  if (raw.maxStudents !== undefined) {
    if (raw.maxStudents === null || raw.maxStudents === "") {
      update.maxStudents = null;
    } else {
      const parsedMax = Number(raw.maxStudents);
      if (!Number.isInteger(parsedMax) || parsedMax < 1) {
        throw new CourseValidationError("O número máximo de vagas deve ser um inteiro positivo.");
      }
      update.maxStudents = parsedMax;
    }
  }

  if (raw.imageUrl !== undefined) {
    update.imageUrl =
      typeof raw.imageUrl === "string" && raw.imageUrl.trim() ? raw.imageUrl.trim() : null;
  }

  if (raw.published !== undefined) {
    if (typeof raw.published !== "boolean") {
      throw new CourseValidationError("Campo 'published' deve ser booleano.");
    }
    update.published = raw.published;
  }

  return update;
}

export function validateEnrollmentInput(raw: Record<string, unknown>): CreateEnrollmentInput {
  const studentName =
    typeof raw.studentName === "string"
      ? raw.studentName.trim().replace(/\s+/g, " ")
      : "";
  if (studentName.length < 2 || studentName.length > 120) {
    throw new CourseValidationError("Informe o nome completo (entre 2 e 120 caracteres).");
  }

  const studentEmail =
    typeof raw.studentEmail === "string" ? raw.studentEmail.trim().toLowerCase() : "";
  if (!EMAIL_REGEX.test(studentEmail) || studentEmail.length > 254) {
    throw new CourseValidationError("Informe um e-mail válido.");
  }

  const studentPhone =
    typeof raw.studentPhone === "string" && raw.studentPhone.trim()
      ? raw.studentPhone.trim().slice(0, 40)
      : null;

  const notes =
    typeof raw.notes === "string" && raw.notes.trim()
      ? raw.notes.trim().slice(0, 1000)
      : null;

  const rawProof = Object.entries(raw).find(([key, value]) => {
    const normalizedKey = key.toLowerCase().replace(/[_-]/g, "");
    const isProofField =
      /^(?:proof|paymentproof|comprovativo|comprovante|receipt|recibo)(?:url|file)?$/.test(
        normalizedKey
      ) || normalizedKey === "file";

    return isProofField && typeof value === "string";
  })?.[1];

  let proofUrl: string | null = null;
  if (typeof rawProof === "string" && rawProof.trim()) {
    const trimmed = rawProof.trim();
    if (trimmed.length > 2000) {
      throw new CourseValidationError("URL do comprovativo inválida.");
    }

    const cloudName = process.env.CLOUDINARY_CLOUD_NAME?.trim();
    let url: URL;
    try {
      url = new URL(trimmed);
    } catch {
      throw new CourseValidationError(
        "URL do comprovativo inválida. Envie a URL segura retornada pelo Cloudinary."
      );
    }

    const segments = url.pathname.split("/").filter(Boolean);
    const resourceType = segments[1];
    const filename = segments[6] ?? "";
    const folder = segments.slice(4, 6).join("/");
    const isPdf = filename.toLowerCase().endsWith(".pdf");
    const validPublicId =
      /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}(?:\.(?:pdf|png|jpe?g|webp|gif))?$/i.test(
        filename
      );
    const validCloudinaryUrl =
      Boolean(cloudName) &&
      url.protocol === "https:" &&
      url.hostname === "res.cloudinary.com" &&
      !url.username &&
      !url.password &&
      !url.port &&
      !url.search &&
      !url.hash &&
      segments.length === 7 &&
      segments[0] === cloudName &&
      (resourceType === "image" || resourceType === "raw") &&
      segments[2] === "upload" &&
      /^v\d+$/.test(segments[3]) &&
      PROOF_UPLOAD_FOLDERS.some((allowedFolder) => allowedFolder === folder) &&
      validPublicId &&
      (isPdf ? resourceType === "raw" : resourceType === "image");

    if (!validCloudinaryUrl) {
      throw new CourseValidationError(
        "URL do comprovativo inválida. Use o URL retornado pelo upload assinado do Cloudinary."
      );
    }

    proofUrl = trimmed;
  }

  return {
    studentName,
    studentEmail,
    studentPhone,
    notes,
    proofUrl,
  };
}

export function assertEnrollmentStatus(value: unknown): EnrollmentStatus {
  if (value === "PENDING" || value === "APPROVED" || value === "REJECTED") {
    return value;
  }
  throw new CourseValidationError("Status inválido. Use 'PENDING', 'APPROVED' ou 'REJECTED'.");
}

// ---- Phone & IBAN validation ----

/** Normalizes Angola phone format 9xxxxxxxx (9 digits, starts with 9) */
export function validatePhone(raw: string): string {
  const digits = raw.replace(/\s/g, "");
  if (!/^9\d{8}$/.test(digits)) {
    throw new CourseValidationError(
      "Telefone inválido. Use o formato 9xx xxx xxx (começando em 9, 9 dígitos)."
    );
  }
  // Return formatted: 9xx xxx xxx
  return `${digits.slice(0, 3)} ${digits.slice(3, 6)} ${digits.slice(6)}`;
}

/** IBAN format: xxxx xxxx xxxx xxxx xxxx x (21 characters) */
export function validateIBAN(raw: string): string {
  const stripped = raw.replace(/\s/g, "").toUpperCase();
  if (!/^[A-Z0-9]{21}$/.test(stripped)) {
    throw new CourseValidationError(
      "IBAN inválido. Use o formato xxxx xxxx xxxx xxxx xxxx x (21 caracteres)."
    );
  }
  return stripped.replace(/(.{4})(?=.)/g, "$1 ").trim();
}

const PAYMENT_METHOD_TYPES: PaymentMethodType[] = [
  "EXPRESS",
  "UNITEL_MONEY",
  "IBAN",
];

export function validatePaymentMethodInput(
  raw: Record<string, unknown>
): UpsertPaymentMethodInput {
  const type = raw.type as string;
  if (!PAYMENT_METHOD_TYPES.includes(type as PaymentMethodType)) {
    throw new CourseValidationError(
      "Tipo de método de pagamento inválido. Use 'EXPRESS', 'UNITEL_MONEY' ou 'IBAN'."
    );
  }

  const label =
    typeof raw.label === "string" && raw.label.trim()
      ? raw.label.trim().slice(0, 100)
      : "";
  if (!label) {
    throw new CourseValidationError("O nome/label do método de pagamento é obrigatório.");
  }

  const result: UpsertPaymentMethodInput = {
    type: type as PaymentMethodType,
    label,
    active: raw.active === undefined ? true : Boolean(raw.active),
    position: typeof raw.position === "number" ? raw.position : 0,
  };

  if (type === "EXPRESS" || type === "UNITEL_MONEY") {
    if (!raw.phone || typeof raw.phone !== "string" || !raw.phone.trim()) {
      throw new CourseValidationError(
        `O número de telefone é obrigatório para ${type === "EXPRESS" ? "Express" : "Unitel Money"}.`
      );
    }
    result.phone = validatePhone(raw.phone.trim());
    result.iban = null;
    result.holderName = null;
  } else if (type === "IBAN") {
    if (!raw.iban || typeof raw.iban !== "string" || !raw.iban.trim()) {
      throw new CourseValidationError("O IBAN é obrigatório.");
    }
    result.iban = validateIBAN(raw.iban.trim());

    if (
      !raw.holderName ||
      typeof raw.holderName !== "string" ||
      !raw.holderName.trim()
    ) {
      throw new CourseValidationError("O nome do titular é obrigatório para IBAN.");
    }
    result.holderName = raw.holderName.trim().slice(0, 200);
    result.phone = null;
  }

  return result;
}
