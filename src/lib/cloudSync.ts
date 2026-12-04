"use client";

import { useEffect, useState, type ReactNode } from "react";
import { signOut, useSession } from "@/lib/auth-client";
import { setActiveUser, userPrefix } from "@/lib/profile";
import { MAX_VALUE, validStateKey } from "@/lib/server/state";

// Must not start with "voxera:" so the sync hook never mirrors them.
const PENDING_PREFIX = "pathshala-sync:pending:";
const MIGRATED_KEY = "pathshala-sync:migrated";
const USER_HEADER = "X-Voxera-User";
const FLUSH_MS = 1500;
const RETRY_MS = 15_000;
// Browsers reject keepalive requests whose bodies total more than 64 KiB.
const KEEPALIVE_MAX = 60_000;
const BATCH_MAX = 4 * 1024 * 1024;

export const SYNC_ERROR_EVENT = "voxera:sync-error";

export function bareKey(key: string, userId: string): string | null {
  const prefix = userPrefix(userId);
  if (!key.startsWith(prefix)) return null;
  const bare = `voxera:${key.slice(prefix.length)}`;
  return validStateKey(bare) ? bare : null;
}

export const localKey = (bare: string, userId: string) => userPrefix(userId) + bare.slice("voxera:".length);

export function isLegacyKey(key: string): boolean {
  return validStateKey(key);
}

const dirty = new Map<string, string | null>();
let current: string | null = null;
let starting: { userId: string; done: Promise<void> } | null = null;
let timer: ReturnType<typeof setTimeout> | null = null;
let installed = false;
let paused = false;

function quietly(fn: () => void) {
  paused = true;
  try {
    fn();
  } finally {
    paused = false;
  }
}

function reportError(message: string) {
  window.dispatchEvent(new CustomEvent(SYNC_ERROR_EVENT, { detail: message }));
}

function readPending(userId: string): Set<string> {
  try {
    const raw = JSON.parse(localStorage.getItem(PENDING_PREFIX + userId) ?? "[]") as unknown;
    return new Set(Array.isArray(raw) ? raw.filter((k): k is string => validStateKey(k)) : []);
  } catch {
    return new Set();
  }
}

function writePending(userId: string, keys: Set<string>) {
  try {
    if (keys.size) localStorage.setItem(PENDING_PREFIX + userId, JSON.stringify([...keys]));
    else localStorage.removeItem(PENDING_PREFIX + userId);
  } catch {}
}

function userKeys(userId: string): string[] {
  return Object.keys(localStorage).filter((k) => bareKey(k, userId) !== null);
}

function schedule(ms: number) {
  if (!timer) timer = setTimeout(() => void flush(), ms);
}

type FlushResult = "saved" | "offline" | "signed-out" | "rejected";
let chain: Promise<FlushResult> = Promise.resolve("saved");

function flush(keepalive = false): Promise<FlushResult> {
  if (keepalive) return flushOnce(true);
  const next = chain.then(() => flushOnce(false));
  chain = next.catch(() => "offline" as const);
  return next;
}

async function flushOnce(keepalive: boolean): Promise<FlushResult> {
  if (timer) clearTimeout(timer);
  timer = null;
  const user = current;
  if (!user || dirty.size === 0) return "saved";

  const batch = new Map<string, string | null>();
  let size = 0;
  let oversized = false;
  for (const [k, v] of dirty) {
    if (v !== null && v.length > MAX_VALUE) {
      oversized = true;
      dirty.delete(k);
      continue;
    }
    const cost = k.length + (v?.length ?? 0) + 8;
    if (batch.size && size + cost > (keepalive ? KEEPALIVE_MAX : BATCH_MAX)) break;
    size += cost;
    batch.set(k, v);
  }
  for (const k of batch.keys()) dirty.delete(k);
  if (oversized) reportError("Something on this device is too large to save to your account. It stays on this device only.");
  if (batch.size === 0) return oversized ? "rejected" : "saved";
  const body = JSON.stringify({ changes: Object.fromEntries(batch) });
  const requeue = () => {
    for (const [k, v] of batch) if (!dirty.has(k)) dirty.set(k, v);
  };

  let res: Response;
  try {
    res = await fetch("/api/state", {
      method: "PUT",
      headers: { "Content-Type": "application/json", [USER_HEADER]: user },
      body,
      keepalive: keepalive && body.length < KEEPALIVE_MAX,
    });
  } catch {
    requeue();
    schedule(RETRY_MS);
    return "offline";
  }
  const settle = () => {
    const pending = readPending(user);
    for (const k of batch.keys()) if (!dirty.has(k)) pending.delete(k);
    writePending(user, pending);
  };
  if (res.ok) {
    settle();
    if (dirty.size) return flushOnce(keepalive);
    return oversized ? "rejected" : "saved";
  }
  if (res.status === 401 || res.status === 409) {
    requeue();
    if (current === user) current = null;
    return "signed-out";
  }
  if (res.status >= 500 || res.status === 429) {
    requeue();
    schedule(RETRY_MS);
    return "offline";
  }
  settle();
  const data = (await res.json().catch(() => null)) as { error?: string } | null;
  reportError(data?.error ?? "Some changes could not be saved to your account. They stay on this device.");
  return "rejected";
}

