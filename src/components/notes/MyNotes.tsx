"use client";

import { NotebookPen, Pencil, Printer, Trash2 } from "lucide-react";
import { useMemo, useState } from "react";
import { cleanLessonTitle, lessonNumber } from "@/components/OriginalPages";
import { NoteComposer } from "@/components/notes/NoteComposer";
import { RevisionSheet } from "@/components/notes/RevisionSheet";
import { UndoToast } from "@/components/notes/UndoToast";
import { Button, Chip, IconButton, SearchField, ToggleChip, type ChipTone } from "@/components/ui";
import type { Book } from "@/lib/book/types";
import { deleteNote, NOTE_LABEL, NOTE_TYPES, saveNote, searchNotes, useNotes, type MyNote, type NoteType } from "@/lib/notes/store";

export const NOTE_TONE: Record<NoteType, ChipTone> = {
  important: "warn",
  formula: "accent",
  doubt: "danger",
  exam: "success",
  note: "neutral",
};

export function MyNotes({
  book,
  onAdd,
  onOpen,
}: {
  book: Book;
  onAdd: () => void;
  onOpen: (note: MyNote) => void;
}) {
  const notes = useNotes(book.id);
  const [query, setQuery] = useState("");
  const [type, setType] = useState<NoteType | "all">("all");
  const [editing, setEditing] = useState<MyNote | null>(null);
  const [undo, setUndo] = useState<MyNote | null>(null);
  const [sheet, setSheet] = useState(false);

  const shown = useMemo(() => searchNotes(type === "all" ? notes : notes.filter((n) => n.type === type), query), [notes, type, query]);
  const present = NOTE_TYPES.filter((t) => notes.some((n) => n.type === t));
  const groups = book.chapters
    .map((chapter, position) => ({ chapter, position, items: shown.filter((n) => n.lesson === chapter.index) }))
    .filter((g) => g.items.length > 0);
  const known = new Set(book.chapters.map((c) => c.index));
  const strays = shown.filter((n) => !known.has(n.lesson));

  const remove = (note: MyNote) => {
    const gone = deleteNote(note.bookId, note.id);
    if (gone) setUndo(gone);
  };

  if (notes.length === 0) {
    return (
      <div className="flex flex-col items-center gap-2 px-4 py-8 text-center">
        <span className="flex size-12 items-center justify-center rounded-full bg-violet-soft text-violet-strong">
          <NotebookPen size={22} aria-hidden />
        </span>
        <p className="font-display text-lg font-semibold text-ink">No notes yet</p>
        <p className="max-w-xs text-[0.95rem] leading-relaxed text-muted">
          Tap a line in Text view and choose Add note, press Add note at the top, or say &ldquo;note this&rdquo; while Voxera reads.
        </p>
        <Button className="mt-2" onClick={onAdd} icon={<NotebookPen size={18} aria-hidden />}>
          Write a note
        </Button>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-3 pt-1">
      <div className="grid grid-cols-2 gap-2">
        <Button onClick={onAdd} icon={<NotebookPen size={18} aria-hidden />}>
          Add note
        </Button>
        <Button variant="secondary" onClick={() => setSheet(true)} icon={<Printer size={18} aria-hidden />}>
          Revision sheet
        </Button>
      </div>
      <SearchField label="Search your notes" hideLabel placeholder="Search your notes" value={query} onChange={(e) => setQuery(e.target.value)} />
      {present.length > 1 && (
        <div role="group" aria-label="Show notes of kind" className="-mx-4 flex gap-2 overflow-x-auto px-4 pb-1 [scrollbar-width:none] sm:-mx-5 sm:px-5">
          <ToggleChip pressed={type === "all"} onClick={() => setType("all")}>
            All
          </ToggleChip>
          {present.map((t) => (
            <ToggleChip key={t} pressed={type === t} onClick={() => setType(t)} className="whitespace-nowrap">
              {NOTE_LABEL[t]}
            </ToggleChip>
          ))}
        </div>
      )}

      {shown.length === 0 && <p className="px-1 py-6 text-center text-base text-muted">No notes match. Try another word or kind.</p>}

      {groups.map(({ chapter, position, items }) => (
        <section key={chapter.index} aria-label={`Lesson ${lessonNumber(book, position)}`}>
          <h3 lang={book.lang} className="px-1 pb-1 pt-2 text-[0.95rem] font-semibold text-violet-strong">
            Lesson {lessonNumber(book, position)} · {cleanLessonTitle(chapter.title)}
          </h3>
          <ul className="divide-y divide-line/70">
            {items.map((n) => (
              <NoteRow key={n.id} note={n} lang={book.lang} onOpen={() => onOpen(n)} onEdit={() => setEditing(n)} onDelete={() => remove(n)} />
            ))}
          </ul>
        </section>
      ))}
      {strays.length > 0 && (
        <section aria-label="Other notes">
          <h3 className="px-1 pb-1 pt-2 text-[0.95rem] font-semibold text-violet-strong">Other notes</h3>
          <ul className="divide-y divide-line/70">
            {strays.map((n) => (
              <NoteRow key={n.id} note={n} lang={book.lang} onOpen={() => onOpen(n)} onEdit={() => setEditing(n)} onDelete={() => remove(n)} />
            ))}
          </ul>
        </section>
      )}

      {editing && (
        <NoteComposer
          draft={editing}
          where={book.title}
          onClose={() => setEditing(null)}
          onDeleted={setUndo}
        />
      )}
      {undo && <UndoToast message="Note deleted." onUndo={() => saveNote(undo)} onDone={() => setUndo(null)} />}
      {sheet && <RevisionSheet book={book} notes={notes} onClose={() => setSheet(false)} />}
    </div>
  );
}

function NoteRow({
  note,
  lang,
  onOpen,
  onEdit,
  onDelete,
}: {
  note: MyNote;
  lang?: string;
  onOpen: () => void;
  onEdit: () => void;
  onDelete: () => void;
}) {
  return (
    <li className="px-1 py-3.5">
      <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
        <Chip tone={NOTE_TONE[note.type]}>{NOTE_LABEL[note.type]}</Chip>
        <span className="text-sm text-muted">
          {note.page ? `Page ${note.page} · ` : ""}
          {new Date(note.updatedAt).toLocaleDateString("en-GB", { day: "numeric", month: "short" })}
        </span>
      </div>
      {note.quote && (
        <p lang={lang} className="mt-2 line-clamp-3 border-l-[3px] border-violet/60 pl-3 font-serif text-base leading-snug text-muted">
          {note.quote}
        </p>
      )}
      {note.text && <p className="mt-2 whitespace-pre-wrap text-[1.0625rem] leading-snug text-ink">{note.text}</p>}
      <div className="mt-1 flex items-center gap-1">
        <Button variant="soft" onClick={onOpen}>
          Go to this
        </Button>
        <span className="flex-1" />
        <IconButton label="Edit this note" icon={<Pencil size={18} />} onClick={onEdit} />
        <IconButton label="Delete this note" icon={<Trash2 size={18} />} onClick={onDelete} className="hover:bg-danger-soft hover:text-danger" />
      </div>
    </li>
  );
}
