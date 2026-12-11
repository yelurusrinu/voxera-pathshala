"use client";

import { ArrowLeft, ArrowRight, BadgeCheck, BookOpen, CircleHelp, FlaskConical, GraduationCap, Hand, Lightbulb, ListOrdered, PencilLine, RotateCcw, Sigma, WifiOff, X, type LucideIcon } from "lucide-react";
import { useEffect, useMemo, useRef, useState, type RefObject } from "react";
import { Button, Chip, cx, ProgressBar, SheetHeader, Spinner } from "@/components/ui";
import { atomTable, chemEquationTex } from "@/lib/teach/chem";
import { checkAnswer } from "@/lib/teach/check";
import type { SpeechLang } from "@/lib/teach/speech";
import type { TeachPlan, TeachResponse, Unit } from "@/lib/teach/types";
import { alignTries, atEnd, boardNote, chipLabels, initialBoard, laterTry, nextLabel, reduceBoard, stepCounter, stepView, type BoardAction, type BoardState } from "@/lib/teach/board";
import { parseTeachCommand, type TeachCommand } from "@/lib/teach/voice";
import { markTeachDone, isMathsBook, unitId } from "@/lib/teach/done";
import { ncertBookId } from "@/lib/ncert/catalog";
import { Chem, ChemContext, chemTex, Tex } from "./Tex";
import { TryIt } from "./TryIt";

export interface TeachVoice {
  live: boolean;
  say: (label: string, note: string) => boolean;
  note: (note: string) => void;
  listen: (fn: ((heard: string) => boolean) | null) => void;
}

const POLL_MS = 5000;
const POLL_LIMIT = 80;

const KIND_LABEL: Record<Unit["kind"], string> = {
  idea: "Big idea",
  definition: "Definition",
  formula: "Formula",
  worked_example: "Worked example",
  equation: "Chemical equation",
  figure_activity: "Activity",
  exercise: "Practice",
};

const KIND_ICON: Record<Unit["kind"], LucideIcon> = {
  idea: Lightbulb,
  definition: BookOpen,
  formula: Sigma,
  worked_example: ListOrdered,
  equation: FlaskConical,
  figure_activity: Hand,
  exercise: PencilLine,
};

const lastUnitKey = (plan: TeachPlan) => `teach-unit:${plan.bookId}:${plan.lesson}`;

function lastUnit(plan: TeachPlan): number {
  try {
    const n = Number(sessionStorage.getItem(lastUnitKey(plan)));
    return Number.isInteger(n) && n > 0 && n < plan.units.length ? n : 0;
  } catch {
    return 0;
  }
}

type Load = { state: "loading" } | { state: "preparing"; polls: number } | { state: "error"; message: string } | { state: "ready"; plan: TeachPlan };

