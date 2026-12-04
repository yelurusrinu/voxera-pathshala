import { timingSafeEqual } from "node:crypto";

export function validImportToken(given: string | null | undefined, expected = process.env.IMPORT_TOKEN): boolean {
  if (!given || !expected || expected.length < 16) return false;
  const a = Buffer.from(given);
  const b = Buffer.from(expected);
  return a.length === b.length && timingSafeEqual(a, b);
}
