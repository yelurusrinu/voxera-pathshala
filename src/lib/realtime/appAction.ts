export type TestScopeArg = "lesson" | "learned" | "book";
export type NotebookTab = "notes" | "study" | "doubts" | "progress" | "tests" | "saved";
export type ViewArg = "book" | "text" | "teach" | "fullscreen";

export type AppAction =
  | { action: "test"; scope: TestScopeArg }
  | { action: "quiz" }
  | { action: "flashcards" }
  | { action: "revise" }
  | { action: "open_notebook"; tab: NotebookTab }
  | { action: "close_panel" }
  | { action: "view"; view: ViewArg }
  | { action: "lesson"; number: number }
  | { action: "next_lesson" }
  | { action: "previous_lesson" }
  | { action: "captions"; on: boolean }
  | { action: "search"; query: string };

export interface AppActionResult {
  ok: boolean;
  message: string;
}

export type AppActionHandler = (action: AppAction) => AppActionResult | Promise<AppActionResult>;
