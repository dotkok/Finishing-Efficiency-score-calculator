/**
 * Everyone on one line (2026-12-09): a tick per player along a single
 * measure, the median taller, the one in question a gold dot. Point at a tick
 * to name it, press it to open that player. The profile, the leagues and the
 * calculator each use it to answer "where is that, among everybody?".
 */
import { useMemo, useState } from 'react';
import { scaleLinear } from 'd3';
import { median, Tip } from './kit.tsx';
import { setHot, useHot } from './link.ts';

export interface Tick { key: string; name: string; sub: string; v: number }

export function MiniStrip({ w, ticks, f, label, mark, markLabel, dom, onSelect, also }: {
  w: number;
  ticks: readonly Tick[];
  /** A value, read out. */
  f: (v: number) => string;
  label: string;
  /** Where the gold dot goes. */
  mark?: number | null;
  markLabel?: string;
  /** A shared scale, so several strips can be read together. */
  dom?: [number, number];
  onSelect?: (key: string) => void;
  /** A second reference: the middle of everyone, where the ticks are one league. */
  also?: number;
}) {
  const H = 30;
  const x = useMemo(() => {
    const vals = ticks.map((t) => t.v);
    return scaleLinear().domain(dom ?? [Math.min(0, ...vals), Math.max(0.01, ...vals)]).range([6, Math.max(20, w - 6)]).clamp(true);
  }, [ticks, dom?.[0], dom?.[1], w]); // eslint-disable-line react-hooks/exhaustive-deps
  const path = useMemo(() => ticks.map((t) => `M ${x(t.v).toFixed(1)} 9 v 12`).join(' '), [ticks, x]);
  const med = useMemo(() => median(ticks.map((t) => t.v)), [ticks]);
  const hot = useHot();
  const [mine, setMine] = useState(false);
  const h = hot ? ticks.find((t) => t.key === hot) : undefined;
  const near = (e: React.PointerEvent | React.MouseEvent) => {
    const px = e.clientX - (e.currentTarget as SVGElement).getBoundingClientRect().left;
    let best: Tick | undefined;
    for (const t of ticks) if (!best || Math.abs(x(t.v) - px) < Math.abs(x(best.v) - px)) best = t;
    return best;
  };
  const look = (e: React.PointerEvent) => {
    setMine(true);
    setHot(near(e)?.key ?? null);
  };
  return (
    <div className="ministrip">
      <svg width={w} height={H} role="img" className={onSelect ? 'opens' : undefined}
        aria-label={`${label}: ${ticks.length} players, the middle ${f(med)}${mark !== null && mark !== undefined ? `; ${markLabel ?? 'this one'} ${f(mark)}` : ''}.`}
        onPointerMove={look} onPointerDown={look} onPointerLeave={() => { setMine(false); setHot(null); }}
        onClick={onSelect ? (e) => { const t = near(e); if (t) onSelect(t.key); } : undefined}>
        <line className="base" x1={6} x2={w - 6} y1={15} y2={15} />
        <path className="ticks" d={path} />
        {Number.isFinite(med) && <line className="med" x1={x(med)} x2={x(med)} y1={4} y2={26} />}
        {also !== undefined && Number.isFinite(also) && <line className="also" x1={x(also)} x2={x(also)} y1={2} y2={28} />}
        {mark !== null && mark !== undefined && Number.isFinite(mark) && <circle className="a" cx={x(mark)} cy={15} r={6.5} />}
        {h && <circle className="hot" cx={x(h.v)} cy={15} r={5} />}
      </svg>
      {h && mine && (
        <Tip x={x(h.v)} y={46} w={w}>
          <p className="tip-name">{h.name}</p>
          <p className="tip-sub">{h.sub}</p>
          <p className="tip-nums num">{f(h.v)} · {ticks.filter((t) => t.v > h.v).length + 1} of {ticks.length}</p>
        </Tip>
      )}
    </div>
  );
}
