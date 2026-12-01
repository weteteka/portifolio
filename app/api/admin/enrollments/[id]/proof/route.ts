import { NextResponse, connection } from "next/server";
import { getSessionUser } from "@/lib/auth";
import { coursesService } from "@/modules/courses/service";
import { handleCourseApiError } from "@/modules/courses/http";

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

    const { id } = await context.params;
    const proof = await coursesService.getEnrollmentProof(id);
    const download = new URL(request.url).searchParams.get("download") === "1";
    const disposition = download
      ? `attachment; filename="${proof.filename}"`
      : `inline; filename="${proof.filename}"`;

    if (proof.redirectUrl) {
      if (download) {
        return NextResponse.redirect(proof.redirectUrl, 302);
      }
      return NextResponse.redirect(proof.redirectUrl, 302);
    }

    return new NextResponse(new Uint8Array(proof.bytes ?? Buffer.alloc(0)), {
      status: 200,
      headers: {
        "Content-Type": proof.mimeType || "application/octet-stream",
        "Content-Disposition": disposition,
        "Cache-Control": "private, no-store",
      },
    });
  } catch (error) {
    return handleCourseApiError(error);
  }
}
