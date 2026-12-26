/**
 * Two clubs, side by side: their seven scores as two lines, and who stands for
 * each of them in every position, which opens into the two players and their
 * numbers. The first club is gold and on the left, the second ink and on the
 * right, as on Compare. A score pressed on the lines is what the players are
 * chosen by. A club comes here by the + on its row (Clubs.tsx), or by name.
 */
import type { CSSProperties, ReactNode } from 'react';
import { useLayoutEffect, useRef, useState, useSyncExternalStore } from 'react';
import type { Ranked } from '../../model.ts';
import type { Game, OutData } from '../../out.ts';
import { ALL, dayOf, SKILLS } from '../../out.ts';
import { useFollow } from '../../spatial/components/useFollow.ts';
import { MS, play } from '../../spatial/core/motion.ts';
import { ClubPick } from './ClubPick.tsx';
import { signed2 } from './Even.tsx';
import type { End, Ends } from './ends.ts';
import type { Club } from './figures.ts';
import type { OfPlayer } from './made.ts';
import { goesBy } from './made.ts';
import { many } from './MadeOf.tsx';
import { Roll } from './Roll.tsx';
import type { Standing } from './table.ts';
import { standingOf } from './Table.tsx';
import type { Pair } from './two.ts';
import { ahead, inRole, metIn, spanOf } from './two.ts';
import { ord } from './words.ts';
import './two.css';

const n1 = (v: number | null | undefined) => (typeof v === 'number' && Number.isFinite(v) ? v.toFixed(1) : '—');
const SIDES = [0, 1] as const;
const low = (s: string) => s.toLowerCase();

/** Seven scores of two clubs. Each of the seven can be pressed. */
function Lines({ w, two, span, on, pick }: { w: number; two: readonly [Club, Club]; span: readonly [number, number]; /** The score chosen, by where it is in SKILLS. */ on: number | null; pick: (k: number | null) => void }) {
  const small = w < 560;
  const [H, top, foot] = small ? [204, 30, 52] : [212, 30, 42];
  const step = w / SKILLS.length;
  const x = (k: number) => (k + 0.5) * step;
  const y = (v: number) => H - foot - 14 - ((v - span[0]) / (span[1] - span[0] || 1)) * (H - foot - 14 - top);
  const vals = two.map((c) => SKILLS.map((l) => c.s[l.i]));
  // one that is not known lies at the foot of its line, and is not drawn
  const ys = vals.map((s) => s.map((v) => (Number.isFinite(v) ? y(v) : H - foot)));
  const box = useRef<SVGSVGElement>(null);
  useFollow(ys.flat(), (now) => {
    const el = box.current;
    if (!el) return;
    for (const i of SIDES) {
      const mine = now.slice(i * SKILLS.length, (i + 1) * SKILLS.length);
      const other = now.slice((1 - i) * SKILLS.length, (2 - i) * SKILLS.length);
      const known = mine.map((v, k) => [x(k), v, Number.isFinite(vals[i][k])] as const).filter((p) => p[2]);
      el.querySelector(`path[data-side="${i}"]`)!.setAttribute('d', known.map((p, k) => `${k ? 'L' : 'M'}${p[0].toFixed(1)} ${p[1].toFixed(1)}`).join(''));
      el.querySelectorAll(`g[data-side="${i}"]`).forEach((g, k) => {
        g.setAttribute('transform', `translate(${x(k).toFixed(1)} ${mine[k].toFixed(1)})`);
        // the higher of the two has its number over it, the lower one under
        const over = mine[k] < other[k] - 0.01 || (Math.abs(mine[k] - other[k]) <= 0.01 && !i);
        g.querySelector('text')!.setAttribute('y', over ? '-9' : '19');
      });
    }
  });
  return (
    <div className="lx-two-lines" style={{ height: H }}>
      <svg ref={box} width={w} height={H} role="img" aria-label={SKILLS.map((l, k) => `${l.name}: ${two[0].name} ${n1(vals[0][k])}, ${two[1].name} ${n1(vals[1][k])}`).join('. ')}>
        {SKILLS.map((l, k) => <line key={l.id} className={k === on ? 'on' : undefined} x1={x(k)} x2={x(k)} y1={8} y2={H - foot} />)}
        {[1, 0].map((i) => <path key={i} data-side={i} />)}
        {[1, 0].map((i) => SKILLS.map((l, k) => (
          <g key={`${i}${l.id}`} data-side={i} className={on === null || k === on ? undefined : 'off'}>{Number.isFinite(vals[i][k]) && <circle r={i ? 3 : 4} />}<text textAnchor="middle">{Number.isFinite(vals[i][k]) ? n1(vals[i][k]) : ''}</text></g>
        )))}
      </svg>
      {SKILLS.map((l, k) => (
        <button key={l.id} type="button" aria-pressed={k === on} className={small && k % 2 ? 'low' : undefined} style={{ left: k * step, width: step }}
          onClick={() => pick(k === on ? null : k)}><span className="sr">Choose the players by </span><span className="n">{l.name}</span></button>
      ))}
    </div>
  );
}

