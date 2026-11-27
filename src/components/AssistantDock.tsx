"use client";

import { Captions, CaptionsOff, MessageSquareText, Mic, MicOff, Pause, Square, X } from "lucide-react";
import { useEffect, useRef } from "react";
import { LanguageMenu } from "@/components/LanguageMenu";
import { SleepTimer } from "@/components/SleepTimer";
import type { Provider } from "@/lib/voice/types";
import type { Entry, Status } from "@/hooks/useVoxera";

const CAPTION_CHARS = 150;

function describe(status: Status, muted: boolean): { label: string; action: string } {
  if (status === "idle") return { label: "Tap to start talking", action: "Start talking to Voxera" };
  if (status === "connecting") return { label: "Allow the microphone if asked", action: "Connecting" };
  if (status === "speaking") return { label: "Speaking · tap to interrupt", action: "Interrupt Voxera" };
  if (status === "thinking") return { label: "Thinking…", action: "Interrupt Voxera" };
  return muted
    ? { label: "Paused · tap to resume listening", action: "Resume listening" }
    : { label: "Listening · just speak", action: "Pause listening" };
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
  onReply,
  onLanguage,
  hasHistory,
  conversationOpen,
  onToggleConversation,
  onDismissMessage,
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
  onReply: (text: string) => void;
  onLanguage: (value: string) => void;
  hasHistory: boolean;
  conversationOpen: boolean;
  onToggleConversation: () => void;
  onDismissMessage: () => void;
}) {
  const haloRef = useRef<HTMLSpanElement>(null);
  const live = status === "listening" || status === "speaking";
  const inSession = status !== "idle";
  const busy = status === "thinking" || status === "connecting";
  const connecting = status === "connecting";
  const { label, action } = describe(status, muted);
  const showHint = status === "idle" && !hasHistory && !message && replies.length > 0;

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

  return (
    <footer className="shrink-0 px-4 pb-3 pt-2">
      <div className="mx-auto flex max-w-3xl flex-col items-center">
        <div className="flex min-h-[2.75rem] w-full items-end justify-center" aria-live="polite">
          {message ? (
            <p
              role="alert"
              className={`flex animate-[caption-in_180ms_ease-out] items-center gap-2 rounded-xl border py-1.5 pl-3.5 pr-2 text-sm shadow-raise ${
                isError ? "border-danger-line bg-danger-soft text-danger" : "border-line bg-soft text-ink/80"
              }`}
            >
              {message}
              <button
                type="button"
                onClick={onDismissMessage}
                aria-label="Dismiss message"
                className="rounded-full p-1 opacity-70 transition hover:opacity-100"
              >
                <X size={14} />
              </button>
            </p>
          ) : connecting ? (
            <p className="text-sm text-ink/70">Connecting…</p>
          ) : caption ? (
            <p
              key={latest?.id}
              className="line-clamp-2 max-w-2xl animate-[caption-in_180ms_ease-out] text-center text-sm leading-snug text-ink/80"
            >
              <span className="mr-1.5 text-[10px] font-medium uppercase tracking-[0.14em] text-violet">
                {latest?.role === "user" ? "You" : "Voxera"}
              </span>
              {caption}
            </p>
          ) : showHint ? (
            <p className="text-center text-sm text-muted">
              Tap the orb or a suggestion to begin — Voxera won&apos;t start until you do.
            </p>
          ) : null}
        </div>

        {replies.length > 0 && (
          <div className="mt-2 flex flex-wrap justify-center gap-2">
            {replies.map((reply) => (
              <button
                key={reply}
                type="button"
                onClick={() => onReply(reply)}
                disabled={connecting}
                className="rounded-full border border-violet/30 bg-violet/[0.07] px-3.5 py-1.5 text-sm text-violet transition hover:border-violet hover:bg-violet hover:text-on-accent active:scale-[0.97] disabled:pointer-events-none disabled:opacity-50"
              >
                {reply}
              </button>
            ))}
          </div>
        )}

        <div className="mt-3 grid w-full grid-cols-[1fr_auto_1fr] items-center gap-2 sm:gap-4">
          <div className="flex justify-end gap-1.5 sm:gap-2">
            {inSession && !connecting && (
              <button
                type="button"
                onClick={onEnd}
                aria-label="Stop and end the session"
                title="Stop and end the session"
                className="flex items-center gap-2 rounded-full border border-line bg-surface px-3.5 py-2 text-sm text-ink transition hover:border-danger-line hover:text-danger active:scale-95"
              >
                <Square size={14} fill="currentColor" strokeWidth={0} />
                <span className="hidden sm:inline">Stop</span>
              </button>
            )}
            <button
              type="button"
              onClick={onToggleConversation}
              aria-pressed={conversationOpen}
              aria-label="Conversation"
              className={`flex items-center gap-2 rounded-full border px-3.5 py-2 text-sm transition hover:border-violet active:scale-95 ${
                conversationOpen ? "border-violet bg-violet/[0.08] text-violet" : "border-line bg-surface text-ink"
              }`}
            >
              <MessageSquareText size={16} className="text-violet" />
              <span className="hidden sm:inline">Conversation</span>
            </button>
          </div>

          <button
            type="button"
            onClick={onOrb}
            disabled={connecting}
            aria-label={action}
            title={action}
            className="relative h-[76px] w-[76px] rounded-full outline-none transition hover:scale-[1.03] active:scale-95 focus-visible:ring-2 focus-visible:ring-violet focus-visible:ring-offset-4 focus-visible:ring-offset-bg"
          >
            <span
              ref={haloRef}
              className="absolute inset-0 rounded-full"
              style={{
                background:
                  status === "speaking"
                    ? "radial-gradient(circle, rgba(47,125,246,0.5), transparent 70%)"
                    : "radial-gradient(circle, rgba(109,90,230,0.5), transparent 70%)",
              }}
            />
            {busy && (
              <span
                className="absolute -inset-1.5 rounded-full border-2 border-transparent border-t-violet border-r-electric"
                style={{ animation: "orb-spin 1s linear infinite" }}
              />
            )}
            <span
              className="absolute inset-1 flex items-center justify-center rounded-full text-white"
              style={{
                background: muted
                  ? "radial-gradient(circle at 32% 28%, #c9cede 0%, #8f97ad 45%, #4b5368 100%)"
                  : "radial-gradient(circle at 32% 28%, #cfc8ff 0%, #8b7cf6 30%, #2f7df6 68%, #1e3a8a 100%)",
                boxShadow: "inset 0 -8px 18px rgba(20,24,40,0.35), 0 10px 26px -4px color-mix(in oklab, var(--violet) 55%, transparent)",
                animation: status === "idle" ? "orb-breathe 4s ease-in-out infinite" : undefined,
              }}
            >
              {status === "speaking" ? (
                <Pause size={24} fill="currentColor" strokeWidth={0} />
              ) : muted ? (
                <MicOff size={24} />
              ) : (
                <Mic size={24} />
              )}
            </span>
          </button>

          <div className="flex justify-start">
            <div className="flex items-center gap-1.5 sm:gap-2">
              <LanguageMenu value={language} onChange={onLanguage} engine={engine} placement="above" compact />
              <button
                type="button"
                onClick={() => onCaptions(!captions)}
                aria-pressed={captions}
                aria-label={captions ? "Turn live captions off" : "Turn live captions on"}
                title={captions ? "Live captions on" : "Live captions off"}
                className={`rounded-full border p-2 transition active:scale-95 ${
                  captions ? "border-violet bg-violet/10 text-violet" : "border-line bg-surface text-muted hover:border-violet/60 hover:text-ink"
                }`}
              >
                {captions ? <Captions size={18} /> : <CaptionsOff size={18} />}
              </button>
              <SleepTimer sleep={sleep} onSleep={onSleep} />
            </div>
          </div>
        </div>

        <div role="status" className="mt-2 text-xs text-muted">
          {label}
          <span className="hidden text-muted/70 lg:inline"> · Space</span>
        </div>
      </div>
    </footer>
  );
}
