"use client";

import { AudioLines, ClosedCaption, LoaderCircle, MessageSquareText, Mic, MicOff, Pause, RotateCw, Send, Square, X } from "lucide-react";
import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import { LanguageMenu } from "@/components/LanguageMenu";
import { SleepTimer } from "@/components/SleepTimer";
import { cx } from "@/components/ui";
import { useDismiss } from "@/hooks/useDismiss";
import type { Provider } from "@/lib/voice/types";
import type { DoubtReply, Entry, Status } from "@/hooks/useVoxera";

const CAPTION_CHARS = 150;

function describe(status: Status, muted: boolean, started: boolean): { label: string; short: string; hint: string; action: string } {
  if (status === "idle")
    return { label: "Start lesson", short: "Start", hint: started ? "Pick up where you stopped" : "Nothing plays until you tap", action: "Start lesson" };
  if (status === "connecting") return { label: "Starting…", short: "Starting", hint: "Allow the microphone if asked", action: "Starting" };
  if (status === "speaking") return { label: "Teacher speaking", short: "Speaking", hint: "Tap to interrupt", action: "Interrupt" };
  if (status === "thinking") return { label: "Thinking…", short: "Thinking", hint: "Tap to stop", action: "Stop thinking" };
  return muted
    ? { label: "Paused", short: "Paused", hint: "Tap to listen again", action: "Resume listening" }
    : { label: "Listening…", short: "Listening", hint: "Speak now · tap to pause", action: "Pause listening" };
}

