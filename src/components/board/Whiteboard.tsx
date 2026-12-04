"use client";

import {
  useEffect,
  useRef,
  useState,
  type FormEvent,
  type ReactNode,
} from "react";
import { cx } from "@/components/ui";
import { Chem } from "@/components/teach/Tex";
import type { BoardState } from "@/lib/board/types";
import { BoardLineView, ChemInline } from "./BoardLineView";

export interface WhiteboardProps {
  state: BoardState;
  onNext(): void;
  onRepeat(): void;
  onWhy(lineIndex: number): void;
  onTry(answer: string): Promise<{ ok: boolean; hint?: string }>;
  onClose(): void;
  embedded?: boolean;
  hideHeaderClose?: boolean;
}

const STYLES = `
.wb{--wb-bg:#173626;--wb-bg2:#10291c;--wb-chalk:#F4F1E6;--wb-chalk-dim:#C3CDBF;--wb-mark:#F2A33A;--wb-good:#9BE0B2;--wb-warn:#F7C16B}
@keyframes wb-write{from{clip-path:inset(0 100% 0 0)}to{clip-path:inset(0 0 0 0)}}
@keyframes wb-fade{from{opacity:0;transform:translateY(4px)}to{opacity:1;transform:none}}
.wb-line{animation:wb-write .9s cubic-bezier(.3,.6,.4,1) both}
.wb-cell{animation:wb-fade .4s ease-out both}
@media (prefers-reduced-motion:reduce){.wb-line,.wb-cell{animation:none}}
.wb .katex{color:inherit}
.wb-compact .wb-math{font-size:1.1rem!important}
.wb-compact .wb-prose,.wb-compact table,.wb-compact dl{font-size:1rem!important}
.wb-compact li{padding:.25rem .5rem!important}
.wb-title{display:-webkit-box;-webkit-box-orient:vertical;-webkit-line-clamp:2;overflow:hidden;overflow-wrap:anywhere}
`;

const COMPACT_BELOW = 340;

const btn =
  "inline-flex min-h-11 items-center justify-center gap-2 rounded-xl px-4 text-base font-semibold transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--wb-mark)] disabled:opacity-40";
const ghost = `${btn} border border-white/25 text-[var(--wb-chalk)] hover:bg-white/10`;
const primary = `${btn} bg-[var(--wb-mark)] text-[#1B1206] hover:brightness-110`;

function Shell({
  children,
  label,
  embedded,
  compact,
  rootRef,
}: {
  children: ReactNode;
  label: string;
  embedded: boolean;
  compact: boolean;
  rootRef(el: HTMLElement | null): void;
}) {
  return (
    <aside
      aria-label={label}
      ref={rootRef}
      className={cx(
        compact && "wb-compact",
        "wb flex flex-col overflow-hidden border-[6px] border-[#CDB48A] bg-[var(--wb-bg)] text-[var(--wb-chalk)] shadow-[0_-12px_40px_-12px_rgb(0_0_0/.5)]",
        embedded
          ? "h-full w-full rounded-[18px] shadow-[0_8px_24px_-12px_rgb(60_40_10/.4)]"
          : "fixed inset-x-0 bottom-0 z-40 h-[82dvh] rounded-t-[22px] border-b-0 pb-[env(safe-area-inset-bottom)] lg:static lg:pb-0 lg:z-auto lg:h-full lg:min-h-[28rem] lg:w-full lg:rounded-[18px] lg:border-b-[6px] lg:shadow-[0_8px_24px_-12px_rgb(60_40_10/.4)]",
      )}
      style={{
        backgroundImage:
          "radial-gradient(120% 80% at 30% 0%, rgb(255 255 255/.06), transparent 60%)",
      }}
    >
      <style>{STYLES}</style>
      {children}
    </aside>
  );
}

