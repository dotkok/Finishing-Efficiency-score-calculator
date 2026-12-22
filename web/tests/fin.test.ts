/** The four parts of a Finishing score: worked out as the score was, or not shown. Made-up players. */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { PlayerRow } from '../src/engine/fes.ts';
import { rankPopulation } from '../src/engine/fes.ts';
import type { OutRow } from '../src/out.ts';
import { finParts } from '../src/ui/preview/fin.ts';

const shot = (n: number, Gls: number, xG: number, Sh: number, BC = 4, BC_Goals = 2): PlayerRow => ({
  Player: `P${n}`, Squad: 'T', League: 'La Liga', Pos: 'F', Games: 10, Time: 900, Gls, xG, Sh, npxG: xG, npg: Gls, xA: 0,
  SoT: Math.ceil(Sh / 2), BC, BC_Goals, BCM: BC - BC_Goals, 'np:G-xG': Gls - xG, _us_id: `bz${n}-la_liga`,
} as unknown as PlayerRow);
const players = [shot(1, 9, 5, 30, 4, 4), shot(2, 5, 5, 30), shot(3, 2, 5, 30, 4, 1), shot(4, 6, 4, 24), shot(5, 1, 1, 10)];
const scored = new Map(rankPopulation(players.filter((p) => p.Sh > 10)).map((s) => [s.row.Player, s]));
const row = (n: number, role = 3): OutRow => ({
  key: `P${n}|T|La Liga`, pid: n, name: `P${n}`, squad: 'T', league: 'La Liga', role, tag: '', also: [], guess: false, s: [], p: [],
  c: { min: 900, fes: scored.get(`P${n}`)?.fes3 ?? NaN },
});
const rows = [row(1), row(2), row(3), row(4, 2), row(5)];

test('each part is how far ahead of their own position they are, the middle of a tie', () => {
  const of = finParts({ rows }, players)!;
  // the three forwards in order on goals against the chances; P4 is a midfielder, alone among their own
  assert.deepEqual([1, 2, 3].map((n) => of(row(n))![0]), [83, 50, 17]);
  assert.deepEqual(of(row(4, 2)), [50, 50, 50, 50]);
});

test('ten shots or fewer is no score, so no parts', () => {
  assert.equal(finParts({ rows }, players)!(row(5)), null);
});

test('a table from another day does not give the published scores, and then nobody has parts', () => {
  const later = players.map((p) => (p.Player === 'P3' ? { ...p, Gls: 4 } : p));
  assert.equal(finParts({ rows }, later), null);
});
