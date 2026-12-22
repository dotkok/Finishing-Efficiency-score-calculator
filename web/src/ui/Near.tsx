/**
 * Around them, on a player's page: whoever is most like them, and not whoever
 * is next on the board (Grace, 2026-12-22: it is their page, so they stay in
 * the middle). The hill (charts/stand/Peak.tsx) shows how alike and who; beside
 * it one of the ten is set against the player, score by score. The places above
 * and below them are still here, under By score.
 */
import { useEffect, useMemo, useState } from 'react';
import type { Kin } from '../alike.ts';
import { around } from '../alike.ts';
import { easeBeside, setBeside, useBeside } from '../charts/link.ts';
import { Measure } from '../charts/kit.tsx';
import { Branches } from '../charts/around/Branches.tsx';
import { Web } from '../charts/around/Web.tsx';
import { Well } from '../charts/around/Well.tsx';
import { Peak } from '../charts/stand/Peak.tsx';
import { useHeatSeat, usePhone } from '../charts/stand/seat.tsx';
import type { Ranked } from '../model.ts';
import type { LensId } from '../out.ts';
import { SKILLS } from '../out.ts';
import { Bust } from './Bust.tsx';
import { Around, one } from './OutPanel.tsx';
import { ord, Segmented } from './primitives.tsx';
import './near.css';

type Board = readonly Ranked[];
type View = 'alike' | 'score';
/** What was chosen last, for the next player. */
let last: View = 'alike';
/** Being chosen between (2026-12-22): this row goes, and whatever is not chosen with it, once Grace has picked. */
type NearLook = 'well' | 'web' | 'tree' | 'hill' | 'both';
const LOOKS: { value: NearLook; label: string }[] = [{ value: 'well', label: 'Orbit' }, { value: 'web', label: 'Web' }, { value: 'tree', label: 'Branches' }, { value: 'hill', label: 'Hill' }, { value: 'both', label: 'Hill and orbit' }];
let trial: NearLook = LOOKS.find((l) => l.value === new URLSearchParams(window.location.search).get('near'))?.value ?? 'well';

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
  const [look, setLook] = useState<NearLook>(trial);
  const lit = useBeside();
  // whoever was pointed at last stays beside the player, the closest of all to begin with; the hill turns only for the arrows and the keys, never from under the pointer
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
  const how = {
    well: 'They go round where the player’s weight bends the sheet, the most alike deepest in it. The number is how far apart they are on a score, on average.',
    web: 'The more alike, the shorter and stronger the line. A dotted line joins two who are more like each other.',
    tree: 'Each hangs on the score where the two of them are closest, and further out is less alike overall.',
    hill: `${p.name} is the top, and each of the ten is a layer under them, the most alike highest.`,
    both: 'The nearer the top, the more alike: each ring is a point a score further away.',
  }[look];
  const hand = { well: ', or drag to turn and tip it', web: ', or pull them about', tree: '', hill: flat ? '' : ', or drag to turn it', both: flat ? '' : ', or drag to turn it' }[look];
  return (
    <>
      <Head view={view} set={setView} />
      <div className="near-try"><span className="hint">To choose from:</span><Segmented label="How to show it" value={look} options={LOOKS} onChange={(v) => { trial = v; setLook(v); }} /></div>
      <p className="cguide">The ten {many} whose seven scores are most like {p.name}’s. {how} {phone ? 'Hold somebody to compare them, tap to open them.' : `Point at ${look === 'hill' ? 'a layer to see who it is' : 'somebody to compare them'}, press to open them${hand}.`}</p>
      <div className="near">
        <Measure className="near-hill">{(w) => {
          const asked = { shown: k.r.key, front: now?.front ?? null, held: !!lit, names: w >= 560, onPoint: point, onLeave: easeBeside, onKey: face, onSelect };
          if (look === 'hill' || look === 'both') return <Peak key={look} w={w} p={p} near={near} look={look} {...asked} />;
          const Look = { well: Well, web: Web, tree: Branches }[look];
          return <Look w={w} p={p} near={near} asked={asked} />;
        }}</Measure>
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
