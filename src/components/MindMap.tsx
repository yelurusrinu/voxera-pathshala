import type { MapNode } from "@/lib/book/notes";

const W = 880;
const ROW = 56;
const GAP = 14;
const CENTER_W = 150;
const BRANCH_W = 140;
const LEAF_W = 164;
const BRANCH_X = 172;
const LEAF_X = 348;
const TONES = ["--violet", "--success", "--electric", "--warn", "--cite-ink", "--danger"];
const stroke = (tone: string) => ({ stroke: `var(${tone})` });

function wrap(text: string, perLine: number, maxLines = 3): string[] {
  const lines: string[] = [];
  let line = "";
  for (const word of text.split(/\s+/)) {
    if (line && (line + " " + word).length > perLine) {
      lines.push(line);
      line = word;
    } else line = line ? `${line} ${word}` : word;
  }
  if (line) lines.push(line);
  if (lines.length > maxLines) {
    lines.length = maxLines;
    lines[maxLines - 1] = `${lines[maxLines - 1].replace(/\s*\S*$/, "")}…`;
  }
  return lines;
}

function Label({ x, y, lines, size, weight = 400 }: { x: number; y: number; lines: string[]; size: number; weight?: number }) {
  const lh = size * 1.2;
  return (
    <text x={x} y={y - ((lines.length - 1) * lh) / 2} textAnchor="middle" dominantBaseline="middle" fontSize={size} fontWeight={weight} className="fill-ink">
      {lines.map((l, i) => (
        <tspan key={i} x={x} dy={i === 0 ? 0 : lh}>
          {l}
        </tspan>
      ))}
    </text>
  );
}

export function MindMap({ map }: { map: MapNode }) {
  const branches = map.children ?? [];
  const right = branches.slice(0, Math.ceil(branches.length / 2));
  const left = branches.slice(right.length);
  const rows = (b: MapNode) => Math.max(1, b.children?.length ?? 0);
  const sideHeight = (side: MapNode[]) => side.reduce((h, b) => h + rows(b) * ROW, 0) + GAP * Math.max(0, side.length - 1);
  const H = Math.max(sideHeight(right), sideHeight(left), 120) + 40;
  const cx = W / 2;
  const cy = H / 2;

  const side = (list: MapNode[], dir: 1 | -1, offset: number) => {
    let y = (H - sideHeight(list)) / 2;
    return list.map((b, bi) => {
      const tone = TONES[(bi + offset) % TONES.length];
      const h = rows(b) * ROW;
      const by = y + h / 2;
      const bx = cx + dir * BRANCH_X;
      const leaves = (b.children ?? []).map((leaf, li) => ({ leaf, y: y + li * ROW + ROW / 2 }));
      y += h + GAP;
      const bLines = wrap(b.label, 16, 2);
      return (
        <g key={`${dir}-${bi}`}>
          <path
            d={`M${cx + dir * (CENTER_W / 2)},${cy} C${cx + dir * 130},${cy} ${bx - dir * 110},${by} ${bx - dir * (BRANCH_W / 2)},${by}`}
            fill="none"
            strokeWidth={2.5}
            style={stroke(tone)}
            opacity={0.55}
          />
          {leaves.map(({ leaf, y: ly }, li) => {
            const lx = cx + dir * LEAF_X;
            const lines = wrap(leaf.label, 22);
            return (
              <g key={li}>
                <path
                  d={`M${bx + dir * (BRANCH_W / 2)},${by} C${bx + dir * 95},${by} ${lx - dir * 120},${ly} ${lx - dir * (LEAF_W / 2)},${ly}`}
                  fill="none"
                  strokeWidth={1.5}
                  style={stroke(tone)}
                  opacity={0.4}
                />
                <rect x={lx - LEAF_W / 2} y={ly - ROW / 2 + 5} width={LEAF_W} height={ROW - 10} rx={12} className="fill-surface stroke-line" />
                <Label x={lx} y={ly} lines={lines} size={13} />
              </g>
            );
          })}
          <rect
            x={bx - BRANCH_W / 2}
            y={by - 20}
            width={BRANCH_W}
            height={40}
            rx={20}
            strokeWidth={1.5}
            style={{ ...stroke(tone), fill: `color-mix(in srgb, var(${tone}) 14%, var(--surface))` }}
          />
          <Label x={bx} y={by} lines={bLines} size={14} weight={600} />
        </g>
      );
    });
  };

  return (
    <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={`Mind map: ${map.label}`} className="h-auto w-full">
      {side(right, 1, 0)}
      {side(left, -1, right.length)}
      <rect x={cx - CENTER_W / 2} y={cy - 34} width={CENTER_W} height={68} rx={22} className="fill-violet" />
      <text
        x={cx}
        y={cy}
        textAnchor="middle"
        dominantBaseline="middle"
        fontSize={17}
        fontWeight={600}
        className="fill-on-accent"
        style={{ fontFamily: "var(--font-display)" }}
      >
        {wrap(map.label, 16).map((l, i, all) => (
          <tspan key={i} x={cx} dy={i === 0 ? -((all.length - 1) * 19.2) / 2 : 19.2}>
            {l}
          </tspan>
        ))}
      </text>
    </svg>
  );
}

export function MindOutline({ map }: { map: MapNode }) {
  return (
    <div className="flex flex-col gap-3">
      <div className="font-display rounded-card bg-violet px-4 py-3.5 text-center text-xl font-semibold text-on-accent shadow-raise">{map.label}</div>
      <ul className="flex flex-col gap-3">
        {(map.children ?? []).map((b, i) => {
          const tone = `var(${TONES[i % TONES.length]})`;
          return (
            <li key={i} className="relative overflow-hidden rounded-card border border-line/70 bg-surface py-3.5 pl-5 pr-4 shadow-card">
              <span aria-hidden="true" className="absolute inset-y-0 left-0 w-1.5" style={{ background: tone }} />
              <div className="font-display text-lg font-semibold leading-snug text-ink">{b.label}</div>
              {b.children?.length ? (
                <ul className="mt-2 flex flex-col gap-1.5">
                  {b.children.map((c, j) => (
                    <li key={j} className="flex gap-2 text-base leading-snug text-ink">
                      <span aria-hidden="true" className="mt-2 size-2 shrink-0 rounded-full" style={{ background: tone }} />
                      <span>{c.label}</span>
                    </li>
                  ))}
                </ul>
              ) : null}
            </li>
          );
        })}
      </ul>
    </div>
  );
}
