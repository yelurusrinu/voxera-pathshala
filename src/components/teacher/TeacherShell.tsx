import Link from "next/link";
import { redirect } from "next/navigation";
import type { ReactNode } from "react";
import { BookOpen, GraduationCap, UserRound } from "lucide-react";
import { Logo } from "@/components/Logo";
import { currentUser } from "@/lib/server/session";

export const primaryLink =
  "inline-flex min-h-11 items-center justify-center gap-2 rounded-btn bg-accent-fill px-4 text-[0.95rem] font-semibold text-on-accent hover:bg-accent-fill-strong";
export const secondaryLink =
  "inline-flex min-h-11 items-center justify-center gap-2 rounded-btn border border-line bg-surface px-4 text-[0.95rem] font-semibold text-ink hover:border-violet/60 hover:text-violet-strong";
const navLink =
  "inline-flex min-h-11 items-center gap-2 rounded-btn px-3 text-[0.95rem] font-semibold text-ink hover:bg-soft hover:text-violet-strong";

export function TeacherShell({ children }: { children: ReactNode }) {
  return (
    <div className="min-h-dvh overflow-x-clip bg-bg">
      <header className="border-b border-line/60 pt-[env(safe-area-inset-top)]">
        <div className="mx-auto flex h-16 max-w-[1180px] items-center justify-between gap-2 px-4 sm:px-6">
          <Link
            href="/teacher"
            className="inline-flex min-h-11 items-center gap-3 rounded-btn"
          >
            <Logo tagline={false} size={28} />
            <span className="hidden border-l border-line pl-3 font-display text-lg font-semibold text-ink min-[420px]:inline">
              for Teachers
            </span>
            <span className="sr-only min-[420px]:hidden">
              Pathshala for Teachers, my classes
            </span>
          </Link>
          <nav aria-label="Teacher" className="flex items-center gap-1">
            <Link href="/teacher" className={navLink}>
              <GraduationCap
                size={18}
                aria-hidden="true"
                className="text-violet-strong"
              />
              <span className="max-[479px]:sr-only">Classes</span>
            </Link>
            <Link href="/teacher/account" className={navLink}>
              <UserRound
                size={18}
                aria-hidden="true"
                className="text-violet-strong"
              />
              <span className="max-[479px]:sr-only">Account</span>
            </Link>
          </nav>
        </div>
      </header>
      <main className="mx-auto min-w-0 max-w-[1180px] overflow-x-clip px-4 py-8 sm:px-6 sm:py-10">
        {children}
      </main>
    </div>
  );
}

export function TeacherSkeleton() {
  return (
    <div
      role="status"
      aria-label="Loading"
      className="flex animate-pulse flex-col gap-6"
    >
      <div className="h-4 w-28 rounded-full bg-soft" />
      <div className="h-9 w-64 max-w-full rounded-xl bg-soft" />
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {[0, 1, 2].map((i) => (
          <div
            key={i}
            className="h-36 rounded-2xl border border-line/60 bg-surface"
          />
        ))}
      </div>
    </div>
  );
}

export async function TeacherGuard({
  next,
  children,
}: {
  next: string;
  children: ReactNode;
}) {
  const user = await currentUser();
  if (!user) redirect(`/teacher/login?next=${encodeURIComponent(next)}`);
  if (user.role !== "teacher") return <TeacherOnly />;
  return children;
}

export function TeacherOnly() {
  return (
    <div className="mx-auto flex max-w-[520px] flex-col items-center py-10 text-center">
      <p className="text-sm font-semibold text-violet-strong">For teachers</p>
      <h1 className="mt-2 font-display text-3xl font-semibold text-ink">
        This page is for teachers
      </h1>
      <p className="mt-3 text-base leading-relaxed text-muted">
        You are signed in with a student account, so there is nothing to see
        here. Your books and homework are in your library.
      </p>
      <div className="mt-6 flex flex-wrap justify-center gap-3">
        <Link href="/library" className={primaryLink}>
          <BookOpen size={18} aria-hidden="true" /> Go to my library
        </Link>
      </div>
    </div>
  );
}
