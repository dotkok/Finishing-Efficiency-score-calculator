/**
 * Compare two players (Round R; the user's 2026-11-23 request). Both are
 * scored in the same population (named), so their numbers are comparable.
 *
 * Redesigned 2026-12-09 at the user's ask ("better looking and more
 * interactive"). Player A is gold and on the left, player B ink and on the
 * right, everywhere on the page. From the top: who they are and who leads;
 * every measure, as a tug of war, against the whole field or as a table, with
 * their four-part shapes beside it; the season as a race; and both seasons of
 * shots, side by side or on one pitch. 2015/16 publishes scores and their
 * parts only, so the season, the race and the maps step aside.
 */
import { useEffect, useMemo, useState } from 'react';
import type { Meta, Shot } from '../data.ts';
import { shotsFor } from '../data.ts';
import type { Ranked } from '../model.ts';
import { theLeague } from '../model.ts';
import { fmt, LeagueTag, ord, Segmented } from '../ui/primitives.tsx';
import { ShotMap } from '../ui/ShotMap.tsx';
import { Bust, pidOf } from '../ui/Bust.tsx';
import { Picker } from '../ui/Picker.tsx';
import { Radar } from '../charts/Shapes.tsx';
import type { Line, RaceX, RaceY } from '../charts/Duel.tsx';
import { DuelBars, DuelTable, FieldStrips, linesFor, Race } from '../charts/Duel.tsx';
import { Measure, median } from '../charts/kit.tsx';
import { setHot } from '../charts/link.ts';
import { MEASURES } from '../charts/measures.ts';
import { NameHead } from '../ui/NameHead.tsx';

const pickMeasures = (ids: string[]) => ids.map((id) => MEASURES.find((m) => m.id === id)!);
// within the score, the conversion part needs no other name
const SCORE = pickMeasures(['fes', 'WGP', 'SSQ', 'CE', 'BCC']).map((m) => (m.id === 'CE' ? { ...m, short: 'Conversion' } : m));
const SEASON = pickMeasures(['gls', 'xg', 'gmx', 'npg', 'sh', 'xgps', 'conv', 'sot', 'bc', 'bcr', 'g90', 'xg90', 'sh90', 'min']);

type View = 'duel' | 'field' | 'table';
type Keep = 'all' | 'goal' | 'target';
type Sit = 'all' | 'open' | 'set' | 'pen';

function useShots(meta: Meta | null, r: Ranked | null) {
  const [s, setS] = useState<Shot[] | null | undefined>(undefined);
  useEffect(() => {
    setS(undefined);
    if (!meta || !r?.row) return;
    let live = true;
    shotsFor(meta, r.row).then((x) => live && setS(x), () => live && setS(null));
    return () => {
      live = false;
    };
  }, [meta, r?.key]); // eslint-disable-line react-hooks/exhaustive-deps
  return s;
}

const keepShot = (s: Shot, k: Keep, sit: Sit) =>
  (k === 'all' || (k === 'goal' ? s.outcome === 'goal' : !!s.on_target))
  && (sit === 'all' || (sit === 'open' ? s.situation === 'OpenPlay' : sit === 'pen' ? s.situation === 'Penalty' : ['FromCorner', 'SetPiece', 'DirectFreekick'].includes(s.situation)));

