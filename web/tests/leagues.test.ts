/** The Leagues page's figures. Made-up players, but for the last two, which check today's files when they are here. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import type { Ranked, ZoneDoc } from '../src/model.ts';
import type { Game, Meeting, OutRow } from '../src/out.ts';
import { at, byMinutes, clubCounts, clubsOf, evenShare, formOf, goalFigures, handsOf, knownFor, moveOf, placeIn, realGap, standing, strengths, styleOf, theBest } from '../src/views/leagues/figures.ts';
import type { ClubGame } from '../src/views/leagues/figures.ts';
import { alikeTo, apart, effectOf, inCommon, leanOf, matchesOf, vectorsOf } from '../src/views/leagues/club.ts';
import { endsOf, placeBy, strengthsOf } from '../src/views/leagues/ends.ts';
import { markOf, resultOf, tableOf } from '../src/views/leagues/table.ts';
import { ground } from '../src/charts/stand/ground.ts';
import { names, part } from '../src/views/leagues/apart.ts';
import { heatOf, hottest, LEAST } from '../src/views/leagues/relief.ts';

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

// ── one club ────────────────────────────────────────────────────────────

const day = (i: number, opp: string, home: boolean, v: number): ClubGame => ({ day: `09-${10 + i}`, date: i, opp, home, v, run: NaN });

test('what a match is worth comes back out of matches made with it, whoever plays them', () => {
  const strong = new Map([['S', 1], ['M', 0], ['W', -1]]);
  const play = (own: number, list: [string, boolean][]) => ({ strong, games: list.map(([opp, home], i) => day(i, opp, home, own - 0.8 * strong.get(opp)! + 0.4 * Number(home))) });
  // the better club has the easier fixtures: that must not pass for the fixtures' doing
  const a = play(7, [['W', true], ['W', false], ['M', true], ['M', false]]);
  const b = play(4, [['S', true], ['S', false], ['M', true], ['W', true]]);
  const e = effectOf([a, b]);
  assert.ok(Math.abs(e.opp + 0.8) < 1e-9 && Math.abs(e.home - 0.4) < 1e-9 && Math.abs(e.r2 - 1) < 1e-9 && e.n === 8);
  const m = matchesOf(b, e);
  // these clubs only ever did the usual, so every match sits on it
  assert.ok(m.every((g) => Math.abs(g.usual - g.v) < 1e-9));
  assert.deepEqual(m.map((g) => g.at), [1, 1, 2, 3]);
  // an opponent nobody knows moves nothing but the venue
  assert.equal(matchesOf({ strong, games: [day(0, '?', true, 5)] }, e)[0].usual, 5);
  assert.deepEqual(effectOf([]), { opp: 0, home: 0, n: 0, r2: 0 });
});

test('a share is of the club’s total, and nobody with nothing is in it', () => {
  const l = leanOf([{ key: 'a', name: 'a', v: 1 }, { key: 'b', name: 'b', v: 3 }, { key: 'c', name: 'c', v: 0 }, { key: 'd', name: 'd', v: NaN }]);
  assert.deepEqual(l.parts.map((p) => [p.key, p.share]), [['b', 0.75], ['a', 0.25]]);
  assert.equal(l.top, 0.75);
  assert.equal(leanOf(l.parts, 2).top, 1);
  assert.ok(Number.isNaN(leanOf([]).top));
});

test('the club most alike is the one with the nearest style, in any league', () => {
  const m = ['p', 'q'].map((id) => ({ id, label: id, f: String, get: (x: OutRow) => x.c[id] }));
  const club = (n: string, lg: string, p: number, q: number) => o(`x${n}`, n, lg, 900, 5, { p, q });
  const rows = [club('A', 'X', 10, 1), club('B', 'X', 2, 9), club('C', 'Y', 9.5, 1.2), club('D', 'Y', 3, 8)];
  const clubs = clubsOf(rows.map((x, i) => r(x, i + 1)), new Set(), 1);
  const v = vectorsOf(clubs, m);
  const near = alikeTo(v, 'X|A');
  assert.deepEqual(near.map((x) => x.key), ['Y|C', 'Y|D', 'X|B']);
  assert.equal(near[0].closer, 0);
  assert.deepEqual(inCommon(v.get('X|A')!, v.get('Y|C')!), [{ i: 1, high: false }, { i: 0, high: true }]);
  assert.deepEqual(inCommon(v.get('X|A')!, v.get('X|B')!), []);
  // a club with too few players has no style to be alike in
  assert.equal(vectorsOf(clubsOf(rows.map((x, i) => r(x, i + 1)), new Set(), 2), m).size, 0);
});

test('discs end up apart and on the pitch, and those with room stay put', () => {
  const d = apart([{ x: 50, y: 50, r: 10 }, { x: 50, y: 50, r: 10 }, { x: 58, y: 52, r: 10 }, { x: 150, y: 50, r: 10 }, { x: 2, y: 2, r: 10 }], 200, 100);
  for (let i = 0; i < d.length; i++) for (let j = i + 1; j < d.length; j++) assert.ok(Math.hypot(d[i].x - d[j].x, d[i].y - d[j].y) > 21.9);
  assert.deepEqual(d[3], { x: 150, y: 50, r: 10 });
  assert.ok(d.every((q) => q.x >= 10 && q.x <= 190 && q.y >= 10 && q.y <= 90));
});

test('a match has two ends, and a club both of them', () => {
  const g = (day: string, home: string, away: string, h: [number, number, number], a: [number, number, number]): Meeting =>
    ({ day, date: Date.parse(`2026-${day}`), home, away, h: { xg: h[0], n: h[1], g: h[2] }, a: { xg: a[0], n: a[1], g: a[2] } });
  const all = endsOf([g('11-01', 'A', 'B', [2, 10, 3], [1, 5, 0]), g('10-01', 'B', 'A', [0.5, 4, 1], [1, 8, 1]), g('12-01', 'A', 'B', [NaN, NaN, 4], [NaN, NaN, 4]), g('12-02', 'Z', 'A', [1, 1, 1], [3, 9, 0])], (c) => (c === 'Z' ? undefined : 'X'));
  assert.deepEqual(all.map((e) => e.name).sort(), ['A', 'B'], 'a club of no known league is left out');
  const a = all.find((e) => e.name === 'A')!;
  assert.deepEqual(a.games.map((e) => [e.day, e.home, e.gf]), [['10-01', false, 1], ['11-01', true, 3], ['12-01', true, 4], ['12-02', false, 0]]);
  // the match without shots is on the list and in none of the figures
  assert.deepEqual([a.f, a.a, a.nf, a.gf, a.xf], [2, 2.5 / 3, 9, 4, 6]);
  assert.equal(strengthsOf(all).find((s) => s.name === 'A')!.v, 2 - 2.5 / 3);
  const b = all.find((e) => e.name === 'B')!;
  assert.deepEqual([placeBy(all, a, (e) => e.f), placeBy(all, b, (e) => e.f), placeBy(all, a, (e) => e.a, true)], [1, 2, 1]);
});

test('a point of the pitch can be found again in the drawing, however it lies', () => {
  const room = { top: 30, foot: 20, side: 10 };
  for (const tall of [false, true]) for (const lie of [0, 32, 39]) {
    const g = ground(700, tall, { lie, turn: 0 }, room);
    for (const [al, ac] of [[0, 0], [100, 100], [50, 50], [12, 88], [73, 20]] as const) {
      const [x, y] = g.at(al, ac);
      const [p, q] = g.back(x, y);
      assert.ok(Math.abs(p - al) < 1e-6 && Math.abs(q - ac) < 1e-6, `${tall} ${lie}: ${al},${ac} came back as ${p},${q}`);
      assert.ok(x >= 9.99 && x <= 690.01 && y >= 29.99 && y <= g.H - 19.4, 'inside the drawing');
    }
  }
  // to the right and with the left wing on top; standing up, up the page and with the left wing on the left
  const [flat, tall] = [ground(700, false, { lie: 39, turn: 0 }, room), ground(350, true, { lie: 32, turn: 0 }, room)];
  assert.ok(flat.at(90, 50)[0] > flat.at(10, 50)[0] && flat.at(50, 90)[1] < flat.at(50, 10)[1]);
  assert.ok(tall.at(90, 50)[1] < tall.at(10, 50)[1] && tall.at(50, 90)[0] < tall.at(50, 10)[0]);
  // what stands on it goes up, and from above it does not
  assert.ok(flat.at(50, 50, 2)[1] < flat.at(50, 50)[1] - 5);
  assert.ok(Math.abs(ground(700, false, { lie: 0, turn: 0 }, room).at(50, 50, 2)[1] - ground(700, false, { lie: 0, turn: 0 }, room).at(50, 50)[1]) < 1e-9);
});

test('players on top of each other are parted, never far from where they were', () => {
  const b = (x: number, y: number) => ({ x, y, l: 20, r: 20, t: 30, b: 15 });
  const put = part([b(100, 100), b(110, 104), b(300, 100), b(-5, 5)], 400, 300, 60);
  assert.deepEqual([put[2].x, put[2].y], [300, 100]);
  assert.deepEqual([put[3].x, put[3].y], [20, 30], 'inside the drawing');
  const [p, q] = put;
  assert.ok(Math.abs(p.x - q.x) >= 39.9 || p.y + 15 <= q.y - 29.9 || q.y + 15 <= p.y - 29.9);
  // eight in one spot have nowhere near to go: they overlap, and stay where they belong
  for (const c of part(Array.from({ length: 8 }, () => b(200, 150)), 400, 300, 12)) assert.ok(Math.hypot(c.x - 200, c.y - 150) <= 12.01);
});

test('no name runs through another: it takes a free side, or waits to be pointed at', () => {
  const p = (x: number, y: number) => ({ x, y, size: 20, ry: 16, tall: 32, half: 25 });
  assert.deepEqual(names([p(200, 100)], 400, 300), [[0, 28.5]]);
  const all = [p(200, 100), p(204, 104), p(196, 96), p(200, 108), p(203, 99), p(198, 101), p(201, 103), p(199, 98)];
  const at = names(all, 400, 300);
  assert.ok(at[0] && at.some((n) => n === null));
  const put = at.flatMap((n, i) => (n ? [[all[i].x + n[0], all[i].y + n[1]]] : []));
  for (let i = 0; i < put.length; i++) for (let j = i + 1; j < put.length; j++) assert.ok(Math.abs(put[i][0] - put[j][0]) > 47 || Math.abs(put[i][1] - put[j][1]) > 14, `${put[i]} and ${put[j]}`);
});

test('the table goes by points, then goal difference, then goals, and shares a place when all are level', () => {
  const g = (day: string, home: string, away: string, h: number, a: number): Meeting =>
    ({ day, date: Number(day.replace('-', '')), home, away, h: { xg: h / 2, n: 9, g: h }, a: { xg: a / 2, n: 9, g: a } });
  const ends = endsOf([g('09-01', 'A', 'B', 2, 0), g('09-08', 'C', 'D', 3, 1), g('09-15', 'B', 'C', 1, 1), g('09-22', 'D', 'A', 0, 0), g('09-29', 'E', 'F', 0, 0)], () => 'X');
  const line = (r: ReturnType<typeof tableOf>[number]) => [r.n, r.name, r.p, `${r.w}-${r.d}-${r.l}`, `${r.gf}:${r.ga}`, r.gd, r.pts];
  assert.deepEqual(tableOf(ends).map(line), [
    [1, 'C', 2, '1-1-0', '4:2', 2, 4], [2, 'A', 2, '1-1-0', '2:0', 2, 4],
    [3, 'E', 1, '0-1-0', '0:0', 0, 1], [3, 'F', 1, '0-1-0', '0:0', 0, 1],
    [5, 'B', 2, '0-1-1', '1:3', -2, 1], [5, 'D', 2, '0-1-1', '1:3', -2, 1]]);
  assert.deepEqual(tableOf(ends)[0].form.map(resultOf), ['W', 'D']);
  assert.deepEqual(tableOf(ends, 'home').slice(0, 2).map(line), [[1, 'C', 1, '1-0-0', '3:1', 2, 3], [2, 'A', 1, '1-0-0', '2:0', 2, 3]]);
  assert.deepEqual(['cup', '', 'off', 'down'], [0, 4, 15, 16].map((i) => markOf('Bundesliga', i, 18)));
  assert.equal(markOf('Somewhere', 0, 18), '');
});

test('a player’s hill is made from their matches by the minutes, and too few make none', () => {
  assert.equal(heatOf(Array.from({ length: LEAST - 1 }, () => [70, 30, 90] as const)), null);
  assert.equal(heatOf(Array.from({ length: 5 }, () => [70, 30, 0] as const)), null);
  const f = heatOf([[80, 50, 90], [80, 50, 90], [80, 50, 90], [20, 50, 5]])!;
  assert.equal(Math.max(...f), 1);
  // the ends of the pitch are told apart by the minutes, not by who comes first
  assert.notEqual(hottest(f), hottest(heatOf([[80, 50, 5], [20, 50, 90], [20, 50, 90], [20, 50, 90]])!));
});
