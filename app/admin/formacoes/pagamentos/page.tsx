import { redirect } from "next/navigation";
import { getSessionUser, hasAnyUser } from "@/lib/auth";
import { coursesService } from "@/modules/courses/service";
import { PaymentMethodsClient } from "./PaymentMethodsClient";

export const instant = false;

export default async function PaymentMethodsPage() {
  if (!(await hasAnyUser())) {
    redirect("/admin/setup");
  }

  const session = await getSessionUser();
  if (!session) redirect("/admin/login");

  const methods = await coursesService.listPaymentMethods();

  return (
    <PaymentMethodsClient
      initialMethods={methods}
      user={{
        id: session.userId,
        email: session.email,
        name: session.name,
      }}
    />
  );
}
