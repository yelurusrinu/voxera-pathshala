"use client";

import Link from "next/link";
import { useState } from "react";
import { MessageCircleQuestion } from "lucide-react";
import { Formulas } from "@/components/home/Formulas";
import { Chip } from "@/components/ui";
import type { Doubt } from "./api";
import { stampText, textLink } from "./shared";

export interface DoubtGroup {
  key: string;
  first: Doubt;
  count: number;
  students: { id: string | null; name: string }[];
}

const normalize = (text: string) =>
  text
    .toLowerCase()
    .replace(/\s+/g, " ")
    .replace(/[?.!\s]+$/, "")
    .trim();

export function groupDoubts(doubts: Doubt[]): DoubtGroup[] {
  const groups = new Map<string, DoubtGroup>();
  for (const d of doubts) {
    const key = `${d.bookId}#${d.lesson}#${normalize(d.text)}`;
    const group = groups.get(key) ?? { key, first: d, count: 0, students: [] };
    group.count += 1;
    if (!group.first.answer && d.answer) group.first = d;
    if (
      !group.students.some(
        (s) => s.id === d.studentId && s.name === d.studentName,
      )
    )
      group.students.push({ id: d.studentId, name: d.studentName });
    groups.set(key, group);
  }
  return [...groups.values()];
}

export function DoubtRow({
  group,
  classId,
  label,
}: {
  group: DoubtGroup;
  classId: string;
  label: (b: string, l: number) => string;
}) {
  const [open, setOpen] = useState(false);
  const d = group.first;
  const named = group.students.filter((s) => s.name);
  return (
    <li className="flex min-w-0 gap-3">
      <MessageCircleQuestion
        size={20}
        aria-hidden="true"
        className="mt-0.5 shrink-0 text-violet-strong"
      />
      <div className="min-w-0 flex-1">
        <p
          className={
            open
              ? "break-words font-semibold text-ink"
              : "truncate font-semibold text-ink"
          }
        >
          <Formulas text={d.text} />
        </p>
        <p className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-sm text-muted">
          {group.count > 1 && <Chip tone="accent">{group.count} times</Chip>}
          {named.map((s, i) => (
            <span key={`${s.id}${s.name}`}>
              {i > 0 && ", "}
              {s.id ? (
                <Link
                  href={`/teacher/classes/${classId}/students/${encodeURIComponent(s.id)}`}
                  className={textLink}
                >
                  {s.name}
                </Link>
              ) : (
                s.name
              )}
            </span>
          ))}
          {d.source === "test" && <span>during a test</span>}
        </p>
        <p className="truncate text-sm text-muted">
          {label(d.bookId, d.lesson)}
        </p>
        {d.createdAt && (
          <p className="text-sm text-muted">{stampText(d.createdAt)}</p>
        )}
        {d.answer && (
          <>
            <button
              type="button"
              aria-expanded={open}
              onClick={() => setOpen((v) => !v)}
              className={`${textLink} inline-flex min-h-9 items-center text-sm`}
            >
              {open ? "Hide answer" : "Show answer"}
            </button>
            {open && (
              <p className="mt-1 break-words rounded-btn bg-soft px-3 py-2 text-sm text-muted">
                <Formulas text={d.answer} />
              </p>
            )}
          </>
        )}
      </div>
    </li>
  );
}
