/** src/spatial: the sums under the depth, and the promise that the folder can be lifted out whole. */
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { test } from 'node:test';
import { EASE, reached, when } from '../src/spatial/core/motion.ts';
import { intent } from '../src/spatial/core/intent.ts';
import { place } from '../src/spatial/core/place.ts';
import { lands, piled, spaced } from '../src/spatial/core/solid.ts';
import { step } from '../src/spatial/core/spring.ts';

const near = (a: number, b: number, by = 1e-6) => assert.ok(Math.abs(a - b) <= by, `${a} is not ${b}`);
const view = { x: 0, y: 0, w: 1000, h: 700 };
const size = { w: 300, h: 160 };

test('a card goes on the first side that has room', () => {
  const p = place({ by: { x: 600, y: 300, w: 200, h: 2 }, size, view, sides: ['left', 'below'], gap: 12 });
  assert.deepEqual(p, { x: 288, y: 221, side: 'left' });
  assert.equal(place({ by: { x: 100, y: 300, w: 200, h: 2 }, size, view, sides: ['left', 'below'] }).side, 'below');
});

test('a card never leaves the window, and keeps off what must stay clear', () => {
  for (const [x, y] of [[0, 0], [998, 0], [0, 698], [998, 698], [500, 350]]) {
    const p = place({ by: { x, y, w: 2, h: 2 }, size, view });
    assert.ok(p.x >= 10 && p.y >= 10 && p.x + size.w <= 990 && p.y + size.h <= 690, `${x},${y} put it at ${p.x},${p.y}`);
  }
  const by = { x: 480, y: 340, w: 40, h: 20 };
  assert.equal(place({ by, size, view }).side, 'above');
  assert.equal(place({ by, size, view, clear: [{ x: 300, y: 100, w: 400, h: 230 }] }).side, 'below');
});

test('a follower arrives, and never goes past', () => {
  for (const dt of [1 / 144, 1 / 60, 0.032]) {
    let [x, v] = [0, 0];
    for (let t = 0; t < 0.6; t += dt) {
      [x, v] = step(x, v, 100, 22, dt);
      assert.ok(x <= 100 + 1e-9, `went to ${x}`);
    }
    near(x, 100, 0.05);
  }
});

test('a slow page shows fewer frames of the same motion', () => {
  const after = (dt: number) => { let [x, v] = [0, 0]; for (let t = 0; t < 0.12 - 1e-9; t += dt) [x, v] = step(x, v, 100, 48, dt); return x; };
  near(after(0.12), after(0.01), 1e-6);
});

test('the pen and the marks agree on when it gets there', () => {
  for (const c of Object.values(EASE)) for (const far of [0.1, 0.35, 0.5, 0.8]) near(reached(c, when(c, far)), far, 1e-4);
  assert.equal(when(EASE.pen, 0), 0);
  assert.equal(when(EASE.pen, 1), 1);
});

/** A clock that only moves when told to. */
function hands() {
  let t = 0;
  let n = 0;
  const due = new Map<number, { at: number; f: () => void }>();
  return {
    clock: { now: () => t, set: (f: () => void, ms: number) => { due.set(++n, { at: t + ms, f }); return n; }, clear: (id: unknown) => { due.delete(id as number); } },
    pass(ms: number) {
      const end = t + ms;
      for (;;) {
        const next = [...due].filter(([, d]) => d.at <= end).sort((a, b) => a[1].at - b[1].at)[0];
        if (!next) break;
        due.delete(next[0]);
        t = next[1].at;
        next[1].f();
      }
      t = end;
    },
  };
}
const asking = () => {
  const h = hands();
  const seen: (string | null)[] = [];
  return { h, seen, it: intent<string>((a, b) => a === b, (t) => seen.push(t), {}, h.clock) };
};

test('a card waits for the pointer to rest', () => {
  const { h, seen, it } = asking();
  it.over('a', 0, 0);
  h.pass(100);
  assert.deepEqual(seen, []);
  h.pass(20);
  assert.deepEqual(seen, ['a']);
});

test('a sweep across many opens none of them', () => {
  const { h, seen, it } = asking();
  for (let i = 0; i < 20; i++) {
    it.over(`p${i}`, i * 20, 0);
    h.pass(16);
  }
  it.out();
  h.pass(1000);
  assert.deepEqual(seen, []);
});

test('once one is open the next takes its place at once, however fast, and a gap between them does not blink', () => {
  const { h, seen, it } = asking();
  it.over('a', 0, 0);
  h.pass(120);
  it.out();
  h.pass(100);
  it.over('b', 300, 0);
  assert.deepEqual(seen, ['a', 'b']);
  it.out();
  h.pass(150);
  assert.deepEqual(seen, ['a', 'b', null]);
  it.now('c');
  assert.equal(it.open(), 'c');
  it.cancel();
  assert.equal(it.open(), null);
});

test('slabs are as thick as their shares, and add up', () => {
  const s = piled([0.5, 0.3, 0.2], 80);
  assert.deepEqual(s.map((x) => Math.round(x.h)), [40, 24, 16]);
  const thin = piled([0.9, 0.08, 0.02], 80, 5);
  assert.equal(thin[2].h, 5);
  near(thin.reduce((t, x) => t + x.h, 0), 80);
  near(thin[1].top, thin[0].h);
});

test('labels keep apart, in order, inside their box', () => {
  const y = spaced([10, 12, 14, 90], 17, 8, 92);
  for (let i = 1; i < y.length; i++) assert.ok(y[i] - y[i - 1] >= 17 - 1e-9);
  assert.ok(y[0] >= 8 && y[3] <= 92);
});

test('a turned point lands where CSS puts it', () => {
  const [x, y] = lands([10, 0, 0], { x: 0, y: 90 });
  near(x, 0);
  near(y, 0);
  const [a, b] = lands([0, 0, 10], { x: -30, y: 0 });
  near(a, 0);
  near(b, 5);
});

test('the folder leans on nothing but React and itself', () => {
  const root = new URL('../src/spatial/', import.meta.url);
  for (const dir of ['core/', 'components/']) {
    for (const f of readdirSync(new URL(dir, root))) {
      const src = readFileSync(new URL(dir + f, root), 'utf8');
      for (const [, from] of src.matchAll(/(?:from|import) '([^']+)'/g)) {
        assert.ok(/^react(-dom)?$/.test(from) || /^\.\.?\/(core\/|components\/|styles\/)?[\w-]+\.(tsx?|css)$/.test(from), `${dir}${f} takes in ${from}`);
      }
    }
  }
});
