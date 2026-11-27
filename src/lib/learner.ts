import { scoped } from "@/lib/profile";

const KEY = "voxera:learner";

export function loadLearner(): string | null {
  try {
    return localStorage.getItem(scoped(KEY));
  } catch {
    return null;
  }
}

export function saveLearner(learner: string) {
  try {
    localStorage.setItem(scoped(KEY), learner);
  } catch {}
}

export function learnerOf(profileId: string): string | null {
  try {
    return localStorage.getItem(profileId === "default" ? KEY : `voxera:p:${profileId}:learner`);
  } catch {
    return null;
  }
}
