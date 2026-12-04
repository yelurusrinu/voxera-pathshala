import type { Metadata } from "next";
import { Suspense } from "react";
import { AuthShell } from "@/components/auth/AuthShell";
import { VerifiedNotice, AuthLink } from "@/components/auth/AuthForms";

export const metadata: Metadata = { title: "Email confirmed" };

export default function Page() {
  return (
    <AuthShell
      title="Email confirmed"
      subtitle="You are all set."
      footer={
        <>
           <AuthLink href="/">Back to home</AuthLink>
        </>
      }
    >
      <Suspense fallback={<div className="skeleton h-80 rounded-card" aria-hidden="true" />}>
        <VerifiedNotice />
      </Suspense>
    </AuthShell>
  );
}
