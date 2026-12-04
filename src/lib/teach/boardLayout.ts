export const PAGE_MIN = 140;
export const BOARD_LINE = 48;
export const BOARD_HEAD = 56;
export const BOARD_MIN = BOARD_HEAD + 3 * BOARD_LINE;

export interface BoardLayout {
  direction: "row" | "column";
  pagePct: number;
  compact: boolean;
}

function fitColumn(height: number, pct: number, pageMin = PAGE_MIN): number {
  if (height <= 0) return pct;
  const page = (height * pct) / 100;
  const max = Math.max(pageMin, height - BOARD_MIN);
  const fitted = Math.min(Math.max(page, pageMin), max);
  return fitted === page ? pct : Math.min(100, Math.ceil((fitted / height) * 10000) / 100);
}

export function chooseBoardLayout(stage: { width: number; height: number }, boardBig = false): BoardLayout {
  const { width, height } = stage;
  if (height > 0 && height < 520 && width > height) return { direction: "row", pagePct: 50, compact: true };
  if (width >= 1000) return { direction: "row", pagePct: boardBig ? 45 : 55, compact: false };
  if (width >= 640)
    return height > width
      ? { direction: "column", pagePct: fitColumn(height, boardBig ? 35 : 45), compact: false }
      : { direction: "row", pagePct: boardBig ? 40 : 50, compact: false };
  return { direction: "column", pagePct: boardBig ? 15 : fitColumn(height, 40), compact: true };
}

export function stageMinHeight(boardOpen: boolean, direction: BoardLayout["direction"]): number {
  return boardOpen && direction === "column" ? PAGE_MIN + BOARD_MIN : PAGE_MIN;
}

export function collapseSidebarFor(viewportWidth: number): boolean {
  return viewportWidth >= 1024 && viewportWidth < 1440;
}

export function showSidebar(viewportWidth: number, open: { boardOpen: boolean; chatOpen: boolean; teachOpen: boolean }): boolean {
  if (!collapseSidebarFor(viewportWidth)) return true;
  return !(open.boardOpen || open.chatOpen || open.teachOpen);
}

export interface Chrome {
  compactHeader: boolean;
  hidePageBar: boolean;
  compactDock: boolean;
  chips: boolean;
}

export function chromeFor(viewport: { width: number; height: number }, boardOpen: boolean): Chrome {
  const compact = viewport.height < 500 || (boardOpen && (viewport.width < 640 || viewport.height < 720));
  return { compactHeader: compact, hidePageBar: compact && boardOpen, compactDock: compact, chips: !compact };
}

export function compactHeaderSlots(viewportWidth: number): { teachInRow: boolean; title: boolean } {
  return { teachInRow: viewportWidth >= 520, title: viewportWidth >= 600 };
}

// Must equal paginate()'s floor (HEADING_LINES + MIN_SPLIT_LINES + 1); a test checks it.
export const TEXT_MIN_LINES = 9;
export const TEXT_MIN_SCALE = 0.75;

export function textPageFit(m: { room: number; lineHeight: number; scale: number; trim?: number }): { lines: number; scale: number } {
  const trim = m.trim ?? 0;
  const fits = (s: number) => Math.floor(m.room / (m.lineHeight * s)) - trim;
  if (m.room <= 0 || fits(m.scale) >= TEXT_MIN_LINES) return { lines: Math.max(TEXT_MIN_LINES, fits(m.scale)), scale: m.scale };
  const scale = Math.max(TEXT_MIN_SCALE, Math.min(m.scale, (m.room / ((TEXT_MIN_LINES + trim) * m.lineHeight)) * 0.999));
  return { lines: Math.max(TEXT_MIN_LINES, fits(scale)), scale };
}

export function layoutIssues(m: { viewport: number; docWidth: number; rootWidth: number; rootClient?: number; stage: number | null }): string[] {
  const issues: string[] = [];
  if (m.docWidth > m.viewport) issues.push(`document is ${m.docWidth}px wide in a ${m.viewport}px window`);
  const room = m.rootClient ?? m.viewport;
  if (m.rootWidth > room) issues.push(`reader content is ${m.rootWidth}px wide in ${room}px`);
  if (m.stage !== null && m.stage < PAGE_MIN) issues.push(`page area is ${m.stage}px tall (minimum ${PAGE_MIN})`);
  return issues;
}
