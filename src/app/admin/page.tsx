import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { AdminTeachers } from "@/components/admin/AdminTeachers";
import { SiteHeader } from "@/components/site/SiteChrome";
import { isAdmin } from "@/lib/server/admin";
import { currentUser } from "@/lib/server/session";

export const metadata: Metadata = { title: "Admin", robots: { index: false } };

async function Gate() {
  const user = await currentUser();
  if (!isAdmin(user)) notFound();
  return <AdminTeachers />;
}

export default function AdminPage() {
  return (
    <>
      <SiteHeader />
      <main className="mx-auto min-h-dvh max-w-[960px] px-4 py-8 sm:px-6 sm:py-12">
        <h1 className="text-4xl font-semibold text-ink">Teachers</h1>
        <p className="mt-2 text-muted">
          Pause a teacher account to stop it signing in and managing classes.
          Their classes stay as they are.
        </p>
        <Suspense
          fallback={
            <div
              className="skeleton mt-8 h-64 rounded-card"
              aria-hidden="true"
            />
          }
        >
          <Gate />
        </Suspense>
      </main>
    </>
  );
}
