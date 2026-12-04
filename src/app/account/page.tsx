import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { AccountView } from "@/components/account/AccountView";
import { currentUser } from "@/lib/server/session";

export const metadata: Metadata = { title: "My account" };

async function Gate() {
  const user = await currentUser();
  if (user?.role === "teacher") redirect("/teacher/account");
  return <AccountView />;
}

export default function AccountPage() {
  return (
    <Suspense fallback={<div className="skeleton mx-auto mt-16 h-64 max-w-[720px] rounded-card" aria-hidden="true" />}>
      <Gate />
    </Suspense>
  );
}
