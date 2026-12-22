/** The Leagues page's figures. Made-up players, but for the last two, which check today's files when they are here. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import type { Ranked, ZoneDoc } from '../src/model.ts';
import type { Game, OutRow } from '../src/out.ts';
import { at, byMinutes, clubCounts, clubsOf, evenShare, formOf, goalFigures, handsOf, knownFor, moveOf, placeIn, realGap, standing, strengths, styleOf, theBest } from '../src/views/leagues/figures.ts';

const o = (name: string, squad: string, league: string, min: number, s0: number | null, c: Record<string, number> = {}): OutRow =>
  ({ key: `${name}|${squad}|${league}`, pid: 0, name, squad, league, role: 0, tag: '', also: [], guess: false, s: [s0, 5, 5, 5, 5, 5, null], p: [], c: { min, ...c } });
const r = (x: OutRow, rank: number, all = 5): Ranked =>
  ({ key: x.key, name: x.name, squad: x.squad, league: x.league, rank, fes: all, all, pct: 0, comps: { WGP: NaN, SSQ: NaN, CE: NaN, BCC: NaN }, o: x });

test('an average counts players by their minutes, and leaves out who has no figure', () => {
  const rows = [o('a', 'A', 'X', 900, 8), o('b', 'A', 'X', 300, 4), o('c', 'A', 'X', 5000, null)];
  assert.equal(byMinutes(rows, (x) => x.s[0]), 7);
  assert.ok(Number.isNaN(byMinutes([], (x) => x.s[0])));
  assert.equal(at([1, 2, 3, 4], 0.5), 2.5);
  assert.ok(Number.isNaN(at([], 0.5)));
});

test('an even share goes by clubs, and a mover inside the league adds none', () => {
  const clubs = clubCounts([{ league: 'X', squad: 'A' }, { league: 'X', squad: 'B' }, { league: 'X', squad: 'A,B' }, { league: 'Y', squad: 'C' }]);
  assert.deepEqual([...clubs], [['X', 2], ['Y', 1]]);
  assert.deepEqual([...evenShare(30, clubs)], [['X', 20], ['Y', 10]]);
});

test('a club is its players, and a mover belongs to neither of theirs', () => {
  const [a, b, c, d] = [o('a', 'A', 'X', 900, 8), o('b', 'A', 'X', 300, 4), o('c', 'B', 'X', 900, 9), o('d', 'A,B', 'X', 900, 1)];
  const board = [r(c, 1, 9), r(a, 2, 7), r(b, 3, 3), r(d, 4, 1)];
  const clubs = clubsOf(board, new Set(theBest(board, 2).map((x) => x.key)), 2);
  assert.deepEqual(clubs.map((x) => [x.name, x.rows.length, x.all, x.s[0], x.best, x.thin]), [['B', 1, 9, 9, 1, true], ['A', 2, 6, 7, 1, false]]);
  // too few players: shown, and never placed above a club that has enough
  assert.equal(placeIn(clubs, clubs[0], (x) => x.all), 0);
  assert.equal(placeIn(clubs, clubs[1], (x) => x.all), 1);
});

test('a gap between leagues is real only when shuffled clubs would not make it', () => {
  const lg = Array.from({ length: 60 }, (_, i) => `L${i % 3}`);
  const noise = Array.from({ length: 60 }, (_, i) => Math.sin(i * 12.9898) * 43758.5453 % 1);
  assert.equal(realGap(noise, lg), false);
  assert.equal(realGap(noise.map((v, i) => v + (i % 3 === 0 ? 3 : 0)), lg), true);
  assert.equal(realGap(noise, lg), realGap(noise, lg));
  assert.equal(realGap([1, 2, 3], ['a', 'b', 'c']), false);
});

test('style is the typical club, and says what a league leads in', () => {
  const rows = ['X', 'Y'].flatMap((lg) => Array.from({ length: 12 }, (_, i) => o(`p${i}`, `${lg}${i}`, lg, 900, 5, { clr: (lg === 'X' ? 4 : 1) + (i % 3) * 0.1 })));
  const clubs = clubsOf(rows.map((x) => r(x, 0)), new Set(), 1);
  const style = styleOf(clubs, [{ id: 'clr', label: 'Clearances', f: String, get: (x) => x.c.clr }], ['X', 'Y']);
  assert.ok(Math.abs(style[0].v.get('X')! - 4.1) < 1e-9);
  assert.ok(style[0].real && style[0].z.get('X')! > 0.9);
  assert.deepEqual(knownFor(style, 'X'), ['most clearances']);
  assert.deepEqual(knownFor(style, 'Y'), ['fewest clearances']);
});

test('goals: shares are of the goals, and what a source does not say stays unsaid', () => {
  const doc = { agg: { X: {
    matches: 10, all: [250, 30, 28], nonPenalty: [245, 26, 24], penalties: null, bigChances: null, headers: [40, 6, 5], zones: [], far: null, mouth: [],
    by: [{ id: 'situation', label: '', rows: [['Open play', 180, 20, 18], ['From a corner', 40, 4, 4], ['Set piece', 25, 1, 1], ['Direct free kick', 25, 1, 1]] }, { id: 'distance', label: '', rows: [['Under 6 m', 30, 9, 9], ['6-12 m', 60, 9, 8], ['18-25 m', 60, 2, 2], ['25 m and over', 40, 1, 1]] }],
  } } } as unknown as ZoneDoc;
  const g = goalFigures(doc, 'X')!;
  assert.deepEqual([g.goalsAMatch, g.shotsAMatch, g.setPieces, g.headers, g.close, g.far], [3, 25, 0.2, 0.2, 0.6, 0.1]);
  assert.ok(Number.isNaN(g.pens));
  assert.equal(goalFigures(doc, 'Y'), null);
  const h = handsOf([o('a', 'A', 'X', 1, 5, { gm: 3, ga: 1, gs: 2 }), o('b', 'A', 'X', 1, 5, { gm: 2, ga: 0, gs: 0 })]).get('X')!;
  assert.deepEqual([h.goals, h.hands], [2, 4]);
});

test('a club’s form leaves out matches a new signing played elsewhere', () => {
  const g = (day: string, opp: string, all: number, mins = 90): Game => ({ day, opp, home: true, mins, x: 0, y: 0, s: { all }, g: 0, a: 0 });
  const games = new Map<number, Game[]>();
  for (let p = 1; p <= 7; p++) games.set(p, [g('08-20', 'Q', 6), g('08-27', 'Z', 4)]);
  games.set(8, [g('08-20', 'Elsewhere', 10), g('08-27', 'Z', 4)]);
  games.set(9, [g('09-09', 'Alone', 10)]);
  const f = formOf([1, 2, 3, 4, 5, 6, 7, 8, 9], games, 'all', (x) => Date.parse(`2026-${x.day}`));
  assert.deepEqual(f.map((x) => [x.day, x.opp, x.v, x.run]), [['08-20', 'Q', 6, 6], ['08-27', 'Z', 4, 5]]);
  assert.ok(Number.isNaN(moveOf(f)));
});

test('standing reads as words, and strength skips the movers', () => {
  const v = new Map([['a', 3], ['b', 2], ['c', 1]]);
  assert.deepEqual(['a', 'b', 'c', 'd'].map((k) => standing(v, k)), ['the most of the three', '2nd of the three', 'the fewest of the three', '']);
  assert.equal(standing(v, 'b', { top: 'the widest', low: 'the closest', by: 'widest' }), '2nd widest of the three');
  assert.deepEqual(strengths([o('a', 'A', 'X', 900, 5, { xgd: 1 }), o('b', 'A', 'X', 300, 5, { xgd: -1 }), o('c', 'A,B', 'X', 900, 5, { xgd: 9 })]), [{ name: 'A', league: 'X', v: 0.5 }]);
});

// ── today's files: the module against a count made the long way ─────────
const dir = new URL('../public/data/2026/', import.meta.url);
const here = existsSync(new URL('outfield.json', dir));
const read = (f: string) => JSON.parse(readFileSync(new URL(f, dir), 'utf8'));

test('today: a club’s average is what its rows in the file add up to', { skip: !here }, () => {
  const [h, ...recs] = read('outfield.json');
  const min = h.cols.indexOf('min');
  const raw = recs.filter((x: any) => x.k.endsWith('|Arsenal|Premier League'));
  let s = 0;
  let t = 0;
  for (const x of raw) if (x.s[0] !== null) { s += x.s[0] * x.c[min]; t += x.c[min]; }
  const rows = raw.map((x: any) => r(o(x.k.split('|')[0], 'Arsenal', 'Premier League', x.c[min], x.s[0]), 0));
  const [club] = clubsOf(rows, new Set(), 7);
  assert.equal(club.rows.length, raw.length);
  assert.ok(Math.abs(club.s[0] - s / t) < 1e-9);
});

test('today: every goal the moves count is a goal the shots count', { skip: !here || !existsSync(new URL('few.json', dir)) || !existsSync(new URL('zones.json', dir)) }, () => {
  const rows = ['outfield.json', 'few.json'].flatMap((f) => {
    const [h, ...recs] = read(f);
    return recs.map((x: any) => o('p', 'A', x.k.split('|')[2], 1, 5, Object.fromEntries(['gm', 'ga', 'gs'].map((k) => [k, x.c[h.cols.indexOf(k)] ?? 0]))));
  });
  const hands = handsOf(rows);
  const doc = read('zones.json') as ZoneDoc;
  // the two files can be a few days apart, and a player who changed leagues takes their goals along
  for (const lg of doc.leagues) assert.ok(Math.abs(hands.get(lg)!.goals - doc.agg[lg].nonPenalty[1]) <= 0.05 * doc.agg[lg].nonPenalty[1], lg);
});
