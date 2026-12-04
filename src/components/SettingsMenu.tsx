"use client";

import { BookOpenText, ChevronDown, GraduationCap, Mic, RotateCcw, Settings2, Wrench } from "lucide-react";
import { SPEEDS } from "@/lib/speed";
import { useCallback, useState, useSyncExternalStore, type ReactNode } from "react";
import type { Level } from "@/lib/context/manager";
import type { AnswerLength, Pace } from "@/lib/context/manager";
import { ENGINES } from "@/lib/engine";
import type { Provider } from "@/lib/voice/types";
import { TEXT_SIZES, type TextSize } from "@/lib/textSize";
import { SavedNarrations } from "@/components/SavedNarrations";
import { VoiceEnroll } from "@/components/VoiceEnroll";
import { SidePanel } from "@/components/Notebook";
import { loadTheme, saveTheme, subscribeTheme, type ThemePref } from "@/lib/theme";
import type { VoiceFocus } from "@/lib/voice/pcm";
import { cx, SheetHeader } from "@/components/ui";

const SPEED_LABELS: Record<number, string> = { 0.85: "Slow", 1: "Normal", 1.25: "Fast", 1.5: "Faster" };

const SIZE_SHORT: Record<TextSize, { label: string; className: string }> = {
  small: { label: "S", className: "text-sm" },
  medium: { label: "M", className: "text-base" },
  large: { label: "L", className: "text-lg" },
  xlarge: { label: "XL", className: "text-xl" },
};

const ENGINE_TEXT: Record<Provider, { label: string; hint: string }> = {
  gemini: { label: "Online voice (best)", hint: "Sounds most natural. Needs internet." },
  local: { label: "Offline voice", hint: "Works without internet. Nothing leaves this computer." },
};

const THEMES: { value: ThemePref; label: string }[] = [
  { value: "system", label: "Auto (same as device)" },
  { value: "light", label: "Light" },
  { value: "dark", label: "Dark" },
];

const FOCUS_OPTIONS: { value: VoiceFocus; label: string }[] = [
  { value: "off", label: "Off" },
  { value: "normal", label: "Normal" },
  { value: "strong", label: "Strong" },
];

const LEVELS: { value: Level | null; label: string; hint: string }[] = [
  { value: null, label: "Auto", hint: "Picks a level from how you ask" },
  { value: "simple", label: "Simple", hint: "Easy words and everyday examples" },
  { value: "intermediate", label: "Standard", hint: "Like a school teacher" },
  { value: "expert", label: "Detailed", hint: "Exact terms and deeper reasons" },
];

const ANSWER_LENGTHS: { value: AnswerLength; label: string }[] = [
  { value: "brief", label: "Short" },
  { value: "balanced", label: "Medium" },
  { value: "detailed", label: "Long" },
];

