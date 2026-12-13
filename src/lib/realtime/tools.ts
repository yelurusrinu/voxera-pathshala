export interface ToolDefinition {
  type: "function";
  name: string;
  description: string;
  parameters: Record<string, unknown>;
}

export const SERVER_TOOLS = ["search_book", "read_passage"] as const;
export const LOCAL_TOOLS = [
  "set_reading_position",
  "mark_topic",
  "recall_topic",
  "set_explanation_style",
  "offer_choices",
  "reset_reading",
  "save_bookmark",
  "show_on_board",
  "go_to_page",
  "add_note",
  "set_pace",
  "app_action",
] as const;

export const SILENT_TOOLS: readonly string[] = ["offer_choices", "mark_topic", "set_explanation_style", "set_pace"];

export type ServerToolName = (typeof SERVER_TOOLS)[number];
export type LocalToolName = (typeof LOCAL_TOOLS)[number];

export function isServerTool(name: string): name is ServerToolName {
  return (SERVER_TOOLS as readonly string[]).includes(name);
}

export function isLocalTool(name: string): name is LocalToolName {
  return (LOCAL_TOOLS as readonly string[]).includes(name);
}

export const TOOL_DEFINITIONS: ToolDefinition[] = [
  {
    type: "function",
    name: "search_book",
    description:
      "Find passages in the book relevant to a question. Call this before answering anything about the book's content, characters, events or wording. Returns passages with chapter and passage numbers.",
    parameters: {
      type: "object",
      properties: {
        query: {
          type: "string",
          description: "English keywords from the book's own vocabulary: names, objects, distinctive phrases. Translate if the listener spoke another language.",
        },
        scope: {
          type: "string",
          enum: ["read_so_far", "whole_book"],
          description:
            "read_so_far limits results to what the listener has already read. Use it unless they ask about later parts.",
        },
        chapter: { type: "integer", description: "Optional 1-based chapter number to restrict to." },
      },
      required: ["query", "scope"],
    },
  },
  {
    type: "function",
    name: "read_passage",
    description:
      "Get the book's text to read or retell. The app keeps the listener's place: from=next always continues from it and never restarts the book.",
    parameters: {
      type: "object",
      properties: {
        from: {
          type: "string",
          enum: ["next", "repeat", "chapter_start", "passage"],
          description:
            "next: use this to start, continue, go on or resume; it picks up exactly at the listener's place, including mid-passage after an interruption. repeat: read the last passage again from its beginning, only when asked to hear it again. chapter_start: only when the listener names a chapter. passage: only when the listener names a passage number.",
        },
        passage: { type: "integer", description: "1-based passage number, required for from=passage." },
        chapter: { type: "integer", description: "1-based chapter number, required for chapter_start." },
      },
      required: ["from"],
    },
  },
  {
    type: "function",
    name: "set_reading_position",
    description: "Record that the listener has already read through the end of a chapter on their own.",
    parameters: {
      type: "object",
      properties: {
        finished_chapter: { type: "integer", description: "1-based number of the last chapter finished." },
      },
      required: ["finished_chapter"],
    },
  },
  {
    type: "function",
    name: "mark_topic",
    description:
      "Record the thread of discussion when the conversation moves to a new subject, so it can be returned to later.",
    parameters: {
      type: "object",
      properties: {
        title: { type: "string", description: "Short name of the topic being discussed." },
        note: { type: "string", description: "One or two sentences on where the discussion stood." },
      },
      required: ["title", "note"],
    },
  },
  {
    type: "function",
    name: "recall_topic",
    description:
      "Retrieve an earlier thread of discussion when the listener asks to go back to it. Pass 'previous' for the one before the current topic.",
    parameters: {
      type: "object",
      properties: { query: { type: "string" } },
      required: ["query"],
    },
  },
  {
    type: "function",
    name: "offer_choices",
    description:
      "Show two to four short replies the listener can tap instead of speaking. Call it every time you ask the listener a question, in the same turn as the question.",
    parameters: {
      type: "object",
      properties: {
        options: {
          type: "array",
          items: { type: "string" },
          description: "Very short replies, at most five words each, in the language you are speaking.",
        },
      },
      required: ["options"],
    },
  },
  {
    type: "function",
    name: "reset_reading",
    description:
      "Erase the saved place, progress and conversation for this book so it starts again from the very beginning. Call it when the listener asks to reset the memory, start the book over, or forget where they were. Afterwards read_passage with from=next starts at passage 1.",
    parameters: { type: "object", properties: {} },
  },
  {
    type: "function",
    name: "set_explanation_style",
    description:
      "Record a lasting preference when the listener explicitly asks for simpler or more advanced explanations, or asks you to use a particular language from now on.",
    parameters: {
      type: "object",
      properties: {
        level: { type: "string", enum: ["simple", "intermediate", "expert"] },
        language: { type: "string", description: "Language name in English, for example Telugu." },
      },
    },
  },
  {
    type: "function",
    name: "add_note",
    description:
      "Save a note in the student's notebook under the current lesson, when they say add this to my notes, note this, write this down or save this point. Write the note yourself: the point, rule, formula or answer just discussed, in one to three short sentences in the listener's language, or their own words if they dictated it. Then say in a few words that it is saved.",
    parameters: {
      type: "object",
      properties: {
        text: { type: "string", description: "The note to save." },
        type: { type: "string", enum: ["note", "important", "formula", "exam", "doubt"] },
      },
      required: ["text"],
    },
  },
  {
    type: "function",
    name: "go_to_page",
    description:
      "Open a page of the current lesson when the listener names a page number (go to page 6, explain page 3). Scrolls the book there and returns the passage on that page; teach it, then wait.",
    parameters: {
      type: "object",
      properties: { page: { type: "number", description: "Page number within the lesson, as shown under the book (Page 6 of 16)." } },
      required: ["page"],
    },
  },
  {
    type: "function",
    name: "app_action",
    description:
      "Do something in the app when the student asks: start a test (scope lesson = this lesson, learned = what they have learned so far, book = the whole book), a quiz, flashcards or revision of weak topics, open the notebook on a tab, close the open panel, switch the view, go to a lesson by number or the next or previous lesson, turn captions on or off, or search the book. Then say the returned message in a few words.",
    parameters: {
      type: "object",
      properties: {
        action: { type: "string", enum: ["test", "quiz", "flashcards", "revise", "open_notebook", "close_panel", "view", "lesson", "next_lesson", "previous_lesson", "captions", "search"] },
        scope: { type: "string", enum: ["lesson", "learned", "book"], description: "For test." },
        tab: { type: "string", enum: ["notes", "study", "doubts", "progress", "tests", "saved"], description: "For open_notebook." },
        view: { type: "string", enum: ["book", "text", "teach", "fullscreen"], description: "For view." },
        number: { type: "number", description: "For lesson: the lesson number as the student says it (lesson 3 is 3)." },
        on: { type: "boolean", description: "For captions: true to show, false to hide." },
        query: { type: "string", description: "For search: the words to look for." },
      },
      required: ["action"],
    },
  },
  {
    type: "function",
    name: "set_pace",
    description: "Change how fast you speak when the listener asks you to speak slower, faster or at normal speed. Then carry on at that pace.",
    parameters: {
      type: "object",
      properties: { pace: { type: "string", enum: ["slower", "normal", "faster"] } },
      required: ["pace"],
    },
  },
  {
    type: "function",
    name: "save_bookmark",
    description:
      "Save the line being read or discussed as a bookmark, when the listener asks to remember, save, mark or bookmark it. The app knows which line is current.",
    parameters: {
      type: "object",
      properties: {
        note: { type: "string", description: "Optional short note in the listener's words about why they saved it." },
      },
    },
  },
  {
    type: "function",
    name: "show_on_board",
    description:
      "Write on the whiteboard beside the page. Also call it before every question you ask the listener to check them, with the title Quick check and the question as a label line, so they see it is a quiz. Call it every time you explain something (key points as short text lines) and for every formula, chemical equation and worked example, before you speak. Not for plain reading aloud. The app checks each line and removes wrong ones, telling you which.",
    parameters: {
      type: "object",
      properties: {
        title: { type: "string", description: "Short title, for example Example 3 or Rusting of iron." },
        lines: {
          type: "array",
          description: "Two to ten short lines, one key point or step each, in teaching order. A maths problem must use this order: label with the question; math line with what is given; math line with the rule or formula; math line substituting the numbers; one math line per operation; the answer; a check line. Every step is a math line, never English sentences; explain each step in say and why. A reaction must use this order: chem word equation; chem skeletal equation (say it is unbalanced); a table line counting atoms (head Element, Reactants (LHS), Products (RHS); one row per element); then one chem line per fix showing the equation after that fix (say which atom was short and what number you put in front, reason in why); finally the balanced chem line. Between the equations use no text lines: the board shows equations step by step, and the explanation is spoken in say and noted in why. Give a why on every step that needs a reason. When the book shows its own steps (Step I, Step II…), follow the book's order and show the same intermediate equations it shows. Equations and formulas always go in chem or math lines, never as words in a text line.",
          items: {
            type: "object",
            properties: {
              kind: { type: "string", enum: ["math", "chem", "text", "label", "table"] },
              tex: { type: "string", description: "LaTeX for a math line, one step, for example 2x + 3 = 11." },
              chem: { type: "string", description: "Plain chemical equation for a chem line in English letters joined with + and ->, for example 3Fe + 4H2O -> Fe3O4 + 4H2 or Magnesium + Oxygen -> Magnesium oxide." },
              text: { type: "string", description: "Words for a text or label line, at most twelve words." },
              say: { type: "string", description: "Exactly what you will say aloud while this line appears, in the language you are speaking." },
              why: { type: "string", description: "One sentence on why this step is done, if it needs a reason." },
              table: {
                type: "object",
                description: "For a table line, for example an atom count: head is the column titles, rows the cells.",
                properties: {
                  head: { type: "array", items: { type: "string" } },
                  rows: { type: "array", items: { type: "array", items: { type: "string" } } },
                },
              },
            },
            required: ["kind", "say"],
          },
        },
      },
      required: ["title", "lines"],
    },
  },
];
