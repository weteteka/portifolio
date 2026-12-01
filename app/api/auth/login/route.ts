import { NextResponse } from "next/server";
import {
  assertSessionSecretConfigured,
  verifyPassword,
  createSession,
  hasAnyUser,
} from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import {
  checkRateLimit,
  limitByClientIp,
  rateLimitResponse,
} from "@/lib/rate-limit";

const LOGIN_RATE_WINDOW_MS = 15 * 60 * 1000;

export async function POST(request: Request) {
  try {
    assertSessionSecretConfigured();

    const ipLimit = await limitByClientIp(
      request,
      "admin-login",
      30,
      LOGIN_RATE_WINDOW_MS
    );
    if (ipLimit) return ipLimit;

    if (!(await hasAnyUser())) {
      return NextResponse.json(
        { error: "Nenhuma conta encontrada. Conclua a configuração inicial primeiro." },
        { status: 403 }
      );
    }

    const body: unknown = await request.json();
    if (typeof body !== "object" || body === null || Array.isArray(body)) {
      return NextResponse.json(
        { error: "Requisição inválida." },
        { status: 400 }
      );
    }

    const input = body as Record<string, unknown>;
    const { email, password } = input;

    if (
      typeof email !== "string" ||
      typeof password !== "string" ||
      !email.trim() ||
      !password ||
      password.length > 128
    ) {
      return NextResponse.json(
        { error: "E-mail e senha são obrigatórios." },
        { status: 400 }
      );
    }

    const normalizedEmail = email.trim().toLowerCase();
    const accountLimit = await checkRateLimit(
      "admin-login-account",
      normalizedEmail,
      10,
      LOGIN_RATE_WINDOW_MS
    );
    if (!accountLimit.allowed) {
      return rateLimitResponse(accountLimit.retryAfterSeconds);
    }

    const user = await prisma.user.findUnique({
      where: { email: normalizedEmail },
    });

    if (!user) {
      return NextResponse.json(
        { error: "Credenciais inválidas. Verifique seu e-mail e senha." },
        { status: 401 }
      );
    }

    const passwordMatch = await verifyPassword(password, user.passwordHash);
    if (!passwordMatch) {
      return NextResponse.json(
        { error: "Credenciais inválidas. Verifique seu e-mail e senha." },
        { status: 401 }
      );
    }

    await createSession({
      id: user.id,
      email: user.email,
      name: user.name,
    });

    return NextResponse.json({
      success: true,
      user: {
        id: user.id,
        name: user.name,
        email: user.email,
      },
    });
  } catch (error) {
    console.error("Login error:", error);
    if (
      error instanceof Error &&
      error.message.startsWith("ADMIN_SESSION_SECRET")
    ) {
      return NextResponse.json(
        {
          error:
            "Login indisponível: configure ADMIN_SESSION_SECRET com um valor aleatório de pelo menos 32 bytes.",
        },
        { status: 503 }
      );
    }

    return NextResponse.json(
      { error: "Erro interno no servidor ao tentar realizar login." },
      { status: 500 }
    );
  }
}
