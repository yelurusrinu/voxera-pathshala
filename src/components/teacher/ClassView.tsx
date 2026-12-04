"use client";

import Link from "next/link";
import { useCallback, useEffect, useState, useSyncExternalStore } from "react";
import { ArrowLeft, Check, Copy, Eye, Pencil, Share2 } from "lucide-react";
import { useConfirm } from "@/components/site/ConfirmDialog";
import { Button, Card, SectionTitle, TextField } from "@/components/ui";
import {
  fetchClass,
  fetchProgress,
  patchClass,
  errorText,
  type Assignment,
  type Progress,
  type Student,
  type TeacherClass,
} from "./api";
import { ClassNotesEditor, Homework } from "./ClassWork";
import { DoubtsPanel, ProgressTable } from "./ProgressPanel";
import { Announcements, Students } from "./Roster";
import {
  BookCover,
  Err,
  Loading,
  Problem,
  catalogBook,
  bookName,
  dateText,
  textLink,
} from "./shared";

interface Detail {
  class: TeacherClass;
  students: Student[];
  assignments: Assignment[];
}

export function ClassView({ id }: { id: string }) {
  const [detail, setDetail] = useState<Detail | null>(null);
  const [progress, setProgress] = useState<Progress | null>(null);
  const [progressError, setProgressError] = useState("");
  const [error, setError] = useState<unknown>(null);

  const reload = useCallback(
    () =>
      fetchClass(id).then(
        (d) => {
          setDetail(d);
          return fetchProgress(id).then(
            (p) => (setProgress(p), setProgressError("")),
            (err) => setProgressError(errorText(err)),
          );
        },
        (err) => setError(err),
      ),
    [id],
  );

  useEffect(() => {
    void reload();
  }, [reload]);

  if (error && !detail) return <Problem error={error} />;
  if (!detail) return <Loading label="Loading the class…" />;

  const cls = detail.class;
  return (
    <div className="flex min-w-0 flex-col gap-12 [&>*]:min-w-0">
      <div>
        <Link
          href="/teacher"
          className="-ml-1 inline-flex min-h-11 items-center gap-2 rounded-btn px-1 font-semibold text-muted hover:text-ink"
        >
          <ArrowLeft size={18} aria-hidden="true" /> My classes
        </Link>
        <ClassHeader
          cls={cls}
          onChange={(c) =>
            setDetail({ ...detail, class: { ...detail.class, ...c } })
          }
        />
      </div>
      <JoinCode cls={cls} />
      <ClassBooks cls={cls} />
      <Homework cls={cls} assignments={detail.assignments} onChange={reload} />
      <ProgressTable
        classId={cls.id}
        assignments={detail.assignments}
        progress={progress}
        error={progressError}
      />
      <DoubtsPanel classId={cls.id} progress={progress} />
      <Students classId={cls.id} students={detail.students} onChange={reload} />
      <ClassNotesEditor cls={cls} />
      <Announcements classId={cls.id} />
      <EndClass
        cls={cls}
        onChange={(c) =>
          setDetail({ ...detail, class: { ...detail.class, ...c } })
        }
      />
    </div>
  );
}

