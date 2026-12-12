/**
 * The explorer (2026-12-09): draw your own chart. Any two measures across and
 * up, dots sized and coloured by what you choose, with a few questions ready
 * to start from. The choices live in the link, so a chart can be shared.
 */
import { useMemo } from 'react';
import type { Ranked } from '../model.ts';
import { Segmented } from '../ui/primitives.tsx';
import { ChartPlate } from './kit.tsx';
import type { Colour, Lines } from './MeasureScatter.tsx';
import { MeasureScatter, MeasureSelect, pairOf, togetherness } from './MeasureScatter.tsx';
import { measuresFor } from './measures.ts';
import type { Lens } from '../out.ts';
import { useMeasures } from './lens.ts';

interface Ex { x: string; y: string; z: string; c: Colour; l: Lines }
const LIVE: Ex = { x: 'sh', y: 'xgps', z: 'gls', c: 'top', l: 'med' };
const BOARD: Ex = { x: 'WGP', y: 'CE', z: 'none', c: 'top', l: 'med' };

const ASK: { q: string; live: boolean; ex: Ex }[] = [
  { q: 'Many shots, or good ones?', live: true, ex: LIVE },
  { q: 'Who beats their chances?', live: true, ex: { x: 'xg90', y: 'g90', z: 'min', c: 'fes', l: 'none' } },
  { q: 'Who buries the big ones?', live: true, ex: { x: 'bc', y: 'bcr', z: 'gls', c: 'top', l: 'med' } },
  { q: 'Does playing more help?', live: true, ex: { x: 'min', y: 'fes', z: 'gls', c: 'top', l: 'trend' } },
  { q: 'Accurate, or lucky?', live: true, ex: { x: 'sot', y: 'gmx', z: 'sh', c: 'fes', l: 'trend' } },
  { q: 'Beating chances, or taking them?', live: false, ex: BOARD },
  { q: 'Good positions, good finishing?', live: false, ex: { x: 'SSQ', y: 'CE', z: 'none', c: 'top', l: 'trend' } },
  { q: 'The big chances', live: false, ex: { x: 'SSQ', y: 'BCC', z: 'none', c: 'fes', l: 'med' } },
];

const pack = (e: Ex) => [e.x, e.y, e.z, e.c, e.l].join('.');
function unpack(s: string | null, live: boolean, L: Lens | null): Ex {
  const base = L ? L.base : live ? LIVE : BOARD;
  const [x, y, z, c, l] = (s ?? '').split('.');
  const has = (id?: string) => !!id && (L ? L.measures : measuresFor(live)).some((m) => m.id === id);
  return {
    x: has(x) ? x : base.x, y: has(y) ? y : base.y, z: z === 'none' || has(z) ? z : base.z,
    c: c === 'fes' || c === 'top' ? c : base.c, l: l === 'trend' || l === 'med' || l === 'none' ? l : base.l,
  };
}

export function Explore({ board, live, ex, setEx, selected, onSelect }: {
  board: readonly Ranked[]; live: boolean;
  ex: string | null; setEx: (s: string | null) => void;
  selected: string | null; onSelect: (k: string) => void;
}) {
  const { L, pick } = useMeasures(live);
  const e = useMemo(() => unpack(ex, live, L), [ex, live, L]);
  const set = (patch: Partial<Ex>) => setEx(pack({ ...e, ...patch }));
  const x = pick(e.x);
  const y = pick(e.y);
  const z = e.z === 'none' ? null : pick(e.z);
  const pair = pairOf(x, y);
  const rel = useMemo(() => togetherness(x, y, board), [x, y, board]);
  return (
    <ChartPlate id="c-explore" wide title={<>Draw your <em>own</em></>} minH={520}
      guide={x === y ? 'Pick two different measures to see how they go together.' : rel?.text}>
      {(w) => (
        <>
          <div className="asks" role="group" aria-label="Start from a question">
            {(L ? L.asks.map((a) => ({ q: a.q, live, ex: { x: a.x, y: a.y, z: 'none', c: 'top' as Colour, l: (a.l ?? 'med') as Lines } })) : ASK.filter((a) => a.live === live)).map((a) => (
              <button key={a.q} type="button" className="chip" aria-pressed={pack(a.ex) === pack(e)} onClick={() => setEx(pack(a.ex))}>{a.q}</button>
            ))}
          </div>
          <div className="cctl">
            <MeasureSelect id="ex-x" label="Across" value={x.id} live={live} onChange={(v) => set({ x: v })} />
            <button type="button" className="pill swap" onClick={() => set({ x: e.y, y: e.x })} aria-label="Swap the two axes" title="Swap the two axes">⇄</button>
            <MeasureSelect id="ex-y" label="Up" value={y.id} live={live} onChange={(v) => set({ y: v })} />
            {live && <MeasureSelect id="ex-z" label="Size" value={e.z} live={live} totalsOnly none="All the same" onChange={(v) => set({ z: v })} />}
            <Segmented label="Colour" value={e.c} onChange={(c) => set({ c })}
              options={[{ value: 'top', label: 'Top 10 in gold' }, { value: 'fes', label: L ? 'Shade by score' : 'Shade by FES' }]} />
            {!pair && (
              <Segmented label="Lines" value={e.l} onChange={(l) => set({ l })}
                options={[{ value: 'med', label: 'Medians' }, { value: 'trend', label: 'Trend' }, { value: 'none', label: 'No lines' }]} />
            )}
          </div>
          <MeasureScatter w={w} h={Math.max(340, Math.min(540, Math.round(w * 0.5)))} board={board} x={x} y={y} z={z}
            colour={e.c} lines={e.l} selected={selected} onSelect={onSelect} />
        </>
      )}
    </ChartPlate>
  );
}
