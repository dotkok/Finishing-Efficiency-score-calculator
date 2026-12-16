/** Players under 450 minutes: listed beside the ranked, and never changing them. Made-up players: no real data in the repo. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { listFew, overalls, rankOut } from '../src/out.ts';
import type { Few, OutData, OutFilters, OutRow } from '../src/out.ts';

const row = (pid: number, role: number, min: number, s: (number | null)[], fes = NaN, league = 'La Liga'): OutRow =>
  ({ key: `P${pid}|T|${league}`, pid, name: `P${pid}`, squad: 'T', league, role, tag: '', also: [], guess: false, s, p: [], c: { min, fes } });
const rows = [
  row(1, 2, 1200, [7, 6, 6, 5, 5, 5, null, 5]), row(2, 2, 900, [5, 5, 5, 5, 5, 5, null, 5]),
  row(3, 2, 460, [3, 4, 4, 5, 5, 5, null, 5]), row(4, 3, 900, [5, 5, 5, 5, 5, 5, 8, 5], 8),
];
const out: OutData = {
  roles: ['CB', 'FB', 'CM', 'FW'].map((id) => ({ id, name: id, many: id, one: '', w: [0.3, 0.2, 0.2, 0.1, 0.1, 0.1, 0, 0] })),
  rows, byKey: new Map(rows.map((r) => [r.key, r])), byPid: new Map(rows.map((r) => [r.pid, r])),
};
const under = [row(11, 2, 90, [5.2, 5, 5, 5, 5, 5, null, 5]), row(12, 2, 261, [9, 9, 9, 9, 9, 9, null, 5], NaN, 'Serie A'), row(13, 3, 246, [5, 5, 5, 5, 5, 5, 7.6, 5], 7.66)];
const few: Few = { rows: under, byKey: new Map(under.map((r) => [r.key, r])), byPid: new Map(under.map((r) => [r.pid, r])) };
const F = (p: Partial<OutFilters> = {}): OutFilters => ({ role: 2, by: 'all', leagues: [], mins: 450, ...p });

test('the ranking is the same with and without them', () => {
  const before = JSON.stringify([rankOut(out, F()), [...overalls(out, 2)]]);
  listFew(out, few, F({ mins: 0 }));
  assert.equal(JSON.stringify([rankOut(out, F({ mins: 0 })), [...overalls(out, 2)]]), before);
});

test('the most played first, marked, and without a place', () => {
  const l = listFew(out, few, F({ mins: 0 }));
  assert.deepEqual(l.map((r) => r.name), ['P12', 'P11']);
  assert.ok(l.every((r) => r.few && r.rank === 0));
});

test('they are read off the ranked players’ own scale', () => {
  // the same scores as a ranked player give the same overall
  const twin: Few = { ...few, rows: [row(21, 2, 100, rows[0].s)] };
  assert.equal(listFew(out, twin, F({ mins: 0 }))[0].fes, rankOut(out, F()).find((r) => r.name === 'P1')!.fes);
});

test('the league and the score asked for are kept', () => {
  assert.deepEqual(listFew(out, few, F({ mins: 0, leagues: ['Serie A'] })).map((r) => r.name), ['P12']);
  assert.equal(listFew(out, few, F({ mins: 0, role: 3, by: 'fin' }))[0].fes, 7.66);
  assert.equal(listFew(out, few, F({ mins: 0, by: 'ball' }))[0].fes, 9);
});