function Header({
  title,
  onClose,
  embedded,
  compact,
  controls,
  counter,
  hideClose = false,
}: {
  title: string;
  onClose(): void;
  embedded: boolean;
  compact: boolean;
  controls?: ReactNode;
  counter?: string;
  hideClose?: boolean;
}) {
  return (
    <header
      className={cx(
        "flex items-center border-b border-white/15",
        compact ? "gap-1.5 px-2 py-1" : "gap-3 px-4 py-3",
      )}
    >
      {!embedded && (
        <span
          aria-hidden
          className="mx-auto absolute left-1/2 top-1.5 h-1 w-10 -translate-x-1/2 rounded-full bg-white/30 lg:hidden"
        />
      )}
      <div className="min-w-0 flex-1">
        <h2
          title={title}
          className={cx(
            "wb-title font-display font-semibold leading-tight",
            compact ? "text-base" : "text-xl",
          )}
        >
          <ChemInline text={title} />
        </h2>
        {counter && (
          <p aria-live="polite" className="text-sm text-[var(--wb-chalk-dim)]">
            {counter}
          </p>
        )}
      </div>
      {controls}
      {!hideClose && (
      <button
        type="button"
        onClick={onClose}
        aria-label="Close the board"
        className={cx(
          ghost,
          compact ? "min-h-10 w-10 px-0 text-xl" : "w-11 px-0 text-xl",
        )}
      >
        <span aria-hidden>×</span>
      </button>
      )}
    </header>
  );
}

export function Whiteboard(props: WhiteboardProps) {
  return <WhiteboardInner key={props.state.board?.id ?? "none"} {...props} />;
}

