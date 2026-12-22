/** src/charts/around: the strokes, and who stands beside whom round the star. */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { spark, star, stroke } from '../src/charts/around/ink.ts';

const nums = (d: string) => (d.match(/-?\d+(\.\d+)?/g) ?? []).map(Number);
test('a stroke is as wide as it is told at the start, and thinner at the end', () => {
  const v = nums(stroke([0, 0], [30, 0], [60, 0], [90, 0], 12, 2));
  assert.ok(v.every(Number.isFinite));
  const ys = v.filter((_, i) => i % 2);
  assert.equal(Math.max(...ys), 6);
  // it goes out along one side and back along the other: the two ends of the far end are 2 apart
  assert.equal(Math.abs(ys[ys.length / 2 - 1] - ys[ys.length / 2]), 2);
  assert.equal(stroke([0, 0], [30, 0], [60, 0], [90, 0], 12, 2, 0), '');
});
test('a star touches every tip, and its sides are drawn in to the hollow', () => {
  const tips = Array.from({ length: 10 }, (_, i) => [100 * Math.cos((i * Math.PI) / 5), 100 * Math.sin((i * Math.PI) / 5)] as const);
  const d = star(tips, [40, 40], 0);
  assert.equal((d.match(/C/g) ?? []).length, 10);
  const v = nums(d);
  // the second pair of every curve is the bottom of a side
  for (let i = 2; i + 5 < v.length; i += 6) assert.ok(Math.abs(Math.hypot(v[i], v[i + 1]) - 40) < 0.2, `${Math.hypot(v[i], v[i + 1])}`);
  assert.ok(nums(spark(10)).every(Number.isFinite));
});
test('two tips opposite each other still have a side between them', () => {
  assert.ok(nums(star([[100, 0], [-100, 0]], [40, 40])).every(Number.isFinite));
});
