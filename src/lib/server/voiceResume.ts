export const RESUME_WINDOW_MS = 30 * 60 * 1000;

export function resumeIsFree(resume: boolean, lastCharged: Date | null, now = Date.now()): boolean {
  if (!resume || !lastCharged) return false;
  const age = now - lastCharged.getTime();
  return age >= 0 && age < RESUME_WINDOW_MS;
}
