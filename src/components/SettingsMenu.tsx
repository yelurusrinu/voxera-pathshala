"use client";

import { Baby, MessagesSquare, RotateCcw, Settings2, ShieldCheck, ShieldOff } from "lucide-react";
import { SPEEDS } from "@/lib/speed";
import { useCallback, useState } from "react";
import { useDismiss } from "@/hooks/useDismiss";
import type { Level } from "@/lib/context/manager";
import type { AnswerLength, Pace } from "@/lib/context/manager";
import { ENGINES } from "@/lib/engine";
import type { Provider } from "@/lib/voice/types";
import { TEXT_SIZES, type TextSize } from "@/lib/textSize";
import { SavedNarrations } from "@/components/SavedNarrations";
import { VoiceEnroll } from "@/components/VoiceEnroll";
import { ThemeSegmented } from "@/components/ThemeSwitch";
import type { VoiceFocus } from "@/lib/voice/pcm";

const FOCUS_OPTIONS: { value: VoiceFocus; label: string }[] = [
  { value: "off", label: "Off" },
  { value: "normal", label: "Normal" },
  { value: "strong", label: "Strong" },
];

const LEVELS: { value: Level | null; label: string; hint: string }[] = [
  { value: null, label: "Auto", hint: "Voxera judges from how you ask" },
  { value: "simple", label: "Simple", hint: "Plain words, everyday examples" },
  { value: "intermediate", label: "Standard", hint: "For a general reader" },
  { value: "expert", label: "Expert", hint: "Technique, context, precise terms" },
];

