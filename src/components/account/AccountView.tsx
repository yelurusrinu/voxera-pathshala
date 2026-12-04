"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useId, useState, type FormEvent } from "react";
import { ArrowLeft, GraduationCap, LogOut } from "lucide-react";
import { ClassSelect, MediumPicker } from "@/components/auth/AuthForms";
import { Logo } from "@/components/Logo";
import { useConfirm } from "@/components/site/ConfirmDialog";
import {
  Button,
  Card,
  EmptyState,
  ProgressBar,
  Spinner,
  TextField,
  cx,
} from "@/components/ui";
import { logOut } from "@/lib/cloudSync";

type Medium = "English" | "Hindi";
type Role = "student" | "teacher";
interface JoinedClass {
  id: string;
  name: string;
  grade: number;
  teacherName: string;
}
interface User {
  id: string;
  email: string;
  name: string;
  grade: number | null;
  medium: Medium;
  role: Role;
  username: string | null;
  hasEmail: boolean;
  school: string | null;
  subjects: string | null;
}
type Usage = Record<string, { used: number; limit: number }>;

const USAGE_LABELS: Record<string, string> = {
  voice: "Voice sessions",
  teach: "Step-by-step lessons",
  insight: "Quick explanations",
  upload: "PDF uploads",
  import: "Book downloads",
  tool: "Study tools",
};

export function AccountView({ embedded = false }: { embedded?: boolean }) {
  const router = useRouter();
  const [user, setUser] = useState<User | null>(null);
  const [usage, setUsage] = useState<Usage>({});
  const [state, setState] = useState<"loading" | "ready" | "error">("loading");

  const load = () => {
    fetch("/api/account")
      .then(async (res) => {
        if (res.status === 401)
          return router.replace(
            embedded
              ? "/teacher/login?next=/teacher/account"
              : "/login?next=/account",
          );
        if (!res.ok) throw new Error();
        const body = (await res.json()) as { user: User; usage: Usage };
        setUser(body.user);
        setUsage(body.usage ?? {});
        setState("ready");
      })
      .catch(() => setState("error"));
  };
  useEffect(load, []); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <div className={embedded ? undefined : "min-h-dvh"}>
      {!embedded && (
        <header className="border-b border-line/60">
          <div className="mx-auto flex h-16 max-w-[720px] items-center justify-between gap-3 px-4 sm:px-6">
            <Link
              href={user?.role === "teacher" ? "/teacher" : "/library"}
              className="inline-flex min-h-11 items-center gap-2 rounded-btn pr-2 font-semibold text-ink hover:text-violet-strong"
            >
              <ArrowLeft size={20} aria-hidden="true" />{" "}
              {user?.role === "teacher" ? "My classes" : "My library"}
            </Link>
            <Logo tagline={false} size={28} />
          </div>
        </header>
      )}
      <main
        className={
          embedded
            ? "mx-auto max-w-[720px]"
            : "mx-auto max-w-[720px] px-4 py-8 sm:px-6 sm:py-12"
        }
      >
        <h1 className="text-4xl font-semibold text-ink">My account</h1>
        {state === "loading" && (
          <div
            className="mt-10 flex items-center gap-3 text-muted"
            role="status"
          >
            <Spinner /> Loading your account…
          </div>
        )}
        {state === "error" && (
          <EmptyState
            className="mt-8"
            title="We could not load your account"
            message="Check your internet and try again."
            action={
              <Button onClick={() => (setState("loading"), load())}>
                Try again
              </Button>
            }
          />
        )}
        {state === "ready" && user && (
          <div className="mt-8 flex flex-col gap-10">
            <ProfileForm user={user} onSaved={setUser} />
            {user.role === "teacher" ? <TeacherLink /> : <MyClasses />}
            <UsageList usage={usage} />
            <section
              aria-labelledby="session"
              className="border-t border-line/70 pt-8"
            >
              <h2 id="session" className="text-2xl font-semibold text-ink">
                Log out
              </h2>
              <p className="mt-1 text-muted">
                Signed in as{" "}
                {user.hasEmail ? user.email : `${user.username} (username)`}.
              </p>
              {!user.hasEmail && (
                <p className="mt-1 text-sm text-muted">
                  You signed up with a username. If you forget your password,
                  ask your teacher for a new one.
                </p>
              )}
              <Button
                variant="secondary"
                className="mt-4"
                icon={<LogOut size={18} aria-hidden="true" />}
                onClick={logOut}
              >
                Log out
              </Button>
            </section>
            <DeleteSection />
          </div>
        )}
      </main>
    </div>
  );
}

