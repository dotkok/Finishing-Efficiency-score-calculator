/** A league's number opened into its clubs (views/leagues/five.ts). */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { Ranked } from '../src/model.ts';
import { bring, frontOf, letGo, place } from '../src/spatial/core/deck.ts';
import type { Meeting, OutRow } from '../src/out.ts';
import { endsOf } from '../src/views/leagues/ends.ts';
import type { Club, StyleMeasure } from '../src/views/leagues/figures.ts';
import { spreadOf, styleOf } from '../src/views/leagues/figures.ts';
import { bestBehind, drawn, fromResults, gapBehind, gapOf, goalsBehind, mean, sizeOf, standsAt, styleBehind, typical, without } from '../src/views/leagues/five.ts';

const near = (a: number, b: number) => assert.ok(Math.abs(a - b) < 1e-9, `${a} is not ${b}`);
const strong = [['a', 2], ['b', 0.5], ['c', -1]].map(([name, v]) => ({ name: String(name), league: 'X', v: Number(v) })).concat({ name: 'd', league: 'Y', v: 3 });

test('the gap is its clubs’, highest first, on every league’s scale', () => {
  const b = gapBehind(strong, 'X');
  assert.deepEqual(b.list.map((c) => c.name), ['a', 'b', 'c']);
  assert.deepEqual(b.span, [-1, 3]);
  near(gapOf(b.list), spreadOf([2, 0.5, -1]));
  const w = without(b.list, gapOf)!;
  assert.equal(w.name, 'a');
  near(w.v, spreadOf([0.5, -1]));
  assert.equal(without(b.list.slice(0, 2), gapOf), null);
});
test('goals a match come to the league’s own, however many each club has played', () => {
  const m = (home: string, away: string, h: number, a: number): Meeting => ({ day: '1', date: 1, home, away, h: { xg: 1, n: 9, g: h }, a: { xg: 1, n: 9, g: a } });
  const ends = endsOf([m('A', 'B', 2, 1), m('A', 'C', 5, 1), m('D', 'E', 1, 0)], (c) => (c < 'D' ? 'X' : 'Y'));
  const b = goalsBehind(ends, 'X');
  near(mean(b.list), 4.5);
  near(fromResults(ends, ['X', 'Y'])!.get('X')!, 4.5);
  near(b.usual, 10 / 3);
  assert.deepEqual(b.list.map((c) => [c.name, c.v]), [['C', 6], ['A', 4.5], ['B', 3]]);
  assert.equal(fromResults(null, ['X']), null);
});
test('the best are counted by club, and one who changed club is said', () => {
  const r = (squad: string, league = 'X') => ({ league, squad } as Ranked);
  const b = bestBehind([r('A'), r('A'), r('B'), r('A,B'), r('Z', 'Y')], new Map([['X', ['A', 'B', 'C']], ['Y', ['Z', 'W']]]), 'X');
  assert.deepEqual(b.list.map((c) => [c.name, c.v]), [['A', 2], ['B', 1], ['C', 0]]);
  assert.deepEqual([b.moved, b.usual], [1, 1]);
});
test('how a league plays is what the line on the page says', () => {
  const club = (name: string, league: string, v: number, thin = false) => ({ name, league, thin, rows: [{ o: { c: { min: 900 }, s: [v] } as unknown as OutRow }] } as unknown as Club);
  const m: StyleMeasure = { id: 'k', label: 'K', f: String, get: (o) => o.s[0] };
  const clubs = [club('A', 'X', 4), club('B', 'X', 1), club('C', 'Y', 3), club('D', 'X', 99, true)];
  const [row] = styleOf(clubs, [m], ['X', 'Y']);
  const b = styleBehind(clubs, m, 'X');
  near(mean(b.list), row.v.get('X')!);
  near(b.usual, row.mean);
  assert.equal(typical(b.list, 1.4)!.name, 'B');
});
test('two numbers that read the same are level', () => {
  const v = new Map([['X', 6.51], ['Y', 6.49], ['Z', 7]]);
  assert.equal(standsAt(v, 'X', (x) => x.toFixed(1)), 'level, 2nd of the three');
  assert.equal(standsAt(v, 'X', (x) => x.toFixed(2)), '2nd of the three');
  // a minus as the page writes it
  assert.equal(standsAt(new Map([['X', -1], ['Y', 0.5]]), 'X', (x) => (x < 0 ? `−${-x}` : `+${x}`)), 'the fewest of the two');
});
test('the picture stands on the ordinary club, and names only what it has room to name', () => {
  const b = gapBehind(strong, 'X');
  const f = (v: number) => v.toFixed(2);
  const p = drawn(b, sizeOf(408, 188), 20, f)!;
  assert.equal(p.m.blocks.length, 20);
  near(p.m.score, mean(b.list.map((c) => ({ ...c, v: (c.v - b.usual) * 5 / 4 }))));
  assert.ok(p.m.pieces[0].top > p.m.base && p.m.pieces[2].top < p.m.base);
  assert.deepEqual(p.names.map((n) => n.of?.name ?? null), ['a', 'b', 'c']);
  // two that end level have no last one
  const q = drawn({ ...b, list: [...b.list, { name: 'e', v: -1, weight: 1 }] }, sizeOf(408, 188), 20, f)!;
  assert.equal(q.names[2].on, false);
  for (const n of p.names) assert.ok(n.x >= 0 && n.x < 408 && n.y > 0 && n.y <= 188);
});
test('a deck goes round, and a card thrown or pushed far enough goes on by itself', () => {
  assert.deepEqual([0, 1, 2, 3, 4].map((i) => place(i, 1, 5)), [4, 0, 1, 2, 3]);
  // halfway out, and the rest halfway forward
  assert.deepEqual([0, 1, 2, 3, 4].map((i) => place(i, 1.5, 5)), [3.5, -0.5, 0.5, 1.5, 2.5]);
  assert.deepEqual([frontOf(5, 5), frontOf(-1, 5), frontOf(12, 5)], [0, 4, 2]);
  // forwards to a name behind, but back to the one just put away
  assert.deepEqual([bring(3, 1, 5), bring(0, 1, 5), bring(1, 1, 5), bring(0, 9, 5)], [3, 0, 1, 10]);
  assert.deepEqual([letGo(2, 0.3, 0), letGo(2, 0.1, 0), letGo(2, 0.1, 2), letGo(2, -0.3, 0), letGo(2, -0.1, -2), letGo(2, 0.01, 3)], [3, 2, 3, 1, 1, 2]);
});