export function AssistantDock({
  status,
  engine,
  muted,
  latest,
  captions,
  onCaptions,
  message,
  isError,
  replies,
  language,
  getLevel,
  onStart,
  onToggleMute,
  onInterrupt,
  onEnd,
  sleep,
  onSleep,
  showSleep = true,
  onReply,
  onAsk,
  reply,
  compact = false,
  onRetryReply,
  onCloseReply,
  onLanguage,
  hasHistory,
  conversationOpen,
  onToggleConversation,
  onDismissMessage,
  onShowBoard,
}: {
  status: Status;
  engine: Provider;
  muted: boolean;
  latest: Entry | null;
  captions: boolean;
  onCaptions: (on: boolean) => void;
  message: string | null;
  isError: boolean;
  replies: string[];
  language: string;
  getLevel: () => number;
  onStart: () => void;
  onToggleMute: () => void;
  onInterrupt: () => void;
  onEnd: () => void;
  sleep: { until: number | null; chapter: boolean };
  onSleep: (minutes: number | null, chapter?: boolean) => void;
  showSleep?: boolean;
  onReply: (text: string) => void;
  onAsk?: (text: string) => void;
  reply?: DoubtReply | null;
  compact?: boolean;
  onRetryReply?: () => void;
  onCloseReply?: () => void;
  onLanguage: (value: string) => void;
  hasHistory: boolean;
  conversationOpen: boolean;
  onToggleConversation: () => void;
  onDismissMessage: () => void;
  onShowBoard?: () => void;
}) {
  const haloRef = useRef<HTMLSpanElement>(null);
  const live = status === "listening" || status === "speaking";
  const inSession = status !== "idle";
  const busy = status === "thinking" || status === "connecting";
  const connecting = status === "connecting";
  const { label, short, hint, action } = describe(status, muted, hasHistory);
  const [doubt, setDoubt] = useState("");
  const [more, setMore] = useState(false);
  const closeMore = useCallback(() => setMore(false), []);
  const moreRef = useDismiss<HTMLDivElement>(more, closeMore);

  useEffect(() => {
    let frame = 0;
    let smooth = 0;
    const tick = () => {
      smooth += ((live ? getLevel() : 0) - smooth) * 0.25;
      if (haloRef.current) {
        haloRef.current.style.transform = `scale(${1.08 + smooth * 0.8})`;
        haloRef.current.style.opacity = String(0.3 + smooth * 0.6);
      }
      frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [live, getLevel]);

  const onOrb = () => {
    if (status === "idle") onStart();
    else if (status === "speaking" || status === "thinking") onInterrupt();
    else if (status === "listening") onToggleMute();
  };

  const orbRef = useRef(onOrb);
  useEffect(() => {
    orbRef.current = onOrb;
  });

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.code !== "Space" || e.repeat) return;
      const target = e.target as HTMLElement | null;
      if (target?.closest("input, textarea, select, button, [role='button'], [role='dialog']")) return;
      e.preventDefault();
      orbRef.current();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const caption =
    captions && inSession && latest?.text
      ? latest.text.length > CAPTION_CHARS
        ? `…${latest.text.slice(-CAPTION_CHARS)}`
        : latest.text
      : null;

  const ask = (e: FormEvent) => {
    e.preventDefault();
    const text = doubt.trim();
    if (!text) return;
    (onAsk ?? onReply)(text);
    setDoubt("");
  };

  const paused = status === "listening" && muted;
  const typed = doubt.trim().length > 0;
  const tool =
    "h-[3.25rem] shrink-0 flex-col items-center justify-center gap-1 rounded-btn px-1.5 text-[0.8125rem] font-semibold leading-none transition-[background-color,color,transform] duration-150 active:scale-95";
  const toolIdle = "text-muted hover:bg-soft hover:text-ink";
  const toolOn = "bg-violet-soft text-violet-strong";
  const row = "flex min-h-12 w-full items-center gap-3 rounded-btn px-3 text-left text-base font-medium transition-colors";

  const moreMenu = (className: string) => (
    <div ref={moreRef} className={className}>
          <button
            type="button"
            onClick={() => setMore((o) => !o)}
            aria-haspopup="dialog"
            aria-expanded={more}
            title="Voice, chat, captions and language"
            className={cx(tool, more ? toolOn : toolIdle, "inline-flex min-w-11 px-1")}
          >
            <AudioLines size={20} aria-hidden="true" />
            Voice
          </button>
          {more && (
            <div
              role="dialog"
              aria-label="Voice options"
              className="absolute bottom-full right-0 z-50 mb-2 flex w-[min(19rem,calc(100vw-1.5rem))] animate-[shelf-panel-in_160ms_ease-out] flex-col gap-0.5 rounded-card border border-line bg-surface p-2 shadow-pop"
            >
              <button
                type="button"
                onClick={() => {
                  setMore(false);
                  onToggleConversation();
                }}
                aria-pressed={conversationOpen}
                className={cx(row, conversationOpen ? toolOn : "text-ink hover:bg-soft")}
              >
                <MessageSquareText size={19} aria-hidden="true" className={conversationOpen ? undefined : "text-muted"} />
                <span className="flex-1">Chat with the teacher</span>
              </button>
              <button
                type="button"
                onClick={() => onCaptions(!captions)}
                aria-pressed={captions}
                className={cx(row, captions ? toolOn : "text-ink hover:bg-soft")}
              >
                <ClosedCaption size={19} aria-hidden="true" className={captions ? undefined : "text-muted"} />
                <span className="flex-1">Captions</span>
                <span className={cx("text-sm", captions ? "font-semibold" : "text-muted")}>{captions ? "On" : "Off"}</span>
              </button>
              {inSession && !connecting && (
                <button
                  type="button"
                  onClick={() => {
                    setMore(false);
                    onEnd();
                  }}
                  className={cx(row, "text-ink hover:bg-danger-soft hover:text-danger", !compact && "@min-[40rem]:hidden")}
                >
                  <Square size={16} fill="currentColor" strokeWidth={0} aria-hidden="true" className="text-muted" />
                  <span className="flex-1">End lesson</span>
                </button>
              )}
              <SleepTimer sleep={sleep} onSleep={onSleep} variant="row" />
              <div className="mx-1 my-1 h-px bg-line" aria-hidden="true" />
              <p className="px-3 pb-1.5 pt-1 text-sm font-medium text-muted">Teacher explains in</p>
              <LanguageMenu value={language} onChange={onLanguage} engine={engine} placement="above" />
            </div>
          )}
    </div>
  );

  const orbIcon =
    status === "speaking" ? <Pause size={20} fill="currentColor" strokeWidth={0} /> : paused ? <MicOff size={20} /> : <Mic size={20} strokeWidth={2.25} />;

  if (compact)
    return (
      <footer className="relative shrink-0 border-t border-line/80 bg-surface px-2 pb-[max(0.25rem,env(safe-area-inset-bottom))] pt-1 sm:px-4">
        {message && (
          <p role="alert" className={cx("mb-1 flex items-center gap-2 rounded-btn border py-0 pl-3 pr-0 text-sm font-medium", isError ? "border-danger-line bg-danger-soft text-danger" : "border-line bg-soft text-ink")}>
            <span className="min-w-0 flex-1 truncate">{message}</span>
            <button type="button" onClick={onDismissMessage} aria-label="Dismiss message" className="inline-flex size-11 shrink-0 items-center justify-center rounded-full opacity-70 hover:opacity-100">
              <X size={16} aria-hidden="true" />
            </button>
          </p>
        )}
        <div className="flex min-w-0 items-center gap-1.5">
          <button
            type="button"
            onClick={onOrb}
            disabled={connecting}
            aria-label={action}
            aria-describedby="dock-state"
            title={`${action} (Space)`}
            className={cx(
              "relative flex min-h-11 shrink-0 items-center gap-1.5 rounded-full py-1 pl-1 pr-3 text-sm font-semibold outline-none transition-colors focus-visible:ring-4 focus-visible:ring-ring/60 disabled:cursor-wait",
              paused ? "border border-line bg-soft text-ink" : "bg-violet text-on-accent hover:bg-violet-strong",
            )}
          >
            <span className="relative grid size-9 shrink-0 place-items-center">
              <span ref={haloRef} aria-hidden="true" className={cx("absolute inset-0 rounded-full opacity-30", paused ? "bg-muted/30" : "bg-on-accent/35")} />
              {busy && (
                <span aria-hidden="true" className="absolute -inset-0.5 rounded-full border-[3px] border-transparent border-r-on-accent/50 border-t-on-accent" style={{ animation: "orb-spin 1s linear infinite" }} />
              )}
              <span aria-hidden="true" className={cx("relative grid size-8 place-items-center rounded-full", paused ? "bg-muted text-surface" : "bg-surface text-violet-strong")}>
                {orbIcon}
              </span>
            </span>
            <span aria-hidden="true">{short}</span>
          </button>
          <p id="dock-state" role="status" className="sr-only">
            {label}. {hint}
          </p>
          {reply ? (
            <SlimReply reply={reply} onRetry={onRetryReply} onClose={onCloseReply} onRead={onToggleConversation} onShowBoard={onShowBoard} />
          ) : (
            <form onSubmit={ask} className="relative min-w-0 flex-1">
              <label htmlFor="dock-doubt" className="sr-only">
                Type a doubt
              </label>
              <input
                id="dock-doubt"
                value={doubt}
                onChange={(e) => setDoubt(e.target.value)}
                placeholder="Say or type a doubt…"
                autoComplete="off"
                enterKeyHint="send"
                disabled={connecting}
                className={cx(
                  "min-h-11 w-full rounded-full border border-line bg-bg pl-3.5 text-base text-ink placeholder:text-muted focus:border-violet focus:bg-surface focus:outline-none disabled:opacity-50",
                  typed ? "pr-12" : "pr-3",
                )}
              />
              {typed && (
                <button type="submit" disabled={connecting} aria-label="Ask" title="Ask" className="absolute right-0.5 top-1/2 grid size-10 -translate-y-1/2 place-items-center rounded-full bg-violet text-on-accent hover:bg-violet-strong">
                  <Send size={18} aria-hidden="true" />
                </button>
              )}
            </form>
          )}
          {onShowBoard && !reply && (
            <button type="button" onClick={onShowBoard} className="inline-flex min-h-11 shrink-0 items-center rounded-full bg-[#173626] px-3 text-sm font-semibold text-[#F4F1E6] hover:brightness-110">
              Board
            </button>
          )}
          {moreMenu("relative shrink-0")}
        </div>
      </footer>
    );

  return (
    <footer
      className={cx(
        "@container relative flex min-h-0 flex-col border-t border-line/80 bg-surface px-3 pb-[max(0.5rem,env(safe-area-inset-bottom))] shadow-[0_-14px_30px_-26px_rgb(var(--shade)/0.45)] sm:px-5",
        compact ? "pt-1" : "pt-2",
      )}
    >
      <div className="mx-auto flex min-h-0 w-full max-w-5xl flex-col gap-2">
        {(message || caption) && (
          <div className="flex w-full shrink-0 justify-center" aria-live="polite">
            {message ? (
              <p
                role="alert"
                className={cx(
                  "flex max-w-2xl animate-[caption-in_180ms_ease-out] items-center gap-2 rounded-btn border py-1 pl-3.5 pr-1 text-sm font-medium",
                  isError ? "border-danger-line bg-danger-soft text-danger" : "border-line bg-soft text-ink",
                )}
              >
                {message}
                <button
                  type="button"
                  onClick={onDismissMessage}
                  aria-label="Dismiss message"
                  title="Dismiss"
                  className="inline-flex size-11 shrink-0 items-center justify-center rounded-full opacity-70 transition hover:bg-surface/60 hover:opacity-100"
                >
                  <X size={16} aria-hidden="true" />
                </button>
              </p>
            ) : (
              <p
                key={latest?.id}
                className="line-clamp-2 max-w-2xl animate-[caption-in_180ms_ease-out] text-center text-[0.95rem] leading-snug text-ink"
              >
                <span
                  className={cx(
                    "mr-2 inline-block rounded-full px-2 py-px align-[1px] text-xs font-semibold",
                    latest?.role === "user" ? "bg-soft text-muted" : "bg-violet-soft text-violet-strong",
                  )}
                >
                  {latest?.role === "user" ? "You" : "Teacher"}
                </span>
                {caption}
              </p>
            )}
          </div>
        )}

        {reply && <ReplyCard reply={reply} onRetry={onRetryReply} onClose={onCloseReply} onShowBoard={onShowBoard} />}

        {(replies.length > 0 || (onShowBoard && !reply?.onBoard)) && (
          <Chips replies={replies} disabled={connecting} onReply={onReply} onShowBoard={reply?.onBoard ? undefined : onShowBoard} />
        )}

        <div className="mx-auto flex w-full max-w-xl shrink-0 flex-wrap items-center gap-2 @min-[40rem]:max-w-none @min-[40rem]:flex-nowrap @min-[56rem]:gap-3">
          <button
            type="button"
            onClick={onOrb}
            disabled={connecting}
            aria-label={action}
            aria-describedby="dock-state"
            title={`${action} (Space)`}
            className={cx(
              "group relative order-1 flex min-h-14 min-w-0 items-center gap-2 overflow-hidden rounded-full p-1.5 pr-3.5 text-left outline-none transition-[background-color,box-shadow,transform] duration-200 active:scale-[0.98] disabled:cursor-wait @min-[40rem]:max-w-[15rem] @min-[40rem]:flex-none @min-[40rem]:gap-3 @min-[40rem]:pr-5 @min-[56rem]:order-none @min-[56rem]:w-[17rem] @min-[56rem]:max-w-none",
              "shrink-0",
              "focus-visible:ring-4 focus-visible:ring-ring/60 focus-visible:ring-offset-2 focus-visible:ring-offset-surface",
              paused
                ? "border border-line bg-soft text-ink"
                : "bg-violet text-on-accent [box-shadow:inset_0_1px_0_rgb(255_255_255/0.22),0_2px_4px_rgb(var(--shade)/0.12),0_10px_22px_-12px_rgb(var(--shade)/0.55)] hover:bg-violet-strong",
            )}
          >
            <span className="relative grid size-11 shrink-0 place-items-center @min-[40rem]:size-[3.25rem]">
              <span
                ref={haloRef}
                aria-hidden="true"
                className={cx("absolute inset-0 rounded-full opacity-30", paused ? "bg-muted/30" : "bg-on-accent/35")}
              />
              {busy && (
                <span
                  aria-hidden="true"
                  className="absolute -inset-0.5 rounded-full border-[3px] border-transparent border-t-on-accent border-r-on-accent/50"
                  style={{ animation: "orb-spin 1s linear infinite" }}
                />
              )}
              <span
                aria-hidden="true"
                className={cx(
                  "relative grid size-9 place-items-center rounded-full shadow-raise @min-[40rem]:size-11",
                  paused ? "bg-muted text-surface" : "bg-surface text-violet-strong",
                )}
                style={{ animation: status === "idle" ? "orb-breathe 4s ease-in-out infinite" : undefined }}
              >
                {orbIcon}
              </span>
            </span>
            <span aria-hidden="true" className="flex min-w-0 flex-col leading-tight">
              <span className="truncate font-display text-base font-semibold @min-[40rem]:text-[1.15rem]">
                <span className="@min-[40rem]:hidden">{short}</span>
                <span className="hidden @min-[40rem]:inline">{label}</span>
              </span>
              <span
                className={cx(
                  "truncate text-sm font-medium",
                  inSession ? "hidden @min-[40rem]:block" : "hidden @min-[56rem]:block",
                  paused ? "text-muted" : "text-on-accent/90",
                )}
              >
                {hint}
              </span>
            </span>
          </button>
          <p id="dock-state" role="status" className="sr-only">
            {label}. {hint}
          </p>

          {inSession && !connecting && (
            <button
              type="button"
              onClick={onEnd}
              title="End lesson"
              className={cx(tool, toolIdle, "hidden min-w-[3.25rem] hover:bg-danger-soft hover:text-danger @min-[40rem]:inline-flex")}
            >
              <Square size={14} fill="currentColor" strokeWidth={0} aria-hidden="true" />
              End lesson
            </button>
          )}

          <form
            onSubmit={ask}
            className={cx(
              "order-2 flex min-w-0 flex-1 basis-0 items-center @min-[40rem]:order-none",
            )}
          >
            <label htmlFor="dock-doubt" className="sr-only">
              Type a doubt
            </label>
            <div className="relative min-w-0 flex-1">
              <input
                id="dock-doubt"
                value={doubt}
                onChange={(e) => setDoubt(e.target.value)}
                placeholder="Say or type a doubt…"
                autoComplete="off"
                enterKeyHint="send"
                disabled={connecting}
                className={cx(
                  "min-h-12 w-full rounded-full border border-line bg-bg pl-3.5 text-base @min-[40rem]:pl-4 text-ink transition-[border-color,background-color,box-shadow] placeholder:text-muted hover:border-violet/40 focus:border-violet focus:bg-surface focus:shadow-[0_0_0_4px_var(--violet-soft)] focus:outline-none disabled:opacity-50",
                  typed ? "pr-14" : "pr-3 @min-[40rem]:pr-14",
                )}
              />
              <button
                type="submit"
                disabled={connecting || !typed}
                aria-label="Ask"
                title="Ask"
                className={cx(
                  "absolute right-0.5 top-1/2 size-11 -translate-y-1/2 place-items-center rounded-full transition-colors",
                  typed ? "grid bg-violet text-on-accent hover:bg-violet-strong" : "hidden bg-soft text-muted @min-[40rem]:grid",
                )}
              >
                <Send size={18} aria-hidden="true" />
              </button>
            </div>
          </form>

          <button
            type="button"
            onClick={onToggleConversation}
            aria-pressed={conversationOpen}
            title="Chat history"
            className={cx(tool, conversationOpen ? toolOn : toolIdle, "hidden min-w-[3.25rem] @min-[56rem]:inline-flex")}
          >
            <MessageSquareText size={20} aria-hidden="true" />
            Chat
          </button>
          <div className="hidden shrink-0 @min-[40rem]:order-none @min-[40rem]:block">
            <LanguageMenu value={language} onChange={onLanguage} engine={engine} placement="above" />
          </div>
          <button
            type="button"
            onClick={() => onCaptions(!captions)}
            aria-pressed={captions}
            title={captions ? "Captions on" : "Captions off"}
            className={cx(tool, captions ? toolOn : toolIdle, "hidden min-w-[3.25rem] @min-[56rem]:inline-flex")}
          >
            <ClosedCaption size={20} aria-hidden="true" />
            Captions
          </button>
          {showSleep && (
            <div className="hidden shrink-0 @min-[56rem]:block">
              <SleepTimer sleep={sleep} onSleep={onSleep} />
            </div>
          )}

          {moreMenu("relative order-3 shrink-0 @min-[40rem]:order-none @min-[56rem]:hidden")}
        </div>
      </div>
    </footer>
  );
}

function Chips({ replies, disabled, onReply, onShowBoard }: { replies: string[]; disabled: boolean; onReply: (text: string) => void; onShowBoard?: () => void }) {
  const ref = useRef<HTMLDivElement>(null);
  const [edges, setEdges] = useState({ left: false, right: false });

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const measure = () => {
      const left = el.scrollLeft > 2;
      const right = el.scrollLeft + el.clientWidth < el.scrollWidth - 2;
      setEdges((e) => (e.left === left && e.right === right ? e : { left, right }));
    };
    measure();
    el.addEventListener("scroll", measure, { passive: true });
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    return () => {
      el.removeEventListener("scroll", measure);
      observer.disconnect();
    };
  }, [replies, onShowBoard]);

  const mask =
    edges.left || edges.right
      ? `linear-gradient(to right, ${edges.left ? "transparent, #000 2rem" : "#000"}, ${edges.right ? "#000 calc(100% - 3rem), transparent" : "#000"})`
      : undefined;

  return (
    <div
      ref={ref}
      style={{ maskImage: mask, WebkitMaskImage: mask }}
      className="no-scrollbar -mx-3 flex shrink-0 gap-2 overflow-x-auto px-3 sm:-mx-5 sm:justify-center-safe sm:px-5"
    >
      {onShowBoard && (
        <button type="button" onClick={onShowBoard} className="min-h-11 shrink-0 rounded-full bg-[#173626] px-4 text-[0.95rem] font-semibold text-[#F4F1E6] hover:brightness-110">
          Show the board
        </button>
      )}
      {replies.map((reply) => (
        <button
          key={reply}
          type="button"
          onClick={() => onReply(reply)}
          disabled={disabled}
          className="min-h-11 shrink-0 rounded-full border border-line bg-bg px-4 text-[0.95rem] font-medium text-ink transition-[background-color,border-color,color,transform] duration-150 hover:border-violet/60 hover:bg-violet-soft hover:text-violet-strong active:scale-[0.97] disabled:pointer-events-none disabled:opacity-50"
        >
          {reply}
        </button>
      ))}
    </div>
  );
}

