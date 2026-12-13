/**
 * How one score is made, worked through for one player: each part in plain
 * words with the feed's numbers behind it, where the player ranks on it in
 * their position, and the parts piled up into the score. Every figure is the
 * player's own (outfield.json's `c` and `p`); nothing here is re-scored.
 *
 * The recipe is outfield.py's (PARTS, measures, score): each part counted a
 * game, ranked inside the position, pulled towards the middle while there are
 * few minutes behind it, then weighed and added; 5 + 17 × (sum − 0.5) makes
 * it a score out of 10, held between 0.2 and 9.8. The pull's own sizes are not
 * in the app's data, so the worked example shows the parts at face value and
 * says how far the minutes moved the result.
 */
import { useMemo, useState } from 'react';
import type { Ranked } from '../model.ts';
import type { LensDef, OutData, OutRow } from '../out.ts';
import { PART_NAMES, PART_W, rankOut } from '../out.ts';
import { Picker } from '../ui/Picker.tsx';

type Part = { what: string; fig: (c: Record<string, number>) => string };
const g = (v: number, d = 1) => (Number.isFinite(v) ? v.toFixed(d) : '—');
const pc = (v: number) => (Number.isFinite(v) ? `${Math.round(v * 100)}%` : '—');
const perGame = (c: Record<string, number>, k: string) => c[k] / Math.max(c.min / 90, 1e-9);

/** What each score is about, before its parts. */
const INTRO: string[] = [
  'Counted for every 90 minutes played, and scaled up for a team that has less of the ball: it has more of the ball to win back.',
  'One against one. Two of the parts are shares, so a defender is judged on how often they win, and two are counts, so they are judged on how much they do it.',
  'Not just how many passes find a team-mate, but how hard they were. Completion is set against what that player’s kind of passing and their team’s possession would predict.',
  'Moving the ball towards goal and setting up shots, by carrying it or passing it.',
  'Taking a player on, and not losing the ball while doing it.',
  'Getting into places to score from. Penalties are left out: everyone gets the same chance from the spot.',
  'The Finishing Efficiency Score: goals against the chances they came from.',
];

/** Each part: what the feed counts for it, and the player's own figure. */
const PARTS: Part[][] = [
  [
    { what: 'Loose balls picked up.', fig: (c) => `${g(c.rec)} a game` },
    { what: 'Tackles made.', fig: (c) => `${g(c.tkl)} a game` },
    { what: 'Passes cut out.', fig: (c) => `${g(c.int)} a game` },
    { what: 'Balls headed or kicked clear.', fig: (c) => `${g(c.clr)} a game` },
    { what: 'Shots and passes blocked.', fig: (c) => `${g(c.blk)} a game` },
  ],
  [
    { what: 'Tackles won, out of tackles tried and times dribbled past. Ten average tries are added first, so a handful of tackles cannot reach either end.', fig: (c) => `${pc(c.gw)} won` },
    { what: 'Tackles minus times dribbled past, a game, scaled for possession.', fig: (c) => `${g(c.net)} a game` },
    { what: 'Headers won, out of headers contested, with twelve average tries added first.', fig: (c) => `${pc(c.aw)} won` },
    { what: 'Headers won, a game.', fig: (c) => `${g(c.aw90)} a game` },
  ],
  [
    { what: 'Passes completed above what is expected of them, given how many go into the other half, how many are long, and how much of the ball the team has.', fig: (c) => `${pc(c.cmp)} found, ${pc(c.exp)} expected` },
    { what: 'Passes completed in the other team’s half, out of those tried there, with forty average passes added first.', fig: (c) => `${pc(c.oppp)} found` },
    { what: 'Long passes that found a team-mate.', fig: (c) => `${g(c.lng)} a game` },
    { what: 'Crosses that found a team-mate.', fig: (c) => `${g(c.crs)} a game` },
    { what: 'Passes that found a team-mate in the other team’s half.', fig: (c) => `${g(c.opph)} a game` },
  ],
  [
    { what: 'Runs with the ball that take it well towards goal.', fig: (c) => `${g(c.pc)} a game` },
    { what: 'Passes straight before a shot.', fig: (c) => `${g(c.kp)} a game` },
    { what: 'How likely their passes were to become goals, from where the shots came.', fig: (c) => `${g(c.xa90, 2)} a game` },
    { what: 'Passes before a goal.', fig: (c) => `${c.a ?? 0} in ${Math.round(c.min).toLocaleString('en-GB')} minutes` },
  ],
  [
    { what: 'Players beaten.', fig: (c) => `${g(c.dw90)} a game` },
    { what: 'Dribbles won, out of those tried, with fifteen average tries added first.', fig: (c) => `${pc(c.dw)} won` },
    { what: 'Wanting the ball and running at people.', fig: (c) => `${g(c.dt90)} a game` },
    { what: 'Times robbed or let the ball get away, for every touch. Fewer is better.', fig: (c) => `${g(c.lost)} in 100 touches` },
  ],
  [
    { what: 'Expected goals: how good the chances were, penalties left out.', fig: (c) => `${g(c.npx90, 2)} a game` },
    { what: 'Shots, penalties left out.', fig: (c) => `${g(c.nsh90)} a game` },
    { what: 'Clear chances: the ones a player is expected to score.', fig: (c) => `${g(perGame(c, 'big'), 2)} a game` },
  ],
  [{ what: 'Goals against what their chances were worth, how good those chances were, and how many came from the clearest ones.', fig: (c) => (Number.isFinite(c.fes) ? `FES ${g(c.fes, 2)}` : 'too few shots') }],
];

