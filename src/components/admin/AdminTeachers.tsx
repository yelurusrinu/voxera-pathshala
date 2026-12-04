"use client";

import { useEffect, useState } from "react";
import { Button, Card, Chip, EmptyState, SearchField, Spinner } from "@/components/ui";

interface Teacher {
  id: string;
  name: string;
  email: string;
  school: string | null;
  subjects: string | null;
  verified: boolean;
  status: "active" | "blocked";
  createdAt: string;
  classes: number;
}

export function AdminTeachers() {
  const [teachers, setTeachers] = useState<Teacher[] | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState("");
  const [filter, setFilter] = useState("");

  useEffect(() => {
    fetch("/api/admin/teachers")
      .then((r) => (r.ok ? (r.json() as Promise<{ teachers: Teacher[] }>) : Promise.reject(new Error())))
      .then((b) => setTeachers(b.teachers))
      .catch(() => setError("We could not load the teachers. Refresh the page to try again."));
  }, []);

  const act = async (t: Teacher) => {
    setBusy(t.id);
    setError("");
    const res = await fetch("/api/admin/teachers", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id: t.id, action: t.status === "blocked" ? "unblock" : "block" }),
    }).catch(() => null);
    setBusy("");
    if (!res?.ok) return setError("That did not work. Please try again.");
    const { teacher } = (await res.json()) as { teacher: Teacher };
    setTeachers((list) => list?.map((x) => (x.id === teacher.id ? teacher : x)) ?? null);
  };

  if (!teachers && !error) {
    return (
      <div className="mt-8 flex items-center gap-3 text-muted" role="status">
        <Spinner /> Loading teachers…
      </div>
    );
  }
  const q = filter.trim().toLowerCase();
  const shown = (teachers ?? []).filter((t) => !q || `${t.name} ${t.email} ${t.school ?? ""}`.toLowerCase().includes(q));

  return (
    <div className="mt-8 flex flex-col gap-4">
      {error && (
        <p role="alert" className="rounded-btn border border-danger-line bg-danger-soft px-3.5 py-3 text-sm text-ink">
          {error}
        </p>
      )}
      <SearchField label="Search teachers" hideLabel placeholder="Search by name, email or school" value={filter} onChange={(e) => setFilter(e.target.value)} />
      {shown.length === 0 ? (
        <EmptyState title="No teachers yet" message="Teachers appear here after they sign up." />
      ) : (
        <ul className="flex flex-col gap-3">
          {shown.map((t) => (
            <li key={t.id}>
              <Card className="flex flex-wrap items-center justify-between gap-4">
                <div className="min-w-0">
                  <p className="font-semibold text-ink">
                    {t.name}{" "}
                    {t.status === "blocked" ? <Chip tone="danger">Paused</Chip> : t.verified ? <Chip tone="success">Active</Chip> : <Chip tone="warn">Email not confirmed</Chip>}
                  </p>
                  <p className="truncate text-sm text-muted">{t.email}</p>
                  <p className="text-sm text-muted">
                    {[t.school, t.subjects, `${t.classes} ${t.classes === 1 ? "class" : "classes"}`, `joined ${new Date(t.createdAt).toLocaleDateString()}`].filter(Boolean).join(" · ")}
                  </p>
                </div>
                <Button variant={t.status === "blocked" ? "secondary" : "danger"} loading={busy === t.id} onClick={() => act(t)}>
                  {t.status === "blocked" ? "Unpause" : "Pause account"}
                </Button>
              </Card>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
