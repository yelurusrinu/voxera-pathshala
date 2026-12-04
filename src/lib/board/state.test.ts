import { describe, expect, it } from "vitest";
import { boardReducer, initialBoardState } from "./state";
import type { Board } from "./types";

const board: Board = {
  id: "b1",
  title: "t",
  source: "tutor",
  bookId: "x",
  chapter: 1,
  lines: [
    { id: "a", kind: "text", text: "one" },
    { id: "b", kind: "text", text: "two" },
    { id: "c", kind: "text", text: "three" },
  ],
};
const opened = boardReducer(initialBoardState, { type: "open", board });

describe("boardReducer", () => {
  it("opens with nothing shown", () => {
    expect(opened).toEqual({ board, shown: 0, speaking: null, open: true });
  });
  it("reveal clamps and never goes back", () => {
    const s = boardReducer(opened, { type: "reveal", n: 99 });
    expect(s.shown).toBe(3);
    expect(boardReducer(s, { type: "reveal", n: 1 })).toBe(s);
    expect(boardReducer(opened, { type: "reveal", n: -2 })).toBe(opened);
  });
  it("speaking marks a line and reveals it", () => {
    const s = boardReducer(opened, { type: "speaking", i: 1 });
    expect(s.speaking).toBe(1);
    expect(s.shown).toBe(2);
    expect(boardReducer(s, { type: "speaking", i: null }).speaking).toBeNull();
    expect(boardReducer(s, { type: "speaking", i: 9 })).toBe(s);
  });
  it("next reveals one line and speaks it, stops at the end", () => {
    let s = boardReducer(opened, { type: "next" });
    expect(s).toMatchObject({ shown: 1, speaking: 0 });
    s = boardReducer(boardReducer(s, { type: "next" }), { type: "next" });
    expect(s).toMatchObject({ shown: 3, speaking: 2 });
    expect(boardReducer(s, { type: "next" })).toBe(s);
  });
  it("repeat speaks the last shown line, and does nothing on an empty board", () => {
    expect(boardReducer(opened, { type: "repeat" })).toBe(opened);
    const s = boardReducer(opened, { type: "reveal", n: 2 });
    expect(boardReducer(s, { type: "repeat" }).speaking).toBe(1);
  });
  it("close keeps the board but hides it", () => {
    const s = boardReducer(boardReducer(opened, { type: "next" }), { type: "close" });
    expect(s).toMatchObject({ open: false, speaking: null, shown: 1 });
    expect(s.board).toBe(board);
  });
  it("ignores actions without a board", () => {
    expect(boardReducer(initialBoardState, { type: "next" })).toBe(initialBoardState);
    expect(boardReducer(initialBoardState, { type: "reveal", n: 2 })).toBe(initialBoardState);
  });
});
