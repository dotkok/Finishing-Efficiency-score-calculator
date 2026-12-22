/**
 * The four parts behind a Finishing score. The published scores carry only
 * the one number, so the parts are worked out here as the score itself was:
 * the app's own engine, on the season's outfield players with more than ten
 * shots (outfield.py fes_scores). They are used only if every score comes out
 * as published; two files from different days would not, and then nobody has
 * parts rather than wrong ones.
 */
import { useEffect, useState } from 'react';
import { loadDataset } from '../../data.ts';
import type { PlayerRow } from '../../engine/fes.ts';
import { queryPlayers, rankPopulation } from '../../engine/fes.ts';
import type { CompKey } from '../../model.ts';
import { COMPONENTS, keyOf } from '../../model.ts';
import type { OutData, OutRow } from '../../out.ts';

/** How far ahead of their position a player is on each part, 0 to 100, as `p` is for the other scores; null without a score. */
export type FinParts = (o: OutRow) => (number | null)[] | null;

const FLOOR = 10;

export function finParts(out: Pick<OutData, 'rows'>, players: readonly PlayerRow[]): FinParts | null {
  const scored = new Map(rankPopulation(queryPlayers(players, { positions: ['F', 'M', 'D'], minShots: FLOOR }))
    .map((s) => [keyOf(s.row.Player, s.row.Squad, s.row.League), s]));
  const field = out.rows.filter((r) => Number.isFinite(r.c.fes));
  if (!field.length || !field.every((r) => Math.abs((scored.get(r.key)?.fes3 ?? NaN) - r.c.fes) < 0.0015)) return null;
  const all = (role: number, k: CompKey) => field.filter((r) => r.role === role).map((r) => scored.get(r.key)![k]).filter(Number.isFinite);
  const kept = new Map<string, number[]>();
  const among = (role: number, k: CompKey) => {
    const at = `${role} ${k}`;
    if (!kept.has(at)) kept.set(at, all(role, k));
    return kept.get(at)!;
  };
  return (o) => {
    const s = Number.isFinite(o.c.fes) ? scored.get(o.key) : undefined;
    if (!s) return null;
    return COMPONENTS.map(({ k }) => {
      const them = among(o.role, k);
      // the middle of a tie, as outfield.py places everyone
      const at = them.filter((x) => x < s[k]).length + them.filter((x) => x === s[k]).length / 2;
      return them.length && Number.isFinite(s[k]) ? Math.round((100 * at) / them.length) : null;
    });
  };
}

const kept = new WeakMap<OutData, Promise<FinParts | null>>();
/** The season's FES table is about 85 KB on the wire, so only when a score's card is asked for. */
function loadFin(out: OutData) {
  let p = kept.get(out);
  if (!p) {
    p = loadDataset('2026').then((d) => finParts(out, d.players));
    p.catch(() => kept.delete(out));
    kept.set(out, p);
  }
  return p;
}
/** Undefined until they have come; null if they cannot be had. */
export function useFin(out: OutData): FinParts | null | undefined {
  const [f, set] = useState<{ of: FinParts | null }>();
  useEffect(() => {
    let on = true;
    loadFin(out).then((of) => on && set({ of }), () => on && set({ of: null }));
    return () => { on = false; };
  }, [out]);
  return f && f.of;
}
