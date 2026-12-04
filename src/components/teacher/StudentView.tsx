"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { ArrowLeft, Check, CircleHelp, MessageCircleQuestion, X } from "lucide-react";
import { Card, Chip, SectionTitle } from "@/components/ui";
import { fetchStudent, type ChapterProgress, type StudentDetail, type TestAttempt } from "./api";
import { Loading, Problem, bookTitle, dateText, useChapterTitleMap } from "./shared";

export function StudentView({ classId, userId }: { classId: string; userId: string }) {
  const [data, setData] = useState<StudentDetail | null>(null);
  const [error, setError] = useState<unknown>(null);
  useEffect(() => {
    fetchStudent(classId, userId)
      .then(setData)
      .catch(setError);
  }, [classId, userId]);

  const bookIds = useMemo(() => [...new Set([...(data?.progress ?? []), ...(data?.tests ?? []), ...(data?.doubts ?? [])].map((r) => r.bookId))], [data]);
  const label = useChapterTitleMap(bookIds);

  if (error) return <Problem error={error} back={false} />;
  if (!data) return <Loading label="Loading the student…" />;

  const chapterLabel = (bookId: string, n: number | null) => (n === null ? `${bookTitle(bookId)} · Whole book` : label(bookId, n));
  return (
    <div className="flex flex-col gap-12">
      <div>
        <Link href={`/teacher/classes/${classId}`} className="-ml-1 inline-flex min-h-11 items-center gap-2 rounded-btn px-1 font-semibold text-muted hover:text-ink">
          <ArrowLeft size={18} aria-hidden="true" /> Back to the class
        </Link>
        <h1 className="mt-2 font-display text-[1.75rem] font-semibold leading-tight text-ink sm:text-[2.25rem]">{data.student.name || "Student"}</h1>
        <p className="mt-1 text-base text-muted">
          {[data.student.grade && `Class ${data.student.grade}`, data.student.joinedAt && `Joined ${dateText(data.student.joinedAt)}`].filter(Boolean).join(" · ")}
          {data.student.grade || data.student.joinedAt ? " · " : ""}Only this class&apos;s books are shown.
        </p>
      </div>

      <section aria-labelledby="chapters" className="flex flex-col gap-4">
        <SectionTitle id="chapters" title="Chapters" hint="How far this student has read in each chapter." />
        {data.progress.length === 0 ? (
          <p className="text-muted">No reading yet.</p>
        ) : (
          <Card>
            <ul className="flex flex-col divide-y divide-line/70">
              {data.progress.map((p) => (
                <ChapterRow key={`${p.bookId}#${p.chapter}`} p={p} label={chapterLabel(p.bookId, p.chapter)} />
              ))}
            </ul>
          </Card>
        )}
      </section>

      <section aria-labelledby="tests" className="flex flex-col gap-4">
        <SectionTitle id="tests" title="Quizzes and tests" hint="Open an attempt to see each answer." />
        {data.tests.length === 0 ? (
          <p className="text-muted">No quizzes or tests yet.</p>
        ) : (
          <ul className="flex flex-col gap-3">
            {data.tests.map((t) => (
              <TestItem key={t.id} t={t} label={chapterLabel(t.bookId, t.chapter)} />
            ))}
          </ul>
        )}
      </section>

      <section aria-labelledby="doubts" className="flex flex-col gap-4">
        <SectionTitle id="doubts" title="Questions asked" hint="What this student asked the tutor, and the answer they got." />
        {data.doubts.length === 0 ? (
          <p className="text-muted">No questions yet.</p>
        ) : (
          <ul className="flex flex-col gap-4">
            {data.doubts.map((d, i) => (
              <li key={d.id || i} className="flex gap-3">
                <MessageCircleQuestion size={20} aria-hidden="true" className="mt-0.5 shrink-0 text-violet-strong" />
                <div className="min-w-0">
                  <p className="break-words text-ink">{d.text}</p>
                  {d.answer && <p className="mt-1 break-words rounded-btn bg-soft px-3 py-2 text-sm text-muted">{d.answer}</p>}
                  <p className="mt-1 text-sm text-muted">
                    {chapterLabel(d.bookId, d.lesson)}
                    {d.source === "test" ? " · during a test" : ""}
                    {d.createdAt ? ` · ${dateText(d.createdAt)}` : ""}
                  </p>
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}

function ChapterRow({ p, label }: { p: ChapterProgress; label: string }) {
  return (
    <li className="flex items-center gap-3 py-3">
      <span className="min-w-0 flex-1">
        <span className="block font-semibold text-ink">{label}</span>
        {p.updatedAt && <span className="text-sm text-muted">Last read {dateText(p.updatedAt)}</span>}
      </span>
      {p.finished ? (
        <Chip tone="success" icon={<Check size={14} aria-hidden="true" />}>
          Finished
        </Chip>
      ) : (
        <Chip tone="neutral">Reading</Chip>
      )}
    </li>
  );
}

function TestItem({ t, label }: { t: TestAttempt; label: string }) {
  const pct = t.score !== null && t.total ? Math.round((t.score / t.total) * 100) : null;
  const when = t.finishedAt ?? t.startedAt;
  return (
    <li>
      <Card padded={false}>
        <details className="group">
          <summary className="flex min-h-14 cursor-pointer list-none items-center gap-3 p-4 sm:px-5 [&::-webkit-details-marker]:hidden">
            <span className="min-w-0 flex-1">
              <span className="block font-semibold text-ink">{label}</span>
              <span className="text-sm text-muted">
                {t.kind === "test" ? "Test" : "Quiz"}
                {when ? ` · ${dateText(when)}` : ""}
                {t.status === "in_progress" ? " · Not finished" : ""}
              </span>
            </span>
            {t.score !== null && t.total !== null && (
              <Chip tone={pct !== null && pct >= 60 ? "success" : "warn"}>
                {t.score} of {t.total}
              </Chip>
            )}
          </summary>
          <ol className="flex flex-col gap-3 border-t border-line/70 p-4 sm:px-5">
            {t.rows.length === 0 && <li className="text-muted">The answers are not available.</li>}
            {t.rows.map((r, i) => (
              <li key={i} className="flex gap-3">
                {r.right === true ? (
                  <Check size={20} aria-label="Right" className="mt-0.5 shrink-0 text-success" />
                ) : r.right === false ? (
                  <X size={20} aria-label="Wrong" className="mt-0.5 shrink-0 text-danger" />
                ) : (
                  <CircleHelp size={20} aria-label="Not marked" className="mt-0.5 shrink-0 text-muted" />
                )}
                <div className="min-w-0 text-sm">
                  <p className="break-words font-semibold text-ink">
                    {i + 1}. {r.question || "Question"}
                  </p>
                  <p className="break-words text-muted">Answered: {r.given ?? "No answer"}</p>
                  {r.right === false && r.correct && <p className="break-words text-ink">Right answer: {r.correct}</p>}
                </div>
              </li>
            ))}
          </ol>
        </details>
      </Card>
    </li>
  );
}
