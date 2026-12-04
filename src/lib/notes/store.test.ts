import { beforeEach, describe, expect, it, vi } from "vitest";

interface Call {
  method: string;
  path: string;
  body?: Record<string, unknown>;
}

let store: typeof import("@/lib/notes/store");
let profile: typeof import("@/lib/profile");
let calls: Call[];
let serverRows: Record<string, unknown>[];
let failNext: number[];

const reply = (status: number, body?: unknown) =>
  ({ ok: status < 400, status, json: async () => body }) as Response;

const settle = async () => {
  for (let i = 0; i < 20; i++) await Promise.resolve();
  await vi.advanceTimersByTimeAsync(0);
};

beforeEach(async () => {
  vi.useFakeTimers();
  calls = [];
  serverRows = [];
  failNext = [];
  vi.stubGlobal("window", {});
  vi.stubGlobal(
    "fetch",
    vi.fn(async (path: string, init: RequestInit = {}) => {
      const call: Call = { method: init.method ?? "GET", path, body: init.body ? JSON.parse(init.body as string) : undefined };
      calls.push(call);
      const status = failNext.shift();
      if (status === 0) throw new TypeError("offline");
      if (status) return reply(status);
      if (call.method === "GET") return reply(200, { notes: serverRows });
      if (call.method === "DELETE") return reply(204);
      return reply(200, { note: { page: null, quote: null, type: "note", lesson: 0, createdAt: "2026-03-01T00:00:00Z", updatedAt: "2026-03-01T00:00:00Z", ...call.body } });
    }),
  );
  vi.resetModules();
  store = await import("@/lib/notes/store");
  profile = await import("@/lib/profile");
  profile.setActiveUser(null);
});

