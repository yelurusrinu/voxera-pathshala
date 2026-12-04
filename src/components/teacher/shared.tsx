"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { MailCheck, ShieldAlert } from "lucide-react";
import { EmptyState, Spinner } from "@/components/ui";
import { findNcertBook, type NcertBook } from "@/lib/ncert/catalog";
import { RESEND_HREF, accessProblem, errorText } from "./api";

export const selectClass = "min-h-11 w-full rounded-btn border border-line bg-surface px-3 text-base text-ink focus-visible:border-violet";
export const textLink = "font-semibold text-violet-strong underline underline-offset-2";

export const bookName = (b: NcertBook) => (b.medium === "Hindi" ? `${b.titleHi ?? b.title} (Hindi)` : b.title);
export const catalogBook = (bookId: string) => findNcertBook(bookId.replace(/^ncert-/, ""));
export const bookTitle = (bookId: string) => {
  const b = catalogBook(bookId);
  return b ? bookName(b) : bookId;
};
export const dateText = (iso: string) => new Date(iso).toLocaleDateString("en-IN", { day: "numeric", month: "short", timeZone: "UTC" });

export function since(iso: string | null): string {
  if (!iso) return "Not started yet";
  const days = Math.floor((Date.now() - new Date(iso).getTime()) / 86_400_000);
  if (days <= 0) return "Active today";
  if (days === 1) return "Active yesterday";
  return `Active ${days} days ago`;
}

export function BookCover({ code, size = 44 }: { code: string; size?: number }) {
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src={`/api/ncert/cover/${code}`}
      alt=""
      width={size}
      height={Math.round(size * 1.33)}
      loading="lazy"
      className="shrink-0 rounded-[4px] border border-line/70 bg-soft object-cover shadow-card"
      style={{ width: size, height: Math.round(size * 1.33) }}
    />
  );
}

export function CoverStack({ bookIds, size = 44 }: { bookIds: string[]; size?: number }) {
  const codes = bookIds.map((id) => catalogBook(id)?.code).filter((c): c is string => !!c);
  if (!codes.length) return null;
  return (
    <div className="flex items-end gap-2" aria-label={bookIds.map(bookTitle).join(", ")} role="img">
      {codes.map((c) => (
        <BookCover key={c} code={c} size={size} />
      ))}
    </div>
  );
}

const chapterCache = new Map<string, Promise<Record<number, string>>>();

function loadChapterTitles(bookId: string) {
  let p = chapterCache.get(bookId);
  if (!p) {
    p = fetch(`/api/books/${encodeURIComponent(bookId)}`)
      .then((r) => (r.ok ? r.json() : null))
      .then((b: { chapters?: { title?: string }[]; ncert?: { chapterFiles?: number[] } } | null) => {
        const titles: Record<number, string> = {};
        b?.chapters?.forEach((c, i) => {
          if (c.title) titles[b.ncert?.chapterFiles?.[i] ?? i + 1] = c.title;
        });
        return titles;
      })
      .catch(() => ({}));
    chapterCache.set(bookId, p);
  }
  return p;
}

export function useChapterTitles(bookId: string) {
  const [loaded, setLoaded] = useState<{ bookId: string; titles: Record<number, string> } | null>(null);
  useEffect(() => {
    if (!bookId) return;
    let live = true;
    void loadChapterTitles(bookId).then((titles) => live && setLoaded({ bookId, titles }));
    return () => {
      live = false;
    };
  }, [bookId]);
  return loaded?.bookId === bookId ? loaded.titles : {};
}

export function useChapterTitleMap(bookIds: string[]) {
  const key = bookIds.join(",");
  const [map, setMap] = useState<Record<string, Record<number, string>>>({});
  useEffect(() => {
    let live = true;
    for (const id of key ? key.split(",") : []) {
      void loadChapterTitles(id).then((titles) => live && setMap((m) => ({ ...m, [id]: titles })));
    }
    return () => {
      live = false;
    };
  }, [key]);
  return (bookId: string, lesson: number) => {
    const t = map[bookId]?.[lesson];
    return `${bookTitle(bookId)} · ${t ? `${lesson}. ${t}` : `Chapter ${lesson}`}`;
  };
}

export function Loading({ label }: { label: string }) {
  return (
    <p className="flex items-center gap-3 text-muted" role="status">
      <Spinner /> {label}
    </p>
  );
}

export function Problem({ error, back = true }: { error: unknown; back?: boolean }) {
  const access = accessProblem(error);
  if (access === "blocked") {
    return (
      <EmptyState
        icon={<ShieldAlert size={26} aria-hidden="true" />}
        title="Your teacher access is paused"
        message="An administrator has paused teacher features on this account. Your students' records are safe. Please contact your school or the Voxera team to have it switched back on."
      />
    );
  }
  if (access === "unverified") {
    return (
      <EmptyState
        icon={<MailCheck size={26} aria-hidden="true" />}
        title="Please confirm your email first"
        message="We sent a link to your organization email. Open it to switch on your teacher tools."
        action={
          <Link href={RESEND_HREF} className={textLink}>
            Send the link again
          </Link>
        }
      />
    );
  }
  const status = (error as { status?: number })?.status;
  return (
    <EmptyState
      title={status === 404 ? "We could not find that" : "Something went wrong"}
      message={status === 404 ? "It may have been removed, or it belongs to another teacher." : errorText(error)}
      action={
        back ? (
          <Link href="/teacher" className={textLink}>
            Back to my classes
          </Link>
        ) : undefined
      }
    />
  );
}

export function Err({ children }: { children: string }) {
  return children ? (
    <p role="alert" className="text-sm font-semibold text-danger">
      {children}
    </p>
  ) : null;
}

export function CardScroll({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="-mx-4 overflow-x-auto sm:-mx-5" tabIndex={0} role="region" aria-label={label}>
      {children}
    </div>
  );
}

export const stickyHead = "sticky left-0 z-10 bg-surface px-4 text-left sm:px-5";