function ClassHeader({
  cls,
  onChange,
}: {
  cls: TeacherClass;
  onChange: (c: Partial<TeacherClass>) => void;
}) {
  const [editing, setEditing] = useState(false);
  const [name, setName] = useState(cls.name);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const patch = async (body: { name?: string }) => {
    setBusy(true);
    setError("");
    try {
      onChange(await patchClass(cls.id, body));
      setEditing(false);
    } catch (err) {
      setError(errorText(err));
    }
    setBusy(false);
  };

  return (
    <div className="mt-2 flex flex-wrap items-end justify-between gap-4">
      {editing ? (
        <form
          className="flex w-full max-w-[520px] flex-wrap items-end gap-3"
          onSubmit={(e) => {
            e.preventDefault();
            void patch({ name: name.trim() });
          }}
        >
          <TextField
            label="Class name"
            required
            maxLength={60}
            value={name}
            onChange={(e) => setName(e.target.value)}
            wrapperClassName="min-w-[220px] flex-1"
          />
          <Button type="submit" loading={busy}>
            Save
          </Button>
          <Button
            variant="ghost"
            onClick={() => (setEditing(false), setName(cls.name))}
          >
            Cancel
          </Button>
        </form>
      ) : (
        <div className="min-w-0">
          <h1 className="font-display text-[1.75rem] font-semibold leading-tight text-ink sm:text-[2.25rem]">
            {cls.name}
          </h1>
          <p className="mt-1 text-base text-muted">
            Class {cls.grade}
            {cls.subject ? ` · ${cls.subject}` : ""} · {cls.students}{" "}
            {cls.students === 1 ? "student" : "students"}
            {cls.archived
              ? " · Ended"
              : cls.endsOn
                ? ` · Ends ${dateText(cls.endsOn)}`
                : ""}
          </p>
        </div>
      )}
      {!editing && (
        <div className="flex flex-wrap gap-2">
          <Button
            variant="secondary"
            icon={<Pencil size={16} aria-hidden="true" />}
            onClick={() => setEditing(true)}
          >
            Rename
          </Button>
        </div>
      )}
      <div className="w-full">
        <Err>{error}</Err>
      </div>
    </div>
  );
}

const noSubscribe = () => () => {};

function JoinCode({ cls }: { cls: TeacherClass }) {
  const [copied, setCopied] = useState(false);
  const origin = useSyncExternalStore(
    noSubscribe,
    () => window.location.origin,
    () => "",
  );
  const shareUrl = (from: string) =>
    `https://wa.me/?text=${encodeURIComponent(`Join my class "${cls.name}" on Voxera Pathshala. Sign up or log in at ${from}/signup and enter the class code ${cls.code}.`)}`;

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(cls.code);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      setCopied(false);
    }
  };

  return (
    <section aria-labelledby="join-code">
      <Card
        tone="accent"
        className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between"
      >
        <div>
          <h2
            id="join-code"
            className="text-sm font-semibold text-violet-strong"
          >
            Class code
          </h2>
          <p
            className="mt-1 font-mono text-[2.5rem] font-semibold leading-none tracking-[0.18em] text-ink sm:text-[3rem]"
            aria-label={`Class code ${cls.code.split("").join(" ")}`}
          >
            {cls.code}
          </p>
          <p className="mt-2 text-sm text-muted">
            {cls.archived
              ? "This class has ended, so the code does not work right now."
              : "Students type this code in their library to join."}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button
            variant="secondary"
            icon={
              copied ? (
                <Check size={18} aria-hidden="true" />
              ) : (
                <Copy size={18} aria-hidden="true" />
              )
            }
            onClick={copy}
          >
            {copied ? "Copied" : "Copy code"}
          </Button>
          <a
            href={shareUrl(origin)}
            onClick={(e) =>
              (e.currentTarget.href = shareUrl(window.location.origin))
            }
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex min-h-11 items-center gap-2 rounded-btn bg-accent-fill px-4 text-[0.95rem] font-semibold text-on-accent hover:bg-accent-fill-strong"
          >
            <Share2 size={18} aria-hidden="true" /> Share on WhatsApp
          </a>
        </div>
      </Card>
    </section>
  );
}

