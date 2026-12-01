import { NextResponse } from "next/server";
import {
  assertSessionSecretConfigured,
  hashPassword,
  createSession,
  hasAnyUser,
} from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { createEmptyPortfolioData } from "@/lib/default-data";
import { limitByClientIp } from "@/lib/rate-limit";
import { rejectCrossOriginMutation } from "@/lib/security";

const PROFILE_ID = "profile-main";
const MIN_PASSWORD_LENGTH = 12;
const MAX_PASSWORD_LENGTH = 128;
const SETUP_LOCK_KEYS = [1870072841, 20261201] as const;

export async function POST(request: Request) {
  const crossOrigin = rejectCrossOriginMutation(request);
  if (crossOrigin) return crossOrigin;

  const rateLimited = await limitByClientIp(
    request,
    "admin-register",
    5,
    60 * 60 * 1000
  );
  if (rateLimited) return rateLimited;

  try {
    assertSessionSecretConfigured();

    if (await hasAnyUser()) {
      return NextResponse.json(
        { error: "O cadastro de novas contas está desabilitado." },
        { status: 403 }
      );
    }

    const body: unknown = await request.json();
    if (typeof body !== "object" || body === null || Array.isArray(body)) {
      return NextResponse.json(
        { error: "Corpo da requisição inválido." },
        { status: 400 }
      );
    }

    const input = body as Record<string, unknown>;
    const { name, email, password } = input;

    if (
      typeof name !== "string" ||
      typeof email !== "string" ||
      typeof password !== "string"
    ) {
      return NextResponse.json(
        { error: "Nome, e-mail e senha são obrigatórios." },
        { status: 400 }
      );
    }

    const trimmedName = name.trim();
    const trimmedEmail = email.trim().toLowerCase();
    const cleanPassword = password;

    if (trimmedName.length < 2 || trimmedName.length > 100) {
      return NextResponse.json(
        { error: "O nome deve ter entre 2 e 100 caracteres." },
        { status: 400 }
      );
    }

    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    if (!emailRegex.test(trimmedEmail)) {
      return NextResponse.json(
        { error: "Por favor, insira um endereço de e-mail válido." },
        { status: 400 }
      );
    }

    if (
      cleanPassword.length < MIN_PASSWORD_LENGTH ||
      cleanPassword.length > MAX_PASSWORD_LENGTH
    ) {
      return NextResponse.json(
        {
          error: `A senha deve ter entre ${MIN_PASSWORD_LENGTH} e ${MAX_PASSWORD_LENGTH} caracteres.`,
        },
        { status: 400 }
      );
    }

    const passwordHash = await hashPassword(cleanPassword);
    const newUser = await prisma.$transaction(async (transaction) => {
      await transaction.$queryRaw`
        SELECT pg_advisory_xact_lock(${SETUP_LOCK_KEYS[0]}, ${SETUP_LOCK_KEYS[1]})
      `;

      if ((await transaction.user.count()) > 0) {
        throw new Error("ADMIN_SETUP_ALREADY_COMPLETED");
      }

      const created = await transaction.user.create({
        data: {
          name: trimmedName,
          email: trimmedEmail,
          passwordHash,
        },
      });

      const emptyData = createEmptyPortfolioData(trimmedName, trimmedEmail);
      await transaction.profile.upsert({
        where: { id: PROFILE_ID },
        create: { id: PROFILE_ID, ...emptyData.profile },
        update: { name: trimmedName, email: trimmedEmail },
      });

      return created;
    }).catch((error: unknown) => {
      if (
        error instanceof Error &&
        error.message === "ADMIN_SETUP_ALREADY_COMPLETED"
      ) {
        return null;
      }
      throw error;
    });

    if (!newUser) {
      return NextResponse.json(
        { error: "O cadastro de novas contas está desabilitado." },
        { status: 403 }
      );
    }

    await createSession({
      id: newUser.id,
      email: newUser.email,
      name: newUser.name,
    });

    return NextResponse.json(
      {
        success: true,
        message: "Conta administrativa criada com sucesso!",
        user: {
          id: newUser.id,
          name: newUser.name,
          email: newUser.email,
        },
      },
      { status: 201 }
    );
  } catch (error) {
    console.error("Register error:", error);
    return NextResponse.json(
      { error: "Erro interno no servidor ao tentar registrar conta." },
      { status: 500 }
    );
  }
}
