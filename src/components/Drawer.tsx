"use client";

import { useEffect, useRef, useSyncExternalStore } from "react";
import { SheetHeader } from "@/components/ui";

const FOCUSABLE = "button:not([disabled]), a[href], input:not([disabled]), select, textarea, [tabindex]:not([tabindex='-1'])";

export function useMedia(query: string, fallback = true) {
  return useSyncExternalStore(
    (notify) => {
      const mq = window.matchMedia(query);
      mq.addEventListener("change", notify);
      return () => mq.removeEventListener("change", notify);
    },
    () => window.matchMedia(query).matches,
    () => fallback,
  );
}

export function Drawer({
  open,
  onClose,
  label,
  title,
  side = "left",
  children,
}: {
  open: boolean;
  onClose: () => void;
  label: string;
  title?: React.ReactNode;
  side?: "left" | "right";
  children: React.ReactNode;
}) {
  const panelRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const panel = panelRef.current;
    const opener = document.activeElement as HTMLElement | null;
    panel?.querySelector<HTMLElement>(FOCUSABLE)?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        if ((e.target as HTMLElement | null)?.closest("[role='dialog'] [role='dialog'], [role='listbox']")) return;
        e.stopPropagation();
        onClose();
        return;
      }
      if (e.key !== "Tab" || !panel) return;
      const items = [...panel.querySelectorAll<HTMLElement>(FOCUSABLE)].filter((el) => el.offsetParent !== null);
      if (items.length === 0) return;
      const first = items[0];
      const last = items[items.length - 1];
      if (e.shiftKey && document.activeElement === first) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && document.activeElement === last) {
        e.preventDefault();
        first.focus();
      }
    };
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("keydown", onKey);
      opener?.focus?.();
    };
  }, [open, onClose]);

  if (!open) return null;
  return (
    <div className="fixed inset-0 z-50">
      <button
        type="button"
        tabIndex={-1}
        aria-label="Close"
        onClick={onClose}
        className="absolute inset-0 cursor-default bg-[rgb(var(--shade)/0.42)] backdrop-blur-[2px] animate-[fade-in_160ms_ease-out]"
      />
      <div
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-label={label}
        className={`absolute inset-y-0 flex w-[min(22rem,88vw)] flex-col overflow-hidden bg-surface pb-[env(safe-area-inset-bottom)] pt-[env(safe-area-inset-top)] shadow-pop ${
          side === "left"
            ? "left-0 animate-[drawer-in_240ms_cubic-bezier(0.2,0.7,0.2,1)] rounded-r-[22px]"
            : "right-0 animate-[drawer-in-right_240ms_cubic-bezier(0.2,0.7,0.2,1)] rounded-l-[22px]"
        }`}
      >
        {title !== undefined && <SheetHeader title={title} onClose={onClose} />}
        {children}
      </div>
    </div>
  );
}