function ProfileForm({
  user,
  onSaved,
}: {
  user: User;
  onSaved: (u: User) => void;
}) {
  const gradeId = useId();
  const [name, setName] = useState(user.name);
  const [grade, setGrade] = useState(user.grade ?? 10);
  const [medium, setMedium] = useState<Medium>(user.medium);
  const [school, setSchool] = useState(user.school ?? "");
  const [subjects, setSubjects] = useState(user.subjects ?? "");
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<{ ok: boolean; text: string } | null>(null);
  const teacher = user.role === "teacher";
  const changed = teacher
    ? name.trim() !== user.name ||
      school.trim() !== (user.school ?? "") ||
      subjects.trim() !== (user.subjects ?? "")
    : name.trim() !== user.name ||
      grade !== user.grade ||
      medium !== user.medium;

  const save = async (e: FormEvent) => {
    e.preventDefault();
    if (!name.trim())
      return setNote({ ok: false, text: "Please type your name." });
    setBusy(true);
    setNote(null);
    try {
      const res = await fetch("/api/account", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(
          teacher
            ? {
                name: name.trim(),
                school: school.trim(),
                subjects: subjects.trim(),
              }
            : { name: name.trim(), grade, medium },
        ),
      });
      if (!res.ok) {
        const failed = (await res.json().catch(() => null)) as {
          error?: string;
        } | null;
        setNote({
          ok: false,
          text: failed?.error ?? "We could not save that. Please try again.",
        });
        setBusy(false);
        return;
      }
      const body = (await res.json()) as { user: User };
      onSaved(body.user);
      setNote({ ok: true, text: "Saved." });
    } catch {
      setNote({ ok: false, text: "We could not save that. Please try again." });
    }
    setBusy(false);
  };

  return (
    <section aria-labelledby="about">
      <h2 id="about" className="text-2xl font-semibold text-ink">
        About you
      </h2>
      <form onSubmit={save} className="mt-4 flex flex-col gap-4">
        <TextField
          label="Your name"
          autoComplete="name"
          required
          maxLength={60}
          value={name}
          onChange={(e) => setName(e.target.value)}
        />
        {teacher ? (
          <>
            <TextField
              label="School or organization"
              autoComplete="organization"
              required
              maxLength={120}
              value={school}
              onChange={(e) => setSchool(e.target.value)}
            />
            <TextField
              label="Subjects you teach"
              maxLength={200}
              value={subjects}
              onChange={(e) => setSubjects(e.target.value)}
            />
          </>
        ) : (
          <>
            <ClassSelect id={gradeId} value={grade} onChange={setGrade} />
            <MediumPicker value={medium} onChange={setMedium} />
          </>
        )}
        <div className="flex items-center gap-3">
          <Button type="submit" loading={busy} disabled={!changed}>
            Save changes
          </Button>
          {note && (
            <p
              role={note.ok ? "status" : "alert"}
              className={cx(
                "text-sm font-semibold",
                note.ok ? "text-success" : "text-danger",
              )}
            >
              {note.text}
            </p>
          )}
        </div>
      </form>
    </section>
  );
}

function TeacherLink() {
  return (
    <section aria-labelledby="teaching">
      <h2 id="teaching" className="text-2xl font-semibold text-ink">
        My classes
      </h2>
      <p className="mt-1 text-muted">
        Make classes, set homework and see how your students are doing.
      </p>
      <Link
        href="/teacher"
        className="mt-4 inline-flex min-h-11 items-center gap-2 rounded-btn bg-accent-fill px-4 font-semibold text-on-accent hover:bg-accent-fill-strong"
      >
        <GraduationCap size={18} aria-hidden="true" /> Open my classes
      </Link>
    </section>
  );
}

