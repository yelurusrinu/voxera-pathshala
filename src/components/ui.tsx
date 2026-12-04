import { Search, X } from "lucide-react";
import type { ComponentProps, KeyboardEvent, ReactNode } from "react";

export function cx(...parts: (string | false | null | undefined)[]) {
  return parts.filter(Boolean).join(" ");
}

export const barButton =
  "flex h-11 min-w-11 items-center justify-center gap-1.5 rounded-btn px-2.5 text-sm font-semibold text-muted transition-colors hover:bg-soft hover:text-ink active:translate-y-px";
export const barButtonIcon = "shrink-0 text-violet-strong";

export type ButtonVariant = "primary" | "secondary" | "ghost" | "danger" | "soft";
export type ButtonSize = "sm" | "md" | "lg";

const VARIANT: Record<ButtonVariant, string> = {
  primary:
    "bg-accent-fill text-on-accent hover:bg-accent-fill-strong [box-shadow:inset_0_1px_0_rgb(255_255_255/0.22),0_1px_2px_rgb(var(--shade)/0.12),0_4px_12px_-6px_rgb(var(--shade)/0.35)]",
  secondary: "border border-line bg-surface text-ink shadow-[0_1px_2px_rgb(var(--shade)/0.05)] hover:border-violet/60 hover:bg-raised hover:text-violet-strong",
  ghost: "text-ink hover:bg-soft",
  soft: "bg-violet-soft text-violet-strong hover:bg-accent-fill hover:text-on-accent",
  danger: "border border-danger-line bg-danger-soft text-danger hover:border-danger",
};

const SIZE: Record<ButtonSize, string> = {
  sm: "min-h-9 gap-1.5 rounded-[10px] px-3 text-sm",
  md: "min-h-11 gap-2 rounded-btn px-4 text-[0.95rem]",
  lg: "min-h-14 gap-2.5 rounded-[14px] px-6 text-lg",
};

const ICON_SIZE: Record<ButtonSize, string> = {
  sm: "size-9 rounded-[10px]",
  md: "size-11 rounded-btn",
  lg: "size-14 rounded-[14px]",
};

const BASE =
  "inline-flex shrink-0 select-none items-center justify-center font-semibold tracking-[0.005em] transition-[background-color,color,border-color,box-shadow,transform] duration-150 active:translate-y-px disabled:pointer-events-none disabled:opacity-50";

export type ButtonProps = ComponentProps<"button"> & {
  variant?: ButtonVariant;
  size?: ButtonSize;
  icon?: ReactNode;
  iconEnd?: ReactNode;
  loading?: boolean;
  fullWidth?: boolean;
};

export function Button({
  variant = "primary",
  size = "md",
  icon,
  iconEnd,
  loading = false,
  fullWidth = false,
  type = "button",
  disabled,
  className,
  children,
  ...rest
}: ButtonProps) {
  return (
    <button
      type={type}
      disabled={disabled || loading}
      aria-busy={loading || undefined}
      className={cx(BASE, VARIANT[variant], SIZE[size], fullWidth && "w-full", className)}
      {...rest}
    >
      {loading ? <Spinner size={size === "lg" ? 20 : 16} /> : icon}
      {children}
      {iconEnd}
    </button>
  );
}

export type IconButtonProps = Omit<ComponentProps<"button">, "children"> & {
  label: string;
  icon: ReactNode;
  variant?: ButtonVariant;
  size?: ButtonSize;
  showLabel?: boolean;
  active?: boolean;
};

export function IconButton({
  label,
  icon,
  variant = "ghost",
  size = "md",
  showLabel = false,
  active = false,
  type = "button",
  title,
  className,
  ...rest
}: IconButtonProps) {
  return (
    <button
      type={type}
      aria-label={showLabel ? undefined : label}
      title={title ?? label}
      className={cx(
        BASE,
        VARIANT[variant],
        showLabel ? SIZE[size] : ICON_SIZE[size],
        variant === "ghost" && "text-muted hover:text-ink",
        active && "bg-violet-soft text-violet-strong hover:bg-violet-soft hover:text-violet-strong",
        className,
      )}
      {...rest}
    >
      {icon}
      {showLabel && <span>{label}</span>}
    </button>
  );
}

export type CardProps = ComponentProps<"div"> & {
  padded?: boolean;
  interactive?: boolean;
  tone?: "surface" | "soft" | "accent";
};

const CARD_TONE = {
  surface: "border border-line/70 bg-surface shadow-card",
  soft: "bg-soft",
  accent: "border border-violet/25 bg-violet-soft",
};