export function TeachingBoard({ code, lesson, lang, voice, onClose, initialUnit }: { code: string; lesson: number; lang: SpeechLang; voice: TeachVoice; onClose: () => void; initialUnit?: string }) {
  const [load, setLoad] = useState<Load>({ state: "loading" });
  const [attempt, setAttempt] = useState(0);
  const [online, setOnline] = useState(true);

  useEffect(() => {
    const update = () => setOnline(navigator.onLine);
    update();
    window.addEventListener("online", update);
    window.addEventListener("offline", update);
    return () => {
      window.removeEventListener("online", update);
      window.removeEventListener("offline", update);
    };
  }, []);

  useEffect(() => {
    let stop = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const poll = async (polls: number) => {
      try {
        const res = await fetch(`/api/teach/${encodeURIComponent(code)}/${lesson}`);
        const data = (await res.json().catch(() => null)) as (TeachResponse & { error?: string }) | null;
        if (stop) return;
        if (!res.ok || !data) {
          setLoad({ state: "error", message: data?.error ?? "The lesson could not be prepared." });
        } else if ("plan" in data) {
          setLoad({ state: "ready", plan: data.plan });
        } else if (polls >= POLL_LIMIT) {
          setLoad({ state: "error", message: "This is taking longer than usual." });
        } else {
          setLoad({ state: "preparing", polls });
          timer = setTimeout(() => void poll(polls + 1), POLL_MS);
        }
      } catch {
        if (!stop) setLoad({ state: "error", message: "We could not reach the server." });
      }
    };
    void poll(0);
    return () => {
      stop = true;
      clearTimeout(timer);
    };
  }, [code, lesson, attempt]);

  return (
    <section aria-label="Teaching board" className="flex h-full min-h-0 flex-col bg-surface">
      <SheetHeader
        title="Teach me"
        hint={load.state === "ready" ? load.plan.title : `Lesson ${lesson}`}
        icon={<GraduationCap size={20} aria-hidden className="text-violet-strong" />}
        onClose={onClose}
        closeLabel="Close"
        className={load.state === "ready" ? "[@media(max-height:499px)_and_(orientation:landscape)]:hidden" : undefined}
      />
      {!online && (
        <p className="mx-4 mt-3 flex items-center gap-2 rounded-btn bg-warn-soft px-3 py-2 text-sm text-ink">
          <WifiOff size={16} aria-hidden className="text-warn" /> You are offline. Lessons you opened before still work.
        </p>
      )}
      {load.state === "ready" ? (
        <Board key={`${code}/${lesson}`} plan={load.plan} lang={lang} voice={voice} initialUnit={initialUnit} onClose={onClose} />
      ) : (
        <div className="flex flex-1 flex-col items-center justify-center gap-4 px-6 py-10 text-center">
          {load.state === "error" ? (
            <>
              <p className="font-display text-lg font-semibold text-ink">Let&apos;s try that again</p>
              <p className="max-w-sm text-muted">{load.message}</p>
              <Button variant="primary" onClick={() => setAttempt((n) => n + 1)} icon={<RotateCcw size={18} aria-hidden />}>
                Try again
              </Button>
            </>
          ) : load.state === "preparing" ? (
            <>
              <p className="font-display text-lg font-semibold text-ink">Your teacher is preparing this lesson</p>
              <p className="max-w-sm text-muted">The first time takes about three minutes. After that it opens at once.</p>
              <ProgressBar label="Preparing the lesson" className="w-full max-w-xs" />
            </>
          ) : (
            <Spinner label="Opening the lesson" />
          )}
        </div>
      )}
    </section>
  );
}

const smooth = (): ScrollBehavior =>
  typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth";

