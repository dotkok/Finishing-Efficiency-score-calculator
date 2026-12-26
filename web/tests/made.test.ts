/** What a club's score is made of (views/leagues/made.ts), and the picture of it (spatial/core/blocks.ts). Made-up players. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import type { Ranked } from '../src/model.ts';
import type { OutRow } from '../src/out.ts';
import type { Club } from '../src/views/leagues/figures.ts';
import { byMinutes, clubsOf } from '../src/views/leagues/figures.ts';
import type { Laid, Player } from '../src/views/leagues/made.ts';
import { cardOf, gamesCard, goesBy, layOut, monthName, monthsOf, pageOf, placesFor, playedOf, playersOf } from '../src/views/leagues/made.ts';
import { endsOf, strengthsOf } from '../src/views/leagues/ends.ts';
import type { Meeting } from '../src/out.ts';
import type { Inks } from '../src/spatial/core/blocks.ts';
import { HEAD, OPENS, paintBlocks, outline, rowLength, rowOf, seen } from '../src/spatial/core/blocks.ts';

const ROLES = ['centre-backs', 'full-backs', 'midfielders', 'forwards'];
const size = cardOf(408, 200);
const s = size.stage;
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
const places = placesFor(clubs.map((c) => playersOf(c, all)), 4);
const made = (n: string, get: (r: Ranked) => number | null | undefined = all, usual = 4.8, z = size): Laid<Player> => layOut(playersOf(club(n), get), usual, z, places, ROLES)!;

test('the blocks average to the score the table shows', () => {
  assert.ok(Math.abs(made('A').score - club('A').all) < 1e-9);
  assert.ok(Math.abs(made('B').score - club('B').all) < 1e-9);
  // whoever has no figure for it is left out of it, as they are of the table's
  const first = made('A', (r) => r.o!.s[0]);
  assert.equal(first.pieces.length, 6);
  assert.ok(Math.abs(first.score - byMinutes(club('A').rows.map((r) => r.o!), (o) => o.s[0])) < 1e-9);
});
test('what everybody adds comes to what the club is over the usual one', () => {
  for (const n of ['A', 'B']) { const m = made(n); assert.ok(Math.abs(m.pieces.reduce((t, p) => t + p.pull, 0) - (m.score - m.usual)) < 1e-9); }
});
test('a block is as wide as its minutes, and as high as its score', () => {
  const { pieces, blocks, base, level, score, usual } = made('A');
  const drawn = blocks.filter((b) => b.at[1] > b.at[0]);
  assert.equal(drawn.length, pieces.length);
  const w = (i: number) => drawn[i].at[1] - drawn[i].at[0];
  pieces.forEach(({ p, i: mine, at }, i) => {
    assert.equal(blocks[mine].at, at);
    assert.ok(Math.abs(w(i) / w(0) - p.weight / pieces[0].p.weight) < 1e-9);
    // one scale for all of it, the two sheets with it
    assert.ok(Math.abs((drawn[i].top - base) / (p.v - usual) - (level - base) / (score - usual)) < 1e-6);
  });
  assert.ok(Math.abs(drawn[0].at[0] - s.left) < 1e-9 && Math.abs(drawn[drawn.length - 1].at[1] - s.right) < 1e-9);
});
test('every club has the same count of everything, so one can turn into another', () => {
  assert.deepEqual(places, [2, 1, 2, 2]);
  for (const n of ['A', 'B']) { const m = made(n); assert.equal(m.blocks.length, 7); assert.equal(m.names.length, size.names); assert.equal(m.groups.length, 4); }
});
test('the names are of who lifts it most, over its own score', () => {
  const m = made('A');
  const on = m.names.filter((n) => n.on);
  assert.ok(on.length > 0 && on.every((n) => n.who!.v > m.score));
  assert.equal(m.best!.p.r.name, 'Dee Mid');
  const rest = m.pieces.map((x) => x.p).filter((p) => p !== m.best!.p);
  assert.ok(Math.abs(m.best!.without - rest.reduce((t, p) => t + p.v * p.weight, 0) / rest.reduce((t, p) => t + p.weight, 0)) < 1e-9);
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
  assert.equal(layOut(playersOf(club('A'), () => null), 5, size, places, ROLES), null);
  assert.equal(layOut(playersOf(club('A'), all), NaN, size, places, ROLES), null);
});
test('a name is the last one, with what belongs to it', () => {
  assert.deepEqual(['Virgil van Dijk', 'Rodri', 'Micky van de Ven', 'Elliot Anderson'].map(goesBy), ['van Dijk', 'Rodri', 'van de Ven', 'Anderson']);
});


const day = (m: number, d: number) => Date.UTC(2026, m, d);
const meet = (home: string, away: string, date: number, h: number, a: number): Meeting => ({ day: String(date), date, home, away, h: { xg: h, n: 10, g: 1 }, a: { xg: a, n: 8, g: 0 } });
const league = endsOf([meet('A', 'B', day(7, 20), 2, 0.5), meet('C', 'A', day(8, 3), 1.5, 1), meet('A', 'C', day(8, 9), 1, 0.9), meet('B', 'A', day(9, 1), NaN, 1), meet('B', 'C', day(9, 9), 1, 1)], () => 'X');
test('the matches average to the difference the table shows, and a lost one is left out', () => {
  const months = monthsOf(league);
  assert.deepEqual(months.map((m) => monthName(m).slice(0, 3)), ['Aug', 'Sep', 'Oct']);
  for (const e of league) {
    const m = layOut(playedOf(e, months), 0, gamesCard(408, 200), placesFor(league.map((x) => playedOf(x, months)), months.length), months.map(monthName))!;
    assert.ok(Math.abs(m.score - strengthsOf(league).find((x) => x.name === e.name)!.v) < 1e-9, e.name);
  }
  const a = playedOf(league.find((e) => e.name === 'A')!, months);
  assert.deepEqual(a.map((p) => [p.says, p.group, Number(p.v.toFixed(2))]), [['B', 0, 1.5], ['C', 1, -0.5], ['C', 1, 0.1]]);
});
test('on a club page there is room for more of the names, and the same sums', () => {
  const big = made('A', all, 4.8, pageOf(1100));
  assert.ok(Math.abs(big.score - club('A').all) < 1e-9);
  assert.ok(big.names.filter((n) => n.on).length >= made('A').names.filter((n) => n.on).length);
});
test('a block is as wide and as tall to a pointer as it is drawn, side and top as well', () => {
  const m = made('A');
  for (const { i, at, top } of m.pieces) {
    const p = outline(s, m.base, m.blocks[i]);
    const [xs, ys] = [p.map((q) => q[0]), p.map((q) => q[1])];
    assert.ok(Math.abs(Math.min(...xs) - at[0]) < 1e-6);
    // the back right corner, which leans over whatever stands to the right
    assert.ok(Math.abs(Math.max(...xs) - seen(s, at[1], 0, -s.deep)[0]) < 1e-6);
    assert.ok(Math.max(...ys) >= s.h - Math.min(m.base, top) - 1e-6);
  }
});
test('without a player the level goes to where the rest would put it, and no two words meet there', () => {
  const m = made('A');
  assert.deepEqual(m.levelAt(m.score), { level: m.level, mine: m.mine, others: m.others });
  for (const p of m.pieces) {
    const at = m.levelAt(p.without);
    assert.equal(at.level > m.level, p.p.v < m.score);
    assert.ok(Math.abs(at.mine.y - at.others.y) >= 25 - 1e-6);
  }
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
