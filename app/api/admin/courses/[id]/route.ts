import { NextResponse } from "next/server";
import { getSessionUser, verifyPassword } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { coursesService } from "@/modules/courses/service";
import { handleCourseApiError } from "@/modules/courses/http";
import { limitBySubject } from "@/lib/rate-limit";
import { rejectCrossOriginMutation } from "@/lib/security";

export async function GET(
  _request: Request,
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

    const { id } = await context.params;
    const course = await coursesService.getAdminCourse(id);
    return NextResponse.json({ course });
  } catch (error) {
    return handleCourseApiError(error);
  }
}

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
    const course = await coursesService.updateCourse(id, body);
    return NextResponse.json({ course });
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
    let body: Record<string, unknown> = {};
    const bodyText = await request.text();
    if (bodyText.trim()) {
      let parsedBody: unknown;
      try {
        parsedBody = JSON.parse(bodyText);
      } catch {
        return NextResponse.json(
          { error: "Corpo da requisição inválido." },
          { status: 400 }
        );
      }
      if (
        typeof parsedBody !== "object" ||
        parsedBody === null ||
        Array.isArray(parsedBody)
      ) {
        return NextResponse.json(
          { error: "Corpo da requisição inválido." },
          { status: 400 }
        );
      }
      body = parsedBody as Record<string, unknown>;
    }

    const course = await coursesService.getAdminCourse(id);
    let approvedEnrollmentsConfirmed = false;
    if (course.enrollmentCounts.approved > 0) {
      const passwordRateLimited = await limitBySubject(
        "admin-course-delete-password",
        session.userId,
        5,
        15 * 60_000
      );
      if (passwordRateLimited) return passwordRateLimited;

      const password =
        typeof body.password === "string" ? body.password : "";
      const admin = await prisma.user.findUnique({
        where: { id: session.userId },
        select: { passwordHash: true },
      });
      if (
        !admin ||
        password.length === 0 ||
        password.length > 128 ||
        !(await verifyPassword(password, admin.passwordHash))
      ) {
        return NextResponse.json(
          { error: "Senha do administrador incorreta." },
          { status: 403 }
        );
      }

      approvedEnrollmentsConfirmed = true;
    }

    await coursesService.deleteCourse(id, approvedEnrollmentsConfirmed);
    return NextResponse.json({ success: true });
  } catch (error) {
    return handleCourseApiError(error);
  }
}
