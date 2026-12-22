/**
 * The league's table (table.ts), and the marks for a club's form that the
 * club picker and the club's own page show too. The rows slide to their new
 * places when it is counted another way.
 */
import { useLayoutEffect, useMemo, useRef, useState } from 'react';
import { ChartPlate } from '../../charts/kit.tsx';
import type { Game } from '../../out.ts';
import { dayOf } from '../../out.ts';
import { flip } from '../../spatial/core/flip.ts';
import { Segmented } from '../../ui/primitives.tsx';
import type { End, Ends } from './ends.ts';
import { signed2 } from './Even.tsx';
import { usePoint, walk } from './point.tsx';
import type { Cut, Mark, Standing } from './table.ts';
import { markOf, RESULT, resultOf, tableOf } from './table.ts';

const signed = (v: number) => (v > 0 ? `+${v}` : v < 0 ? `−${-v}` : '0');
const MEANS: Record<Mark, string> = { cup: 'Champions League place', off: 'Play-off to stay up', down: 'Relegation place', '': '' };

/** The last five as marks, oldest first: for wherever they are only read. */
export function Pips({ form }: { form: readonly End[] }) {
  return (
    <span className="lx-pips" role="img" aria-label={`Last ${form.length}, oldest first: ${form.map((e) => RESULT[resultOf(e)].toLowerCase()).join(', ')}`}>
      {form.map((e) => { const r = resultOf(e); return <i key={e.day} className={`pip ${r}`} aria-hidden="true">{r}</i>; })}
    </span>
  );
}

