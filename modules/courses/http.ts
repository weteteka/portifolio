import crypto from "crypto";
import { NextResponse } from "next/server";
import {
  checkRateLimit,
  getTrustedClientIp,
  rateLimitResponse,
} from "@/lib/rate-limit";
import { CourseValidationError } from "./validators";

const RATE_WINDOW_MS = 60_000;

function getAllowedOrigins(): string[] {
  const raw = process.env.COURSES_ALLOWED_ORIGINS?.trim();
  if (!raw) return ["*"];
  return raw
    .split(",")
    .map((origin) => origin.trim())
    .filter(Boolean);
}

export function buildCorsHeaders(request: Request): Record<string, string> {
  const allowed = getAllowedOrigins();
  const requestOrigin = request.headers.get("origin");

  let allowOrigin = "*";
  if (!allowed.includes("*")) {
    if (requestOrigin && allowed.includes(requestOrigin)) {
      allowOrigin = requestOrigin;
    } else {
      allowOrigin = allowed[0] ?? "null";
    }
  } else if (requestOrigin) {
    allowOrigin = requestOrigin;
  }

  return {
    "Access-Control-Allow-Origin": allowOrigin,
    "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
    "Access-Control-Allow-Headers":
      "Content-Type, Authorization, x-api-key, Idempotency-Key",
    "Access-Control-Max-Age": "86400",
    Vary: "Origin",
    "X-Content-Type-Options": "nosniff",
  };
}

export function handleCorsPreflight(request: Request): NextResponse {
  return new NextResponse(null, {
    status: 204,
    headers: buildCorsHeaders(request),
  });
}

export function verifyPublicApiKey(request: Request): boolean {
  const configuredKey = process.env.PUBLIC_COURSES_API_KEY?.trim();
  if (!configuredKey) return true;

  const headerKey = request.headers.get("x-api-key")?.trim();
  const authHeader = request.headers.get("authorization")?.trim();
  const bearerKey = authHeader?.toLowerCase().startsWith("bearer ")
    ? authHeader.slice(7).trim()
    : undefined;

  const provided = headerKey || bearerKey;
  if (!provided) return false;

  const expectedBuf = Buffer.from(configuredKey, "utf8");
  const providedBuf = Buffer.from(provided, "utf8");
  if (expectedBuf.length !== providedBuf.length) return false;

  return crypto.timingSafeEqual(expectedBuf, providedBuf);
}

export async function guardPublicRequest(
  request: Request,
  bucket: string,
  maxRequestsPerMinute: number
): Promise<NextResponse | null> {
  const headers = buildCorsHeaders(request);

  if (!verifyPublicApiKey(request)) {
    return NextResponse.json(
      { error: "Chave de API inválida ou ausente." },
      { status: 401, headers }
    );
  }

  const rate = await checkRateLimit(
    `public:${bucket}`,
    getTrustedClientIp(request),
    maxRequestsPerMinute,
    RATE_WINDOW_MS
  );
  if (!rate.allowed) {
    return rateLimitResponse(rate.retryAfterSeconds, headers);
  }

  return null;
}

export function jsonPublic(
  request: Request,
  body: unknown,
  status = 200,
  extraHeaders?: Record<string, string>
): NextResponse {
  return NextResponse.json(body, {
    status,
    headers: {
      ...buildCorsHeaders(request),
      ...extraHeaders,
    },
  });
}

export function handleCourseApiError(
  error: unknown,
  request?: Request
): NextResponse {
  const headers = request ? buildCorsHeaders(request) : undefined;

  if (error instanceof CourseValidationError) {
    return NextResponse.json(
      { error: error.message },
      { status: error.statusCode, headers }
    );
  }

  console.error("Courses API error:", error);
  return NextResponse.json(
    { error: "Erro interno ao processar a solicitação." },
    { status: 500, headers }
  );
}

export async function parsePublicEnrollmentBody(
  request: Request
): Promise<Record<string, unknown>> {
  const contentType = request.headers.get("content-type")?.toLowerCase() || "";

  if (contentType.includes("multipart/form-data")) {
    const formData = await request.formData();
    const body: Record<string, unknown> = {};
    const uploadedFiles = Array.from(formData.values()).filter(
      (value) => typeof value !== "string"
    );

    if (uploadedFiles.length > 0) {
      throw new CourseValidationError(
        "O servidor não recebe ficheiros. Envie o comprovativo diretamente ao Cloudinary e informe a URL em proofUrl."
      );
    }

    for (const [key, value] of formData.entries()) {
      if (typeof value === "string") body[key] = value;
    }

    return body;
  }

  return (await request.json()) as Record<string, unknown>;
}
