import type { Metadata } from "next";
import { Suspense } from "react";
import { AuthShell } from "@/components/auth/AuthShell";
import { CheckEmail, AuthLink } from "@/components/auth/AuthForms";

export const metadata: Metadata = { title: "Check your email" };

export default function Page() {
  return (
    <AuthShell
      title="One more step"
      subtitle="Confirm your email to finish signing up."
      footer={
        <>
           <AuthLink href="/">Back to home</AuthLink>
        </>
      }
    >
      <Suspense fallback={<div className="skeleton h-80 rounded-card" aria-hidden="true" />}>
        <CheckEmail />
      </Suspense>
    </AuthShell>
  );
}
