/**
 * A scatter of any two measures (2026-12-09): the board's chart and the
 * explorer in Charts. Pick what runs across and up, what the dots' size and
 * colour mean, and which lines help read it. Two measures in the same unit
 * (goals against xG) share one scale and get the line where they are equal;
 * any other pair gets its trend or its medians.
 */
import { useMemo } from 'react';
import { scaleLinear, scaleSqrt } from 'd3';
import type { Ranked } from '../model.ts';
import { goldRamp, linreg, median } from './kit.tsx';
import type { Measure } from './measures.ts';
import { domainOf } from './measures.ts';
import { useMeasures } from './lens.ts';
import { sayName, topTen } from '../ui/primitives.tsx';
import type { RefLine, SP } from './Scatter.tsx';
import { Scatter } from './Scatter.tsx';

/** Same unit, so "equal" means something: [across, up, the line's name]. */
const PAIRS: [string, string, string][] = [['xg', 'gls', 'goals = xG'], ['xg90', 'g90', 'goals = xG'], ['xa', 'a', 'assists = xA']];
export const pairOf = (x: Measure, y: Measure) => PAIRS.find(([a, b]) => a === x.id && b === y.id) ?? null;

export type Colour = 'top' | 'fes';
export type Lines = 'trend' | 'med' | 'none';

/** How two measures move together, in a sentence. */
export function togetherness(x: Measure, y: Measure, board: readonly Ranked[]): { r2: number; text: string } | null {
  const rows = board.filter((r) => Number.isFinite(x.get(r)) && Number.isFinite(y.get(r)));
  const fit = linreg(rows.map(x.get), rows.map(y.get));
  if (!fit) return null;
  const how = fit.r2 < 0.1 ? 'barely move together' : fit.r2 < 0.3 ? 'move together a little' : fit.r2 < 0.6 ? 'move together' : 'move closely together';
  return { r2: fit.r2, text: `${x.short} and ${y.short === 'FES' ? 'FES' : y.short.charAt(0).toLowerCase() + y.short.slice(1)} ${how}${fit.r2 >= 0.1 && fit.slope < 0 ? ', in opposite directions' : ''} (R² ${fit.r2.toFixed(2)}).` };
}

export function MeasureScatter({ w, h, board, x, y, z, colour, lines, selected, onSelect }: {
  w: number; h?: number; board: readonly Ranked[];
  x: Measure; y: Measure; z: Measure | null; colour: Colour; lines: Lines;
  selected: string | null; onSelect: (k: string) => void;
}) {
  const pair = pairOf(x, y);
  const { pts, xDom, yDom } = useMemo(() => {
    const rows = board.filter((r) => Number.isFinite(x.get(r)) && Number.isFinite(y.get(r)));
    // a share nobody has under 60% of reads better without the empty part below it
    const tight = (m: Measure): [number, number] => {
      const v = rows.map((r) => m.get(r));
      const [lo, hi] = [Math.min(...v), Math.max(...v)];
      return !m.dom && lo > 0.4 * hi ? scaleLinear().domain([lo, hi]).nice(6).domain() as [number, number] : domainOf(m, rows);
    };
    let xDom = tight(x);
    let yDom = tight(y);
    if (pairOf(x, y)) {
      const top = Math.max(xDom[1], yDom[1]);
      xDom = [0, top];
      yDom = [0, top];
    }
    const s = z ? scaleSqrt().domain([0, Math.max(1e-9, ...rows.map((r) => z.get(r) || 0))]).range([2.2, Math.max(6, Math.min(9, w / 62))]) : null;
    const pts: SP[] = rows.map((r) => ({
      d: r, x: x.get(r), y: y.get(r), r: s ? s(Math.max(0, z!.get(r) || 0)) : 3.4,
      fill: colour === 'fes' ? goldRamp(r.fes / 10) : undefined, top: colour === 'top' && r.rank <= 10,
    }));
    return { pts, xDom, yDom };
  }, [board, x, y, z, colour, w]);
  const top5 = useMemo(() => new Set((board[0]?.mix ? board.slice(0, 5) : board.filter((r) => r.rank <= 5)).map((r) => r.key)), [board]);
  const refs = useMemo<RefLine[]>(() => {
    if (pair) return [{ x1: 0, y1: 0, x2: xDom[1], y2: yDom[1], cls: 'parity', label: pair[2] }];
    if (lines !== 'trend') return [];
    const fit = linreg(pts.map((p) => p.x), pts.map((p) => p.y));
    return fit ? [{ x1: xDom[0], y1: fit.intercept + fit.slope * xDom[0], x2: xDom[1], y2: fit.intercept + fit.slope * xDom[1], cls: 'fit', label: 'trend' }] : [];
  }, [pair?.[2], lines, pts, xDom, yDom]); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <Scatter w={w} h={h} pts={pts} xDom={xDom} yDom={yDom} xTitle={x.short} yTitle={y.short}
      xFmt={x.ax} yFmt={y.ax} xVal={x.f} yVal={y.f} lines={refs}
      quads={!pair && lines === 'med' ? { x: median(pts.map((p) => p.x)), y: median(pts.map((p) => p.y)), names: ['', '', '', ''] } : undefined}
      labelKeys={top5} selected={selected} onSelect={onSelect}
      tip={(r) => `${x.f(x.get(r))} ${x.short} · ${y.f(y.get(r))} ${y.short}`}
      aria={`${y.label} against ${x.label} for ${pts.length} players.`}
      legend={(
        <>
          {colour === 'top'
            ? <><span><i className="k-top" />{topTen(board)} by {board[0] ? sayName(board[0]) : 'FES'}</span><span><i className="k-pt" />Others</span></>
            : <span className="ramp"><i style={{ background: goldRamp(0) }} /><i style={{ background: goldRamp(0.5) }} /><i style={{ background: goldRamp(1) }} />{board[0] ? sayName(board[0]) : 'FES'}, low to high</span>}
          {z && <span>Size = {z.short}</span>}
          {pair && <span><i className="k-line" />{pair[2]}</span>}
          {!pair && lines === 'med' && <span><i className="k-line" />Medians</span>}
        </>
      )} />
  );
}

/** The menu of measures, the score's own numbers apart from the season's. */
export function MeasureSelect({ id, label, value, live, onChange, none, totalsOnly }: {
  id: string; label: string; value: string; live: boolean; onChange: (id: string) => void;
  /** An extra first choice: no measure at all. */
  none?: string;
  /** Sizes: only counts, which start at zero. */
  totalsOnly?: boolean;
}) {
  const { L, all: ms } = useMeasures(live);
  const season = ms.filter((m) => m.totals && (!totalsOnly || ['gls', 'xg', 'sh', 'min', 'bc'].includes(m.id)));
  const score = totalsOnly ? [] : ms.filter((m) => !m.totals);
  const opt = (m: Measure) => <option key={m.id} value={m.id}>{m.label}</option>;
  return (
    <label className="mpick" htmlFor={id}>
      <span className="f-label">{label}</span>
      <select id={id} className="input" value={value} onChange={(e) => onChange(e.target.value)}>
        {none && <option value="none">{none}</option>}
        {L && !totalsOnly ? L.groups.map((g) => <optgroup key={g.name} label={g.name}>{g.ms.map(opt)}</optgroup>) : season.length > 0 && score.length > 0 ? (
          <>
            <optgroup label="The season">{season.map(opt)}</optgroup>
            <optgroup label="The score">{score.map(opt)}</optgroup>
          </>
        ) : [...season, ...score].map(opt)}
      </select>
    </label>
  );
}
