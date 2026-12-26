/** A club's finishing (views/leagues/finish.ts): its goals against its chances. Made-up clubs, but for the last, which checks today's files when they are here. */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { existsSync, readFileSync } from 'node:fs';
import type { Ranked } from '../src/model.ts';
import type { Meeting, OutRow } from '../src/out.ts';
import { matchKey, readSides } from '../src/scores.ts';
import type { Ends } from '../src/views/leagues/ends.ts';
import { endsOf } from '../src/views/leagues/ends.ts';
import type { StyleMeasure } from '../src/views/leagues/figures.ts';
import { byMinutes, clubFigure, clubsOf, placeIn, styleOf } from '../src/views/leagues/figures.ts';
import { against, FIN, finishingOf, withFinishing } from '../src/views/leagues/finish.ts';
import { styleBehind } from '../src/views/leagues/five.ts';
import { gamesCard, layOut, monthName, monthsOf, struckOf } from '../src/views/leagues/made.ts';

const near = (a: number, b: number) => assert.ok(Math.abs(a - b) < 1e-9, `${a} is not ${b}`);
/** A goal as scores.json has it; only who was at home matters here. */
const goal = (home: 0 | 1) => [10, 0, home, 7, 0, 0, 0];
const raw = (clubs: string[], games: [string, string, string, number, number][]) =>
  [{ clubs }, ...games.map(([d, h, a, hg, ag]) => [`2026-${d}`, clubs.indexOf(h), clubs.indexOf(a), [...Array(hg).fill(goal(1)), ...Array(ag).fill(goal(0))]])];
const meet = (day: string, home: string, away: string, h: [xg: number, g: number], a: [xg: number, g: number]): Meeting =>
  ({ day, date: Date.parse(`2026-${day}T00:00:00Z`), home, away, h: { xg: h[0], n: 9, g: h[1] }, a: { xg: a[0], n: 9, g: a[1] } });
const man = (name: string, squad: string, min: number, fin: number | null, gls: number, xg: number, sh: number, league = 'X'): Ranked => {
  const o = { key: `${name}|${squad}|${league}`, pid: 0, name, squad, league, role: 0, tag: '', also: [], guess: false, s: [5, 5, 5, 5, 5, 5, fin], p: [], c: { min, gls, xg, sh } } as unknown as OutRow;
  return { key: o.key, name, squad, league, rank: 1, fes: 5, all: 5, pct: 0, comps: { WGP: NaN, SSQ: NaN, CE: NaN, BCC: NaN }, o };
};
const of = (all: Ends[], n: string) => all.find((e) => e.name === n)!;

test('goals are counted by the side they were for, and own goals are nobody’s', () => {
  const ends = endsOf([meet('09-01', 'A', 'B', [1.5, 3], [0.5, 1]), meet('09-08', 'B', 'A', [1, 0], [2, 1]), meet('09-15', 'A', 'B', [0.2, 0], [0.1, 0]), meet('09-22', 'B', 'A', [1, 1], [0.4, 0])], () => 'X');
  // of A's three on the first day one was an own goal; the last match was won by one, so it has no row
  const sides = readSides(raw(['A', 'B'], [['09-01', 'A', 'B', 2, 1], ['09-08', 'B', 'A', 0, 1], ['10-01', 'A', 'B', 1, 0]]));
  assert.deepEqual(sides.of.get(matchKey('09-01', 'A', 'B')), [2, 1]);
  const a = finishingOf(of(ends, 'A'), sides)!;
  assert.deepEqual([a.g, a.games!.map((m) => [m.opp, m.g])], [3, [['B', 2], ['B', 1], ['B', 0], ['B', 0]]]);
  near(a.x, 4.1);
  near(a.v, (3 - 4.1) / 4);
  assert.equal(finishingOf(of(ends, 'B'), sides)!.g, 1);
});
test('a match with no chances on record is left out whole, and so is one the goals have not got to', () => {
  const ends = endsOf([meet('09-01', 'A', 'B', [1, 1], [1, 0]), meet('09-08', 'A', 'B', [NaN, 4], [NaN, 0]), meet('09-15', 'A', 'B', [2, 2], [1, 0])], () => 'X');
  const sides = readSides(raw(['A', 'B'], [['09-01', 'A', 'B', 1, 0], ['09-08', 'A', 'B', 4, 0]]));
  const a = finishingOf(of(ends, 'A'), sides)!;
  assert.deepEqual([a.g, a.x, a.games!.length], [1, 1, 1]);
  assert.equal(finishingOf({ ...of(ends, 'A'), games: [] }, sides), null);
});
test('never more goals than the score: the feed has kept one that did not stand', () => {
  const ends = endsOf([meet('09-01', 'A', 'B', [1, 1], [2, 2])], () => 'X');
  assert.equal(finishingOf(of(ends, 'B'), readSides(raw(['A', 'B'], [['09-01', 'A', 'B', 1, 3]])))!.g, 2);
});

// A's one shooter has a fine score and the most minutes; the misses are everybody else's
const rows = [man('Star', 'A', 1200, 9, 3, 2.5, 12), man('Miss', 'A', 900, null, 0, 4, 10), man('Miss too', 'A', 900, null, 0, 3.5, 10),
  man('Even', 'B', 1200, 5, 3, 3, 20), man('Even too', 'B', 900, 5, 1, 1, 9), man('Low', 'C', 1200, 3, 6, 3, 20), man('Low too', 'C', 900, 3, 2, 1, 11)];
