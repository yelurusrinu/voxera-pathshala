"use client";

import { BookOpen, GraduationCap, MessageCircle, SearchX } from "lucide-react";
import { useEffect, useRef } from "react";
import { cx } from "@/components/ui";
import type { Entry } from "@/hooks/useVoxera";

export function Transcript({
  entries,
  onOpenPassage,
}: {
  entries: Entry[];
  onOpenPassage: (chunkIndex: number) => void;
}) {
  const endRef = useRef<HTMLLIElement>(null);

  useEffect(() => {
    endRef.current?.scrollIntoView({ block: "end", behavior: "smooth" });
  }, [entries]);

  if (entries.length === 0) {
    return (
      <div className="flex flex-col items-center px-6 py-12 text-center">
        <span className="grid size-14 place-items-center rounded-full bg-violet-soft text-violet-strong">
          <MessageCircle size={26} aria-hidden="true" />
        </span>
        <p className="mt-4 font-display text-xl font-semibold text-ink">No messages yet</p>
        <p className="mt-1.5 max-w-[18rem] text-[0.95rem] leading-relaxed text-muted">
          Start the lesson or type a doubt. Everything you and the teacher say shows up here.
        </p>
      </div>
    );
  }

  return (
    <ol className="flex flex-col gap-5" aria-live="polite" aria-label="Chat with the teacher">
      {entries.map((e) => {
        const mine = e.role === "user";
        return (
          <li key={e.id} className={cx("flex flex-col", mine ? "items-end" : "items-start")}>
            <span className="mb-1.5 flex items-center gap-1.5 px-1 text-xs font-semibold text-muted">
              {!mine && (
                <span className="grid size-5 place-items-center rounded-full bg-violet-soft text-violet-strong">
                  <GraduationCap size={12} aria-hidden="true" />
                </span>
              )}
              {mine ? "You" : "Teacher"}
            </span>
            <p
              className={cx(
                "max-w-[88%] whitespace-pre-wrap rounded-[20px] px-4 py-2.5 text-base leading-relaxed",
                mine ? "rounded-br-md bg-violet text-on-accent shadow-raise" : "rounded-tl-md bg-soft text-ink",
                !e.final && "opacity-70",
              )}
            >
              {e.text || "…"}
            </p>

            {e.searched && e.passages && e.passages.length === 0 && (
              <p className="mt-2 flex items-center gap-2 px-1 text-sm text-muted">
                <SearchX size={16} aria-hidden="true" /> Looked in the book but found nothing that matches.
              </p>
            )}

            {e.passages && e.passages.length > 0 && (
              <div className="mt-2.5 w-full max-w-[88%]">
                <p className="mb-1.5 px-1 text-sm font-semibold text-cite-ink">From the book · tap to open</p>
                <ul className="flex flex-col gap-2">
                  {e.passages.map((p) => (
                    <li key={p.chunkIndex}>
                      <button
                        type="button"
                        onClick={() => onOpenPassage(p.chunkIndex)}
                        className="w-full rounded-btn border border-paper-line border-l-[3px] border-l-violet bg-paper px-3.5 py-2.5 text-left shadow-raise transition-[box-shadow,transform] duration-150 hover:-translate-y-px hover:shadow-lift"
                      >
                        <span className="mb-1 flex items-center gap-1.5 text-sm font-medium text-cite-ink">
                          <BookOpen size={14} aria-hidden="true" />
                          {p.chapterTitle} · part {p.chunkIndex + 1}
                        </span>
                        <span className="line-clamp-3 font-serif text-sm leading-snug text-page-ink">{p.text}</span>
                      </button>
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </li>
        );
      })}
      <li ref={endRef} aria-hidden="true" />
    </ol>
  );
}
