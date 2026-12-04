"use client";

import Link from "next/link";
import { useMemo, type ReactNode } from "react";
import { Check, TriangleAlert } from "lucide-react";
import { Card, Chip, SectionTitle } from "@/components/ui";
import type { Assignment, Progress } from "./api";
import { DoubtRow, groupDoubts } from "./DoubtList";
import { kindLabel } from "./ClassWork";
import {
  CardScroll,
  Err,
  Loading,
  bookTitle,
  since,
  stickyHead,
  useChapterTitleMap,
} from "./shared";

const cellBase = "border-t border-line/70 px-3 py-2.5";

export function ProgressTable({
  classId,
  assignments,
  progress,
  error,
}: {
  classId: string;
  assignments: Assignment[];
  progress: Progress | null;
  error: string;
}) {
  const columns = useMemo(() => [...assignments].reverse(), [assignments]);
  let body: ReactNode;
  if (error) body = <Err>{error}</Err>;
  else if (!progress) body = <Loading label="Loading progress…" />;
  else if (!progress.students.length)
    body = (
      <p className="text-muted">
        When students join with the class code, their progress shows here.
      </p>
    );
  else if (!columns.length)
    body = (
      <p className="text-muted">Set some homework to see who has done it.</p>
    );
  else {
    body = (
      <CardScroll label="Progress table, scrolls sideways">
        <table className="w-max min-w-full border-separate border-spacing-0 text-sm">
          <thead>
            <tr>
              <th
                scope="col"
                className={`${stickyHead} py-2 font-semibold text-muted`}
              >
                Student
              </th>
              <th
                scope="col"
                className="px-3 py-2 text-left font-semibold text-ink"
              >
                Done
              </th>
              <th
                scope="col"
                className="px-3 py-2 text-left font-semibold text-ink"
              >
                Best score
              </th>
              <th
                scope="col"
                className="px-3 py-2 text-left font-semibold text-ink"
              >
                Attempts
              </th>
              <th
                scope="col"
                className="px-3 py-2 text-left font-semibold text-ink"
              >
                Last active
              </th>
              {columns.map((a) => (
                <th
                  key={a.id}
                  scope="col"
                  title={a.title}
                  className="max-w-[9rem] px-3 py-2 text-left align-bottom font-semibold text-ink"
                >
                  <span className="block truncate">
                    Ch {a.lesson} · {kindLabel(a.kind)}
                  </span>
                  <span className="block truncate font-normal text-muted">
                    {bookTitle(a.bookId)}
                  </span>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {progress.students.map((s) => {
              const cells = columns.map((a) => progress.cells[s.id]?.[a.id]);
              const done = cells.filter((c) => c?.done).length;
              const scores = cells.flatMap((c) =>
                c?.score !== undefined ? [c.score] : [],
              );
              const attempts = cells.reduce(
                (n, c) => n + (c?.attempts ?? 0),
                0,
              );
              return (
                <tr key={s.id}>
                  <th scope="row" className={`${stickyHead} ${cellBase}`}>
                    <Link
                      href={`/teacher/classes/${classId}/students/${encodeURIComponent(s.id)}`}
                      className="block max-w-[10rem] truncate font-semibold text-ink underline-offset-2 hover:text-violet-strong hover:underline"
                    >
                      {s.name || "Student"}
                    </Link>
                  </th>
                  <td className={cellBase}>
                    {done} of {columns.length}
                  </td>
                  <td className={cellBase}>
                    {scores.length ? (
                      <ScoreChip score={Math.max(...scores)} />
                    ) : (
                      <span className="text-muted">—</span>
                    )}
                  </td>
                  <td className={cellBase}>{attempts}</td>
                  <td className={`${cellBase} whitespace-nowrap text-muted`}>
                    {since(s.lastActive)}
                  </td>
                  {columns.map((a, i) => (
                    <td key={a.id} className={cellBase}>
                      {cells[i]?.done ? (
                        <span className="inline-flex items-center gap-1.5">
                          <Check
                            size={18}
                            className="text-success"
                            aria-label="Done"
                          />
                          {cells[i]?.score !== undefined && (
                            <ScoreChip score={cells[i]!.score!} />
                          )}
                        </span>
                      ) : (
                        <span className="text-muted" aria-label="Not done">
                          —
                        </span>
                      )}
                    </td>
                  ))}
                </tr>
              );
            })}
          </tbody>
        </table>
      </CardScroll>
    );
  }
  return (
    <section aria-labelledby="progress" className="flex flex-col gap-4">
      <SectionTitle
        id="progress"
        title="Who has done what"
        hint="Tap a name to see that student's chapters, tests and questions. Scores show the best try."
      />
      <Card>{body}</Card>
    </section>
  );
}

const ScoreChip = ({ score }: { score: number }) => (
  <Chip tone={score >= 60 ? "success" : "warn"}>{score}%</Chip>
);

export function DoubtsPanel({
  classId,
  progress,
}: {
  classId: string;
  progress: Progress | null;
}) {
  const label = useChapterTitleMap(
    useMemo(
      () => [...new Set(progress?.doubts.map((d) => d.bookId) ?? [])],
      [progress],
    ),
  );
  if (!progress) return null;
  const { doubts, weakTopics } = progress;
  const groups = groupDoubts(doubts);
  return (
    <section aria-labelledby="asks" className="flex flex-col gap-4">
      <SectionTitle
        id="asks"
        title="What students asked"
        hint="Doubts students raised in this class's books, with their names so you can help."
      />
      {doubts.length === 0 && weakTopics.length === 0 ? (
        <p className="text-muted">No questions yet.</p>
      ) : (
        <div className="grid grid-cols-[minmax(0,1fr)] gap-6 md:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
          <ul className="flex min-w-0 flex-col gap-4">
            {doubts.length === 0 && (
              <li className="text-muted">No questions yet.</li>
            )}
            {groups.map((g) => (
              <DoubtRow key={g.key} group={g} classId={classId} label={label} />
            ))}
          </ul>
          {weakTopics.length > 0 && (
            <Card tone="soft" className="self-start">
              <h3 className="flex items-center gap-2 font-display text-lg font-semibold text-ink">
                <TriangleAlert
                  size={18}
                  aria-hidden="true"
                  className="text-warn"
                />{" "}
                Needs another look
              </h3>
              <ul className="mt-3 flex flex-col gap-2">
                {weakTopics.map((t) => (
                  <li key={`${t.bookId}#${t.lesson}`} className="text-sm">
                    <span className="font-semibold text-ink">
                      {label(t.bookId, t.lesson)}
                    </span>
                    <span className="block text-muted">
                      Average score {t.average}% · {t.students} below 60%
                    </span>
                  </li>
                ))}
              </ul>
            </Card>
          )}
        </div>
      )}
    </section>
  );
}