function Board({ plan, lang, voice, initialUnit, onClose }: { plan: TeachPlan; lang: SpeechLang; voice: TeachVoice; initialUnit?: string; onClose: () => void }) {
  const [s, setS] = useState<BoardState>(() => {
    const at = initialUnit === undefined ? -1 : plan.units.findIndex((_, i) => unitId(i) === initialUnit);
    if (at > 0) return { ...initialBoard, unit: at };
    const saved = initialUnit === undefined ? lastUnit(plan) : 0;
    return saved > 0 ? { ...initialBoard, unit: saved } : initialBoard;
  });
  const tryInput = useRef<HTMLInputElement>(null);
  const focusRef = useRef<HTMLElement | null>(null);
  const chips = useRef<(HTMLButtonElement | null)[]>([]);
  const plain = plan.source === "offline";
  const units = useMemo(() => alignTries(plan.units), [plan.units]);
  const labels = useMemo(() => chipLabels(units), [units]);
  const counter = stepCounter(units, s);
  const unit = units[s.unit];
  const worked = unit.kind === "worked_example";
  const finished = worked && s.step >= unit.steps.length;
  useEffect(() => {
    if (finished) markTeachDone(ncertBookId(plan.bookId), plan.lesson, unitId(s.unit));
  }, [finished, plan.bookId, plan.lesson, s.unit]);

  const run = (action: BoardAction | null, by: "button" | "voice", label: string) => {
    const next = action ? reduceBoard(units, s, action) : s;
    if (action) setS(next);
    if (!voice.live || (action && next === s)) return;
    const note = boardNote(units, next, lang, plain);
    if (by === "voice") voice.note(note);
    else voice.say(label, note);
  };
  const runRef = useRef(run);
  useEffect(() => {
    runRef.current = run;
  });

  const { listen } = voice;
  useEffect(() => {
    const actions: Record<TeachCommand, BoardAction | null> = {
      next: { type: "next" },
      back: { type: "back" },
      why: { type: "why", open: true },
      repeat: null,
      try: null,
      hint: { type: "hint" },
    };
    listen((heard) => {
      const cmd = parseTeachCommand(heard);
      if (!cmd) return false;
      if (cmd === "try") tryInput.current?.focus();
      else runRef.current(actions[cmd], "voice", cmd);
      return true;
    });
    return () => listen(null);
  }, [listen]);

  useEffect(() => {
    try {
      sessionStorage.setItem(lastUnitKey(plan), String(s.unit));
    } catch {}
  }, [plan, s.unit]);

  useEffect(() => {
    chips.current[s.unit]?.scrollIntoView({ behavior: smooth(), block: "nearest", inline: "nearest" });
  }, [s.unit]);

  useEffect(() => {
    if (s.nav === 0) return;
    const el = focusRef.current;
    if (!el) return;
    el.scrollIntoView({ behavior: smooth(), block: "nearest" });
    if (!el.contains(document.activeElement)) el.focus({ preventScroll: true });
  }, [s.nav]);


  return (
    <ChemContext.Provider value={!isMathsBook(plan.bookId)}>
    <div className="flex min-h-0 flex-1 flex-col [@media(max-height:499px)_and_(orientation:landscape)]:grid [@media(max-height:499px)_and_(orientation:landscape)]:grid-cols-[minmax(0,1fr)_auto] [@media(max-height:499px)_and_(orientation:landscape)]:grid-rows-[auto_minmax(0,1fr)]">
      <nav aria-label="Lesson parts" className="no-scrollbar flex shrink-0 scroll-px-4 gap-1.5 overflow-x-auto border-b border-line/70 px-3 py-2 sm:px-4 [@media(max-height:499px)_and_(orientation:landscape)]:col-start-1 [@media(max-height:499px)_and_(orientation:landscape)]:row-start-1 [@media(max-height:499px)_and_(orientation:landscape)]:py-1.5">
        {units.map((u, i) => (
          <button
            key={i}
            ref={(el) => {
              chips.current[i] = el;
            }}
            type="button"
            onClick={() => run({ type: "unit", index: i }, "button", u.title)}
            aria-current={i === s.unit ? "step" : undefined}
            aria-label={`${KIND_LABEL[u.kind]}: ${u.title}`}
            title={u.title}
            className={cx(
              "inline-flex min-h-9 shrink-0 scroll-mx-4 items-center gap-1.5 whitespace-nowrap rounded-full px-3 text-sm font-semibold",
              i === s.unit ? "bg-accent-fill text-on-accent" : "bg-soft text-muted hover:text-ink",
            )}
          >
            {(() => {
              const Icon = KIND_ICON[u.kind];
              return <Icon size={14} aria-hidden className="shrink-0 opacity-80" />;
            })()}
            {labels[i]}
          </button>
        ))}
      </nav>

      <div className="min-h-0 flex-1 overflow-y-auto overflow-x-hidden px-4 py-3 sm:px-5 [@media(max-height:499px)_and_(orientation:landscape)]:col-span-2 [@media(max-height:499px)_and_(orientation:landscape)]:row-start-2 [@media(max-height:499px)_and_(orientation:landscape)]:py-2">
        {plain && (
          <p className="mb-3 rounded-btn bg-soft px-3 py-2 text-sm text-muted">
            Quick version: these are the book&apos;s own lines without the teacher&apos;s explanations. Ask the teacher if a line is unclear.
          </p>
        )}
        <div className="flex flex-wrap items-center gap-2">
          <Chip tone="accent">{KIND_LABEL[unit.kind]}</Chip>
          {unit.page !== undefined && <span className="text-sm text-muted">Book page {unit.page}</span>}
          {counter && (
            <span aria-live="polite" className="ml-auto text-sm font-semibold text-violet-strong">
              {counter}
            </span>
          )}
        </div>
        <h2
          ref={(el) => {
            if (!worked || s.step < 0) focusRef.current = el;
          }}
          tabIndex={-1}
          className="font-display mt-1.5 scroll-mt-4 text-xl font-semibold leading-snug text-ink outline-none"
        >
          {unit.title}
        </h2>

        {worked ? (
          <Worked
            unit={unit}
            units={units}
            state={s}
            plain={plain}
            tryInput={tryInput}
            focusRef={focusRef}
            onWhy={() => run({ type: "why" }, "button", "Why?")}
            onSolved={() => run({ type: "solve" }, "button", "I got it")}
            onShow={() => run({ type: "skip" }, "button", "Show me")}
          />
        ) : (
          <Plain
            unit={unit}
            plain={plain}
            hints={s.hints}
            solution={s.solution}
            onHint={() => run({ type: "hint" }, "button", "Give me a hint")}
            onSolution={() => run({ type: "solution" }, "button", "Show the solution")}
          />
        )}
      </div>

      <div className="grid shrink-0 grid-cols-[1fr_auto_1.4fr] gap-2 border-t border-line/70 px-3 py-2.5 sm:px-4 [@media(max-height:499px)_and_(orientation:landscape)]:col-start-2 [@media(max-height:499px)_and_(orientation:landscape)]:row-start-1 [@media(max-height:499px)_and_(orientation:landscape)]:flex [@media(max-height:499px)_and_(orientation:landscape)]:items-center [@media(max-height:499px)_and_(orientation:landscape)]:gap-1 [@media(max-height:499px)_and_(orientation:landscape)]:border-b [@media(max-height:499px)_and_(orientation:landscape)]:border-t-0 [@media(max-height:499px)_and_(orientation:landscape)]:py-1">
        <Button variant="secondary" onClick={() => run({ type: "back" }, "button", "Go back")} disabled={s.unit === 0 && s.step < 0} aria-label="Back" icon={<ArrowLeft size={18} aria-hidden />}>
          <span className="[@media(max-height:499px)_and_(orientation:landscape)]:sr-only">Back</span>
        </Button>
        <Button variant="ghost" onClick={() => run(null, "button", "Repeat that")} aria-label="Repeat" title="Say it again" icon={<RotateCcw size={18} aria-hidden />}>
          <span className="max-[400px]:sr-only [@media(max-height:499px)_and_(orientation:landscape)]:sr-only">Repeat</span>
        </Button>
        <Button variant="primary" onClick={() => run({ type: "next" }, "button", nextLabel(units, s))} disabled={atEnd(units, s)} iconEnd={<ArrowRight size={18} aria-hidden />}>
          {nextLabel(units, s)}
        </Button>
        <Button variant="ghost" onClick={onClose} aria-label="Close Teach me" title="Close" icon={<X size={18} aria-hidden />} className="hidden! [@media(max-height:499px)_and_(orientation:landscape)]:inline-flex!" />
      </div>
      {voice.live && <p className="px-4 pb-2 text-center text-xs text-muted [@media(max-height:499px)_and_(orientation:landscape)]:hidden">Say “next step”, “why”, “repeat” or “let me try”.</p>}
    </div>
    </ChemContext.Provider>
  );
}

