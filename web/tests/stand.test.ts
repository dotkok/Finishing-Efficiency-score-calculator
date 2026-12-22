/** The heatmap seen from the stand: it must say what the flat one says, and be read where it is drawn. */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { PITCH } from '../src/charts/heat.ts';
import { ground } from '../src/charts/stand/ground.ts';
import { fieldOf, heightAt, levelOf, seenAt, STEPS, terraces, TOP } from '../src/charts/stand/hill.ts';

const g = ground(560, false, { lie: 36, turn: 0 }, { top: 30, foot: 20, side: 14 });
const spots = [[70, 20, 90], [74, 26, 90], [66, 18, 60], [80, 30, 45], [40, 50, 20]].map(([x, y, w]) => ({ x, y, w }));
const f = fieldOf(spots, 9);

test('a place, at any height, is found again from where it is drawn', () => {
  for (const up of [0, 3, TOP]) for (const p of [[0, 0], [50, 50], [100, 100], [83, 12]] as const) {
    const q = g.back(...g.at(p[0], p[1], up), up);
    assert.ok(Math.hypot(q[0] - p[0], q[1] - p[1]) < 1e-6);
  }
});
test('each terrace lies inside the one below it, and the hottest spot is on the top one', () => {
  const area = (rings: readonly (readonly (readonly [number, number])[])[]) => rings.reduce((t, r) => t + Math.abs(r.reduce((s, [x, y], i) => { const [a, b] = r[(i + 1) % r.length]; return s + x * b - a * y; }, 0)) / 2, 0);
  const all = terraces(f).map(area);
  assert.equal(all.length, STEPS.length);
  all.forEach((a, i) => assert.ok(a > 0 && (!i || a < all[i - 1])));
  let top = 0;
  for (let x = 0; x <= 100; x += 2) for (let y = 0; y <= 100; y += 2) top = Math.max(top, heightAt(f, x, y));
  assert.equal(top, 1);
  assert.ok(area(levelOf(f, 0.4)) < all[2]);
});
test('pointing at a match on the hill finds that match', () => {
  for (const s of spots) {
    const [a, b] = [(s.x / PITCH.long) * 100, (s.y / PITCH.wide) * 100];
    const p = seenAt(f, g, ...g.at(a, b, heightAt(f, a, b) * TOP));
    // the front of a higher terrace can stand in the way of what is right behind it: never by more than a metre or two
    assert.ok(Math.hypot(((p[0] - a) / 100) * PITCH.long, ((p[1] - b) / 100) * PITCH.wide) < 2.5);
  }
});
