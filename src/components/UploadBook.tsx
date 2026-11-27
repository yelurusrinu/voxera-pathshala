"use client";

import { FileText, Loader2, Plus, Trash2, Upload, X } from "lucide-react";
import { useEffect, useId, useRef, useState, type DragEvent, type FormEvent } from "react";
import type { CatalogItem } from "@/lib/book/types";
import { LANGUAGES } from "@/lib/languages";

const MAX_BYTES = 15 * 1024 * 1024;
const ACCEPT = ".txt,.epub,.pdf,text/plain,application/epub+zip,application/pdf";

type Status = { kind: "idle" } | { kind: "uploading"; percent: number } | { kind: "processing" } | { kind: "error"; message: string };

export function isUploadedBook(book: Pick<CatalogItem, "uploaded">): boolean {
  return book.uploaded === true;
}

async function errorOf(res: Response, fallback: string): Promise<string> {
  const data = (await res.json().catch(() => null)) as { error?: string } | null;
  return data?.error || fallback;
}

export async function removeUploadedBook(id: string): Promise<void> {
  const res = await fetch(`/api/books/upload?id=${encodeURIComponent(id)}`, { method: "DELETE" });
  if (!res.ok) throw new Error(await errorOf(res, "The book could not be removed."));
}

function validate(file: File): string | null {
  if (!/\.(txt|epub|pdf)$/i.test(file.name)) return "Choose a .txt, .epub or .pdf file.";
  if (file.size === 0) return "That file is empty.";
  if (file.size > MAX_BYTES) return "That file is larger than 15 MB.";
  return null;
}

function send(form: FormData, onProgress: (percent: number) => void): Promise<{ id: string }> {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open("POST", "/api/books/upload");
    xhr.responseType = "json";
    xhr.upload.onprogress = (e) => {
      if (e.lengthComputable) onProgress(Math.round((e.loaded / e.total) * 100));
    };
    xhr.onload = () => {
      const data = xhr.response as { id?: string; error?: string } | null;
      if (xhr.status >= 200 && xhr.status < 300 && data?.id) resolve({ id: data.id });
      else reject(new Error(data?.error || `Upload failed (${xhr.status}).`));
    };
    xhr.onerror = () => reject(new Error("Could not reach the server."));
    xhr.send(form);
  });
}

function formatSize(bytes: number): string {
  return bytes < 1024 * 1024 ? `${Math.max(1, Math.round(bytes / 1024))} KB` : `${(bytes / 1024 / 1024).toFixed(1)} MB`;
}

export function UploadBook({
  onAdded,
  variant = "tile",
  className = "",
}: {
  onAdded: (id: string) => void;
  variant?: "tile" | "button";
  className?: string;
}) {
  const [open, setOpen] = useState(false);

  return (
    <>
      {variant === "tile" ? (
        <button
          type="button"
          onClick={() => setOpen(true)}
          className={`group flex h-[250px] w-[160px] flex-col items-center justify-center gap-3 rounded-[6px] border-2 border-dashed border-line bg-soft/60 px-4 text-center text-muted transition hover:border-violet hover:text-violet focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-violet/30 ${className}`}
        >
          <span className="flex size-11 items-center justify-center rounded-full bg-violet/10 text-violet transition group-hover:bg-violet group-hover:text-on-accent">
            <Plus size={22} />
          </span>
          <span className="font-serif text-lg leading-tight text-ink">Add your book</span>
          <span className="text-xs">.pdf, .txt or .epub</span>
        </button>
      ) : (
        <button
          type="button"
          onClick={() => setOpen(true)}
          className={`inline-flex items-center gap-2 rounded-full border border-line px-4 py-2 text-sm font-medium text-ink transition hover:border-violet hover:text-violet focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-violet/30 ${className}`}
        >
          <Plus size={16} />
          Add your book
        </button>
      )}
      {open && (
        <UploadDialog
          onClose={() => setOpen(false)}
          onAdded={(id) => {
            setOpen(false);
            onAdded(id);
          }}
        />
      )}
    </>
  );
}