describe("notes store (database)", () => {
  it("loads once per book, parses server rows and keeps the same array until something changes", async () => {
    serverRows = [
      { id: "a", bookId: "b1", lesson: 1, text: "old", type: "formula", createdAt: "2026-01-01T00:00:00Z", updatedAt: "2026-01-01T00:00:00Z", page: null, quote: null },
      { id: "b", bookId: "b1", lesson: 2, text: "new", type: "note", createdAt: "2026-02-01T00:00:00Z", updatedAt: "2026-02-01T00:00:00Z", page: 4, quote: null },
    ];
    expect(store.listNotes("b1")).toEqual([]);
    store.listNotes("b1");
    await settle();
    const list = store.listNotes("b1");
    expect(list.map((n) => n.text)).toEqual(["new", "old"]);
    expect(list[1]).toMatchObject({ type: "formula" });
    expect(store.listNotes("b1")).toBe(list);
    expect(calls.filter((c) => c.method === "GET")).toHaveLength(1);
  });

  it("saves optimistically and posts to the server", async () => {
    const n = store.saveNote({ bookId: "b1", lesson: 0, text: "first", type: "exam", page: 3, quote: "x" }, 1000)!;
    expect(store.listNotes("b1")[0]).toMatchObject({ id: n.id, text: "first" });
    await settle();
    const post = calls.find((c) => c.method === "POST");
    expect(post?.path).toBe("/api/notes");
    expect(post?.body).toMatchObject({ bookId: "b1", text: "first", type: "exam", page: 3, quote: "x" });
  });

  it("adopts a server-issued id so later edits go to the right row", async () => {
    vi.mocked(fetch).mockImplementationOnce(async (path, init) => {
      calls.push({ method: init?.method ?? "GET", path: String(path) });
      return reply(200, { note: { id: "srv-1", bookId: "b1", lesson: 0, text: "hi", type: "note", page: null, quote: null, createdAt: "2026-03-01T00:00:00Z", updatedAt: "2026-03-01T00:00:00Z" } });
    });
    const n = store.saveNote({ bookId: "b1", lesson: 0, text: "hi" }, 1)!;
    await settle();
    expect(store.listNotes("b1")[0].id).toBe("srv-1");
    store.saveNote({ id: "srv-1", bookId: "b1", lesson: 0, text: "hi there" }, 2);
    await settle();
    expect(calls.at(-1)).toMatchObject({ method: "PATCH", path: "/api/notes/srv-1" });
    expect(n.id).not.toBe("srv-1");
  });

  it("retries a network failure once, then rolls back and reports", async () => {
    const seen: string[] = [];
    store.onNoteError((m) => seen.push(m));
    store.listNotes("b1");
    await settle();
    failNext = [0, 0];
    store.saveNote({ bookId: "b1", lesson: 0, text: "lost" }, 1);
    expect(store.listNotes("b1")).toHaveLength(1);
    await settle();
    await vi.advanceTimersByTimeAsync(4000);
    await settle();
    expect(store.listNotes("b1")).toHaveLength(0);
    expect(seen).toHaveLength(1);
    expect(calls.filter((c) => c.method === "POST")).toHaveLength(2);
  });

  it("does not retry a refusal and rolls back", async () => {
    store.listNotes("b1");
    await settle();
    failNext = [400];
    store.saveNote({ bookId: "b1", lesson: 0, text: "nope" }, 1);
    await settle();
    expect(store.listNotes("b1")).toHaveLength(0);
    expect(calls.filter((c) => c.method === "POST")).toHaveLength(1);
  });

  it("deletes optimistically, returns the note for undo, and restores it if the server refuses", async () => {
    store.listNotes("b1");
    const n = store.saveNote({ bookId: "b1", lesson: 0, text: "keep" }, 1000)!;
    await settle();
    failNext = [403];
    const gone = store.deleteNote("b1", n.id)!;
    expect(store.listNotes("b1")).toHaveLength(0);
    await settle();
    expect(store.listNotes("b1")).toHaveLength(1);
    expect(gone.id).toBe(n.id);
    expect(store.deleteNote("b1", "nope")).toBeNull();
    store.deleteNote("b1", n.id);
    await settle();
    expect(calls.at(-1)).toMatchObject({ method: "DELETE" });
    expect(store.listNotes("b1")).toHaveLength(0);
  });

  it("edits in place and keeps createdAt", async () => {
    const n = store.saveNote({ bookId: "b1", lesson: 0, text: "old", type: "doubt" }, 1000)!;
    await settle();
    const edited = store.saveNote({ id: n.id, bookId: "b1", lesson: 0, text: "new" }, 5000)!;
    expect(store.listNotes("b1")).toHaveLength(1);
    expect(edited).toMatchObject({ createdAt: 1000, updatedAt: 5000, type: "doubt", text: "new" });
  });

  it("refuses empty notes but allows a quote alone", () => {
    expect(store.saveNote({ bookId: "b1", lesson: 0, text: "   " })).toBeNull();
    expect(store.saveNote({ bookId: "b1", lesson: 0, text: "", quote: "a line" })).not.toBeNull();
  });

  it("caps text length and never writes to localStorage", () => {
    const setItem = vi.fn();
    vi.stubGlobal("localStorage", { setItem, getItem: () => null });
    const long = store.saveNote({ bookId: "b1", lesson: 0, text: "a".repeat(5000) })!;
    expect(long.text).toHaveLength(store.MAX_TEXT);
    expect(setItem).not.toHaveBeenCalled();
  });

  it("keeps each signed-in user's cache apart and lists every cached book", () => {
    profile.setActiveUser("u1");
    store.saveNote({ bookId: "b1", lesson: 0, text: "mine" }, 1);
    store.saveNote({ bookId: "b2", lesson: 0, text: "also mine" }, 2);
    expect(store.allNotes().map((n) => n.text)).toEqual(["also mine", "mine"]);
    profile.setActiveUser("u2");
    expect(store.allNotes()).toEqual([]);
  });

  it("searches text, quote and type", () => {
    store.saveNote({ bookId: "b1", lesson: 0, text: "Newton", quote: "force equals" }, 1);
    store.saveNote({ bookId: "b1", lesson: 0, text: "other", type: "exam" }, 2);
    const list = store.listNotes("b1");
    expect(store.searchNotes(list, "force")).toHaveLength(1);
    expect(store.searchNotes(list, "exam point")).toHaveLength(1);
    expect(store.searchNotes(list, "  ")).toHaveLength(2);
  });
});
