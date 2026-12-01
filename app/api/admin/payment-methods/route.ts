import { NextResponse } from "next/server";
import { getSessionUser } from "@/lib/auth";
import { coursesService } from "@/modules/courses/service";
import { handleCourseApiError } from "@/modules/courses/http";
import { limitBySubject } from "@/lib/rate-limit";
import { rejectCrossOriginMutation } from "@/lib/security";

export async function GET() {
  try {
    const session = await getSessionUser();
    if (!session) {
      return NextResponse.json(
        { error: "Acesso não autorizado." },
        { status: 401 }
      );
    }

    const methods = await coursesService.listPaymentMethods();
    return NextResponse.json({ methods });
  } catch (error) {
    return handleCourseApiError(error);
  }
}

export async function POST(request: Request) {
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

    const method = await coursesService.upsertPaymentMethod(body);
    return NextResponse.json({ method }, { status: 200 });
  } catch (error) {
    return handleCourseApiError(error);
  }
}
