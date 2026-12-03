import { NextRequest } from "next/server";
import { createProofUploadSignature } from "@/lib/r2";
import {
  guardPublicRequest,
  handleCorsPreflight,
  jsonPublic,
} from "@/modules/courses/http";
import { MAX_PROOF_FILE_BYTES } from "@/modules/courses/proofs";

const SUPPORTED_MIME_TYPES = new Set([
  "application/pdf",
  "image/png",
  "image/jpeg",
  "image/jpg",
  "image/gif",
  "image/webp",
]);

export async function OPTIONS(request: NextRequest) {
  return handleCorsPreflight(request);
}

export async function POST(request: NextRequest) {
  const blocked = await guardPublicRequest(
    request,
    "public-proof-upload-signatures",
    20
  );
  if (blocked) return blocked;

  let mimeType: string;
  let size: number;
  try {
    const body = (await request.json()) as {
      mimeType?: unknown;
      size?: unknown;
    };
    mimeType =
      typeof body.mimeType === "string" ? body.mimeType.toLowerCase() : "";
    size = typeof body.size === "number" ? body.size : 0;
  } catch {
    return jsonPublic(request, { error: "Requisição inválida." }, 400);
  }

  if (!SUPPORTED_MIME_TYPES.has(mimeType)) {
    return jsonPublic(
      request,
      { error: "Formato inválido. Use PDF, PNG, JPG, WEBP ou GIF." },
      400
    );
  }

  if (!Number.isInteger(size) || size < 1 || size > MAX_PROOF_FILE_BYTES) {
    return jsonPublic(
      request,
      { error: "O comprovativo deve ter entre 1 byte e 4 MB." },
      400
    );
  }

  try {
    const signature = await createProofUploadSignature(mimeType, size);
    return jsonPublic(request, signature, 200, {
      "Cache-Control": "no-store",
    });
  } catch (error) {
    if ((error as Error).message === "R2_PUBLIC_URL_INVALID") {
      return jsonPublic(
        request,
        {
          error:
            "R2_PUBLIC_URL deve ser o domínio público do bucket (r2.dev ou domínio personalizado), não o endpoint da API S3.",
        },
        503
      );
    }
    if ((error as Error).message === "R2_INCOMPLETE") {
      return jsonPublic(
        request,
        { error: "A configuração do R2 está incompleta." },
        503
      );
    }
    if ((error as Error).message === "R2_REQUIRED") {
      return jsonPublic(
        request,
        { error: "O upload de comprovativos está indisponível." },
        503
      );
    }

    console.error("R2 proof upload signature error:", error);
    return jsonPublic(
      request,
      { error: "Não foi possível iniciar o upload do comprovativo." },
      500
    );
  }
}
