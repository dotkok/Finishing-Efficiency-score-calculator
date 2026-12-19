/** The sums behind the heatmaps. Run: npm test */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { chancesAt, halfway, hills, inBox, peakOf, pile, planOf, playedAt, spreadOf, within } from '../src/charts/heat.ts';
import { body, gradient, oklch, ramp } from '../src/charts/ramp.ts';
import type { RGB } from '../src/charts/ramp.ts';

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

// ── the firmer line ──────────────────────────────────────────────────────

test('half of everything lies inside the firmer line', () => {
  const f = made([{ x: 30, y: 20, w: 1 }, { x: 80, y: 50, w: 2 }]);
  const top = f.reduce((a, b) => Math.max(a, b), 0);
  const h = halfway(f, top);
  assert.ok(h > 0 && h < 1, String(h));
  let inside = 0;
  let all = 0;
  for (const v of f) { all += v; if (v / top >= h) inside += v; }
  assert.ok(inside / all >= 0.5 && inside / all < 0.53, String(inside / all));
  assert.equal(halfway(new Float32Array(10), 1), 0, 'nothing there, no line');
});

// ── the colours (ramp.ts) ────────────────────────────────────────────────

const hex = (h: string): RGB => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16)) as RGB;
const at = (s: Uint8Array, t: number): RGB => { const i = Math.round(t * 255) * 4; return [s[i], s[i + 1], s[i + 2]]; };
// each skin's stronger accent on paper, then on ink (theme/tokens.css)
const SKINS: Record<string, [string, string]> = {
  gilt: ['#7d6330', '#e2c78a'], chromatic: ['#4b43c8', '#c9a6ff'], glaze: ['#6e6e80', '#d9cbb4'],
  loupe: ['#8b2a5a', '#f0b0c0'], red: ['#c22844', '#4cd0dc'], midnight: ['#3d5bb8', '#7cd6f0'],
};

test('every strip climbs evenly: hotter is always darker on paper and lighter on ink', () => {
  for (const [name, [onPaper, onInk]] of Object.entries(SKINS)) {
    for (const [core, dark] of [[onPaper, false], [onInk, true]] as const) {
      const s = ramp(hex(core), dark);
      let last = dark ? -1 : 2;
      for (let t = 0; t <= 1.0001; t += 1 / 32) {
        const L = oklch(at(s, Math.min(1, t)))[0];
        assert.ok(dark ? L > last - 0.004 : L < last + 0.004, `${name} ${dark ? 'ink' : 'paper'} at ${t.toFixed(2)}`);
        last = L;
      }
    }
  }
});

test('the hottest is never the darkest or the brightest the page has', () => {
  for (const [, [onPaper, onInk]] of Object.entries(SKINS)) {
    assert.ok(oklch(at(ramp(hex(onPaper), false), 1))[0] > 0.48, 'paper stops at mid-tone');
    assert.ok(oklch(at(ramp(hex(onInk), true), 1))[0] < 0.93, 'ink stops short of white');
  }
});

test('every coloured skin is as strong as the gold, and a grey one stays grey', () => {
  const most = (s: Uint8Array) => Math.max(...Array.from({ length: 33 }, (_, k) => oklch(at(s, k / 32))[1]));
  const gold = most(ramp(hex(SKINS.gilt[0]), false));
  for (const name of ['chromatic', 'loupe', 'red', 'midnight']) assert.ok(most(ramp(hex(SKINS[name][0]), false)) <= gold + 0.01, name);
  assert.ok(most(ramp(hex(SKINS.glaze[0]), false)) < gold * 0.6, 'glaze');
  assert.ok(most(ramp(hex(SKINS.glaze[1]), true)) < gold * 0.6, 'glaze on ink');
});

test('the key is the strip, in the same strengths', () => {
  const s = ramp(hex(SKINS.gilt[0]), false);
  const g = gradient(s);
  const [r, gg, b] = at(s, 1);
  assert.ok(g.startsWith('linear-gradient(90deg, '));
  assert.ok(g.includes(`rgb(${r} ${gg} ${b} / ${body(1).toFixed(2)}) 100%`), g);
});
