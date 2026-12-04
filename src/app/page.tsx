import type { Metadata } from "next";
import { BookOpenCheck, Languages, Mic, PencilRuler } from "lucide-react";
import { Eyebrow } from "@/components/ui";
import { ShelfStrip } from "@/components/site/ShelfStrip";
import { SiteActions } from "@/components/site/SiteActions";
import { SiteFooter, SiteHeader } from "@/components/site/SiteChrome";

export const metadata: Metadata = {
  title: { absolute: "Voxera Pathshala: NCERT books, read and explained by a voice tutor" },
  description: "Open your NCERT textbook for Class 6 to 12. A voice tutor reads it aloud, explains it in English or Hindi, and works through maths and science step by step.",
};

const STEPS = [
  { icon: BookOpenCheck, title: "Pick your book", text: "Choose your class and your NCERT textbook. The real book opens, page by page." },
  { icon: Mic, title: "Listen and ask", text: "Your tutor reads a lesson aloud. Stop any time and ask a doubt, by voice or by typing." },
  { icon: Languages, title: "Understand in your language", text: "Get the same lesson explained again in simple English or Hindi, then try a short quiz." },
];

const WORKED = [
  { n: "1", line: "Read the question", note: "A circle of radius 7 cm. Find its area." },
  { n: "2", line: "Pick the formula", note: "Area = πr²" },
  { n: "3", line: "Put in the numbers", note: "22/7 × 7 × 7" },
  { n: "4", line: "Answer", note: "154 cm²" },
];

export default function Landing() {
  return (
    <div className="min-h-dvh">
      <SiteHeader />
      <main>
        <section className="mx-auto grid max-w-[1180px] items-center gap-10 px-4 pb-14 pt-10 sm:px-6 lg:grid-cols-[1.05fr_1fr] lg:gap-14 lg:pb-20 lg:pt-16">
          <div>
            <Eyebrow>For Class 6 to 12 · English and हिन्दी</Eyebrow>
            <h1 className="mt-3 text-[2.5rem] font-semibold leading-[1.08] text-ink sm:text-6xl">Your NCERT books, explained like a teacher sits beside you.</h1>
            <p className="mt-5 max-w-[34rem] text-lg leading-relaxed text-muted">
              Open the real textbook. A voice tutor reads it aloud, explains it simply, and answers your doubts, any time of day.
            </p>
            <div className="mt-8">
              <SiteActions variant="hero" />
            </div>
            <p className="mt-4 text-sm text-muted">Free for students. Works on a phone.</p>
          </div>
          <div className="min-w-0">
            <ShelfStrip count={6} className="grid-cols-3" />
          </div>
        </section>

        <section aria-labelledby="how" className="border-y border-line/70 bg-soft/60">
          <div className="mx-auto max-w-[1180px] px-4 py-14 sm:px-6">
            <h2 id="how" className="text-3xl font-semibold text-ink sm:text-4xl">
              How it works
            </h2>
            <ol className="mt-8 grid gap-4 sm:grid-cols-3">
              {STEPS.map(({ icon: Icon, title, text }, i) => (
                <li key={title} className="rounded-card bg-surface p-6 shadow-card">
                  <span className="flex items-center gap-3">
                    <span className="inline-flex size-11 items-center justify-center rounded-full bg-violet-soft text-violet-strong">
                      <Icon size={22} aria-hidden="true" />
                    </span>
                    <span className="font-display text-lg font-semibold text-muted" aria-hidden="true">
                      Step {i + 1}
                    </span>
                  </span>
                  <h3 className="mt-4 text-xl font-semibold text-ink">{title}</h3>
                  <p className="mt-1.5 text-base leading-relaxed text-muted">{text}</p>
                </li>
              ))}
            </ol>
          </div>
        </section>

        <section aria-labelledby="board" className="mx-auto grid max-w-[1180px] items-center gap-10 px-4 py-16 sm:px-6 lg:grid-cols-2 lg:gap-14">
          <div>
            <Eyebrow>Maths and science</Eyebrow>
            <h2 id="board" className="mt-3 text-3xl font-semibold text-ink sm:text-4xl">
              Worked examples, explained step by step
            </h2>
            <p className="mt-4 max-w-[32rem] text-lg leading-relaxed text-muted">
              Numbers and formulas are hard to follow when they are only read out. So for maths and science, your tutor works the example on a board, one step at a time, and says why each step is done.
            </p>
            <p className="mt-3 inline-flex items-center gap-2 text-base font-semibold text-violet-strong">
              <PencilRuler size={20} aria-hidden="true" /> Go back to any step. Ask about the one you missed.
            </p>
          </div>
          <div className="rounded-card bg-paper p-5 text-page-ink shadow-card sm:p-7" role="img" aria-label="Example of a worked board: find the area of a circle in four steps">
            <ol className="flex flex-col gap-3">
              {WORKED.map((step) => (
                <li key={step.n} className="flex items-start gap-3 border-b border-paper-line pb-3 last:border-b-0 last:pb-0">
                  <span className="inline-flex size-8 shrink-0 items-center justify-center rounded-full bg-violet-soft font-semibold text-violet-strong">{step.n}</span>
                  <span>
                    <span className="block font-semibold">{step.line}</span>
                    <span className="block text-base opacity-80">{step.note}</span>
                  </span>
                </li>
              ))}
            </ol>
          </div>
        </section>

        <section className="mx-auto max-w-[1180px] px-4 pb-20 sm:px-6">
          <div className="rounded-card bg-violet-soft px-6 py-10 text-center sm:py-14">
            <h2 className="text-3xl font-semibold text-ink sm:text-4xl">Ready for your first lesson?</h2>
            <p className="mx-auto mt-3 max-w-md text-base text-muted">Make a free account, tell us your class, and open your book.</p>
            <div className="mt-7 flex justify-center">
              <SiteActions variant="closing" />
            </div>
          </div>
        </section>
      </main>
      <SiteFooter />
    </div>
  );
}
