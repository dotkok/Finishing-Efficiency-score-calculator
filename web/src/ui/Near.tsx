/**
 * Around them, on a player's page: whoever is most like them, and not whoever
 * is next on the board (Grace, 2026-12-22: it is their page, so they stay in
 * the middle). One of three drawings shows who and how alike, and they take
 * turns (near.shown.ts); beside it one of the ten is set against the player,
 * score by score, and that never changes by itself. The places above and below
 * them are still here, under By score. Studio can keep it to one drawing, bring
 * back a shelved one, or the old list: `near-look` in cards.ts.
 */
import { lazy, Suspense, useEffect, useMemo, useRef, useState } from 'react';
import type { Kin } from '../alike.ts';
import { around } from '../alike.ts';
import { easeBeside, setBeside, useBeside } from '../charts/link.ts';
import { Measure } from '../charts/kit.tsx';
import { useHeatSeat, usePhone } from '../charts/stand/seat.tsx';
import type { Ranked } from '../model.ts';
import type { LensId } from '../out.ts';
import { SKILLS } from '../out.ts';
import { Bust } from './Bust.tsx';
import { Around, one } from './OutPanel.tsx';
import { ord, Segmented } from './primitives.tsx';
import type { Drawing } from './near.shown.ts';
import { TURNS, useDrawing } from './near.shown.ts';
import './near.css';

type Board = readonly Ranked[];
type View = 'alike' | 'score';
/** What was chosen last, for the next player. */
let last: View = 'alike';
/** Each is fetched when a player's page first needs it; the two hills are shelved, and only Studio brings them. */
const PARTS = {
  star: () => import('../charts/around/Star.tsx').then((m) => ({ default: m.Star })),
  orbit: () => import('../charts/around/Well.tsx').then((m) => ({ default: m.Well })),
  branches: () => import('../charts/around/Branches.tsx').then((m) => ({ default: m.Branches })),
};
const LOOKS = { star: lazy(PARTS.star), orbit: lazy(PARTS.orbit), branches: lazy(PARTS.branches) };
const Peak = lazy(() => import('../charts/stand/Peak.tsx').then((m) => ({ default: m.Peak })));
const WORDS: Record<Drawing, { name: string; how: string; hand: string }> = {
  star: { name: 'Star', how: 'The player is the star. The more alike somebody is, the shorter the point that reaches them, and a scallop joins two who are more like each other.', hand: 'Pull anybody about.' },
  orbit: { name: 'Orbit', how: 'The player’s weight bends the sheet, and the most alike go round deepest in it.', hand: 'Drag to turn it and tip it.' },
  branches: { name: 'Branches', how: 'Seven scores, and each of the ten on the one where the two of them are closest. Further out is less alike.', hand: '' },
  hill: { name: 'Hill', how: 'The player is the top, and each of the ten is a layer, the most alike highest.', hand: 'Drag to turn it.' },
  hillorbit: { name: 'Hill and orbit', how: 'The nearer the top, the more alike: each ring is a point a score further away.', hand: 'Drag to turn it.' },
};

/** The two of them on each of the seven scores, 0 to 10. */
function Versus({ p, k }: { p: Ranked; k: Kin }) {
  return (
    <ul className="vsl">
      {SKILLS.map((l) => {
        const [a, b] = [p.o!.s[l.i], k.r.o!.s[l.i]];
        const both = Number.isFinite(k.less[l.i]);
        const word = !both ? 'too few shots' : l.i === k.near ? 'closest' : l.i === k.far ? 'furthest' : '';
        return (
          <li key={l.id} className={word === 'closest' ? 'near1' : word === 'furthest' ? 'far1' : undefined}>
            <span className="l">{l.name}{word && <small> {word}</small>}</span>
            <span className="vsl-track" aria-hidden="true">
              {both && <i className="gap" style={{ '--v': Math.min(a!, b!), '--n': Math.abs(b! - a!) } as React.CSSProperties} />}
              {b != null && <i className="b" style={{ '--v': b } as React.CSSProperties} />}
              {a != null && <i className="a" style={{ '--v': a } as React.CSSProperties} />}
            </span>
            <span className="num v"><b>{one(a)}</b> {one(b)}</span>
          </li>
        );
      })}
    </ul>
  );
}