/** Who else A could be put beside: their neighbours in the order, a club-mate, the leaders. */
function rivals(board: readonly Ranked[], A: Ranked, B: Ranked): { r: Ranked; why: string }[] {
  const order = [...board].sort((p, q) => p.rank - q.rank);
  const i = order.findIndex((r) => r.key === A.key);
  const out: { r: Ranked; why: string }[] = [];
  const add = (r: Ranked | undefined, why: string) => {
    if (r && r.key !== A.key && r.key !== B.key && !out.some((o) => o.r.key === r.key)) out.push({ r, why });
  };
  add(order[i - 1], 'one place above');
  add(order[i + 1], 'one place below');
  add(order.find((r) => r.squad === A.squad && r.key !== A.key), `best of the rest at ${A.squad}`);
  add(order.find((r) => r.league === A.league && r.key !== A.key), `best of the rest in ${theLeague(A.league)}`);
  add(order[0], 'top of the board');
  add([...board].sort((p, q) => (q.totals?.gls ?? 0) - (p.totals?.gls ?? 0))[0], 'most goals');
  add([...board].filter((r) => r.totals && A.totals && r.key !== A.key)
    .sort((p, q) => Math.abs(p.totals!.xg - A.totals!.xg) - Math.abs(q.totals!.xg - A.totals!.xg))[0], 'closest xG');
  return out.slice(0, 5);
}

