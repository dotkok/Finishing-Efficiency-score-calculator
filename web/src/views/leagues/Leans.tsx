/** Who a club leans on: its chances, the chances it sets up and its minutes, each a bar cut up by player, the largest first. */
import type { Lean, Part } from './club.ts';
import { easeHot, setHot, useHot } from '../../charts/link.ts';
import { Measure } from '../../charts/kit.tsx';
import { ord } from './words.ts';
import { usePoint, walk } from './point.tsx';

export interface LeanRow { id: string; name: string; note: string; lean: Lean; /** How many players the figure counts. */ n: number; place: number; of: number; usual: number; f: (v: number) => string }
const last = (name: string) => { const p = name.split(' '); return p.length > 1 ? p.slice(1).join(' ') : name; };
/** The club's share is written over each bar. */
const UNDER = { sides: ['below', 'above'] } as const;
const pct = (v: number) => `${Math.round(100 * v)}%`;

export function Leans({ rows, onOpen }: { rows: readonly LeanRow[]; onOpen: (key: string) => void }) {
  const p = usePoint<Part & { row: LeanRow; at: number }>(UNDER);
  const hot = useHot();
  return (
    <div className={`lx-leans${hot && rows.some((r) => r.lean.parts.some((q) => q.key === hot)) ? ' lit' : ''}`} ref={p.box}>
      {rows.map((r) => (
        <section key={r.id} aria-label={r.name}>
          <h4>{r.name}<small>{r.note}</small></h4>
          <p className="most"><b className="num">{pct(r.lean.top)}</b> <span>{r.n > 1 ? `with its ${r.n} most used` : <button type="button" className="link" onClick={() => onOpen(r.lean.parts[0].key)}>{r.lean.parts[0].name}</button>}</span></p>
          <Measure>{(w) => (
            <div className="cut" role="group" aria-label={`${r.name}, by player`} onKeyDown={walk}>
              {r.lean.parts.map((q, i) => {
                const m = p.on(`${r.id}|${q.key}`, { ...q, row: r, at: i + 1 }, () => onOpen(q.key));
                return (
                  <button key={q.key} type="button" data-mark tabIndex={i ? -1 : 0} className={`${i < r.n ? 'top' : ''}${hot === q.key ? ' hot' : ''}`.trim() || undefined} style={{ flexGrow: q.share }}
                    aria-label={`${q.name}, ${pct(q.share)}`} {...m} onPointerEnter={(e) => { m.onPointerEnter(e); setHot(q.key); }} onPointerLeave={(e) => { m.onPointerLeave(e); easeHot(); }}
                    onFocus={(e) => { m.onFocus(e); setHot(q.key); }} onBlur={() => { m.onBlur(); setHot(null); }}>
                    {q.share * w > last(q.name).length * 7 + 14 && <span aria-hidden="true">{last(q.name)}</span>}
                  </button>
                );
              })}
            </div>
          )}</Measure>
          <p className="hint">{r.place === 1 ? 'The most' : r.place === r.of ? 'The least' : r.place <= r.of / 2 ? `${ord(r.place)} most` : `${ord(r.of - r.place + 1)} least`} of {r.of} clubs; the middle one has {pct(r.usual)}.
            {r.n === 1 && r.lean.parts.length > 2 && ` Then ${r.lean.parts.slice(1, 3).map((q) => `${q.name} ${pct(q.share)}`).join(' and ')}.`}</p>
        </section>
      ))}
      {p.tip((q) => (
        <>
          <p className="tip-name">{q.name}</p>
          <p className="tip-sub">{ord(q.at)} of {q.row.lean.parts.length} at the club</p>
          <p className="tip-nums num">{q.row.f(q.v)} · {pct(q.share)}</p>
        </>
      ))}
    </div>
  );
}
