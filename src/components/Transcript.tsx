"use client";

import { BookOpen, SearchX } from "lucide-react";
import { useEffect, useRef } from "react";
import type { Entry } from "@/hooks/useVoxera";

export function Transcript({
  entries,
  onOpenPassage,
}: {
  entries: Entry[];
  onOpenPassage: (chunkIndex: number) => void;
}) {
  const endRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    endRef.current?.scrollIntoView({ block: "end", behavior: "smooth" });
  }, [entries]);

  if (entries.length === 0) {
    return <p className="text-sm text-muted">The conversation will appear here as you speak.</p>;
  }

  return (
    <ol className="flex flex-col gap-5" aria-live="polite">
      {entries.map((e) => (
        <li key={e.id}>
          <div className="mb-1 text-[11px] font-medium uppercase tracking-[0.14em] text-muted">
            {e.role === "user" ? "You" : "Voxera"}
          </div>
          <p
            className={`whitespace-pre-wrap text-[15px] leading-relaxed ${
              e.role === "user" ? "text-muted" : "text-ink"
            } ${e.final ? "" : "opacity-70"}`}
          >
            {e.text || "…"}
          </p>

          {e.searched && e.passages && e.passages.length === 0 && (
            <div className="mt-2 flex items-center gap-2 text-xs text-muted">
              <SearchX size={14} /> Searched the book; no matching passage was found.
            </div>
          )}

          {e.passages && e.passages.length > 0 && (
            <div className="mt-3">
              <div className="mb-1.5 text-[11px] uppercase tracking-[0.14em] text-cite-ink">From the book</div>
              <ul className="flex flex-col gap-2">
                {e.passages.map((p) => (
                  <li key={p.chunkIndex}>
                    <button
                      type="button"
                      onClick={() => onOpenPassage(p.chunkIndex)}
                      className="w-full rounded-lg border border-line bg-paper px-3 py-2 text-left transition hover:border-cite-ink/50"
                    >
                      <div className="mb-1 flex items-center gap-1.5 text-[11px] text-cite-ink">
                        <BookOpen size={12} />
                        {p.chapterTitle} · passage {p.chunkIndex + 1}
                      </div>
                      <p className="line-clamp-3 font-serif text-[13px] leading-snug text-ink/75">{p.text}</p>
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </li>
      ))}
      <div ref={endRef} />
    </ol>
  );
}
