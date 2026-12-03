import { NextResponse, connection } from "next/server";
import { getSessionUser } from "@/lib/auth";
import { coursesService } from "@/modules/courses/service";
import { handleCourseApiError } from "@/modules/courses/http";
import { limitBySubject } from "@/lib/rate-limit";
import { MAX_PROOF_FILE_BYTES } from "@/modules/courses/proofs";
import {
  isR2PublicObjectUrl,
  resolveStoredR2PublicUrl,
} from "@/lib/r2";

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
      const resolvedProofUrl = resolveStoredR2PublicUrl(proof.redirectUrl);
      const proofUrl = new URL(resolvedProofUrl, request.url);
      const isLegacyCloudinaryUrl =
        proofUrl.protocol === "https:" &&
        proofUrl.hostname === "res.cloudinary.com" &&
        !proofUrl.port &&
        !proofUrl.username &&
        !proofUrl.password;
      const isConfiguredR2Url = isR2PublicObjectUrl(proofUrl);

      if (proof.kind === "pdf" && (isLegacyCloudinaryUrl || isConfiguredR2Url)) {
        const fileResponse = await fetch(proofUrl, {
          cache: "no-store",
          signal: AbortSignal.timeout(15_000),
        });

        if (fileResponse.status === 401) {
          return NextResponse.json(
            {
              error:
                "O armazenamento bloqueou este PDF. Verifique a política de acesso público ou reenvie o comprovativo.",
            },
            { status: 503 }
          );
        }

        if (!fileResponse.ok) {
          console.error(
            "Proof file download failed:",
            fileResponse.status
          );
          return NextResponse.json(
            { error: "Não foi possível carregar o comprovativo PDF." },
            { status: 502 }
          );
        }

        const bytes = new Uint8Array(await fileResponse.arrayBuffer());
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

      return NextResponse.redirect(resolvedProofUrl, 302);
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
    if (
      error instanceof Error &&
      error.message === "R2_PUBLIC_URL_INVALID"
    ) {
      return NextResponse.json(
        {
          error:
            "R2_PUBLIC_URL deve ser o domínio público do bucket (r2.dev ou domínio personalizado), não o endpoint da API S3.",
        },
        { status: 503 }
      );
    }
    return handleCourseApiError(error);
  }
}
