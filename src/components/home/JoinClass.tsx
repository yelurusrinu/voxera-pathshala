"use client";

import { CheckCircle2, Users } from "lucide-react";
import { useEffect, useId, useRef, useState, type FormEvent } from "react";
import { Button, SheetHeader, TextField } from "@/components/ui";
import { joinErrorText, normalizeCode } from "@/lib/home/classes";

interface Joined {
  name: string;
  teacherName?: string;
}

export function JoinClassDialog({ open, onClose, onJoined }: { open: boolean; onClose: () => void; onJoined: () => void }) {
  return open ? <Dialog onClose={onClose} onJoined={onJoined} /> : null;
}

function Dialog({ onClose, onJoined }: { onClose: () => void; onJoined: () => void }) {
  const titleId = useId();
  const input = useRef<HTMLInputElement>(null);
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [joined, setJoined] = useState<Joined | null>(null);

  useEffect(() => {
    const opener = document.activeElement as HTMLElement | null;
    const key = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", key);
    requestAnimationFrame(() => input.current?.focus());
    return () => {
      window.removeEventListener("keydown", key);
      opener?.focus?.();
    };
  }, [onClose]);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (code.length !== 6) {
      setError(joinErrorText(400));
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const res = await fetch("/api/classes/join", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ code }),
      });
      const data = (await res.json().catch(() => null)) as { error?: string; class?: { name?: string; teacherName?: string } } | null;
      if (!res.ok) {
        setError(data?.error || joinErrorText(res.status));
        return;
      }
      setJoined({ name: data?.class?.name ?? "your class", teacherName: data?.class?.teacherName });
      onJoined();
    } catch {
      setError(joinErrorText(0));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/60 sm:items-center sm:p-6" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div role="dialog" aria-modal="true" aria-labelledby={titleId} className="max-h-[90dvh] w-full max-w-md overflow-y-auto overflow-x-hidden overscroll-contain rounded-t-card bg-bg pb-[env(safe-area-inset-bottom)] shadow-lift sm:rounded-card sm:pb-0">
        <SheetHeader title="Join a class" icon={<Users size={20} aria-hidden />} titleId={titleId} onClose={onClose} />
        {!joined && <p className="px-4 pt-3 text-base text-muted sm:px-5">Use the code your teacher gave you.</p>}
        {joined ? (
          <div className="flex flex-col items-start gap-4 px-4 py-6 sm:px-5">
            <p role="status" className="flex items-start gap-3 text-lg text-ink">
              <CheckCircle2 size={24} aria-hidden className="mt-0.5 shrink-0 text-success" />
              <span>
                You joined <span className="font-semibold">{joined.name}</span>
                {joined.teacherName ? <> with {joined.teacherName}</> : null}. Homework will show up on your home page.
              </span>
            </p>
            <Button onClick={onClose}>Done</Button>
          </div>
        ) : (
          <form onSubmit={submit} className="flex flex-col gap-4 px-4 py-5 sm:px-5">
            <TextField
              ref={input}
              id={`${titleId}-code`}
              label="Class code"
              value={code}
              onChange={(e) => {
                setCode(normalizeCode(e.target.value));
                setError(null);
              }}
              inputMode="text"
              autoCapitalize="characters"
              autoComplete="off"
              autoCorrect="off"
              spellCheck={false}
              placeholder="ABC234"
              aria-invalid={!!error}
              aria-describedby={error ? `${titleId}-err` : undefined}
              className="font-mono text-xl uppercase tracking-[0.3em]"
            />
            {error && (
              <p id={`${titleId}-err`} role="alert" className="rounded-btn border border-danger-line bg-danger-soft px-3 py-2 text-base text-danger">
                {error}
              </p>
            )}
            <Button type="submit" disabled={busy || code.length === 0} size="lg">
              {busy ? "Joining…" : "Join class"}
            </Button>
          </form>
        )}
      </div>
    </div>
  );
}
