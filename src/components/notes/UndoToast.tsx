"use client";

import { Undo2 } from "lucide-react";
import { useEffect } from "react";
import { createPortal } from "react-dom";

export function UndoToast({ message, onUndo, onDone }: { message: string; onUndo: () => void; onDone: () => void }) {
  useEffect(() => {
    const id = setTimeout(onDone, 8000);
    return () => clearTimeout(id);
  }, [onDone]);

  return createPortal(
    <div className="pointer-events-none fixed inset-x-0 bottom-[calc(5rem+env(safe-area-inset-bottom))] z-[70] flex justify-center px-3">
      <div
        role="status"
        className="pointer-events-auto flex animate-[fade-up_160ms_ease-out] items-center gap-2 rounded-btn bg-ink py-1 pl-4 pr-1 text-[0.95rem] font-medium text-bg shadow-pop"
      >
        {message}
        <button
          type="button"
          onClick={() => {
            onUndo();
            onDone();
          }}
          className="inline-flex min-h-11 items-center gap-1.5 rounded-btn px-3 font-semibold text-violet transition-colors hover:bg-bg/10"
        >
          <Undo2 size={16} aria-hidden />
          Undo
        </button>
      </div>
    </div>,
    document.body,
  );
}
