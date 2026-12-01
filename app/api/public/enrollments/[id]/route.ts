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
    "public-enrollments-detail",
    60
  );
  if (blocked) return blocked;

  try {
    const { id } = await context.params;
    const data = await coursesService.getPublicEnrollment(id);
    return jsonPublic(
      request,
      {
        enrollment: {
          id: data.enrollment.id,
          courseId: data.enrollment.courseId,
          studentName: data.enrollment.studentName,
          studentEmail: data.enrollment.studentEmail,
          studentPhone: data.enrollment.studentPhone,
          status: data.enrollment.status,
          reviewMessage: data.enrollment.reviewMessage,
          reviewedAt: data.enrollment.reviewedAt,
          proofUrl: data.enrollment.proofUrl,
          hasProof: data.enrollment.hasProof,
          createdAt: data.enrollment.createdAt,
        },
        course: data.course,
      },
      200,
      { "Cache-Control": "no-store" }
    );
  } catch (error) {
    return handleCourseApiError(error, request);
  }
}