function MyClasses() {
  const [ask, dialog] = useConfirm();
  const [classes, setClasses] = useState<JoinedClass[] | null>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    fetch("/api/classes")
      .then(async (res) => {
        if (!res.ok) throw new Error();
        setClasses(((await res.json()) as { joined: JoinedClass[] }).joined);
      })
      .catch(() => setError("We could not load your classes."));
  }, []);

  const leave = async (c: JoinedClass) => {
    if (
      !(await ask({
        title: `Leave ${c.name}?`,
        message:
          "Your teacher will no longer see your progress. You can join again with the code.",
        confirmLabel: "Leave",
        destructive: true,
      }))
    )
      return;
    setError("");
    const res = await fetch(
      `/api/classes/${encodeURIComponent(c.id)}/members/me`,
      { method: "DELETE" },
    ).catch(() => null);
    if (res?.ok)
      setClasses((list) => list?.filter((x) => x.id !== c.id) ?? null);
    else setError("We could not take you out of that class. Please try again.");
  };

  return (
    <section aria-labelledby="my-classes">
      {dialog}
      <h2 id="my-classes" className="text-2xl font-semibold text-ink">
        My classes
      </h2>
      <p className="mt-1 text-muted">
        Teachers of these classes can see your homework progress and quiz
        scores. They never see your own notes.
      </p>
      {error && (
        <p role="alert" className="mt-3 text-sm font-semibold text-danger">
          {error}
        </p>
      )}
      {classes && classes.length === 0 && (
        <p className="mt-4 text-muted">
          You have not joined a class. Ask your teacher for a class code and
          type it in your library.
        </p>
      )}
      {classes && classes.length > 0 && (
        <ul className="mt-4 flex flex-col divide-y divide-line/70">
          {classes.map((c) => (
            <li key={c.id} className="flex items-center gap-3 py-3">
              <span className="min-w-0 flex-1">
                <span className="block truncate font-semibold text-ink">
                  {c.name}
                </span>
                <span className="text-sm text-muted">
                  {c.teacherName || "Teacher"} · Class {c.grade}
                </span>
              </span>
              <Button
                variant="secondary"
                size="sm"
                onClick={() => void leave(c)}
              >
                Leave
              </Button>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

function UsageList({ usage }: { usage: Usage }) {
  const rows = Object.entries(usage);
  return (
    <section aria-labelledby="usage">
      <h2 id="usage" className="text-2xl font-semibold text-ink">
        Today
      </h2>
      <p className="mt-1 text-muted">
        What you have used today. The count starts again every day.
      </p>
      {rows.length === 0 ? (
        <p className="mt-4 text-muted">Nothing used yet today.</p>
      ) : (
        <ul className="mt-4 flex flex-col gap-4">
          {rows.map(([kind, { used, limit }]) => (
            <li key={kind}>
              <div className="mb-1.5 flex items-baseline justify-between gap-3 text-base">
                <span className="font-semibold text-ink">
                  {USAGE_LABELS[kind] ?? kind}
                </span>
                <span className="tabular-nums text-muted">
                  {used} of {limit}
                </span>
              </div>
              <ProgressBar
                label={`${USAGE_LABELS[kind] ?? kind}: ${used} of ${limit} used`}
                value={used}
                max={Math.max(limit, 1)}
                tone={used >= limit ? "danger" : "accent"}
                size="sm"
              />
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

function DeleteSection() {
  const inputId = useId();
  const [open, setOpen] = useState(false);
  const [typed, setTyped] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const remove = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError("");
    try {
      const res = await fetch("/api/account", {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ confirm: "DELETE" }),
      });
      if (!res.ok) throw new Error();
      window.location.replace("/");
    } catch {
      setBusy(false);
      setError("We could not delete your account. Please try again.");
    }
  };

  return (
    <section aria-labelledby="danger" className="border-t border-line/70 pt-8">
      <h2 id="danger" className="text-2xl font-semibold text-ink">
        Delete my account
      </h2>
      <p className="mt-1 max-w-[34rem] text-muted">
        This removes your account, progress, notes and uploaded books for good.
        It cannot be undone.
      </p>
      {!open ? (
        <Button variant="danger" className="mt-4" onClick={() => setOpen(true)}>
          Delete my account
        </Button>
      ) : (
        <Card tone="soft" className="mt-4 max-w-[420px]">
          <form onSubmit={remove} className="flex flex-col gap-4">
            <TextField
              id={inputId}
              label="Type DELETE to confirm"
              autoComplete="off"
              autoCapitalize="characters"
              spellCheck={false}
              value={typed}
              onChange={(e) => setTyped(e.target.value)}
            />
            {error && (
              <p role="alert" className="text-sm font-semibold text-danger">
                {error}
              </p>
            )}
            <div className="flex flex-wrap gap-3">
              <Button
                type="submit"
                variant="danger"
                loading={busy}
                disabled={typed !== "DELETE"}
              >
                Delete everything
              </Button>
              <Button
                variant="ghost"
                onClick={() => (setOpen(false), setTyped(""))}
              >
                Keep my account
              </Button>
            </div>
          </form>
        </Card>
      )}
    </section>
  );
}