export function Card({ padded = true, interactive = false, tone = "surface", className, ...rest }: CardProps) {
  return (
    <div
      className={cx(
        "rounded-card",
        CARD_TONE[tone],
        padded && "p-4 sm:p-5",
        interactive && "transition-[transform,box-shadow,border-color] duration-200 hover:-translate-y-0.5 hover:border-violet/40 hover:shadow-lift",
        className,
      )}
      {...rest}
    />
  );
}

export type ChipTone = "neutral" | "accent" | "success" | "warn" | "danger";

const TONE: Record<ChipTone, string> = {
  neutral: "bg-soft text-muted",
  accent: "bg-violet-soft text-violet-strong",
  success: "bg-success-soft text-success",
  warn: "bg-warn-soft text-warn",
  danger: "bg-danger-soft text-danger",
};

export type ChipProps = ComponentProps<"span"> & {
  tone?: ChipTone;
  icon?: ReactNode;
};

export function Chip({ tone = "neutral", icon, className, children, ...rest }: ChipProps) {
  return (
    <span
      className={cx("inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-[0.8125rem] font-semibold leading-5", TONE[tone], className)}
      {...rest}
    >
      {icon}
      {children}
    </span>
  );
}

export type ToggleChipProps = Omit<ComponentProps<"button">, "onChange"> & {
  pressed: boolean;
  onPressedChange?: (next: boolean) => void;
  icon?: ReactNode;
};

export function ToggleChip({ pressed, onPressedChange, onClick, icon, type = "button", className, children, ...rest }: ToggleChipProps) {
  return (
    <button
      type={type}
      aria-pressed={pressed}
      onClick={(e) => {
        onClick?.(e);
        if (!e.defaultPrevented) onPressedChange?.(!pressed);
      }}
      className={cx(
        "inline-flex min-h-11 items-center justify-center gap-2 rounded-full px-4 text-[0.95rem] font-semibold transition-colors disabled:opacity-50",
        pressed
          ? "bg-accent-fill text-on-accent shadow-raise"
          : "border border-line bg-surface text-ink hover:border-violet/60 hover:text-violet-strong",
        className,
      )}
      {...rest}
    >
      {icon}
      {children}
    </button>
  );
}

export type SectionTitleProps = {
  title: ReactNode;
  hint?: ReactNode;
  eyebrow?: ReactNode;
  step?: number;
  action?: ReactNode;
  as?: "h1" | "h2" | "h3";
  id?: string;
  className?: string;
};

const TITLE_SIZE = {
  h1: "text-[1.75rem] leading-[1.15] sm:text-[2.25rem]",
  h2: "text-[1.375rem] leading-tight sm:text-[1.625rem]",
  h3: "text-lg leading-snug",
};

export function SectionTitle({ title, hint, eyebrow, step, action, as: Tag = "h2", id, className }: SectionTitleProps) {
  return (
    <div className={cx("flex flex-wrap items-end justify-between gap-x-4 gap-y-2", className)}>
      <div className="flex min-w-0 items-start gap-3">
        {step !== undefined && (
          <span
            aria-hidden="true"
            className="font-display mt-0.5 flex size-8 shrink-0 items-center justify-center rounded-full bg-violet-soft text-base font-semibold text-violet-strong"
          >
            {step}
          </span>
        )}
        <div className="min-w-0">
          {eyebrow && <p className="mb-1 text-sm font-semibold text-violet-strong">{eyebrow}</p>}
          <Tag id={id} className={cx("font-display font-semibold text-ink", TITLE_SIZE[Tag])}>
            {step !== undefined && <span className="sr-only">Step {step}: </span>}
            {title}
          </Tag>
          {hint && <p className="mt-1 text-[0.95rem] text-muted">{hint}</p>}
        </div>
      </div>
      {action}
    </div>
  );
}

export function Spinner({ size = 20, label, className }: { size?: number; label?: string; className?: string }) {
  return (
    <span role={label ? "status" : undefined} className={cx("inline-flex items-center", className)}>
      <span
        aria-hidden="true"
        style={{ width: size, height: size, borderWidth: Math.max(2, Math.round(size / 9)) }}
        className="inline-block animate-[ui-spin_0.8s_linear_infinite] rounded-full border-current border-r-transparent opacity-90"
      />
      {label && <span className="sr-only">{label}</span>}
    </span>
  );
}

export type EmptyStateProps = {
  icon?: ReactNode;
  title: ReactNode;
  message?: ReactNode;
  action?: ReactNode;
  className?: string;
};

