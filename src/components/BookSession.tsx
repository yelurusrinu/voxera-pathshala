"use client";

import { ArrowLeft, ArrowUp, PanelLeft, X } from "lucide-react";
import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import { BookSidebar } from "@/components/BookSidebar";
import { Drawer, useMedia } from "@/components/Drawer";
import { AssistantDock } from "@/components/AssistantDock";
import { BookPages } from "@/components/BookPages";
import { LogoMark } from "@/components/Logo";
import { Notebook } from "@/components/Notebook";
import { StudyNotes } from "@/components/StudyNotes";
import { DrillCard } from "@/components/DrillCard";
import { TranslationPanel } from "@/components/TranslationPanel";
import { SearchPanel } from "@/components/SearchPanel";
import { SettingsMenu } from "@/components/SettingsMenu";
import { ShortcutsHelp } from "@/components/ShortcutsHelp";
import { Transcript } from "@/components/Transcript";
import { useVoxera } from "@/hooks/useVoxera";
import { nextStart } from "@/lib/book/tools";
import type { Book } from "@/lib/book/types";
import { describePosition } from "@/lib/context/manager";
import { findLanguage, LANGUAGES } from "@/lib/languages";
import { loadCaptions, saveCaptions } from "@/lib/captions";
import { loadTextSize, saveTextSize, scaleOf } from "@/lib/textSize";
import { setAssistantSpeaking, setPlaybackSpeed, setVoiceFocus, setVoiceProfile } from "@/lib/voice/pcm";
import { sharePassage } from "@/lib/share";
import { loadSpeed, saveSpeed } from "@/lib/speed";
import { addListening, markChapterFinished } from "@/lib/stats";
import { useMediaSession } from "@/hooks/useMediaSession";
import type { PassageExtra } from "@/components/BookPages";
import { loadProfile } from "@/lib/voice/voiceProfile";
import { loadVoiceFocus, saveVoiceFocus } from "@/lib/voiceFocus";
import type { Provider } from "@/lib/voice/types";

const DRAWER_KEY = "voxera:conversation-open";
const SIDEBAR_KEY = "voxera:book-sidebar";

function loadSidebar(): boolean {
  try {
    const saved = localStorage.getItem(SIDEBAR_KEY);
    if (saved) return saved === "1";
  } catch {}
  return typeof window !== "undefined" && window.matchMedia("(min-width: 1280px)").matches;
}
const WIDE = "(min-width: 1024px)";

const isWide = () => typeof window !== "undefined" && window.matchMedia(WIDE).matches;

function loadDrawer(): boolean {
  try {
    return isWide() && localStorage.getItem(DRAWER_KEY) === "1";
  } catch {
    return false;
  }
}

const PROMPTS = [
  "Continue where we stopped",
  "Who are the main characters so far?",
  "What has happened so far?",
];

const STUDY_PROMPTS = ["Continue where we stopped", "Explain this lesson simply", "Quiz me on this lesson", "Flashcards for key words", "Test me on the whole book", "Revise my weak topics"];

