"use client";

import katex from "katex";
import "katex/dist/katex.min.css";
import { createContext, useContext, useMemo } from "react";
import { cx } from "@/components/ui";
import { splitProse } from "@/lib/teach/board";
import { formulaParts } from "@/lib/teach/formula";

export { chemTex } from "@/lib/teach/chem";

const render = (tex: string, displayMode: boolean) =>
  katex.renderToString(tex, { throwOnError: false, displayMode, strict: "ignore", output: "htmlAndMathml" });

export function Tex({ tex, block = false, plain = false, className }: { tex: string; block?: boolean; plain?: boolean; className?: string }) {
  const parts = useMemo(
    () =>
      plain
        ? null
        : splitProse(tex).map((p) => ({ ...p, html: p.math ? render(p.text.trim(), false) : "", lead: /^\s/.test(p.text), trail: /\s$/.test(p.text) })),
    [tex, plain],
  );
  const box = cx(block ? "block max-w-full overflow-x-auto overflow-y-hidden py-1" : "inline", className);
  if (!parts) return <span className={cx(box, "whitespace-pre-wrap font-medium")}>{tex}</span>;
  if (block && parts.length === 1 && parts[0].math) return <span className={box} dangerouslySetInnerHTML={{ __html: render(tex, true) }} />;
  return (
    <span className={cx(box, "leading-relaxed")}>
      {parts.map((p, i) =>
        p.math ? (
          <span key={i}>
            {p.lead && " "}
            <span dangerouslySetInnerHTML={{ __html: p.html }} />
            {p.trail && " "}
          </span>
        ) : (
          <span key={i}>{p.text}</span>
        ),
      )}
    </span>
  );
}

export const ChemContext = createContext(true);

export function Chem({ text }: { text: string }) {
  const on = useContext(ChemContext);
  const parts = useMemo(() => (on ? formulaParts(text) : null), [text, on]);
  if (!parts || parts.length === 1) return <>{text}</>;
  return (
    <>
      {parts.map((p, i) => (p.sub ? <sub key={i}>{p.text}</sub> : <span key={i}>{p.text}</span>))}
    </>
  );
}