export function SettingsMenu({
  textSize,
  level,
  spoilerGuard,
  guided,
  answerLength,
  pace,
  onAnswerLength,
  onPace,
  speed,
  onSpeed,
  kids,
  onKids,
  onTextSize,
  onLevel,
  onSpoilerGuard,
  onGuided,
  onReset,
  voiceFocus,
  onVoiceFocus,
  engine,
  engines,
  onEngine,
}: {
  textSize: TextSize;
  level: Level | null;
  spoilerGuard: boolean;
  guided: boolean;
  answerLength: AnswerLength;
  pace: Pace;
  onAnswerLength: (value: AnswerLength) => void;
  onPace: (value: Pace) => void;
  speed: number;
  onSpeed: (value: number) => void;
  kids: boolean;
  onKids: (on: boolean) => void;
  onGuided: (on: boolean) => void;
  onTextSize: (value: TextSize) => void;
  onLevel: (value: Level | null) => void;
  onSpoilerGuard: (on: boolean) => void;
  onReset: () => void;
  voiceFocus: VoiceFocus;
  onVoiceFocus: (value: VoiceFocus) => void;
  engine: Provider;
  engines: Provider[];
  onEngine: (value: Provider) => void;
}) {
  const [open, setOpen] = useState(false);

  const close = useCallback(() => setOpen(false), []);
  const ref = useDismiss<HTMLDivElement>(open, close);

  return (
    <div ref={ref} className="relative">
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-label="Reading settings"
        title="Reading settings"
        className={`rounded-full p-2 transition hover:bg-soft active:scale-95 ${open ? "bg-soft text-violet" : "text-ink"}`}
      >
        <Settings2 size={18} />
      </button>

      {open && (
        <div
          role="dialog"
          aria-label="Reading settings"
          className="absolute right-0 top-full z-50 mt-2 max-h-[calc(100dvh-5rem)] animate-[shelf-panel-in_160ms_ease-out] w-[19rem] max-w-[calc(100vw-2rem)] max-sm:fixed max-sm:inset-x-3 max-sm:top-14 max-sm:w-auto max-sm:max-w-none overflow-y-auto rounded-2xl border border-line bg-surface p-4 shadow-pop"
        >
          <Heading>Appearance</Heading>
          <ThemeSegmented />
          <p className="mt-1.5 text-xs text-muted">Dark uses warm night paper, easy on the eyes in bed.</p>

          <Heading className="mt-5">Voice engine</Heading>
          {engines.length > 1 && (
            <div className="grid grid-cols-2 gap-1 rounded-xl bg-soft p-1" role="radiogroup" aria-label="Voice engine">
              {ENGINES.filter((e) => engines.includes(e.value)).map((e) => (
                <button
                  key={e.value}
                  type="button"
                  role="radio"
                  aria-checked={engine === e.value}
                  onClick={() => onEngine(e.value)}
                  className={`rounded-lg px-2 py-1.5 text-xs transition ${engine === e.value ? "bg-surface text-violet shadow-raise" : "text-ink/70 hover:text-ink"}`}
                >
                  {e.label}
                </button>
              ))}
            </div>
          )}
          <p className="mt-1.5 text-xs text-muted">{ENGINES.find((e) => e.value === engine)?.detail}</p>

          <Heading className="mt-5">Focus on my voice</Heading>
          <div className="mt-2 grid grid-cols-3 gap-1 rounded-xl bg-soft p-1">
            {FOCUS_OPTIONS.map((option) => (
              <button
                key={option.value}
                type="button"
                aria-pressed={voiceFocus === option.value}
                onClick={() => onVoiceFocus(option.value)}
                className={`rounded-lg py-1.5 text-sm transition ${
                  voiceFocus === option.value ? "bg-surface text-violet shadow-raise" : "text-ink/70 hover:text-ink"
                }`}
              >
                {option.label}
              </button>
            ))}
          </div>
          <p className="mt-1.5 text-xs text-muted">
            Ignores quieter voices and noise around you. Use Strong in a busy room; turn it off if Voxera misses soft speech.
          </p>
          <VoiceEnroll />
          <SavedNarrations />

          <Heading className="mt-5">Text size</Heading>
          <div className="mt-2 grid grid-cols-4 gap-1 rounded-xl bg-soft p-1">
            {TEXT_SIZES.map((size) => (
              <button
                key={size.value}
                type="button"
                aria-label={`${size.label} text`}
                aria-pressed={textSize === size.value}
                onClick={() => onTextSize(size.value)}
                className={`rounded-lg py-1.5 font-serif transition ${
                  textSize === size.value ? "bg-surface text-violet shadow-raise" : "text-ink/70 hover:text-ink"
                }`}
                style={{ fontSize: 13 * size.scale }}
              >
                Aa
              </button>
            ))}
          </div>

          <Heading className="mt-5">Explanation level</Heading>
          <div className="mt-2 flex flex-col gap-1">
            {LEVELS.map((option) => (
              <button
                key={option.label}
                type="button"
                aria-pressed={level === option.value}
                onClick={() => onLevel(option.value)}
                className={`flex items-baseline justify-between gap-3 rounded-xl px-3 py-2 text-left text-sm transition ${
                  level === option.value ? "bg-violet/10 text-violet" : "text-ink hover:bg-soft"
                }`}
              >
                <span>{option.label}</span>
                <span className="text-xs text-muted">{option.hint}</span>
              </button>
            ))}
          </div>

          <Heading className="mt-5">Fine-tune Voxera</Heading>
          <p className="mt-1 text-xs text-muted">Changes apply to the next thing Voxera says.</p>
          <Segmented
            label="Answers"
            value={answerLength}
            options={[
              { value: "brief", label: "Brief" },
              { value: "balanced", label: "Balanced" },
              { value: "detailed", label: "Detailed" },
            ]}
            onChange={onAnswerLength}
          />
          <Segmented
            label="Pace"
            value={pace}
            options={[
              { value: "slower", label: "Slower" },
              { value: "normal", label: "Normal" },
              { value: "faster", label: "Faster" },
            ]}
            onChange={onPace}
          />
          <Segmented
            label="Voice speed"
            value={String(speed)}
            options={SPEEDS.map((v) => ({ value: String(v), label: `${v}×` }))}
            onChange={(v) => onSpeed(Number(v))}
          />

          <Toggle
            checked={kids}
            onChange={onKids}
            icon={<Baby size={16} className={kids ? "text-violet" : "text-muted"} />}
            title="Kids mode"
            hint="Simple words, short turns, gentle questions"
          />

          <Toggle
            checked={guided}
            onChange={onGuided}
            icon={<MessagesSquare size={16} className={guided ? "text-violet" : "text-muted"} />}
            title="Guided conversation"
            hint="Pauses to check in and ask questions"
          />

          <button
            type="button"
            role="switch"
            aria-checked={spoilerGuard}
            onClick={() => onSpoilerGuard(!spoilerGuard)}
            className="mt-2 flex w-full items-center justify-between gap-3 rounded-xl border border-line px-3 py-2.5 text-left transition hover:border-violet"
          >
            <span className="flex items-center gap-2.5 text-sm text-ink">
              {spoilerGuard ? (
                <ShieldCheck size={16} className="text-violet" />
              ) : (
                <ShieldOff size={16} className="text-muted" />
              )}
              <span className="flex flex-col leading-tight">
                No spoilers
                <span className="text-xs text-muted">Only use what I&apos;ve read so far</span>
              </span>
            </span>
            <span
              className={`relative h-5 w-9 shrink-0 rounded-full transition ${spoilerGuard ? "bg-violet" : "bg-line"}`}
            >
              <span
                className={`absolute top-0.5 h-4 w-4 rounded-full bg-white shadow transition-all ${
                  spoilerGuard ? "left-[18px]" : "left-0.5"
                }`}
              />
            </span>
          </button>

          <button
            type="button"
            onClick={() => {
              if (window.confirm("Reset the memory for this book? Your place, progress and conversation are erased and reading starts again from Chapter I.")) {
                onReset();
                setOpen(false);
              }
            }}
            className="mt-3 flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-sm text-danger transition hover:bg-danger-soft"
          >
            <RotateCcw size={15} /> Reset memory · start from the beginning
          </button>
        </div>
      )}
    </div>
  );
}

