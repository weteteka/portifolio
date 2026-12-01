import crypto from "crypto";
import bcrypt from "bcryptjs";
import { cookies } from "next/headers";
import { prisma } from "./prisma";

const SESSION_COOKIE = "portfolio_admin_token";
const MIN_SESSION_SECRET_BYTES = 32;

interface SessionPayload {
  userId: string;
  email: string;
  name: string;
  exp: number;
}

function getSessionSecret(): string {
  const secret = process.env.ADMIN_SESSION_SECRET;
  if (
    !secret ||
    Buffer.byteLength(secret, "utf8") < MIN_SESSION_SECRET_BYTES ||
    /^(?:replace|change[-_ ]?me|your[-_ ])/i.test(secret) ||
    secret === "portfolio-super-secret-key-change-in-prod-xyz123"
  ) {
    throw new Error(
      "ADMIN_SESSION_SECRET must be set to a random secret of at least 32 bytes."
    );
  }
  return secret;
}

export function assertSessionSecretConfigured(): void {
  getSessionSecret();
}

function isSessionPayload(value: unknown): value is SessionPayload {
  if (typeof value !== "object" || value === null) return false;
  const payload = value as Record<string, unknown>;
  return (
    typeof payload.userId === "string" &&
    typeof payload.email === "string" &&
    typeof payload.name === "string" &&
    typeof payload.exp === "number" &&
    Number.isSafeInteger(payload.exp)
  );
}

export async function hashPassword(plainText: string): Promise<string> {
  const salt = await bcrypt.genSalt(10);
  return bcrypt.hash(plainText, salt);
}

export async function verifyPassword(plainText: string, hash: string): Promise<boolean> {
  return bcrypt.compare(plainText, hash);
}

function signPayload(payload: SessionPayload): string {
  const secret = getSessionSecret();
  const data = Buffer.from(JSON.stringify(payload)).toString("base64url");
  const signature = crypto
    .createHmac("sha256", secret)
    .update(data)
    .digest("base64url");
  return `${data}.${signature}`;
}

function verifyToken(token: string): SessionPayload | null {
  const secret = getSessionSecret();
  try {
    const parts = token.split(".");
    if (parts.length !== 2) return null;
    const [data, signature] = parts;
    const expected = crypto
      .createHmac("sha256", secret)
      .update(data)
      .digest();
    const actual = Buffer.from(signature, "base64url");
    if (
      actual.length !== expected.length ||
      !crypto.timingSafeEqual(actual, expected)
    ) {
      return null;
    }

    const payload: unknown = JSON.parse(
      Buffer.from(data, "base64url").toString("utf-8")
    );
    if (!isSessionPayload(payload) || payload.exp <= Date.now()) return null;
    return payload;
  } catch {
    return null;
  }
}

export async function createSession(user: { id: string; email: string; name: string }): Promise<void> {
  assertSessionSecretConfigured();
  const cookieStore = await cookies();
  const exp = Date.now() + 7 * 24 * 60 * 60 * 1000; // 7 days
  const token = signPayload({
    userId: user.id,
    email: user.email,
    name: user.name,
    exp,
  });

  cookieStore.set(SESSION_COOKIE, token, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    maxAge: 7 * 24 * 60 * 60,
  });
}

export async function getSessionUser(): Promise<SessionPayload | null> {
  "use cache: private";

  const cookieStore = await cookies();
  const token = cookieStore.get(SESSION_COOKIE)?.value;
  if (!token) return null;

  const payload = verifyToken(token);
  if (!payload) return null;

  const user = await prisma.user.findUnique({
    where: { id: payload.userId },
    select: { id: true, email: true, name: true },
  });
  if (!user) return null;

  return {
    userId: user.id,
    email: user.email,
    name: user.name,
    exp: payload.exp,
  };
}

export async function logoutUser(): Promise<void> {
  const cookieStore = await cookies();
  cookieStore.delete(SESSION_COOKIE);
}

export async function hasAnyUser(): Promise<boolean> {
  const count = await prisma.user.count();
  return count > 0;
}