const PACES: { value: Pace; label: string }[] = [
  { value: "slower", label: "Slow" },
  { value: "normal", label: "Normal" },
  { value: "faster", label: "Fast" },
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
  language,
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
  language?: ReactNode;
}) {
  const [open, setOpen] = useState(false);

  const close = useCallback(() => setOpen(false), []);
  const theme = useSyncExternalStore(subscribeTheme, loadTheme, () => "system" as const);

  return (
    <div className="relative">
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-label="Settings"
        title="Settings"
        className={cx(
          "inline-flex min-h-11 min-w-11 items-center justify-center gap-2 rounded-btn px-2.5 text-sm font-semibold transition-colors active:translate-y-px",
          open ? "bg-violet-soft text-violet-strong" : "text-ink hover:bg-soft",
        )}
      >
        <Settings2 size={20} aria-hidden />
        <span className="max-sm:sr-only">Settings</span>
      </button>

      <SidePanel open={open} onClose={close} label="Settings" width="27rem">
          <SheetHeader title="Settings" hint="Reading, voice, teaching" icon={<Settings2 size={20} aria-hidden />} onClose={close} />

          <div className="min-h-0 flex-1 divide-y divide-line/70 overflow-y-auto overflow-x-hidden px-4 sm:px-5">
            <Section title="Reading" icon={<BookOpenText size={18} aria-hidden />}>
              <Option label="Text size" hint="Changes the Text view and captions. Use Smaller / Bigger on the page to zoom the book.">
                <Choices
                  label="Text size"
                  value={textSize}
                  options={TEXT_SIZES.map((s) => ({
                    value: s.value,
                    label: SIZE_SHORT[s.value].label,
                    ariaLabel: s.label,
                    className: SIZE_SHORT[s.value].className,
                  }))}
                  onChange={onTextSize}
                />
              </Option>
              <Option label="Reading speed" hint="How fast the voice reads aloud.">
                <Choices
                  label="Reading speed"
                  value={String(speed)}
                  options={SPEEDS.map((v) => ({ value: String(v), label: SPEED_LABELS[v] ?? `${v}×` }))}
                  onChange={(v) => onSpeed(Number(v))}
                />
              </Option>
              <Option label="Colours" hint="Dark is easier on the eyes at night.">
                <Choices label="Colours" value={theme} options={THEMES} onChange={saveTheme} template="2.2fr 1fr 1fr" />
              </Option>
            </Section>

            <Section title="Voice" icon={<Mic size={18} aria-hidden />}>
              {language && (
                <Option label="Language" hint="The language the teacher speaks in.">
                  {language}
                </Option>
              )}
              <Option label="Focus on my voice" hint="Ignores noise around you. Use Strong in a busy room.">
                <Choices label="Focus on my voice" value={voiceFocus} options={FOCUS_OPTIONS} onChange={onVoiceFocus} />
              </Option>
            </Section>

            <Section title="Teaching" icon={<GraduationCap size={18} aria-hidden />}>
              <Option label="Explanation level" hint={LEVELS.find((l) => l.value === level)?.hint ?? "How simple or deep the answers are."}>
                <Choices
                  label="Explanation level"
                  value={level ?? "auto"}
                  options={LEVELS.map((l) => ({ value: l.value ?? "auto", label: l.label }))}
                  onChange={(v) => onLevel(v === "auto" ? null : (v as Level))}
                />
              </Option>
              <Option label="Answer length" hint="How long each answer is.">
                <Choices label="Answer length" value={answerLength} options={ANSWER_LENGTHS} onChange={onAnswerLength} />
              </Option>
              <Option label="Teaching pace" hint="How quickly the lesson moves on.">
                <Choices label="Teaching pace" value={pace} options={PACES} onChange={onPace} />
              </Option>
              <Switch checked={kids} onChange={onKids} title="Kids mode" hint="Very simple words and short turns." />
              <Switch checked={guided} onChange={onGuided} title="Ask me questions" hint="The teacher stops now and then to check you understood." />
            </Section>

            <details className="group py-4">
              <summary className="-mx-2 flex min-h-12 cursor-pointer list-none items-center gap-3 rounded-btn px-2 py-2 text-ink transition-colors hover:bg-soft [&::-webkit-details-marker]:hidden">
                <span aria-hidden className="flex size-8 shrink-0 items-center justify-center rounded-full bg-soft text-muted">
                  <Wrench size={16} />
                </span>
                <span className="flex flex-1 flex-col">
                  <span className="font-display text-lg font-semibold">Advanced</span>
                  <span className="text-sm text-muted">Rarely needed. Open only if you need it.</span>
                </span>
                <ChevronDown size={18} aria-hidden className="shrink-0 text-muted transition-transform group-open:rotate-180" />
              </summary>
              <div className="mt-3 flex flex-col gap-4">
                {engines.length > 1 && (
                  <Option label="Voice engine" hint={ENGINE_TEXT[engine]?.hint}>
                    <Choices
                      label="Voice engine"
                      value={engine}
                      options={ENGINES.filter((e) => engines.includes(e.value)).map((e) => ({ value: e.value, label: ENGINE_TEXT[e.value]?.label ?? e.label }))}
                      onChange={onEngine}
                    />
                  </Option>
                )}
                <Switch
                  checked={spoilerGuard}
                  onChange={onSpoilerGuard}
                  title="Only what I have read"
                  hint="Answers use only the pages you have already read."
                />
                <VoiceEnroll />
                <SavedNarrations />
                <div>
                  <button
                    type="button"
                    onClick={() => {
                      if (window.confirm("Start this book again? Your place, progress and conversation for this book will be erased.")) {
                        onReset();
                        setOpen(false);
                      }
                    }}
                    className="flex min-h-11 w-full items-center gap-2.5 rounded-btn border border-danger-line bg-danger-soft px-3 text-left font-semibold text-danger transition-colors hover:border-danger"
                  >
                    <RotateCcw size={16} aria-hidden /> Start this book again
                  </button>
                  <p className="mt-1 text-sm text-muted">Erases your place and progress in this book.</p>
                </div>
              </div>
            </details>
          </div>
      </SidePanel>
    </div>
  );
}

