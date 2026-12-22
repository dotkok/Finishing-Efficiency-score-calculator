/** Who a club leans on: its chances, the chances it sets up and its minutes, each a bar cut up by player, the largest first. */
import type { Lean, Part } from './club.ts';
import { ord } from './words.ts';
import { usePoint, walk } from './point.tsx';

export interface LeanRow { id: string; name: string; note: string; lean: Lean; /** How many players the figure counts. */ n: number; place: number; of: number; usual: number; f: (v: number) => string }
const pct = (v: number) => `${Math.round(100 * v)}%`;

export function Leans({ rows, onOpen }: { rows: readonly LeanRow[]; onOpen: (key: string) => void }) {
  const p = usePoint<Part & { row: LeanRow; at: number }>();
  return (
    <div className="lx-leans" ref={p.box}>
      {rows.map((r) => (
        <section key={r.id} aria-label={r.name}>
          <h4>{r.name}<small>{r.note}</small></h4>
          <p className="most"><b className="num">{pct(r.lean.top)}</b> <span>{r.n > 1 ? `with its ${r.n} most used` : <button type="button" className="link" onClick={() => onOpen(r.lean.parts[0].key)}>{r.lean.parts[0].name}</button>}</span></p>
          <div className="cut" role="group" aria-label={`${r.name}, by player`} onKeyDown={walk}>
            {r.lean.parts.map((q, i) => (
              <button key={q.key} type="button" data-mark tabIndex={i ? -1 : 0} className={i < r.n ? 'top' : undefined} style={{ flexGrow: q.share }}
                aria-label={`${q.name}, ${pct(q.share)}`} {...p.on(`${r.id}|${q.key}`, { ...q, row: r, at: i + 1 }, () => onOpen(q.key))} />
            ))}
          </div>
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