function Show({ tex, plain, className }: { tex: string; plain: boolean; className?: string }) {
  const chem = useMemo(() => chemEquationTex(tex), [tex]);
  return <Tex tex={chem ?? tex} block plain={plain && !chem} className={className} />;
}

function Lines({ say, show, plain }: { say: string[]; show: string[]; plain: boolean }) {
  return (
    <>
      {say.map((s, i) => (
        <p key={`s${i}`} className="mt-2 text-[1.0625rem] leading-relaxed text-ink">
          <Chem text={s} />
        </p>
      ))}
      {show.length > 0 && (
        <div className="mt-3 rounded-card bg-paper px-3 py-2 text-page-ink">
          {show.map((t, i) => (
            <Show key={i} tex={t} plain={plain} />
          ))}
        </div>
      )}
    </>
  );
}

function Worked({
  unit,
  units,
  state,
  plain,
  tryInput,
  focusRef,
  onWhy,
  onSolved,
  onShow,
}: {
  unit: Unit;
  units: Unit[];
  state: BoardState;
  plain: boolean;
  tryInput: RefObject<HTMLInputElement | null>;
  focusRef: RefObject<HTMLElement | null>;
  onWhy: () => void;
  onSolved: () => void;
  onShow: () => void;
}) {
  const { step, why } = state;
  const shown = unit.steps.slice(0, Math.max(0, Math.min(step + 1, unit.steps.length)));
  const done = step >= unit.steps.length;
  return (
    <div className="mt-2">
      <div className="rounded-card bg-soft p-3">
        <p className="text-sm font-semibold text-violet-strong">Question</p>
        <p className="mt-1 text-[1.0625rem] leading-relaxed text-ink"><Chem text={unit.question ?? ""} /></p>
        {(unit.known.length > 0 || unit.find) && (
          <dl className="mt-3 grid gap-1 text-[0.9375rem]">
            {unit.known.length > 0 && (
              <div className="flex flex-wrap gap-x-2">
                <dt className="font-semibold text-muted">We know:</dt>
                <dd className="flex flex-wrap gap-x-3">{unit.known.map((k, i) => <Tex key={i} tex={k} plain={plain} />)}</dd>
              </div>
            )}
            {unit.find && (
              <div className="flex flex-wrap gap-x-2">
                <dt className="font-semibold text-muted">We find:</dt>
                <dd><Chem text={unit.find} /></dd>
              </div>
            )}
          </dl>
        )}
      </div>
      {step < 0 && <p className="mt-2 text-muted">Read the question, then tap Start. We will go one step at a time.</p>}

      <ol className="mt-2 grid gap-2">
        {shown.map((s, i) => {
          const isCurrent = i === step;
          const hidden = stepView(units, state, i) === "prompt";
          return (
            <li
              key={i}
              ref={(el) => {
                if (isCurrent) focusRef.current = el;
              }}
              tabIndex={isCurrent ? -1 : undefined}
              aria-label={`Step ${i + 1} of ${unit.steps.length}`}
              className={cx("scroll-mb-4 rounded-card border px-3 py-2.5 outline-none", isCurrent ? "border-violet/50 bg-surface shadow-raise" : "border-line/70 opacity-90")}
            >
              <p className="text-sm font-semibold text-muted">
                Step {i + 1} of {unit.steps.length}
                {s.verified && !hidden && (
                  <span className="ml-2 inline-flex items-center gap-1 text-success">
                    <BadgeCheck size={15} aria-hidden /> maths checked
                  </span>
                )}
              </p>
              {hidden ? (
                <>
                  <TryIt key={`${unit.title}:${i}`} data={s.tryIt!} hint={s.why} onSolved={onSolved} onShow={onShow} inputRef={tryInput} />
                </>
              ) : (
                <>
                  {s.show && <Show tex={s.show} plain={plain} className="mt-1 text-[1.125rem] text-ink" />}
                  {s.tryIt && state.solved.includes(i) && <p className="mt-1 font-semibold text-success">Yes! You got it.</p>}
                  {s.tryIt && state.skipped.includes(i) && <p className="mt-1 text-sm font-semibold text-muted">Here is the step.{laterTry(unit, i) && " Try the next one yourself!"}</p>}
                  <p className="mt-1 text-[1.0625rem] leading-relaxed text-ink"><Chem text={s.say} /></p>
                  {isCurrent && s.why && (
                    <>
                      <Button variant="ghost" size="sm" onClick={onWhy} aria-expanded={why} icon={<CircleHelp size={16} aria-hidden />} className="mt-1 -ml-2">
                        {why ? "Hide why" : "Why?"}
                      </Button>
                      {why && <p className="mt-1 rounded-btn bg-violet-soft/60 px-3 py-2 text-ink"><Chem text={s.why} /></p>}
                    </>
                  )}
                </>
              )}
            </li>
          );
        })}
      </ol>

      {done && (
        <div
          ref={(el) => {
            focusRef.current = el;
          }}
          tabIndex={-1}
          className="mt-3 scroll-mb-4 rounded-card bg-success-soft p-3 outline-none"
        >
          <p className="font-semibold text-success">Final answer</p>
          {(unit.finalAnswer || unit.steps.at(-1)?.show) && (
            <Show tex={unit.finalAnswer || unit.steps.at(-1)!.show} plain={plain} className="mt-1 text-[1.125rem] font-semibold text-ink" />
          )}
          {unit.check && (
            <p className="mt-2 text-ink">
              <span className="font-semibold">Check it: </span>
              <Chem text={unit.check} />
            </p>
          )}
          <p className="mt-2 text-sm text-muted">Well done for working through this one!</p>
        </div>
      )}
    </div>
  );
}

