"use client";

import { Play, Share2, X } from "lucide-react";
import { useEffect, useState } from "react";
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
    <div role="dialog" aria-modal="true" aria-label={`Passage in ${language}`} className="fixed inset-0 z-50 flex items-end justify-center bg-[rgb(var(--shade)/0.4)] p-4 backdrop-blur-[2px] sm:items-center">
      <button type="button" tabIndex={-1} aria-hidden="true" onClick={onClose} className="absolute inset-0 cursor-default" />
      <div className="relative flex max-h-[85dvh] w-full max-w-4xl animate-[fade-up_200ms_ease-out] flex-col overflow-hidden rounded-2xl border border-line bg-surface shadow-pop">
        <div className="flex items-center justify-between border-b border-line px-5 py-3">
          <div className="min-w-0">
            <div className="truncate text-sm font-medium text-ink">Passage {chunk + 1} · in {language}</div>
            <div className="truncate text-xs text-muted">{book.chunks[chunk]?.chapterTitle}</div>
          </div>
          <div className="flex items-center gap-1">
            {state.status === "done" && (
              <>
                <button type="button" onClick={() => onListen(state.text)} className="flex items-center gap-1.5 rounded-full bg-violet px-3 py-1.5 text-xs text-on-accent transition hover:bg-violet-strong">
                  <Play size={12} fill="currentColor" /> Listen
                </button>
                <button type="button" aria-label="Share" onClick={() => void sharePassage(book, original, state.text)} className="rounded-full p-2 text-muted hover:bg-soft hover:text-violet">
                  <Share2 size={16} />
                </button>
              </>
            )}
            <button type="button" autoFocus aria-label="Close" onClick={onClose} className="rounded-full p-2 text-muted hover:bg-soft hover:text-ink">
              <X size={16} />
            </button>
          </div>
        </div>
        <div className="grid min-h-0 flex-1 gap-0 overflow-y-auto sm:grid-cols-2">
          <div className="border-b border-line p-5 sm:border-b-0 sm:border-r">
            <div className="mb-2 text-[11px] uppercase tracking-[0.14em] text-muted">Original</div>
            <p lang={book.lang} className="whitespace-pre-line font-serif text-[15px] leading-relaxed text-ink/85">{original}</p>
          </div>
          <div className="bg-paper p-5" aria-live="polite">
            <div className="mb-2 text-[11px] uppercase tracking-[0.14em] text-violet">{language}</div>
            {state.status === "loading" && <p className="text-sm text-muted">Translating…</p>}
            {state.status === "error" && <p className="text-sm text-danger">{state.message}</p>}
            {state.status === "done" && <p lang={findLanguage(language)?.code} className="whitespace-pre-line text-[15px] leading-relaxed text-ink">{state.text}</p>}
          </div>
        </div>
      </div>
    </div>
  );
}
