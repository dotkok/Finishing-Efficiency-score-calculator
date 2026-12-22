/**
 * Everyone who has played, but not enough to be ranked: under 450 minutes
 * (2026-12-15, asked for after Gavi and half of Chelsea's season could not be
 * found). They stand under the board in rows of their own, most played first,
 * with their minutes where a rank would be. Nobody on the board above moves
 * for them: each is read off the ranked players' scale (out.ts listFew).
 */
import { useEffect, useRef, useState } from 'react';
import { NEED } from '../find.ts';
import type { Ranked } from '../model.ts';
import type { LensId, Role } from '../out.ts';
import { LENSES } from '../out.ts';
import { Item, Row } from './OutBoard.tsx';

const STEP = 25;

export function FewBoard({ rows, role, searching, selected, second, onSelect, onPress, by }: {
  rows: readonly Ranked[]; role: Role;
  /** The list is only those a search has found. */
  searching: boolean;
  selected: string | null; second?: string | null; onSelect: (key: string) => void;
  /** Pressing a row of the table (OutBoard.tsx). */
  onPress?: (key: string) => void; by: LensId;
}) {
  const [shown, setShown] = useState(STEP);
  useEffect(() => setShown(STEP), [rows]);
  // the selected row stays visible: grow the list to reach it
  useEffect(() => {
    const at = selected ? rows.findIndex((r) => r.key === selected) : -1;
    if (at >= 0) setShown((s) => (at >= s ? Math.ceil((at + 1) / STEP) * STEP : s));
  }, [selected, rows]);
  const pick = useRef(onSelect);
  pick.current = onPress ?? onSelect;
  const [select] = useState(() => (key: string) => pick.current(key));
  if (!rows.length) return null;
  const list = rows.slice(0, shown);
  return (
    <section className="fewmin" id="few" aria-labelledby="few-h">
      <header className="fewmin-head">
        <h2 id="few-h" className="ctitle">Under {NEED} <em>minutes</em></h2>
        <p>{searching ? `${rows.length} found here` : `${rows.length} ${role.many}`} with too few minutes to rank, the most played first; the first figure is their minutes. Scores from so little time are pulled towards 5, the average, so read them with care. Nobody’s rank changes because of them.</p>
      </header>
      <table className="lb">
        <thead>
          <tr>
            <th scope="col" className="n"><span className="th" title="Minutes played this season">Min</span></th>
            <th scope="col" className="l"><span className="th">Player</span></th>
            {LENSES.map((l) => <th key={l.id} scope="col" className={l.id === by ? 'fes' : 'n'}><span className="th" title={`${l.name}: ${l.what}`}>{l.col}</span></th>)}
          </tr>
        </thead>
        <tbody>{list.map((r) => <Row key={r.key} r={r} on={r.key === selected} second={r.key === second} by={by} onSelect={select} />)}</tbody>
      </table>
      <ol className="lb-list" aria-label={`Players under ${NEED} minutes`}>
        {list.map((r) => <Item key={r.key} r={r} on={r.key === selected} by={by} onSelect={onSelect} />)}
      </ol>
      <div className="lb-foot">
        <p className="kicker num">{Math.min(shown, rows.length)} of {rows.length}</p>
        <div className="lb-tools">
          {shown < rows.length && <button type="button" className="pill" onClick={() => setShown((s) => s + STEP)}>Show {Math.min(STEP, rows.length - shown)} more</button>}
        </div>
      </div>
    </section>
  );
}
