import type { Metadata } from "next";
import { Suspense } from "react";
import { AuthShell } from "@/components/auth/AuthShell";
import { TeacherLoginForm, AuthLink } from "@/components/auth/AuthForms";

export const metadata: Metadata = { title: "Pathshala for Teachers: Log in" };

export default function Page() {
  return (
    <AuthShell
      teacher
      title="Welcome back, teacher"
      subtitle="Log in with your organization email."
      footer={
        <>
          New to Pathshala for Teachers? <AuthLink href="/teacher/signup">Create a teacher account</AuthLink>
          <br />
          Student? <AuthLink href="/login">Log in here</AuthLink>
        </>
      }
    >
      <Suspense fallback={<div className="skeleton h-80 rounded-card" aria-hidden="true" />}>
        <TeacherLoginForm />
      </Suspense>
    </AuthShell>
  );
}
