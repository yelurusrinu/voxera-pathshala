import Link from "next/link";
import type { ReactNode } from "react";
import { Logo } from "@/components/Logo";
import { ShelfStrip } from "@/components/site/ShelfStrip";

const footerLink =
  "inline-flex min-h-11 items-center underline underline-offset-2 hover:text-ink";

export function AuthShell({
  title,
  subtitle,
  children,
  footer,
  teacher = false,
  legal = true,
}: {
  title: string;
  subtitle: string;
  children: ReactNode;
  footer?: ReactNode;
  teacher?: boolean;
  legal?: boolean;
}) {
  return (
    <div className="grid min-h-dvh bg-bg lg:grid-cols-[minmax(0,1fr)_minmax(0,1.05fr)]">
      <div className="flex min-w-0 flex-col">
        <header className="flex min-h-16 shrink-0 items-center px-4 pt-[env(safe-area-inset-top)] sm:px-8">
          <Link
            href="/"
            aria-label="Voxera Pathshala home"
            className="inline-flex min-h-11 items-center rounded-btn"
          >
            <Logo tagline={false} size={30} />
          </Link>
          {teacher && (
            <span className="ml-2.5 whitespace-nowrap rounded-full bg-violet-soft px-2.5 py-1 text-xs font-semibold text-violet-strong min-[400px]:ml-3 min-[400px]:px-3 min-[400px]:text-sm">
              for Teachers
            </span>
          )}
        </header>
        <main className="flex flex-1 flex-col items-center justify-center px-4 py-6 sm:px-8">
          <div className="w-full max-w-[420px]">
            <h1 className="font-display text-3xl font-semibold leading-tight text-ink">
              {title}
            </h1>
            <p className="mt-2 text-base text-muted">{subtitle}</p>
            <div className="mt-7">{children}</div>
            {footer && (
              <div className="mt-6 text-center text-sm text-muted">
                {footer}
              </div>
            )}
          </div>
        </main>
        {legal && (
          <footer className="px-4 pb-6 text-center text-sm text-muted sm:px-8">
            By continuing you agree to our{" "}
            <Link href="/terms" className={footerLink}>
              Terms
            </Link>{" "}
            and{" "}
            <Link href="/privacy" className={footerLink}>
              Privacy Policy
            </Link>
            .
          </footer>
        )}
      </div>
      <aside
        aria-hidden="true"
        className="hidden flex-col justify-center gap-8 bg-soft px-12 py-10 lg:flex"
      >
        <div className="mx-auto w-full max-w-[460px]">
          <p className="font-display text-3xl font-semibold leading-snug text-ink">
            {teacher
              ? "Make a class, share a code, and see how your students are doing in your books."
              : "Your NCERT books, read and explained like a teacher sits beside you."}
          </p>
          <p className="mt-3 text-base text-muted">
            {teacher
              ? "Homework, class notes and announcements in one place."
              : "Class 6 to 12. English and Hindi."}
          </p>
          <ShelfStrip count={3} className="mt-10 grid-cols-3" />
        </div>
      </aside>
    </div>
  );
}
