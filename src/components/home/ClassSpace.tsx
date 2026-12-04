"use client";

import { ArrowLeft, Eye, Megaphone, NotebookPen, Presentation, TrendingUp } from "lucide-react";
import Link from "next/link";
import { useEffect, useMemo, useRef, useState } from "react";
import { ShelfVolume, plainTitle } from "@/components/Bookshelf";
import { stamp } from "@/lib/home/date";
import { MyProgress } from "@/components/home/MyProgress";
import { HomeworkRow } from "@/components/home/HomeworkRow";
import { LogoMark } from "@/components/Logo";
import { startImport, useNcertAdded } from "@/components/NcertLibrary";
import { ThemeCycleButton } from "@/components/ThemeSwitch";
import { Button, Card, EmptyState, Spinner } from "@/components/ui";
import { markSeen } from "@/hooks/useClasses";
import type { CatalogItem } from "@/lib/book/types";
import { newestAt, sortHomework, type Assignment, type OpenAt } from "@/lib/home/classes";
import { fetchClassSpace, type ClassSpace as ClassData } from "@/lib/learn/records";
import type { AttemptRow } from "@/lib/learn/attempt";
import { ncertShelf } from "@/lib/ncert/shelf";

type Loaded<T> = { state: "loading" } | { state: "error" } | { state: "ready"; list: T[] };

const when = stamp;

