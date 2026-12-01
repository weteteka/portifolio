import { NextRequest } from "next/server";
import { coursesService } from "@/modules/courses/service";
import {
  guardPublicRequest,
  handleCorsPreflight,
  handleCourseApiError,
  jsonPublic,
} from "@/modules/courses/http";

export async function OPTIONS(request: NextRequest) {
  return handleCorsPreflight(request);
}

export async function GET(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const blocked = await guardPublicRequest(
    request,
    "public-courses-detail",
    60
  );
  if (blocked) return blocked;

  try {
    const { id } = await context.params;
    const [course, paymentMethods] = await Promise.all([
      coursesService.getPublicCourse(id),
      coursesService.listPublicPaymentMethods(),
    ]);
    return jsonPublic(request, { course, paymentMethods }, 200);
  } catch (error) {
    return handleCourseApiError(error, request);
  }
}
