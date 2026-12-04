"use client";

import { Check, Lightbulb } from "lucide-react";
import { useEffect, useRef, useState, type FormEvent, type Ref } from "react";
import { Button } from "@/components/ui";
import { Chem } from "./Tex";
import { checkAnswer } from "@/lib/teach/check";
import type { TryIt as TryItData } from "@/lib/teach/types";

export function TryIt({
  data,
  hint,
  onSolved,
  onShow,
  inputRef,
}: {
  data: TryItData;
  hint: string;
  onSolved: () => void;
  onShow: () => void;
  inputRef?: Ref<HTMLInputElement>;
}) {
  const [value, setValue] = useState("");
  const [tries, setTries] = useState(0);
  const [feedback, setFeedback] = useState<string | null>(null);
  const feedbackRef = useRef<HTMLParagraphElement>(null);
  useEffect(() => {
    if (!feedback) return;
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    feedbackRef.current?.scrollIntoView({ block: "nearest", behavior: reduce ? "auto" : "smooth" });
  }, [feedback, tries]);

  const submit = (e: FormEvent) => {
    e.preventDefault();
    const result = checkAnswer(value, data.answer, data.accept);
    if (result.correct) {
      onSolved();
      return;
    }
    if (result.empty) {
      setFeedback("Type your answer first. A guess is fine!");
      return;
    }
    setTries((n) => n + 1);
    const count = result.partCount && result.partCount.want > 1 ? ` This one has ${result.partCount.want} answers.` : "";
    setFeedback(`Not quite yet, and that's okay.${count} Hint: ${hint || "Look again at the line just above."}`);
  };

  return (
    <form onSubmit={submit} className="mt-2 rounded-card bg-violet-soft/60 p-3 sm:p-4">
      <p className="font-semibold text-ink">
        <span className="text-violet-strong">You try: </span>
        <Chem text={data.prompt} />
      </p>
      <div className="mt-2 flex gap-2">
        <input
          ref={inputRef}
          value={value}
          onChange={(e) => setValue(e.target.value)}
          aria-label="Your answer"
          placeholder="e.g. 3/2, 1"
          autoComplete="off"
          inputMode="text"
          className="min-h-11 min-w-0 flex-1 rounded-btn border border-line bg-surface px-3 text-base text-ink placeholder:text-muted focus:border-violet"
        />
        <Button type="submit" variant="primary" icon={<Check size={18} aria-hidden />}>
          Check
        </Button>
      </div>
      {feedback && (
        <p ref={feedbackRef} role="status" className="mt-2 flex scroll-mb-16 gap-1.5 text-[0.9375rem] text-ink">
          <Lightbulb size={18} aria-hidden className="mt-0.5 shrink-0 text-warn" />
          <span>{feedback}</span>
        </p>
      )}
      <Button variant={tries >= 2 ? "secondary" : "ghost"} size="sm" onClick={onShow} className="mt-2">
        Show me this step
      </Button>
    </form>
  );
}
