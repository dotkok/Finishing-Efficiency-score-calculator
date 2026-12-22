/** src/charts/along.ts: a dot between two matches sits on the drawn line. */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { curveMonotoneX, line } from 'd3';
import { heightOn, piecesOf } from '../src/charts/along.ts';

const pts: [number, number][] = [[30, 200], [48.5, 120.25], [90, 131], [91, 40], [160, 40], [240.75, 180]];
const d = line().curve(curveMonotoneX)(pts)!;

test('it goes through every match', () => {
  const at = piecesOf(d);
  assert.equal(at.length, pts.length - 1);
  for (const [x, y] of pts) assert.ok(Math.abs(heightOn(at, x) - y) < 1e-2, `${x}: ${heightOn(at, x)} is not ${y}`);
});

test('between them it is where the curve is drawn', () => {
  // the drawn cubic, walked by its own parameter, handles and all
  const n = d.match(/-?\d*\.?\d+/g)!.map(Number);
  let [x, y] = [n[0], n[1]];
  for (let i = 2; i + 5 < n.length; i += 6) {
    const [ax, ay, bx, by, cx, cy] = n.slice(i, i + 6);
    for (let t = 0.1; t < 1; t += 0.2) {
      const u = 1 - t;
      const px = u ** 3 * x + 3 * u * u * t * ax + 3 * u * t * t * bx + t ** 3 * cx;
      const py = u ** 3 * y + 3 * u * u * t * ay + 3 * u * t * t * by + t ** 3 * cy;
      assert.ok(Math.abs(heightOn(piecesOf(d), px) - py) < 0.05, `at ${px}`);
    }
    [x, y] = [cx, cy];
  }
});

test('two matches make a straight line, and none makes nothing', () => {
  assert.equal(heightOn(piecesOf(line().curve(curveMonotoneX)([[0, 10], [10, 20]])!), 5), 15);
  assert.ok(Number.isNaN(heightOn(piecesOf(''), 5)));
});
