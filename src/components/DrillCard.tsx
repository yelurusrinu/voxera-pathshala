"use client";

import { Check as CheckIcon, Loader2, RotateCcw, X } from "lucide-react";
import { useState } from "react";
import type { CheckResult, Drill, DrillItem } from "@/lib/context/manager";

const LETTERS = ["A", "B", "C", "D", "E"];

const KIND_LABEL: Record<Drill["kind"], string> = {
  quiz: "Lesson quiz",
  test: "Whole-book test",
  cards: "Flashcards",
  revise: "Revision",
};

const RESULT: Record<CheckResult, { text: string; tone: string }> = {
  understood: { text: "Right", tone: "border-violet/40 bg-violet/10 text-violet" },
  partly: { text: "Partly right", tone: "border-warn-line bg-warn-soft text-warn" },
  revise: { text: "Not quite", tone: "border-danger-line bg-danger-soft text-danger" },
};

function correctText(item: DrillItem): string | null {
  return item.options && item.correct !== undefined ? item.options[item.correct] : null;
}

function Feedback({ item, result, answer }: { item: DrillItem; result: CheckResult | null; answer: string | null }) {
  if (!result) {
    return (
      <p className="flex items-center gap-2 text-xs text-muted">
        <Loader2 size={13} className="animate-spin" /> Checking your answer…
      </p>
    );
  }
  const right = correctText(item);
  return (
    <div className={`rounded-xl border px-3 py-2 text-[13px] leading-snug ${RESULT[result].tone}`}>
      <div className="font-semibold">{RESULT[result].text}</div>
      {answer && result !== "understood" && <div className="mt-0.5 text-ink/70">You said: {answer}</div>}
      {right && <div className="mt-0.5 text-ink">Answer: {right}</div>}
      {item.a && <div className="mt-0.5 text-ink/80">Why: {item.a}</div>}
    </div>
  );
}

