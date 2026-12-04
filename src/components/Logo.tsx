import { useId } from "react";

export function LogoMark({ size = 32, className = "" }: { size?: number; className?: string }) {
  const id = useId();
  return (
    <svg viewBox="0 0 64 64" width={size} height={size} className={className} aria-hidden="true">
      <defs>
        <linearGradient id={id} x1="0" y1="0" x2="0.9" y2="1">
          <stop offset="0" stopColor="#f0962f" />
          <stop offset="1" stopColor="#c45c08" />
        </linearGradient>
      </defs>
      <rect width="64" height="64" rx="18" fill={`url(#${id})`} />
      <path d="M22.5 25.5A10.5 10.5 0 0 1 41.5 25.5" fill="none" stroke="#fff6e6" strokeWidth="3.2" strokeLinecap="round" opacity=".55" />
      <path d="M27 27A5.6 5.6 0 0 1 37 27" fill="none" stroke="#fff6e6" strokeWidth="3.2" strokeLinecap="round" opacity=".9" />
      <path d="M12 34C19.5 31.8 26.5 33 32 37.5V51C26.5 46.8 19.5 45.6 12 47.4Z" fill="#fff6e6" />
      <path d="M52 34C44.5 31.8 37.5 33 32 37.5V51C37.5 46.8 44.5 45.6 52 47.4Z" fill="#ffe7c4" />
    </svg>
  );
}

export function Logo({ tagline = true, size = 40 }: { tagline?: boolean; size?: number }) {
  return (
    <div className="flex min-w-0 items-center gap-2.5">
      <LogoMark size={size} className="shrink-0 drop-shadow-[0_2px_4px_rgb(var(--shade)/0.18)]" />
      <div className="min-w-0 leading-none">
        <div
          style={{ fontSize: `${Math.max(1.1, Math.min(1.35, size / 30)).toFixed(2)}rem` }}
          className="font-display truncate font-semibold tracking-[-0.02em] text-ink"
        >
          Voxera <span className="font-medium italic text-violet-strong">Pathshala</span>
        </div>
        {tagline && <div className="mt-1 truncate text-sm text-muted">NCERT books, read aloud</div>}
      </div>
    </div>
  );
}
