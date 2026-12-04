"use client";

import { useCallback, useEffect, useState } from "react";
import { BookSession } from "@/components/BookSession";
import { Catalog } from "@/components/Catalog";
import { ClassSpace } from "@/components/home/ClassSpace";
import { NoteNotice } from "@/components/notes/NoteNotice";
import type { CatalogItem } from "@/lib/book/types";
import { ENGINE, loadEngine, saveEngine } from "@/lib/engine";
import type { Provider } from "@/lib/voice/types";
import { parseDeepLink, type OpenAt } from "@/lib/home/classes";
import { loadLanguage, saveLanguage } from "@/lib/languages";

export function VoxeraApp({ classId }: { classId?: string }) {
  const [books, setBooks] = useState<CatalogItem[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [opened, setOpened] = useState<({ id: string; chunk?: number } & OpenAt) | null>(null);
  const [link, setLink] = useState(() => parseDeepLink(window.location.search));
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
        onExit={() => setOpened(null)}
      />
    );
  }

  if (classId) {
    return <ClassSpace classId={classId} books={books} onOpen={(id, chunk, at) => setOpened({ id, chunk, ...at })} onBooksChanged={reloadBooks} />;
  }

  return (
    <Catalog
      books={books}
      error={error}
      language={language}
      engine={engine}
      onLanguage={changeLanguage}
      onOpen={(id, chunk, at) => setOpened({ id, chunk, ...at })}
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
