import { NextResponse } from "next/server";
import { getSessionUser } from "@/lib/auth";
import { coursesService } from "@/modules/courses/service";
import { handleCourseApiError } from "@/modules/courses/http";

export async function DELETE(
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
    await coursesService.deletePaymentMethod(id);
    return NextResponse.json({ success: true });
  } catch (error) {
    return handleCourseApiError(error);
  }
}
