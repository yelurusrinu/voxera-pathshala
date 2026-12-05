"use client";

import Link from "next/link";
import { useCallback, useEffect, useState, type FormEvent } from "react";
import {
  Check,
  Copy,
  KeyRound,
  Trash2,
  TriangleAlert,
  UserMinus,
} from "lucide-react";
import { Button, Card, Chip, SectionTitle } from "@/components/ui";
import {
  deleteAnnouncement,
  errorText,
  fetchAnnouncements,
  postAnnouncement,
  removeStudent,
  resetPassword,
  type Announcement,
  type Student,
} from "./api";
import { useConfirm, useToast } from "@/components/site/ConfirmDialog";
import { Err, Loading, dateText, stampText } from "./shared";

const isNew = (iso?: string) =>
  !!iso && Date.now() - new Date(iso).getTime() < 7 * 86_400_000;

export function Students({
  classId,
  students,
  onChange,
}: {
  classId: string;
  students: Student[];
  onChange: () => Promise<void>;
}) {
  const [error, setError] = useState("");
  const [reset, setReset] = useState<{
    student: Student;
    password: string;
  } | null>(null);
  const [copied, setCopied] = useState(false);
  const [ask, dialog] = useConfirm();

  const remove = async (s: Student) => {
    if (
      !(await ask({
        title: `Remove ${s.name || "this student"}?`,
        message: "They can join again with the code.",
        confirmLabel: "Remove",
        destructive: true,
      }))
    )
      return;
    try {
      await removeStudent(classId, s.id);
      await onChange();
    } catch (err) {
      setError(errorText(err));
    }
  };

  const resetFor = async (s: Student) => {
    if (
      !(await ask({
        title: `Reset password for ${s.name || "this student"}?`,
        message: "Their old password stops working.",
        confirmLabel: "Reset password",
        destructive: true,
      }))
    )
      return;
    setError("");
    setCopied(false);
    try {
      setReset({ student: s, password: await resetPassword(classId, s.id) });
    } catch (err) {
      setReset(null);
      setError(errorText(err));
    }
  };

  const copy = async () => {
    if (!reset) return;
    try {
      await navigator.clipboard.writeText(reset.password);
      setCopied(true);
    } catch {
      setCopied(false);
    }
  };

  return (
    <section aria-labelledby="students" className="flex flex-col gap-4">
      <SectionTitle
        id="students"
        title={`Students (${students.length})`}
        hint="New means joined in the last 7 days. Remove anyone you do not know."
      />
      {dialog}
      <Err>{error}</Err>
      {reset && (
        <Card tone="accent" role="status">
          <p className="flex items-center gap-2 font-semibold text-ink">
            <KeyRound
              size={18}
              aria-hidden="true"
              className="text-violet-strong"
            />{" "}
            New password for {reset.student.name || "the student"}
          </p>
          <p className="mt-2 select-all break-all font-mono text-2xl font-semibold tracking-wide text-ink">
            {reset.password}
          </p>
          <p className="mt-2 flex gap-2 text-sm text-ink">
            <TriangleAlert
              size={18}
              aria-hidden="true"
              className="mt-0.5 shrink-0 text-warn"
            />
            <span>
              We show this only once. Copy it now and give it to the student
              privately, then ask them to log in with it.
            </span>
          </p>
          <div className="mt-3 flex flex-wrap gap-2">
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
              {copied ? "Copied" : "Copy password"}
            </Button>
            <Button variant="ghost" onClick={() => setReset(null)}>
              I have saved it
            </Button>
          </div>
        </Card>
      )}
      {students.length === 0 ? (
        <p className="text-muted">
          No one has joined yet. Share the class code above.
        </p>
      ) : (
        <ul className="grid gap-x-6 sm:grid-cols-2">
          {students.map((s) => (
            <li
              key={s.id}
              className="flex flex-col gap-2 border-b border-line/70 py-3"
            >
              <span className="min-w-0">
                <span className="flex min-w-0 items-center gap-2">
                  <Link
                    href={`/teacher/classes/${classId}/students/${encodeURIComponent(s.id)}`}
                    className="truncate font-semibold text-ink hover:text-violet-strong hover:underline"
                  >
                    {s.name || "Student"}
                  </Link>
                  {isNew(s.joinedAt) && <Chip tone="accent">New</Chip>}
                </span>
                <span className="block text-sm text-muted">
                  {[
                    s.grade && `Class ${s.grade}`,
                    s.joinedAt && `Joined ${dateText(s.joinedAt)}`,
                    s.usernameOnly && "Username login",
                  ]
                    .filter(Boolean)
                    .join(" · ")}
                </span>
              </span>
              <span className="flex flex-wrap gap-2">
                {s.usernameOnly && (
                  <Button
                    variant="secondary"
                    size="sm"
                    aria-label={`Reset password for ${s.name || "student"}`}
                    icon={<KeyRound size={16} aria-hidden="true" />}
                    onClick={() => void resetFor(s)}
                  >
                    Reset password
                  </Button>
                )}
                <Button
                  variant="secondary"
                  size="sm"
                  aria-label={`Remove ${s.name || "student"}`}
                  icon={<UserMinus size={16} aria-hidden="true" />}
                  onClick={() => void remove(s)}
                >
                  Remove
                </Button>
              </span>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

export function Announcements({ classId }: { classId: string }) {
  const [items, setItems] = useState<Announcement[] | null>(null);
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [ask, dialog] = useConfirm();
  const [toast, toastNode] = useToast();

  const load = useCallback(
    () =>
      fetchAnnouncements(classId)
        .then(setItems)
        .catch((err) => setError(errorText(err))),
    [classId],
  );
  useEffect(() => {
    void load();
  }, [load]);

  const post = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError("");
    try {
      const created = await postAnnouncement(classId, text.trim());
      setItems((list) => [created, ...(list ?? [])]);
      setText("");
      toast("Announcement posted");
    } catch (err) {
      setError(errorText(err));
    }
    setBusy(false);
  };

  const remove = async (a: Announcement) => {
    if (
      !(await ask({
        title: "Delete this announcement?",
        message: "Students will no longer see it.",
        confirmLabel: "Delete",
        destructive: true,
      }))
    )
      return;
    try {
      await deleteAnnouncement(classId, a.id);
      setItems((list) => list?.filter((x) => x.id !== a.id) ?? null);
    } catch (err) {
      setError(errorText(err));
    }
  };

  return (
    <section aria-labelledby="announcements" className="flex flex-col gap-4">
      {dialog}
      {toastNode}
      <SectionTitle
        id="announcements"
        title="Announcements"
        hint="A short message every student in this class will see."
      />
      <Card tone="soft">
        <form onSubmit={post} className="flex flex-col gap-3">
          <label className="block">
            <span className="mb-1.5 block text-sm font-semibold text-ink">
              New announcement
            </span>
            <textarea
              value={text}
              onChange={(e) => setText(e.target.value)}
              maxLength={2000}
              rows={3}
              placeholder="For example: Test on Friday, chapters 1 to 3."
              className="w-full rounded-btn border border-line bg-surface px-3 py-2 text-base text-ink focus-visible:border-violet"
            />
          </label>
          <div>
            <Button type="submit" loading={busy} disabled={!text.trim()}>
              Post
            </Button>
          </div>
        </form>
      </Card>
      <Err>{error}</Err>
      {!items && !error && <Loading label="Loading announcements…" />}
      {items && items.length === 0 && (
        <p className="text-muted">No announcements yet.</p>
      )}
      {items && items.length > 0 && (
        <ul className="flex flex-col gap-3">
          {items.map((a) => (
            <li
              key={a.id}
              className="flex items-start gap-3 rounded-card border border-line/70 bg-surface p-4"
            >
              <div className="min-w-0 flex-1">
                <p className="whitespace-pre-wrap break-words text-ink">
                  {a.text}
                </p>
                <p className="mt-1 text-sm text-muted">
                  {stampText(a.createdAt)}
                </p>
              </div>
              <Button
                variant="ghost"
                size="sm"
                icon={<Trash2 size={16} aria-hidden="true" />}
                onClick={() => void remove(a)}
              >
                Delete
              </Button>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
