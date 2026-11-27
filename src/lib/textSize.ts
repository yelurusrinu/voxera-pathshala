export const TEXT_SIZES = [
  { value: "small", label: "Small", scale: 0.9 },
  { value: "medium", label: "Medium", scale: 1 },
  { value: "large", label: "Large", scale: 1.15 },
  { value: "xlarge", label: "Extra large", scale: 1.3 },
] as const;

export type TextSize = (typeof TEXT_SIZES)[number]["value"];

const KEY = "voxera:text-size";

export function loadTextSize(): TextSize {
  try {
    const saved = localStorage.getItem(KEY);
    if (TEXT_SIZES.some((s) => s.value === saved)) return saved as TextSize;
  } catch {}
  return "medium";
}

export function saveTextSize(value: TextSize) {
  try {
    localStorage.setItem(KEY, value);
  } catch {}
}

export function scaleOf(value: TextSize): number {
  return TEXT_SIZES.find((s) => s.value === value)?.scale ?? 1;
}