const score = (g: End) => `${g.gf}–${g.ga}`;
function Met({ met, a }: { met: readonly End[]; a: string }) {
  return (
    <div className="lx-two-met">
      {met.length ? met.map((g) => <p key={g.day}><b className="num">{score(g)}</b><span>at {g.home ? a : g.opp}, {dayOf({ day: g.day } as Game)}</span></p>) : <p><span>Not met yet this season</span></p>}
    </div>
  );
}

type Of = { r: Ranked; v: number };
/** Two players, number by number. */
function Players({ pair, lists, on, by, roles, choose, compare }: { pair: readonly [Of, Of]; lists: readonly [Of[], Of[]]; on: number | null; /** What the page places players by. */ by: string; roles: OutData['roles']; choose: (side: 0 | 1, key: string) => void; compare: (a: string, b: string) => void }) {
  const said = pair.map(({ r }) => `${Math.round(r.o!.c.min).toLocaleString('en-GB')} minutes, ${ord(r.rank)} of ${r.of} ${roles[r.o!.role].many}${by}`);
  return (
    <div className="lx-two-pl">
      <div className="lx-two-who">
        {SIDES.map((i) => (
          <select key={i} className="input" aria-label={`Player of ${pair[i].r.squad}`} value={pair[i].r.key} onChange={(e) => choose(i, e.target.value)}>
            {lists[i].map(({ r, v }) => <option key={r.key} value={r.key}>{r.name}, {n1(v)}</option>)}
          </select>
        ))}
      </div>
      <table>
        <colgroup><col /><col className="mid" /><col /></colgroup>
        <thead className="sr"><tr><th scope="col">{pair[0].r.name}</th><th scope="col">Score</th><th scope="col">{pair[1].r.name}</th></tr></thead>
        <tbody>
          {[{ id: 'all', name: 'Overall', k: -1, of: ((r) => r.all) as OfPlayer }, ...SKILLS.map((l, k) => ({ id: l.id as string, name: l.name, k, of: ((r) => r.o!.s[l.i]) as OfPlayer }))].map((l) => {
            const v = pair.map(({ r }) => l.of(r) ?? NaN);
            const best = ahead(v[0], v[1]);
            const bar = (i: 0 | 1) => <i style={{ '--v': Number.isFinite(v[i]) ? v[i] / 10 : 0 } as CSSProperties} className={best === (1 - i) ? 'less' : undefined} />;
            return (
              <tr key={l.id} className={l.k === (on ?? -1) ? 'on' : undefined}>
                <td className={best === 1 ? 'num' : 'num up'}><span>{n1(v[0])}</span>{bar(0)}</td>
                <th scope="row">{l.name}</th>
                <td className={best === 0 ? 'num' : 'num up'}>{bar(1)}<span>{n1(v[1])}</span></td>
              </tr>
            );
          })}
        </tbody>
      </table>
      <div className="lx-two-foot"><p>{said[0]}</p><button type="button" className="pill" onClick={() => compare(pair[0].r.key, pair[1].r.key)}>Open in Compare</button><p>{said[1]}</p></div>
    </div>
  );
}

