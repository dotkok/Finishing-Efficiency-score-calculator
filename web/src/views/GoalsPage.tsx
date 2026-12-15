/**
 * The goals behind the goals, as a page of its own: the moves at full width,
 * what they add up to across the season, and who builds them. The chart is
 * the same one the Overview carries (charts/GoalMoves.tsx); here it has the
 * room, and the numbers above it are counted live from the day's data.
 */
import { useEffect, useMemo, useState } from 'react';
import type { Ranked } from '../model.ts';
import type { OutData } from '../out.ts';
import { GoalMoves } from '../charts/GoalMoves.tsx';
import { loadGoals } from '../out.ts';

export function GoalsPage({ out, board, role, selected, onSelect, onPick, onProfile, onCompare }: {
  out: OutData; board: readonly Ranked[]; role: number; selected: string | null;
  onSelect: (k: string) => void; onPick: (pid: number) => void; onProfile: (pid: number) => void;
  /** Open Compare with this player as A. */
  onCompare: (pid: number) => void;
}) {
  // across every outfield player Inchstone scores, every position
  const all = useMemo(() => out.rows.reduce((t, r) => ({ gm: t.gm + (r.c.gm ?? 0), ga: t.ga + (r.c.ga ?? 0), gs: t.gs + (r.c.gs ?? 0) }), { gm: 0, ga: 0, gs: 0 }), [out]);
  const share = all.gm / Math.max(1, all.gm + all.ga + all.gs);
  // every goal from open play this season, whoever was in it
  const [total, setTotal] = useState<number | null>(null);
  useEffect(() => { loadGoals().then((d) => setTotal(d.total), () => setTotal(null)); }, []);
  const n = (v: number) => v.toLocaleString('en-GB');
  return (
    <div className="gp">
      <section className="gp-head" aria-labelledby="gp-h">
        <div>
          <p className="kicker">2026/27 · the top five leagues</p>
          <h1 id="gp-h">The goals behind the <em>goals</em></h1>
          <p className="lede">A goal goes up on the board with two names beside it, the scorer and the one who passed to them. Most moves have more players in them than that. Here is every touch of the ones that ended in a goal, attacking to the right.</p>
        </div>
        <dl className="abt-nums gp-nums">
          <div><dt>goals in the five leagues so far, penalties and own goals aside</dt><dd className="num">{total === null ? '…' : n(total)}</dd></div>
          <div><dt>times one of the {n(out.rows.length)} players scored here helped to build one and went home with neither the goal nor the assist</dt><dd className="num">{n(all.gm)}</dd></div>
          <div><dt>of their hands in those moves left nothing beside their name</dt><dd className="num">{Math.round(share * 100)}%</dd></div>
        </dl>
      </section>

      <section className="plate pad gp-main" aria-label="The moves">
        <GoalMoves out={out} role={role} board={board} selected={selected} onSelect={onSelect} onPick={onPick} onProfile={onProfile} onCompare={onCompare} finder />
      </section>
      <p className="hint gp-foot">The feed keeps the last few touches of each move, so the longest are cut short at the start. It records a run with the ball only from about 15 metres, and not how a loose ball travelled: those stretches are the thin dashes. Nor does it say where in the goal a shot went, so each goal is drawn to the middle and each miss just wide. Whole moves are kept for the leading players in each position; anyone else’s own goals are drawn from the shot, and everyone is counted in the numbers and in “Who builds them”. Own goals are left out.</p>
    </div>
  );
}
