"use client";

import { AudioLines } from "lucide-react";
import { useEffect, useState } from "react";
import { clearRecordings, countRecordings } from "@/lib/voice/recordings";

export function SavedNarrations() {
  const [count, setCount] = useState<number | null>(null);

  useEffect(() => {
    let cancelled = false;
    void countRecordings().then((n) => {
      if (!cancelled) setCount(n);
    });
    return () => {
      cancelled = true;
    };
  }, []);

  return (
    <div className="mt-5 flex items-center justify-between gap-3 rounded-xl border border-line px-3 py-2.5">
      <span className="flex items-center gap-2.5 text-sm text-ink">
        <AudioLines size={16} className="text-violet" />
        <span className="flex flex-col leading-tight">
          Saved narrations
          <span className="text-xs text-muted">
            {count === null ? "Counting…" : `${count} passage${count === 1 ? "" : "s"} · replayed without using tokens`}
          </span>
        </span>
      </span>
      <button
        type="button"
        disabled={!count}
        onClick={() => {
          void clearRecordings().then(() => setCount(0));
        }}
        className="rounded-full px-2.5 py-1 text-xs text-muted transition hover:bg-soft hover:text-ink disabled:opacity-40"
      >
        Clear
      </button>
    </div>
  );
}
