"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { BookSession } from "@/components/BookSession";
import { Catalog } from "@/components/Catalog";
import { ClassSpace } from "@/components/home/ClassSpace";
import { NoteNotice } from "@/components/notes/NoteNotice";
import type { CatalogItem } from "@/lib/book/types";
import { ENGINE, loadEngine, saveEngine } from "@/lib/engine";
import type { Provider } from "@/lib/voice/types";
import { parseDeepLink, type OpenAt } from "@/lib/home/classes";
import { loadLanguage, saveLanguage } from "@/lib/languages";

type Opened = { id: string; chunk?: number } & OpenAt;

function readerUrl(id: string, lesson?: number): string {
  const q = new URLSearchParams({ book: id });
  if (lesson) q.set("lesson", String(lesson));
  return `${window.location.pathname}?${q}`;
}

export function VoxeraApp({ classId }: { classId?: string }) {
  const [books, setBooks] = useState<CatalogItem[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [opened, setOpened] = useState<Opened | null>(() => {
    const start = classId ? parseDeepLink(window.location.search) : null;
    return start ? { id: start.book, lesson: start.lesson, teach: start.teach } : null;
  });
  const [link, setLink] = useState(() => (classId ? null : parseDeepLink(window.location.search)));
  const pushed = useRef(false);
  const open = useCallback((id: string, chunk?: number, at?: OpenAt) => {
    setOpened({ id, chunk, ...at });
    window.history.pushState(null, "", readerUrl(id, at?.lesson));
    pushed.current = true;
  }, []);
  const firstOpen = useRef(opened);
  useEffect(() => {
    const start = firstOpen.current;
    if (!start || pushed.current) return;
    window.history.replaceState(null, "", window.location.pathname);
    window.history.pushState(null, "", readerUrl(start.id, start.lesson));
    pushed.current = true;
  }, []);
  useEffect(() => {
    const onPop = () => {
      const at = parseDeepLink(window.location.search);
      pushed.current = Boolean(at);
      setOpened((cur) => (!at ? null : cur?.id === at.book ? cur : { id: at.book, lesson: at.lesson }));
    };
    window.addEventListener("popstate", onPop);
    return () => window.removeEventListener("popstate", onPop);
  }, []);
  const openedId = opened?.id;
  const onLesson = useCallback(
    (lesson: number) => {
      if (openedId && parseDeepLink(window.location.search)?.book === openedId) window.history.replaceState(null, "", readerUrl(openedId, lesson));
    },
    [openedId],
  );
  const exitReader = useCallback(() => {
    if (pushed.current && parseDeepLink(window.location.search)) {
      window.history.back();
      return;
    }
    window.history.replaceState(null, "", window.location.pathname);
    setOpened(null);
  }, []);
  const linkUsed = useCallback(() => {
    setLink(null);
    window.history.replaceState(null, "", window.location.pathname);
  }, []);
  const [language, setLanguage] = useState(loadLanguage);
  const [engine, setEngine] = useState<Provider>(() => loadEngine() ?? ENGINE);
  const [engines, setEngines] = useState<Provider[]>([ENGINE]);

  useEffect(() => {
    fetch("/api/engine")
      .then((r) => r.json() as Promise<{ engine?: Provider; available?: Provider[] }>)
      .then((d) => {
        const available = d.available?.length ? d.available : [ENGINE];
        setEngines(available);
        setEngine((current) => {
          const saved = loadEngine();
          if (saved && available.includes(saved)) return saved;
          return d.engine && available.includes(d.engine) ? d.engine : available.includes(current) ? current : available[0];
        });
      })
      .catch(() => {});
  }, []);

  const changeEngine = (value: Provider) => {
    setEngine(value);
    saveEngine(value);
  };

  const reloadBooks = useCallback(() => {
    fetch("/api/books")
      .then(async (res) => {
        if (!res.ok) throw new Error();
        setBooks((await res.json()) as CatalogItem[]);
        setError(null);
      })
      .catch(() => setError("The library could not be loaded. Check that the server is running."));
  }, []);

  useEffect(() => {
    reloadBooks();
  }, [reloadBooks]);

  const changeLanguage = (value: string) => {
    setLanguage(value);
    saveLanguage(value);
  };

  const screen = (() => {
  if (opened) {
    return (
      <BookSession
        key={opened.id}
        bookId={opened.id}
        openAt={opened.chunk}
        initialLesson={opened.lesson}
        initialTeach={opened.teach}
        initialQuiz={opened.quiz}
        resume={opened.resume}
        engine={engine}
        engines={engines}
        onEngine={changeEngine}
        language={language}
        onLanguage={changeLanguage}
        onExit={exitReader}
        onLesson={onLesson}
      />
    );
  }

  if (classId) {
    return <ClassSpace classId={classId} books={books} onOpen={open} onBooksChanged={reloadBooks} />;
  }

  return (
    <Catalog
      books={books}
      error={error}
      language={language}
      engine={engine}
      onLanguage={changeLanguage}
      onOpen={open}
      link={link}
      onLinkUsed={linkUsed}
      onBooksChanged={reloadBooks}
    />
  );
  })();

  return (
    <>
      {screen}
      <NoteNotice />
    </>
  );
}
