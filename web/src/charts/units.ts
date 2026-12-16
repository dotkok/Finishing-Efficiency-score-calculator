/**
 * What kind of number each measure is. A table that mixes "a game" with "this
 * season" has to say which is which on every line, so each measure in
 * charts/measures.ts and out.ts has its kind here: the tag beside its name,
 * and the sentence behind the tag.
 *
 * A measure per 90 minutes can also be told as the season's own count, which
 * is what it was made from: `seasonOf` turns it back.
 */
export type Unit = 'p90' | 'season' | 'share' | 'touches' | 'shot' | 'shots' | 'score' | 'part';

const KIND: Record<Unit, string[]> = {
  p90: ['rec', 'tkl', 'int', 'clr', 'blk', 'ff', 'll', 'ffa', 'lla', 'net', 'aw90', 'pax', 'pp', 'opph', 'lng', 'crs', 'xa90', 'kp', 'pc', 'cd', 'dt90', 'dw90', 'npx90', 'nsh90', 'xgd', 'g90', 'xg90', 'sh90'],
  season: ['gt', 'at', 'xa', 'a', 'owed', 'goals', 'dt', 'npx', 'nsh', 'big', 'gls', 'xg', 'gmx', 'sh', 'min', 'npg', 'bc'],
  share: ['gw', 'aw', 'cmp', 'exp', 'oppp', 'dw', 'poss', 'bcr', 'conv', 'sot'],
  touches: ['lost'],
  shot: ['xps', 'xgps'],
  shots: [],
  score: ['fes', 'off', 'on'],
  part: ['WGP', 'SSQ', 'CE', 'BCC'],
};
const of = new Map<string, Unit>((Object.keys(KIND) as Unit[]).flatMap((u) => KIND[u].map((id) => [id, u] as const)));
/** null where the number needs no telling (how far up the pitch). */
export const unitOf = (id: string): Unit | null => of.get(id) ?? (id.startsWith('s-') ? 'score' : null);

/** The tag itself. */
export const UNIT_TAG: Record<Unit, string> = {
  p90: 'per 90', season: 'season total', share: 'share', touches: 'per 100 touches', shot: 'per shot', shots: 'shots', score: 'out of 10', part: '0 to 1',
};
/** What it means, in a sentence. */
export const UNIT_SAYS: Record<Unit, string> = {
  p90: 'For every 90 minutes played, so two players with different minutes compare fairly.',
  season: 'Counted over the whole season so far, so whoever has played more has had more time to add to it.',
  share: 'Out of all the times it was tried, however many minutes were played.',
  touches: 'For every 100 touches of the ball.',
  shot: 'The average of one shot.',
  shots: 'A count of shots.',
  score: 'A score from 0 to 10, where 5 is the average for the position.',
  part: 'One part of the finishing score, from 0, the lowest in this view, to 1, the highest.',
};
/** A finishing score is stretched over the view instead. */
export const FES_SAYS = 'A score from 0 to 10, from the lowest in this view to the highest.';

/** Made by evening out the ball, so there is no season count behind it. */
const ADJUSTED = new Set(['ffa', 'lla', 'xgd', 'pax']);
/** Not whole things: these keep a decimal. */
const FINE = new Set(['xa90', 'npx90', 'xg90']);
/** The season's own count behind a number per 90 minutes, read out; null where there is none. */
export function seasonOf(id: string, v: number, minutes: number): string | null {
  if (unitOf(id) !== 'p90' || ADJUSTED.has(id) || !Number.isFinite(v) || !(minutes > 0)) return null;
  const n = (v * minutes) / 90;
  return FINE.has(id) ? n.toFixed(1) : Math.round(n).toLocaleString('en-GB');
}
