import { notFound, redirect } from "next/navigation";
import { getSessionUser, hasAnyUser } from "@/lib/auth";
import { coursesService } from "@/modules/courses/service";
import { CourseValidationError } from "@/modules/courses/validators";
import { EnrollmentDetailClient } from "./EnrollmentDetailClient";

export const instant = false;

export default async function EnrollmentDetailPage({
  params,
}: {
  params: Promise<{ id: string; enrollmentId: string }>;
}) {
  if (!(await hasAnyUser())) {
    redirect("/admin/setup");
  }

  const session = await getSessionUser();
  if (!session) {
    redirect("/admin/login");
  }

  const { id, enrollmentId } = await params;

  let course;
  let enrollment;
  try {
    const detail = await coursesService.getAdminEnrollment(id, enrollmentId);
    course = detail.course;
    enrollment = detail.enrollment;
  } catch (error) {
    if (error instanceof CourseValidationError && error.statusCode === 404) {
      notFound();
    }
    throw error;
  }

  return (
    <EnrollmentDetailClient
      course={course}
      initialEnrollment={enrollment}
      user={{
        id: session.userId,
        email: session.email,
        name: session.name,
      }}
    />
  );
}
