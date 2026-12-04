"use client";

import { Chem, Tex, chemTex } from "@/components/teach/Tex";
import type { BoardLine } from "@/lib/board/types";
import { splitInline } from "@/lib/board/inline";
import { splitProse } from "@/lib/teach/board";
import { AtomTable, ChalkTable } from "./ChalkTable";

const MATH = "wb-math text-[1.3rem] lg:text-[1.6rem]";
const FORMULA = /^(?:[A-Z][a-z]?\d*|\([A-Za-z0-9]+\)\d*)+$/;

function isWordy(tex: string) {
  return /\p{L}{3,}/u.test(tex.replace(/\\[a-zA-Z]+/g, " ")) && splitProse(tex).some((p) => !p.math);
}

export function ChemInline({ text, mixed = false }: { text: string; mixed?: boolean }) {
  return (
    <>
      {(mixed ? splitProse(text) : splitInline(text)).map((seg, i) => {
        if (!seg.math) return <span key={i}><Chem text={seg.text} /></span>;
        const t = seg.text.trim();
        return <Tex key={i} tex={`$${FORMULA.test(t) && /\d/.test(t) ? chemTex(t) : t}$`} />;
      })}
    </>
  );
}

function Prose({ text, mixed = false }: { text: string; mixed?: boolean }) {
  return (
    <p className="wb-prose text-[1.1rem] leading-snug lg:text-[1.35rem]">
      <ChemInline text={text} mixed={mixed} />
    </p>
  );
}

const CHEMICAL = /^(?:[A-Z][a-z]?\d*|\([A-Za-z0-9]+\)\d*)+$/;

function letterTex(letter: string) {
  if (letter.includes("$")) return letter;
  if (CHEMICAL.test(letter) && /[\da-z]/.test(letter)) return `$${chemTex(letter)}$`;
  return `$${letter}$`;
}

function labelParts(text: string) {
  return text
    .split(/[;\n]/)
    .map((p) => p.trim())
    .filter(Boolean)
    .map((p) => {
      const m = /^(.+?)\s*(?:=|:|-|–)\s+(.+)$/.exec(p);
      return m ? { letter: m[1], meaning: m[2] } : { letter: "", meaning: p };
    });
}

export function BoardLineView({ line, why }: { line: BoardLine; why: boolean }) {
  return (
    <>
      {line.kind === "math" && line.tex && (isWordy(line.tex) ? <Prose text={line.tex} mixed /> : <Tex tex={line.tex} block className={MATH} />)}
      {line.kind === "text" && line.text && <Prose text={line.text} />}
      {line.kind === "chem" && line.chem && (
        <>
          <Tex tex={chemTex(line.chem)} block className={MATH} />
          <AtomTable chem={line.chem} />
        </>
      )}
      {line.kind === "table" && line.table && <ChalkTable head={line.table.head} rows={line.table.rows} />}
      {line.kind === "label" && (
        <>
          {line.tex && <Tex tex={line.tex} block className={MATH} />}
          {line.text && (
            <dl className="mt-2 grid grid-cols-[auto_1fr] items-baseline gap-x-3 gap-y-2 text-lg">
              {labelParts(line.text).map((p, i) => (
                <div key={i} className="contents">
                  <dt className="wb-cell min-w-9 rounded-lg bg-white/10 px-2 py-0.5 text-center text-xl" style={{ animationDelay: `${i * 160}ms` }}>
                    {p.letter ? <Tex tex={letterTex(p.letter)} /> : "•"}
                  </dt>
                  <dd className="wb-cell" style={{ animationDelay: `${i * 160 + 80}ms` }}><Chem text={p.meaning} /></dd>
                </div>
              ))}
            </dl>
          )}
        </>
      )}
      {why && line.why && (
        <p className="mt-3 rounded-xl border border-dashed border-[var(--wb-chalk-dim)] px-3 py-2 text-base text-[var(--wb-chalk-dim)]">
          <span className="font-semibold text-[var(--wb-chalk)]">Why: </span>
          <Chem text={line.why} />
        </p>
      )}
    </>
  );
}