const clubs = clubsOf(rows, new Set(), 2);
const ends = endsOf([meet('09-01', 'A', 'B', [5, 1], [2, 2]), meet('09-08', 'B', 'C', [2, 2], [2, 4]), meet('10-01', 'C', 'A', [2, 4], [5, 2])], () => 'X');
const sides = readSides(raw(['A', 'B', 'C'], [['09-01', 'A', 'B', 1, 2], ['09-08', 'B', 'C', 2, 4], ['10-01', 'C', 'A', 4, 2]]));
const get = (n: string, l = withFinishing(clubs, ends, sides)) => l.find((c) => c.name === n)!;

test('a club’s place for finishing is its place by goals against chances', () => {
  const now = withFinishing(clubs, ends, sides);
  const fin = (c: (typeof now)[number]) => c.s[FIN];
  // the players' average had them the other way round
  assert.deepEqual(['A', 'B', 'C'].map((n) => placeIn(clubs, clubs.find((c) => c.name === n)!, fin)), [1, 2, 3]);
  assert.deepEqual(['C', 'B', 'A'].map((n) => placeIn(now, get(n), fin)), [1, 2, 3]);
  assert.deepEqual([get('A').fin!.g, get('A').fin!.x], [3, 10]);
  // out of ten as the overall score is: the average club is 5, a usual step 1.4
  near(now.reduce((t, c) => t + c.s[FIN], 0) / 3, 5);
  near(Math.sqrt(now.reduce((t, c) => t + (c.s[FIN] - 5) ** 2, 0) / 3), 1.4);
  // and nothing else of the club has moved
  assert.deepEqual([now[0].all, now[0].s.slice(0, FIN)], [clubs[0].all, clubs[0].s.slice(0, FIN)]);
});
test('while the goals are on their way it is not known, and no other figure stands in for it', () => {
  const c = get('A', withFinishing(clubs, ends, undefined));
  assert.ok(Number.isNaN(c.s[FIN]));
  assert.equal(c.fin, null);
});
test('without the goals of the matches it is the players listed, those with no score of their own as well', () => {
  const l = withFinishing(clubs, ends, null);
  assert.deepEqual([get('A', l).fin!.g, get('A', l).fin!.x, get('A', l).fin!.games], [3, 10, null]);
  near(get('A', l).fin!.v, -7 / 2);
  assert.deepEqual(['C', 'B', 'A'].map((n) => placeIn(l, get(n, l), (c) => c.s[FIN])), [1, 2, 3]);
  // ten shots between them say nothing yet
  const few = withFinishing(clubsOf([man('One', 'D', 900, null, 1, 0.5, 10)], new Set(), 1), null, null)[0];
  assert.deepEqual([few.fin, Number.isNaN(few.s[FIN])], [null, true]);
  // a season with finishing alone has no seven scores to put right
  const bare = { ...clubs[0], s: [] };
  assert.equal(withFinishing([bare], ends, sides)[0], bare);
});
test('a chart of the leagues, its card and the club’s page read the same figure', () => {
  const now = withFinishing(clubs, ends, sides);
  const m: StyleMeasure = { id: 'fin', label: 'Finishing', f: String, get: (o) => o.s[FIN], club: (c) => c.s[FIN] };
  assert.equal(clubFigure(get('A'), m), get('A').s[FIN]);
  assert.equal(clubFigure(get('A'), { get: (o) => o.s[0] }), byMinutes(get('A').rows.map((r) => r.o!), (o) => o.s[0]));
  near(styleOf(now, [m], ['X'])[0].v.get('X')!, 5);
  assert.deepEqual(styleBehind(now, m, 'X').list.map((c) => c.name), ['C', 'B', 'A']);
});
test('its blocks are its matches, and level out where the club does', () => {
  const months = monthsOf(ends);
  const f = get('A').fin!;
  const list = struckOf(f.games!, months);
  assert.deepEqual(list.map((p) => [p.says, p.group, p.v]), [['B', 0, -4], ['C', 1, -3]]);
  near(layOut(list, 0, gamesCard(408, 200), [1, 1], months.map(monthName))!.score, f.v);
});
test('the gap is said in goals', () => {
  assert.deepEqual([-8.63, 7.1, -0.4].map(against), ['8.6 fewer than an ordinary finisher would have', '7.1 more than an ordinary finisher would have', 'about what they were worth']);
});

// ── today's files ───────────────────────────────────────────────────────
const dir = new URL('../public/data/2026/', import.meta.url);
const read = (f: string) => JSON.parse(readFileSync(new URL(f, dir), 'utf8'));
const here = ['scores.json', 'matches.json'].every((f) => existsSync(new URL(f, dir))) && !!read('matches.json')[0].games;
test('today: a club never has more goals than its results give it, and few fewer', { skip: !here }, () => {
  const [{ opps, games }] = read('matches.json');
  const today = endsOf(games.map((g: any[]) => ({ ...meet(g[0], opps[g[1]], opps[g[2]], [g[3] ?? NaN, g[5]], [g[6] ?? NaN, g[8]]), date: Date.parse(`${Number(g[0].slice(0, 2)) < 7 ? 2027 : 2026}-${g[0]}T00:00:00Z`) })), () => 'X');
  const list = readSides(read('scores.json'));
  const [mine, results] = today.reduce(([a, b], e) => { const f = finishingOf(e, list)!; assert.ok(f.g <= e.gf, e.name); return [a + f.g, b + e.gf]; }, [0, 0]);
  assert.ok(mine > 0.9 * results, `${mine} of ${results}`);
});
