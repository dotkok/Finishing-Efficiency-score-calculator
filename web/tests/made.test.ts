/** What a club's score is made of (views/leagues/made.ts), and the picture of it (spatial/core/blocks.ts). Made-up players. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import type { Ranked } from '../src/model.ts';
import type { OutRow } from '../src/out.ts';
import type { Club } from '../src/views/leagues/figures.ts';
import { byMinutes, clubsOf } from '../src/views/leagues/figures.ts';
import type { Made } from '../src/views/leagues/made.ts';
import { goesBy, madeOf, NAMES, placesFor, stageOf } from '../src/views/leagues/made.ts';
import type { Inks } from '../src/spatial/core/blocks.ts';
import { HEAD, OPENS, paintBlocks, rowLength, rowOf, seen } from '../src/spatial/core/blocks.ts';

const ROLES = ['centre-backs', 'full-backs', 'midfielders', 'forwards'];
const s = stageOf(408, 200);
const one = (name: string, squad: string, role: number, min: number, all: number, s0: number | null = 5): Ranked => {
  const o = { key: `${name}|${squad}`, pid: 0, name, squad, league: 'X', role, tag: '', also: [], guess: false, s: [s0, 5, 5, 5, 5, 5, 5], p: [], c: { min } } as unknown as OutRow;
  return { key: o.key, name, squad, league: 'X', rank: 1, fes: all, all, pct: 0, comps: { WGP: NaN, SSQ: NaN, CE: NaN, BCC: NaN }, o };
};
const all = (r: Ranked) => r.all;
const rows = [
  one('Ada Back', 'A', 0, 1200, 7.4), one('Bea van Dam', 'A', 0, 900, 5.1), one('Cy Wing', 'A', 1, 1000, 5.9),
  one('Dee Mid', 'A', 2, 1300, 7.8), one('Eve Mid', 'A', 2, 600, 4), one('Flo Front', 'A', 3, 1100, 7, null), one('Gus Front', 'A', 3, 450, 3.2),
  one('Hal Back', 'B', 0, 1200, 3.1), one('Ivy Wing', 'B', 1, 1000, 2.8), one('Jo Mid', 'B', 2, 900, 4.4),
];
const clubs = clubsOf(rows, new Set(), 2);
const club = (n: string): Club => clubs.find((c) => c.name === n)!;
const places = placesFor(clubs, 4);
const made = (n: string, get: (r: Ranked) => number | null | undefined = all, usual = 4.8): Made => madeOf(club(n), get, usual, s, places, ROLES)!;

test('the blocks average to the score the table shows', () => {
  assert.ok(Math.abs(made('A').score - club('A').all) < 1e-9);
  assert.ok(Math.abs(made('B').score - club('B').all) < 1e-9);
  // whoever has no figure for it is left out of it, as they are of the table's
  const first = made('A', (r) => r.o!.s[0]);
  assert.equal(first.players.length, 6);
  assert.ok(Math.abs(first.score - byMinutes(club('A').rows.map((r) => r.o!), (o) => o.s[0])) < 1e-9);
});
test('what everybody adds comes to what the club is over the usual one', () => {
  for (const n of ['A', 'B']) { const m = made(n); assert.ok(Math.abs(m.players.reduce((t, p) => t + p.pull, 0) - (m.score - m.usual)) < 1e-9); }
});
test('a block is as wide as its minutes, and as high as its score', () => {
  const { players, blocks, base, level, score, usual } = made('A');
  const drawn = blocks.filter((b) => b.at[1] > b.at[0]);
  assert.equal(drawn.length, players.length);
  const w = (i: number) => drawn[i].at[1] - drawn[i].at[0];
  players.forEach((p, i) => {
    assert.ok(Math.abs(w(i) / w(0) - p.min / players[0].min) < 1e-9);
    // one scale for all of it, the two sheets with it
    assert.ok(Math.abs((drawn[i].top - base) / (p.v - usual) - (level - base) / (score - usual)) < 1e-6);
  });
  assert.ok(Math.abs(drawn[0].at[0] - s.left) < 1e-9 && Math.abs(drawn[drawn.length - 1].at[1] - s.right) < 1e-9);
});
test('every club has the same count of everything, so one can turn into another', () => {
  assert.deepEqual(places, [2, 1, 2, 2]);
  for (const n of ['A', 'B']) { const m = made(n); assert.equal(m.blocks.length, 7); assert.equal(m.names.length, NAMES); assert.equal(m.roles.length, 4); }
});
test('the names are of who lifts it most, over its own score', () => {
  const m = made('A');
  const on = m.names.filter((n) => n.on);
  assert.ok(on.length > 0 && on.every((n) => n.who!.v > m.score));
  assert.equal(m.best!.who.r.name, 'Dee Mid');
  const rest = m.players.filter((p) => p !== m.best!.who);
  assert.ok(Math.abs(m.best!.without - rest.reduce((t, p) => t + p.v * p.min, 0) / rest.reduce((t, p) => t + p.min, 0)) < 1e-9);
});
test('where nobody is over the usual club, nobody is named or thanked', () => {
  const m = made('B');
  assert.equal(m.best, null);
  assert.ok(m.names.every((n) => !n.on));
});
test('the two heights are never said over each other', () => {
  for (const usual of [4.8, 5.9, 6, 6.1, 6.2]) { const m = made('A', all, usual); assert.ok(Math.abs(m.mine.y - m.others.y) >= 24.9, String(usual)); }
});
test('nothing to draw is said to be nothing', () => {
  assert.equal(madeOf(club('A'), () => null, 5, s, places, ROLES), null);
  assert.equal(madeOf(club('A'), all, NaN, s, places, ROLES), null);
});
test('a name is the last one, with what belongs to it', () => {
  assert.deepEqual(['Virgil van Dijk', 'Rodri', 'Micky van de Ven', 'Elliot Anderson'].map(goesBy), ['van Dijk', 'Rodri', 'van de Ven', 'Anderson']);
});

test('the front of the picture is never foreshortened', () => {
  assert.deepEqual(seen(s, 50, 60), [50, 140]);
  const [x, y] = seen(s, 50, 60, -34);
  assert.ok(x > 50 && y < 140);
});
/** A pen that notes how far up and down each filled face went. */
function pen() {
  const fills: { colour: string; ys: number[] }[] = [];
  let ys: number[] = [];
  const g = { fillStyle: '', strokeStyle: '', lineWidth: 1, globalAlpha: 1, lineJoin: 'round', lineCap: 'round', beginPath: () => { ys = []; }, moveTo: (_: number, y: number) => ys.push(y), lineTo: (_: number, y: number) => ys.push(y), closePath() {}, stroke() {}, clearRect() {}, fill() { fills.push({ colour: g.fillStyle, ys }); } };
  return { g: g as unknown as CanvasRenderingContext2D, fills };
}
test('open, a front goes from the base to its height, and the part over the level is the darker one', () => {
  const inks = Object.fromEntries(['dim', 'dimSide', 'dimTop', 'lit', 'litSide', 'litTop', 'low', 'lowSide', 'lowTop', 'line', 'accent', 'mute'].map((k) => [k, k])) as unknown as Inks;
  const row = rowOf(80, 100, [{ slab: [20, 100], at: [20, 90], top: 150, lines: 3 }, { slab: [100, 200], at: [110, 200], top: 50, lines: 3 }, { slab: [200, 200], at: [200, 200], top: 80, lines: 1 }]);
  assert.equal(row.length, rowLength(3));
  assert.equal(row[HEAD + 4], 150);
  const shut = pen();
  paintBlocks(shut.g, s, row, 3, inks, 0);
  assert.ok(!shut.fills.some((f) => f.colour === 'lit' || f.colour === 'low'), 'it begins as one slab');
  const open = pen();
  paintBlocks(open.g, s, row, 3, inks, OPENS);
  const ends = (colour: string) => open.fills.filter((f) => f.colour === colour).map((f) => [Math.min(...f.ys), Math.max(...f.ys)].map(Math.round));
  assert.deepEqual(ends('dim'), [[100, 120]]);
  assert.deepEqual(ends('lit'), [[50, 100]]);
  assert.deepEqual(ends('low'), [[120, 150]]);
});
