"use client";

import { ArrowUp, BookOpen, Check as CheckIcon, CircleAlert, ClipboardCheck, Layers, MessageCircleQuestion, Mic, Pause, PencilLine, RotateCcw, X } from "lucide-react";
import type { ReactNode } from "react";
import { useEffect, useId, useRef, useState } from "react";
import { whyAddsSomething } from "@/lib/teach/why";
import { Button, cx, Spinner } from "@/components/ui";
import type { CheckResult, Drill, DrillItem } from "@/lib/context/manager";

const LETTERS = ["A", "B", "C", "D", "E"];

const KIND_LABEL: Record<Drill["kind"], string> = {
  quiz: "Quiz",
  test: "Whole-book test",
  cards: "Flashcards",
  revise: "Revision",
};

const KIND_ICON: Record<Drill["kind"], ReactNode> = {
  quiz: <PencilLine size={18} aria-hidden="true" />,
  test: <ClipboardCheck size={18} aria-hidden="true" />,
  cards: <Layers size={18} aria-hidden="true" />,
  revise: <RotateCcw size={18} aria-hidden="true" />,
};

const RESULT: Record<CheckResult, { text: string; tone: string; icon: ReactNode }> = {
  understood: { text: "Correct!", tone: "bg-success-soft text-success ring-success-line", icon: <CheckIcon size={20} strokeWidth={3} /> },
  partly: { text: "Partly right", tone: "bg-warn-soft text-warn ring-warn-line", icon: <CircleAlert size={20} strokeWidth={2.5} /> },
  revise: { text: "Not quite", tone: "bg-danger-soft text-danger ring-danger-line", icon: <X size={20} strokeWidth={3} /> },
};

function correctText(item: DrillItem): string | null {
  return item.options && item.correct !== undefined ? item.options[item.correct] : null;
}

function Feedback({ item, result, answer }: { item: DrillItem; result: CheckResult | null; answer: string | null }) {
  if (!result) {
    return (
      <p className="flex items-center gap-2 rounded-[14px] bg-soft px-4 py-3 text-base text-muted">
        <Spinner size={18} className="text-violet" /> Checking your answer…
      </p>
    );
  }
  const right = correctText(item);
  return (
    <div className={cx("animate-fade-up rounded-[14px] px-4 py-3.5 text-base leading-snug ring-1", RESULT[result].tone)}>
      <div className="font-display flex items-center gap-2.5 text-xl font-semibold">
        <span aria-hidden="true" className="flex size-8 items-center justify-center rounded-full bg-surface shadow-raise">
          {RESULT[result].icon}
        </span>
        {RESULT[result].text}
      </div>
      <div className="mt-2 flex flex-col gap-1 text-ink">
        {answer && result !== "understood" && <div className="text-muted">You said: {answer}</div>}
        {right && result !== "understood" && (
          <div>
            <span className="font-semibold">Right answer:</span> {right}
          </div>
        )}
        {item.a && whyAddsSomething(right, item.a) && (
          <div>
            <span className="font-semibold">Why:</span> {item.a}
          </div>
        )}
      </div>
    </div>
  );
}

function TypedAnswer({ onText, onSkip }: { onText: (text: string) => void; onSkip: () => void }) {
  const id = useId();
  const [text, setText] = useState("");
  return (
    <form
      className="mt-4"
      onSubmit={(e) => {
        e.preventDefault();
        if (text.trim()) onText(text);
      }}
    >
      <label htmlFor={id} className="text-sm font-semibold text-ink">
        Your answer
      </label>
      <textarea
        id={id}
        value={text}
        onChange={(e) => setText(e.target.value)}
        maxLength={1000}
        rows={3}
        placeholder="Write it in your own words"
        className="mt-1 min-h-24 w-full rounded-xl border border-line bg-soft px-4 py-3 text-base text-ink placeholder:text-muted focus:border-violet focus:bg-surface"
      />
      <div className="mt-2 grid grid-cols-[1fr_auto] gap-2">
        <Button type="submit" size="lg" disabled={!text.trim()}>
          Check my answer
        </Button>
        <Button type="button" size="lg" variant="secondary" onClick={onSkip}>
          I don&apos;t know
        </Button>
      </div>
    </form>
  );
}