/** `ends` is null until the results are here: the table keeps its place meanwhile, `clubs` rows high. */
export function TablePlate({ league, clubs, ends, failed, again, openClub }: { league: string; clubs: number; ends: readonly Ends[] | null; failed: boolean; again: () => void; openClub: (club: string) => void }) {
  const [cut, setCut] = useState<Cut>('all');
  const mine = useMemo(() => ends?.filter((e) => e.league === league) ?? [], [ends, league]);
  const rows = useMemo(() => tableOf(mine, cut), [mine, cut]);
  const last = useMemo(() => mine.flatMap((c) => c.games).sort((a, b) => b.date - a.date)[0], [mine]);
  const p = usePoint<{ of: string; e: End }>();
  const body = useRef<HTMLTableSectionElement>(null);
  const slide = useMemo(() => flip(() => body.current), []);
  useLayoutEffect(() => { slide.play(); }, [cut, slide]);
  const count = (c: Cut) => { slide.read(); setCut(c); };
  const most = Math.max(1, ...rows.map((r) => r.pts));
  const wide = Math.max(1, ...rows.map((r) => Math.abs(r.gd)));
  const whole = cut === 'all';
  const marks = rows.map((_, i) => (whole ? markOf(league, i, rows.length) : ''));
  if (ends && !last) return null;
  // a row and its line, the headings above them and the key below
  const tall = window.matchMedia('(max-width: 560px)').matches ? 31 + 46 * clubs + 60 : 31 + 38 * clubs + 32;
  return (
    <ChartPlate id="lx-table" wide title={<>The <em>table</em></>} minH={tall}
      guide={failed && !last ? undefined : `${last ? `After the matches of ${dayOf({ day: last.day } as Game)}.` : 'Adding up the results.'} Press a club to open its page; point at a form mark to see the match.`}
      tools={!(failed && !last) && <Segmented label="Counted over" value={cut} onChange={count} options={[{ value: 'all', label: 'Every match' }, { value: 'home', label: 'Home' }, { value: 'away', label: 'Away' }, { value: 'five', label: 'Last five' }]} />}
      note={failed && !last ? undefined : `Worked out from the scores of the matches. Level on points, clubs go by goal difference, then goals scored.${league === 'La Liga' || league === 'Serie A' ? ' This league settles a tie by the matches between the two once both are played, which is not done here.' : ''} Points taken away as a punishment are not in this data. xG diff is expected goals less the other side’s, a match.`}>
      {() => (!last ? (
        <div className="lx-wait" style={{ minHeight: tall }} role="status">
          {failed ? <><p>The results could not be loaded, so the table is not here yet.</p><button type="button" className="pill" onClick={again}>Try again</button></> : <p>Loading the results…</p>}
        </div>
      ) : (
        <div className="lx-table" ref={p.box}>
          <table>
            <thead><tr>
              <th scope="col" className="pl"><abbr title="Place">#</abbr></th><th scope="col" className="club">Club</th>
              <th scope="col" className="played"><abbr title="Played">P</abbr></th>
              <th scope="col" className="more"><abbr title="Won">W</abbr></th><th scope="col" className="more"><abbr title="Drawn">D</abbr></th><th scope="col" className="more"><abbr title="Lost">L</abbr></th>
              <th scope="col" className="more"><abbr title="Goals scored">GF</abbr></th><th scope="col" className="more"><abbr title="Goals let in">GA</abbr></th>
              <th scope="col" className="gd"><abbr title="Goal difference">GD</abbr></th>
              <th scope="col" className="more">xG diff</th>
              <th scope="col" className="pts"><span className="pt-l">Points</span><abbr className="pt-s" title="Points">Pts</abbr></th><th scope="col" className="form">Form</th>
            </tr></thead>
            <tbody ref={body} onKeyDown={walk}>
              {rows.map((r, i) => (
                <tr key={r.name} data-flip={r.name} className={`${marks[i]}${marks[i] !== (marks[i + 1] ?? marks[i]) ? ' ends' : ''}`.trim() || undefined} onClick={() => openClub(r.name)}>
                  <td className="pl num">{r.n}{marks[i] && <span className="lx-said">, {MEANS[marks[i]]}</span>}</td>
                  <th scope="row" className="club"><button type="button" onClick={(e) => { e.stopPropagation(); openClub(r.name); }}>{r.name}</button></th>
                  <td className="num played">{r.p}</td>
                  <td className="num more">{r.w}</td><td className="num more">{r.d}</td><td className="num more">{r.l}</td>
                  <td className="num more">{r.gf}</td><td className="num more">{r.ga}</td>
                  <td className="num gd"><span className="both" aria-hidden="true"><i className={r.gd < 0 ? 'under' : undefined} style={{ width: `${(50 * Math.abs(r.gd)) / wide}%` }} /></span><span className="v">{signed(r.gd)}</span></td>
                  <td className="num more">{signed2(r.xgd)}</td>
                  <td className="num pts"><span className="one" aria-hidden="true"><i style={{ width: `${(100 * r.pts) / most}%` }} /></span><b>{r.pts}</b></td>
                  <td className="form"><span className="lx-pips">{r.form.map((e, j) => {
                    const s = resultOf(e);
                    const m = p.on(`${r.name}|${e.day}`, { of: r.name, e }, () => openClub(r.name));
                    return <button key={e.day} type="button" data-mark tabIndex={i || j ? -1 : 0} className={`pip ${s}`} {...m} onClick={(c) => { c.stopPropagation(); m.onClick(c); }} aria-label={`${RESULT[s]} ${e.gf}–${e.ga}, ${e.home ? 'home to' : 'away to'} ${e.opp}`}>{s}</button>;
                  })}</span></td>
                </tr>
              ))}
            </tbody>
          </table>
          {p.tip(({ of, e }) => (
            <>
              <p className="tip-name">{RESULT[resultOf(e)]} {e.gf}–{e.ga}</p>
              <p>{of}, {e.home ? 'home to' : 'away to'} {e.opp}, {dayOf({ day: e.day } as Game)}</p>
              {Number.isFinite(e.xf) && Number.isFinite(e.xa) && <p className="num">xG {e.xf.toFixed(1)} to {e.xa.toFixed(1)}</p>}
            </>
          ))}
          {whole && <p className="chart-key">{(['cup', 'off', 'down'] as const).filter((m) => marks.includes(m)).map((m) => <span key={m}><i className={`lx-zone ${m}`} />{m === 'off' ? MEANS[m] : `${MEANS[m]}s`}</span>)}<span><i className="pip W" aria-hidden="true">W</i>Form: the last five, the latest on the right</span></p>}
        </div>
      ))}
    </ChartPlate>
  );
}

/** Where a club stands, for the picker and its page. */
export const standingOf = (table: readonly Standing[] | null, club: string) => table?.find((r) => r.name === club) ?? null;