function UploadDialog({ onClose, onAdded }: { onClose: () => void; onAdded: (id: string) => void }) {
  const titleId = useId();
  const inputRef = useRef<HTMLInputElement>(null);
  const dialogRef = useRef<HTMLDivElement>(null);
  const [file, setFile] = useState<File | null>(null);
  const [title, setTitle] = useState("");
  const [author, setAuthor] = useState("");
  const [language, setLanguage] = useState("");
  const [textbook, setTextbook] = useState(true);
  const [dragging, setDragging] = useState(false);
  const [status, setStatus] = useState<Status>({ kind: "idle" });
  const busy = status.kind === "uploading" || status.kind === "processing";

  useEffect(() => {
    dialogRef.current?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !busy) onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [busy, onClose]);

  const choose = (picked: File | undefined) => {
    if (!picked) return;
    const problem = validate(picked);
    setFile(problem ? null : picked);
    setStatus(problem ? { kind: "error", message: problem } : { kind: "idle" });
  };

  const onDrop = (e: DragEvent) => {
    e.preventDefault();
    setDragging(false);
    if (!busy) choose(e.dataTransfer.files[0]);
  };

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (!file || busy) return;
    const form = new FormData();
    form.append("file", file);
    if (title.trim()) form.append("title", title.trim());
    if (author.trim()) form.append("author", author.trim());
    if (language) form.append("language", language);
    form.append("kind", textbook ? "textbook" : "story");
    setStatus({ kind: "uploading", percent: 0 });
    try {
      const { id } = await send(form, (percent) =>
        setStatus(percent >= 100 ? { kind: "processing" } : { kind: "uploading", percent }),
      );
      onAdded(id);
    } catch (err) {
      setStatus({ kind: "error", message: err instanceof Error ? err.message : "Upload failed." });
    }
  };

  const fieldClass =
    "mt-1 w-full rounded-lg border border-line bg-transparent px-3 py-2 text-sm text-ink placeholder:text-muted focus:border-violet focus:outline-none focus:ring-2 focus:ring-violet/25 disabled:opacity-60";

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4" onMouseDown={(e) => e.target === e.currentTarget && !busy && onClose()}>
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        tabIndex={-1}
        className="w-full max-w-md rounded-3xl border border-line bg-paper p-6 text-ink shadow-[0_30px_80px_-30px_rgba(27,34,51,0.5)] focus:outline-none sm:p-7"
      >
        <div className="flex items-start justify-between gap-4">
          <div>
            <h2 id={titleId} className="font-serif text-2xl leading-tight text-ink">
              Add your book
            </h2>
            <p className="mt-1 text-sm text-muted">A textbook PDF with selectable text, or a .txt or EPUB file, up to 15 MB.</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={busy}
            aria-label="Close"
            className="rounded-full p-1.5 text-muted transition hover:bg-soft hover:text-ink disabled:opacity-40"
          >
            <X size={18} />
          </button>
        </div>

        <form onSubmit={submit} className="mt-5 space-y-4">
          <div
            role="button"
            tabIndex={0}
            onClick={() => !busy && inputRef.current?.click()}
            onKeyDown={(e) => {
              if ((e.key === "Enter" || e.key === " ") && !busy) {
                e.preventDefault();
                inputRef.current?.click();
              }
            }}
            onDragOver={(e) => {
              e.preventDefault();
              setDragging(true);
            }}
            onDragLeave={() => setDragging(false)}
            onDrop={onDrop}
            className={`flex cursor-pointer flex-col items-center justify-center gap-2 rounded-2xl border-2 border-dashed px-4 py-7 text-center transition focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-violet/30 ${
              dragging ? "border-violet bg-violet/10" : "border-line bg-soft hover:border-violet"
            }`}
          >
            {file ? (
              <>
                <FileText size={26} className="text-violet" />
                <span className="max-w-full truncate text-sm font-medium text-ink">{file.name}</span>
                <span className="text-xs text-muted">{formatSize(file.size)} · click to choose another</span>
              </>
            ) : (
              <>
                <Upload size={26} className="text-violet" />
                <span className="text-sm text-ink">Drop a file here, or click to choose</span>
                <span className="text-xs text-muted">.pdf, .txt or .epub</span>
              </>
            )}
            <input
              ref={inputRef}
              type="file"
              accept={ACCEPT}
              className="hidden"
              onChange={(e) => {
                choose(e.target.files?.[0]);
                e.target.value = "";
              }}
            />
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <label className="block text-xs font-medium text-muted sm:col-span-2">
              Title <span className="font-normal">(optional)</span>
              <input value={title} onChange={(e) => setTitle(e.target.value)} disabled={busy} maxLength={160} placeholder="Taken from the file if blank" className={fieldClass} />
            </label>
            <label className="block text-xs font-medium text-muted">
              Author <span className="font-normal">(optional)</span>
              <input value={author} onChange={(e) => setAuthor(e.target.value)} disabled={busy} maxLength={120} className={fieldClass} />
            </label>
            <label className="block text-xs font-medium text-muted">
              Language
              <select value={language} onChange={(e) => setLanguage(e.target.value)} disabled={busy} className={fieldClass}>
                <option value="">Detect automatically</option>
                {LANGUAGES.map((l) => (
                  <option key={l.code} value={l.value}>
                    {l.value}
                  </option>
                ))}
              </select>
            </label>
          </div>

          <label className="flex items-start gap-2.5 rounded-xl border border-line bg-soft px-3 py-2.5 text-sm text-ink">
            <input type="checkbox" checked={textbook} onChange={(e) => setTextbook(e.target.checked)} disabled={busy} className="mt-0.5 accent-violet" />
            <span>
              This is a textbook or study material
              <span className="block text-xs text-muted">Voxera teaches it lesson by lesson, with notes, mind maps and quizzes.</span>
            </span>
          </label>

          {status.kind === "error" && (
            <p role="alert" className="rounded-lg border border-red-500/30 bg-red-500/10 px-3 py-2 text-sm text-danger">
              {status.message}
            </p>
          )}
          {busy && (
            <div aria-live="polite">
              <div className="flex items-center justify-between text-xs text-muted">
                <span>{status.kind === "processing" ? "Preparing chapters…" : "Uploading…"}</span>
                {status.kind === "uploading" && <span className="tabular-nums">{status.percent}%</span>}
              </div>
              <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-line">
                <div
                  className={`h-full rounded-full bg-violet transition-[width] ${status.kind === "processing" ? "animate-pulse" : ""}`}
                  style={{ width: `${status.kind === "uploading" ? Math.max(status.percent, 3) : 100}%` }}
                />
              </div>
            </div>
          )}

          <div className="flex justify-end gap-2 pt-1">
            <button type="button" onClick={onClose} disabled={busy} className="rounded-full px-4 py-2 text-sm text-muted transition hover:text-ink disabled:opacity-40">
              Cancel
            </button>
            <button
              type="submit"
              disabled={!file || busy}
              className="inline-flex items-center gap-2 rounded-full bg-violet px-5 py-2 text-sm font-medium text-on-accent transition hover:bg-violet-strong focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-violet/30 disabled:cursor-not-allowed disabled:opacity-50"
            >
              {busy && <Loader2 size={15} className="animate-spin" />}
              Add to shelf
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