function Segmented<T extends string>({
  label,
  value,
  options,
  onChange,
}: {
  label: string;
  value: T;
  options: { value: T; label: string }[];
  onChange: (value: T) => void;
}) {
  return (
    <div className="mt-2 flex items-center gap-3">
      <span className="w-16 shrink-0 text-xs text-muted">{label}</span>
      <div className="grid flex-1 gap-1 rounded-xl bg-soft p-1" style={{ gridTemplateColumns: `repeat(${options.length}, minmax(0, 1fr))` }}>
        {options.map((option) => (
          <button
            key={option.value}
            type="button"
            aria-pressed={value === option.value}
            onClick={() => onChange(option.value)}
            className={`rounded-lg py-1.5 text-xs transition ${
              value === option.value ? "bg-surface text-violet shadow-raise" : "text-ink/70 hover:text-ink"
            }`}
          >
            {option.label}
          </button>
        ))}
      </div>
    </div>
  );
}

function Toggle({
  checked,
  onChange,
  icon,
  title,
  hint,
}: {
  checked: boolean;
  onChange: (on: boolean) => void;
  icon: React.ReactNode;
  title: string;
  hint: string;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      onClick={() => onChange(!checked)}
      className="mt-5 flex w-full items-center justify-between gap-3 rounded-xl border border-line px-3 py-2.5 text-left transition hover:border-violet"
    >
      <span className="flex items-center gap-2.5 text-sm text-ink">
        {icon}
        <span className="flex flex-col leading-tight">
          {title}
          <span className="text-xs text-muted">{hint}</span>
        </span>
      </span>
      <span className={`relative h-5 w-9 shrink-0 rounded-full transition ${checked ? "bg-violet" : "bg-line"}`}>
        <span
          className={`absolute top-0.5 h-4 w-4 rounded-full bg-white shadow transition-all ${
            checked ? "left-[18px]" : "left-0.5"
          }`}
        />
      </span>
    </button>
  );
}

function Heading({ children, className = "" }: { children: React.ReactNode; className?: string }) {
  return (
    <div className={`text-[11px] font-medium uppercase tracking-[0.14em] text-muted ${className}`}>{children}</div>
  );
}
