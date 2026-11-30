import { redirect } from "next/navigation";
import { getSessionUser, hasAnyUser } from "@/lib/auth";
import { coursesService } from "@/modules/courses/service";
import { CoursesAdminClient } from "./CoursesAdminClient";

export const instant = false;

export default async function AdminFormacoesPage() {
  if (!(await hasAnyUser())) {
    redirect("/admin/setup");
  }

  const session = await getSessionUser();
  if (!session) {
    redirect("/admin/login");
  }

  const { courses } = await coursesService.listAdminCourses();

  return (
    <CoursesAdminClient
      initialCourses={courses}
      user={{
        id: session.userId,
        email: session.email,
        name: session.name,
      }}
    />
  );
}
