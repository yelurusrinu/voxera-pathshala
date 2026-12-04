"use client";

import { GraduationCap } from "lucide-react";
import { useEffect, useState } from "react";
import { cx } from "@/components/ui";

interface ClassNote {
  id: string;
  className: string;
  teacherName: string;
  text: string;
  updatedAt: string;
}

// lesson is the 1-based NCERT chapter number (contracts v4).
export function ClassNotes({
  bookId,
  lesson,
  className,
}: {
  bookId: string;
  lesson: number;
  className?: string;
}) {
  const [notes, setNotes] = useState<{ key: string; list: ClassNote[] } | null>(
    null,
  );
  const key = `${bookId}#${lesson}`;

  useEffect(() => {
    if (!bookId.startsWith("ncert-") || !Number.isInteger(lesson) || lesson < 1)
      return;
    const ctrl = new AbortController();
    fetch(
      `/api/class-notes?book=${encodeURIComponent(bookId)}&lesson=${lesson}`,
      { signal: ctrl.signal },
    )
      .then((r) => (r.ok ? (r.json() as Promise<ClassNote[]>) : []))
      .then((list) => setNotes({ key, list: Array.isArray(list) ? list : [] }))
      .catch(() => {});
    return () => ctrl.abort();
  }, [bookId, lesson, key]);

  const list = notes?.key === key ? notes.list : [];
  if (!list.length) return null;

  return (
    <section
      aria-label="Notes from your teacher"
      className={cx(
        "rounded-card border border-violet/25 bg-violet-soft p-4",
        className,
      )}
    >
      <h3 className="flex items-center gap-2 font-display text-lg font-semibold text-ink">
        <GraduationCap
          size={20}
          aria-hidden="true"
          className="text-violet-strong"
        />
        From your teacher
      </h3>
      <ul className="mt-3 flex flex-col gap-3">
        {list.map((n) => (
          <li key={n.id} className="rounded-btn bg-surface px-3.5 py-3">
            <p className="whitespace-pre-wrap break-words text-[0.95rem] leading-relaxed text-ink">
              {n.text}
            </p>
            <p className="mt-2 text-sm text-muted">
              {n.teacherName || "Your teacher"} · {n.className}
            </p>
          </li>
        ))}
      </ul>
    </section>
  );
}
