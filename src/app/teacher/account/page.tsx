import type { Metadata } from "next";
import { Suspense } from "react";
import { AccountView } from "@/components/account/AccountView";
import { TeacherGuard, TeacherShell, TeacherSkeleton } from "@/components/teacher/TeacherShell";

export const metadata: Metadata = { title: "My account" };

export default function Page() {
  return (
    <TeacherShell>
      <Suspense fallback={<TeacherSkeleton />}>
        <TeacherGuard next="/teacher/account">
          <AccountView embedded />
        </TeacherGuard>
      </Suspense>
    </TeacherShell>
  );
}
