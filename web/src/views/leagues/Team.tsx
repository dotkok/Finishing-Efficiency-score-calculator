/** A club's players where they play: a disc a player at their average place, its size their minutes, its gold how high they stand in their position. */
import type { Ranked } from '../../model.ts';
import { placeOf } from '../../model.ts';
import { say } from '../../ui/primitives.tsx';
import { Field, fieldH } from '../../charts/field.tsx';
import type { Disc } from './club.ts';
import { apart } from './club.ts';
import { usePoint, walk } from './point.tsx';

/** What a pitch has room to say: the family name, with what belongs to it. */
export const last = (name: string) => { const p = name.split(' '); return p.length > 1 ? p.slice(1).join(' ') : name; };
const cut = (s: string) => (s.length > 13 ? `${s.split(' ').pop()!.slice(0, 13)}` : s);
interface On extends Disc { r0: Ranked }
/** How gold: nothing below the middle of their position, all of it at the top. */
export const goldOf = (pct: number) => Math.round(Math.max(0, Math.min(1, (pct - 40) / 58)) * 100);

/** Half the height a name takes under its disc. */
const NAME = 7;
export function Team({ w, rows, hot, setHot, onOpen, name }: {
  w: number; rows: readonly Ranked[]; hot: string | null; setHot: (k: string | null) => void; onOpen: (key: string) => void; name: string;
}) {
  const p = usePoint<Ranked>();
  // on a phone the pitch stands up, so eleven names have somewhere to go
  const tall = w < 520;
  const L = tall ? Math.round((w * 105) / 68) : w;
  const [W, H] = tall ? [w, L] : [w, fieldH(w)];
  const big = Math.max(...rows.map((r) => r.o!.c.min));
  const R = tall ? 17 : Math.min(26, w / 32);
  const at = apart<On>(rows.map((r) => {
    const [x, y] = [r.o!.c.ax / 100, r.o!.c.ay / 100];
    // a name is part of its disc here, so two are parted far enough to read both
    return { r0: r, r: Math.max(8, R * Math.sqrt(r.o!.c.min / big)) + NAME, x: tall ? (1 - y) * W : x * W, y: (tall ? (1 - x) * H : (1 - y) * H) + NAME };
  }), W, H, 1).map((d) => ({ ...d, r: d.r - NAME, y: d.y - NAME })).sort((a, b) => b.r - a.r);
  return (
    <div className="lx-team" ref={p.box}>
      <svg width={W} height={H} role="group" aria-label={`${name}’s players at their average places, attacking ${tall ? 'up the page' : 'to the right'}`} onKeyDown={walk}>
        <g transform={tall ? `translate(0 ${H}) rotate(-90)` : undefined}><Field w={L} /></g>
        {at.map((d, i) => {
          const g = goldOf(d.r0.pct);
          const m = p.on(d.r0.key, d.r0, () => onOpen(d.r0.key));
          return (
            <g key={d.r0.key} data-mark role="button" tabIndex={i ? -1 : 0} className={`pl${hot === d.r0.key ? ' hot' : ''}`} transform={`translate(${d.x.toFixed(1)} ${d.y.toFixed(1)})`} {...m}
              onPointerEnter={(e) => { m.onPointerEnter(e); setHot(d.r0.key); }} onPointerLeave={(e) => { m.onPointerLeave(e); setHot(null); }}
              aria-label={`${d.r0.name}, ${placeOf(d.r0)}, ${Math.round(d.r0.o!.c.min)} minutes`}>
              <circle r={d.r} style={{ fill: `color-mix(in srgb, var(--gold) ${g}%, var(--paper-2))` }} />
            </g>
          );
        })}
        {/* the names over every disc, so none is covered */}
        {at.map((d) => <text key={d.r0.key} className={hot === d.r0.key ? 'hot' : undefined} x={d.x} y={d.y + d.r + 12} textAnchor="middle" aria-hidden="true">{cut(last(d.r0.name))}</text>)}
      </svg>
      {p.tip((r) => (
        <>
          <p className="tip-name">{r.name}</p>
          <p className="tip-sub">#{placeOf(r)} of {r.of} · {Math.round(r.o!.c.min).toLocaleString('en-GB')} minutes</p>
          <p className="tip-nums num">{r.sn ?? 'Score'} {say(r)}</p>
        </>
      ))}
    </div>
  );
}
