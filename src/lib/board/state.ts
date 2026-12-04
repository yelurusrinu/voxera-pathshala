import type { Board, BoardState } from "./types";

export type BoardAction =
  | { type: "open"; board: Board }
  | { type: "reveal"; n: number }
  | { type: "speaking"; i: number | null }
  | { type: "next" }
  | { type: "repeat" }
  | { type: "close" };

export const initialBoardState: BoardState = { board: null, shown: 0, speaking: null, open: false };

export function boardReducer(state: BoardState, action: BoardAction): BoardState {
  const total = state.board?.lines.length ?? 0;
  switch (action.type) {
    case "open":
      return { board: action.board, shown: 0, speaking: null, open: true };
    case "reveal": {
      if (!state.board) return state;
      const shown = Math.max(state.shown, Math.min(Math.max(0, Math.floor(action.n)), total));
      return shown === state.shown ? state : { ...state, shown };
    }
    case "speaking": {
      if (!state.board) return state;
      if (action.i === null) return { ...state, speaking: null };
      if (action.i < 0 || action.i >= total) return state;
      return { ...state, speaking: action.i, shown: Math.max(state.shown, action.i + 1) };
    }
    case "next": {
      if (!state.board || state.shown >= total) return state;
      return { ...state, shown: state.shown + 1, speaking: state.shown };
    }
    case "repeat": {
      if (!state.board || state.shown === 0) return state;
      return { ...state, speaking: state.speaking ?? state.shown - 1 };
    }
    case "close":
      return { ...state, open: false, speaking: null };
  }
}
