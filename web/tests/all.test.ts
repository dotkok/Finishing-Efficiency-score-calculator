/** Every position at once, and a page per player: places stay within a position, and links keep meaning what they meant. Made-up players. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { whyNotScored } from '../src/find.ts';
import type { Someone } from '../src/find.ts';
import type { Filters } from '../src/model.ts';
import { placeOf } from '../src/model.ts';
import { ALL, listFew, rankOut, roleOf, unplaced } from '../src/out.ts';
import type { Few, OutData, OutFilters, OutRow } from '../src/out.ts';
import { parse, serialize } from '../src/state.ts';

const row = (pid: number, role: number, min: number, s: (number | null)[], fes = NaN, league = 'La Liga'): OutRow =>
  ({ key: `P${pid}|T|${league}`, pid, name: `P${pid}`, squad: 'T', league, role, tag: '', also: [], guess: false, s, p: [], c: { min, fes } });
const rows = [
  row(1, 2, 1200, [7, 6, 6, 5, 5, 5, null, 5]), row(2, 2, 900, [5, 5, 5, 5, 5, 5, null, 5]), row(3, 2, 460, [3, 4, 4, 5, 5, 5, null, 5]),
  row(4, 3, 900, [5, 5, 5, 5, 5, 9, 8, 5], 8), row(5, 3, 900, [5, 5, 5, 5, 5, 4, 4, 5], 3, 'Serie A'),
  row(6, 0, 1300, [8, 8, 5, 4, 4, 5, null, 5]), row(7, 0, 1000, [4, 4, 5, 4, 4, 5, null, 5]),
];
const out: OutData = {
  roles: ['CB', 'FB', 'CM', 'FW'].map((id, i) => ({ id, name: id, many: id, one: '', w: i === 3 ? [0, 0, 0, 0.2, 0.2, 0.4, 0.2, 0] : [0.3, 0.2, 0.2, 0.1, 0.1, 0.1, 0, 0] })),
  rows, byKey: new Map(rows.map((r) => [r.key, r])), byPid: new Map(rows.map((r) => [r.pid, r])),
};
const F = (p: Partial<OutFilters> = {}): OutFilters => ({ role: ALL, by: 'all', leagues: [], mins: 450, ...p });

test('every position is the four boards in one, and nobody’s score, place or percentile changes', () => {
  const all = rankOut(out, F());
  assert.equal(all.length, rows.length);
  for (const role of [0, 1, 2, 3]) for (const r of rankOut(out, F({ role }))) {
    const same = all.find((x) => x.key === r.key)!;
    assert.deepEqual([same.fes, same.rank, same.of, same.pct, same.all], [r.fes, r.rank, r.of, r.pct, r.all]);
  }
  assert.deepEqual(all.map((r) => r.fes), all.map((r) => r.fes).sort((a, b) => b - a));
});

test('a place says which position it is in, and only where positions are mixed', () => {
  const all = rankOut(out, F());
  assert.equal(all.filter((r) => r.rank === 1).length, 3);
  assert.equal(placeOf(all.find((r) => r.name === 'P4')!), '1 FW');
  assert.equal(placeOf(rankOut(out, F({ role: 3 }))[0]), '1');
  assert.equal(all.find((r) => r.name === 'P5')!.of, 2);
});

test('the filters keep to every position too', () => {
  assert.deepEqual(rankOut(out, F({ leagues: ['Serie A'] })).map((r) => [r.name, r.rank]), [['P5', 1]]);
  assert.deepEqual(rankOut(out, F({ by: 'fin' })).map((r) => r.name), ['P4', 'P5']);
});

test('the words and weights of everyone belong to nobody in particular', () => {
  const r = roleOf(out, ALL);
  assert.equal(r.many, 'players');
  assert.ok(Math.abs(r.w.reduce((a, b) => a + b, 0) - 1) < 1e-9);
  assert.equal(roleOf(out, 3), out.roles[3]);
});

test('someone the filters leave out still has their numbers, and no place', () => {
  const u = unplaced(out, rows[4], 'all');
  assert.equal(u.fes, rankOut(out, F()).find((r) => r.name === 'P5')!.fes);
  assert.ok(u.off && u.rank === 0);
});

test('those under 450 minutes are listed from every position, the most played first', () => {
  const under = [row(11, 2, 90, [5, 5, 5, 5, 5, 5, null, 5]), row(12, 3, 261, [5, 5, 5, 5, 5, 5, 6, 5])];
  const few: Few = { rows: under, byKey: new Map(under.map((r) => [r.key, r])), byPid: new Map(under.map((r) => [r.pid, r])) };
  assert.deepEqual(listFew(out, few, F({ mins: 0 })).map((r) => r.name), ['P12', 'P11']);
});

test('nobody is hidden for their position when every one is showing', () => {
  const s = { key: rows[3].key, pid: 4, name: 'P4', squad: 'T', league: 'La Liga', pos: 'F', keeper: false, roles: [3], mins: 900, games: 10, shots: 20, goals: 5, xg: 4, xa: 1, row: rows[3] } as unknown as Someone;
  const f = { ...parse('#/').filters, role: ALL } as Filters;
  assert.equal(whyNotScored(s, f, out), null);
  assert.ok(whyNotScored(s, { ...f, role: 0 }, out)!.why[0].includes('FW'));
});

test('the app opens on every position, and a link from before then opens where it did', () => {
  assert.equal(parse('#/').filters.role, ALL);
  assert.equal(parse('').filters.role, ALL);
  assert.equal(parse('#/goals?s=2026').filters.role, ALL);
  // these named no position because midfielders went without saying
  for (const old of ['#/?s=2026&by=pass', '#/charts?s=2026&by=crea', '#/?s=2026&p=Pedri%7CFC+Barcelona%7CLa+Liga', '#/compare?s=2026&a=x&b=y']) assert.equal(parse(old).filters.role, 2, old);
  assert.equal(parse('#/?s=2026&role=3&p=x').filters.role, 3);
  assert.equal(parse('#/?s=2026&role=0').filters.role, 0);
  assert.equal(parse('#/?s=2026&role=9').filters.role, ALL);
  // Finishing has positions of its own, and never had this one
  assert.equal(parse('#/finishing?s=2026&p=x').filters.role, ALL);
});

test('a link written now opens on what it was written from', () => {
  for (const h of ['#/', '#/?s=2026&by=pass&role=all', '#/?s=2026&role=3', '#/?s=2026&role=2&p=x', '#/?s=2026&p=x&role=all', '#/?s=2026&p=x&list=1&role=all', '#/compare?s=2026&a=x&b=y&role=all', '#/finishing?s=2025&pos=FMD&p=x']) {
    const s = parse(h);
    assert.equal(serialize(s), h);
    assert.deepEqual(parse(serialize(s)), s);
  }
});

test('a player in the link opens their page, unless the board is asked to stay', () => {
  assert.equal(parse('#/?s=2026&p=x&role=all').list, false);
  assert.equal(parse('#/?s=2026&p=x&list=1&role=all').list, true);
  // nobody chosen: there is nothing to stay beside
  assert.ok(!serialize({ ...parse('#/'), list: true }).includes('list'));
});
