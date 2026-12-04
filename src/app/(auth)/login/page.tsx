import type { Metadata } from "next";
import { Suspense } from "react";
import { AuthShell } from "@/components/auth/AuthShell";
import { LoginForm, AuthLink, SwitchLink } from "@/components/auth/AuthForms";

export const metadata: Metadata = { title: "Log in" };

export default function Page() {
  return (
    <AuthShell
      title="Welcome back"
      subtitle="Log in to carry on with your books."
      footer={
        <>
          New here?{" "}
          <Suspense
            fallback={<AuthLink href="/signup">Create an account</AuthLink>}
          >
            <SwitchLink href="/signup">Create an account</SwitchLink>
          </Suspense>
          <br />
          Teacher? <AuthLink href="/teacher/login">Log in at Pathshala for Teachers</AuthLink>
        </>
      }
    >
      <Suspense
        fallback={
          <div className="skeleton h-80 rounded-card" aria-hidden="true" />
        }
      >
        <LoginForm />
      </Suspense>
    </AuthShell>
  );
}
