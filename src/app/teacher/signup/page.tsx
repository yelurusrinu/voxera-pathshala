import type { Metadata } from "next";
import { Suspense } from "react";
import { AuthShell } from "@/components/auth/AuthShell";
import { TeacherSignupForm, AuthLink } from "@/components/auth/AuthForms";

export const metadata: Metadata = { title: "Pathshala for Teachers: Sign up" };

export default function Page() {
  return (
    <AuthShell
      teacher
      title="Pathshala for Teachers"
      subtitle="Make classes for your students. Free for teachers."
      footer={
        <>
          Already have a teacher account? <AuthLink href="/teacher/login">Log in</AuthLink>
          <br />
          Student? <AuthLink href="/login">Log in here</AuthLink>
        </>
      }
    >
      <Suspense fallback={<div className="skeleton h-80 rounded-card" aria-hidden="true" />}>
        <TeacherSignupForm />
      </Suspense>
    </AuthShell>
  );
}
