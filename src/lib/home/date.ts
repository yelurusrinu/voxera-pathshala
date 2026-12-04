const at = (v: number | string) => new Date(v);
const valid = (d: Date) => !Number.isNaN(d.getTime());

export function stamp(v: number | string): string {
  const d = at(v);
  return valid(d) ? d.toLocaleString("en-GB", { day: "numeric", month: "short", year: "numeric", hour: "numeric", minute: "2-digit", hour12: true }) : "";
}

export function dateOnly(v: number | string): string {
  const d = at(v);
  return valid(d) ? d.toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" }) : "";
}