export function EmptyState({ icon, title, message, action, className }: EmptyStateProps) {
  return (
    <div className={cx("flex flex-col items-center gap-2 rounded-card bg-soft/70 px-6 py-10 text-center", className)}>
      {icon && <div className="mb-1 flex size-14 items-center justify-center rounded-full bg-surface text-violet shadow-raise">{icon}</div>}
      <p className="font-display text-xl font-semibold text-ink">{title}</p>
      {message && <p className="max-w-prose text-[0.95rem] text-muted">{message}</p>}
      {action && <div className="mt-2">{action}</div>}
    </div>
  );
}

export type ProgressBarProps = {
  value?: number;
  max?: number;
  label: string;
  showValue?: boolean;
  tone?: "accent" | "success" | "warn" | "danger";
  size?: "sm" | "md";
  className?: string;
};

const BAR: Record<NonNullable<ProgressBarProps["tone"]>, string> = {
  accent: "bg-violet",
  success: "bg-success",
  warn: "bg-warn",
  danger: "bg-danger",
};

export function ProgressBar({ value, max = 100, label, showValue = false, tone = "accent", size = "md", className }: ProgressBarProps) {
  const pct = value === undefined ? undefined : Math.min(100, Math.max(0, (value / max) * 100));
  return (
    <div className={className}>
      {showValue && (
        <div className="mb-1.5 flex justify-between text-sm text-muted">
          <span>{label}</span>
          {pct !== undefined && <span className="font-semibold tabular-nums text-ink">{Math.round(pct)}%</span>}
        </div>
      )}
      <div
        role="progressbar"
        aria-label={label}
        aria-valuemin={0}
        aria-valuemax={max}
        aria-valuenow={value}
        className={cx("w-full overflow-hidden rounded-full bg-soft", size === "sm" ? "h-1.5" : "h-2")}
      >
        <div
          className={cx("h-full rounded-full transition-[width] duration-500", BAR[tone], pct === undefined && "skeleton w-1/3 opacity-70")}
          style={pct === undefined ? undefined : { width: `${Math.max(pct, pct > 0 ? 3 : 0)}%` }}
        />
      </div>
    </div>
  );
}

function arrowNav(e: KeyboardEvent<HTMLElement>) {
  const keys = ["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown", "Home", "End"];
  if (!keys.includes(e.key)) return;
  const items = [...e.currentTarget.querySelectorAll<HTMLButtonElement>("[role='radio']:not(:disabled)")];
  const at = items.indexOf(document.activeElement as HTMLButtonElement);
  if (at < 0) return;
  e.preventDefault();
  const next =
    e.key === "Home" ? 0 : e.key === "End" ? items.length - 1 : (at + (e.key === "ArrowLeft" || e.key === "ArrowUp" ? -1 : 1) + items.length) % items.length;
  items[next].focus();
  items[next].click();
}

export type Option<T extends string> = {
  value: T;
  label: ReactNode;
  title?: string;
  lang?: string;
  icon?: ReactNode;
  disabled?: boolean;
};

export type SegmentedTabsProps<T extends string> = {
  label: string;
  options: Option<T>[];
  value: T;
  onChange: (value: T) => void;
  tone?: "quiet" | "accent";
  size?: "sm" | "md";
  fullWidth?: boolean;
  className?: string;
};

export function SegmentedTabs<T extends string>({
  label,
  options,
  value,
  onChange,
  tone = "quiet",
  size = "md",
  fullWidth = false,
  className,
}: SegmentedTabsProps<T>) {
  return (
    <div
      role="radiogroup"
      aria-label={label}
      onKeyDown={arrowNav}
      className={cx("gap-1 rounded-[14px] bg-soft p-1", fullWidth ? "grid w-full" : "inline-flex", className)}
      style={fullWidth ? { gridTemplateColumns: `repeat(${options.length}, minmax(0, 1fr))` } : undefined}
    >
      {options.map((o) => {
        const on = o.value === value;
        return (
          <button
            key={o.value}
            type="button"
            role="radio"
            aria-checked={on}
            tabIndex={on ? 0 : -1}
            title={o.title}
            lang={o.lang}
            disabled={o.disabled}
            onClick={() => onChange(o.value)}
            className={cx(
              "inline-flex items-center justify-center gap-1.5 whitespace-nowrap rounded-[10px] px-3 font-semibold transition-[background-color,color,box-shadow] duration-150 disabled:opacity-50",
              size === "sm" ? "min-h-9 text-sm" : "min-h-11 text-[0.95rem]",
              on
                ? tone === "accent"
                  ? "bg-accent-fill text-on-accent shadow-raise"
                  : "bg-raised text-ink shadow-raise ring-1 ring-line/80 [&>svg]:text-violet-strong"
                : "text-muted hover:bg-surface/60 hover:text-ink",
            )}
          >
            {o.icon}
            {o.label}
          </button>
        );
      })}
    </div>
  );
}