const ord = (n: number) => `${n}${n % 100 >= 11 && n % 100 <= 13 ? 'th' : ['th', 'st', 'nd', 'rd'][n % 10] ?? 'th'}`;
const face = (sum: number) => Math.max(0.2, Math.min(9.8, 5 + 17 * (sum - 0.5)));

export function Recipe({ out, role, l, weight, onFes }: { out: OutData; role: number; l: LensDef; weight: number; onFes: () => void }) {
  const R = out.roles[role];
  const board = useMemo<Ranked[]>(() => rankOut(out, { role, by: l.id, leagues: [], mins: 450 }), [out, role, l.id]);
  const [who, setWho] = useState<string | null>(null);
  const [hot, setHot] = useState<number | null>(null);
  const p = board.find((r) => r.key === who) ?? board[0];
  const o: OutRow | undefined = p?.o;
  if (!p || !o) return null;
  const names = PART_NAMES[l.i];
  const ws = PART_W[l.i];
  const ranks = o.p[l.i] ?? [];
  // the parts at face value: a part not yet known counts as the middle
  const bits = ws.map((w, k) => ({ k, w, r: ranks[k] === null || ranks[k] === undefined ? null : ranks[k]! / 100 }));
  const sum = bits.reduce((t, b) => t + b.w * (b.r ?? 0.5), 0);
  const raw = face(sum);
  const capped = Math.abs(5 + 17 * (sum - 0.5) - raw) > 1e-9;
  const ahead = (r: number) => Math.min(99, Math.max(1, Math.round(r * 100)));
  const s = o.s[l.i];
  const moved = s !== null && Math.abs(raw - s) >= 0.05;

  return (
    <div className="recipe">
      <div className="recipe-head">
        <h3>{l.name}, for {R.many}</h3>
        <span className="num">{weight ? `${Math.round(weight * 100)}% of their overall` : 'shown, not counted in their overall'}</span>
      </div>
      <p className="recipe-intro">{INTRO[l.i]}</p>
      <ol className="recipe-steps" aria-label="How every score is made">
        <li><b>Counted</b> from the match data, a game or as a share</li>
        <li><b>Ranked</b> against every other {R.many.replace(/s$/, '')}</li>
        <li><b>Pulled</b> towards the middle while the minutes are few</li>
        <li><b>Weighed</b> and added, then set out of 10</li>
      </ol>

      <div className="cctl recipe-who">
        <Picker id={`recipe-${l.id}`} label="Worked through for" board={board} value={p} onChange={setWho} />
        {p.key !== board[0].key && <button type="button" className="pill" onClick={() => setWho(null)}>The best at it</button>}
      </div>

      {l.id === 'fin' ? (
        <div className="recipe-fes">
          <p>{PARTS[6][0].what} It is the one score here that was built first, on its own, and it is ranked and pulled towards the middle like the rest.</p>
          <dl className="abt-nums recipe-fes-nums">
            <div><dt>goals, penalties included</dt><dd className="num">{o.c.gls ?? 0}</dd></div>
            <div><dt>what their chances were worth, in expected goals</dt><dd className="num">{g(o.c.xg, 1)}</dd></div>
            <div><dt>shots, penalties left out</dt><dd className="num">{o.c.nsh ?? 0}</dd></div>
            <div><dt>Finishing Efficiency Score</dt><dd className="num">{PARTS[6][0].fig(o.c).replace('FES ', '')}</dd></div>
          </dl>
          <p>For {p.name} that comes to a finishing score of <b className="num">{o.s[6] === null ? '—' : o.s[6]!.toFixed(1)}</b> among {R.many}. <button type="button" className="link" onClick={onFes}>How FES is made</button></p>
        </div>
      ) : (
        <>
          <ol className="recipe-parts">
            {bits.map(({ k, w, r }) => (
              <li key={k} className={hot === k ? 'on' : undefined} onPointerEnter={() => setHot(k)} onPointerLeave={() => setHot(null)}>
                <div className="rp-top">
                  <b>{names[k]}</b>
                  <span className="num rp-w">{Math.round(w * 100)}% of the score</span>
                </div>
                <p className="rp-what">{PARTS[l.i][k].what}</p>
                <div className="rp-me">
                  <span className="num rp-fig">{PARTS[l.i][k].fig(o.c)}</span>
                  <span className="rp-bar" role="img" aria-label={r === null ? 'not known yet, counted as the middle' : `ahead of ${ahead(r)}% of ${R.many}`}>
                    <i style={{ width: `${(r ?? 0.5) * 100}%` }} className={r === null ? 'none' : undefined} />
                    <s aria-hidden="true" />
                  </span>
                  <span className="num rp-rank">{r === null ? 'not known' : `ahead of ${ahead(r)}%`}</span>
                </div>
              </li>
            ))}
          </ol>

          <div className="recipe-sum">
            <p className="kicker">The parts, piled up</p>
            <div className="rs-pile" role="img" aria-label={`Weighted, ${p.name}'s parts come to ${Math.round(sum * 100)} out of 100; the middle of the position is 50.`}>
              {bits.map(({ k, w, r }) => (
                <i key={k} className={hot === k ? 'on' : undefined} style={{ width: `${w * (r ?? 0.5) * 100}%` }}
                  onPointerEnter={() => setHot(k)} onPointerLeave={() => setHot(null)} title={`${names[k]}: ${Math.round(w * (r ?? 0.5) * 100)}`} />
              ))}
              <s aria-hidden="true" />
            </div>
            <div className="rs-scale num" aria-hidden="true"><span>0</span><span>the middle, 50</span><span>100</span></div>
            <p aria-live="polite">
              Weighed, {p.name}’s parts come to <b className="num">{Math.round(sum * 100)}</b> out of 100, where the middle of the position is 50.
              Each point above or below the middle moves the score 0.17 from 5, so at face value that is <b className="num">{raw.toFixed(1)}</b>{capped ? (raw > 5 ? ', the top of the scale' : ', the bottom of the scale') : ''}.{' '}
              {s === null ? 'There is not enough yet to give a score.'
                : moved ? <>Over {Math.round(o.c.min).toLocaleString('en-GB')} minutes, the parts that swing most from match to match are held nearer the middle, and the score is <b className="num">{s.toFixed(1)}</b>.</>
                : <>{Math.round(o.c.min).toLocaleString('en-GB')} minutes is enough for that to stand: the score is <b className="num">{s.toFixed(1)}</b>.</>}
            </p>
          </div>
        </>
      )}
    </div>
  );
}
