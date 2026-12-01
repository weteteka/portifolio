import { NextRequest, connection } from "next/server";
import { coursesService } from "@/modules/courses/service";
import {
  guardPublicRequest,
  handleCorsPreflight,
  handleCourseApiError,
  jsonPublic,
  parsePublicEnrollmentBody,
} from "@/modules/courses/http";

export async function OPTIONS(request: NextRequest) {
  return handleCorsPreflight(request);
}

export async function POST(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  await connection();

  const blocked = await guardPublicRequest(
    request,
    "public-courses-enroll",
    10
  );
  if (blocked) return blocked;

  let body: Record<string, unknown>;
  try {
    body = await parsePublicEnrollmentBody(request);
  } catch (error) {
    if (error instanceof Error && error.name === "CourseValidationError") {
      return handleCourseApiError(error, request);
    }
    return jsonPublic(request, { error: "Requisição inválida." }, 400);
  }

  // Honeypot anti-bot: silenciosamente descarta se preenchido
  if (typeof body.company === "string" && body.company.trim()) {
    return jsonPublic(
      request,
      { success: true, message: "Inscrição recebida com sucesso." },
      201,
      { "Cache-Control": "no-store" }
    );
  }

  try {
    const { id } = await context.params;
    const { enrollment, whatsappUrl, trackingUrl } =
      await coursesService.createPublicEnrollment(
        id,
        body,
        request.headers.get("origin"),
        request.headers.get("idempotency-key")
      );
    return jsonPublic(
      request,
      {
        success: true,
        message: "Inscrição realizada com sucesso! Aguarde a aprovação.",
        whatsappUrl,
        trackingUrl,
        enrollment: {
          id: enrollment.id,
          courseId: enrollment.courseId,
          status: enrollment.status,
          createdAt: enrollment.createdAt,
          hasProof: enrollment.hasProof,
        },
      },
      201,
      { "Cache-Control": "no-store" }
    );
  } catch (error) {
    return handleCourseApiError(error, request);
  }
}
