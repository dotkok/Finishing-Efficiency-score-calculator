/**
 * Compare (Outfield impact): FES's Compare for every part of the pitch. A is
 * gold and on the left, B ink and on the right, everywhere on the page. From
 * the top: who they are and who leads; every score on one pitch with their
 * shapes; measure by measure, as a tug of war, against the field or as a
 * table; then the season, match by match, and where each of them plays.
 */
import { useMemo, useState } from 'react';
import type { Ranked } from '../model.ts';
import { theLeague } from '../model.ts';
import type { Game, LensId, OutData } from '../out.ts';
import { lensOf, outMeasure, SKILLS } from '../out.ts';
import type { Line } from '../charts/Duel.tsx';
import { DuelBars, DuelTable, FieldStrips, linesFor } from '../charts/Duel.tsx';
import { GoalsSide } from '../charts/GoalMoves.tsx';
import { Measure, median } from '../charts/kit.tsx';
import { setHot } from '../charts/link.ts';
import { MatchSpots } from '../charts/field.tsx';
import { FormRace, GameTip, MATCH_LENSES, useGames } from '../charts/matches.tsx';
import { Hex, WholePitch } from '../charts/WholePitch.tsx';
import { Bust } from '../ui/Bust.tsx';
import { Tag } from '../ui/OutBoard.tsx';
import { Picker } from '../ui/Picker.tsx';
import { LeagueTag, ord, say, Segmented } from '../ui/primitives.tsx';

type View = 'duel' | 'field' | 'table';
const IDS: Record<LensId, string[]> = {
  all: ['ff', 'll', 'gw', 'aw', 'pax', 'kp', 'xa', 'a', 'dw90', 'npx90', 'gls', 'fes', 'goals', 'xgd', 'min'],
  ball: ['rec', 'tkl', 'int', 'clr', 'blk', 'ff', 'll', 'ffa', 'lla'],
  duel: ['gw', 'aw', 'net', 'aw90', 'gt', 'at'],
  pass: ['cmp', 'pax', 'pp', 'opph', 'lng', 'crs'],
  crea: ['xa', 'a', 'owed', 'xa90', 'kp', 'pc', 'cd', 'goals'],
  drib: ['dw', 'dw90', 'dt90', 'dt', 'lost'],
  chan: ['npx90', 'nsh90', 'xps', 'npx', 'big', 'gls'],
  fin: ['fes', 'gls', 'xg', 'gmx', 'sh'],
};

/** Who else A could be put beside. */
function rivals(board: readonly Ranked[], A: Ranked, B: Ranked): { r: Ranked; why: string }[] {
  const out: { r: Ranked; why: string }[] = [];
  const add = (r: Ranked | undefined, why: string) => {
    if (r && r.key !== A.key && r.key !== B.key && !out.some((o) => o.r.key === r.key)) out.push({ r, why });
  };
  const dist = (r: Ranked) => SKILLS.reduce((t, l) => t + ((r.o!.s[l.i] ?? 5) - (A.o!.s[l.i] ?? 5)) ** 2, 0);
  const rest = board.filter((r) => r.key !== A.key);
  add([...rest].sort((p, q) => dist(p) - dist(q))[0], 'most alike');
  const i = board.findIndex((r) => r.key === A.key);
  add(board[i - 1], 'one place above');
  add(board[i + 1], 'one place below');
  add(rest.find((r) => r.squad === A.squad), `best of the rest at ${A.squad}`);
  add(rest.find((r) => r.league === A.league), `best of the rest in ${theLeague(A.league)}`);
  add(board[0], 'top of the board');
  return out.slice(0, 5);
}

