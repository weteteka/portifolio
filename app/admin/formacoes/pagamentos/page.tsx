import { redirect } from "next/navigation";
import { getSessionUser } from "@/lib/auth";
import { coursesService } from "@/modules/courses/service";
import { PaymentMethodsClient } from "./PaymentMethodsClient";

export const dynamic = "force-dynamic";
export const fetchCache = "force-no-store";

export default async function PaymentMethodsPage() {
  const user = await getSessionUser();
  if (!user) redirect("/admin/login");

  const methods = await coursesService.listPaymentMethods();

  return <PaymentMethodsClient initialMethods={methods} user={user} />;
}
