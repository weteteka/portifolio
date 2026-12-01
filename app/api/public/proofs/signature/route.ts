import { NextRequest } from "next/server";
import {
  createProofUploadSignature,
  getCloudinaryConfig,
} from "@/lib/cloudinary";
import {
  guardPublicRequest,
  handleCorsPreflight,
  jsonPublic,
} from "@/modules/courses/http";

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
  try {
    const body = (await request.json()) as { mimeType?: unknown };
    mimeType =
      typeof body.mimeType === "string" ? body.mimeType.toLowerCase() : "";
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

  try {
    const config = getCloudinaryConfig();
    if (!config) {
      return jsonPublic(
        request,
        { error: "O upload de comprovativos está indisponível." },
        503
      );
    }

    const signature = createProofUploadSignature(config, mimeType);
    return jsonPublic(request, signature, 200, {
      "Cache-Control": "no-store",
    });
  } catch (error) {
    if ((error as Error).message === "CLOUDINARY_INCOMPLETE") {
      return jsonPublic(
        request,
        { error: "A configuração do Cloudinary está incompleta." },
        503
      );
    }

    console.error("Proof upload signature error:", error);
    return jsonPublic(
      request,
      { error: "Não foi possível iniciar o upload do comprovativo." },
      500
    );
  }
}
