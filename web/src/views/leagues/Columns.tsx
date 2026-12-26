/**
 * The best on one measure, a column to a league, or to a position inside one
 * league (Round R; the user's 2026-11-23 request). Every column is on the same
 * scale. Switching the measure re-sorts the columns with a FLIP (rows glide to
 * their new places; Full motion only).
 */
import { useLayoutEffect, useMemo, useRef } from 'react';
import type { Ranked } from '../../model.ts';
import { placeOf } from '../../model.ts';
import { readTier } from '../../theme/quality.ts';
import { Measure, median } from '../../charts/kit.tsx';
import { setHot } from '../../charts/link.ts';
import { MiniStrip } from '../../charts/MiniStrip.tsx';
import { Deck } from '../../spatial/components/Deck.tsx';

export type M = { id: string; label: string; get: (r: Ranked) => number; f: (v: number) => string };
export interface Column { id: string; title: string; hint: string; rows: Ranked[]; open: () => void; /** The middle of everyone these players are read against. */ also: number }

export function Columns({ cols, m, depth, unit, onOpen, deck, lit }: {
  cols: Column[]; m: M; depth: number; unit: string; onOpen: (key: string) => void;
  /** A card a column, one in front, where five one under another would be a long way down. */
  deck?: { how: 'pack' | 'row'; at: string; onAt: (id: string) => void; short: (id: string) => string; label: string };
  /** The columns are leagues, and light with the rest of the page. */
  lit?: boolean;
}) {
  const drawn = useMemo(() => cols.map((c) => {
    const has = c.rows.filter((r) => Number.isFinite(m.get(r)));
    return { ...c, med: median(has.map(m.get)), top: [...has].sort((a, b) => m.get(b) - m.get(a)).slice(0, depth), ticks: has.map((r) => ({ key: r.key, name: r.name, sub: r.squad, v: m.get(r) })) };
  }), [cols, m, depth]);
  const vals = drawn.flatMap((c) => c.ticks.map((t) => t.v));
  const hi = Math.max(...vals);
  const lo = Math.min(0, ...vals);

  const grid = useRef<HTMLDivElement>(null);
  const last = useRef(new Map<string, { left: number; top: number }>());
  useLayoutEffect(() => {
    const els = grid.current?.querySelectorAll<HTMLElement>('[data-flip]') ?? [];
    const next = new Map<string, { left: number; top: number }>();
    const animate = readTier() === 'full';
    els.forEach((el) => {
      const k = el.dataset.flip!;
      // from the top of its own list, wherever the page or the card has got to since
      const [r, own] = [el.getBoundingClientRect(), el.parentElement!.getBoundingClientRect()].map((b) => ({ left: b.left, top: b.top }));
      r.left -= own.left;
      r.top -= own.top;
      next.set(k, r);
      const was = last.current.get(k);
      if (animate && was && (was.top !== r.top || was.left !== r.left)) {
        el.animate([{ transform: `translate(${was.left - r.left}px, ${was.top - r.top}px)` }, { transform: 'none' }],
          { duration: 520, easing: 'cubic-bezier(0.22, 1, 0.36, 1)' });
      } else if (animate && !was) {
        // transform only: a stalled animation must never leave a row invisible
        el.animate([{ transform: 'translateY(8px)' }, { transform: 'none' }], { duration: 360, easing: 'ease-out' });
      }
    });
    last.current = next;
  }, [m.id, cols, depth]);

  const w = (v: number) => `${Math.max(2, ((v - lo) / (hi - lo || 1)) * 100)}%`;
  const body = (c: (typeof drawn)[number]) => (
        <>
          <header>
            <h3 className="lx-h"><button type="button" onClick={c.open} title={c.hint}>{c.title}</button></h3>
            <p className="kicker num">{c.ticks.length ? `${c.rows.length} players · median ${m.f(c.med)}` : 'Nobody on these filters'}</p>
            {c.ticks.length > 0 && <Measure>{(sw) => <MiniStrip w={sw} ticks={c.ticks} f={m.f} label={`${c.title}, ${m.label}`} dom={[lo, hi]} also={c.also} onSelect={onOpen} />}</Measure>}
          </header>
          <ol>
            {c.top.map((r, k) => (
              <li key={r.key} data-flip={`${c.id}:${r.key}`}>
                <button type="button" onClick={() => onOpen(r.key)} className={r.rank <= 10 ? 'top10' : undefined}
                  onPointerEnter={(e) => { if (e.pointerType !== 'touch') setHot(r.key); }} onPointerLeave={() => setHot(null)}>
                  <span className="num k">{k + 1}</span>
                  <span className="who"><span className="name">{r.name}</span>
                    <span className="club"><span className="num" title={r.mix ? `Place among their own position, across every ${unit}` : `Rank across every ${unit}`}>#{placeOf(r)}</span> · {r.squad}</span></span>
                  <span className="val num">{m.f(m.get(r))}</span>
                  <span className="track" aria-hidden="true"><span style={{ width: w(m.get(r)) }} />
                    <i className="med" style={{ left: w(c.med) }} /></span>
                </button>
              </li>
            ))}
          </ol>
        </>
  );
  const says = (c: Column) => `${c.title}, top ${depth} by ${m.label}`;
  return deck ? (
    <div ref={grid}>
      <Deck label={deck.label} look={deck.how} at={deck.at} onAt={deck.onAt} cards={drawn.map((c) => ({
        id: c.id, name: c.title, short: deck.short(c.id), figure: c.top[0] && `top ${m.f(m.get(c.top[0]))}`,
        body: <section className="lg-col" aria-label={says(c)}>{body(c)}</section>,
      }))} />
    </div>
  ) : (
    <div className="lg-grid" ref={grid}>
      {drawn.map((c, i) => <section key={c.id} className="plate pad lg-col" data-lg={lit ? i : undefined} aria-label={says(c)}>{body(c)}</section>)}
    </div>
  );
}
