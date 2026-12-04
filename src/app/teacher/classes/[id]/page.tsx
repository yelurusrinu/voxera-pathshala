import type { Metadata } from "next";
import { Suspense } from "react";
import { ClassView } from "@/components/teacher/ClassView";
import { TeacherGuard, TeacherShell, TeacherSkeleton } from "@/components/teacher/TeacherShell";

export const metadata: Metadata = { title: "Class" };

async function Gate({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return (
    <TeacherGuard next={`/teacher/classes/${id}`}>
      <ClassView id={id} />
    </TeacherGuard>
  );
}

export default function ClassPage({ params }: { params: Promise<{ id: string }> }) {
  return (
    <TeacherShell>
      <Suspense fallback={<TeacherSkeleton />}>
        <Gate params={params} />
      </Suspense>
    </TeacherShell>
  );
}
