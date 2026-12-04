import type { Metadata } from "next";
import { Suspense } from "react";
import { Preview } from "@/components/teacher/Preview";
import { TeacherGuard, TeacherShell, TeacherSkeleton } from "@/components/teacher/TeacherShell";

export const metadata: Metadata = { title: "Book preview" };

async function Gate({ params }: { params: Promise<{ bookId: string }> }) {
  const { bookId } = await params;
  return (
    <TeacherGuard next={`/teacher/preview/${bookId}`}>
      <Preview bookId={bookId} />
    </TeacherGuard>
  );
}

export default function PreviewPage({ params }: { params: Promise<{ bookId: string }> }) {
  return (
    <TeacherShell>
      <Suspense fallback={<TeacherSkeleton />}>
        <Gate params={params} />
      </Suspense>
    </TeacherShell>
  );
}
