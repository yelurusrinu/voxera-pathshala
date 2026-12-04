"use client";

import { Trash2 } from "lucide-react";
import { useState } from "react";
import type { CatalogItem } from "@/lib/book/types";
import { Button, cx } from "@/components/ui";

export function isUploadedBook(book: Pick<CatalogItem, "uploaded">): boolean {
  return book.uploaded === true;
}

export async function removeUploadedBook(id: string): Promise<void> {
  const res = await fetch(`/api/books/upload?id=${encodeURIComponent(id)}`, { method: "DELETE" });
  if (!res.ok) {
    const data = (await res.json().catch(() => null)) as { error?: string } | null;
    throw new Error(data?.error || "The book could not be removed.");
  }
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
      <Button
        variant="ghost"
        size="sm"
        icon={<Trash2 size={16} aria-hidden="true" />}
        onClick={() => setConfirming(true)}
        aria-label={`Remove ${book.title} from your shelf`}
        className={cx("text-muted hover:text-danger", className)}
      >
        Remove
      </Button>
    );
  }
  return (
    <span className={cx("inline-flex flex-wrap items-center gap-2 text-sm", className)} role="group" aria-label={`Remove ${book.title}?`}>
      <span className={error ? "text-danger" : "text-muted"}>{error ?? "Remove this book?"}</span>
      <Button variant="danger" size="sm" loading={busy} onClick={remove}>
        Yes, remove
      </Button>
      <Button variant="ghost" size="sm" disabled={busy} onClick={() => setConfirming(false)}>
        Cancel
      </Button>
    </span>
  );
}