function TestDoubt({ onAsk, silent, answer }: { onAsk: (text: string) => void; silent: boolean; answer?: string | null }) {
  const id = useId();
  const [open, setOpen] = useState(false);
  const [text, setText] = useState("");
  const [sent, setSent] = useState(false);
  if (!open) {
    return (
      <Button variant="ghost" onClick={() => setOpen(true)} icon={<MessageCircleQuestion size={18} aria-hidden="true" />} className="mt-3 -ml-3 min-h-11 text-violet-strong">
        Ask a doubt
      </Button>
    );
  }
  return (
    <form
      className="mt-3"
      onSubmit={(e) => {
        e.preventDefault();
        if (!text.trim()) return;
        onAsk(text);
        setText("");
        setSent(true);
      }}
    >
      <label htmlFor={id} className="text-sm font-semibold text-ink">
        Ask a doubt
      </label>
      <div className="mt-1 flex items-center gap-2">
        <input
          id={id}
          value={text}
          onChange={(e) => {
            setText(e.target.value);
            setSent(false);
          }}
          maxLength={500}
          placeholder="What is confusing you?"
          autoComplete="off"
          className="min-h-11 min-w-0 flex-1 rounded-xl border border-line bg-soft px-4 text-base text-ink placeholder:text-muted focus:border-violet focus:bg-surface"
        />
        <button
          type="submit"
          disabled={!text.trim()}
          aria-label="Send doubt"
          className="flex size-11 shrink-0 items-center justify-center rounded-xl bg-violet text-on-accent transition hover:bg-violet-strong active:scale-95 disabled:opacity-40"
        >
          <ArrowUp size={20} aria-hidden="true" />
        </button>
      </div>
      <p className="mt-1.5 text-sm text-muted" aria-live="polite">
        {silent
          ? sent
            ? "Saved in your Doubts. Here is the idea, without the answer."
            : "Your doubt is saved in Doubts. You get the idea behind it, not the answer."
          : sent
            ? "The teacher will explain the idea, without giving the answer."
            : "The teacher explains the idea but will not give you the answer."}
      </p>
      {sent && answer && (
        <p className="mt-2 whitespace-pre-line rounded-xl bg-soft px-4 py-3 text-base text-ink" aria-live="polite">
          {answer}
        </p>
      )}
    </form>
  );
}

