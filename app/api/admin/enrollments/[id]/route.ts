import { NextResponse } from "next/server";
import { revalidatePath } from "next/cache";
import { getSessionUser } from "@/lib/auth";
import { coursesService } from "@/modules/courses/service";
import { handleCourseApiError } from "@/modules/courses/http";
import { limitBySubject } from "@/lib/rate-limit";
import { rejectCrossOriginMutation } from "@/lib/security";

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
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
      "admin-mutations",
      session.userId,
      60,
      60_000
    );
    if (rateLimited) return rateLimited;

    let body: Record<string, unknown>;
    try {
      body = (await request.json()) as Record<string, unknown>;
    } catch {
      return NextResponse.json(
        { error: "Corpo da requisição inválido." },
        { status: 400 }
      );
    }

    const { id } = await context.params;
    const reviewMessage =
      typeof body.reviewMessage === "string" && body.reviewMessage.trim()
        ? body.reviewMessage.trim()
        : null;
    const enrollment = await coursesService.reviewEnrollment(id, body.status, reviewMessage);
    return NextResponse.json({ enrollment });
  } catch (error) {
    return handleCourseApiError(error);
  }
}

export async function DELETE(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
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
      "admin-mutations",
      session.userId,
      60,
      60_000
    );
    if (rateLimited) return rateLimited;

    const { id } = await context.params;
    const courseId = await coursesService.deleteEnrollment(id);
    revalidatePath(`/admin/formacoes/${courseId}`);
    return NextResponse.json({ success: true });
  } catch (error) {
    return handleCourseApiError(error);
  }
}
