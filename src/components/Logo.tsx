import { useId } from "react";

export function LogoMark({ size = 32, className = "" }: { size?: number; className?: string }) {
  const id = useId();
  return (
    <svg viewBox="0 0 64 64" width={size} height={size} className={className} aria-hidden="true">
      <defs>
        <linearGradient id={id} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#7b5cf0" />
          <stop offset="1" stopColor="#2f7df6" />
        </linearGradient>
      </defs>
      <rect width="64" height="64" rx="15" fill={`url(#${id})`} />
      <path d="M21.3 28.5A11 11 0 0 1 42.7 28.5" fill="none" stroke="#fff" strokeWidth="3.2" strokeLinecap="round" opacity=".6" />
      <path d="M26.3 29A6 6 0 0 1 37.7 29" fill="none" stroke="#fff" strokeWidth="3.2" strokeLinecap="round" opacity=".9" />
      <path d="M12 34.5C19 32.5 26 33.5 32 38V51C26 47 19 46 12 47.5Z" fill="#fff" />
      <path d="M52 34.5C45 32.5 38 33.5 32 38V51C38 47 45 46 52 47.5Z" fill="#fff" opacity=".82" />
    </svg>
  );
}

export function Logo({ tagline = true }: { tagline?: boolean }) {
  return (
    <div className="flex items-center gap-3">
      <LogoMark size={40} className="shrink-0 drop-shadow-[0_6px_14px_rgba(109,90,230,0.35)]" />
      <div className="leading-none">
        <div className="text-xl font-semibold tracking-[0.32em] text-ink">VOXERA</div>
        {tagline && <div className="mt-1.5 text-[10px] tracking-[0.28em] text-muted">KNOWLEDGE, IN CONVERSATION.</div>}
      </div>
    </div>
  );
}
