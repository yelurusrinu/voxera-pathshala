export const DEVICE_ONLY = ["theme", "sidebar", "page-zoom", "voice-profile", "voice-focus"];
export const MAX_KEYS = 3000;
export const MAX_KEY = 240;
export const MAX_VALUE = 512 * 1024;
export const MAX_BODY = 8 * 1024 * 1024;

const DEVICE = new Set(DEVICE_ONLY);

// Server keys are bare ("voxera:stats"); cloudSync adds the per-user prefix on the device.
// Keys embed language names such as "Chinese (Simplified)", so only control characters are refused.
export function validStateKey(k: unknown): k is string {
  if (typeof k !== "string" || !k.startsWith("voxera:") || k.length <= 7 || k.length > MAX_KEY) return false;
  if ([...k].some((c) => c.charCodeAt(0) < 32 || c.charCodeAt(0) === 127)) return false;
  const rest = k.slice(7);
  if (rest.startsWith("u:") || rest.startsWith("p:")) return false;
  return !DEVICE.has(rest.split(":")[0]);
}

export interface StateChanges {
  writes: [string, string][];
  deletes: string[];
}

export function parseChanges(body: unknown): StateChanges | string {
  const changes = (body as { changes?: unknown } | null)?.changes;
  if (!changes || typeof changes !== "object" || Array.isArray(changes)) return "Send {changes: {key: value | null}}.";
  const entries = Object.entries(changes as Record<string, unknown>);
  if (entries.length > MAX_KEYS) return "Too many changes at once.";
  const writes: [string, string][] = [];
  const deletes: string[] = [];
  for (const [k, v] of entries) {
    if (!validStateKey(k)) return "Some saved data has a key that cannot be stored.";
    if (v === null) deletes.push(k);
    else if (typeof v === "string" && v.length <= MAX_VALUE) writes.push([k, v]);
    else return "Some saved data is too large or not text.";
  }
  return { writes, deletes };
}
