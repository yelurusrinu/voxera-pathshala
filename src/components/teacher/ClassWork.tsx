"use client";

import { useEffect, useId, useState, type FormEvent } from "react";
import { Pencil, Trash2 } from "lucide-react";
import { Button, Card, SectionTitle, SegmentedTabs, TextField } from "@/components/ui";
import { NCERT_BOOKS, type NcertBook } from "@/lib/ncert/catalog";
import { addAssignment, api, deleteAssignment, errorText, notesBase, type Assignment, type ClassNote, type TeacherClass } from "./api";
import { Err, Loading, bookName, catalogBook, dateText, selectClass, useChapterTitleMap, useChapterTitles } from "./shared";

type Kind = Assignment["kind"];
const KIND_LABEL: Record<Kind, string> = { read: "Read", teach: "Worked examples", quiz: "Quiz" };
export const kindLabel = (k: Kind) => KIND_LABEL[k];

function classBooks(cls: TeacherClass): NcertBook[] {
  const own = cls.bookIds.map(catalogBook).filter((b): b is NcertBook => !!b);
  return own.length ? own : NCERT_BOOKS.filter((b) => b.cls === cls.grade && (!cls.subject || b.subject === cls.subject));
}

function useBookChoice(books: NcertBook[]) {
  const [bookId, setBookId] = useState(books[0] ? `ncert-${books[0].code}` : "");
  const [lesson, setLesson] = useState(1);
  return { bookId, lesson, setBookId: (id: string) => (setBookId(id), setLesson(1)), setLesson };
}

function BookLessonPicker({ books, bookId, lesson, onBook, onLesson }: { books: NcertBook[]; bookId: string; lesson: number; onBook: (id: string) => void; onLesson: (n: number) => void }) {
  const bookField = useId();
  const lessonField = useId();
  const chapters = catalogBook(bookId)?.chapters ?? 0;
  const titles = useChapterTitles(bookId);
  return (
    <>
      <label htmlFor={bookField} className="block min-w-0">
        <span className="mb-1.5 block text-sm font-semibold text-ink">Book</span>
        <select id={bookField} value={bookId} onChange={(e) => onBook(e.target.value)} className={selectClass}>
          {books.map((b) => (
            <option key={b.code} value={`ncert-${b.code}`}>
              {bookName(b)}
            </option>
          ))}
        </select>
      </label>
      <label htmlFor={lessonField} className="block min-w-0">
        <span className="mb-1.5 block text-sm font-semibold text-ink">Chapter</span>
        <select id={lessonField} value={lesson} onChange={(e) => onLesson(Number(e.target.value))} className={selectClass}>
          {Array.from({ length: chapters }, (_, i) => i + 1).map((n) => (
            <option key={n} value={n}>
              {titles[n] ? `${n}. ${titles[n]}` : `Chapter ${n}`}
            </option>
          ))}
        </select>
      </label>
    </>
  );
}

