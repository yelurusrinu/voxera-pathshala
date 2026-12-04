import type { Metadata } from "next";
import { Suspense } from "react";
import { TeacherHome } from "@/components/teacher/TeacherHome";
import { TeacherGuard, TeacherShell, TeacherSkeleton } from "@/components/teacher/TeacherShell";
import { currentUser } from "@/lib/server/session";

export const metadata: Metadata = { title: "Pathshala for Teachers" };

async function Gate() {
  const user = await currentUser();
  return (
    <TeacherGuard next="/teacher">
      <TeacherHome name={user?.name ?? ""} />
    </TeacherGuard>
  );
}

export default function TeacherPage() {
  return (
    <TeacherShell>
      <Suspense fallback={<TeacherSkeleton />}>
        <Gate />
      </Suspense>
    </TeacherShell>
  );
}
