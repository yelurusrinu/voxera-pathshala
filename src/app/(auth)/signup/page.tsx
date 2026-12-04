import type { Metadata } from "next";
import { Suspense } from "react";
import { AuthShell } from "@/components/auth/AuthShell";
import { SignupForm, AuthLink, SwitchLink } from "@/components/auth/AuthForms";

export const metadata: Metadata = { title: "Sign up" };

export default function Page() {
  return (
    <AuthShell
      title="Create your account"
      subtitle="Free for students. Your class and notes follow you on every device."
      footer={
        <>
          Already have an account?{" "}
          <Suspense fallback={<AuthLink href="/login">Log in</AuthLink>}>
            <SwitchLink href="/login">Log in</SwitchLink>
          </Suspense>
          <br />
          Teacher? <AuthLink href="/teacher/signup">Make a teacher account</AuthLink>
        </>
      }
    >
      <Suspense
        fallback={
          <div className="skeleton h-[34rem] rounded-card" aria-hidden="true" />
        }
      >
        <SignupForm />
      </Suspense>
    </AuthShell>
  );
}
