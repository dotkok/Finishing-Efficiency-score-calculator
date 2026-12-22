import { test } from 'node:test';
import assert from 'node:assert/strict';
import type { OutRow } from '../src/out.ts';
import { overall } from '../src/out.ts';
import { whyMoved } from '../src/why.ts';

// forty made-up players with eight scores each, a few of them missing
let seed = 7;
const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
const rows = Array.from({ length: 40 }, (_, k) => ({ key: `p${k}`, s: Array.from({ length: 8 }, () => (rnd() < 0.06 ? null : 2 + rnd() * 6)) })) as unknown as OutRow[];
const own = [0.22, 0.12, 0.24, 0.16, 0.08, 0.06, 0.04, 0.08];
const mine = [50, 50, 0, 0, 0, 0, 0, 0];

test('before and after are the scores the board itself gives', () => {
  const [a, b] = [overall(rows, own), overall(rows, mine)];
  for (const o of rows) {
    const w = whyMoved(rows, o, own, mine);
    assert.ok(Math.abs(w.before - a.get(o.key)!) < 1e-9);
    assert.ok(Math.abs(w.after - b.get(o.key)!) < 1e-9);
  }
});
test('the reasons add up to the whole difference, the biggest first', () => {
  for (const o of rows) {
    const { before, after, reasons } = whyMoved(rows, o, own, mine);
    if (before <= 0 || before >= 10 || after <= 0 || after >= 10) continue;
    assert.ok(Math.abs(reasons.reduce((t, r) => t + r.d, 0) - (after - before)) < 1e-9);
    assert.ok(reasons.every((r, k) => !k || Math.abs(reasons[k - 1].d) >= Math.abs(r.d)));
  }
});
test('the same weights move nobody, whatever they add up to', () => {
  const w = whyMoved(rows, rows[3], own, own.map((x) => x * 100));
  assert.ok(w.reasons.every((r) => Math.abs(r.d) < 1e-9));
});
