"use client";

import { Languages, Play, Share2, X } from "lucide-react";
import { useEffect, useState } from "react";
import { Button, Spinner } from "@/components/ui";
import type { Book } from "@/lib/book/types";
import { findLanguage } from "@/lib/languages";
import { sharePassage } from "@/lib/share";

type State = { status: "loading" } | { status: "error"; message: string } | { status: "done"; text: string };

const cacheKey = (bookId: string, chunk: number, language: string) => `voxera:translation:${bookId}:${chunk}:${language}`;

export function TranslationPanel({
  book,
  chunk,
  language,
  onListen,
  onClose,
}: {
  book: Book;
  chunk: number;
  language: string;
  onListen: (text: string) => void;
  onClose: () => void;
}) {
  const [state, setState] = useState<State>({ status: "loading" });

  useEffect(() => {
    let cancelled = false;
    const key = cacheKey(book.id, chunk, language);
    const saved = (() => {
      try {
        return localStorage.getItem(key);
      } catch {
        return null;
      }
    })();
    if (saved) {
      queueMicrotask(() => !cancelled && setState({ status: "done", text: saved }));
      return () => {
        cancelled = true;
      };
    }
    fetch("/api/insights", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ kind: "translate", bookId: book.id, chunk, language }),
    })
      .then(async (res) => {
        const data = (await res.json()) as { text?: string; error?: string };
        if (!res.ok || !data.text) throw new Error(data.error || "Could not translate this passage.");
        try {
          localStorage.setItem(key, data.text);
        } catch {}
        if (!cancelled) setState({ status: "done", text: data.text });
      })
      .catch((err: Error) => !cancelled && setState({ status: "error", message: err.message }));
    return () => {
      cancelled = true;
    };
  }, [book.id, chunk, language]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  const original = book.chunks[chunk]?.text ?? "";

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={`Translation in ${language}`}
      className="fixed inset-0 z-50 flex items-end justify-center bg-[rgb(var(--shade)/0.45)] p-0 backdrop-blur-[2px] sm:items-center sm:p-4"
    >
      <button type="button" tabIndex={-1} aria-hidden="true" onClick={onClose} className="absolute inset-0 cursor-default" />
      <div className="relative flex max-h-[90dvh] w-full max-w-4xl animate-[fade-up_200ms_ease-out] flex-col overflow-hidden rounded-t-[22px] border border-line bg-surface shadow-pop sm:rounded-[22px]">
        <div className="mx-auto mt-2 h-1 w-10 shrink-0 rounded-full bg-line sm:hidden" aria-hidden="true" />
        <div className="flex items-center justify-between gap-3 border-b border-line px-4 py-3 sm:px-6 sm:py-4">
          <div className="flex min-w-0 items-center gap-3">
            <span className="grid size-10 shrink-0 place-items-center rounded-full bg-violet-soft text-violet-strong">
              <Languages size={20} aria-hidden="true" />
            </span>
            <div className="min-w-0">
              <h2 className="truncate font-display text-xl font-semibold text-ink">In {language}</h2>
              <p className="truncate text-sm text-muted">{book.chunks[chunk]?.chapterTitle}</p>
            </div>
          </div>
          <Button variant="secondary" size="md" icon={<X size={18} />} autoFocus onClick={onClose}>
            Close
          </Button>
        </div>
        <div className="grid min-h-0 flex-1 overflow-y-auto overflow-x-hidden sm:grid-cols-2">
          <section className="border-b border-line p-4 sm:border-b-0 sm:border-r sm:p-6">
            <h3 className="mb-2.5 font-sans text-sm font-semibold text-muted">From the book</h3>
            <p lang={book.lang} className="whitespace-pre-line font-serif text-[1.05rem] leading-[1.7] text-page-ink">
              {original}
            </p>
          </section>
          <section className="bg-soft/60 p-4 sm:p-6" aria-live="polite">
            <h3 className="mb-2.5 font-sans text-sm font-semibold text-violet-strong">In {language}</h3>
            {state.status === "loading" && (
              <p className="flex items-center gap-2 text-base text-muted">
                <Spinner className="text-violet" /> Translating…
              </p>
            )}
            {state.status === "error" && (
              <p role="alert" className="text-base text-danger">
                {state.message}
              </p>
            )}
            {state.status === "done" && (
              <p lang={findLanguage(language)?.code} className="whitespace-pre-line text-[1.05rem] leading-[1.7] text-ink">
                {state.text}
              </p>
            )}
          </section>
        </div>
        {state.status === "done" && (
          <div className="flex flex-wrap gap-2 border-t border-line px-4 pb-[max(0.75rem,env(safe-area-inset-bottom))] pt-3 sm:px-6">
            <Button icon={<Play size={16} fill="currentColor" />} onClick={() => onListen(state.text)}>
              Listen
            </Button>
            <Button variant="secondary" icon={<Share2 size={16} />} onClick={() => void sharePassage(book, original, state.text)}>
              Share
            </Button>
          </div>
        )}
      </div>
    </div>
  );
}
