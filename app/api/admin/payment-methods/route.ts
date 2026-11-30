import { NextResponse } from "next/server";
import { getSessionUser } from "@/lib/auth";
import { coursesService } from "@/modules/courses/service";
import { handleCourseApiError } from "@/modules/courses/http";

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