export type IndexTabsProps<T extends string> = {
  label: string;
  options: (Option<T> & { srPrefix?: string })[];
  value: T;
  onChange: (value: T) => void;
  sticky?: boolean;
  className?: string;
};

function centerInStrip(el: HTMLButtonElement | null) {
  const strip = el?.parentElement;
  if (!el || !strip || strip.scrollWidth <= strip.clientWidth) return;
  const left = el.offsetLeft - strip.offsetLeft;
  if (left < strip.scrollLeft || left + el.offsetWidth > strip.scrollLeft + strip.clientWidth) {
    strip.scrollLeft = left - (strip.clientWidth - el.offsetWidth) / 2;
  }
}

export function IndexTabs<T extends string>({ label, options, value, onChange, sticky = false, className }: IndexTabsProps<T>) {
  return (
    <div
      role="radiogroup"
      aria-label={label}
      onKeyDown={arrowNav}
      className={cx("index-tabs", sticky && "sticky top-0 z-20 bg-bg/95 backdrop-blur-sm", className)}
    >
      {options.map((o) => {
        const on = o.value === value;
        return (
          <button
            key={o.value}
            ref={on ? centerInStrip : undefined}
            type="button"
            role="radio"
            aria-checked={on}
            tabIndex={on ? 0 : -1}
            title={o.title}
            lang={o.lang}
            disabled={o.disabled}
            onClick={() => onChange(o.value)}
            className="index-tab"
          >
            {o.srPrefix && <span className="sr-only">{o.srPrefix} </span>}
            {o.icon}
            {o.label}
          </button>
        );
      })}
    </div>
  );
}

export type SheetHeaderProps = {
  title: ReactNode;
  hint?: ReactNode;
  icon?: ReactNode;
  onClose?: () => void;
  closeLabel?: string;
  titleId?: string;
  action?: ReactNode;
  className?: string;
};

export function SheetHeader({ title, hint, icon, onClose, closeLabel = "Close", titleId, action, className }: SheetHeaderProps) {
  return (
    <div className={cx("flex min-h-16 shrink-0 items-center gap-3 border-b border-line/80 px-4 py-3 sm:px-5", className)}>
      {icon && <span className="flex size-10 shrink-0 items-center justify-center rounded-full bg-violet-soft text-violet-strong">{icon}</span>}
      <div className="min-w-0 flex-1">
        <h2 id={titleId} className="font-display truncate text-xl font-semibold leading-tight text-ink">
          {title}
        </h2>
        {hint && <p className="mt-0.5 truncate text-sm text-muted">{hint}</p>}
      </div>
      {action}
      {onClose && (
        <Button variant="ghost" onClick={onClose} icon={<X size={18} aria-hidden="true" />} className="-mr-2 text-muted hover:text-ink">
          {closeLabel}
        </Button>
      )}
    </div>
  );
}

export type TextFieldProps = Omit<ComponentProps<"input">, "size"> & {
  label: string;
  hideLabel?: boolean;
  icon?: ReactNode;
  end?: ReactNode;
  wrapperClassName?: string;
};

export function TextField({ label, hideLabel = false, icon, end, id, className, wrapperClassName, ...rest }: TextFieldProps) {
  return (
    <label htmlFor={id} className={cx("block min-w-0", wrapperClassName)}>
      <span className={hideLabel ? "sr-only" : "mb-1.5 block text-sm font-semibold text-ink"}>{label}</span>
      <span className="flex min-h-11 items-center gap-2 rounded-btn border border-line bg-surface px-3 text-ink shadow-[inset_0_1px_2px_rgb(var(--shade)/0.05)] transition-colors focus-within:border-violet focus-within:ring-3 focus-within:ring-violet/20">
        {icon && <span className="shrink-0 text-muted">{icon}</span>}
        <input id={id} className={cx("min-w-0 flex-1 bg-transparent py-2 text-base outline-none focus-visible:outline-none", className)} {...rest} />
        {end}
      </span>
    </label>
  );
}

export function SearchField(props: Omit<TextFieldProps, "icon" | "type">) {
  return <TextField type="search" icon={<Search size={18} aria-hidden="true" />} {...props} />;
}

export function Eyebrow({ className, ...rest }: ComponentProps<"p">) {
  return <p className={cx("text-sm font-semibold text-violet-strong", className)} {...rest} />;
}