export function Homework({ cls, assignments, onChange }: { cls: TeacherClass; assignments: Assignment[]; onChange: () => Promise<void> }) {
  const books = classBooks(cls);
  const choice = useBookChoice(books);
  const label = useChapterTitleMap([...new Set(assignments.map((a) => a.bookId))]);
  const [kind, setKind] = useState<Kind>("read");
  const [due, setDue] = useState("");
  const [title, setTitle] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError("");
    try {
      await addAssignment(cls.id, { bookId: choice.bookId, lesson: choice.lesson, kind, dueAt: due || null, title: title.trim() });
      setTitle("");
      setDue("");
      await onChange();
    } catch (err) {
      setError(errorText(err));
    }
    setBusy(false);
  };

  const remove = async (a: Assignment) => {
    if (!window.confirm(`Delete "${a.title}"? Students will no longer see it.`)) return;
    try {
      await deleteAssignment(cls.id, a.id);
      await onChange();
    } catch (err) {
      setError(errorText(err));
    }
  };

  return (
    <section aria-labelledby="homework" className="flex flex-col gap-4">
      <SectionTitle id="homework" title="Homework" hint="Pick a chapter from this class's books. Students see it in their class space." />
      <Card tone="soft">
        <form onSubmit={submit} className="grid gap-4 md:grid-cols-2">
          <BookLessonPicker books={books} bookId={choice.bookId} lesson={choice.lesson} onBook={choice.setBookId} onLesson={choice.setLesson} />
          <div className="md:col-span-2">
            <span className="mb-1.5 block text-sm font-semibold text-ink">What should they do?</span>
            <SegmentedTabs
              label="Kind of homework"
              tone="accent"
              fullWidth
              value={kind}
              onChange={setKind}
              options={[
                { value: "read", label: "Read" },
                { value: "teach", label: "Worked examples" },
                { value: "quiz", label: "Quiz" },
              ]}
            />
          </div>
          <TextField label="Title (optional)" placeholder="We will write one for you" maxLength={120} value={title} onChange={(e) => setTitle(e.target.value)} />
          <TextField label="Due date (optional)" type="date" value={due} onChange={(e) => setDue(e.target.value)} />
          <div className="md:col-span-2">
            <Err>{error}</Err>
          </div>
          <div className="md:col-span-2">
            <Button type="submit" loading={busy} disabled={!choice.bookId}>
              Set homework
            </Button>
          </div>
        </form>
      </Card>
      {assignments.length === 0 ? (
        <p className="text-muted">No homework yet.</p>
      ) : (
        <ul className="flex flex-col divide-y divide-line/70">
          {assignments.map((a) => (
            <li key={a.id} className="flex items-center gap-3 py-3">
              <div className="min-w-0 flex-1">
                <p className="font-semibold text-ink">{a.title}</p>
                <p className="text-sm text-muted">
                  {KIND_LABEL[a.kind]} · {label(a.bookId, a.lesson)}
                  {a.dueAt ? ` · Due ${dateText(a.dueAt)}` : ""}
                </p>
              </div>
              <Button variant="ghost" aria-label={`Delete ${a.title}`} icon={<Trash2 size={16} aria-hidden="true" />} onClick={() => void remove(a)}>
                <span className="hidden sm:inline">Delete</span>
              </Button>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

type SetNotes = (fn: (list: ClassNote[] | null) => ClassNote[] | null) => void;

export function ClassNotesEditor({ cls }: { cls: TeacherClass }) {
  const books = classBooks(cls);
  const choice = useBookChoice(books);
  const [notes, setNotes] = useState<ClassNote[] | null>(null);
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [loadError, setLoadError] = useState("");
  const textId = useId();
  const base = notesBase(cls.id);
  const label = useChapterTitleMap([...new Set((notes ?? []).map((n) => n.bookId))]);

  useEffect(() => {
    api<{ notes: ClassNote[] }>(base)
      .then((d) => setNotes(d.notes))
      .catch((err) => setLoadError(errorText(err)));
  }, [base]);

  const here = (notes ?? []).filter((n) => n.bookId === choice.bookId && n.lesson === choice.lesson);
  const others = (notes ?? []).filter((n) => !(n.bookId === choice.bookId && n.lesson === choice.lesson));

  const add = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError("");
    try {
      const { note } = await api<{ note: ClassNote }>(base, { method: "POST", body: { bookId: choice.bookId, lesson: choice.lesson, text } });
      setNotes((list) => [...(list ?? []), note]);
      setText("");
    } catch (err) {
      setError(errorText(err));
    }
    setBusy(false);
  };

  return (
    <section aria-labelledby="class-notes" className="flex flex-col gap-4">
      <SectionTitle id="class-notes" title="Class notes" hint="Notes you write here appear for your students when they open that chapter." />
      <Card tone="soft">
        <form onSubmit={add} className="grid gap-4 md:grid-cols-2">
          <BookLessonPicker books={books} bookId={choice.bookId} lesson={choice.lesson} onBook={choice.setBookId} onLesson={choice.setLesson} />
          <label htmlFor={textId} className="block md:col-span-2">
            <span className="mb-1.5 block text-sm font-semibold text-ink">New note for this chapter</span>
            <textarea
              id={textId}
              value={text}
              onChange={(e) => setText(e.target.value)}
              maxLength={4000}
              rows={4}
              placeholder="For example: Learn the table on page 12 for Friday's test."
              className="w-full rounded-btn border border-line bg-surface px-3 py-2 text-base text-ink focus-visible:border-violet"
            />
          </label>
          <div className="md:col-span-2">
            <Err>{error}</Err>
          </div>
          <div className="md:col-span-2">
            <Button type="submit" loading={busy} disabled={!text.trim() || !choice.bookId}>
              Add note
            </Button>
          </div>
        </form>
      </Card>
      <Err>{loadError}</Err>
      {!notes && !loadError && <Loading label="Loading notes…" />}
      {notes && notes.length === 0 && <p className="text-muted">No notes yet.</p>}
      {here.length > 0 && <NoteList title="Notes for this chapter" notes={here} base={base} setNotes={setNotes} label={label} />}
      {others.length > 0 && <NoteList title="Other chapters" notes={others} base={base} setNotes={setNotes} label={label} />}
    </section>
  );
}

function NoteList({ title, notes, base, setNotes, label }: { title: string; notes: ClassNote[]; base: string; setNotes: SetNotes; label: (b: string, l: number) => string }) {
  return (
    <div>
      <h3 className="font-display text-lg font-semibold text-ink">{title}</h3>
      <ul className="mt-2 flex flex-col gap-3">
        {notes.map((n) => (
          <NoteItem key={n.id} note={n} base={base} setNotes={setNotes} label={label(n.bookId, n.lesson)} />
        ))}
      </ul>
    </div>
  );
}

function NoteItem({ note, base, setNotes, label }: { note: ClassNote; base: string; setNotes: SetNotes; label: string }) {
  const [editing, setEditing] = useState(false);
  const [text, setText] = useState(note.text);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const save = async () => {
    setBusy(true);
    setError("");
    try {
      const { note: saved } = await api<{ note: ClassNote }>(base, { method: "PATCH", body: { id: note.id, text } });
      setNotes((list) => list?.map((n) => (n.id === saved.id ? saved : n)) ?? null);
      setEditing(false);
    } catch (err) {
      setError(errorText(err));
    }
    setBusy(false);
  };

  const remove = async () => {
    if (!window.confirm("Delete this note?")) return;
    try {
      await api(`${base}?id=${encodeURIComponent(note.id)}`, { method: "DELETE" });
      setNotes((list) => list?.filter((n) => n.id !== note.id) ?? null);
    } catch (err) {
      setError(errorText(err));
    }
  };

  return (
    <li className="rounded-card border border-line/70 bg-surface p-4">
      {editing ? (
        <textarea
          aria-label="Edit note"
          value={text}
          onChange={(e) => setText(e.target.value)}
          maxLength={4000}
          rows={4}
          className="w-full rounded-btn border border-line bg-surface px-3 py-2 text-base text-ink focus-visible:border-violet"
        />
      ) : (
        <p className="whitespace-pre-wrap break-words text-ink">{note.text}</p>
      )}
      <div className="mt-2 flex flex-wrap items-center gap-2">
        <span className="mr-auto text-sm text-muted">
          {label} · {dateText(note.updatedAt)}
        </span>
        {editing ? (
          <>
            <Button loading={busy} disabled={!text.trim()} onClick={() => void save()}>
              Save
            </Button>
            <Button variant="ghost" onClick={() => (setEditing(false), setText(note.text))}>
              Cancel
            </Button>
          </>
        ) : (
          <>
            <Button variant="ghost" icon={<Pencil size={16} aria-hidden="true" />} onClick={() => setEditing(true)}>
              Edit
            </Button>
            <Button variant="ghost" icon={<Trash2 size={16} aria-hidden="true" />} onClick={() => void remove()}>
              Delete
            </Button>
          </>
        )}
      </div>
      <div className="mt-2">
        <Err>{error}</Err>
      </div>
    </li>
  );
}
