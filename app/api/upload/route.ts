import { NextResponse, connection } from "next/server";
import { getSessionUser } from "@/lib/auth";
import { persistPublicFile } from "@/lib/r2";
import { limitBySubject } from "@/lib/rate-limit";
import { rejectCrossOriginMutation } from "@/lib/security";

const MAX_FILE_SIZE = 5 * 1024 * 1024;

function matches(bytes: Buffer, signature: readonly number[]): boolean {
  return (
    bytes.length >= signature.length &&
    signature.every((byte, index) => bytes[index] === byte)
  );
}

function imageMime(bytes: Buffer, mimeType: string): string | null {
  switch (mimeType) {
    case "image/png":
      return matches(bytes, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])
        ? "image/png"
        : null;
    case "image/jpeg":
    case "image/jpg":
      return matches(bytes, [0xff, 0xd8, 0xff]) ? "image/jpeg" : null;
    case "image/gif":
      return matches(bytes, [0x47, 0x49, 0x46, 0x38]) ? "image/gif" : null;
    case "image/webp":
      return bytes.toString("ascii", 0, 4) === "RIFF" &&
        bytes.toString("ascii", 8, 12) === "WEBP"
        ? "image/webp"
        : null;
    default:
      return null;
  }
}

function isUploadedBlob(
  value: FormDataEntryValue | null
): value is File {
  return (
    typeof value !== "string" &&
    typeof value === "object" &&
    value !== null &&
    typeof value.arrayBuffer === "function" &&
    typeof value.size === "number"
  );
}

export async function POST(request: Request) {
  // A sessão é por requisição; sair do prerender evita cache pendente.
  await connection();

  try {
    const session = await getSessionUser();
    if (!session) {
      return NextResponse.json(
        { error: "Faça login como administrador para enviar imagens." },
        { status: 401 }
      );
    }

    const crossOrigin = rejectCrossOriginMutation(request);
    if (crossOrigin) return crossOrigin;

    const rateLimited = await limitBySubject(
      "admin-uploads",
      session.userId,
      20,
      60_000
    );
    if (rateLimited) return rateLimited;

    const formData = await request.formData();
    const file = formData.get("file");
    const requestedFolder = formData.get("folder");
    const folder =
      requestedFolder === null ? "portfolio" : requestedFolder;

    if (folder !== "portfolio" && folder !== "projects") {
      return NextResponse.json(
        { error: "Destino de upload inválido." },
        { status: 400 }
      );
    }

    if (!isUploadedBlob(file)) {
      return NextResponse.json(
        { error: "Nenhum arquivo de imagem foi enviado." },
        { status: 400 }
      );
    }

    if (file.size === 0) {
      return NextResponse.json(
        { error: "O arquivo enviado está vazio." },
        { status: 400 }
      );
    }

    if (file.size > MAX_FILE_SIZE) {
      return NextResponse.json(
        { error: "A imagem deve ter no máximo 5 MB." },
        { status: 400 }
      );
    }

    const bytes = Buffer.from(await file.arrayBuffer());
    const mimeType = imageMime(bytes, file.type);

    if (!mimeType) {
      return NextResponse.json(
        { error: "Use uma imagem PNG, JPG, WEBP ou GIF válida." },
        { status: 400 }
      );
    }

    try {
      const result = await persistPublicFile(bytes, mimeType, folder);
      return NextResponse.json(result);
    } catch (error) {
      if ((error as Error).message === "R2_PUBLIC_URL_INVALID") {
        return NextResponse.json(
          {
            error:
              "R2_PUBLIC_URL deve ser o domínio público do bucket (r2.dev ou domínio personalizado), não o endpoint da API S3.",
          },
          { status: 500 }
        );
      }
      if ((error as Error).message === "R2_INCOMPLETE") {
        return NextResponse.json(
          {
            error: "A configuração do R2 está incompleta.",
          },
          { status: 500 }
        );
      }
      if ((error as Error).message === "R2_REQUIRED") {
        return NextResponse.json(
          {
            error:
              "Configure o armazenamento R2 para enviar imagens neste ambiente.",
          },
          { status: 503 }
        );
      }
      console.error("R2 upload error:", error);
      return NextResponse.json(
        { error: "Erro ao enviar a imagem para o R2." },
        { status: 502 }
      );
    }
  } catch (error) {
    const code = (error as NodeJS.ErrnoException).code;

    if (code === "EROFS" || code === "EACCES" || code === "EPERM") {
      return NextResponse.json(
        {
          error:
            "Não foi possível gravar em public/uploads. Configure o R2 ou use uma URL de imagem externa.",
        },
        { status: 503 }
      );
    }

    console.error("Upload error:", error);
    return NextResponse.json(
      { error: "Erro ao enviar a imagem." },
      { status: 500 }
    );
  }
}
