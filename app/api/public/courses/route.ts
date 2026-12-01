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

export async function GET(request: NextRequest) {
  const blocked = await guardPublicRequest(
    request,
    "public-courses-list",
    60
  );
  if (blocked) return blocked;

  try {
    const level = request.nextUrl.searchParams.get("level");
    const result = await coursesService.listPublicCourses(level);
    return jsonPublic(request, result, 200);
  } catch (error) {
    return handleCourseApiError(error, request);
  }
}
