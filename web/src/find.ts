/**
 * Why a player is not on the board, and what would bring them back.
 * ==================================================================
 * A board shows whoever its filters let through, so a search that finds
 * nobody has a reason, and it is almost never "no such player": too few
 * minutes, another position, a league switched off, too few shots. This file
 * works that reason out for anyone in the season, scored or not, and gives
 * the change of filters that undoes it (ui/Missing.tsx says it and offers it).
 *
 * Everyone in the season comes from its FES table (players.json), which the
 * app already had: a row for every player used, with minutes and a listed
 * position. It lists a defender only as a defender, so until the list of
 * those under 450 minutes is here too (few.json), one is found under both
 * kinds.
 *
 * Nothing here scores or ranks anyone. web/tests/find.test.ts holds it to that.
 */
import type { Dataset } from './data.ts';
import type { Filters } from './model.ts';
import { flat, FLOORS, isLive, keyOf, MINUTES, nameMatch, theLeague } from './model.ts';
import type { OutData, OutRow } from './out.ts';
import { ALL } from './out.ts';

/** A season's scores start at five full matches (outfield.py MIN_MINUTES). */
export const NEED = 450;

/** Anyone in the season, scored or not. */
export interface Someone {
  key: string; pid: number; name: string; squad: string; league: string;
  /** As the season's table lists them: D, M, F, F M or GK. */
  pos: string;
  keeper: boolean;
  /** The positions (0-3) they are looked for under. */
  roles: number[];
  mins: number; games: number; shots: number; goals: number; xg: number; xa: number;
  /** Their place among the scored; null without enough minutes, and for a goalkeeper. */
  row: OutRow | null;
}

const ROLES: Record<string, number[]> = { D: [0, 1], M: [2], F: [3], 'F M': [2, 3], GK: [] };
/** A listed position in a word. */
export const POS_WORD: Record<string, string> = { D: 'defender', M: 'midfielder', F: 'forward', 'F M': 'forward or midfielder', GK: 'goalkeeper' };
export const POS_TAG: Record<string, string> = { D: 'DF', M: 'MF', F: 'FW', 'F M': 'FW', GK: 'GK' };

/**
 * Everyone the season's table holds, once each: their longest stay where they
 * moved league. `few` is the list of those under 450 minutes when it is here:
 * it knows a full-back from a centre-back.
 */
export function everyone(d: Pick<Dataset, 'players'>, out: OutData | null, few: ReadonlyMap<number, OutRow> | null = null): Someone[] {
  const seen = new Map<string | number, Someone>();
  for (const r of d.players) {
    const pid = Number(/^bz(\d+)-/.exec(r._us_id)?.[1]) || 0;
    const row = (pid && out?.byPid.get(pid)) || null;
    const mins = Number.isFinite(r.Time) ? r.Time : 0;
    const was = seen.get(pid || r._us_id);
    if (was && (was.row || was.mins >= mins)) continue;
    seen.set(pid || r._us_id, {
      key: row ? row.key : keyOf(r.Player, r.Squad, r.League), pid, name: r.Player,
      squad: row ? row.squad : r.Squad, league: row ? row.league : r.League,
      pos: r.Pos, keeper: r.Pos === 'GK', roles: row ? [row.role] : few?.has(pid) ? [few.get(pid)!.role] : ROLES[r.Pos] ?? [],
      mins: row ? row.c.min : mins, games: r.Games, shots: r.Sh, goals: r.Gls, xg: r.xG, xa: r.xA, row,
    });
  }
  return [...seen.values()];
}

// ── finding a name ──────────────────────────────────────────────────────

