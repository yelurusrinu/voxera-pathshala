"use client";

import { Trash2 } from "lucide-react";
import { useEffect, useId, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Button, cx, ToggleChip } from "@/components/ui";
import { deleteNote, MAX_QUOTE, MAX_TEXT, NOTE_LABEL, NOTE_TYPES, saveNote, type MyNote, type NoteType } from "@/lib/notes/store";

export interface NoteDraft {
  id?: string;
  bookId: string;
  lesson: number;
  page?: number;
  quote?: string;
  text?: string;
  type?: NoteType;
}

export function NoteComposer({
  draft,
  where,
  onClose,
  onSaved,
  onDeleted,
}: {
  draft: NoteDraft;
  where: string;
  onClose: () => void;
  onSaved?: (note: MyNote) => void;
  onDeleted?: (note: MyNote) => void;
}) {
  const titleId = useId();
  const area = useRef<HTMLTextAreaElement>(null);
  const [text, setText] = useState(draft.text ?? "");
  const [type, setType] = useState<NoteType>(draft.type ?? "note");
  const [problem, setProblem] = useState<string | null>(null);
  const editing = Boolean(draft.id);
  const quote = draft.quote?.slice(0, MAX_QUOTE);

  useEffect(() => {
    const el = area.current;
    el?.focus();
    el?.setSelectionRange(el.value.length, el.value.length);
  }, []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      e.stopPropagation();
      onClose();
    };
    document.addEventListener("keydown", onKey, true);
    return () => document.removeEventListener("keydown", onKey, true);
  }, [onClose]);

  const save = () => {
    if (!text.trim() && !quote) {
      setProblem("Write a few words first.");
      return;
    }
    const note = saveNote({ id: draft.id, bookId: draft.bookId, lesson: draft.lesson, page: draft.page, quote, text, type });
    if (!note) {
      setProblem("This note could not be saved. Your notes for this book may be full.");
      return;
    }
    onSaved?.(note);
    onClose();
  };

  const remove = () => {
    if (!draft.id) return;
    const gone = deleteNote(draft.bookId, draft.id);
    if (gone) onDeleted?.(gone);
    onClose();
  };

  return createPortal(
    <div className="fixed inset-0 z-[60] flex items-end justify-center sm:items-center sm:p-5">
      <button
        type="button"
        tabIndex={-1}
        aria-label="Close"
        onClick={onClose}
        className="absolute inset-0 cursor-default animate-[fade-in_160ms_ease-out] bg-[rgb(var(--shade)/0.45)] backdrop-blur-[2px]"
      />
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        className="relative flex max-h-[92dvh] w-full max-w-lg animate-[fade-up_180ms_ease-out] flex-col overflow-y-auto overflow-x-hidden overscroll-contain rounded-t-[22px] bg-surface p-4 pb-[max(1rem,env(safe-area-inset-bottom))] shadow-pop sm:rounded-[22px] sm:p-6"
      >
        <h2 id={titleId} className="font-display text-xl font-semibold leading-tight text-ink">
          {editing ? "Edit your note" : "Add a note"}
        </h2>
        <p className="mt-0.5 truncate text-sm text-muted">{where}</p>

        {quote && (
          <blockquote className="mt-3 line-clamp-4 border-l-[3px] border-violet/60 pl-3 font-serif text-base leading-snug text-ink">{quote}</blockquote>
        )}

        <label htmlFor="note-text" className="sr-only">
          Your note
        </label>
        <textarea
          id="note-text"
          ref={area}
          value={text}
          maxLength={MAX_TEXT}
          rows={4}
          onChange={(e) => {
            setText(e.target.value);
            setProblem(null);
          }}
          onKeyDown={(e) => {
            if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) {
              e.preventDefault();
              save();
            }
          }}
          placeholder={quote ? "Why does this matter? Add your own words…" : "Write what you want to remember…"}
          className="mt-3 min-h-28 w-full resize-y rounded-btn border border-line bg-bg px-3.5 py-3 text-base leading-relaxed text-ink placeholder:text-muted focus:border-violet focus:bg-surface focus:outline-none focus:ring-3 focus:ring-violet/20"
        />
        <div className="mt-1 flex items-center justify-between gap-3 text-[0.8125rem] text-muted">
          <span role={problem ? "alert" : undefined} className={cx(problem && "font-medium text-danger")}>
            {problem ?? <span className="hidden [@media(pointer:fine)]:inline">Ctrl or Cmd + Enter to save</span>}
          </span>
          {text.length > MAX_TEXT - 500 && <span className="tabular-nums">{MAX_TEXT - text.length} left</span>}
        </div>

        <div role="group" aria-label="Kind of note" className="mt-3 flex flex-wrap gap-2">
          {NOTE_TYPES.map((t) => (
            <ToggleChip key={t} pressed={type === t} onClick={() => setType(t)}>
              {NOTE_LABEL[t]}
            </ToggleChip>
          ))}
        </div>

        <div className="mt-5 flex flex-wrap items-center gap-2">
          {editing && (
            <Button variant="danger" onClick={remove} icon={<Trash2 size={18} aria-hidden />}>
              Delete
            </Button>
          )}
          <span className="flex-1" />
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button onClick={save}>{editing ? "Save changes" : "Save note"}</Button>
        </div>
      </div>
    </div>,
    document.body,
  );
}
