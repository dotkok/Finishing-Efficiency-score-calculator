/** src/alike.ts: who is most like a player, and by how much. */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { apart, around, circle } from '../src/alike.ts';
import type { Ranked } from '../src/model.ts';

const them = (key: string, s: (number | null)[]) => ({ key, o: { s } }) as unknown as Ranked;
const me = them('me', [5, 5, 5, 5, 5, 5, 5]);

test('the gap is the average difference on a score, whichever way it goes', () => {
  assert.equal(apart([5, 5, 5, 5, 5, 5, 5], [6, 4, 5, 5, 5, 5, 5]), 2 / 7);
  assert.equal(apart([1, 2, 3, 4, 5, 6, 7], [1, 2, 3, 4, 5, 6, 7]), 0);
});
test('a score one of them lacks is left out, and too few in common is no comparison', () => {
  assert.equal(apart([5, 5, 5, 5, 5, 5, null], [6, 6, 6, 6, 6, 6, 9]), 1);
  assert.ok(Number.isNaN(apart([5, 5, 5, 5, null, null, null], [5, 5, 5, 5, 5, 5, 5])));
});
test('the most alike come first, and stand as far out as they are apart', () => {
  const field = [me, ...Array.from({ length: 14 }, (_, i) => them(`p${i}`, [5, 5, 5, 5, 5, 5, 5 + (14 - i) * 0.35]))];
  const a = around(me, field)!;
  assert.equal(a.kin.length, 10);
  assert.deepEqual(a.kin.map((k) => k.r.key), Array.from({ length: 10 }, (_, i) => `p${13 - i}`));
  assert.ok(a.kin.every((k) => k.r.key !== 'me' && Math.abs(Math.hypot(k.x, k.y) - k.gap) < 1e-9));
  assert.equal(a.kin[0].far, 6);
  // the first is at the front, and everybody has a side of their own
  assert.ok(Math.abs(a.kin[0].x) < 1e-9 && a.kin[0].y > 0);
  assert.equal(new Set(a.kin.map((k) => Math.round((Math.atan2(k.y, k.x) * 180) / Math.PI))).size, 10);
});
test('nobody is left off the edge, and a position of three has no hill', () => {
  const far = around(me, [me, ...Array.from({ length: 10 }, (_, i) => them(`f${i}`, [0, 0, 0, 0, 0, 0, i / 10]))])!;
  assert.ok(far.kin.every((k) => k.gap < far.edge));
  assert.equal(around(me, [me, them('a', me.o!.s), them('b', me.o!.s)]), null);
});
test('round the star, whoever is alike stands side by side', () => {
  // six of them on a line, handed over out of order: the shortest way round goes up one side and down the other
  const at = [0, 3, 1, 5, 2, 4];
  const way = circle(at.map((a) => at.map((b) => Math.abs(a - b))));
  assert.deepEqual([...way].sort(), [0, 1, 2, 3, 4, 5]);
  assert.equal(way[0], 0);
  assert.equal(way.reduce((t, i, n) => t + Math.abs(at[i] - at[way[(n + 1) % 6]]), 0), 10);
});
