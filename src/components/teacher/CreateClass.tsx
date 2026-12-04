"use client";

import Link from "next/link";
import { useMemo, useState, type FormEvent } from "react";
import { Check, Copy, Plus } from "lucide-react";
import {
  Button,
  Card,
  SectionTitle,
  TextField,
  ToggleChip,
} from "@/components/ui";
import { NCERT_BOOKS } from "@/lib/ncert/catalog";
import { createClass, errorText, type TeacherClass } from "./api";
import { BookCover, Err, bookName } from "./shared";

const GRADES = [6, 7, 8, 9, 10, 11, 12];
const MAX_BOOKS = 3;

export function CreateClass({
  onCreated,
}: {
  onCreated: (c: TeacherClass) => void;
}) {
  const [grade, setGrade] = useState<number | null>(null);
  const [subject, setSubject] = useState("");
  const [picked, setPicked] = useState<string[]>([]);
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [made, setMade] = useState<TeacherClass | null>(null);
  const [copied, setCopied] = useState(false);

  const subjects = useMemo(
    () => [
      ...new Set(
        NCERT_BOOKS.filter((b) => b.cls === grade).map((b) => b.subject),
      ),
    ],
    [grade],
  );
  const books = useMemo(
    () => NCERT_BOOKS.filter((b) => b.cls === grade && b.subject === subject),
    [grade, subject],
  );

  const pickGrade = (g: number) => {
    setGrade(g);
    setSubject("");
    setPicked([]);
  };
  const pickSubject = (s: string) => {
    setSubject(s);
    setPicked([]);
    if (!name.trim() || /^Class \d+ /.test(name))
      setName(`Class ${grade} ${s}`);
  };
  const toggle = (id: string) =>
    setPicked((p) =>
      p.includes(id)
        ? p.filter((x) => x !== id)
        : p.length < MAX_BOOKS
          ? [...p, id]
          : p,
    );

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (!grade) return;
    setBusy(true);
    setError("");
    try {
      const created = await createClass({
        name: name.trim(),
        grade,
        subject,
        bookIds: picked,
      });
      onCreated(created);
      setMade(created);
    } catch (err) {
      setError(errorText(err));
    }
    setBusy(false);
  };

  const copy = async () => {
    if (!made) return;
    try {
      await navigator.clipboard.writeText(made.code);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      setCopied(false);
    }
  };

  const reset = () => {
    setMade(null);
    setGrade(null);
    setSubject("");
    setPicked([]);
    setName("");
  };

  if (made) {
    return (
      <section aria-labelledby="new-class">
        <Card tone="accent" className="max-w-[640px]" role="status">
          <h2
            id="new-class"
            className="font-display text-xl font-semibold text-ink"
          >
            {made.name} is ready
          </h2>
          <p className="mt-1 text-sm text-muted">
            Give this code to your students. They type it in their library to
            join.
          </p>
          <p
            className="mt-3 font-mono text-[2.5rem] font-semibold leading-none tracking-[0.18em] text-ink"
            aria-label={`Class code ${made.code.split("").join(" ")}`}
          >
            {made.code}
          </p>
          <div className="mt-4 flex flex-wrap gap-2">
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
            <Link
              href={`/teacher/classes/${made.id}`}
              className="inline-flex min-h-11 items-center rounded-btn bg-accent-fill px-4 text-[0.95rem] font-semibold text-on-accent hover:bg-accent-fill-strong"
            >
              Open the class
            </Link>
            <Button variant="ghost" onClick={reset}>
              Make another
            </Button>
          </div>
        </Card>
      </section>
    );
  }

  const ready =
    !!grade && !!subject && picked.length > 0 && name.trim().length > 0;
  return (
    <section aria-labelledby="new-class">
      <Card tone="soft" className="max-w-[760px]">
        <SectionTitle
          id="new-class"
          as="h2"
          title="Make a new class"
          hint="Four short steps. You get a code to share at the end."
        />
        <form onSubmit={submit} className="mt-5 flex flex-col gap-6">
          <fieldset className="flex flex-col gap-3">
            <legend className="mb-3 text-sm font-semibold text-ink">
              1. Which class do you teach?
            </legend>
            <div className="flex flex-wrap gap-2">
              {GRADES.map((g) => (
                <ToggleChip
                  key={g}
                  pressed={grade === g}
                  onClick={() => pickGrade(g)}
                >
                  Class {g}
                </ToggleChip>
              ))}
            </div>
          </fieldset>

          {grade && (
            <fieldset>
              <legend className="mb-3 text-sm font-semibold text-ink">
                2. Which subject?
              </legend>
              <div className="flex flex-wrap gap-2">
                {subjects.map((s) => (
                  <ToggleChip
                    key={s}
                    pressed={subject === s}
                    onClick={() => pickSubject(s)}
                  >
                    {s}
                  </ToggleChip>
                ))}
              </div>
            </fieldset>
          )}

          {subject && (
            <fieldset>
              <legend className="mb-1 text-sm font-semibold text-ink">
                3. Pick up to {MAX_BOOKS} books
              </legend>
              <p className="mb-3 text-sm text-muted">
                Homework and class notes use only these books. You can change
                them later.
              </p>
              <ul className="grid gap-2 sm:grid-cols-2">
                {books.map((b) => {
                  const id = `ncert-${b.code}`;
                  const on = picked.includes(id);
                  const full = !on && picked.length >= MAX_BOOKS;
                  return (
                    <li key={b.code}>
                      <button
                        type="button"
                        aria-pressed={on}
                        disabled={full}
                        onClick={() => toggle(id)}
                        className={`flex min-h-11 w-full items-center gap-3 rounded-btn border p-2 text-left transition-colors disabled:opacity-50 ${on ? "border-violet bg-violet-soft" : "border-line bg-surface hover:border-violet/60"}`}
                      >
                        <BookCover code={b.code} size={40} priority />
                        <span className="min-w-0 flex-1">
                          <span
                            className="block font-semibold text-ink"
                            lang={b.medium === "Hindi" ? "hi" : undefined}
                          >
                            {bookName(b)}
                          </span>
                          <span className="block text-sm text-muted">
                            {b.chapters} chapters
                          </span>
                        </span>
                        {on && (
                          <Check
                            size={20}
                            aria-hidden="true"
                            className="shrink-0 text-violet-strong"
                          />
                        )}
                      </button>
                    </li>
                  );
                })}
              </ul>
            </fieldset>
          )}

          {picked.length > 0 && (
            <div>
              <p className="mb-1.5 text-sm font-semibold text-ink">
                4. Name your class
              </p>
              <TextField
                label="Class name"
                hideLabel
                placeholder="For example, 8B Science"
                required
                maxLength={60}
                value={name}
                onChange={(e) => setName(e.target.value)}
              />
            </div>
          )}

          <Err>{error}</Err>
          <div>
            <Button
              type="submit"
              loading={busy}
              disabled={!ready}
              icon={<Plus size={18} aria-hidden="true" />}
            >
              Make class and get the code
            </Button>
          </div>
        </form>
      </Card>
    </section>
  );
}
