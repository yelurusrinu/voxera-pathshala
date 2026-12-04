import { z } from "zod";

export const UNIT_KINDS = ["idea", "definition", "formula", "worked_example", "equation", "figure_activity", "exercise"] as const;
export type UnitKind = (typeof UNIT_KINDS)[number];

const text = (max: number) => z.string().trim().max(max);
const lines = (max: number, each = 600) => z.array(text(each)).max(max).default([]);

export const TryItSchema = z.object({
  prompt: text(400).min(1),
  answer: text(200).min(1),
  accept: z.array(text(200)).max(8).optional(),
});

export const StepSchema = z.object({
  show: text(600).default(""),
  say: text(800).min(1),
  why: text(800).default(""),
  tryIt: TryItSchema.optional(),
  verified: z.boolean().optional(),
});

export const UnitSchema = z.object({
  kind: z.enum(UNIT_KINDS),
  title: text(160).min(1),
  page: z.number().int().min(0).max(999).optional(),
  say: lines(12),
  show: lines(12),
  question: text(1500).optional(),
  known: lines(10, 300),
  find: text(300).optional(),
  steps: z.array(StepSchema).max(30).default([]),
  finalAnswer: text(400).optional(),
  check: text(800).optional(),
  equation: text(300).optional(),
  hints: lines(6, 500),
  solution: lines(20),
  answer: TryItSchema.optional(),
});

export const PlanSchema = z.object({
  bookId: z.string().min(1),
  lesson: z.number().int().min(1),
  title: text(200).min(1),
  source: z.enum(["gemini", "offline"]),
  createdAt: z.string(),
  units: z.array(UnitSchema).min(1).max(120),
});

export type TryIt = z.infer<typeof TryItSchema>;
export type Step = z.infer<typeof StepSchema>;
export type Unit = z.infer<typeof UnitSchema>;
export type TeachPlan = z.infer<typeof PlanSchema>;

export type TeachResponse = { plan: TeachPlan } | { status: "preparing" };

export const TEACH_SUBJECTS = ["Mathematics", "Science", "Physics", "Chemistry", "Biology"];
