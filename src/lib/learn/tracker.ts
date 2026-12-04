import type { Drill } from "@/lib/context/manager";
import { chapterNumber as numberOf, finishedDrill, itemsToNumbers, packAnswers, scoreOf, trackable } from "./attempt";
import { cancelLater, createAttempt, later, updateAttempt } from "./records";

export function createAttemptTracker(bookId: string, book: { ncert?: { chapterFiles: number[] } }) {
  let run: number | undefined;
  let id: Promise<string | null> | null = null;
  let latest: Drill | null = null;
  const key = `attempt:${bookId}`;

  let chain: Promise<unknown> = Promise.resolve();
  const push = (d: Drill) => {
    const send = async () => {
      const target = await id;
      if (target) await updateAttempt(target, { answers: packAnswers(d), status: finishedDrill(d) ? "done" : "in_progress", score: scoreOf(d), total: d.items.length });
    };
    chain = chain.then(send, send);
    return chain;
  };

  return {
    sync(d: Drill | null | undefined) {
      if (!d || !trackable(d)) return;
      if (d.run !== run) {
        run = d.run;
        id = createAttempt({ bookId, ...(d.kind === "quiz" ? { chapter: numberOf(book, d.items[0]?.chapter ?? 0) } : {}), kind: d.kind as "quiz" | "test", items: itemsToNumbers(d.items, book) });
      }
      latest = d;
      later(key, finishedDrill(d) ? 0 : 700, () => void push(d));
    },
    adopt(attemptId: string, atRun: number) {
      run = atRun;
      id = Promise.resolve(attemptId);
    },
    async flush() {
      cancelLater(key);
      if (latest) await push(latest);
    },
  };
}
