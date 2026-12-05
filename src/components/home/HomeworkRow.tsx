"use client";

import { BookOpen, Check, ChevronRight, Circle, ClipboardCheck, Presentation } from "lucide-react";
import { cx, Spinner } from "@/components/ui";
import { useNcertJobs } from "@/components/NcertLibrary";
import { findNcertBook } from "@/lib/ncert/catalog";
import { dueLabel, type Assignment } from "@/lib/home/classes";

const TONE = { late: "text-danger", soon: "text-warn", later: "text-muted", none: "text-muted" };

export function HomeworkRow({ a, now, preparing, onOpen }: { a: Assignment; now: number; preparing: boolean; onOpen: () => void }) {
  const code = a.bookId.replace(/^ncert-/, "");
  const job = useNcertJobs()[code];
  const failed = preparing && job?.state === "error";
  const busy = preparing && !failed;
  const ncert = findNcertBook(code);
  const total = ncert?.chapters;
  const due = a.done ? { text: "Done", tone: "none" as const } : dueLabel(a.dueAt, now);
  const Icon = a.kind === "teach" ? Presentation : a.kind === "quiz" ? ClipboardCheck : BookOpen;
  return (
    <li>
      <button
        type="button"
        onClick={onOpen}
        disabled={busy}
        aria-busy={busy}
        className="flex min-h-14 w-full items-center gap-3 rounded-btn px-2 py-2 text-left transition-colors hover:bg-soft disabled:cursor-default disabled:hover:bg-transparent"
      >
        <span
          aria-hidden
          className={cx("flex size-6 shrink-0 items-center justify-center rounded-full border", a.done ? "border-success bg-success text-on-accent" : "border-line text-transparent")}
        >
          {a.done ? <Check size={14} strokeWidth={3} /> : <Circle size={14} />}
        </span>
        <span className="min-w-0 flex-1">
          <span className={cx("block text-base font-semibold", a.done ? "text-muted line-through decoration-1" : "text-ink")}>
            <span className="sr-only">{a.done ? "Done: " : "To do: "}</span>
            {a.title}
          </span>
          {busy ? (
            <span role="status" className="flex items-center gap-2 text-sm font-medium text-ink">
              <Spinner size={14} />
              <span className="truncate">
                Getting the book ready
                {job?.state === "running" && total ? ` · chapter ${job.chapter} of ${total}` : ""}
              </span>
            </span>
          ) : failed ? (
            <span role="alert" className="block text-sm font-medium text-danger">
              The book could not be downloaded. <span className="font-semibold underline">Try again</span>
            </span>
          ) : (
            <span className="flex flex-wrap items-center gap-x-1.5 text-sm text-muted">
              <span className="inline-flex items-center gap-1.5 whitespace-nowrap">
                <Icon size={14} aria-hidden className="shrink-0" />
                {a.kind === "teach" ? "Worked examples" : a.kind === "quiz" ? "Quiz" : "Read"} · {ncert ? `${ncert.subject} · ` : ""}Chapter {a.lesson}
              </span>
              {due.text && <span className={cx("whitespace-nowrap rounded-full bg-soft px-2 py-0.5 text-xs font-semibold", TONE[due.tone])}>{due.text}</span>}
            </span>
          )}
        </span>
        <ChevronRight size={18} aria-hidden className="shrink-0 text-muted" />
      </button>
    </li>
  );
}
