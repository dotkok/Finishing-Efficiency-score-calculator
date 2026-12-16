/**
 * Your own mix: what counts towards the overall score, and how much. Drag a
 * weight and the order answers; follow one player through it.
 */
import { useDeferredValue, useEffect, useMemo, useState } from 'react';
import type { Ranked } from '../model.ts';
import type { OutData } from '../out.ts';
import { LENSES, overall, rankOut } from '../out.ts';
import { ChartPlate, Measure } from '../charts/kit.tsx';
import { setHot } from '../charts/link.ts';
import { MiniStrip } from '../charts/MiniStrip.tsx';
import { RankShift } from '../charts/Shapes.tsx';
import { Picker } from '../ui/Picker.tsx';
import { FesBar, ord } from '../ui/primitives.tsx';

const NAMES = [...LENSES.filter((l) => l.i >= 0).map((l) => l.name), 'Team effect'];

export function Mix({ out, role, leagues, mins, onOpen, renderSwitch }: {
  out: OutData; role: number; leagues: string[]; mins: number; onOpen: (k: string) => void; renderSwitch: React.ReactNode;
}) {
  const R = out.roles[role];
  const base = useMemo(() => R.w.map((x) => Math.round(x * 100)), [R]);
  const [w, setW] = useState<number[]>(base);
  const [who, setWho] = useState<string | null>(null);
  useEffect(() => {
    setW(base);
    setWho(null);
  }, [base]);
  const dw = useDeferredValue(w);
  const board = useMemo(() => rankOut(out, { role, by: 'all', leagues, mins }), [out, role, leagues, mins]);
  const mixed = useMemo<Ranked[]>(() => {
    const some = dw.some((x) => x > 0);
    const s = overall(out.rows.filter((r) => r.role === role), some ? dw : base);
    return board.map((r) => ({ ...r, fes: s.get(r.key) ?? 5, all: s.get(r.key) ?? 5, sn: 'Overall' })).sort((a, b) => b.fes - a.fes).map((r, i) => ({ ...r, rank: i + 1 }));
  }, [out, role, board, dw, base]);
  const was = useMemo(() => new Map(board.map((r) => [r.key, r.rank])), [board]);
  const p = mixed.find((r) => r.key === who) ?? mixed[0] ?? null;
  const total = w.reduce((a, b) => a + b, 0) || 1;
  const same = w.every((x, i) => x === base[i]);
  const ticks = useMemo(() => mixed.map((r) => ({ key: r.key, name: r.name, sub: `${r.squad} · ${r.league}`, v: r.fes })), [mixed]);
  const shift = useMemo(() => mixed.slice(0, 15).map((r) => ({ key: r.key, name: r.name, a: r.rank, b: was.get(r.key) ?? 0 })), [mixed, was]);
  const presets: { name: string; w: number[] }[] = [
    { name: `${R.name}’ own`, w: base }, { name: 'All seven the same', w: [10, 10, 10, 10, 10, 10, 10, 0] },
    { name: 'Defending only', w: [50, 50, 0, 0, 0, 0, 0, 0] }, { name: 'On the ball only', w: [0, 0, 35, 35, 30, 0, 0, 0] }, { name: 'End product', w: [0, 0, 0, 30, 10, 30, 30, 0] },
  ];
  if (!p) return <p className="empty">No players match these filters.</p>;
  const d = (was.get(p.key) ?? p.rank) - p.rank;
  return (
    <>
    {/* the results stay beside the weights, and stop where this ends: the chart under them used to slide behind */}
    <div className="calc mix">
      <section className="plate pad" aria-label="What counts">
        {renderSwitch}
        <h2 className="ctitle">Your own <em>mix</em></h2>
        <p className="cguide">How much each score counts towards a {R.many.slice(0, -1)}’s overall. Drag one and the order answers.</p>
        <div className="namechips asks" role="group" aria-label="Start from">
          {presets.map((q) => <button key={q.name} type="button" className="chip" aria-pressed={q.w.every((x, i) => x === w[i])} onClick={() => setW(q.w)}>{q.name}</button>)}
        </div>
        <div className="mix-rows">
          {NAMES.map((n, i) => (
            <label key={n} className="mix-row">
              <span>{n}</span>
              <input type="range" className="scrub" min={0} max={80} value={w[i]} onChange={(e) => setW((o) => o.map((x, j) => (j === i ? Number(e.target.value) : x)))} />
              <span className="num">{Math.round((100 * w[i]) / total)}%</span>
            </label>
          ))}
        </div>
        {!same && <button type="button" className="pill" onClick={() => setW(base)}>Back to the {R.many}’ own</button>}
      </section>

      <section className="plate pad calc-out" aria-label="Result">
        <div className="calc-from"><Picker id="mix-p" label="Follow a player" board={mixed} value={p} onChange={setWho} /></div>
        <p className="calc-fes num" aria-live="polite">{p.fes.toFixed(1)}</p>
        <p className="rankline num">{ord(p.rank)} of {mixed.length}{d !== 0 && ` · ${Math.abs(d)} ${Math.abs(d) === 1 ? 'place' : 'places'} ${d > 0 ? 'up' : 'down'} on your mix`}</p>
        <Measure>{(mw) => <MiniStrip w={mw} ticks={ticks} f={(v) => v.toFixed(1)} label="Everyone on your mix" mark={p.fes} markLabel={p.name} dom={[0, 10]} onSelect={setWho} />}</Measure>
        <ol className="ladder">
          {mixed.slice(0, 10).map((r) => {
            const q = (was.get(r.key) ?? r.rank) - r.rank;
            return (
              <li key={r.key}>
                <button type="button" className={r.key === p.key ? 'me' : undefined} onClick={() => setWho(r.key)} onDoubleClick={() => onOpen(r.key)} onPointerEnter={() => setHot(r.key)} onPointerLeave={() => setHot(null)}>
                  <span className="num r">{r.rank}</span>
                  <span className="n">{r.name}{q !== 0 && <span className={`mv${q > 0 ? ' up' : ''}`}> {q > 0 ? '↑' : '↓'}{Math.abs(q)}</span>}</span>
                  <FesBar v={r.fes} dp={1} />
                </button>
              </li>
            );
          })}
        </ol>
        <button type="button" className="pill" onClick={() => onOpen(p.key)}>Open {p.name}</button>
      </section>
    </div>

      <div className="mix-shift">
        <ChartPlate id="c-mixshift" wide title={<>Change the mix, change the <em>order</em></>} guide={same ? 'Drag a weight: the lines show who it moves.' : 'Your top 15, and where the position’s own weights put them.'} minH={380}>
          {(cw) => <RankShift w={Math.min(cw, 820)} items={shift} aLabel="On your mix" bLabel="On its own" selected={p.key} onSelect={setWho} />}
        </ChartPlate>
      </div>
    </>
  );
}
