import { createHash } from "node:crypto";
import { isIP } from "node:net";
import { NextResponse } from "next/server";
import { prisma } from "./prisma";

const DAY_MS = 24 * 60 * 60 * 1000;

export interface RateLimitDecision {
  allowed: boolean;
  retryAfterSeconds: number;
}

export function getTrustedClientIp(request: Request): string {
  const isVercel = Boolean(process.env.VERCEL);
  const trustedHeader = isVercel
    ? "x-vercel-forwarded-for"
    : process.env.TRUSTED_CLIENT_IP_HEADER?.trim().toLowerCase();
  if (!trustedHeader) return "unknown";

  // Only trust Vercel's platform header or a header explicitly set by a trusted proxy.
  const forwarded =
    request.headers.get(trustedHeader) ??
    (isVercel ? request.headers.get("x-forwarded-for") : null);
  if (!forwarded) return "unknown";

  const candidates = forwarded
    .split(",")
    .map((value) => value.trim());

  return candidates.find((candidate) => isIP(candidate) !== 0) ?? "unknown";
}

export async function checkRateLimit(
  scope: string,
  subject: string,
  maxRequests: number,
  windowMs: number
): Promise<RateLimitDecision> {
  const now = new Date();
  const resetBefore = new Date(now.getTime() - windowMs);
  const cleanupBefore = new Date(now.getTime() - DAY_MS);
  const key = createHash("sha256")
    .update(`${scope}\0${subject}`)
    .digest("hex");

  await prisma.rateLimitBucket.deleteMany({
    where: { windowStartedAt: { lt: cleanupBefore } },
  });

  const rows = await prisma.$queryRaw<
    Array<{ count: number; windowStartedAt: Date }>
  >`
    INSERT INTO "RateLimitBucket" ("key", "count", "windowStartedAt")
    VALUES (${key}, 1, ${now})
    ON CONFLICT ("key") DO UPDATE
    SET
      "count" = CASE
        WHEN "RateLimitBucket"."windowStartedAt" <= ${resetBefore} THEN 1
        ELSE LEAST("RateLimitBucket"."count" + 1, ${maxRequests + 1})
      END,
      "windowStartedAt" = CASE
        WHEN "RateLimitBucket"."windowStartedAt" <= ${resetBefore} THEN ${now}
        ELSE "RateLimitBucket"."windowStartedAt"
      END
    RETURNING "count", "windowStartedAt"
  `;

  const bucket = rows[0];
  if (!bucket) {
    throw new Error("Rate limit query did not return a bucket.");
  }

  const retryAfterSeconds = Math.max(
    1,
    Math.ceil(
      (bucket.windowStartedAt.getTime() + windowMs - now.getTime()) / 1000
    )
  );

  return {
    allowed: bucket.count <= maxRequests,
    retryAfterSeconds,
  };
}

export async function limitByClientIp(
  request: Request,
  scope: string,
  maxRequests: number,
  windowMs: number,
  responseHeaders?: Record<string, string>
): Promise<NextResponse | null> {
  const decision = await checkRateLimit(
    `${scope}:ip`,
    getTrustedClientIp(request),
    maxRequests,
    windowMs
  );

  if (decision.allowed) return null;

  return rateLimitResponse(decision.retryAfterSeconds, responseHeaders);
}

export async function limitBySubject(
  scope: string,
  subject: string,
  maxRequests: number,
  windowMs: number
): Promise<NextResponse | null> {
  const decision = await checkRateLimit(
    scope,
    subject,
    maxRequests,
    windowMs
  );
  if (decision.allowed) return null;
  return rateLimitResponse(decision.retryAfterSeconds);
}

export function rateLimitResponse(
  retryAfterSeconds: number,
  headers: Record<string, string> = {}
): NextResponse {
  return NextResponse.json(
    { error: "Muitas requisições. Tente novamente em instantes." },
    {
      status: 429,
      headers: {
        ...headers,
        "Cache-Control": "no-store",
        "Retry-After": String(retryAfterSeconds),
      },
    }
  );
}
