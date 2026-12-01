import { NextResponse, connection } from "next/server";
import { getSessionUser } from "@/lib/auth";
import { coursesService } from "@/modules/courses/service";
import { handleCourseApiError } from "@/modules/courses/http";
import { limitBySubject } from "@/lib/rate-limit";
import { MAX_PROOF_FILE_BYTES } from "@/modules/courses/proofs";
import { rejectCrossOriginMutation } from "@/lib/security";

function isUploadedFile(value: FormDataEntryValue | null): value is File {
  return (
    typeof value !== "string" &&
    typeof value === "object" &&
    value !== null &&
    typeof value.arrayBuffer === "function" &&
    typeof value.size === "number"
  );
}

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  await connection();

  try {
    const session = await getSessionUser();
    if (!session) {
      return NextResponse.json(
        { error: "Acesso não autorizado." },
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

    const contentLength = Number(request.headers.get("content-length"));
    if (
      Number.isFinite(contentLength) &&
      contentLength > MAX_PROOF_FILE_BYTES + 64 * 1024
    ) {
      return NextResponse.json(
        { error: "O comprovativo deve ter no máximo 4 MB." },
        { status: 413 }
      );
    }

    let formData: FormData;
    try {
      formData = await request.formData();
    } catch {
      return NextResponse.json(
        { error: "Envie um ficheiro PDF válido." },
        { status: 400 }
      );
    }

    const file = formData.get("file");
    if (!isUploadedFile(file) || file.size === 0) {
      return NextResponse.json(
        { error: "Selecione um ficheiro PDF." },
        { status: 400 }
      );
    }
    if (file.size > MAX_PROOF_FILE_BYTES) {
      return NextResponse.json(
        { error: "O comprovativo deve ter no máximo 4 MB." },
        { status: 413 }
      );
    }

    const bytes = Buffer.from(await file.arrayBuffer());
    if (bytes.toString("ascii", 0, 5) !== "%PDF-") {
      return NextResponse.json(
        { error: "O ficheiro enviado não é um PDF válido." },
        { status: 400 }
      );
    }

    const { id } = await context.params;
    const enrollment = await coursesService.replaceEnrollmentProof(id, bytes);
    return NextResponse.json({ enrollment });
  } catch (error) {
    return handleCourseApiError(error);
  }
}

export async function GET(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  await connection();

  try {
    const session = await getSessionUser();
    if (!session) {
      return NextResponse.json(
        { error: "Acesso não autorizado." },
        { status: 401 }
      );
    }

    const rateLimited = await limitBySubject(
      "admin-proof-reads",
      session.userId,
      60,
      60_000
    );
    if (rateLimited) return rateLimited;

    const { id } = await context.params;
    const proof = await coursesService.getEnrollmentProof(id);
    const download = new URL(request.url).searchParams.get("download") === "1";
    const disposition = download
      ? `attachment; filename="${proof.filename}"`
      : `inline; filename="${proof.filename}"`;

    if (proof.redirectUrl) {
      const proofUrl = new URL(proof.redirectUrl, request.url);
      const cloudName = process.env.CLOUDINARY_CLOUD_NAME?.trim();
      const isConfiguredCloudinaryUrl =
        proofUrl.protocol === "https:" &&
        proofUrl.hostname === "res.cloudinary.com" &&
        cloudName &&
        proofUrl.pathname.startsWith(`/${cloudName}/`);

      if (proof.kind === "pdf" && isConfiguredCloudinaryUrl) {
        const cloudinaryResponse = await fetch(proofUrl, {
          cache: "no-store",
          signal: AbortSignal.timeout(15_000),
        });

        if (cloudinaryResponse.status === 401) {
          return NextResponse.json(
            {
              error:
                "O Cloudinary bloqueou este PDF. Reenvie-o após atualizar o upload para usar armazenamento raw ou ajuste a política de entrega de PDFs na conta.",
            },
            { status: 503 }
          );
        }

        if (!cloudinaryResponse.ok) {
          console.error(
            "Cloudinary proof download failed:",
            cloudinaryResponse.status
          );
          return NextResponse.json(
            { error: "Não foi possível carregar o comprovativo PDF." },
            { status: 502 }
          );
        }

        const bytes = new Uint8Array(await cloudinaryResponse.arrayBuffer());
        if (
          bytes.length > MAX_PROOF_FILE_BYTES ||
          Buffer.from(bytes).toString("ascii", 0, 5) !== "%PDF-"
        ) {
          return NextResponse.json(
            { error: "O ficheiro PDF armazenado é inválido." },
            { status: 502 }
          );
        }

        return new NextResponse(bytes, {
          status: 200,
          headers: {
            "Content-Type": "application/pdf",
            "Content-Disposition": disposition,
            "Cache-Control": "private, no-store",
            "X-Content-Type-Options": "nosniff",
          },
        });
      }

      return NextResponse.redirect(proof.redirectUrl, 302);
    }

    return new NextResponse(new Uint8Array(proof.bytes ?? Buffer.alloc(0)), {
      status: 200,
      headers: {
        "Content-Type": proof.mimeType || "application/octet-stream",
        "Content-Disposition": disposition,
        "Cache-Control": "private, no-store",
        "X-Content-Type-Options": "nosniff",
      },
    });
  } catch (error) {
    return handleCourseApiError(error);
  }
}