function Plain({ unit, plain, hints, solution, onHint, onSolution }: { unit: Unit; plain: boolean; hints: number; solution: boolean; onHint: () => void; onSolution: () => void }) {
  const table = unit.kind === "equation" && unit.equation ? atomTable(unit.equation) : null;
  const [answer, setAnswer] = useState("");
  const [verdict, setVerdict] = useState<boolean | null>(null);
  return (
    <div className="mt-1">
      {unit.kind === "equation" && unit.equation && (
        <div className="mt-3 rounded-card bg-paper px-3 py-3 text-[1.125rem] text-page-ink">
          <Tex tex={chemTex(unit.equation)} block />
        </div>
      )}
      {unit.question && <p className="mt-3 rounded-card bg-soft p-3 text-[1.0625rem] leading-relaxed text-ink"><Chem text={unit.question} /></p>}
      <Lines say={unit.say} show={unit.show} plain={plain} />
      {table && (
        <table className="mt-3 w-full max-w-sm border-collapse text-left text-[0.9375rem]">
          <caption className="mb-1 text-left text-sm font-semibold text-muted">Count the atoms</caption>
          <thead>
            <tr className="border-b border-line">
              <th className="py-1.5 font-semibold">Element</th>
              <th className="py-1.5 font-semibold">Left side</th>
              <th className="py-1.5 font-semibold">Right side</th>
            </tr>
          </thead>
          <tbody>
            {table.rows.map((r) => (
              <tr key={r.element} className="border-b border-line/60">
                <td className="py-1.5 font-semibold">{r.element}</td>
                <td className="py-1.5">{r.left}</td>
                <td className={cx("py-1.5", r.left !== r.right && "font-semibold text-danger")}>{r.right}</td>
              </tr>
            ))}
          </tbody>
          <tfoot>
            <tr>
              <td colSpan={3} className={cx("pt-2 font-semibold", table.balanced ? "text-success" : "text-warn")}>
                {table.balanced ? "Balanced: every element has the same count on both sides." : "Not balanced yet: some counts are different."}
              </td>
            </tr>
          </tfoot>
        </table>
      )}
      {unit.kind === "exercise" && (
        <div className="mt-4 grid gap-2">
          {unit.hints.slice(0, hints).map((h, i) => (
            <p key={i} className="flex gap-2 rounded-btn bg-violet-soft/60 px-3 py-2 text-ink">
              <Lightbulb size={18} aria-hidden className="mt-0.5 shrink-0 text-violet-strong" />
              <span>
                <span className="font-semibold">Hint {i + 1}: </span>
                <Chem text={h} />
              </span>
            </p>
          ))}
          <div className="flex flex-wrap gap-2">
            {hints < unit.hints.length && (
              <Button variant="secondary" size="sm" onClick={onHint} icon={<Lightbulb size={16} aria-hidden />}>
                {hints === 0 ? "Show a hint" : "Another hint"}
              </Button>
            )}
            {unit.solution.length > 0 && !solution && (
              <Button variant="secondary" size="sm" onClick={onSolution} icon={<BookOpen size={16} aria-hidden />}>
                Show the solution
              </Button>
            )}
          </div>
          {unit.answer && (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                setVerdict(checkAnswer(answer, unit.answer!.answer, unit.answer!.accept).correct);
              }}
              className="flex gap-2"
            >
              <input
                value={answer}
                onChange={(e) => {
                  setAnswer(e.target.value);
                  setVerdict(null);
                }}
                aria-label="Your final answer"
                placeholder="Your final answer"
                className="min-h-11 min-w-0 flex-1 rounded-btn border border-line bg-surface px-3 text-base text-ink placeholder:text-muted focus:border-violet"
              />
              <Button type="submit" variant="primary">
                Check
              </Button>
            </form>
          )}
          {verdict !== null && (
            <p role="status" className={cx("font-semibold", verdict ? "text-success" : "text-warn")}>
              {verdict ? "Correct! Great work." : "Not quite yet. Try a hint, then have another go."}
            </p>
          )}
          {solution && (
            <div className="rounded-card bg-paper px-3 py-2 text-page-ink">
              {unit.solution.map((t, i) => (
                <Tex key={i} tex={t} block plain={plain} />
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
