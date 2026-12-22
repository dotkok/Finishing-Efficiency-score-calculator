/**
 * Compare (Outfield impact): FES's Compare for every part of the pitch. A is
 * gold and on the left, B ink and on the right, everywhere on the page. From
 * the top: who they are and who leads; every score on one pitch with their
 * shapes; measure by measure, as a tug of war, against the field or as a
 * table; then the season, match by match, and where each of them plays.
 *
 * 2026-12-15: every number says whether it is per 90 or the season's, the
 * scores on the left choose which numbers stand on the right, and someone
 * under 450 minutes can be compared too, marked as unranked.
 * 2026-12-16: with every position on the page the two can come from different
 * ones. Each keeps the score and the place they have among their own, and the
 * field the charts draw is the two positions together.
 */
import { useEffect, useMemo, useRef, useState } from 'react';
import { NEED } from '../find.ts';
import type { Ranked } from '../model.ts';
import { theLeague } from '../model.ts';
import type { Game, LensId, OutData } from '../out.ts';
import { ALL, dateOf, LENSES, lensOf, outMeasure, SKILLS } from '../out.ts';
import type { Line } from '../charts/Duel.tsx';
import { DuelBars, DuelTable, FieldStrips, linesFor } from '../charts/Duel.tsx';
import type { PickLine } from '../charts/Duel.tsx';
import { GoalsSide } from '../charts/GoalMoves.tsx';
import { Measure, median } from '../charts/kit.tsx';
import { setHot } from '../charts/link.ts';
import { MatchHeat, MatchSpots, PLAYED_NOTE, SeasonSpot } from '../charts/field.tsx';
import { HeatSeatSwitch } from '../charts/stand/seat.tsx';
import { Glide } from '../spatial/components/Glide.tsx';
import { readTier } from '../theme/quality.ts';
import { FormRace } from '../charts/FormRace.tsx';
import { GameTip, MATCH_LENSES, useGames } from '../charts/matches.tsx';
import { Hex, WholePitch } from '../charts/WholePitch.tsx';
import { Bust } from '../ui/Bust.tsx';
import { Tag } from '../ui/OutBoard.tsx';
import { Picker } from '../ui/Picker.tsx';
import { Peek } from '../ui/preview/Peek.tsx';
import { cards } from '../ui/cards.ts';
import { askRow, hush, leave } from '../ui/preview/peek.ts';
import { LeagueTag, ord, say, Segmented } from '../ui/primitives.tsx';
import { Tie } from './Tie.tsx';
import { NameHead } from '../ui/NameHead.tsx';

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
  if (i >= 0) {
    add(board[i - 1], 'one place above');
    add(board[i + 1], 'one place below');
  }
  add(rest.find((r) => r.squad === A.squad), `best of the rest at ${A.squad}`);
  add(rest.find((r) => r.league === A.league), `best of the rest in ${theLeague(A.league)}`);
  add(board[0], 'top of the board');
  return out.slice(0, 5);
}

