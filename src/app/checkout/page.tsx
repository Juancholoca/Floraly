import { redirect } from "next/navigation";

import { auth } from "@/lib/auth";
import CheckoutClient from "./checkout-client";

export const dynamic = "force-dynamic";

export default async function CheckoutPage() {
  const session = await auth();

  if (!session?.user?.id) {
    redirect(`/login?callbackUrl=${encodeURIComponent("/checkout")}`);
  }

  if (session.user.role !== "Cliente") {
    redirect("/");
  }

  return <CheckoutClient />;
}
