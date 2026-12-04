import Link from "next/link";
import type { ReactNode } from "react";
import { Logo } from "@/components/Logo";
import { SiteActions } from "@/components/site/SiteActions";

const footLink = "inline-flex min-h-11 items-center rounded-btn px-1 hover:text-ink hover:underline underline-offset-2";

export function SiteHeader() {
  return (
    <header className="sticky top-0 z-30 border-b border-line/60 bg-bg/95 pt-[env(safe-area-inset-top)] backdrop-blur">
      <div className="mx-auto flex h-16 max-w-[1180px] items-center justify-between gap-3 px-4 sm:px-6">
        <Link href="/" aria-label="Voxera Pathshala home" className="inline-flex min-h-11 shrink-0 items-center rounded-btn">
          <Logo tagline={false} size={30} />
        </Link>
        <SiteActions variant="header" />
      </div>
    </header>
  );
}

export function SiteFooter() {
  return (
    <footer className="border-t border-line/70">
      <div className="mx-auto flex max-w-[1180px] flex-col gap-3 px-4 py-8 text-sm text-muted sm:flex-row sm:items-center sm:justify-between sm:px-6">
        <p>NCERT textbooks belong to NCERT. Voxera Pathshala is an independent study helper.</p>
        <nav aria-label="Legal" className="flex gap-4">
          <Link href="/privacy" className={footLink}>
            Privacy
          </Link>
          <Link href="/terms" className={footLink}>
            Terms
          </Link>
        </nav>
      </div>
    </footer>
  );
}

export function LegalPage({ title, updated, children }: { title: string; updated: string; children: ReactNode }) {
  return (
    <div className="min-h-dvh">
      <SiteHeader />
      <main className="mx-auto max-w-[720px] px-4 py-10 sm:px-6 sm:py-14">
        <h1 className="font-display text-4xl font-semibold leading-tight text-ink">{title}</h1>
        <p className="mt-2 text-sm text-muted">Last updated {updated}</p>
        <div className="mt-8 text-base leading-relaxed text-ink [&_a]:font-semibold [&_a]:text-violet-strong [&_a]:underline [&_a]:underline-offset-2 [&_h2]:mb-2 [&_h2]:mt-9 [&_h2]:text-2xl [&_h2]:font-semibold [&_li]:mt-2 [&_p]:mt-3 [&_ul]:mt-3 [&_ul]:list-disc [&_ul]:pl-5">
          {children}
        </div>
      </main>
      <SiteFooter />
    </div>
  );
}
