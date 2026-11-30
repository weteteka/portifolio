import { notFound, redirect } from "next/navigation";
import { getSessionUser } from "@/lib/auth";
import { coursesService } from "@/modules/courses/service";
import { CourseValidationError } from "@/modules/courses/validators";
import { EnrollmentDetailClient } from "./EnrollmentDetailClient";

export const dynamic = "force-dynamic";
export const fetchCache = "force-no-store";

export default async function EnrollmentDetailPage({
  params,
}: {
  params: Promise<{ id: string; enrollmentId: string }>;
}) {
  const user = await getSessionUser();
  if (!user) {
    redirect("/admin/login");
  }

  const { id, enrollmentId } = await params;

  let course;
  try {
    course = await coursesService.getAdminCourse(id);
  } catch (error) {
    if (error instanceof CourseValidationError && error.status === 404) {
      notFound();
    }
    throw error;
  }

  const enrollment = course.enrollments.find((e) => e.id === enrollmentId);
  if (!enrollment) {
    notFound();
  }

  return (
    <EnrollmentDetailClient
      course={course}
      initialEnrollment={enrollment}
      user={user}
    />
  );
}