function wordAt(text: string, offset: number): string {
  const isWord = (ch: string) => /[\p{L}\p{M}\p{N}'’-]/u.test(ch);
  let start = Math.min(Math.max(0, offset), text.length - 1);
  if (!isWord(text[start] ?? "") && isWord(text[start - 1] ?? "")) start -= 1;
  let end = start;
  while (start > 0 && isWord(text[start - 1])) start -= 1;
  while (end < text.length && isWord(text[end])) end += 1;
  return text.slice(start, end).replace(/^['’-]+|['’-]+$/g, "");
}

const STATS_TICK_S = 15;

function quickReplies(language: string | null, reading: boolean, started: boolean, study = false): string[] {
  if (reading) return study ? ["Explain simply", "Give an everyday example", "Continue reading"] : ["Explain that", "Continue reading", "Recap so far"];
  const chosen = findLanguage(language);
  if (started) return study ? ["Continue where we stopped", "Quiz me", "Revise my weak topics"] : ["Continue where we stopped", "Recap so far", "Reset the memory"];
  if (chosen) return [chosen.startPrompt, "Tell me about this book first"];
  return [
    LANGUAGES[0].startPrompt,
    LANGUAGES[1].startPrompt,
    LANGUAGES[2].startPrompt,
    "Tell me about this book first",
  ];
}

interface SessionProps {
  language: string;
  engine: Provider;
  engines: Provider[];
  onEngine: (value: Provider) => void;
  onLanguage: (value: string) => void;
  onExit: () => void;
}

export function BookSession({ bookId, onExit, ...rest }: SessionProps & { bookId: string; openAt?: number }) {
  const [book, setBook] = useState<Book | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let cancelled = false;
    fetch(`/api/books/${encodeURIComponent(bookId)}`)
      .then(async (res) => {
        if (!res.ok) throw new Error();
        const data = (await res.json()) as Book;
        if (!cancelled) setBook(data);
      })
      .catch(() => {
        if (!cancelled) setFailed(true);
      });
    return () => {
      cancelled = true;
    };
  }, [bookId]);

  if (failed) {
    return (
      <div className="flex h-full flex-col items-center justify-center gap-4 px-6 text-center">
        <p className="font-serif text-2xl text-ink">This book could not be opened.</p>
        <p className="text-sm text-muted">Check that the server is running, then try again.</p>
        <button
          type="button"
          onClick={onExit}
          className="mt-2 flex items-center gap-2 rounded-full border border-line bg-surface px-4 py-2 text-sm text-ink transition hover:border-violet hover:text-violet"
        >
          <ArrowLeft size={15} /> Back to the library
        </button>
      </div>
    );
  }

  if (!book) return <BookSkeleton onExit={onExit} />;

  return <Session key={rest.engine} book={book} onExit={onExit} {...rest} />;
}

