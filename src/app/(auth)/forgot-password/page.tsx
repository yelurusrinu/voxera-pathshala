import type { Metadata } from "next";
import { Suspense } from "react";
import { AuthShell } from "@/components/auth/AuthShell";
import { ForgotForm, AuthLink } from "@/components/auth/AuthForms";

export const metadata: Metadata = { title: "Forgot password" };

export default function Page() {
  return (
    <AuthShell legal={false} title="Forgot your password?" subtitle="Tell us your email and we will send you a link to choose a new one." footer={<AuthLink href="/login">Back to log in</AuthLink>}>
      <Suspense fallback={<div className="skeleton h-36 rounded-card" aria-hidden="true" />}>
        <ForgotForm />
      </Suspense>
    </AuthShell>
  );
}
