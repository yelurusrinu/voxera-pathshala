export interface Profile {
  id: string;
  name: string;
  color: string;
}

const PROFILES_KEY = "voxera:profiles";
const ACTIVE_KEY = "voxera:profile";
export const DEFAULT_PROFILE: Profile = { id: "default", name: "Me", color: "#6d5ae6" };
const COLORS = ["#2f7df6", "#e0679a", "#16a37f", "#d97706", "#7c3aed", "#0891b2", "#dc2626"];

export function activeProfileId(): string {
  try {
    return localStorage.getItem(ACTIVE_KEY) || DEFAULT_PROFILE.id;
  } catch {
    return DEFAULT_PROFILE.id;
  }
}

export function scoped(key: string): string {
  const id = activeProfileId();
  return id === DEFAULT_PROFILE.id ? key : key.replace(/^voxera:/, `voxera:p:${id}:`);
}

export function listProfiles(): Profile[] {
  try {
    const saved = JSON.parse(localStorage.getItem(PROFILES_KEY) ?? "[]") as Profile[];
    const named = saved.find((p) => p.id === DEFAULT_PROFILE.id);
    return [named ?? DEFAULT_PROFILE, ...saved.filter((p) => p.id !== DEFAULT_PROFILE.id)];
  } catch {
    return [DEFAULT_PROFILE];
  }
}

function save(profiles: Profile[]) {
  try {
    localStorage.setItem(PROFILES_KEY, JSON.stringify(profiles));
  } catch {}
}

export function addProfile(name: string): Profile | null {
  const clean = name.trim().slice(0, 24);
  if (!clean) return null;
  const profiles = listProfiles();
  const profile = { id: `p${Date.now().toString(36)}`, name: clean, color: COLORS[(profiles.length - 1) % COLORS.length] };
  save([...profiles, profile]);
  return profile;
}

export function renameProfile(id: string, name: string) {
  const clean = name.trim().slice(0, 24);
  if (!clean) return;
  save(listProfiles().map((p) => (p.id === id ? { ...p, name: clean } : p)));
}

export function removeProfile(id: string) {
  if (id === DEFAULT_PROFILE.id) return;
  save(listProfiles().filter((p) => p.id !== id));
  try {
    const prefix = `voxera:p:${id}:`;
    for (const key of Object.keys(localStorage)) if (key.startsWith(prefix)) localStorage.removeItem(key);
    if (activeProfileId() === id) localStorage.removeItem(ACTIVE_KEY);
  } catch {}
}

export function switchProfile(id: string) {
  try {
    if (id === DEFAULT_PROFILE.id) localStorage.removeItem(ACTIVE_KEY);
    else localStorage.setItem(ACTIVE_KEY, id);
  } catch {}
}
