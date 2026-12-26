/** Two clubs side by side (views/leagues/two.ts): which two, when they met, and who stands for them. */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { Ranked } from '../src/model.ts';
import type { Meeting } from '../src/out.ts';
import { endsOf } from '../src/views/leagues/ends.ts';
import type { Club } from '../src/views/leagues/figures.ts';
import { ahead, firstPair, inRole, metIn, putAt, sendTo, spanOf } from '../src/views/leagues/two.ts';

const man = (name: string, role: number, all: number, min: number, s: (number | null)[] = []): Ranked => ({ key: name, name, all, fes: all, rank: 1, o: { role, s, c: { min } } } as unknown as Ranked);
const club = (name: string, all: number, rows: Ranked[] = [], thin = false, s = [all, all + 1]): Club => ({ name, league: 'X', rows, all, s, best: 0, thin });
const clubs = [club('A', 5), club('B', 7), club('C', 6), club('D', 9, [], true)];

test('it opens on the first two of the table, or of the scores where there is none', () => {
  assert.deepEqual(firstPair(['C', 'A', 'B'], clubs), { of: ['C', 'A'], last: 0 });
  assert.deepEqual(firstPair([], clubs)!.of, ['B', 'C']);
  // a club of the table with nobody on this list is not offered
  assert.deepEqual(firstPair(['Z', 'A'], clubs)!.of, ['A', 'B']);
  assert.equal(firstPair([], [club('A', 5)]), null);
});
test('the two on show are the last two sent', () => {
  let p = firstPair(['A', 'B', 'C', 'D'], clubs)!;
  p = sendTo(p, 'C');
  assert.deepEqual(p.of, ['A', 'C']);
  p = sendTo(p, 'D');
  assert.deepEqual(p.of, ['D', 'C']);
  assert.equal(sendTo(p, 'C'), p);
  p = sendTo(p, 'B');
  assert.deepEqual(p.of, ['D', 'B']);
});
test('a club chosen for a side stays there, and is never beside itself', () => {
  const p = { of: ['A', 'B'], last: 0 } as const;
  assert.deepEqual(putAt(p, 1, 'C').of, ['A', 'C']);
  assert.deepEqual(putAt(p, 0, 'B').of, ['B', 'A']);
  assert.deepEqual(putAt(p, 1, 'A').of, ['B', 'A']);
  // the next one sent goes to the side that was not just chosen
  assert.deepEqual(sendTo(putAt(p, 0, 'C'), 'D').of, ['C', 'D']);
});
test('their matches are told from the first club’s side', () => {
  const m = (home: string, away: string, date: number, h: number, a: number): Meeting => ({ day: String(date), date, home, away, h: { xg: 1, n: 9, g: h }, a: { xg: 1, n: 9, g: a } });
  const ends = endsOf([m('B', 'A', 1, 2, 0), m('A', 'C', 2, 1, 1), m('A', 'B', 3, 3, 1)], () => 'X');
  assert.deepEqual(metIn(ends, 'A', 'B').map((g) => [g.home, g.gf, g.ga]), [[false, 0, 2], [true, 3, 1]]);
  assert.deepEqual(metIn(ends, 'B', 'A').map((g) => [g.home, g.gf, g.ga]), [[true, 2, 0], [false, 1, 3]]);
  assert.deepEqual(metIn(ends, 'B', 'C'), []);
  assert.deepEqual(metIn(null, 'A', 'B'), []);
});
test('who stands for a club goes by the score asked for', () => {
  const c = club('A', 5, [man('One', 2, 7, 900, [3]), man('Two', 2, 6, 900, [8]), man('Three', 2, 5, 900, [null]), man('Four', 1, 9, 900, [9])]);
  assert.deepEqual(inRole(c, 2, (r) => r.all).map((x) => x.r.name), ['One', 'Two', 'Three']);
  assert.deepEqual(inRole(c, 2, (r) => r.o!.s[0]).map((x) => x.r.name), ['Two', 'One', 'Three']);
  // one with no such score is still there to be chosen, after those who have it
  assert.ok(Number.isNaN(inRole(c, 2, (r) => r.o!.s[0])[2].v));
  assert.deepEqual(inRole(c, 2, () => null).map((x) => x.r.name), ['One', 'Two', 'Three']);
  assert.deepEqual(inRole(c, 3, (r) => r.all), []);
});
test('one scale holds every pair, and a tie is what reads as one', () => {
  assert.deepEqual(spanOf(clubs, [clubs[0], clubs[1]]), [5, 8]);
  assert.deepEqual(spanOf(clubs, [clubs[3]]), [5, 10]);
  assert.equal(ahead(6.04, 5.96), null);
  assert.equal(ahead(6.06, 5.94), 0);
  assert.equal(ahead(NaN, 1), 1);
});
