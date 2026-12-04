"use client";

import { useReducer, useState } from "react";
import { Whiteboard } from "@/components/board/Whiteboard";
import { Button } from "@/components/ui";
import { boardReducer, initialBoardState } from "@/lib/board/state";
import type { Board } from "@/lib/board/types";

const science: Board = {
  id: "demo-sci",
  title: "Iron and steam",
  source: "tutor",
  bookId: "demo",
  chapter: 1,
  lines: [
    { id: "s1", kind: "text", text: "Iron reacts with steam and makes iron oxide and hydrogen.", say: "Iron reacts with steam." },
    { id: "s2", kind: "chem", chem: "3Fe + 4H2O -> Fe3O4 + 4H2", say: "Here is the balanced equation.", why: "The atoms on the left must match the atoms on the right.", check: { status: "verified" } },
    { id: "s3", kind: "label", text: "Fe = iron; H2O = steam; Fe3O4 = iron oxide; H2 = hydrogen gas", say: "What each part means." },
    { id: "s4", kind: "text", text: "Count the atoms: 3 Fe and 8 H and 4 O on each side." },
  ],
  tryIt: { lineIndex: 1, prompt: "How many oxygen atoms are on the left?", answer: "4" },
};

const maths: Board = {
  id: "demo-maths",
  title: "Factorising a quadratic",
  source: "tutor",
  bookId: "demo",
  chapter: 4,
  lines: [
    { id: "m1", kind: "math", tex: "2x^2 - 5x + 3 = 0", say: "Our equation." },
    { id: "m2", kind: "label", tex: "ax^2 + bx + c = 0", text: "a = number with x squared; b = number with x; c = the plain number", say: "Compare with the standard form." },
    { id: "m3", kind: "math", tex: "2x^2 - 2x - 3x + 3 = 0", why: "Split -5x into -2x and -3x, because -2 times -3 is 6, which is a times c.", check: { status: "verified" } },
    { id: "m4", kind: "math", tex: "2x(x - 1) - 3(x - 1) = 0" },
    { id: "m5", kind: "math", tex: "(2x - 3)(x - 1) = 0", check: { status: "verified" } },
    { id: "m6", kind: "math", tex: "x = \\tfrac{3}{2} \\quad \\text{or} \\quad x = 1", check: { status: "verified" } },
    { id: "m7", kind: "table", table: { head: ["x", "2x^2 - 5x + 3"], rows: [["1", "0"], ["1.5", "0"]] } },
  ],
  tryIt: { lineIndex: 5, prompt: "What is the smaller root?", answer: "1" },
};

export function BoardDemo() {
  const [state, dispatch] = useReducer(boardReducer, initialBoardState);
  const [preparing, setPreparing] = useState(false);
  const [tries, setTries] = useState(0);

  const open = (b: Board) => {
    setPreparing(false);
    dispatch({ type: "open", board: b });
  };
  const speakNext = () => {
    if (!state.board) return;
    dispatch({ type: "speaking", i: state.speaking === null ? 0 : Math.min(state.speaking + 1, state.board.lines.length - 1) });
  };

  return (
    <main className="mx-auto flex min-h-dvh max-w-[1180px] flex-col gap-6 p-4 lg:flex-row lg:p-8">
      <section className="flex-1">
        <p role="note" className="rounded-xl border border-warn-line bg-warn-soft px-4 py-3 text-base font-semibold text-warn">
          Developer preview: students never see this page. In the reader the board appears beside the book.
        </p>
        <h1 className="mt-5 font-display text-3xl font-semibold">Whiteboard demo</h1>
        <p className="mt-2 text-muted">Buttons stand in for the tutor speaking.</p>
        <div className="mt-5 flex flex-wrap gap-2">
          <Button onClick={() => open(science)}>Class 10 Science board</Button>
          <Button onClick={() => open(maths)}>Class 10 Maths board</Button>
          <Button variant="secondary" onClick={speakNext} disabled={!state.board}>
            Tutor speaks next line
          </Button>
          <Button variant="secondary" onClick={() => dispatch({ type: "speaking", i: null })} disabled={!state.board}>
            Tutor stops
          </Button>
          <Button
            variant="secondary"
            onClick={() => {
              dispatch({ type: "close" });
              setPreparing(true);
            }}
          >
            Show preparing state
          </Button>
          <Button variant="ghost" onClick={() => dispatch({ type: "close" })}>
            Close board
          </Button>
        </div>
        <p className="mt-4 text-sm text-muted">
          Shown {state.shown}, speaking {state.speaking ?? "none"}, answers tried {tries}.
        </p>
      </section>
      <div className="lg:sticky lg:top-8 lg:h-[calc(100dvh-4rem)] lg:w-[440px] lg:shrink-0">
        <Whiteboard
          state={preparing ? { board: null, shown: 0, speaking: null, open: true } : state}
          onNext={() => dispatch({ type: "next" })}
          onRepeat={() => dispatch({ type: "repeat" })}
          onWhy={() => {}}
          onTry={async (a) => {
            setTries((n) => n + 1);
            const t = state.board?.tryIt;
            const ok = !!t && [t.answer, ...(t.accept ?? [])].some((x) => x.trim().toLowerCase() === a.trim().toLowerCase());
            return ok ? { ok } : { ok, hint: "Look at the line again and count slowly." };
          }}
          onClose={() => {
            setPreparing(false);
            dispatch({ type: "close" });
          }}
        />
      </div>
    </main>
  );
}
