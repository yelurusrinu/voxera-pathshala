"use client";

import { atomTable } from "@/lib/teach/chem";

export function ChalkTable({ head, rows, note }: { head: string[]; rows: string[][]; note?: { ok: boolean; text: string } }) {
  return (
    <div className="mt-3 max-w-full overflow-x-auto">
      <table className="wb-table w-full border-collapse text-lg">
        <thead>
          <tr>
            {head.map((h, i) => (
              <th key={i} scope="col" className="border-b border-[var(--wb-chalk-dim)] px-3 py-2 text-left text-sm font-semibold uppercase tracking-wide text-[var(--wb-chalk-dim)]">
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((r, ri) => (
            <tr key={ri}>
              {r.map((c, ci) => (
                <td key={ci} className="wb-cell border-b border-white/10 px-3 py-2 tabular-nums" style={{ animationDelay: `${(ri * r.length + ci) * 110}ms` }}>
                  {c}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
      {note && (
        <p className={`wb-cell mt-2 text-base font-medium ${note.ok ? "text-[var(--wb-good)]" : "text-[var(--wb-warn)]"}`} style={{ animationDelay: `${rows.length * (rows[0]?.length ?? 1) * 110}ms` }}>
          {note.text}
        </p>
      )}
    </div>
  );
}

export function AtomTable({ chem }: { chem: string }) {
  const t = atomTable(chem);
  if (!t) return null;
  return (
    <ChalkTable
      head={["Atom", "Before", "After"]}
      rows={t.rows.map((r) => [r.element, String(r.left), String(r.right)])}
      note={t.balanced ? { ok: true, text: "Same on both sides, so it is balanced." } : { ok: false, text: "Not the same on both sides yet." }}
    />
  );
}