export function Two({ w, league, clubs, pair, put, ends, table, names, out, role, by, openClub, compare }: {
  w: number; league: string; clubs: readonly Club[]; pair: Pair; put: (side: 0 | 1, club: string) => void;
  ends: readonly Ends[] | null; table: readonly Standing[] | null; names: readonly string[];
  out: OutData; role: number; by: string; openClub: (c: string) => void; compare: (a: string, b: string) => void;
}) {
  const [on, setOn] = useState<number | null>(null);
  const [open, setOpen] = useState<number | null>(null);
  /** Someone chosen for a club and a position, in place of its best there. */
  const [chosen, setChosen] = useState<Record<string, string>>({});
  const two = pair.of.map((n) => clubs.find((c) => c.name === n)!) as [Club, Club];
  const get: OfPlayer = on === null ? (r) => r.all : (r) => r.o!.s[SKILLS[on].i];
  const met = metIn(ends, pair.of[0], pair.of[1]);
  const lines = role === ALL ? out.roles.map((_, i) => i) : [role];
  const small = w < 560;
  const say = (r: Ranked) => (small ? goesBy(r.name) : r.name);
  return (
    <div className="lx-two">
      <div className="lx-two-top">
        {SIDES.map((i) => {
          const c = two[i];
          const at = standingOf(table, c.name);
          const v = ends?.find((e) => e.name === c.name);
          return (
            <div key={i} data-side={i}>
              <ClubPick league={league} names={names} table={table} value={c.name} onPick={(n) => put(i, n)} />
              <p>{at && <>{ord(at.n)}, {at.pts} points. </>}{v && <>xG {signed2(v.f - v.a)} a match. </>}<button type="button" className="link" onClick={() => openClub(c.name)}>Its page<span className="sr">: {c.name}</span></button></p>
            </div>
          );
        })}
        {ends && <Met met={met} a={pair.of[0]} />}
      </div>
      <Lines w={w} two={two} span={spanOf(clubs, two)} on={on} pick={(k) => { setOn(k); setChosen({}); }} />
      <p className="lx-two-by" aria-live="polite">{role === ALL ? 'The best of each position' : `Its best of the ${out.roles[role].many}`} by <b>{on === null ? 'overall' : low(SKILLS[on].name)}</b> score. {on === null ? 'Press a score above to go by that one.' : <button type="button" className="link" onClick={() => { setOn(null); setChosen({}); }}>Back to overall</button>}</p>
      <div className="lx-two-rows">
        {lines.map((i) => {
          const lists = two.map((c) => inRole(c, i, get)) as [Of[], Of[]];
          const now = lists.map((l, s) => l.find((x) => x.r.key === chosen[`${two[s].name}|${i}`]) ?? l[0] ?? null) as [Of | null, Of | null];
          const both = now[0] && now[1] ? ([now[0], now[1]] as const) : null;
          const shown = open === i && both !== null;
          // nobody there has the score asked for: said, and the position still opens on its best overall
          const none = (s: 0 | 1) => (!now[s] ? 'Nobody ranked' : on !== null && lists[s].every((x) => !Number.isFinite(x.v)) && !chosen[`${two[s].name}|${i}`] ? `No ${low(SKILLS[on].name)} score` : null);
          const side = (s: 0 | 1) => (none(s) === null ? <span className="who" data-side={s}><b>{say(now[s]!.r)}</b><span className="num">{n1(now[s]!.v)}</span></span> : <span className="who none" data-side={s}>{none(s)}</span>);
          return (
            <div key={i}>
              <button type="button" className="lx-two-row" aria-expanded={shown} aria-controls={`lx-two-${i}`} disabled={!both} onClick={() => setOpen(shown ? null : i)}>
                {side(0)}<span className="role">{many(out.roles[i])}{both && <i aria-hidden="true" />}</span>{side(1)}
              </button>
              <Roll id={`lx-two-${i}`} open={shown} label={`${many(out.roles[i])} of the two clubs`}>
                {() => both && <Players pair={both} lists={lists} on={on} by={by} roles={out.roles} compare={compare} choose={(s, key) => setChosen({ ...chosen, [`${two[s].name}|${i}`]: key })} />}
              </Roll>
            </div>
          );
        })}
      </div>
    </div>
  );
}

/**
 * Which two they are, held outside the page: sending a club redraws the table's
 * rows and this section, and none of the other charts of the page.
 */
interface Kept { lg: string; pair: Pair; sent: Sent | null }
export interface Keep { get: () => Kept | null; set: (v: Kept) => void; on: (f: () => void) => () => void }
export const keep = (): Keep => {
  let now: Kept | null = null;
  const all = new Set<() => void>();
  return { get: () => now, set: (v) => { now = v; all.forEach((f) => f()); }, on: (f) => { all.add(f); return () => void all.delete(f); } };
};
/** Whatever is drawn from the two. `first` is who they are until someone is sent or chosen; null is no such section. */
export function Paired({ kept, lg, first, clubs, children }: { kept: Keep; lg: string; first: Pair | null; clubs: readonly Club[]; children: (pair: Pair | null, sent: Sent | null) => ReactNode }) {
  const k = useSyncExternalStore(kept.on, kept.get);
  const here = first && k?.lg === lg && k.pair.of.every((n) => clubs.some((c) => c.name === n)) ? k : null;
  return <>{children(here?.pair ?? first, here?.sent ?? null)}</>;
}

/** What was sent last, and from where: its name goes from the row to its place. */
export interface Sent { side: 0 | 1; from: DOMRect; /** How many have been sent, so that the same one twice is still a new one. */ n: number }
/** Once a club has been sent: the two of them, in sight at the foot of the table, and the way to the section. */
export function Tray({ pair, sent, go, away }: { pair: Pair; sent: Sent; go: () => void; away: () => void }) {
  const root = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const el = root.current?.querySelector<HTMLElement>(`[data-side="${sent.side}"] b`);
    if (!el) return;
    const to = el.getBoundingClientRect();
    play(el, { transform: `translate(${(sent.from.left - to.left).toFixed(1)}px, ${(sent.from.top - to.top).toFixed(1)}px)` }, { ms: MS.settle });
  }, [sent]);
  return (
    <div className="lx-tray" ref={root}>
      {SIDES.map((i) => <span key={i} data-side={i}>{i === sent.side && <i key={sent.n} className="dip" aria-hidden="true" />}<b>{pair.of[i]}</b></span>)}
      <button type="button" className="pill" onClick={go}>See them side by side</button>
      <button type="button" className="x" aria-label="Put this away" onClick={away}><svg viewBox="0 0 16 16" width="11" height="11" aria-hidden="true"><path d="M3 3l10 10M13 3L3 13" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" /></svg></button>
    </div>
  );
}