function mark(key: string, value: string | null) {
  if (paused || !current) return;
  const bare = bareKey(key, current);
  if (!bare) return;
  dirty.set(bare, value);
  const pending = readPending(current);
  if (!pending.has(bare)) {
    pending.add(bare);
    writePending(current, pending);
  }
  schedule(FLUSH_MS);
}

function install() {
  if (installed) return;
  installed = true;
  const proto = Storage.prototype;
  const setItem = proto.setItem;
  const removeItem = proto.removeItem;
  proto.setItem = function (this: Storage, key: string, value: string) {
    setItem.call(this, key, value);
    if (this === window.localStorage) mark(key, String(value));
  };
  proto.removeItem = function (this: Storage, key: string) {
    removeItem.call(this, key);
    if (this === window.localStorage) mark(key, null);
  };
  window.addEventListener("pagehide", () => void flush(true));
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "hidden") void flush(true);
  });
}

function store(key: string, value: string) {
  try {
    localStorage.setItem(key, value);
  } catch {}
}

// Progress saved before accounts existed lives under bare keys; the first account on a device inherits it once.
function adoptLegacy(userId: string, pending: Set<string>) {
  if (localStorage.getItem(MIGRATED_KEY)) return;
  for (const k of Object.keys(localStorage)) {
    if (!isLegacyKey(k) || localStorage.getItem(localKey(k, userId)) !== null) continue;
    const v = localStorage.getItem(k);
    if (v === null) continue;
    quietly(() => store(localKey(k, userId), v));
    pending.add(k);
  }
  quietly(() => store(MIGRATED_KEY, "1"));
}

async function load(userId: string): Promise<void> {
  install();
  current = null;
  dirty.clear();
  setActiveUser(userId);
  const res = await fetch("/api/state", { cache: "no-store", headers: { [USER_HEADER]: userId } });
  if (!res.ok) throw new Error(`Could not load your saved data (${res.status}).`);
  const { state } = (await res.json()) as { state: Record<string, string> };
  const server = new Map(Object.entries(state ?? {}).filter(([k, v]) => validStateKey(k) && typeof v === "string"));
  const pending = readPending(userId);
  if (server.size === 0) adoptLegacy(userId, pending);

  quietly(() => {
    for (const k of userKeys(userId)) {
      const bare = bareKey(k, userId)!;
      if (!pending.has(bare) && !server.has(bare)) localStorage.removeItem(k);
    }
    for (const [bare, v] of server) if (!pending.has(bare)) store(localKey(bare, userId), v);
  });
  writePending(userId, pending);
  current = userId;
  for (const bare of pending) dirty.set(bare, localStorage.getItem(localKey(bare, userId)));
  if (dirty.size) await flush();
}

export function startSync(userId: string): Promise<void> {
  if (starting?.userId === userId) return starting.done;
  const done = load(userId).catch((err) => {
    if (starting?.done === done) starting = null;
    throw err;
  });
  starting = { userId, done };
  return done;
}

export async function stopSync({ clear = true }: { clear?: boolean } = {}): Promise<boolean> {
  const user = current;
  starting = null;
  let saved = true;
  if (user) {
    let result = await flush();
    if (result === "offline") result = await flush();
    saved = (result === "saved" || result === "rejected") && readPending(user).size === 0;
    if (clear && saved) quietly(() => userKeys(user).forEach((k) => localStorage.removeItem(k)));
  }
  if (timer) clearTimeout(timer);
  timer = null;
  dirty.clear();
  current = null;
  setActiveUser(null);
  return saved;
}

export async function logOut(): Promise<void> {
  const saved = await stopSync().catch(() => false);
  if (!saved && !window.confirm("Some recent changes have not reached your account yet. Log out anyway? They are sent the next time you log in on this device.")) {
    return;
  }
  await signOut().catch(() => {});
  window.location.replace("/");
}

export function SyncProvider({ children, fallback = null }: { children: ReactNode; fallback?: ReactNode }) {
  const { data, isPending } = useSession();
  const userId = data?.user.id ?? null;
  const [readyFor, setReadyFor] = useState<string | null | undefined>(undefined);

  useEffect(() => {
    if (isPending) return;
    let live = true;
    const work = userId
      ? startSync(userId).catch((err: unknown) => {
          console.error("sync start failed", err instanceof Error ? err.message : err);
          reportError("Your saved progress could not be loaded. Changes on this device will be sent when the connection is back.");
          current = userId;
        })
      : stopSync({ clear: false });
    void work.finally(() => {
      if (live) setReadyFor(userId);
    });
    return () => {
      live = false;
    };
  }, [userId, isPending]);

  return readyFor === userId ? children : fallback;
}