export function OutCompare({ out, board, role, by, population, a, b, setAB, toGoals }: {
  out: OutData; board: readonly Ranked[]; role: number; by: LensId; population: string;
  a: string | null; b: string | null; setAB: (a: string | null, b: string | null) => void;
  /** The Goals page, with this player's moves. */
  toGoals: (k: string) => void;
}) {
  const A = board.find((r) => r.key === a) ?? board[0] ?? null;
  const B = board.find((r) => r.key === b && r.key !== A?.key) ?? board.find((r) => r.key !== A?.key) ?? null;
  const gA = useGames(A?.o?.pid);
  const gB = useGames(B?.o?.pid);
  const [view, setView] = useState<View>('duel');
  const [order, setOrder] = useState<'listed' | 'gap'>('listed');
  const [hot, setSpot] = useState<[number, number] | null>(null);
  const [maps, setMaps] = useState<'one' | 'two'>('one');
  const mBy = MATCH_LENSES.some((l) => l.id === by) ? by : 'all';
  const med = useMemo(() => SKILLS.map((l) => median(board.map((r) => r.o!.s[l.i] ?? NaN))), [board]);
  const SIX = useMemo(() => ['all', ...SKILLS.map((l) => l.id)].map((id) => outMeasure(`s-${id}`)), []);
  const own = useMemo(() => IDS[by].map(outMeasure), [by]);
  const score = useMemo(() => (A && B ? linesFor(SIX, board, A, B) : []), [board, A, B, SIX]);
  const season = useMemo(() => (A && B ? linesFor(own, board, A, B) : []), [board, A, B, own]);
  if (!A || !B) return <p className="empty">Not enough players in this view to compare.</p>;
  const contest = [...score, ...season].filter((l) => l.counts);
  const led = [contest.filter((l) => l.lead < 0).length, contest.filter((l) => l.lead > 0).length];
  const level = contest.length - led[0] - led[1];
  const widest = [...score].slice(1).sort((p, q) => Math.abs(q.na - q.nb) - Math.abs(p.na - p.nb))[0];
  const first = led[0] >= led[1] ? A : B;
  const read = led[0] === led[1] ? `They lead on ${led[0]} measures each.` : `${first.name} leads on ${Math.max(...led)} of ${contest.length} measures.`;
  const wide = widest && widest.lead !== 0 ? ` The widest gap is ${widest.m.short.toLowerCase()}: ${widest.m.f(widest.a)} against ${widest.m.f(widest.b)}.` : '';
  const sorted = (ls: Line[]) => (order === 'gap' ? [...ls].sort((p, q) => Math.abs(q.na - q.nb) - Math.abs(p.na - p.nb)) : ls);
  const pickB = (k: string) => {
    if (k === A.key || k === B.key) return;
    setHot(null);
    setAB(A.key, k);
  };
  const draw = (ls: Line[], caption: string) => (
    view === 'table' ? <DuelTable lines={sorted(ls)} A={A} B={B} caption={caption} />
      : view === 'field' ? <Measure>{(w) => <FieldStrips w={w} lines={sorted(ls)} board={board} A={A} B={B} onPick={pickB} />}</Measure>
        : <DuelBars lines={sorted(ls)} />
  );
  const L = lensOf(by);
  const tip = (g: Game, k: number) => <GameTip g={g} by={mBy} name={(k ? B : A).name} />;
  const avg = (gs: Game[] | null) => (gs?.length ? gs.reduce((t, g) => t + g.s[mBy], 0) / gs.length : NaN);
  return (
    <div className="compare out">
      <section className="plate pad vs" aria-label="The two players">
        {([[A, 'a', 'Player A'], [B, 'b', 'Player B']] as const).map(([r, tone, label]) => (
          <div key={tone} className={`vs-side ${tone}`}>
            <Picker id={`cmp-${tone}`} label={label} board={board} value={r} tone={tone}
              onChange={(k) => (tone === 'a' ? setAB(k, B.key === k ? A.key : B.key) : setAB(A.key === k ? B.key : A.key, k))} />
            <div className="vs-who">
              <Bust pid={r.o!.pid} name={r.name} tone={tone} />
              <div>
                <h2>{r.name}</h2>
                <p className="sub"><Tag r={r} />{r.squad} · <LeagueTag league={r.league} /></p>
              </div>
            </div>
            <p className="vs-fes"><span className="num">{say(r)}</span><span className="kicker">{by === 'fin' ? 'FES' : L.name} · {ord(r.rank)} of {board.length}</span></p>
          </div>
        ))}
        <div className="vs-mid">
          <button type="button" className="pill swap" onClick={() => setAB(B.key, A.key)} aria-label="Swap the two players">⇄ Swap</button>
          <p className="vs-score num" aria-hidden="true"><span className={led[0] >= led[1] ? 'up' : undefined}>{led[0]}</span><i>–</i><span className={led[1] >= led[0] ? 'up' : undefined}>{led[1]}</span></p>
          <span className="vs-split" aria-hidden="true"><i className="a" style={{ flexGrow: led[0] }} /><i className="m" style={{ flexGrow: level }} /><i className="b" style={{ flexGrow: led[1] }} /></span>
          <p className="kicker">measures led</p>
        </div>
        <div className="vs-foot">
          <p className="vs-read" aria-live="polite">{read}{wide} <span className="muted">Both scored among {population[0].toLowerCase()}{population.slice(1)}.</span></p>
          <div className="namechips" role="group" aria-label={`Put ${A.name} beside someone else`}>
            <span className="f-label">Try {A.name} against</span>
            {rivals(board, A, B).map(({ r, why }) => (
              <button key={r.key} type="button" className="chip" onClick={() => setAB(A.key, r.key)} onPointerEnter={() => setHot(r.key)} onPointerLeave={() => setHot(null)}>{r.name} <span className="why">{why}</span></button>
            ))}
          </div>
        </div>
      </section>

      <section className="plate pad" aria-labelledby="cmp-p">
        <header className="cplate-head">
          <div className="cplate-text">
            <h3 id="cmp-p" className="ctitle">The whole <em>pitch</em></h3>
            <p className="cguide">Every {out.roles[role].many.slice(0, -1)} is a dot on each row. Point at anyone to follow them; press to bring them in against {A.name}.</p>
          </div>
        </header>
        <div className="cmp-grid pitch">
          <Measure>{(w) => <WholePitch w={w} board={board} a={A} b={B} by={by} onSelect={pickB} tall />}</Measure>
          <Measure>{(w) => (
            <Hex size={Math.max(220, Math.min(320, w - 96))} series={[
              { id: 'med', label: `Median ${out.roles[role].many.slice(0, -1)}`, values: med, tone: 'median' },
              { id: 'a', label: A.name, values: A.o!.s.map((v) => v ?? NaN), tone: 'gold' },
              { id: 'b', label: B.name, values: B.o!.s.map((v) => v ?? NaN), tone: 'ink' },
            ]} />
          )}</Measure>
        </div>
      </section>

      <section className="plate pad" aria-labelledby="cmp-m">
        <header className="cplate-head">
          <div className="cplate-text">
            <h3 id="cmp-m" className="ctitle">Measure by <em>measure</em></h3>
            <p className="cguide">{view === 'field' ? 'Every tick is a player in this view, the tall one the median. Point at anyone to find them in every row; press to compare them.'
              : view === 'table' ? 'The numbers, with each player’s place in this view.' : 'A bar runs from the lowest in this view to the highest; the small number is the player’s place.'}</p>
          </div>
          <div className="ctools">
            <Segmented label="Show the measures as" value={view} onChange={setView} options={[{ value: 'duel', label: 'Head to head' }, { value: 'field', label: 'Against the field' }, { value: 'table', label: 'Table' }]} />
            <Segmented label="Order the measures by" value={order} onChange={setOrder} options={[{ value: 'listed', label: 'Grouped' }, { value: 'gap', label: 'Biggest gap' }]} />
          </div>
        </header>
        <div className="cmp-grid">
          <div><h4 className="kicker">The scores</h4>{draw(score, 'The scores')}</div>
          <div><h4 className="kicker">{by === 'all' ? 'The season' : `${L.name}, in numbers`}</h4>{draw(season, 'The season’s numbers')}</div>
        </div>
      </section>

      <section className="plate pad" aria-labelledby="cmp-r">
        <header className="cplate-head">
          <div className="cplate-text">
            <h3 id="cmp-r" className="ctitle">The season, <em>match by match</em></h3>
            <p className="cguide">{lensOf(mBy).name}: the average of their last five matches as the season went. Point anywhere to read a match.</p>
          </div>
        </header>
        {gA && gB ? <Measure>{(w) => <FormRace w={w} a={gA} b={gB} names={[A.name, B.name]} by={mBy} />}</Measure> : <p className="hint">Loading the matches…</p>}
      </section>

      <section className="plate pad" aria-labelledby="cmp-w">
        <header className="cplate-head">
          <div className="cplate-text">
            <h3 id="cmp-w" className="ctitle">Where they <em>play</em></h3>
            <p className="cguide">A dot a match, attacking to the right; the large dot is the season. Point at one to read it.</p>
          </div>
          <div className="ctools">
            <Segmented label="Pitches" value={maps} onChange={setMaps} options={[{ value: 'one', label: 'On one pitch' }, { value: 'two', label: 'Side by side' }]} />
          </div>
        </header>
        {!gA || !gB ? <p className="hint">Loading the matches…</p> : maps === 'one' ? (
          <>
            <Measure className="cmp-onepitch">{(w) => <MatchSpots w={Math.min(w, 760)} sets={[{ games: gA, tone: 'a' }, { games: gB, tone: 'b' }]} hot={hot} setHot={setSpot} tip={tip} />}</Measure>
            <p className="chart-key"><span><i className="k-a" />{A.name}</span><span><i className="k-b" />{B.name}</span></p>
          </>
        ) : (
          <div className="cmp-maps">
            {([[A, gA, 'a', 0], [B, gB, 'b', 1]] as const).map(([r, g, tone, k]) => (
              <div key={tone}>
                <p className="cmp-who"><i className={`k-${tone}`} />{r.name}</p>
                <Measure>{(w) => <MatchSpots w={w} sets={[{ games: g, tone }]} hot={hot && hot[0] === k ? [0, hot[1]] : null} setHot={(h) => setSpot(h ? [k, h[1]] : null)} tip={(x) => tip(x, k)} />}</Measure>
                <p className="hint num">{g.length} matches, {Number.isFinite(avg(g)) ? avg(g).toFixed(1) : '—'} on average</p>
              </div>
            ))}
          </div>
        )}
      </section>

      <section className="plate pad" aria-labelledby="cmp-g">
        <header className="cplate-head">
          <div className="cplate-text">
            <h3 id="cmp-g" className="ctitle">The goals behind <em>their goals</em></h3>
            <p className="cguide">Every goal each had a hand in, attacking to the right: in the move, the assist, or the goal itself. Point at a line to read it, or drag a box to keep the ones that passed through it.</p>
          </div>
        </header>
        <div className="cmp-maps gm-sides">
          {([[A, 'a'], [B, 'b']] as const).map(([r, tone]) => <GoalsSide key={tone} r={r} tone={tone} onOpen={() => toGoals(r.key)} />)}
        </div>
      </section>
    </div>
  );
}
