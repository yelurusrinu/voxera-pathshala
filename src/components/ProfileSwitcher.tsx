"use client";

import { Check, Plus, Trash2, UserRound } from "lucide-react";
import { useState, type FormEvent } from "react";
import { learnerOf } from "@/lib/learner";
import { activeProfileId, addProfile, listProfiles, removeProfile, switchProfile, type Profile } from "@/lib/profile";

export function ProfileSwitcher({ compact = false }: { compact?: boolean }) {
  const [profiles, setProfiles] = useState<Profile[]>(listProfiles);
  const [active] = useState(activeProfileId);
  const learners = Object.fromEntries(profiles.map((p) => [p.id, learnerOf(p.id)]));
  const [adding, setAdding] = useState(false);
  const [name, setName] = useState("");
  const current = profiles.find((p) => p.id === active) ?? profiles[0];

  const choose = (id: string) => {
    if (id === active) return;
    switchProfile(id);
    window.location.reload();
  };

  const add = (e: FormEvent) => {
    e.preventDefault();
    const profile = addProfile(name);
    if (!profile) return;
    setName("");
    setAdding(false);
    switchProfile(profile.id);
    window.location.reload();
  };

  const remove = (p: Profile) => {
    if (!window.confirm(`Remove ${p.name}? Their reading places, conversations and saved lines on this device are deleted.`)) return;
    removeProfile(p.id);
    if (p.id === active) {
      window.location.reload();
      return;
    }
    setProfiles(listProfiles());
  };

  if (compact) {
    return (
      <span
        title={`Listening as ${current.name}`}
        className="flex size-9 items-center justify-center rounded-full text-sm font-semibold text-on-accent"
        style={{ backgroundColor: current.color }}
      >
        {current.name.slice(0, 1).toUpperCase()}
      </span>
    );
  }

  return (
    <div aria-label="Who is listening" role="group">
      <div className="mb-2 px-1 text-[11px] font-medium uppercase tracking-[0.14em] text-muted">Who&apos;s studying</div>
      <ul className="flex flex-col gap-0.5">
        {profiles.map((p) => (
          <li key={p.id} className="group flex items-center gap-1">
            <button
              type="button"
              onClick={() => choose(p.id)}
              aria-pressed={p.id === active}
              className={`flex min-w-0 flex-1 items-center gap-2.5 rounded-xl px-2 py-1.5 text-left text-sm transition ${p.id === active ? "bg-violet/10 text-violet" : "text-ink hover:bg-soft"}`}
            >
              <span className="flex size-6 shrink-0 items-center justify-center rounded-full text-[11px] font-semibold text-on-accent" style={{ backgroundColor: p.color }}>
                {p.name.slice(0, 1).toUpperCase()}
              </span>
              <span className="min-w-0">
                <span className="block truncate">{p.name}</span>
                {learners[p.id] && <span className="block truncate text-[11px] text-muted">{learners[p.id]}</span>}
              </span>
              {p.id === active && <Check size={14} className="ml-auto shrink-0" />}
            </button>
            {p.id !== "default" && (
              <button
                type="button"
                onClick={() => remove(p)}
                aria-label={`Remove ${p.name}`}
                className="rounded-full p-1.5 text-muted opacity-0 transition hover:text-danger focus-visible:opacity-100 group-hover:opacity-100"
              >
                <Trash2 size={13} />
              </button>
            )}
          </li>
        ))}
      </ul>
      {adding ? (
        <form onSubmit={add} className="mt-1.5 flex items-center gap-1.5">
          <UserRound size={14} className="ml-2 shrink-0 text-muted" />
          <input
            autoFocus
            value={name}
            onChange={(e) => setName(e.target.value)}
            onKeyDown={(e) => e.key === "Escape" && setAdding(false)}
            maxLength={24}
            placeholder="Name"
            aria-label="New person's name"
            className="min-w-0 flex-1 rounded-lg border border-line bg-surface px-2 py-1 text-sm text-ink outline-none focus:border-violet"
          />
          <button type="submit" disabled={!name.trim()} className="rounded-lg bg-violet px-2.5 py-1 text-xs text-on-accent disabled:opacity-40">
            Add
          </button>
        </form>
      ) : (
        <button type="button" onClick={() => setAdding(true)} className="mt-1 flex w-full items-center gap-2 rounded-xl px-2 py-1.5 text-sm text-muted transition hover:bg-soft hover:text-ink">
          <Plus size={14} /> Add a person
        </button>
      )}
    </div>
  );
}
