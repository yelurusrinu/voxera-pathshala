"use client";

import { AudioLines } from "lucide-react";
import { useEffect, useState } from "react";
import { Button } from "@/components/ui";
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
    <div className="flex items-center justify-between gap-3">
      <span className="flex min-w-0 items-center gap-3">
        <span className="grid size-11 shrink-0 place-items-center rounded-full bg-soft text-violet-strong">
          <AudioLines size={20} aria-hidden="true" />
        </span>
        <span className="flex flex-col gap-0.5 leading-tight">
          <span className="text-base font-semibold text-ink">Saved readings</span>
          <span className="text-sm text-muted">
            {count === null
              ? "Checking…"
              : count === 0
                ? "None yet. Parts read aloud are kept so they replay for free."
                : `${count} part${count === 1 ? "" : "s"} saved · replays for free`}
          </span>
        </span>
      </span>
      <Button
        variant="secondary"
        size="md"
        disabled={!count}
        onClick={() => {
          void clearRecordings().then(() => setCount(0));
        }}
      >
        Clear
      </Button>
    </div>
  );
}
