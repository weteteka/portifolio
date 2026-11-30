import { notFound, redirect } from "next/navigation";
import { getSessionUser, hasAnyUser } from "@/lib/auth";
import { coursesService } from "@/modules/courses/service";
import { CourseValidationError } from "@/modules/courses/validators";
import { CourseDetailClient } from "./CourseDetailClient";

export const instant = false;

export default async function AdminFormacaoDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  if (!(await hasAnyUser())) {
    redirect("/admin/setup");
  }

  const session = await getSessionUser();
  if (!session) {
    redirect("/admin/login");
  }

  const { id } = await params;

  let course;
  try {
    course = await coursesService.getAdminCourse(id);
  } catch (err) {
    if (err instanceof CourseValidationError && err.statusCode === 404) {
      notFound();
    }
    throw err;
  }

  return (
    <CourseDetailClient
      initialCourse={course}
      user={{
        id: session.userId,
        email: session.email,
        name: session.name,
      }}
    />
  );
}
