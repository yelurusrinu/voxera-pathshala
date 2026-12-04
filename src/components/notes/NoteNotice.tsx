"use client";

import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { onNoteError } from "@/lib/notes/store";

export function NoteNotice() {
  const [message, setMessage] = useState<string | null>(null);
  useEffect(() => onNoteError(setMessage), []);
  useEffect(() => {
    if (!message) return;
    const id = setTimeout(() => setMessage(null), 6000);
    return () => clearTimeout(id);
  }, [message]);
  if (!message) return null;
  return createPortal(
    <div className="pointer-events-none fixed inset-x-0 bottom-[calc(5rem+env(safe-area-inset-bottom))] z-[70] flex justify-center px-3">
      <div role="alert" className="pointer-events-auto rounded-btn bg-ink px-4 py-3 text-[0.95rem] font-medium text-bg shadow-pop">
        {message}
      </div>
    </div>,
    document.body,
  );
}
