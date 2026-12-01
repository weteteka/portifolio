import { CourseEnrollmentDTO, CourseLevel, PublicCourseDTO } from "./types";

const DEFAULT_BREVO_API_URL = "https://api.brevo.com/v3/smtp/email";

interface MailAddress {
  email: string;
  name: string;
}

interface CourseSummaryForNotification {
  name: string;
  slug: string;
  levelLabel: string;
  modality: string;
  location: string;
  schedule: string;
  startDate: string | null;
}

function parseSender(raw: string | undefined): MailAddress | null {
  const value = raw?.trim();
  if (!value) return null;

  const named = value.match(/^(.+?)\s*<([^>]+)>\s*$/);
  if (named) {
    return {
      name: named[1].trim(),
      email: named[2].trim().toLowerCase(),
    };
  }

  return { name: "Formações", email: value.toLowerCase() };
}

function escapeHtml(value: string): string {
  const entities: Record<string, string> = {
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#39;",
  };
  return value.replace(/[&<>"']/g, (char) => entities[char]);
}

function isBrevoReady(): boolean {
  return Boolean(
    process.env.BREVO_API_KEY?.trim() && parseSender(process.env.BREVO_FROM)
  );
}

function isWhatsAppReady(): boolean {
  return Boolean(process.env.WHATSAPP_API_URL?.trim());
}

async function sendEmailViaBrevo(params: {
  to: MailAddress;
  subject: string;
  htmlContent: string;
  textContent: string;
}): Promise<boolean> {
  const apiKey = process.env.BREVO_API_KEY?.trim();
  const sender = parseSender(process.env.BREVO_FROM);
  if (!apiKey || !sender) return false;

  const apiUrl = (
    process.env.BREVO_API_URL?.trim() || DEFAULT_BREVO_API_URL
  ).replace(/\/+$/, "");

  const response = await fetch(apiUrl, {
    method: "POST",
    headers: {
      Accept: "application/json",
      "Content-Type": "application/json",
      "api-key": apiKey,
    },
    body: JSON.stringify({
      sender,
      to: [params.to],
      subject: params.subject,
      htmlContent: params.htmlContent,
      textContent: params.textContent,
    }),
  });

  if (!response.ok) {
    const body = (await response.json().catch(() => null)) as {
      message?: string;
    } | null;
    throw new Error(body?.message || `Brevo retornou HTTP ${response.status}.`);
  }

  return true;
}

export function normalizeWhatsAppDigits(
  raw: string | null | undefined
): string | null {
  if (!raw) return null;
  const digits = raw.replace(/\D/g, "");
  if (!digits) return null;
  if (digits.length === 9 && digits.startsWith("9")) {
    return `244${digits}`;
  }
  return digits.length >= 8 ? digits : null;
}

export function buildWhatsAppLink(
  rawNumber: string | null | undefined,
  message: string
): string | null {
  const digits = normalizeWhatsAppDigits(rawNumber);
  if (!digits) return null;
  return `https://wa.me/${digits}?text=${encodeURIComponent(message)}`;
}

async function sendWhatsAppNotification(
  rawPhone: string | null | undefined,
  text: string
): Promise<boolean> {
  const apiUrl = process.env.WHATSAPP_API_URL?.trim();
  const digits = normalizeWhatsAppDigits(rawPhone);
  if (!apiUrl || !digits) return false;

  const token = process.env.WHATSAPP_API_TOKEN?.trim();
  const headers: Record<string, string> = {
    "Content-Type": "application/json",
  };
  if (token) {
    headers.Authorization = `Bearer ${token}`;
    headers.apikey = token;
  }

  const response = await fetch(apiUrl, {
    method: "POST",
    headers,
    body: JSON.stringify({
      number: digits,
      phone: digits,
      text,
      message: text,
    }),
  });

  if (!response.ok) {
    throw new Error(`WhatsApp API retornou HTTP ${response.status}.`);
  }

  return true;
}

export async function notifyEnrollmentCreated(
  course: PublicCourseDTO | CourseSummaryForNotification,
  enrollment: CourseEnrollmentDTO,
  adminEmail?: string | null
): Promise<{ emailSent: boolean; whatsappSent: boolean }> {
  const tasks: Promise<unknown>[] = [];
  let emailSent = false;
  let whatsappSent = false;

  if (isBrevoReady()) {
    const safeStudent = escapeHtml(enrollment.studentName);
    const safeCourse = escapeHtml(course.name);

    tasks.push(
      sendEmailViaBrevo({
        to: { email: enrollment.studentEmail, name: enrollment.studentName },
        subject: `Inscrição recebida — ${course.name}`,
        htmlContent: [
          `<p>Olá <strong>${safeStudent}</strong>,</p>`,
          `<p>Recebemos a sua inscrição para a formação <strong>${safeCourse}</strong>.</p>`,
          `<p><strong>Modalidade:</strong> ${escapeHtml(course.modality)} (${escapeHtml(course.location)})<br />`,
          `<strong>Horário:</strong> ${escapeHtml(course.schedule)}</p>`,
          `<p>A sua inscrição está <strong>pendente de aprovação</strong>. Você receberá uma nova notificação assim que for analisada.</p>`,
        ].join(""),
        textContent: [
          `Olá ${enrollment.studentName},`,
          "",
          `Recebemos a sua inscrição para a formação "${course.name}".`,
          `Modalidade: ${course.modality} (${course.location})`,
          `Horário: ${course.schedule}`,
          "",
          "A sua inscrição está pendente de aprovação. Você receberá uma nova notificação assim que for analisada.",
        ].join("\n"),
      }).then((ok) => {
        emailSent = ok;
      })
    );

    if (adminEmail?.trim()) {
      tasks.push(
        sendEmailViaBrevo({
          to: { email: adminEmail.trim(), name: "Administrador" },
          subject: `Nova inscrição: ${enrollment.studentName} — ${course.name}`,
          htmlContent: [
            `<p>Nova inscrição recebida para <strong>${safeCourse}</strong>:</p>`,
            `<p><strong>Aluno:</strong> ${safeStudent}<br />`,
            `<strong>E-mail:</strong> ${escapeHtml(enrollment.studentEmail)}<br />`,
            enrollment.studentPhone
              ? `<strong>Telefone:</strong> ${escapeHtml(enrollment.studentPhone)}<br />`
              : "",
            enrollment.notes
              ? `<strong>Observações:</strong> ${escapeHtml(enrollment.notes)}`
              : "",
            `</p>`,
          ].join(""),
          textContent: [
            `Nova inscrição recebida para "${course.name}":`,
            `Aluno: ${enrollment.studentName}`,
            `E-mail: ${enrollment.studentEmail}`,
            enrollment.studentPhone ? `Telefone: ${enrollment.studentPhone}` : "",
            enrollment.notes ? `Observações: ${enrollment.notes}` : "",
          ]
            .filter(Boolean)
            .join("\n"),
        })
      );
    }
  }

  if (isWhatsAppReady() && enrollment.studentPhone) {
    const waText = [
      `Olá ${enrollment.studentName}!`,
      `Recebemos a sua inscrição na formação *${course.name}* (${course.modality}).`,
      `Status atual: Pendente de aprovação.`,
    ].join("\n");

    tasks.push(
      sendWhatsAppNotification(enrollment.studentPhone, waText).then((ok) => {
        whatsappSent = ok;
      })
    );
  }

  const results = await Promise.allSettled(tasks);
  for (const res of results) {
    if (res.status === "rejected") {
      console.error("Enrollment notification error:", res.reason);
    }
  }

  return { emailSent, whatsappSent };
}

export async function notifyEnrollmentReviewed(
  course: CourseSummaryForNotification & { level?: CourseLevel },
  enrollment: CourseEnrollmentDTO,
  reviewMessage?: string | null
): Promise<{ emailSent: boolean; whatsappSent: boolean }> {
  if (enrollment.status === "PENDING") {
    return { emailSent: false, whatsappSent: false };
  }

  const isApproved = enrollment.status === "APPROVED";
  const tasks: Promise<unknown>[] = [];
  let emailSent = false;
  let whatsappSent = false;

  const customMsgHtml = reviewMessage?.trim()
    ? `<p><strong>Mensagem:</strong> ${escapeHtml(reviewMessage.trim())}</p>`
    : "";
  const customMsgText = reviewMessage?.trim()
    ? `\nMensagem: ${reviewMessage.trim()}`
    : "";

  if (isBrevoReady()) {
    const safeStudent = escapeHtml(enrollment.studentName);
    const safeCourse = escapeHtml(course.name);
    const subject = isApproved
      ? `Inscrição aprovada — ${course.name}`
      : `Atualização da inscrição — ${course.name}`;

    const htmlContent = isApproved
      ? [
          `<p>Olá <strong>${safeStudent}</strong>,</p>`,
          `<p>A sua inscrição na formação <strong>${safeCourse}</strong> foi <strong>APROVADA</strong>!</p>`,
          `<p><strong>Local / Modalidade:</strong> ${escapeHtml(course.modality)} — ${escapeHtml(course.location)}<br />`,
          `<strong>Horário:</strong> ${escapeHtml(course.schedule)}</p>`,
          customMsgHtml,
          `<p>Nos vemos nas aulas!</p>`,
        ].join("")
      : [
          `<p>Olá <strong>${safeStudent}</strong>,</p>`,
          `<p>Infelizmente a sua inscrição na formação <strong>${safeCourse}</strong> não foi aprovada desta vez.</p>`,
          customMsgHtml,
          `<p>Agradecemos o seu interesse e esperamos vê-lo em próximas turmas.</p>`,
        ].join("");

    const textContent = isApproved
      ? [
          `Olá ${enrollment.studentName},`,
          "",
          `A sua inscrição na formação "${course.name}" foi APROVADA!`,
          `Local / Modalidade: ${course.modality} — ${course.location}`,
          `Horário: ${course.schedule}`,
          customMsgText,
          "",
          "Nos vemos nas aulas!",
        ].join("\n")
      : [
          `Olá ${enrollment.studentName},`,
          "",
          `Infelizmente a sua inscrição na formação "${course.name}" não foi aprovada desta vez.`,
          customMsgText,
          "Agradecemos o seu interesse e esperamos vê-lo em próximas turmas.",
        ].join("\n");

    tasks.push(
      sendEmailViaBrevo({
        to: { email: enrollment.studentEmail, name: enrollment.studentName },
        subject,
        htmlContent,
        textContent,
      }).then((ok) => {
        emailSent = ok;
      })
    );
  }

  if (isWhatsAppReady() && enrollment.studentPhone) {
    const waText = isApproved
      ? [
          `Olá ${enrollment.studentName}!`,
          `Sua inscrição na formação *${course.name}* foi *APROVADA*!`,
          `Local: ${course.modality} - ${course.location}`,
          `Horário: ${course.schedule}`,
          customMsgText ? `\n${customMsgText.trim()}` : "",
        ]
          .filter(Boolean)
          .join("\n")
      : [
          `Olá ${enrollment.studentName},`,
          `Sua inscrição na formação *${course.name}* não foi aprovada desta vez. Agradecemos o interesse!`,
          customMsgText ? `\n${customMsgText.trim()}` : "",
        ]
          .filter(Boolean)
          .join("\n");

    tasks.push(
      sendWhatsAppNotification(enrollment.studentPhone, waText).then((ok) => {
        whatsappSent = ok;
      })
    );
  }

  const results = await Promise.allSettled(tasks);
  for (const res of results) {
    if (res.status === "rejected") {
      console.error("Enrollment review notification error:", res.reason);
    }
  }

  return { emailSent, whatsappSent };
}
