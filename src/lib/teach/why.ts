const norm = (s: string) => s.normalize("NFKD").toLowerCase().replace(/[^\p{L}\p{N}]+/gu, "");

export function whyAddsSomething(answer: string | null | undefined, why: string | null | undefined): boolean {
  const w = norm(why ?? "");
  return Boolean(w) && w !== norm(answer ?? "");
}