export function OutCompare({ out, board: all, peers, few, role, by, limits, a, b, setAB, toGoals }: {
  out: OutData; board: readonly Ranked[];
  /** One position's board, on the same filters. */
  peers: (role: number) => readonly Ranked[];
  /** Those under 450 minutes, where the filter asks for them. */
  few: readonly Ranked[] | null; role: number; by: LensId;
  /** The minutes and leagues the filters keep, in words. */
  limits: string;
  a: string | null; b: string | null; setAB: (a: string | null, b: string | null) => void;
  /** The Goals page, with this player's moves. */
  toGoals: (k: string) => void;
}) {
  const who = (k: string | null) => (k ? all.find((r) => r.key === k) ?? few?.find((r) => r.key === k) : undefined);
  const A = who(a) ?? all[0] ?? null;
  // nobody asked for beside them: the best of the rest in their own position
  const own1 = A && role === ALL ? peers(A.o!.role) : all;
  const B = (b !== A?.key ? who(b) : undefined) ?? own1.find((r) => r.key !== A?.key) ?? all.find((r) => r.key !== A?.key) ?? null;
  const [ra, rb] = [A?.o!.role ?? 0, B?.o!.role ?? 0];
  const crossed = ra !== rb;
  /** Everyone the two are drawn among: their position, or both of theirs. */
  const board = useMemo(() => (role !== ALL ? all : crossed ? [...peers(ra), ...peers(rb)] : peers(ra)), [all, peers, role, crossed, ra, rb]);
  const gA = useGames(A?.o?.pid);
  const gB = useGames(B?.o?.pid);
  const [view, setView] = useState<View>('duel');
  const [order, setOrder] = useState<'listed' | 'gap'>('listed');
  /** Whose numbers stand beside the scores: the page's score until another is pressed. */
  const [attr, setAttr] = useState<LensId | null>(null);
  useEffect(() => setAttr(null), [by]);
  const nums = useRef<HTMLDivElement>(null);
  const both = useRef<HTMLDivElement>(null);
  const mBy = MATCH_LENSES.some((l) => l.id === by) ? by : 'all';
  const med = useMemo(() => SKILLS.map((l) => median(board.map((r) => r.o!.s[l.i] ?? NaN))), [board]);
  const SIX = useMemo(() => ['all', ...SKILLS.map((l) => l.id)].map((id) => outMeasure(`s-${id}`)), []);
  const own = useMemo(() => IDS[by].map(outMeasure), [by]);
  const beside = attr ?? by;
  const other = useMemo(() => IDS[beside].map(outMeasure), [beside]);
  const score = useMemo(() => (A && B ? linesFor(SIX, board, A, B) : []), [board, A, B, SIX]);
  const season = useMemo(() => (A && B ? linesFor(own, board, A, B) : []), [board, A, B, own]);
  const shown = useMemo(() => (A && B ? linesFor(other, board, A, B) : []), [board, A, B, other]);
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
  const draw = (ls: Line[], caption: string, pick?: PickLine) => (
    view === 'table' ? <DuelTable lines={sorted(ls)} A={A} B={B} caption={caption} pick={pick} />
      : view === 'field' ? <Measure>{(w) => <FieldStrips w={w} lines={sorted(ls)} board={board} A={A} B={B} onPick={pickB} pick={pick} />}</Measure>
        : <DuelBars lines={sorted(ls)} A={A} B={B} pick={pick} />
  );
  const L = lensOf(by);
  const named = (id: LensId) => (id === 'all' ? 'The season' : `${lensOf(id).name}, in numbers`);
  const chooser: PickLine = {
    on: `s-${beside}`,
    set: (id) => {
      hush(id.slice(2));
      setAttr(id.slice(2) as LensId);
      // on a phone the numbers are under the scores, not beside them
      if (window.matchMedia('(max-width: 899px)').matches) nums.current?.scrollIntoView({ behavior: readTier() === 'full' ? 'smooth' : 'auto', block: 'start' });
    },
  };
  const light = [A, B].filter((r) => r.few);
  return (
    <div className="compare out">
      <section className="plate pad vs" aria-label="The two players">
        {([[A, 'a', 'Player A'], [B, 'b', 'Player B']] as const).map(([r, tone, label]) => (
          <div key={tone} className={`vs-side ${tone}`}>
            <Picker id={`cmp-${tone}`} label={label} board={all} few={few} value={r} tone={tone}
              onChange={(k) => (tone === 'a' ? setAB(k, B.key === k ? A.key : B.key) : setAB(A.key === k ? B.key : A.key, k))} />
            <div className="vs-who">
              <Bust pid={r.o!.pid} name={r.name} tone={tone} />
              <div>
                <NameHead name={r.name} />
                <p className="sub"><Tag r={r} />{r.squad} · <LeagueTag league={r.league} /></p>
              </div>
            </div>
            <p className="vs-fes"><span className="num">{say(r)}</span><span className="kicker">{by === 'fin' ? 'FES' : L.name} · {r.few ? `${Math.round(r.o!.c.min)} minutes, not ranked` : `${ord(r.rank)} of ${r.of}${role === ALL ? ` ${out.roles[r.o!.role].many}` : ''}`}</span></p>
          </div>
        ))}
        <div className="vs-mid">
          <button type="button" className="pill swap" onClick={() => setAB(B.key, A.key)} aria-label="Swap the two players">⇄ Swap</button>
          <p className="vs-score num" aria-hidden="true"><span className={led[0] >= led[1] ? 'up' : undefined}>{led[0]}</span><i>–</i><span className={led[1] >= led[0] ? 'up' : undefined}>{led[1]}</span></p>
          <span className="vs-split" aria-hidden="true"><i className="a" style={{ flexGrow: led[0] }} /><i className="m" style={{ flexGrow: level }} /><i className="b" style={{ flexGrow: led[1] }} /></span>
          <p className="kicker">measures led</p>
        </div>
        <div className="vs-foot">
          <p className="vs-read" aria-live="polite">{read}{wide} <span className="muted">{crossed ? `${A.name} is ${A.few ? 'set against' : 'scored among'} ${out.roles[ra].many} and ${B.name} ${B.few ? 'set against' : 'among'} ${out.roles[rb].many}` : `${light.length ? `${light.length > 1 ? 'Both are' : `${light[0].name} is`} set against` : 'Both scored among'} ${out.roles[ra].many}`}, {limits}.</span></p>
          {crossed && <p className="mixnote">They play in different positions. The scores say how far ahead of their own position each one is; the numbers beside them, like tackles a game, are the plain count for both.</p>}
          {light.length > 0 && <p className="few-note">{light.map((r) => `${r.name} has played ${Math.round(r.o!.c.min)} minutes`).join(' and ')}, and a rank needs {NEED}. Their scores are pulled towards 5, the average, and the small places beside their numbers are where they would come.</p>}
          <div className="namechips" role="group" aria-label={`Put ${A.name} beside someone else`}>
            <span className="f-label">Try {A.name} against</span>
            {rivals(role === ALL ? peers(ra) : all, A, B).map(({ r, why }) => (
              <button key={r.key} type="button" className="chip" onClick={() => { hush(r.key); setAB(A.key, r.key); }} onPointerEnter={(e) => { setHot(r.key); if (cards('compare-players')) askRow.enter(r.key, e); }} onPointerMove={cards('compare-players') ? (e) => askRow.move(r.key, e) : undefined} onPointerLeave={() => { setHot(null); leave(); }}>{r.name} <span className="why">{why}</span></button>
            ))}
          </div>
        </div>
      </section>

      <section className="plate pad" aria-labelledby="cmp-p">
        <header className="cplate-head">
          <div className="cplate-text">
            <h3 id="cmp-p" className="ctitle">The whole <em>pitch</em></h3>
            <p className="cguide">Every {out.roles[ra].many.slice(0, -1)}{crossed && ` and ${out.roles[rb].many.slice(0, -1)}`} is a dot on each row. Point at anyone to follow them; press to bring them in against {A.name}. Press a score’s name to open its row.</p>
          </div>
        </header>
        <div className="cmp-grid pitch">
          <Measure>{(w) => <WholePitch w={w} board={board} a={A} b={B} by={by} onSelect={pickB} tall />}</Measure>
          <Measure>{(w) => (
            <Hex size={Math.max(220, Math.min(320, w - 96))} series={[
              { id: 'med', label: crossed ? 'Median of both positions' : `Median ${out.roles[ra].many.slice(0, -1)}`, values: med, tone: 'median' },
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
              : view === 'table' ? `The numbers, with each player’s place ${crossed ? 'among their own position' : 'in this view'}.` : `A bar runs from the lowest in this view to the highest; the small number is the player’s place${crossed ? ' among their own position' : ''}.`} The tag under a name says what it counts: press it to read more.</p>
          </div>
          <div className="ctools">
            <Segmented label="Show the measures as" value={view} onChange={setView} options={[{ value: 'duel', label: 'Head to head' }, { value: 'field', label: 'Against the field' }, { value: 'table', label: 'Table' }]} />
            <Segmented label="Order the measures by" value={order} onChange={setOrder} options={[{ value: 'listed', label: 'Grouped' }, { value: 'gap', label: 'Biggest gap' }]} />
          </div>
        </header>
        <div className="cmp-grid tied" ref={both}>
          <Tie of={both} on={`${beside} ${order} ${view}`} />
          <div>
            <div className="cmp-h"><h4 className="kicker">The scores, out of 10</h4></div>
            <Glide of={both} on={`${view} ${[...sorted(score), ...sorted(shown)].map((l) => l.m.id).join()}`} step={22}>{draw(score, 'The scores', chooser)}</Glide>
            <p className="hint">Press a score to put its numbers beside it.</p>
          </div>
          <div ref={nums} id="cmp-nums">
            <div className="cmp-h">
              <h4 className="kicker" aria-live="polite">{named(beside)}</h4>
              <select className="input" aria-label="Which numbers to show" value={beside} onChange={(e) => setAttr(e.target.value as LensId)}>
                {LENSES.map((l) => <option key={l.id} value={l.id}>{l.id === 'all' ? 'The season' : l.name}</option>)}
              </select>
            </div>
            {draw(shown, named(beside))}
          </div>
        </div>
      </section>

      <Matches A={A} B={B} gA={gA} gB={gB} by={mBy} light={light} />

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
      <Peek out={out} board={role === ALL ? all : board} few={few} by={by} a={A} b={B} lead={A} />
    </div>
  );
}

/** The season and the pitch, tied to each other. They keep what is pointed at to themselves: the rest of the page has no part in it, and drawing it again for every match made a phone crawl. */
function Matches({ A, B, gA, gB, by, light }: { A: Ranked; B: Ranked; gA: Game[] | null; gB: Game[] | null; by: LensId; light: readonly Ranked[] }) {
  const [hot, setSpot] = useState<[number, number] | null>(null);
  /** The match day the season chart is on: its dots are lit on the pitch, and a dot there lights its day here. */
  const [day, setDay] = useState<number | null>(null);
  const [maps, setMaps] = useState<'one' | 'two' | 'heat'>('one');
  const spotsOf = (g: Game[] | null) => g?.filter((x) => x.x !== null).length ?? 0;
  const tip = (g: Game, k: number) => <GameTip g={g} by={by} name={(k ? B : A).name} />;
  const onDay = day === null ? undefined : (g: Game) => dateOf(g) === day;
  const dayAt = ([k, i]: [number, number]) => {
    const g = (k ? gB : gA)?.[i];
    return g ? dateOf(g) : null;
  };
  const avg = (gs: Game[] | null) => (gs?.length ? gs.reduce((t, g) => t + g.s[by], 0) / gs.length : NaN);
  return (
    <>
      <section className="plate pad" aria-labelledby="cmp-r">
        <header className="cplate-head">
          <div className="cplate-text">
            <h3 id="cmp-r" className="ctitle">The season, <em>match by match</em></h3>
            <p className="cguide">{lensOf(by).name}: the average of their last five matches as the season went. Point anywhere to read a match, and see where they played it on the pitch below; press to hold it.</p>
          </div>
        </header>
        {gA && gB && (!gA.length || !gB.length) && light.length > 0 && <p className="hint">{light.map((r) => r.name).join(' and ')} {light.length > 1 ? 'are' : 'is'} not drawn: matches are kept from {NEED} minutes up.</p>}
        {gA && gB ? <Measure>{(w) => <FormRace w={w} a={gA} b={gB} names={[A.name, B.name]} by={by} onDay={setDay} lit={maps !== 'heat' && hot ? dayAt(hot) : null} />}</Measure> : <p className="hint">Loading the matches…</p>}
      </section>

      <section className="plate pad" aria-labelledby="cmp-w">
        <header className="cplate-head">
          <div className="cplate-text">
            <h3 id="cmp-w" className="ctitle">Where they <em>play</em></h3>
            <p className="cguide">{maps === 'heat' ? 'The warmer, the more of their minutes were centred there.' : 'A dot a match, attacking to the right; the large dot is the season. Point at one to read it, and find its day on the season above.'}</p>
          </div>
          <div className="ctools">
            {maps === 'heat' && <HeatSeatSwitch />}
            <Segmented label="Pitches" value={maps} onChange={setMaps} options={[{ value: 'one', label: 'On one pitch' }, { value: 'two', label: 'Side by side' }, { value: 'heat', label: 'Heat' }]} />
          </div>
        </header>
        {!gA || !gB ? <p className="hint">Loading the matches…</p> : maps === 'one' ? (
          <>
            <Measure className="cmp-onepitch">{(w) => <MatchSpots w={Math.min(w, 760)} sets={[{ games: gA, tone: 'a' }, { games: gB, tone: 'b' }]} hot={hot} setHot={setSpot} tip={tip} lit={onDay} />}</Measure>
            <p className="chart-key"><span><i className="k-a" />{A.name}</span><span><i className="k-b" />{B.name}</span></p>
          </>
        ) : (
          <div className="cmp-maps">
            {([[A, gA, 'a', 0], [B, gB, 'b', 1]] as const).map(([r, g, tone, k]) => (
              <div key={tone}>
                <p className="cmp-who"><i className={`k-${tone}`} />{r.name}</p>
                {!spotsOf(g) && Number.isFinite(r.o!.c.ax) ? <Measure>{(w) => <SeasonSpot w={w} at={[{ x: r.o!.c.ax, y: r.o!.c.ay, tone }]} />}</Measure>
                  : maps === 'heat' && spotsOf(g) > 1 ? <Measure key="heat">{(w) => <MatchHeat w={w} games={g} by={by} />}</Measure>
                  : <Measure>{(w) => <MatchSpots w={w} sets={[{ games: g, tone }]} hot={hot && hot[0] === k ? [0, hot[1]] : null} setHot={(h) => setSpot(h ? [k, h[1]] : null)} tip={(x) => tip(x, k)} lit={onDay} />}</Measure>}
                <p className="hint num">{g.length ? `${g.length} matches, ${Number.isFinite(avg(g)) ? avg(g).toFixed(1) : '—'} on average` : `Their average position over the season: matches are kept from ${NEED} minutes up`}</p>
              </div>
            ))}
          </div>
        )}
        {maps === 'one' && light.length > 0 && <p className="hint">{light.map((r) => r.name).join(' and ')} {light.length > 1 ? 'are' : 'is'} not on this pitch: matches are kept from {NEED} minutes up. Side by side shows their average position over the season.</p>}
        {maps === 'heat' && <p className="hint">{PLAYED_NOTE}</p>}
      </section>
    </>
  );
}