export function ClassSpace({
  classId,
  books,
  onOpen,
  onBooksChanged,
}: {
  classId: string;
  books: CatalogItem[] | null;
  onOpen: (id: string, chunk?: number, at?: OpenAt) => void;
  onBooksChanged: () => void;
}) {
  const [data, setData] = useState<Loaded<ClassData>>({ state: "loading" });
  const [now] = useState(() => Date.now());
  const shelf = useMemo(() => ncertShelf(books ?? []), [books]);
  const space = data.state === "ready" ? data.list[0] : undefined;
  const mine = space?.class;
  const classBooks = useMemo(() => (mine?.books ?? []).map((id) => shelf.find((b) => b.id === id)).filter((b): b is CatalogItem => !!b), [mine, shelf]);
  const homework = useMemo(() => sortHomework((space?.assignments ?? []) as Assignment[]), [space]);
  const announcements = useMemo(() => [...(space?.announcements ?? [])].sort((a, b) => b.createdAt.localeCompare(a.createdAt)), [space]);
  const notes = space?.notes ?? [];
  const ended = Boolean((mine as { archived?: boolean } | undefined)?.archived);

  useEffect(() => {
    let stop = false;
    void fetchClassSpace(classId).then((got) => {
      if (stop) return;
      if (!got) return setData({ state: "error" });
      setData({ state: "ready", list: [got] });
      markSeen(classId, newestAt(got.announcements));
    });
    return () => {
      stop = true;
    };
  }, [classId]);

  const waiting = useRef<{ id: string; at?: OpenAt } | null>(null);
  const [preparing, setPreparing] = useState<string | null>(null);
  const openBook = (id: string, at?: OpenAt) => {
    const item = shelf.find((b) => b.id === id);
    if (item?.pending && item.ncert) {
      waiting.current = { id, at };
      setPreparing(id);
      startImport(item.ncert);
    } else onOpen(id, undefined, at);
  };
  useNcertAdded((id) => {
    onBooksChanged();
    const wait = waiting.current;
    if (wait?.id === id) {
      waiting.current = null;
      setPreparing(null);
      onOpen(id, undefined, wait.at);
    }
  });

  const [progress, setProgress] = useState(false);
  const resume = (row: AttemptRow) => onOpen(row.bookId, undefined, { resume: row });
  const bookTitle = (id: string) => {
    const b = shelf.find((x) => x.id === id);
    return b ? plainTitle(b) : id;
  };

  return (
    <div className="h-dvh min-w-0 overflow-y-auto overflow-x-hidden">
      <header className="mx-auto flex max-w-[1000px] items-center justify-between gap-2 px-3 pb-1 pt-2 sm:px-8 sm:pt-4">
        <Link href="/library" className="-ml-1 inline-flex min-h-11 items-center gap-2 rounded-btn px-2 text-base font-semibold text-ink transition-colors hover:bg-soft">
          <ArrowLeft size={20} aria-hidden /> My library
        </Link>
        <span className="flex items-center gap-2">
          <LogoMark size={28} className="shrink-0" />
          <ThemeCycleButton />
        </span>
      </header>

      <main className="mx-auto max-w-[1000px] px-4 pb-16 sm:px-8">
        {data.state === "loading" && (
          <p role="status" className="mt-10 flex items-center gap-3 text-base text-muted">
            <Spinner /> Opening your class…
          </p>
        )}
        {data.state === "error" && (
          <p role="alert" className="mt-6 rounded-card border border-danger-line bg-danger-soft px-4 py-3 text-base text-danger">
            Your class could not load right now. It may also have ended. Check your internet and try again, or go back to your library.
          </p>
        )}
        {data.state === "ready" && !mine && (
          <EmptyState
            title="This class is not in your list"
            message="You may have left it, or the link is wrong."
            action={
              <Link href="/library" className="inline-flex min-h-11 items-center rounded-btn px-4 font-semibold text-violet-strong underline">
                Back to my library
              </Link>
            }
            className="mt-8"
          />
        )}

        {mine && (
          <>
            <div className="mt-3 sm:mt-6">
              <h1 className="font-display text-[1.65rem] font-semibold leading-tight text-ink sm:text-4xl">{mine.name}</h1>
              <p className="mt-1 text-base text-muted">
                {mine.teacherName ? `Teacher: ${mine.teacherName}` : "Your class"}
                {mine.subject ? ` · ${mine.subject}` : ""}
                {mine.grade ? ` · Class ${mine.grade}` : ""}
              </p>
            </div>

            {ended && (
              <p role="status" className="mt-4 rounded-card border border-warn-line bg-warn-soft px-4 py-3 text-base text-ink">
                <span className="font-semibold">This class has ended.</span> You can still read the homework, notes and announcements below. Your own progress stays with you.
              </p>
            )}

            <section aria-labelledby="class-books" className="mt-6">
              <h2 id="class-books" className="font-display text-xl font-semibold text-ink">
                {classBooks.length === 1 ? "Class book" : "Class books"}
              </h2>
              <p className="mt-1 flex items-start gap-2 text-base text-muted">
                <Eye size={18} aria-hidden className="mt-0.5 shrink-0" /> Your teacher can see your progress in {classBooks.length === 1 ? "this book" : "these books"}.
              </p>
              {classBooks.length === 0 ? (
                <p className="mt-3 text-base text-muted">Your teacher has not added a book yet.</p>
              ) : (
                <ul className="mt-4 grid grid-cols-2 gap-4 sm:grid-cols-3 md:grid-cols-4">
                  {classBooks.map((b) => {
                    const busy = preparing === b.id;
                    return (
                      <li key={b.id}>
                        <button
                          type="button"
                          onClick={() => openBook(b.id)}
                          disabled={busy}
                          aria-busy={busy}
                          className="group block w-full text-left"
                        >
                          <span className="block rounded-xl shadow-card transition-transform group-hover:-translate-y-0.5">
                            <ShelfVolume book={b} eager high />
                          </span>
                          <span className="mt-2 block text-base font-semibold leading-snug text-ink">{plainTitle(b)}</span>
                          <span className="block text-sm font-medium text-violet-strong">
                            {busy ? (
                              <span role="status" className="inline-flex items-center gap-1.5">
                                <Spinner size={14} /> Getting the book ready
                              </span>
                            ) : (
                              "Open book"
                            )}
                          </span>
                        </button>
                      </li>
                    );
                  })}
                </ul>
              )}
            </section>

            <section aria-labelledby="class-homework" className="mt-8">
              <h2 id="class-homework" className="font-display flex items-center gap-2 text-xl font-semibold text-ink">
                <Presentation size={20} aria-hidden className="text-violet-strong" /> Homework
              </h2>
              <Card className="mt-3 p-2 sm:p-3">
                {homework.length === 0 ? (
                  <p className="px-2 py-3 text-base text-ink">{ended ? "No homework was set." : "No homework right now. Enjoy your reading."}</p>
                ) : (
                  <ul className="flex flex-col">
                    {homework.map((a) => (
                      <HomeworkRow
                        key={a.id}
                        a={a}
                        now={now}
                        preparing={preparing === a.bookId}
                        onOpen={() => openBook(a.bookId, ended ? { lesson: a.lesson } : { lesson: a.lesson, teach: a.kind === "teach" ? (a.unitId ?? "0") : undefined, quiz: a.kind === "quiz" })}
                      />
                    ))}
                  </ul>
                )}
              </Card>
            </section>

            <section aria-labelledby="class-announce" className="mt-8">
              <h2 id="class-announce" className="font-display flex items-center gap-2 text-xl font-semibold text-ink">
                <Megaphone size={20} aria-hidden className="text-violet-strong" /> Announcements
              </h2>
              <div className="mt-3">
                {
                  (announcements.length === 0 ? (
                    <p className="text-base text-muted">Nothing new from your teacher.</p>
                  ) : (
                    <ul className="flex flex-col gap-3">
                      {announcements.map((a) => (
                        <li key={a.id}>
                          <Card className="p-4">
                            <p className="whitespace-pre-line text-base leading-relaxed text-ink">{a.text}</p>
                            <p className="mt-2 text-sm text-muted">{when(a.createdAt)}</p>
                          </Card>
                        </li>
                      ))}
                    </ul>
                  ))}
              </div>
            </section>

            <section aria-labelledby="class-notes" className="mt-8">
              <h2 id="class-notes" className="font-display flex items-center gap-2 text-xl font-semibold text-ink">
                <NotebookPen size={20} aria-hidden className="text-violet-strong" /> Class notes
              </h2>
              <div className="mt-3">
                {
                  (notes.length === 0 ? (
                    <p className="text-base text-muted">Your teacher has not shared notes yet.</p>
                  ) : (
                    <ul className="flex flex-col gap-3">
                      {notes.map((n) => (
                        <li key={n.id}>
                          <Card className="p-4">
                            <p className="text-sm font-semibold text-violet-strong">
                              {bookTitle(n.bookId)} · lesson {n.lesson}
                            </p>
                            <p className="mt-1 whitespace-pre-line text-base leading-relaxed text-ink">{n.text}</p>
                            <div className="mt-2 flex items-center justify-between gap-2">
                              <span className="text-sm text-muted">{when(n.updatedAt)}</span>
                              <Button variant="soft" size="sm" className="min-h-11" onClick={() => openBook(n.bookId, { lesson: n.lesson })}>
                                Open lesson
                              </Button>
                            </div>
                          </Card>
                        </li>
                      ))}
                    </ul>
                  ))}
              </div>
            </section>

            <div className="mt-8">
              <Button variant="secondary" size="lg" icon={<TrendingUp size={18} aria-hidden />} onClick={() => setProgress(true)}>
                My progress in this class
              </Button>
            </div>
            {progress && <MyProgress books={books ?? []} bookIds={mine.books} onClose={() => setProgress(false)} onResume={resume} />}
          </>
        )}
      </main>
    </div>
  );
}
