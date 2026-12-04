import { Fragment, useMemo } from "react";
import { formulaParts } from "@/lib/teach/formula";

export function Formulas({ text }: { text: string }) {
  const parts = useMemo(() => formulaParts(text.replace(/\s*->\s*/g, " → ")), [text]);
  return (
    <>
      {parts.map((p, i) => (p.sub ? <sub key={i}>{p.text}</sub> : <Fragment key={i}>{p.text}</Fragment>))}
    </>
  );
}
