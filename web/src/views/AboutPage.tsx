/**
 * About: what this is for, before how it works. The idea is an old saying,
 * 积微成著: small things, piled up, become plain to see. A goal is the thing
 * everyone sees; this counts what it was piled up from.
 */
import { useEffect, useMemo, useState } from 'react';
import type { Ranked } from '../model.ts';
import type { Goals, LensId, OutData } from '../out.ts';
import { ALL, loadGoals, rankOut, SKILLS } from '../out.ts';
import { Recipe } from './Recipe.tsx';
import type { Entry, Where } from './Written.tsx';
import { light, usePublished, Written } from './Written.tsx';
import { Seal } from '../components/Seal.tsx';
import { SeasonStone } from '../charts/Stone.tsx';
import type { OpenWith } from '../charts/Ways.tsx';
import { Ways } from '../charts/Ways.tsx';
import { Everyone, TwoNames } from '../charts/Names.tsx';
import type { View } from '../state.ts';
import { useGames } from '../charts/matches.tsx';
import { Inches } from '../eggs.tsx';
import { Picker } from '../ui/Picker.tsx';
import { Segmented } from '../ui/primitives.tsx';

const SEASONS: [string, string][] = [['2026/27', 'Bzzoiro'], ['Europe', 'Bzzoiro'], ['2025/26', 'Understat'], ['2015/16', 'StatsBomb']];
const SHOWS: [string, number[]][] = [
  ['Finishing', [1, 1, 1, 1]],
  ['Each player’s shots', [1, 1, 1, 0]],
  ['All seven scores', [1, 0, 0, 0]],
  ['Every match, scored', [1, 0, 0, 0]],
  ['The moves before goals', [1, 0, 0, 0]],
];

const whole = (n: number) => n.toLocaleString('en-GB');

/** The season's goals and the hands in them, as of the last match read: they were typed in once, and fell behind. */
function Hands() {
  const [g, setG] = useState<Goals | null>(null);
  useEffect(() => {
    let on = true;
    loadGoals().then((d) => { if (on) setG(d); }, () => undefined);
    return () => { on = false; };
  }, []);
  // a copy of the data from before the hands were counted has the goals alone
  const counted = !g || (g.hands && g.unseen !== undefined);
  return (
    <>
      <dl className="abt-nums">
        <div><dt>goals so far this season, penalties and own goals aside</dt><dd className="num">{g ? whole(g.total) : '…'}</dd></div>
        {counted && <div><dt>players in the average move that made one</dt><dd className="num">{g ? (g.hands! / g.total).toFixed(1) : '…'}</dd></div>}
        {counted && <div><dt>of those players got neither the goal nor the assist</dt><dd className="num">{g ? `${Math.round((100 * g.unseen!) / g.hands!)}%` : '…'}</dd></div>}
      </dl>
      <p>{g && counted && <>That is {whole(g.unseen!)} times a player helped to make a goal and went home with nothing beside their name. Even this is an undercount, because the data keeps only the last few touches.</>}</p>
    </>
  );
}