export function DrillCard({
  drill,
  onPick,
  onSelf,
  onText,
  onClose,
  onAgain,
  onPause,
  onDoubt,
  explanation,
  onGoToLesson,
  currentLesson,
  lessonTitle,
  voice,
  spoken,
}: {
  drill: Drill;
  onPick: (index: number) => void;
  onSelf: (knew: boolean) => void;
  onText?: (text: string) => void;
  onClose: () => void;
  onAgain: () => void;
  onPause?: () => void;
  onDoubt?: (text: string) => void;
  explanation?: string | null;
  onGoToLesson?: (chapter: number) => void;
  currentLesson?: number;
  lessonTitle?: string;
  voice: "off" | "thinking" | "speaking" | "listening";
  spoken: string;
}) {
  const [revealed, setRevealed] = useState(-1);
  const active = drill.next < drill.items.length;
  const results = drill.results ?? [];
  const answers = drill.answers ?? [];
  const current = active ? drill.items[drill.next] : null;
  const lastIndex = drill.next - 1;
  const last = lastIndex >= 0 ? drill.items[lastIndex] : null;
  const marked = results.filter((r) => r !== null).length;
  const score = results.filter((r) => r === "understood").length;
  const pending = results.slice(0, drill.next).some((r) => r === null);
  const [revealedFor, setRevealedFor] = useState(-1);
  const said = spoken.toLowerCase();
  const reached =
    !current ||
    voice === "off" ||
    voice === "listening" ||
    said.includes(`question ${drill.next + 1}`) ||
    ((current.q ?? "").toLowerCase().split(/\s+/).slice(0, 4).join(" ").length > 8 &&
      said.includes((current.q ?? "").toLowerCase().split(/\s+/).slice(0, 4).join(" ")));
  if (reached && revealedFor < drill.next) setRevealedFor(drill.next);
  const showQuestion = reached || revealedFor >= drill.next;
  const showFeedback = voice !== "thinking";
  const bodyRef = useRef<HTMLDivElement>(null);
  const step = drill.next;
  useEffect(() => {
    bodyRef.current?.scrollTo({ top: 0 });
  }, [step, active]);
  const pausable = active && !!onPause && (drill.kind === "quiz" || drill.kind === "test");

  return (
    <section
      aria-label={KIND_LABEL[drill.kind]}
      className="fixed inset-x-3 bottom-[calc(4.25rem+env(safe-area-inset-bottom))] top-[calc(3.75rem+env(safe-area-inset-top))] z-[45] mx-auto flex max-w-xl animate-fade-up flex-col overflow-hidden rounded-[22px] border border-line/70 bg-surface shadow-pop sm:top-auto sm:max-h-[70dvh]"
    >
      <header className="border-b border-line/70 px-4 pb-3 pt-3 sm:px-5">
        <div className="flex items-center gap-3">
          <span aria-hidden="true" className="flex size-10 shrink-0 items-center justify-center rounded-full bg-violet-soft text-violet-strong">
            {KIND_ICON[drill.kind]}
          </span>
          <div className="min-w-0 flex-1">
            <div className="text-sm font-semibold text-violet-strong">{KIND_LABEL[drill.kind]}</div>
            <div className="font-display line-clamp-2 text-lg font-semibold leading-tight text-ink [overflow-wrap:anywhere]">{lessonTitle && (drill.kind === "quiz" || drill.kind === "cards") ? lessonTitle : drill.title}</div>
          </div>
          {pausable ? (
            <Button variant="secondary" onClick={onPause} icon={<Pause size={18} aria-hidden="true" />} title="Save your answers and come back later" className="-mr-1 px-3">
              Pause
            </Button>
          ) : (
            <Button variant="ghost" onClick={onClose} icon={<X size={18} aria-hidden="true" />} className="-mr-2 px-3 text-muted hover:text-ink">
              Close
            </Button>
          )}
        </div>
        <div className="mt-3 flex items-center gap-3">
          <ol aria-hidden="true" className="flex flex-1 gap-1">
            {drill.items.map((_, i) => {
              const r = results[i];
              return (
                <li
                  key={i}
                  className={cx(
                    "h-1.5 flex-1 rounded-full transition-colors duration-300",
                    r === "understood"
                      ? "bg-success"
                      : r === "partly"
                        ? "bg-warn"
                        : r === "revise"
                          ? "bg-danger"
                          : active && i === drill.next
                            ? "bg-violet"
                            : i < drill.next
                              ? "bg-muted/40"
                              : "bg-soft",
                  )}
                />
              );
            })}
          </ol>
          <span className="shrink-0 text-sm font-semibold tabular-nums text-muted" aria-live="polite">
            {active ? `${drill.kind === "cards" ? "Card" : "Question"} ${drill.next + 1} of ${drill.items.length}` : `Score ${score} / ${marked || drill.items.length}`}
          </span>
        </div>
      </header>

      <div ref={bodyRef} className="min-h-0 flex-1 overflow-y-auto overflow-x-hidden px-4 py-5 sm:px-5" aria-live="polite">
        {active && last && showFeedback && (
          <div className="mb-4">
            <Feedback item={last} result={results[lastIndex] ?? null} answer={answers[lastIndex] ?? null} />
          </div>
        )}
        {current && !showQuestion && (
          <p className="flex items-center gap-2 py-6 text-base text-muted">
            <Spinner size={18} className="text-violet" /> Voxera is about to ask question {drill.next + 1}…
          </p>
        )}

        {current && showQuestion && drill.kind === "cards" && current.term && (
          <div className="text-center">
            <div className="text-base text-muted">What does this word mean?</div>
            <div className="font-display mt-2 text-3xl font-semibold text-ink sm:text-4xl">{current.term}</div>
            <p className="mt-2 text-sm text-muted">Say the meaning aloud, or tap to check yourself.</p>
            {revealed === drill.next ? (
              <>
                <p className="mx-auto mt-4 max-w-md animate-fade-up rounded-[14px] bg-soft px-4 py-3 text-base leading-relaxed text-ink">{current.a}</p>
                <div className="mt-4 grid grid-cols-2 gap-2">
                  <Button size="lg" onClick={() => onSelf(true)} icon={<CheckIcon size={20} aria-hidden="true" />}>
                    I knew it
                  </Button>
                  <Button size="lg" variant="secondary" onClick={() => onSelf(false)}>
                    Not yet
                  </Button>
                </div>
              </>
            ) : (
              <Button size="lg" variant="secondary" className="mt-4" fullWidth onClick={() => setRevealed(drill.next)}>
                Show meaning
              </Button>
            )}
          </div>
        )}

        {current && showQuestion && drill.kind !== "cards" && (
          <div>
            <p className="font-display text-xl font-semibold leading-snug text-ink sm:text-[1.375rem]">{current.q ?? current.idea}</p>
            {current.options ? (
              <>
                <div className="mt-4 grid gap-2.5">
                  {current.options.map((o, i) => (
                    <button
                      key={o}
                      type="button"
                      onClick={() => onPick(i)}
                      className="group flex min-h-14 items-center gap-3 rounded-[14px] border border-line bg-surface px-3.5 py-3 text-left text-base font-medium text-ink shadow-[0_1px_2px_rgb(var(--shade)/0.05)] transition-[background-color,border-color,transform] duration-150 hover:border-violet hover:bg-violet-soft active:translate-y-px"
                    >
                      <span
                        aria-hidden="true"
                        className="font-display flex size-9 shrink-0 items-center justify-center rounded-full bg-soft text-base font-semibold text-violet-strong transition-colors group-hover:bg-violet group-hover:text-on-accent"
                      >
                        {LETTERS[i]}
                      </span>
                      <span>{o}</span>
                    </button>
                  ))}
                </div>
                <p className="mt-3 text-sm text-muted">{voice === "off" ? "Tap an answer." : "Tap an answer, or say it aloud."}</p>
              </>
            ) : onText ? (
              <>
                <TypedAnswer key={drill.next} onText={onText} onSkip={() => onSelf(false)} />
                {voice !== "off" && <p className="mt-2 text-sm text-muted">You can also say your answer aloud.</p>}
              </>
            ) : (
              <p className="mt-4 flex items-center gap-2 rounded-[14px] bg-soft px-4 py-3 text-base text-ink">
                <Mic size={18} aria-hidden="true" className="text-violet-strong" /> Say your answer aloud.
              </p>
            )}
            {onDoubt && drill.kind !== "revise" && <TestDoubt key={drill.next} onAsk={onDoubt} silent={voice === "off"} answer={voice === "off" ? explanation : null} />}
          </div>
        )}

        {!active && (
          <div>
            <div className="animate-fade-up rounded-card bg-violet-soft px-4 py-6 text-center">
              <div className="text-sm font-semibold text-violet-strong">Your score</div>
              <div className="font-display mt-1 text-6xl font-semibold tabular-nums text-ink">
                {score}
                <span className="text-3xl font-medium text-muted"> / {drill.items.length}</span>
              </div>
              <p className="mt-2 text-base text-ink">
                {pending
                  ? "Still checking the last answer…"
                  : drill.kind === "revise"
                    ? "Revision done. Results are saved in Progress."
                    : "All done! Every answer is saved in Progress."}
              </p>
            </div>
            <h3 className="font-display mt-6 text-lg font-semibold text-ink">Check your answers</h3>
            <ol className="mt-2 flex flex-col gap-2">
              {drill.items.map((item, i) => {
                const r = results[i];
                return (
                  <li
                    key={i}
                    className={cx(
                      "rounded-[14px] border px-3 py-3",
                      r === "understood" ? "border-success-line" : r === "partly" ? "border-warn-line" : r ? "border-danger-line" : "border-line",
                    )}
                  >
                    <div className="flex items-start gap-3">
                      <span
                        className={cx(
                          "flex size-7 shrink-0 items-center justify-center rounded-full",
                          r === "understood"
                            ? "bg-success-soft text-success"
                            : r === "partly"
                              ? "bg-warn-soft text-warn"
                              : r
                                ? "bg-danger-soft text-danger"
                                : "bg-soft text-muted",
                        )}
                      >
                        {r === "understood" ? (
                          <CheckIcon size={16} strokeWidth={3} aria-label="Correct" />
                        ) : r === "partly" ? (
                          <CircleAlert size={16} strokeWidth={2.5} aria-label={RESULT[r].text} />
                        ) : r ? (
                          <X size={16} strokeWidth={3} aria-label={RESULT[r].text} />
                        ) : (
                          <span className="text-sm" aria-label="Not answered">
                            –
                          </span>
                        )}
                      </span>
                      <div className="min-w-0 text-base leading-snug">
                        <div className="font-medium text-ink">
                          {i + 1}. {item.q ?? item.idea}
                        </div>
                        {answers[i] && <div className="mt-1 text-muted">You said: {answers[i]}</div>}
                        {correctText(item) && r !== "understood" && (
                          <div className="mt-1 text-ink">
                            <span className="font-semibold">Right answer:</span> {correctText(item)}
                          </div>
                        )}
                        {item.a && whyAddsSomething(correctText(item), item.a) && (
                          <div className="mt-1 text-ink">
                            <span className="font-semibold">Why:</span> {item.a}
                          </div>
                        )}
                        {onGoToLesson && r && r !== "understood" && item.chapter !== currentLesson && (
                          <Button variant="soft" size="sm" onClick={() => onGoToLesson(item.chapter)} icon={<BookOpen size={16} aria-hidden="true" />} className="mt-2 min-h-11">
                            Go to this lesson
                          </Button>
                        )}
                      </div>
                    </div>
                  </li>
                );
              })}
            </ol>
            <div className="mt-4 grid grid-cols-2 gap-2">
              <Button variant="secondary" size="lg" icon={<RotateCcw size={18} aria-hidden="true" />} onClick={onAgain}>
                Try again
              </Button>
              <Button size="lg" onClick={onClose}>
                Done
              </Button>
            </div>
          </div>
        )}
      </div>
    </section>
  );
}
