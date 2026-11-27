"use client";

import { useCallback, useEffect, useState } from "react";
import { BookSession } from "@/components/BookSession";
import { Catalog } from "@/components/Catalog";
import { ProfileSwitcher } from "@/components/ProfileSwitcher";
import type { CatalogItem } from "@/lib/book/types";
import { ENGINE } from "@/lib/engine";
import { loadLanguage, saveLanguage } from "@/lib/languages";

export function VoxeraApp() {
  const [books, setBooks] = useState<CatalogItem[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [opened, setOpened] = useState<{ id: string; chunk?: number } | null>(null);
  const [language, setLanguage] = useState(loadLanguage);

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
        engine={ENGINE}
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
      engine={ENGINE}
      onLanguage={changeLanguage}
      onOpen={(id, chunk) => setOpened({ id, chunk })}
      onBooksChanged={reloadBooks}
    />
  );
}