function EndClass({
  cls,
  onChange,
}: {
  cls: TeacherClass;
  onChange: (c: Partial<TeacherClass>) => void;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [date, setDate] = useState(cls.endsOn ?? "");
  const [ask, dialog] = useConfirm();

  const run = async (
    body: { archived?: boolean; endsOn?: string | null },
    confirmed = true,
  ) => {
    if (!confirmed) return;
    setBusy(true);
    setError("");
    try {
      const updated = await patchClass(cls.id, body);
      onChange(updated);
      setDate(updated.endsOn ?? "");
    } catch (err) {
      setError(errorText(err));
    }
    setBusy(false);
  };

  const title = cls.archived
    ? "This class has ended"
    : cls.endsOn
      ? `This class ends on ${dateText(cls.endsOn)}`
      : "End this class";
  return (
    <section aria-labelledby="end-class" className="flex flex-col gap-4">
      <SectionTitle id="end-class" title={title} />
      <Card tone="soft">
        <ul className="list-disc space-y-1 pl-5 text-ink">
          <li>Students keep their progress and your class notes.</li>
          <li>
            Their class space becomes read-only and says &ldquo;This class has
            ended&rdquo;.
          </li>
          <li>Nobody new can join with the code.</li>
          <li>You can reopen the class whenever you like.</li>
        </ul>
        {dialog}
        {cls.archived ? (
          <div className="mt-5">
            <Button
              loading={busy}
              onClick={() => void run({ archived: false, endsOn: null })}
            >
              Reopen this class
            </Button>
          </div>
        ) : (
          <div className="mt-5 flex flex-col gap-5 border-t border-line/70 pt-5">
            <div className="flex flex-wrap items-end gap-3 text-left">
              <TextField
                label="End on a date"
                type="date"
                value={date}
                onChange={(e) => setDate(e.target.value)}
                wrapperClassName="w-full min-[420px]:w-48"
              />
              <Button
                variant="secondary"
                loading={busy}
                disabled={!date || date === cls.endsOn}
                onClick={() => void run({ endsOn: date })}
              >
                {cls.endsOn ? "Change date" : "Set end date"}
              </Button>
              {cls.endsOn && (
                <Button
                  variant="ghost"
                  loading={busy}
                  onClick={() => void run({ endsOn: null })}
                >
                  Clear date
                </Button>
              )}
            </div>
            <div className="flex flex-wrap items-center justify-between gap-3 border-t border-line/70 pt-5">
              <p className="min-w-0 flex-1 text-sm text-muted">
                Or close the class right now.
              </p>
              <Button
                variant="danger"
                loading={busy}
                onClick={async () =>
                  void run(
                    { archived: true },
                    await ask({
                      title: `End "${cls.name}" now?`,
                      message:
                        "Nobody new can join and the class space becomes read-only. You can reopen it any time.",
                      confirmLabel: "End now",
                      destructive: true,
                    }),
                  )
                }
              >
                End now
              </Button>
            </div>
          </div>
        )}
        <div className="mt-2">
          <Err>{error}</Err>
        </div>
      </Card>
    </section>
  );
}

function ClassBooks({ cls }: { cls: TeacherClass }) {
  const classId = cls.id;
  const books = cls.bookIds.map(catalogBook).filter((b) => !!b);
  if (!books.length) return null;
  return (
    <section aria-labelledby="class-books" className="flex flex-col gap-4">
      <SectionTitle
        id="class-books"
        title="Class books"
        hint="Open the original NCERT pages to check a chapter before you set homework."
      />
      <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {books.map((b) => (
          <li key={b.code}>
            <Link
              href={`/teacher/preview/ncert-${b.code}?from=${encodeURIComponent(classId)}`}
              className="block rounded-card focus-visible:outline-offset-4"
            >
              <Card interactive className="flex items-center gap-3">
                <BookCover code={b.code} size={44} />
                <span className="min-w-0 flex-1">
                  <span
                    className="block font-semibold text-ink"
                    lang={b.medium === "Hindi" ? "hi" : undefined}
                  >
                    {bookName(b)}
                  </span>
                  <span
                    className={`${textLink} inline-flex items-center gap-1 text-sm no-underline`}
                  >
                    <Eye size={16} aria-hidden="true" /> Preview pages
                  </span>
                </span>
              </Card>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}
