import type { Metadata } from "next";
import { Suspense } from "react";
import { AuthShell } from "@/components/auth/AuthShell";
import { ResetForm, AuthLink } from "@/components/auth/AuthForms";

export const metadata: Metadata = { title: "Reset password" };

export default function Page() {
  return (
    <AuthShell title="Choose a new password" subtitle="Pick something you will remember, at least 8 characters." footer={<AuthLink href="/login">Back to log in</AuthLink>}>
      <Suspense fallback={<div className="skeleton h-72 rounded-card" aria-hidden="true" />}>
        <ResetForm />
      </Suspense>
    </AuthShell>
  );
}