export function RemoveUploadButton({
  book,
  onRemoved,
  className = "",
}: {
  book: Pick<CatalogItem, "id" | "title" | "uploaded">;
  onRemoved: (id: string) => void;
  className?: string;
}) {
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  if (!isUploadedBook(book)) return null;

  const remove = async () => {
    setBusy(true);
    setError(null);
    try {
      await removeUploadedBook(book.id);
      onRemoved(book.id);
    } catch (err) {
      setError(err instanceof Error ? err.message : "The book could not be removed.");
      setBusy(false);
    }
  };

  if (!confirming) {
    return (
      <button
        type="button"
        onClick={() => setConfirming(true)}
        aria-label={`Remove ${book.title} from your shelf`}
        className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs text-muted transition hover:bg-soft hover:text-danger ${className}`}
      >
        <Trash2 size={14} />
        Remove
      </button>
    );
  }
  return (
    <span className={`inline-flex flex-wrap items-center gap-2 text-xs ${className}`} role="group" aria-label={`Remove ${book.title}?`}>
      <span className="text-muted">{error ?? "Remove this book?"}</span>
      <button
        type="button"
        onClick={remove}
        disabled={busy}
        className="inline-flex items-center gap-1 rounded-full bg-red-600 px-3 py-1.5 font-medium text-white transition hover:bg-red-700 disabled:opacity-60"
      >
        {busy && <Loader2 size={12} className="animate-spin" />}
        Remove
      </button>
      <button type="button" onClick={() => setConfirming(false)} disabled={busy} className="rounded-full px-2 py-1.5 text-muted hover:text-ink">
        Cancel
      </button>
    </span>
  );
}
