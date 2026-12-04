"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useEffect, useState } from "react";
import { ArrowLeft } from "lucide-react";
import { ChapterPdf, LessonPicker } from "@/components/OriginalPages";
import type { Book } from "@/lib/book/types";
import { Loading, Problem, bookName, catalogBook } from "./shared";

type PreviewBook = Book & { ncert: NonNullable<Book["ncert"]> };

function fromCatalog(bookId: string): PreviewBook | null {
  const b = catalogBook(bookId);
  if (!b) return null;
  return {
    id: bookId,
    title: bookName(b),
    author: "NCERT",
    source: "NCERT",
    language: b.medium,
    lang: b.medium === "Hindi" ? "hi" : "en",
    chapters: Array.from({ length: b.chapters }, (_, i) => ({
      index: i,
      title: `Chapter ${i + 1}`,
      firstChunk: 0,
      lastChunk: 0,
    })),
    chunks: [],
    ncert: { code: b.code, chapterFiles: [] },
  };
}

async function loadPreview(bookId: string): Promise<PreviewBook> {
  const res = await fetch(`/api/books/${encodeURIComponent(bookId)}`).catch(
    () => null,
  );
  if (res?.ok) {
    const book = (await res.json()) as Book;
    if (book.ncert && book.chapters.length) return book as PreviewBook;
  }
  const fallback = fromCatalog(bookId);
  if (!fallback)
    throw Object.assign(new Error("That book is not in the NCERT list."), {
      status: 404,
    });
  return fallback;
}

export function Preview({ bookId }: { bookId: string }) {
  const [book, setBook] = useState<PreviewBook | null>(null);
  const [error, setError] = useState<unknown>(null);
  const [chapter, setChapter] = useState(0);
  const from = useSearchParams().get("from");
  const classId = from && /^[\w-]{1,64}$/.test(from) ? from : null;

  useEffect(() => {
    loadPreview(bookId)
      .then((b) => {
        setBook(b);
        setChapter(b.chapters[0]?.index ?? 0);
      })
      .catch(setError);
  }, [bookId]);

  if (error) return <Problem error={error} />;
  if (!book) return <Loading label="Opening the book…" />;

  return (
    <div className="flex flex-col gap-3">
      <div>
        <Link
          href={classId ? `/teacher/classes/${classId}` : "/teacher"}
          className="-ml-1 inline-flex min-h-11 items-center gap-2 rounded-btn px-1 font-semibold text-muted hover:text-ink"
        >
          <ArrowLeft size={18} aria-hidden="true" />{" "}
          {classId ? "Back to the class" : "My classes"}
        </Link>
        <h1
          className="font-display text-[1.5rem] font-semibold leading-tight text-ink sm:text-[1.875rem]"
          lang={book.lang}
        >
          {book.title}
        </h1>
        <p className="text-sm text-muted">
          Original NCERT pages, for you to read. Students do not see this view.
        </p>
      </div>
      <LessonPicker
        book={book}
        chapter={chapter}
        onChapter={setChapter}
        className="sm:max-w-xl"
      />
      <div className="flex h-[calc(100dvh-15rem)] min-h-[420px] flex-col overflow-hidden rounded-card border border-line/70 bg-surface">
        <ChapterPdf book={book} chapter={chapter} className="min-h-0 flex-1" />
      </div>
    </div>
  );
}