/** What a position's overall is made of, drawn as the stone: a layer for each score, as deep as it counts. */
function Made({ out, role, setRole, onFes, open, setOpen, live }: {
  out: OutData; role: number; setRole: (r: number) => void; onFes: () => void;
  /** the score being worked through: the one that counts most for the position, until another is pressed */
  open: LensId | null; setOpen: (l: LensId) => void; live: Entry[];
}) {
  const [on, setOn] = useState<LensId | null>(null);
  const R = out.roles[role];
  const top = SKILLS.reduce((a, b) => (R.w[b.i] > R.w[a.i] ? b : a));
  const shown = SKILLS.find((l) => l.id === open) ?? top;
  const pick = (id: LensId) => {
    setOpen(id);
    requestAnimationFrame(() => document.getElementById('recipe')?.scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth', block: 'nearest' }));
  };
  const rows = [...SKILLS].reverse();
  const H = 340;
  let y = H;
  const layers = SKILLS.filter((l) => R.w[l.i] > 0).map((l) => {
    const h = R.w[l.i] * H;
    y -= h;
    return { l, y, h };
  });
  return (
    <>
      <Segmented label="Position" value={String(role)} onChange={(v) => setRole(Number(v))} options={out.roles.map((r, i) => ({ value: String(i), label: r.name }))} />
      <div className="made">
        <svg viewBox={`-6 0 252 ${H}`} className="made-stone" aria-hidden="true" key={role}>
          {layers.map(({ l, y: top, h }, k) => {
            const e = (n: number) => (((k * 5 + n * 3) % 7) - 3) * 1.3;
            return (
              <g key={l.id} className={`layer${on === l.id || shown.id === l.id ? ' on' : ''}`} style={{ '--k': k } as React.CSSProperties} onPointerEnter={() => setOn(l.id)} onPointerLeave={() => setOn(null)} onClick={() => pick(l.id)}>
                <path d={`M${e(1)} ${top + 1} L${240 + e(2)} ${top + 1} L${240 + e(3)} ${top + h - 1} L${e(4)} ${top + h - 1} Z`} />
                {h > 22 && <text x={120} y={top + h / 2 + 5} textAnchor="middle">{l.name}</text>}
              </g>
            );
          })}
        </svg>
        <dl className="made-list">
          {rows.map((l) => (
            <div key={l.id} className={[on === l.id ? 'on' : '', shown.id === l.id ? 'open' : ''].join(' ').trim() || undefined} onPointerEnter={() => setOn(l.id)} onPointerLeave={() => setOn(null)}>
              <dt><button type="button" aria-pressed={shown.id === l.id} aria-controls="recipe" onClick={() => pick(l.id)}>{l.name}<span className="made-how" aria-hidden="true">{shown.id === l.id ? 'below ↓' : 'see how'}</span></button>
                <span className="num">{R.w[l.i] ? `${Math.round(R.w[l.i] * 100)}%` : 'shown, not counted'}</span></dt>
              <dd>{l.what[0].toUpperCase() + l.what.slice(1)}.</dd>
            </div>
          ))}
        </dl>
      </div>
      <div id="recipe" className="recipe-wrap">
        <Recipe key={`${role}-${shown.id}`} out={out} role={role} l={shown} weight={R.w[shown.i]} onFes={onFes} />
        {live.filter((e) => e.where.at === 'made' && e.where.role === role && e.where.lens === shown.id).map((e) => (
          <p key={e.slug} className="hint written-why">Why it is weighed this way, in the journal: <a href={`/journal/${e.slug}/`}>{e.title}</a></p>
        ))}
      </div>
    </>
  );
}

function OneMatch({ out, role }: { out: OutData; role: number }) {
  const board = useMemo<Ranked[]>(() => rankOut(out, { role, by: 'all', leagues: [], mins: 450 }), [out, role]);
  const [who, setWho] = useState<string | null>(null);
  const p = board.find((r) => r.key === who) ?? board[0];
  const games = useGames(p?.o?.pid);
  return (
    <>
      <div className="cctl"><Picker id="stone-p" label="Player" board={board} value={p} onChange={setWho} />
        <button type="button" className="pill" onClick={() => setWho(board[Math.floor(Math.random() * Math.min(60, board.length))].key)}>Someone else</button></div>
      {games ? <SeasonStone key={p.key} games={games} name={p.name} /> : <p className="hint">Loading the matches…</p>}
      <p className="hint">Each match is scored against every match played in that position this season, so 5 is an ordinary one; gold is better than that. Finishing is left out, because one match says too little about it. Point at a layer to read it, or press it to count only that far.</p>
    </>
  );
}

const HOLDS: [string, string][] = [
  ['Nobody loses marks for a job they were not given.', 'A centre-back is compared with centre-backs. In every score, 5 is the average for the position.'],
  ['Little evidence, little said.', 'Each part of a score is pulled towards the average until there are enough minutes behind it. How hard it is pulled was measured: score the odd matches, score the even ones, and see how well they agree.'],
  ['A player is not their team.', 'How the team did with a player on the pitch was tried as a score. About 85% of it turned out to be the team, so it is shown on the player and counts for nothing.'],
  ['Every number opens.', 'Press a score to see what went into it. If you would weigh things differently, the Calculator lets you, and shows who it moves.'],
  ['Like is compared with like.', 'Each season comes from a different source, and each source measures a chance its own way. No score is ever set against one from another season.'],
  ['It says what it cannot see.', 'There is no record here of runs off the ball, of pressing, or of where a tackle was made. A player built on those is better than their score.'],
];

export function AboutPage({ out, role: asked, go, open, onFes, onGoals }: { out: OutData; role: number; go: (v: View) => void; open: OpenWith; onFes: () => void; onGoals: () => void }) {
  // its examples are of one position: midfielders, unless another was being looked at
  const role = asked === ALL ? 2 : asked;
  const [r, setR] = useState(role);
  const [lens, setLens] = useState<LensId | null>(null);
  const live = usePublished();
  const show = (w: Where) => {
    if (w.at === 'made') {
      setR(w.role);
      setLens(w.lens);
      requestAnimationFrame(() => requestAnimationFrame(() => light(document.getElementById('recipe'))));
    } else if (w.at === 'hold') light(document.querySelectorAll('.holds > li')[w.i] ?? null);
    else if (w.at === 'began') light(document.getElementById('ab-began')?.parentElement ?? null);
    else if (w.at === 'names') light(document.querySelector('.abt-names'));
    else light(document.querySelector('.abt-mark'));
  };
  const fes = useMemo(() => rankOut(out, { role: 3, by: 'fin', leagues: [], mins: 450 }).slice(0, 5), [out]);
  const guess = out.rows.filter((x) => x.guess).length;
  return (
    <div className="abt">
      <section className="abt-hero">
        <div>
          <p className="kicker">About Inchstone</p>
          <h2>Small things, <em>piled up</em></h2>
          <p className="lede">A goal is a milestone. It goes up on the board and everyone sees it. The game before it is played in inches: a ball won back, a header nobody replays, a pass that moved things on five yards.</p>
          <p className="lede">Inchstone counts the inches, for every outfield player in the top five leagues, until they add up to something you can see.</p>
          <figure className="saying">
            <p className="zh" lang="zh">积微成著</p>
            <figcaption><i>jī wēi chéng zhù</i>: small things, piled up, become plain to see. A Chinese saying; the thought is from the <i>Xunzi</i>, a book more than 2,200 years old.</figcaption>
          </figure>
        </div>
        <Seal laid className="abt-seal" />
      </section>

      <section className="abt-two abt-names" aria-labelledby="ab-names">
        <div>
        <h2 id="ab-names">The score sheet keeps <em>two names</em></h2>
        <Hands />
        <button type="button" className="pill" onClick={onGoals}>Watch more of them</button>
        </div>
        <TwoNames out={out} />
      </section>

      <section aria-labelledby="ab-inch">
        <div className="abt-head">
          <h2 id="ab-inch">One match is <em>an inch</em></h2>
          <p>A player’s best afternoon tells you almost as little as their worst. Lay the matches down one at a time and watch the average settle.</p>
        </div>
        <div className="plate chart-plate"><OneMatch out={out} role={role} /></div>
      </section>

      <section aria-labelledby="ab-ways">
        <div className="abt-head">
          <h2 id="ab-ways">Five ways to <em>compare</em></h2>
          <p>A number on its own says nothing. Every page here sets a player beside something, and these are the five things it sets them beside. Every dot is a player.</p>
        </div>
        <Ways out={out} go={open} />
      </section>

      <section aria-labelledby="ab-holds">
        <h2 id="ab-holds">What it <em>holds to</em></h2>
        <ol className="holds">{HOLDS.map(([a, b], i) => {
          const e = live.find((x) => x.where.at === 'hold' && x.where.i === i);
          return <li key={a}><h3>{a}</h3><p>{b}</p>{e && <p className="written-why">Written up: <a href={`/journal/${e.slug}/`}>{e.title}</a></p>}</li>;
        })}</ol>
      </section>

      <section aria-labelledby="ab-made">
        <div className="abt-head">
          <h2 id="ab-made">What a score is <em>made of</em></h2>
          <p>Seven scores, from a player’s own goal to the other one. Each runs from 0 to 10. The overall is those seven laid on top of each other, each as deep as it counts for the position. Press a score to see what it is made from, worked through on a real player.</p>
        </div>
        <Made out={out} role={r} setRole={(x) => { setR(x); setLens(null); }} onFes={onFes} open={lens} setOpen={setLens} live={live} />
        <p className="hint">A player with too few shots to judge has their finishing counted as average. The weights are a starting point, not a law. <button type="button" className="link" onClick={() => go('calculator')}>Set your own</button></p>
      </section>

      <section className="abt-two abt-who" aria-labelledby="ab-who">
        <Everyone out={out}>
          <h2 id="ab-who">Who counts as <em>what</em></h2>
          <p>By the position each player is listed at: a number ten or a holding player is a midfielder, a winger or a striker is a forward.</p>
          <p>{guess} players are listed only as “defender”, “midfielder” or “forward”, so they are placed by where they have played. Everyone here has at least 450 minutes, and each dot is where one of them spends their matches.</p>
        </Everyone>
      </section>

      <section className="abt-two abt-from">
        <div aria-labelledby="ab-began">
          <h2 id="ab-began">Where it <em>began</em></h2>
          <p>With one question: who actually finishes their chances? The answer was the Finishing Efficiency Score, and it is still here, whole, on a page of its own. But finishing is the last touch, and three players have a hand in the average goal. The other two are why the rest of this exists.</p>
          <ol className="began">
            {fes.map((x) => <li key={x.key}><span>{x.name}<span className="club">{x.squad}</span></span><i aria-hidden="true"><i style={{ width: `${(100 * x.fes) / fes[0].fes}%` }} /></i><b className="num">{x.fes.toFixed(2)}</b></li>)}
          </ol>
          <p className="hint">The five best finishers among this season’s forwards, by that score.</p>
          <button type="button" className="pill" onClick={() => go('finishing')}>Open Finishing</button>
        </div>
        <div aria-labelledby="ab-from">
          <h2 id="ab-from">Where the numbers <em>come from</em></h2>
          <div className="wtable">
            <table className="cmp-table seasons">
              <thead><tr><th className="l" scope="col">What each season shows</th>{SEASONS.map((s) => <th key={s[0]} scope="col">{s[0]}</th>)}</tr></thead>
              <tbody>
                {SHOWS.map(([what, on]) => (
                  <tr key={what}><th scope="row">{what}</th>{on.map((v, k) => <td key={k}>{v ? <span className="yes"><span className="sr">yes</span></span> : <span className="no"><span className="sr">no</span></span>}</td>)}</tr>
                ))}
                <tr className="src"><th scope="row">Source</th>{SEASONS.map((s) => <td key={s[0]}>{s[1]}</td>)}</tr>
              </tbody>
            </table>
          </div>
          <p className="hint">2025/26 stops at 15 March 2026. StatsBomb’s licence lets this show 2015/16’s scores and not each player’s shots. Player photographs are linked from Bzzoiro’s picture service.</p>
        </div>
      </section>

      <Written live={live} show={show} />

      <section className="abt-mark" aria-labelledby="ab-mark">
        <Seal />
        <div>
          <h2 id="ab-mark">The <em>mark</em></h2>
          <p><span lang="zh">寸</span>, <i>cùn</i>, is the Chinese inch: a bar, a post with a hook, and a dot. Look again and it is a leg, a boot and a ball. It is cut into a seal because seal-carving is the art of the square inch, and it is laid in seven layers, one for each score.</p>
          <Inches />
          <p className="hint">There are a few small things hidden in here. They add up too.</p>
        </div>
      </section>
    </div>
  );
}
