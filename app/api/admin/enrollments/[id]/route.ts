import { NextResponse } from "next/server";
import { getSessionUser } from "@/lib/auth";
import { coursesService } from "@/modules/courses/service";
import { handleCourseApiError } from "@/modules/courses/http";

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
