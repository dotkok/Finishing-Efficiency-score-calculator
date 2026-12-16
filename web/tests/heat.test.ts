/** The sums behind the heatmaps. Run: npm test */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { chancesAt, hills, inBox, peakOf, pile, planOf, playedAt, spreadOf, within } from '../src/charts/heat.ts';

const plan = planOf(-10, 115, -10, 78);
const made = (spots: { x: number; y: number; w: number }[], spread = 5) => pile(hills(spots, plan, spread), plan, new Float32Array(plan.cols * plan.rows));

test('one point is hottest where it is', () => {
  const p = peakOf(made([{ x: 90, y: 20, w: 1 }]), plan);
  assert.ok(Math.hypot(p.x - 90, p.y - 20) < 1.3, JSON.stringify(p));
});

test('weight decides, not the number of points', () => {
  // three hopeful shots from far out against one good chance
  const far = [0, 1, 2].map((k) => ({ x: 78, y: 30 + k, w: 0.03 }));
  const p = peakOf(made([...far, { x: 99, y: 36, w: 0.5 }]), plan);
  assert.ok(p.x > 96, JSON.stringify(p));
});

test('a share of a point is that share of its hill', () => {
  const hs = hills([{ x: 50, y: 34, w: 2 }], plan, 6);
  const whole = peakOf(pile(hs, plan, new Float32Array(plan.cols * plan.rows)), plan).v;
  const half = peakOf(pile(hs, plan, new Float32Array(plan.cols * plan.rows), () => 0.5), plan).v;
  assert.ok(Math.abs(half - whole / 2) < 1e-4);
  assert.equal(peakOf(pile(hs, plan, new Float32Array(plan.cols * plan.rows), () => 0), plan).v, 0);
});

test('fewer points, a blurrier map', () => {
  assert.ok(spreadOf(5, 9, 3, 9) > spreadOf(50, 9, 3, 9));
  assert.equal(spreadOf(1, 99, 3, 9), 9);
  assert.equal(spreadOf(1e9, 9, 3, 9), 3);
});

test('the lens finds what is within its reach, and only what has happened yet', () => {
  const spots = [{ x: 90, y: 34, w: 1 }, { x: 94, y: 34, w: 1 }, { x: 90, y: 39, w: 1 }, { x: 60, y: 10, w: 1 }];
  assert.deepEqual(within(spots, { x: 90, y: 34 }, 5), [0, 1, 2]);
  assert.deepEqual(within(spots, { x: 93, y: 34 }, 5), [1, 0], 'nearest first');
  assert.deepEqual(within(spots, { x: 90, y: 34 }, 4), [0, 1]);
  assert.deepEqual(within(spots, { x: 90, y: 34 }, 5, 1), [0]);
  assert.deepEqual(within(spots, { x: 20, y: 60 }, 5), []);
});

test('the words say the right side and the right distance', () => {
  // the feed: y 0 is the attacker's right touchline
  assert.match(playedAt({ x: 74, y: 12 }), /on the right, in the attacking third, 74 m/);
  assert.match(playedAt({ x: 20, y: 60 }), /on the left, in their own third/);
  assert.match(chancesAt({ x: 96, y: 34 }, [{ x: 96, y: 34, w: 0.4 }]), /9 m out, straight in front of goal\. All of/);
  assert.match(chancesAt({ x: 93, y: 42 }, [{ x: 93, y: 42, w: 0.3 }, { x: 80, y: 30, w: 0.1 }]), /left of centre\. 75%/);
  assert.ok(inBox({ x: 89, y: 34 }) && !inBox({ x: 88, y: 34 }) && !inBox({ x: 100, y: 5 }));
});
