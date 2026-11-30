import crypto from "crypto";
import { NextResponse } from "next/server";
import { CourseValidationError } from "./validators";

interface RateLimitEntry {
  timestamps: number[];
}

const rateLimitStore = new Map<string, RateLimitEntry>();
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
    "Access-Control-Allow-Headers": "Content-Type, Authorization, x-api-key",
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

export function getClientIp(request: Request): string {
  const forwarded = request.headers.get("x-forwarded-for");
  if (forwarded) {
    return forwarded.split(",")[0]?.trim() || "unknown";
  }
  return request.headers.get("x-real-ip")?.trim() || "unknown";
}

export function checkRateLimit(
  key: string,
  maxRequests: number
): { allowed: boolean; retryAfterSeconds: number } {
  const now = Date.now();
  const cutoff = now - RATE_WINDOW_MS;
  const entry = rateLimitStore.get(key) ?? { timestamps: [] };
  entry.timestamps = entry.timestamps.filter((t) => t > cutoff);

  if (entry.timestamps.length >= maxRequests) {
    const oldest = entry.timestamps[0] ?? now;
    const retryAfterSeconds = Math.max(
      1,
      Math.ceil((oldest + RATE_WINDOW_MS - now) / 1000)
    );
    rateLimitStore.set(key, entry);
    return { allowed: false, retryAfterSeconds };
  }

  entry.timestamps.push(now);
  rateLimitStore.set(key, entry);
  return { allowed: true, retryAfterSeconds: 0 };
}

export function guardPublicRequest(
  request: Request,
  bucket: string,
  maxRequestsPerMinute: number
): NextResponse | null {
  const headers = buildCorsHeaders(request);

  if (!verifyPublicApiKey(request)) {
    return NextResponse.json(
      { error: "Chave de API inválida ou ausente." },
      { status: 401, headers }
    );
  }

  const ip = getClientIp(request);
  const rate = checkRateLimit(`${bucket}:${ip}`, maxRequestsPerMinute);
  if (!rate.allowed) {
    return NextResponse.json(
      { error: "Muitas requisições. Tente novamente em instantes." },
      {
        status: 429,
        headers: {
          ...headers,
          "Retry-After": String(rate.retryAfterSeconds),
        },
      }
    );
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