function Session({
  book,
  language,
  engine,
  engines,
  onEngine,
  onLanguage,
  onExit,
  openAt,
}: SessionProps & { book: Book; openAt?: number }) {
  const v = useVoxera(book, engine, language || null);
  const wideLayout = useMedia(WIDE);
  const [sidebar, setSidebarState] = useState(loadSidebar);
  const [sideDrawer, setSideDrawer] = useState(false);
  const closeSideDrawer = useCallback(() => setSideDrawer(false), []);
  const [visibleChapter, setVisibleChapter] = useState(0);
  const setSidebar = (open: boolean) => {
    setSidebarState(open);
    try {
      localStorage.setItem(SIDEBAR_KEY, open ? "1" : "0");
    } catch {}
  };
  const toggleSidebar = () => (wideLayout ? setSidebar(!sidebar) : setSideDrawer((o) => !o));
  const jumped = useRef(false);
  const showPassage = v.showPassage;
  useEffect(() => {
    if (jumped.current || openAt === undefined) return;
    jumped.current = true;
    showPassage(openAt);
  }, [openAt, showPassage]);
  const [drawer, setDrawerState] = useState(loadDrawer);
  const [draft, setDraft] = useState("");
  const [textSize, setTextSize] = useState(loadTextSize);
  const [voiceFocus, setFocus] = useState(loadVoiceFocus);
  const [speed, setSpeed] = useState(loadSpeed);
  const [translating, setTranslating] = useState<number | null>(null);
  const [notesFor, setNotesFor] = useState<number | null>(null);
  const live = v.status !== "idle" && v.status !== "connecting";
  const otherLanguage =
    v.ctx.language && v.ctx.language !== book.language
      ? v.ctx.language
      : language && language !== book.language
        ? language
        : book.language === "English"
          ? "Telugu"
          : "English";
  const insightLanguage = v.ctx.language ?? (language || book.language);

  useEffect(() => {
    setPlaybackSpeed(speed);
  }, [speed]);

  useEffect(() => {
    void fetch("/api/warm", { method: "POST" }).catch(() => {});
  }, []);

  useEffect(() => {
    if (!live) return;
    const id = setInterval(() => addListening(STATS_TICK_S), STATS_TICK_S * 1000);
    return () => clearInterval(id);
  }, [live]);

  const finishedChapters = book.chapters.filter((c) => c.lastChunk <= v.ctx.furthestRead).length;
  useEffect(() => {
    if (finishedChapters > 0) markChapterFinished(book.id, finishedChapters);
  }, [book.id, finishedChapters]);

  useMediaSession({
    active: v.status !== "idle",
    title: book.title,
    artist: book.author,
    speaking: v.status === "speaking",
    onPlay: () => v.sendText("Continue reading", { detect: true }),
    onPause: v.interrupt,
    onStop: v.stop,
  });

  const onExtra = (chunk: number, action: PassageExtra, offset: number) => {
    const text = book.chunks[chunk]?.text ?? "";
    if (action === "save") {
      v.saveBookmark(chunk, offset);
      return;
    }
    if (action === "word") {
      const word = wordAt(text, offset);
      if (word) v.askAboutWord(chunk, word);
      return;
    }
    if (action === "share") {
      void sharePassage(book, text);
      return;
    }
    setTranslating(chunk);
  };

  const listenTo = (label: string, text: string) =>
    v.sendText(
      `[The listener asked to hear this ${label}. Read it aloud exactly as written, in its own language, then stop and wait without asking anything:]\n${text}`,
      { shown: `Listen: ${label}` },
    );

  useEffect(() => {
    setVoiceFocus(voiceFocus);
  }, [voiceFocus]);

  useEffect(() => {
    setVoiceProfile(loadProfile());
  }, []);

  useEffect(() => {
    setAssistantSpeaking(v.status === "speaking");
  }, [v.status]);

  const setDrawer = useCallback((open: boolean) => {
    setDrawerState(open);
    if (!isWide()) return;
    try {
      localStorage.setItem(DRAWER_KEY, open ? "1" : "0");
    } catch {
      return;
    }
  }, []);

  useEffect(() => {
    if (!drawer) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setDrawer(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [drawer, setDrawer]);

  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (!draft.trim()) return;
    v.sendText(draft, { detect: true });
    setDraft("");
  };

  const [captions, setCaptions] = useState(loadCaptions);
  const [captionsFrom, setCaptionsFrom] = useState<{ id: string; offset: number } | null>(null);
  const lastEntry = v.entries.length > 0 ? v.entries[v.entries.length - 1] : null;
  const latest = (() => {
    if (!captions || !lastEntry) return null;
    if (!captionsFrom || lastEntry.id !== captionsFrom.id) {
      const startIndex = captionsFrom ? v.entries.findIndex((e) => e.id === captionsFrom.id) : -1;
      return v.entries.length - 1 > startIndex ? lastEntry : null;
    }
    const fresh = lastEntry.text.slice(captionsFrom.offset).replace(/^\S*\s*/, "");
    return fresh ? { ...lastEntry, text: fresh } : null;
  })();
  const activeTopic = v.ctx.topics.find((t) => t.id === v.ctx.activeTopicId);

  return (
    <div className="flex h-full flex-col">
      <header className="relative flex items-center justify-between gap-2 border-b border-line px-2 py-2.5 transition-colors sm:gap-4 sm:px-6">
        <div className="flex min-w-0 items-center gap-1.5 sm:gap-3">
          <button
            type="button"
            onClick={onExit}
            aria-label="Back to the library"
            title="Back to the library"
            className="rounded-full p-2 text-ink transition hover:bg-soft active:scale-95"
          >
            <ArrowLeft size={18} />
          </button>
          <button
            type="button"
            onClick={toggleSidebar}
            aria-label="Contents and saved lines"
            aria-expanded={wideLayout ? sidebar : sideDrawer}
            title="Contents and saved lines"
            className={`rounded-full p-2 transition hover:bg-soft active:scale-95 ${
              (wideLayout ? sidebar : sideDrawer) ? "text-violet" : "text-ink"
            }`}
          >
            <PanelLeft size={18} />
          </button>
          <LogoMark size={28} className="hidden shrink-0 xl:block" />
          <div className="min-w-0">
            <div className="flex min-w-0 items-center gap-2">
              <span lang={book.lang} className="truncate font-serif text-base text-ink">{book.title}</span>
            </div>
            <div className="truncate text-xs text-muted">
              {book.author} · {describePosition(v.ctx, book).replace("The listener has", "You have")}
              {activeTopic ? ` · Topic: ${activeTopic.title}` : ""}
            </div>
          </div>
        </div>

        <div className="flex shrink-0 items-center gap-0.5 sm:gap-1">
          <SearchPanel bookId={book.id} reading={v.ctx} onOpenPassage={v.showPassage} />
          <Notebook
            book={book}
            furthestRead={v.ctx.furthestRead}
            language={insightLanguage}
            bookmarks={v.ctx.bookmarks ?? []}
            checks={v.ctx.checks ?? []}
            learner={v.ctx.learner ?? null}
            onListen={(title, text) => listenTo(`summary of ${title}`, text)}
            onOpenPassage={v.showPassage}
            onDeleteBookmark={v.deleteBookmark}
            onNotes={setNotesFor}
            onQuiz={(chapter) => v.beginDrill("quiz", chapter)}
            onCards={(chapter) => v.beginDrill("cards", chapter)}
            onTest={() => v.beginDrill("test", 0)}
            onRevise={() => v.beginDrill("revise", 0)}
            doubts={v.ctx.doubts ?? []}
            tests={v.ctx.tests ?? []}
          />
          <SettingsMenu
            textSize={textSize}
            level={v.ctx.level}
            spoilerGuard={v.ctx.spoilerGuard}
            guided={v.ctx.guided}
            answerLength={v.ctx.answerLength ?? "brief"}
            pace={v.ctx.pace ?? "normal"}
            onAnswerLength={v.setAnswerLength}
            speed={speed}
            onSpeed={(value) => {
              setSpeed(value);
              saveSpeed(value);
            }}
            kids={v.ctx.kids ?? false}
            onKids={v.setKids}
            onPace={v.setPace}
            onGuided={v.setGuided}
            onTextSize={(value) => {
              setTextSize(value);
              saveTextSize(value);
            }}
            onLevel={v.setLevel}
            onSpoilerGuard={v.setSpoilerGuard}
            onReset={v.resetConversation}
            engine={engine}
            engines={engines}
            onEngine={onEngine}
            voiceFocus={voiceFocus}
            onVoiceFocus={(value) => {
              setFocus(value);
              saveVoiceFocus(value);
            }}
          />
          <ShortcutsHelp />
        </div>
      </header>

      <div className="flex min-h-0 flex-1">
        {wideLayout && sidebar && (
          <aside aria-label="Book sidebar" className="w-[16.25rem] shrink-0 border-r border-line bg-surface">
            <BookSidebar
                book={book}
                furthestRead={v.ctx.furthestRead}
                current={visibleChapter}
                bookmarks={v.ctx.bookmarks ?? []}
                onChapter={(chunk) => v.focusOn(chunk, true)}
                onPassage={v.showPassage}
                onClose={() => setSidebar(false)}
                variant="panel"
            />
          </aside>
        )}
        {!wideLayout && (
          <Drawer open={sideDrawer} onClose={closeSideDrawer} label="Book sidebar">
            <BookSidebar
                book={book}
                furthestRead={v.ctx.furthestRead}
                current={visibleChapter}
                bookmarks={v.ctx.bookmarks ?? []}
                onChapter={(chunk) => {
                  v.focusOn(chunk, true);
                  closeSideDrawer();
                }}
                onPassage={(chunk) => {
                  v.showPassage(chunk);
                  closeSideDrawer();
                }}
                onClose={closeSideDrawer}
                variant="drawer"
            />
          </Drawer>
        )}
        <div className="flex min-w-0 flex-1 flex-col">
          <div className="min-h-0 flex-1 px-6 pt-3 sm:px-16">
            <BookPages
              book={book}
              cited={v.cited}
              focus={v.focus}
              position={v.ctx.position}
              next={nextStart(v.ctx)}
              readingCount={v.narrating ? v.ctx.lastBlockSize : 0}
              speaking={v.speaking}
              furthestRead={v.ctx.furthestRead}
              scale={scaleOf(textSize)}
              onMarkRead={v.markReadHere}
              onAsk={v.askAboutPassage}
              onChapter={setVisibleChapter}
              onExtra={onExtra}
            />
          </div>

          <AssistantDock
            status={v.status}
            engine={engine}
            muted={v.muted}
            latest={latest}
            captions={captions}
            onCaptions={(on) => {
              setCaptions(on);
              saveCaptions(on);
              setCaptionsFrom(on && lastEntry ? { id: lastEntry.id, offset: lastEntry.text.length } : null);
            }}
            message={v.error ?? v.notice}
            isError={Boolean(v.error)}
            replies={v.choices.length > 0 ? v.choices : quickReplies(v.ctx.language, v.narrating, v.ctx.furthestRead >= 0, book.kind === "textbook")}
            onDismissMessage={v.dismissMessage}
            language={v.ctx.language ?? ""}
            getLevel={v.getLevel}
            onStart={() => void v.start({ greet: true })}
            onToggleMute={v.toggleMute}
            onInterrupt={v.interrupt}
            onEnd={v.stop}
            sleep={v.sleep}
            onSleep={v.setSleep}
            onReply={(text) => v.sendText(text, { detect: true })}
            onLanguage={(value) => {
              onLanguage(value);
              v.setLanguage(value || null);
            }}
            hasHistory={v.entries.length > 0}
            conversationOpen={drawer}
            onToggleConversation={() => setDrawer(!drawer)}
          />
        </div>

        {drawer && (
          <button
            type="button"
            aria-label="Close conversation"
            onClick={() => setDrawer(false)}
            className="fixed inset-0 z-30 cursor-default bg-[rgb(var(--shade)/0.35)] lg:hidden"
          />
        )}
        <aside
          aria-label="Conversation"
          inert={!drawer}
          className={`fixed inset-x-0 bottom-0 z-40 h-[70dvh] overflow-hidden rounded-t-2xl border-t border-line bg-surface shadow-pop transition-transform duration-300 ease-out lg:static lg:z-auto lg:h-auto lg:shrink-0 lg:translate-y-0 lg:rounded-none lg:border-t-0 lg:shadow-none lg:transition-[width] ${
            drawer ? "translate-y-0 lg:w-[25rem] lg:border-l" : "pointer-events-none translate-y-full lg:w-0"
          }`}
        >
          <div className="flex h-full flex-col lg:w-[25rem]">
            <div className="mx-auto mt-2 h-1 w-10 rounded-full bg-line lg:hidden" />
            <div className="flex items-center justify-between border-b border-line px-5 py-3">
              <h2 className="text-sm font-medium text-ink">Conversation</h2>
              <button
                type="button"
                onClick={() => setDrawer(false)}
                aria-label="Close conversation"
                className="rounded-full p-1.5 text-muted transition hover:bg-soft hover:text-ink"
              >
                <X size={16} />
              </button>
            </div>
            <div className="min-h-0 flex-1 overflow-y-auto px-5 py-4">
              <Transcript
                entries={v.entries}
                onOpenPassage={(chunk) => {
                  v.focusOn(chunk, true);
                  if (!isWide()) setDrawer(false);
                }}
              />
            </div>
            <div className="border-t border-line px-5 py-4">
              <div className="mb-3 flex flex-wrap gap-2">
                {(book.kind === "textbook" ? STUDY_PROMPTS : PROMPTS).map((p) => (
                  <button
                    key={p}
                    type="button"
                    onClick={() => v.sendText(p, { detect: true })}
                    disabled={v.status === "connecting"}
                    className="rounded-full border border-line px-3 py-1.5 text-xs text-ink/80 transition hover:border-violet hover:text-violet disabled:pointer-events-none disabled:opacity-50"
                  >
                    {p}
                  </button>
                ))}
              </div>
              <form onSubmit={submit} className="flex items-center gap-2">
                <input
                  value={draft}
                  onChange={(e) => setDraft(e.target.value)}
                  maxLength={2000}
                  placeholder="Type a question about the book"
                  aria-label="Type a question"
                  className="min-w-0 flex-1 rounded-full border border-line bg-soft px-4 py-2.5 text-sm text-ink outline-none transition-colors placeholder:text-muted focus:border-violet focus:bg-surface"
                />
                <button
                  type="submit"
                  disabled={!draft.trim() || v.status === "connecting"}
                  aria-label="Send"
                  className="rounded-full bg-violet p-2.5 text-on-accent transition hover:bg-violet-strong active:scale-95 disabled:opacity-40"
                >
                  <ArrowUp size={16} />
                </button>
              </form>
              <p className="mt-2 text-[11px] text-muted">Typed questions are answered aloud.</p>
            </div>
          </div>
        </aside>
      </div>
      {v.ctx.drill && (
        <DrillCard
          key={`${v.ctx.drill.kind}:${v.ctx.drill.run ?? 0}`}
          drill={v.ctx.drill}
          onPick={v.answerOption}
          onSelf={v.markSelf}
          onClose={v.endDrill}
          voice={v.status === "idle" ? "off" : v.status === "connecting" ? "thinking" : v.status}
          spoken={[...v.entries].reverse().find((e) => e.role === "assistant")?.text ?? ""}
          onAgain={() => {
            const d = v.ctx.drill!;
            v.beginDrill(d.kind, d.items[0]?.chapter ?? 0, d.kind === "quiz" || d.kind === "cards" ? d.items : undefined);
          }}
        />
      )}
      {notesFor !== null && (
        <StudyNotes
          key={notesFor}
          book={book}
          chapter={notesFor}
          onChapter={setNotesFor}
          onClose={() => setNotesFor(null)}
          onListen={(title, text) => listenTo(title, text)}
          language={v.ctx.language}
          onQuiz={(chapter, notes) => {
            setNotesFor(null);
            v.beginDrill(
              "quiz",
              chapter,
              notes.quiz.map((x) => ({ idea: x.q, chapter, q: x.q, a: x.a, ...(x.options ? { options: x.options, correct: x.correct } : {}) })),
            );
          }}
        />
      )}
      {translating !== null && (
        <TranslationPanel
          book={book}
          chunk={translating}
          language={otherLanguage}
          onListen={(text) => {
            listenTo(`passage ${translating + 1} in ${otherLanguage}`, text);
            setTranslating(null);
          }}
          onClose={() => setTranslating(null)}
        />
      )}
    </div>
  );
}

function BookSkeleton({ onExit }: { onExit: () => void }) {
  return (
    <div className="flex h-full flex-col" aria-busy="true" aria-label="Opening the book">
      <header className="flex items-center gap-3 border-b border-line px-2 py-2.5 sm:px-6">
        <button
          type="button"
          onClick={onExit}
          aria-label="Back to the library"
          className="rounded-full p-2 text-ink transition hover:bg-soft"
        >
          <ArrowLeft size={18} />
        </button>
        <div className="flex flex-col gap-2">
          <div className="skeleton h-4 w-48 rounded-full" />
          <div className="skeleton h-3 w-72 max-w-[60vw] rounded-full" />
        </div>
      </header>
      <div className="flex min-h-0 flex-1 flex-col px-6 pb-6 pt-3 sm:px-16">
        <div className="mx-auto mb-2.5 flex w-full max-w-5xl items-center justify-between">
          <div className="skeleton h-12 w-56 rounded-2xl" />
          <div className="skeleton h-6 w-28 rounded-full" />
        </div>
        <div className="mx-auto flex min-h-0 w-full max-w-5xl flex-1 overflow-hidden rounded-lg border border-paper-line bg-paper shadow-spread">
          {[0, 1].map((side) => (
            <div key={side} className={`flex-1 px-11 pt-14 ${side ? "border-l border-paper-line max-lg:hidden" : ""}`}>
              {Array.from({ length: 9 }, (_, i) => (
                <div
                  key={i}
                  className="skeleton mb-4 h-3.5 rounded-full"
                  style={{ width: `${i % 4 === 3 ? 62 : 92 - ((i * 7) % 12)}%`, animationDelay: `${i * 60}ms` }}
                />
              ))}
            </div>
          ))}
        </div>
        <div className="mx-auto mt-6 skeleton size-[76px] rounded-full" />
      </div>
    </div>
  );
}
