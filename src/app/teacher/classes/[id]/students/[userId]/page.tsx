import type { Metadata } from "next";
import { Suspense } from "react";
import { StudentView } from "@/components/teacher/StudentView";
import { TeacherGuard, TeacherShell, TeacherSkeleton } from "@/components/teacher/TeacherShell";

export const metadata: Metadata = { title: "Student" };

async function Gate({ params }: { params: Promise<{ id: string; userId: string }> }) {
  const { id, userId } = await params;
  return (
    <TeacherGuard next={`/teacher/classes/${id}/students/${userId}`}>
      <StudentView classId={id} userId={userId} />
    </TeacherGuard>
  );
}

export default function StudentPage({ params }: { params: Promise<{ id: string; userId: string }> }) {
  return (
    <TeacherShell>
      <Suspense fallback={<TeacherSkeleton />}>
        <Gate params={params} />
      </Suspense>
    </TeacherShell>
  );
}