function ReplyCard({ reply, onRetry, onClose, onShowBoard }: { reply: DoubtReply; onRetry?: () => void; onClose?: () => void; onShowBoard?: () => void }) {
  const failed = reply.status === "busy" || reply.status === "error";
  if (reply.onBoard && reply.status !== "loading") {
    return (
      <div role="status" aria-live="polite" className="mx-auto mb-2 flex w-full max-w-xl items-center gap-2 rounded-xl border border-line bg-surface py-1 pl-4 pr-1 text-ink shadow-raise @min-[56rem]:max-w-none">
        <p className="min-w-0 flex-1 py-1.5 text-sm font-semibold leading-snug sm:text-base">{failed ? "The tutor is busy. The board shows what could be worked out." : "Answer is on the board"}</p>
        {onShowBoard && (
          <button type="button" onClick={onShowBoard} className="inline-flex min-h-11 shrink-0 items-center rounded-lg px-3 text-sm font-semibold text-violet-strong hover:bg-soft">
            Show the board
          </button>
        )}
        {failed && onRetry && (
          <button type="button" onClick={onRetry} aria-label="Try again" className="flex size-11 shrink-0 items-center justify-center rounded-lg text-violet-strong hover:bg-soft">
            <RotateCw size={18} aria-hidden="true" />
          </button>
        )}
        {onClose && (
          <button type="button" onClick={onClose} aria-label="Close answer" className="flex size-11 shrink-0 items-center justify-center rounded-lg text-muted hover:bg-soft">
            <X size={18} aria-hidden="true" />
          </button>
        )}
      </div>
    );
  }
  return (
    <div role="status" aria-live="polite" className="mx-auto mb-2 flex min-h-0 w-full max-w-xl flex-col rounded-xl border border-line bg-surface px-4 py-3 text-ink shadow-raise @min-[56rem]:max-w-none">
      <div className="flex shrink-0 items-start gap-2">
        <p className="line-clamp-1 min-w-0 flex-1 pt-2.5 text-sm font-semibold text-muted">You asked: {reply.question}</p>
        {onClose && (
          <button type="button" onClick={onClose} aria-label="Close answer" className="-mr-2 flex size-11 shrink-0 items-center justify-center rounded-lg text-muted hover:bg-soft">
            <X size={18} aria-hidden="true" />
          </button>
        )}
      </div>
      {reply.status === "loading" ? (
        <p className="flex shrink-0 items-center gap-2 text-base text-muted">
          <LoaderCircle size={18} className="animate-spin motion-reduce:animate-none" aria-hidden="true" />
          Working out an explanation…
        </p>
      ) : (
        <p className="max-h-48 min-h-0 overflow-y-auto overflow-x-hidden whitespace-pre-line text-base">{reply.text}</p>
      )}
      {failed && onRetry && (
        <button type="button" onClick={onRetry} className="mt-2 inline-flex min-h-11 items-center gap-2 rounded-xl border border-line px-4 text-base font-semibold text-violet-strong hover:bg-soft">
          <RotateCw size={18} aria-hidden="true" />
          Try again
        </button>
      )}
    </div>
  );
}