export function Near({ p, board, field, by, many, narrow, onSelect }: {
  p: Ranked; board: Board;
  /** Everyone in their position, whatever the board is in order of. */
  field: Board; by: LensId; many: string; narrow: boolean; onSelect: (key: string) => void;
}) {
  const [view, setView] = useState<View>(last);
  const near = useMemo(() => around(p, field), [p.key, field]); // eslint-disable-line react-hooks/exhaustive-deps
  const box = useRef<HTMLDivElement>(null);
  const { now: look, settled, choose } = useDrawing(box, !!near && view === 'alike');
  // the others are fetched while the first is looked at, so that a change is never a gap
  useEffect(() => { if (choose) for (const d of TURNS) void PARTS[d as keyof typeof PARTS](); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const lit = useBeside();
  // whoever was pointed at last stays beside the player, the closest of all to begin with; the drawing turns to them only for the arrows and the keys, never from under the pointer
  const [kept, keep] = useState<{ of: string; shown: string; front: string | null } | null>(null);
  const now = kept?.of === p.key ? kept : null;
  useEffect(() => () => setBeside(null), [p.key]);
  const flat = useHeatSeat() === 'above';
  const phone = usePhone();
  if (!near || view === 'score') {
    return (
      <>
        <Head view={near ? view : null} set={setView} />
        <Around p={p} board={board} by={by} onSelect={onSelect} each={4} h={null} />
      </>
    );
  }
  const { kin } = near;
  const i = Math.max(0, kin.findIndex((k) => k.r.key === (lit ?? now?.shown)));
  const k = kin[i];
  const point = (key: string) => { setBeside(key); keep({ of: p.key, shown: key, front: now?.front ?? null }); };
  const face = (key: string) => { setBeside(key); keep({ of: p.key, shown: key, front: key }); };
  const step = (n: number) => { const { key } = kin[(i + n + kin.length) % kin.length].r; keep({ of: p.key, shown: key, front: key }); setBeside(key); };
  const first = p.name.split(' ').pop();
  const { how, hand } = WORDS[look];
  return (
    <>
      <Head view={view} set={setView} />
      <p className="cguide">The ten {many} whose seven scores are most like {p.name}’s. The number is how far apart they are on a score, on average. {phone ? 'Hold' : 'Point at'} anybody to compare the two, and {phone ? 'tap' : 'press'} to open them.</p>
      <div ref={box} className="near">
        <div className="near-side">
          <Measure className="near-hill">{(w) => {
            const names = w >= 560;
            const high = names ? 520 : Math.round(Math.min(360, w * 1.04));
            const asked = { shown: k.r.key, front: now?.front ?? null, held: !!lit, names, high, settled, onPoint: point, onLeave: easeBeside, onKey: face, onSelect };
            const Look = look === 'hill' || look === 'hillorbit' ? null : LOOKS[look];
            return (
              <Suspense fallback={<div style={{ height: high }} />}>
                {Look ? <Look key={look} w={w} p={p} near={near} asked={asked} /> : <Peak key={look} w={w} p={p} near={near} look={look === 'hill' ? 'hill' : 'both'} {...asked} />}
              </Suspense>
            );
          }}</Measure>
          <footer className="near-foot">
            {choose && <div className="near-try"><Segmented label="How the ten are shown" value={look} options={TURNS.map((d) => ({ value: d, label: WORDS[d].name }))} onChange={choose} /></div>}
            <p className="near-how hint">{how}{!phone && !(flat && look.startsWith('hill')) && hand && ` ${hand}`}</p>
          </footer>
        </div>
        <div className="near-said">
          <header>
            <Bust pid={k.r.o!.pid} name={k.r.name} />
            <div aria-live="polite">
              <p className="kicker">{i ? `${ord(i + 1)} most alike` : 'Most alike'} · {one(k.gap)} apart</p>
              <h4>{k.r.name}</h4>
              <p className="sub">{k.r.squad} · {ord(k.r.rank)}, {one(k.r.all ?? k.r.fes)} overall</p>
            </div>
          </header>
          <p className="vsl-key" aria-hidden="true"><span><i className="a" />{first}</span><span><i className="b" />{k.r.name.split(' ').pop()}</span></p>
          <Versus p={p} k={k} />
          <div className="near-acts">
            <button type="button" className="pill step" onClick={() => step(-1)} aria-label="The one before">‹</button>
            <button type="button" className="pill step" onClick={() => step(1)} aria-label="The next most alike">›</button>
            <button type="button" className="pill" onClick={() => onSelect(k.r.key)}>Open their page</button>
          </div>
        </div>
        {narrow && (
          <ol className="near-list" style={{ '--rows': Math.ceil(kin.length / 2) } as React.CSSProperties}>
            {kin.map((q, n) => (
              <li key={q.r.key}>
                <button type="button" className={q === k ? 'on' : undefined} onClick={() => onSelect(q.r.key)} onPointerEnter={(e) => { if (e.pointerType !== 'touch') point(q.r.key); }} onPointerLeave={easeBeside}>
                  <span className="num r">{n + 1}</span><span className="n">{q.r.name}</span><span className="num v">{one(q.gap)}</span>
                </button>
              </li>
            ))}
          </ol>
        )}
      </div>
    </>
  );
}

function Head({ view, set }: { view: View | null; set: (v: View) => void }) {
  return (
    <header className="look-head">
      <h3 id="pf-near" className="ctitle">Around <em>them</em></h3>
      {view && <Segmented label="Who is around them" value={view} options={[{ value: 'alike', label: 'Most alike' }, { value: 'score', label: 'By score' }]} onChange={(v) => { last = v; set(v); setBeside(null); }} />}
    </header>
  );
}