function Section({ title, icon, children }: { title: string; icon: ReactNode; children: ReactNode }) {
  return (
    <section className="flex flex-col gap-5 py-5">
      <h3 className="font-display flex items-center gap-2.5 text-lg font-semibold text-ink">
        <span aria-hidden className="flex size-8 items-center justify-center rounded-full bg-violet-soft text-violet-strong">
          {icon}
        </span>
        {title}
      </h3>
      {children}
    </section>
  );
}

function Option({ label, hint, children }: { label: string; hint?: string; children: ReactNode }) {
  return (
    <div className="flex flex-col gap-2">
      <div>
        <div className="font-semibold text-ink">{label}</div>
        {hint && <p className="mt-0.5 text-sm text-muted">{hint}</p>}
      </div>
      {children}
    </div>
  );
}

function Choices<T extends string>({
  label,
  value,
  options,
  onChange,
  template,
}: {
  label: string;
  value: T;
  options: readonly { value: T; label: string; ariaLabel?: string; className?: string }[];
  onChange: (value: T) => void;
  template?: string;
}) {
  return (
    <div
      role="radiogroup"
      aria-label={label}
      className="grid gap-1 rounded-[14px] bg-soft p-1"
      style={{ gridTemplateColumns: template ?? `repeat(${options.length}, minmax(0, 1fr))` }}
    >
      {options.map((option) => {
        const selected = value === option.value;
        return (
          <button
            key={option.value}
            type="button"
            role="radio"
            aria-checked={selected}
            aria-label={option.ariaLabel}
            title={option.ariaLabel}
            onClick={() => onChange(option.value)}
            className={cx(
              "min-h-11 rounded-[10px] px-2 py-1 font-semibold leading-tight transition-[background-color,color,box-shadow] duration-150",
              option.className ?? "text-[0.95rem]",
              selected ? "bg-raised text-ink shadow-raise ring-1 ring-line/80" : "text-muted hover:bg-surface/60 hover:text-ink",
            )}
          >
            {option.label}
          </button>
        );
      })}
    </div>
  );
}

function Switch({ checked, onChange, title, hint }: { checked: boolean; onChange: (on: boolean) => void; title: string; hint: string }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      onClick={() => onChange(!checked)}
      className="-mx-2 flex min-h-14 w-[calc(100%+1rem)] items-center justify-between gap-3 rounded-btn px-2 py-2 text-left transition-colors hover:bg-soft"
    >
      <span className="flex flex-col">
        <span className="font-semibold text-ink">{title}</span>
        <span className="text-sm text-muted">{hint}</span>
      </span>
      <span className="flex shrink-0 items-center">
        <span className={cx("relative h-7 w-12 rounded-full transition-colors", checked ? "bg-violet" : "bg-muted/35")}>
          <span
            className={cx("absolute top-0.5 size-6 rounded-full bg-white shadow-raise transition-[left] duration-200", checked ? "left-[22px]" : "left-0.5")}
          />
        </span>
      </span>
    </button>
  );
}