/** Letters apart, a swap of two neighbours counting once; `most` is where it stops caring. */
export function apart(a: string, b: string, most: number): number {
  if (Math.abs(a.length - b.length) > most) return most + 1;
  let [p2, p1]: [number[], number[]] = [[], Array.from({ length: b.length + 1 }, (_, i) => i)];
  for (let i = 1; i <= a.length; i++) {
    const row = [i];
    for (let j = 1; j <= b.length; j++) {
      row[j] = Math.min(p1[j] + 1, row[j - 1] + 1, p1[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) row[j] = Math.min(row[j], p2[j - 2] + 1);
    }
    [p2, p1] = [p1, row];
  }
  return p1[b.length];
}

/** For a name nobody has: the players whose name is a slip or two away. */
export function nearly(q: string, all: readonly Someone[], most = 3): Someone[] {
  const f = flat(q);
  if (f.length < 4) return [];
  const slips = f.length >= 7 ? 2 : 1;
  const hits: { s: Someone; d: number }[] = [];
  for (const s of all) {
    const nm = flat(s.name);
    const d = Math.min(...[nm, ...nm.split(' ')].map((w) => (w.length >= 4 ? apart(f, w, slips) : 9)));
    if (d <= slips) hits.push({ s, d });
  }
  return hits.sort((a, b) => a.d - b.d || b.s.mins - a.s.mins).slice(0, most).map((h) => h.s);
}

// ── the reason, and the way back ────────────────────────────────────────

export interface Miss {
  who: Someone;
  /** Each reason as the end of a sentence that starts with their name. */
  why: string[];
  /** The main one in two or three words, for a chip. */
  short: string;
  /** The filters that let them in; null when no filter can. */
  fix: Partial<Filters> | null;
  /** What the button says. */
  act: string;
}

const list = (v: string[]) => (v.length > 1 ? `${v.slice(0, -1).join(', ')} and ${v[v.length - 1]}` : v[0] ?? '');
const n = (v: number) => Math.round(v).toLocaleString('en-GB');
const many = (v: number, w: string) => `${n(v)} ${w}${Math.round(v) === 1 ? '' : 's'}`;

/** Why the board of scores leaves them out. Null: it does not. */
export function whyNotScored(s: Someone, f: Filters, out: OutData): Miss | null {
  const why: string[] = [];
  const act: string[] = [];
  const fix: Partial<Filters> = {};
  let short = '';
  const say = (w: string, chip: string) => { why.push(w); short ||= chip; };
  if (s.keeper) return { who: s, why: ['is a goalkeeper, and Inchstone scores outfield players only'], short: 'goalkeeper', fix: null, act: '' };
  if (!s.row) {
    if (f.mins !== 0) {
      if (s.mins >= NEED) say(`has ${n(s.mins)} minutes this season, but not ${NEED} at any one club, where the list starts`, 'split between clubs');
      else say(`has played ${many(s.mins, 'minute')} this season, and the list starts at ${n(f.mins)}`, many(s.mins, 'minute'));
      fix.mins = 0;
      act.push('show players from 0 minutes');
    }
  } else if (s.mins < f.mins) {
    say(`has played ${n(s.mins)} minutes, and the filter keeps players with ${n(f.mins)} or more`, many(s.mins, 'minute'));
    fix.mins = NEED;
    act.push(`lower the minutes to ${NEED}`);
  }
  if (f.role !== ALL && !s.roles.includes(f.role)) {
    const to = s.roles[0];
    say(s.row || s.pos !== 'D' ? `plays with the ${out.roles[to].many}, not the ${out.roles[f.role].many}` : `is listed as a defender, not with the ${out.roles[f.role].many}`, out.roles[to].name);
    fix.role = to;
    act.push(`show the ${out.roles[to].many}`);
  }
  if (f.leagues.length && !f.leagues.includes(s.league)) {
    say(`plays in ${theLeague(s.league)}, which is filtered out`, s.league);
    fix.leagues = [...f.leagues, s.league];
    act.push(`add ${theLeague(s.league)}`);
  }
  if (s.row && f.by === 'fin' && !Number.isFinite(s.row.c.fes)) {
    say('has ten shots or fewer, too few for a Finishing score', 'no Finishing score');
    fix.by = 'all';
    act.push('rank by Overall');
  }
  return why.length ? { who: s, why, short, fix, act: list(act) } : null;
}

/** Why the finishing board (FES) leaves them out, in a season it scores live. Null: it does not. */
export function whyNotFinishing(s: Someone, f: Filters): Miss | null {
  if (s.keeper) return { who: s, why: ['is a goalkeeper, and finishing is scored for outfield players only'], short: 'goalkeeper', fix: null, act: '' };
  if (!(s.shots > 0)) return { who: s, why: ['has not taken a shot this season, so there is no finishing to score'], short: 'no shots', fix: null, act: '' };
  const why: string[] = [];
  const act: string[] = [];
  const fix: Partial<Filters> = {};
  let short = '';
  const say = (w: string, chip: string) => { why.push(w); short ||= chip; };
  if (s.shots <= f.floor) {
    const to = FLOORS(f.season).filter((v) => v < s.shots).pop() ?? 0;
    say(`has taken ${many(s.shots, 'shot')}, and this board keeps players with more than ${f.floor}`, many(s.shots, 'shot'));
    fix.floor = to;
    act.push(to ? `lower the shots to ${to}` : 'show anyone with a shot');
  }
  if (f.pos === 'F' && !s.pos.includes('F')) {
    say(`is listed as a ${POS_WORD[s.pos] ?? 'defender or midfielder'}, and this board shows forwards`, POS_WORD[s.pos] ?? 'not a forward');
    fix.pos = 'FMD';
    act.push('show every outfield player');
  }
  if (f.minutes > 0 && s.mins < f.minutes) {
    const to = MINUTES(f.season).filter((v) => v <= s.mins).pop() ?? 0;
    say(`has played ${many(s.mins, 'minute')}, and the filter keeps players with ${n(f.minutes)} or more`, many(s.mins, 'minute'));
    fix.minutes = to;
    act.push(to ? `lower the minutes to ${to}` : 'allow any minutes');
  }
  if (f.leagues.length && !f.leagues.includes(s.league)) {
    say(`plays in ${theLeague(s.league)}, which is filtered out`, s.league);
    fix.leagues = [...f.leagues, s.league];
    act.push(`add ${theLeague(s.league)}`);
  }
  return why.length ? { who: s, why, short, fix, act: list(act) } : null;
}

export interface Answer {
  /** Players the search finds that the filters leave out, the likeliest first. */
  misses: Miss[];
  /** Nobody at all has that name: did they mean one of these? */
  near: Someone[];
}

/**
 * What a search that came up short should be told. `out` is the season's
 * scores where the board is Inchstone's, null where it is FES's. A club's
 * name finds its players only when no player answers to it.
 */
export function whereAre(q: string, all: readonly Someone[], f: Filters, out: OutData | null): Answer {
  const f0 = flat(q);
  if (f0.length < 2) return { misses: [], near: [] };
  let hits = all.map((s) => ({ s, m: nameMatch(s.name, q, s.squad) })).filter((h) => h.m >= 0);
  if (!hits.length) hits = all.filter((s) => flat(s.squad).includes(f0)).map((s) => ({ s, m: 5 }));
  hits.sort((a, b) => a.m - b.m || b.s.mins - a.s.mins);
  const misses = hits.map((h) => (out ? whyNotScored(h.s, f, out) : isLive(f.season) ? whyNotFinishing(h.s, f) : null)).filter((m): m is Miss => !!m);
  return { misses, near: hits.length ? [] : nearly(q, all) };
}

const also = (w: string) => w.replace(/^plays /, 'They also play ').replace(/^is /, 'They are also ').replace(/^has (played|taken) /, 'They have also $1 ').replace(/^has /, 'They also have ');
/** The whole reason, without the name it starts with: a sentence each. */
export const reasonOf = (m: Miss) => `${m.why.map((w, i) => (i ? also(w) : w)).join('. ')}.`;