export function DrillCard({
  drill,
  onPick,
  onSelf,
  onClose,
  onAgain,
  voice,
  spoken,
}: {
  drill: Drill;
  onPick: (index: number) => void;
  onSelf: (knew: boolean) => void;
  onClose: () => void;
  onAgain: () => void;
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
    (current.q ?? "").toLowerCase().split(/\s+/).slice(0, 4).join(" ").length > 8 && said.includes((current.q ?? "").toLowerCase().split(/\s+/).slice(0, 4).join(" "));
  if (reached && revealedFor < drill.next) setRevealedFor(drill.next);
  const showQuestion = reached || revealedFor >= drill.next;
  const showFeedback = voice !== "thinking";

  return (
    <section
      aria-label={KIND_LABEL[drill.kind]}
      className="fixed inset-x-3 bottom-28 z-40 mx-auto flex max-h-[62vh] max-w-xl flex-col overflow-hidden rounded-3xl border border-line bg-surface shadow-pop sm:bottom-32"
    >
      <header className="flex items-center gap-2 border-b border-line px-4 py-2.5">
        <div className="min-w-0 flex-1">
          <div className="text-[11px] uppercase tracking-wide text-violet">{KIND_LABEL[drill.kind]}</div>
          <div className="truncate text-sm font-medium text-ink">{drill.title}</div>
        </div>
        <span className="shrink-0 rounded-full bg-soft px-2.5 py-0.5 text-xs tabular-nums text-ink/80" aria-live="polite">
          {active ? `${drill.next + 1} of ${drill.items.length}` : `${score} / ${marked || drill.items.length}`}
        </span>
        <button type="button" onClick={onClose} aria-label="Close" className="rounded-full p-1.5 text-muted hover:bg-soft hover:text-ink">
          <X size={16} />
        </button>
      </header>

      <div className="min-h-0 flex-1 overflow-y-auto px-4 py-3" aria-live="polite">
        {active && last && showFeedback && (
          <div className="mb-3">
            <Feedback item={last} result={results[lastIndex] ?? null} answer={answers[lastIndex] ?? null} />
          </div>
        )}
        {current && !showQuestion && (
          <p className="flex items-center gap-2 py-6 text-sm text-muted">
            <Loader2 size={14} className="animate-spin" /> Voxera is about to ask question {drill.next + 1}…
          </p>
        )}

        {current && showQuestion && drill.kind === "cards" && current.term && (
          <div className="text-center">
            <div className="text-xs text-muted">What does this mean?</div>
            <div className="mt-1 font-serif text-3xl text-ink">{current.term}</div>
            <p className="mt-1 text-xs text-muted">Say the meaning aloud, or check yourself.</p>
            {revealed === drill.next ? (
              <>
                <p className="mx-auto mt-3 max-w-md rounded-xl bg-soft px-3 py-2 text-[14px] text-ink">{current.a}</p>
                <div className="mt-3 flex justify-center gap-2">
                  <button type="button" onClick={() => onSelf(true)} className="rounded-full bg-violet px-4 py-1.5 text-sm text-on-accent hover:bg-violet-strong">
                    I knew it
                  </button>
                  <button type="button" onClick={() => onSelf(false)} className="rounded-full border border-line px-4 py-1.5 text-sm text-ink hover:bg-soft">
                    Not yet
                  </button>
                </div>
              </>
            ) : (
              <button type="button" onClick={() => setRevealed(drill.next)} className="mt-3 rounded-full border border-violet/30 px-4 py-1.5 text-sm text-violet hover:bg-violet hover:text-on-accent">
                Show meaning
              </button>
            )}
          </div>
        )}

        {current && showQuestion && drill.kind !== "cards" && (
          <div>
            <p className="text-[15px] font-medium leading-snug text-ink">{current.q ?? current.idea}</p>
            {current.options ? (
              <div className="mt-3 grid gap-2">
                {current.options.map((o, i) => (
                  <button
                    key={o}
                    type="button"
                    onClick={() => onPick(i)}
                    className="flex items-center gap-3 rounded-xl border border-line px-3 py-2.5 text-left text-[14px] text-ink transition hover:border-violet hover:bg-violet/5 active:scale-[0.99]"
                  >
                    <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-soft text-xs font-semibold text-ink/70">{LETTERS[i]}</span>
                    {o}
                  </button>
                ))}
              </div>
            ) : (
              <p className="mt-2 text-xs text-muted">Say your answer aloud.</p>
            )}
            {current.options && <p className="mt-2 text-xs text-muted">Tap an answer or say it aloud.</p>}
          </div>
        )}

        {!active && (
          <div>
            <div className="text-center">
              <div className="font-serif text-4xl text-ink">
                {score}
                <span className="text-xl text-muted"> / {drill.items.length}</span>
              </div>
              <p className="mt-1 text-xs text-muted">
                {pending ? "Still checking the last answer…" : drill.kind === "revise" ? "Revision done. Results are in Progress." : "Done. Every answer is saved in Progress."}
              </p>
            </div>
            <ol className="mt-4 flex flex-col gap-2">
              {drill.items.map((item, i) => (
                <li key={i} className="rounded-xl border border-line px-3 py-2">
                  <div className="flex items-start gap-2">
                    <span className="mt-0.5 shrink-0">
                      {results[i] === "understood" ? (
                        <CheckIcon size={14} className="text-violet" />
                      ) : results[i] ? (
                        <X size={14} className="text-danger" />
                      ) : (
                        <span className="text-xs text-muted">–</span>
                      )}
                    </span>
                    <div className="min-w-0 text-[13px] leading-snug">
                      <div className="text-ink">{item.q ?? item.idea}</div>
                      {answers[i] && <div className="text-ink/60">You said: {answers[i]}</div>}
                      {correctText(item) && <div className="text-ink">Answer: {correctText(item)}</div>}
                      {item.a && <div className="text-ink/75">Why: {item.a}</div>}
                    </div>
                  </div>
                </li>
              ))}
            </ol>
            <div className="mt-3 flex justify-center gap-2">
              <button type="button" onClick={onAgain} className="flex items-center gap-1.5 rounded-full border border-violet/30 px-4 py-1.5 text-sm text-violet hover:bg-violet hover:text-on-accent">
                <RotateCcw size={13} /> Try again
              </button>
              <button type="button" onClick={onClose} className="rounded-full bg-violet px-4 py-1.5 text-sm text-on-accent hover:bg-violet-strong">
                Done
              </button>
            </div>
          </div>
        )}
      </div>
    </section>
  );
}