export function Compare({ board, population, a, b, setAB, meta }: {
  board: readonly Ranked[];
  population: string;
  a: string | null;
  b: string | null;
  setAB: (a: string | null, b: string | null) => void;
  meta: Meta | null;
}) {
  const A = board.find((r) => r.key === a) ?? board[0] ?? null;
  const B = board.find((r) => r.key === b && r.key !== A?.key) ?? board.find((r) => r.key !== A?.key) ?? null;
  const shotsA = useShots(meta, A);
  const shotsB = useShots(meta, B);
  const [view, setView] = useState<View>('duel');
  const [order, setOrder] = useState<'listed' | 'gap'>('listed');
  const [y, setY] = useState<RaceY>('g');
  const [by, setBy] = useState<RaceX>('date');
  const [maps, setMaps] = useState<'two' | 'one'>('two');
  const [kept, setKept] = useState<Keep>('all');
  const [sit, setSit] = useState<Sit>('all');
  const med = useMemo(() => ({
    WGP: median(board.map((r) => r.comps.WGP)), SSQ: median(board.map((r) => r.comps.SSQ)),
    CE: median(board.map((r) => r.comps.CE)), BCC: median(board.map((r) => r.comps.BCC)),
  }), [board]);
  const score = useMemo(() => (A && B ? linesFor(SCORE, board, A, B) : []), [board, A, B]);
  const season = useMemo(() => (A && B ? linesFor(SEASON, board, A, B) : []), [board, A, B]);
  const mapA = useMemo(() => (shotsA ?? []).filter((s) => keepShot(s, kept, sit)), [shotsA, kept, sit]);
  const mapB = useMemo(() => (shotsB ?? []).filter((s) => keepShot(s, kept, sit)), [shotsB, kept, sit]);
  if (!A || !B) return <p className="empty">Not enough players in this view to compare.</p>;

  const all = [...score, ...season];
  const contest = all.filter((l) => l.counts);
  const led = [contest.filter((l) => l.lead < 0).length, contest.filter((l) => l.lead > 0).length];
  const level = contest.length - led[0] - led[1];
  const widest = [...contest].sort((p, q) => Math.abs(q.na - q.nb) - Math.abs(p.na - p.nb))[0];
  const first = led[0] >= led[1] ? A : B;
  const read = led[0] === led[1]
    ? `They lead on ${led[0]} measures each.`
    : `${first.name} leads on ${Math.max(...led)} of ${contest.length} measures.`;
  const wide = widest && widest.lead !== 0
    ? ` The widest gap is ${widest.m.short === 'FES' ? 'FES' : widest.m.short.toLowerCase().replace('xg', 'xG')}: ${widest.m.f(widest.a)} against ${widest.m.f(widest.b)}.` : '';
  const sorted = (ls: Line[]) => (order === 'gap' ? [...ls].sort((p, q) => Math.abs(q.na - q.nb) - Math.abs(p.na - p.nb)) : ls);
  const pickB = (k: string) => {
    setHot(null);
    setAB(A.key, k);
  };
  const draw = (ls: Line[], caption: string) => (
    view === 'table' ? <DuelTable lines={sorted(ls)} A={A} B={B} caption={caption} />
      : view === 'field' ? <Measure>{(w) => <FieldStrips w={w} lines={sorted(ls)} board={board} A={A} B={B} onPick={pickB} />}</Measure>
        : <DuelBars lines={sorted(ls)} A={A} B={B} />
  );

  return (
    <div className="compare">
      <section className="plate pad vs" aria-label="The two players">
        {([[A, 'a', 'Player A'], [B, 'b', 'Player B']] as const).map(([r, tone, label]) => (
          <div key={tone} className={`vs-side ${tone}`}>
            <Picker id={`cmp-${tone}`} label={label} board={board} value={r} tone={tone}
              onChange={(k) => (tone === 'a' ? setAB(k, B.key === k ? A.key : B.key) : setAB(A.key === k ? B.key : A.key, k))} />
            <div className="vs-who">
              <Bust pid={pidOf(r)} name={r.name} tone={tone} />
              <div>
                <NameHead name={r.name} />
                <p className="sub">{r.squad} · <LeagueTag league={r.league} /></p>
              </div>
            </div>
            <p className="vs-fes"><span className="num">{fmt.fes(r.fes)}</span><span className="kicker">FES · {ord(r.rank)} of {board.length}</span></p>
          </div>
        ))}
        <div className="vs-mid">
          <button type="button" className="pill swap" onClick={() => setAB(B.key, A.key)} aria-label="Swap the two players">⇄ Swap</button>
          <p className="vs-score num" aria-hidden="true"><span className={led[0] >= led[1] ? 'up' : undefined}>{led[0]}</span><i>–</i><span className={led[1] >= led[0] ? 'up' : undefined}>{led[1]}</span></p>
          <span className="vs-split" aria-hidden="true"><i className="a" style={{ flexGrow: led[0] }} /><i className="m" style={{ flexGrow: level }} /><i className="b" style={{ flexGrow: led[1] }} /></span>
          <p className="kicker">measures led</p>
        </div>
        <div className="vs-foot">
          <p className="vs-read" aria-live="polite">{read}{wide} <span className="muted">Both scored within {population[0].toLowerCase()}{population.slice(1)}.</span></p>
          <div className="namechips" role="group" aria-label={`Put ${A.name} beside someone else`}>
            <span className="f-label">Try {A.name} against</span>
            {rivals(board, A, B).map(({ r, why }) => (
              <button key={r.key} type="button" className="chip" onClick={() => setAB(A.key, r.key)}>{r.name} <span className="why">{why}</span></button>
            ))}
          </div>
        </div>
      </section>

      <section className="plate pad" aria-labelledby="cmp-m">
        <header className="cplate-head">
          <div className="cplate-text">
            <h3 id="cmp-m" className="ctitle">Measure by <em>measure</em></h3>
            <p className="cguide">{view === 'field'
              ? 'Every tick is a player in this view, the tall one the median. Point at anyone to find them in every row; press to compare them.'
              : view === 'table' ? 'The numbers, with each player’s place in this view.'
                : 'A bar runs from the lowest in this view to the highest; the small number is the player’s place.'}</p>
          </div>
          <div className="ctools">
            <Segmented label="Show the measures as" value={view} onChange={setView}
              options={[{ value: 'duel', label: 'Head to head' }, { value: 'field', label: 'Against the field' }, { value: 'table', label: 'Table' }]} />
            <Segmented label="Order the measures by" value={order} onChange={setOrder}
              options={[{ value: 'listed', label: 'Grouped' }, { value: 'gap', label: 'Biggest gap' }]} />
          </div>
        </header>
        <div className={`cmp-grid${season.length ? '' : ' solo'}`}>
          <div>
            <h4 className="kicker">The score and its parts</h4>
            {draw(score, 'The score and its four parts')}
            <div className="cmp-radar">
              <Measure>{(w) => (
                <Radar size={Math.max(220, Math.min(290, w - 52))} series={[
                  { id: 'med', label: 'Median in view', values: med, tone: 'median' },
                  { id: 'a', label: A.name, values: A.comps, tone: 'gold' },
                  { id: 'b', label: B.name, values: B.comps, tone: 'ink' },
                ]} />
              )}</Measure>
            </div>
          </div>
          {season.length > 0 && (
            <div>
              <h4 className="kicker">The season</h4>
              {draw(season, 'The season’s numbers')}
            </div>
          )}
        </div>
      </section>

      {A.row && B.row && (
        <section className="plate pad" aria-labelledby="cmp-r">
          <header className="cplate-head">
            <div className="cplate-text">
              <h3 id="cmp-r" className="ctitle">The season as a <em>race</em></h3>
              <p className="cguide">{by === 'date'
                ? 'Running totals from the first match to the last. Point anywhere to read that day.'
                : 'Shot for shot: who had more after the same number of shots.'}</p>
            </div>
            <div className="ctools">
              <Segmented label="Run up" value={y} onChange={setY}
                options={[{ value: 'g', label: 'Goals' }, { value: 'x', label: 'xG' }, { value: 'd', label: 'Goals − xG' }]} />
              <Segmented label="Along" value={by} onChange={setBy}
                options={[{ value: 'date', label: 'By date' }, { value: 'shots', label: 'By shot' }]} />
            </div>
          </header>
          {shotsA && shotsB && shotsA.length + shotsB.length > 0
            ? <Measure>{(w) => <Race w={w} a={shotsA} b={shotsB} names={[A.name, B.name]} y={y} by={by} />}</Measure>
            : <p className="hint">{shotsA === null || shotsB === null ? 'No shot record for one of these players.' : 'Loading the shots…'}</p>}
        </section>
      )}

      {A.row && B.row && (
        <section className="plate pad" aria-labelledby="cmp-s">
          <header className="cplate-head">
            <div className="cplate-text">
              <h3 id="cmp-s" className="ctitle">Where they <em>shoot</em> from</h3>
              <p className="cguide">Point at a shot to read it.</p>
            </div>
            <div className="ctools">
              <Segmented label="Maps" value={maps} onChange={setMaps}
                options={[{ value: 'two', label: 'Side by side' }, { value: 'one', label: 'On one pitch' }]} />
              <Segmented label="Outcome" value={kept} onChange={setKept}
                options={[{ value: 'all', label: 'All shots' }, { value: 'goal', label: 'Goals' }, { value: 'target', label: 'On target' }]} />
              <Segmented label="Situation" value={sit} onChange={setSit}
                options={[{ value: 'all', label: 'Any' }, { value: 'open', label: 'Open play' }, { value: 'set', label: 'Set pieces' }, { value: 'pen', label: 'Penalties' }]} />
            </div>
          </header>
          {!shotsA || !shotsB ? <p className="hint">{shotsA === null || shotsB === null ? 'No shot record for one of these players.' : 'Loading the shots…'}</p>
            : maps === 'one' ? (
              <div className="cmp-one">
                <ShotMap key={`${A.key}|${B.key}|${kept}|${sit}`} shots={mapA} rival={mapB} names={[A.name, B.name]} width={560} />
              </div>
            ) : (
              <div className="cmp-maps">
                {([[A, mapA, 'a'], [B, mapB, 'b']] as const).map(([r, s, tone]) => (
                  <div key={tone}>
                    <p className="cmp-who"><i className={`k-${tone}`} />{r.name}</p>
                    <Measure>{(w) => <ShotMap key={`${r.key}|${kept}|${sit}`} shots={s} width={w} />}</Measure>
                    <p className="hint num">{s.length} shots, {s.filter((x) => x.outcome === 'goal').length} goals from {s.reduce((t, x) => t + (Number(x.xG) || 0), 0).toFixed(1)} xG</p>
                  </div>
                ))}
              </div>
            )}
        </section>
      )}
    </div>
  );
}
