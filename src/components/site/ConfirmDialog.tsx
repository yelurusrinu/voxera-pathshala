"use client";

import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { Button } from "@/components/ui";

export type ConfirmOptions = {
  title: string;
  message?: string;
  confirmLabel: string;
  destructive?: boolean;
};

export function useConfirm(): readonly [
  (options: ConfirmOptions) => Promise<boolean>,
  ReactNode,
] {
  const [options, setOptions] = useState<ConfirmOptions | null>(null);
  const settle = useRef<((ok: boolean) => void) | null>(null);
  const dialog = useRef<HTMLDialogElement>(null);

  const ask = useCallback(
    (next: ConfirmOptions) =>
      new Promise<boolean>((resolve) => {
        settle.current?.(false);
        settle.current = resolve;
        setOptions(next);
      }),
    [],
  );

  useEffect(() => {
    const el = dialog.current;
    if (options && el && !el.open) el.showModal();
  }, [options]);

  const close = (ok: boolean) => {
    dialog.current?.close();
    settle.current?.(ok);
    settle.current = null;
    setOptions(null);
  };

  const node = options && (
    <dialog
      ref={dialog}
      aria-labelledby="confirm-title"
      onCancel={(e) => (e.preventDefault(), close(false))}
      onClick={(e) => e.target === e.currentTarget && close(false)}
      className="m-auto w-[min(420px,calc(100vw-2rem))] max-w-[calc(100vw-2rem)] rounded-card border border-line bg-surface p-0 text-ink shadow-raise backdrop:bg-black/40"
    >
      <div className="flex flex-col gap-3 p-5">
        <h2
          id="confirm-title"
          className="font-display text-xl font-semibold text-ink"
        >
          {options.title}
        </h2>
        {options.message && (
          <p className="text-base leading-relaxed text-muted">
            {options.message}
          </p>
        )}
        <div className="mt-2 flex flex-wrap justify-end gap-2">
          <Button variant="ghost" onClick={() => close(false)} autoFocus>
            Cancel
          </Button>
          <Button
            variant={options.destructive ? "danger" : "primary"}
            onClick={() => close(true)}
          >
            {options.confirmLabel}
          </Button>
        </div>
      </div>
    </dialog>
  );
  return [ask, node] as const;
}

export function useToast(): readonly [(text: string) => void, ReactNode] {
  const [text, setText] = useState("");
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const show = useCallback((next: string) => {
    clearTimeout(timer.current);
    setText(next);
    timer.current = setTimeout(() => setText(""), 3000);
  }, []);
  useEffect(() => () => clearTimeout(timer.current), []);
  const node = text && (
    <div
      role="status"
      className="fixed inset-x-4 bottom-6 z-50 mx-auto w-fit max-w-full rounded-btn bg-ink px-4 py-3 text-sm font-semibold text-bg shadow-raise"
    >
      {text}
    </div>
  );
  return [show, node] as const;
}
