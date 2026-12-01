"use client";

import { useCallback, useEffect, useState } from "react";
import { BookSession } from "@/components/BookSession";
import { Catalog } from "@/components/Catalog";
import { ProfileSwitcher } from "@/components/ProfileSwitcher";
import type { CatalogItem } from "@/lib/book/types";
import { ENGINE, loadEngine, saveEngine } from "@/lib/engine";
import type { Provider } from "@/lib/voice/types";
import { loadLanguage, saveLanguage } from "@/lib/languages";

export function VoxeraApp() {
  const [books, setBooks] = useState<CatalogItem[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [opened, setOpened] = useState<{ id: string; chunk?: number } | null>(null);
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

  if (opened) {
    return (
      <BookSession
        key={opened.id}
        bookId={opened.id}
        openAt={opened.chunk}
        engine={engine}
        engines={engines}
        onEngine={changeEngine}
        language={language}
        onLanguage={changeLanguage}
        onExit={() => setOpened(null)}
      />
    );
  }

  return (
    <Catalog
      sidebarFooter={<ProfileSwitcher />}
      books={books}
      error={error}
      language={language}
      engine={engine}
      onLanguage={changeLanguage}
      onOpen={(id, chunk) => setOpened({ id, chunk })}
      onBooksChanged={reloadBooks}
    />
  );
}
