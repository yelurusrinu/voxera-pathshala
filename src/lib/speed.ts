const KEY = "voxera:speed";

export const SPEEDS = [0.85, 1, 1.25, 1.5] as const;

export function loadSpeed(): number {
  try {
    const saved = Number(localStorage.getItem(KEY));
    if ((SPEEDS as readonly number[]).includes(saved)) return saved;
  } catch {}
  return 1;
}

export function saveSpeed(value: number) {
  try {
    localStorage.setItem(KEY, String(value));
  } catch {}
}
