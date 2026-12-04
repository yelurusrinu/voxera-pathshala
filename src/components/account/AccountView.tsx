"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useId, useState, type FormEvent } from "react";
import { ArrowLeft, LogOut } from "lucide-react";
import { ClassSelect, MediumPicker } from "@/components/auth/AuthForms";
import { Logo } from "@/components/Logo";
import { Button, Card, EmptyState, ProgressBar, Spinner, TextField, cx } from "@/components/ui";
import { logOut } from "@/lib/cloudSync";

type Medium = "English" | "Hindi";
interface User {
  id: string;
  email: string;
  name: string;
  grade: number | null;
  medium: Medium;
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

export function AccountView() {
  const router = useRouter();
  const [user, setUser] = useState<User | null>(null);
  const [usage, setUsage] = useState<Usage>({});
  const [state, setState] = useState<"loading" | "ready" | "error">("loading");

  const load = () => {
    fetch("/api/account")
      .then(async (res) => {
        if (res.status === 401) return router.replace("/login?next=/account");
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
    <div className="min-h-dvh">
      <header className="border-b border-line/60">
        <div className="mx-auto flex h-16 max-w-[720px] items-center justify-between gap-3 px-4 sm:px-6">
          <Link href="/library" className="inline-flex min-h-11 items-center gap-2 rounded-btn pr-2 font-semibold text-ink hover:text-violet-strong">
            <ArrowLeft size={20} aria-hidden="true" /> My library
          </Link>
          <Logo tagline={false} size={28} />
        </div>
      </header>
      <main className="mx-auto max-w-[720px] px-4 py-8 sm:px-6 sm:py-12">
        <h1 className="text-4xl font-semibold text-ink">My account</h1>
        {state === "loading" && (
          <div className="mt-10 flex items-center gap-3 text-muted" role="status">
            <Spinner /> Loading your account…
          </div>
        )}
        {state === "error" && (
          <EmptyState
            className="mt-8"
            title="We could not load your account"
            message="Check your internet and try again."
            action={<Button onClick={() => (setState("loading"), load())}>Try again</Button>}
          />
        )}
        {state === "ready" && user && (
          <div className="mt-8 flex flex-col gap-10">
            <ProfileForm user={user} onSaved={setUser} />
            <UsageList usage={usage} />
            <section aria-labelledby="session" className="border-t border-line/70 pt-8">
              <h2 id="session" className="text-2xl font-semibold text-ink">
                Log out
              </h2>
              <p className="mt-1 text-muted">Signed in as {user.email}.</p>
              <Button variant="secondary" className="mt-4" icon={<LogOut size={18} aria-hidden="true" />} onClick={logOut}>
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

function ProfileForm({ user, onSaved }: { user: User; onSaved: (u: User) => void }) {
  const gradeId = useId();
  const [name, setName] = useState(user.name);
  const [grade, setGrade] = useState(user.grade ?? 10);
  const [medium, setMedium] = useState<Medium>(user.medium);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<{ ok: boolean; text: string } | null>(null);
  const changed = name.trim() !== user.name || grade !== user.grade || medium !== user.medium;

  const save = async (e: FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return setNote({ ok: false, text: "Please type your name." });
    setBusy(true);
    setNote(null);
    try {
      const res = await fetch("/api/account", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: name.trim(), grade, medium }),
      });
      if (!res.ok) throw new Error();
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
      <form onSubmit={save} className="mt-4 flex max-w-[420px] flex-col gap-4">
        <TextField label="Your name" autoComplete="name" required maxLength={60} value={name} onChange={(e) => setName(e.target.value)} />
        <ClassSelect id={gradeId} value={grade} onChange={setGrade} />
        <MediumPicker value={medium} onChange={setMedium} />
        <div className="flex items-center gap-3">
          <Button type="submit" loading={busy} disabled={!changed}>
            Save changes
          </Button>
          {note && (
            <p role={note.ok ? "status" : "alert"} className={cx("text-sm font-semibold", note.ok ? "text-success" : "text-danger")}>
              {note.text}
            </p>
          )}
        </div>
      </form>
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
      <p className="mt-1 text-muted">What you have used today. The count starts again every day.</p>
      {rows.length === 0 ? (
        <p className="mt-4 text-muted">Nothing used yet today.</p>
      ) : (
        <ul className="mt-4 flex flex-col gap-4">
          {rows.map(([kind, { used, limit }]) => (
            <li key={kind}>
              <div className="mb-1.5 flex items-baseline justify-between gap-3 text-base">
                <span className="font-semibold text-ink">{USAGE_LABELS[kind] ?? kind}</span>
                <span className="tabular-nums text-muted">
                  {used} of {limit}
                </span>
              </div>
              <ProgressBar label={`${USAGE_LABELS[kind] ?? kind}: ${used} of ${limit} used`} value={used} max={Math.max(limit, 1)} tone={used >= limit ? "danger" : "accent"} size="sm" />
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
      <p className="mt-1 max-w-[34rem] text-muted">This removes your account, progress, notes and uploaded books for good. It cannot be undone.</p>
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
              <Button type="submit" variant="danger" loading={busy} disabled={typed !== "DELETE"}>
                Delete everything
              </Button>
              <Button variant="ghost" onClick={() => (setOpen(false), setTyped(""))}>
                Keep my account
              </Button>
            </div>
          </form>
        </Card>
      )}
    </section>
  );
}
