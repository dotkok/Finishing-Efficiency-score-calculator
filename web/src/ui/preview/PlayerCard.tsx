/**
 * A player on a card, with their photo standing out of its ring. Two of them:
 * the one that comes when they are pointed at, with their seven scores, and
 * the smaller one that stays on the shelf once they are pinned.
 */
import type { ReactNode } from 'react';
import type { Ranked } from '../../model.ts';
import type { LensId } from '../../out.ts';
import { lensOf, SKILLS } from '../../out.ts';
import { DepthCard, z } from '../../spatial/components/DepthCard.tsx';
import { Bust } from '../Bust.tsx';
import { Tag } from '../OutBoard.tsx';
import { LeagueTag, ord, say } from '../primitives.tsx';

type Board = readonly Ranked[];
const known = (v: number | null | undefined): v is number => v !== null && v !== undefined && Number.isFinite(v);
/** Every position's scores on each of the seven, gathered once for a board and not for every card. */
const boards = new WeakMap<Board, Map<string, number[]>>();
function rolesOf(board: Board) {
  let m = boards.get(board);
  if (m) return m;
  boards.set(board, (m = new Map()));
  for (const r of board) {
    r.o!.s.forEach((v, i) => {
      if (!known(v)) return;
      const k = `${r.o!.role} ${i}`;
      const at = m!.get(k);
      if (at) at.push(v);
      else m!.set(k, [v]);
    });
  }
  return m;
}
/** Their place on one of the seven, among their own position on this board. */
function placeOn(board: Board, r: Ranked, i: number) {
  const v = r.o!.s[i];
  if (!known(v) || r.few || r.off) return null;
  const all = rolesOf(board).get(`${r.o!.role} ${i}`)!;
  return { at: 1 + all.filter((x) => x > v).length, of: all.length };
}
const placed = (r: Ranked, many: string) => (r.few ? `${Math.round(r.o!.c.min)} minutes, too few to rank` : r.off || !r.rank ? 'Not placed on this board' : `${ord(r.rank)} of ${r.of} ${many}`);

const Who = ({ r, many }: { r: Ranked; many: string }) => (
  <div className="pc-who sp-z" style={z(20)}>
    <p className="pc-name">{r.name}</p>
    <p className="pc-club"><Tag r={r} />{`${r.squad}\u00a0·\u00a0`}<LeagueTag league={r.league} short /></p>
    <p className="pc-place">{placed(r, many)}</p>
  </div>
);
const Score = ({ r, by }: { r: Ranked; by: LensId }) => (
  <p className="pc-score sp-z" style={z(38)}><b>{say(r)}</b><span>{by === 'fin' ? 'FES' : lensOf(by).name}</span></p>
);
const Face = ({ r }: { r: Ranked }) => <span className="pc-face sp-z" style={z(10)}><Bust key={r.o!.pid} pid={r.o!.pid} name={r.name} /></span>;

export function PlayerCard({ r, board, many, by, skill, against, says, tap }: {
  r: Ranked; board: Board;
  /** Their position's name: forwards. */
  many: string;
  by: LensId;
  /** The score pointed at. */
  skill?: number;
  /** Whoever is pinned, to be measured against. */
  against?: Ranked | null;
  /** What the chart they were pointed at on says of them, and what pressing there does. */
  says?: ReactNode; tap?: ReactNode;
}) {
  const s = r.o!.s;
  const top = SKILLS.filter((l) => known(s[l.i])).sort((a, b) => s[b.i]! - s[a.i]!)[0];
  const l = skill === undefined ? top : SKILLS.find((x) => x.i === skill);
  const at = l && placeOn(board, r, l.i);
  const same = against && against.o!.role === r.o!.role;
  // on the score pointed at, where one is: it is read straight after their number on it
  const on = (q: Ranked) => (skill === undefined ? q.fes : q.o!.s[skill] ?? NaN);
  const gap = against && Number.isFinite(on(against)) && Number.isFinite(on(r)) ? Math.round(on(r) * 10) / 10 - Math.round(on(against) * 10) / 10 : NaN;
  return (
    <DepthCard className="pc" data-who={r.key}>
      <div className="pc-top"><Face r={r} /><Who r={r} many={many} /><Score r={r} by={by} /></div>
      <div className="pc-low sp-z" style={z(14)}>
        <span className="pc-seven" role="img" aria-label={SKILLS.map((x) => `${x.name} ${known(s[x.i]) ? s[x.i]!.toFixed(1) : 'none'}`).join(', ')}>
          {SKILLS.map((x) => (
            <i key={x.id} className={x === l ? 'on' : undefined}>
              <b style={{ height: `${(s[x.i] ?? 0) * 10}%` }} />
              {against && known(against.o!.s[x.i]) && <u style={{ bottom: `${against.o!.s[x.i]! * 10}%` }} />}
            </i>
          ))}
        </span>
        <p>
          {l && <span>{skill === undefined && 'Best at '}{skill === undefined ? l.name.toLowerCase() : l.name} <b className="num">{known(s[l.i]) ? s[l.i]!.toFixed(1) : '—'}</b>{at && <>, {ord(at.at)} of {at.of}</>}</span>}
          {against && Number.isFinite(gap) && <span className="pc-gap">{Math.abs(gap) < 0.05 ? 'Level with' : <><b className="num">{Math.abs(gap).toFixed(1)}</b> {gap > 0 ? 'ahead of' : 'behind'}</>} {against.name}{skill === undefined && (by === 'all' ? ' overall' : ` on ${lensOf(by).name.toLowerCase()}`)}{same ? '' : ', each among their own'}</span>}
        </p>
      </div>
      {(says || tap) && <div className="pc-says sp-z" style={z(12)}>{says && <div className="num">{says}</div>}{tap && <p>{tap}</p>}</div>}
    </DepthCard>
  );
}

export function PinnedCard({ r, many, by, tone, onOpen, onDrop, boxRef }: {
  r: Ranked; many: string; by: LensId; tone: 'a' | 'b'; onOpen: () => void; onDrop: () => void; boxRef?: (el: HTMLDivElement | null) => void;
}) {
  return (
    <DepthCard className={`pc pin ${tone}`} sheets={1} data-who={r.key} boxRef={boxRef} onClick={onOpen}>
      <div className="pc-top"><Face r={r} /><Who r={r} many={many} /><Score r={r} by={by} /></div>
      <div className="pc-acts sp-z" style={z(24)}>
        <button type="button" className="link" onClick={(e) => { e.stopPropagation(); onOpen(); }}>Open page<span className="sr"> of {r.name}</span></button>
        <button type="button" className="pc-x" aria-label={`Let go of ${r.name}`} title="Let go" onClick={(e) => { e.stopPropagation(); onDrop(); }}>
          <svg viewBox="0 0 16 16" width="11" height="11" aria-hidden="true"><path d="M3 3l10 10M13 3L3 13" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" /></svg>
        </button>
      </div>
    </DepthCard>
  );
}