function SlimReply({ reply, onRetry, onClose, onRead, onShowBoard }: { reply: DoubtReply; onRetry?: () => void; onClose?: () => void; onRead: () => void; onShowBoard?: () => void }) {
  const failed = reply.status === "busy" || reply.status === "error";
  const text =
    reply.status === "loading" ? "Working out an explanation…" : failed ? (reply.onBoard ? "Tutor busy. See the board." : "The tutor is busy.") : reply.onBoard ? "Answer is on the board" : "Your answer is ready";
  return (
    <div role="status" aria-live="polite" className="flex min-h-11 min-w-0 flex-1 items-center gap-1 rounded-full border border-line bg-soft pl-3 text-ink">
      {reply.status === "loading" && <LoaderCircle size={16} className="shrink-0 animate-spin text-muted motion-reduce:animate-none" aria-hidden="true" />}
      <p className="min-w-0 flex-1 truncate text-sm font-semibold" title={`You asked: ${reply.question}`}>
        {text}
      </p>
      {failed && onRetry && (
        <button type="button" onClick={onRetry} aria-label="Try again" className="flex size-11 shrink-0 items-center justify-center rounded-full text-violet-strong hover:bg-surface">
          <RotateCw size={17} aria-hidden="true" />
        </button>
      )}
      {reply.onBoard && onShowBoard && (
        <button type="button" onClick={onShowBoard} className="inline-flex min-h-11 shrink-0 items-center rounded-full px-3 text-sm font-semibold text-violet-strong hover:bg-surface">
          Board
        </button>
      )}
      {reply.status !== "loading" && !reply.onBoard && reply.text && (
        <button type="button" onClick={onRead} className="inline-flex min-h-11 shrink-0 items-center rounded-full px-3 text-sm font-semibold text-violet-strong hover:bg-surface">
          Read
        </button>
      )}
      {onClose && (
        <button type="button" onClick={onClose} aria-label="Close answer" className="flex size-11 shrink-0 items-center justify-center rounded-full text-muted hover:bg-surface">
          <X size={17} aria-hidden="true" />
        </button>
      )}
    </div>
  );
}
