/** src/spatial/core/piles.ts: a crowd in piles of blocks. */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { One, Stage } from '../src/spatial/core/piles.ts';
import { along, blockAt, blockOf, fit, mostOf, pileOf, pileUp } from '../src/spatial/core/piles.ts';

const one = (id: number, v: number, out = false): One => ({ id, v, out, x: 0, dy: 0 });
test('piles are whole pixels, at least four of them, and stay inside the width', () => {
  for (const wide of [200, 280, 330, 480, 700]) {
    const f = fit(100, 100 + wide);
    assert.ok(f.col >= 4 && Number.isInteger(f.col), String(wide));
    assert.ok(f.n * f.col <= wide && Math.abs((f.n - 1) * f.step - 10) < 1e-9);
    assert.equal(pileOf(f, 10), f.n - 1);
    assert.equal(along(f, 0), 100 + f.col / 2);
  }
});
test('nobody is lost, and whoever is left out sits on top', () => {
  const f = fit(0, 330);
  const [row] = pileUp(f, [[one(0, 5), one(1, 5, true), one(2, 5.01), one(3, 9)]]);
  assert.equal(row.piles.flat().length, 4);
  assert.deepEqual(row.piles[pileOf(f, 5)].map((p) => p.id), [0, 2, 1]);
  assert.equal(row.most, 3);
});
test('pointing at the middle of a block finds that block', () => {
  const f = fit(0, 330);
  const rows = pileUp(f, [Array.from({ length: 40 }, (_, k) => one(k, 4 + (k % 7) / 2))]);
  const g: Stage = { w: 400, h: 60, fit: f, rest: 58, wide: 5 };
  const s = { top: 0, h: 58 };
  rows[0].piles.forEach((pile, k) => pile.forEach((_, n) => {
    const [x, y] = blockOf(g, s, rows[0], mostOf(rows), k, n);
    assert.deepEqual(blockAt(g, s, rows[0], mostOf(rows), x, y), [k, n]);
  }));
});