function WhiteboardInner({
  state,
  onNext,
  onRepeat,
  onWhy,
  onTry,
  onClose,
  embedded = false,
  hideHeaderClose = false,
}: WhiteboardProps) {
  const { board, shown, speaking, open } = state;
  const [whyFor, setWhyFor] = useState<number | null>(null);
  const [trying, setTrying] = useState(false);
  const [answer, setAnswer] = useState("");
  const [result, setResult] = useState<{ ok: boolean; hint?: string } | null>(
    null,
  );
  const [busy, setBusy] = useState(false);
  const endRef = useRef<HTMLDivElement>(null);
  const [root, setRoot] = useState<HTMLElement | null>(null);
  const [compact, setCompact] = useState(false);

  useEffect(() => {
    if (!root) return;
    const ro = new ResizeObserver(([e]) =>
      setCompact(e.contentRect.height < COMPACT_BELOW),
    );
    ro.observe(root);
    return () => ro.disconnect();
  }, [root]);

  useEffect(() => {
    const reduce = window.matchMedia(
      "(prefers-reduced-motion: reduce)",
    ).matches;
    endRef.current?.scrollIntoView({
      block: "nearest",
      behavior: reduce ? "auto" : "smooth",
    });
  }, [shown, board?.id]);

  if (!open) return null;
  if (!board) {
    return (
      <Shell
        label="Whiteboard"
        embedded={embedded}
        compact={compact}
        rootRef={setRoot}
      >
        <Header
          title="Whiteboard"
          onClose={onClose}
          embedded={embedded}
          compact={compact}
          hideClose={hideHeaderClose}
        />
        <div
          role="status"
          className="flex flex-1 flex-col items-center justify-center gap-4 p-8 text-center"
        >
          <span
            aria-hidden
            className="size-8 animate-spin rounded-full border-[3px] border-white/25 border-t-[var(--wb-mark)] motion-reduce:animate-none"
          />
          <p className="text-lg">Getting the board ready…</p>
        </div>
      </Shell>
    );
  }

  const total = board.lines.length;
  const current = speaking ?? (shown > 0 ? shown - 1 : null);
  const done = shown >= total && total > 0;
  const showTry = !!board.tryIt;

  const why = () => {
    if (current === null) return;
    setWhyFor((w) => (w === current ? null : current));
    onWhy(current);
  };

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (!answer.trim() || busy) return;
    setBusy(true);
    try {
      setResult(await onTry(answer.trim()));
    } catch {
      setResult({
        ok: false,
        hint: "I could not check that just now. Try again in a moment.",
      });
    } finally {
      setBusy(false);
    }
  };

  const cbtn = cx(ghost, "min-h-10 gap-1 px-2.5 text-sm");
  const controls = compact ? (
    <>
      <button
        type="button"
        className={cbtn}
        onClick={why}
        disabled={current === null}
        aria-pressed={whyFor !== null}
        aria-label="Why?"
      >
        <span aria-hidden>?</span> Why
      </button>
      <button
        type="button"
        className={cbtn}
        onClick={onRepeat}
        disabled={shown === 0}
        aria-label="Repeat"
      >
        <span aria-hidden>↻</span> Again
      </button>
      {showTry && (
        <button
          type="button"
          className={cbtn}
          onClick={() => setTrying((t) => !t)}
          aria-expanded={trying}
          aria-label="Let me try"
        >
          <span aria-hidden>✎</span> Try
        </button>
      )}
      <button
        type="button"
        className={cx(primary, "min-h-10 gap-1 px-3 text-sm")}
        onClick={onNext}
        disabled={done}
        aria-label={done ? "All done" : "Next"}
      >
        {done ? "Done" : "Next"} <span aria-hidden>→</span>
      </button>
    </>
  ) : undefined;

  return (
    <Shell
      label={`Whiteboard: ${board.title}`}
      embedded={embedded}
      compact={compact}
      rootRef={setRoot}
    >
      <Header
        title={board.title}
        onClose={onClose}
        embedded={embedded}
        compact={compact}
        controls={controls}
        hideClose={hideHeaderClose}
        counter={total > 0 ? `Step ${Math.max(1, Math.min(shown, total))} of ${total}` : undefined}
      />
      <div
        className={cx(
          "relative min-h-0 flex-1 overflow-y-auto overflow-x-hidden",
          compact ? "px-2 py-1" : "px-4 py-3 sm:px-6",
        )}
      >
        {shown === 0 ? (
          <p
            role="status"
            className="mt-6 text-center text-lg text-[var(--wb-chalk-dim)]"
          >
            The board is clean. Press Next and I will write the first line.
          </p>
        ) : (
          <ol
            role="log"
            aria-live="polite"
            aria-relevant="additions"
            className="mx-auto flex max-w-[60ch] flex-col gap-2"
          >
            {board.lines.slice(0, shown).map((line, i) => {
              const active = speaking === i;
              return (
                <li
                  key={line.id}
                  aria-current={active ? "true" : undefined}
                  className={cx(
                    "rounded-2xl border-l-4 px-3 py-2 transition-colors duration-300",
                    active
                      ? "border-[var(--wb-mark)] bg-[rgb(242_163_58/.18)]"
                      : "border-transparent",
                  )}
                >
                  <div className="wb-line">
                    <BoardLineView line={line} why={whyFor === i} />
                  </div>
                  {line.check?.status === "verified" && (
                    <span className="mt-2 inline-flex items-center gap-1 rounded-full border border-[var(--wb-good)]/50 px-2.5 py-0.5 text-sm font-semibold text-[var(--wb-good)]">
                      <span aria-hidden>✓</span> Checked
                    </span>
                  )}
                </li>
              );
            })}
          </ol>
        )}
        {trying && board.tryIt && (
          <form
            onSubmit={submit}
            className="mt-4 rounded-2xl border border-white/20 bg-black/20 p-4"
          >
            <label htmlFor="wb-try" className="block text-lg font-medium">
              <Chem text={board.tryIt.prompt} />
            </label>
            <div className="mt-3 flex gap-2">
              <input
                id="wb-try"
                value={answer}
                onChange={(e) => setAnswer(e.target.value)}
                autoComplete="off"
                className="min-h-11 min-w-0 flex-1 rounded-xl border border-white/30 bg-black/30 px-3 text-lg text-[var(--wb-chalk)] placeholder:text-[var(--wb-chalk-dim)] focus-visible:outline-2 focus-visible:outline-[var(--wb-mark)]"
                placeholder="Type your answer"
              />
              <button
                type="submit"
                disabled={busy || !answer.trim()}
                className={primary}
              >
                {busy ? "Checking…" : "Check"}
              </button>
            </div>
            {result && (
              <p
                role="status"
                className={cx(
                  "mt-3 text-lg font-medium",
                  result.ok ? "text-[var(--wb-good)]" : "text-[var(--wb-warn)]",
                )}
              >
                {result.ok ? "Yes, well done! " : "Not quite yet. "}
                {result.hint}
              </p>
            )}
          </form>
        )}
        <div ref={endRef} />
      </div>
      {!compact && (
        <footer className="flex flex-wrap items-center gap-2 border-t border-white/15 bg-[var(--wb-bg2)] px-4 py-3">
          <button
            type="button"
            className={ghost}
            onClick={why}
            disabled={current === null}
            aria-pressed={whyFor !== null}
          >
            Why?
          </button>
          <button
            type="button"
            className={ghost}
            onClick={onRepeat}
            disabled={shown === 0}
          >
            Repeat
          </button>
          {showTry && (
            <button
              type="button"
              className={ghost}
              onClick={() => setTrying((t) => !t)}
              aria-expanded={trying}
            >
              Let me try
            </button>
          )}
          <button
            type="button"
            className={cx(primary, "ml-auto")}
            onClick={onNext}
            disabled={done}
          >
            {done ? "All done" : "Next"}
          </button>
        </footer>
      )}
    </Shell>
  );
}
