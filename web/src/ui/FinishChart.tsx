/**
 * The board's chart (Round R): goals against xG, with the line where they
 * are equal. A point above it scored more than its chances were worth.
 * 2015/16 (no totals may be published) opens on conversion against goal
 * overperformance instead.
 * Restraint (dataviz): every point is ink; the top 10 by FES are gold; the
 * selected player is ringed and named. League is in the tooltip and the
 * table, not in colour, so the chart never turns into confetti.
 *
 * 2026-12-09: either axis can be any measure, and the points answer to the
 * table beside them (and it to them): see charts/Scatter.tsx and link.ts.
 */
import { useMemo, useState } from 'react';
import type { Ranked } from '../model.ts';
import { Measure as Measured } from '../charts/kit.tsx';
import { MeasureScatter, MeasureSelect, togetherness } from '../charts/MeasureScatter.tsx';
import { measure } from '../charts/measures.ts';

export function FinishChart({ board, selected, onSelect }: {
  board: readonly Ranked[];
  selected: string | null;
  onSelect: (key: string) => void;
}) {
  const live = board.some((r) => r.totals);
  const [ax, setAx] = useState<{ x: string; y: string }>({ x: '', y: '' });
  const x = measure(ax.x, live, live ? 'xg' : 'CE');
  const y = measure(ax.y, live, live ? 'gls' : 'WGP');
  const z = useMemo(() => (live ? measure('sh', true) : null), [live]);
  const rel = useMemo(() => togetherness(x, y, board), [x, y, board]);
  return (
    <>
      <div className="cctl">
        <MeasureSelect id="ov-x" label="Across" value={x.id} live={live} onChange={(v) => setAx({ x: v, y: y.id })} />
        <MeasureSelect id="ov-y" label="Up" value={y.id} live={live} onChange={(v) => setAx({ x: x.id, y: v })} />
      </div>
      <Measured className="cbody">
        {(w) => (
          <MeasureScatter w={w} h={Math.max(280, Math.min(460, Math.round(w * 0.72)))} board={board} x={x} y={y} z={z}
            colour="top" lines="trend" selected={selected} onSelect={onSelect} />
        )}
      </Measured>
      {rel && x !== y && <p className="hint">{rel.text}</p>}
    </>
  );
}
