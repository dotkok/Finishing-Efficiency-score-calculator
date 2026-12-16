/** Why a search came up short, and what undoes it. Run: npm test. Made-up players: no real data in the repo. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { apart, everyone, nearly, reasonOf, whereAre } from '../src/find.ts';
import type { Filters } from '../src/model.ts';
import { nameMatch } from '../src/model.ts';
import type { OutData, OutRow } from '../src/out.ts';

const F = (p: Partial<Filters> = {}): Filters => ({ season: '2026', leagues: [], pos: 'F', floor: 20, minutes: 0, role: 2, by: 'all', mins: 450, ...p });
const P = (id: number, Player: string, Squad: string, League: string, Pos: string, Time: number, Sh = 5) =>
  ({ Player, Squad, League, Pos, Time, Sh, Gls: 1, xG: 0.5, npxG: 0.5, npg: 1, Games: 9, xA: 0.1, SoT: 1, BC: 0, BC_Goals: 0, BCM: 0, 'np:G-xG': 0, _us_id: `bz${id}-${League.toLowerCase().replace(' ', '_')}` });
const players = [
  P(1, 'Gaví Mora', 'Aro', 'La Liga', 'M', 261, 4), P(2, 'Estêvão', 'Cheshire', 'Premier League', 'F M', 325, 15),
  P(3, 'Willian Pachu', 'Seine', 'Ligue 1', 'D', 758), P(4, 'Rodrigo Hernán', 'Citadel', 'Premier League', 'M', 1100, 22),
  P(5, 'Kev Kross', 'Citadel', 'Premier League', 'F', 900, 60), P(6, 'Sam Saver', 'Aro', 'La Liga', 'GK', 1200, 0),
  P(7, 'Pablo Split', 'Aro,Betula', 'La Liga', 'F', 455, 12), P(8, 'Jan Kowalczyk', 'Seine', 'Ligue 1', 'D', 90, 0),
];
const row = (pid: number, role: number, min: number, fes: number): OutRow => {
  const r = players.find((p) => p._us_id.startsWith(`bz${pid}-`))!;
  return { key: `${r.Player}|${r.Squad}|${r.League}`, pid, name: r.Player, squad: r.Squad, league: r.League, role, tag: '', also: [], guess: false, s: [], p: [], c: { min, fes } };
};
const rows = [row(3, 0, 758, NaN), row(4, 2, 1100, 5), row(5, 3, 900, 7)];
const out: OutData = {
  roles: ['centre-backs', 'full-backs', 'midfielders', 'forwards'].map((many) => ({ id: many, name: many[0].toUpperCase() + many.slice(1), many, one: '', w: [] })),
  rows, byKey: new Map(rows.map((r) => [r.key, r])), byPid: new Map(rows.map((r) => [r.pid, r])),
};
const all = everyone({ players }, out);
const ask = (q: string, f = F()) => whereAre(q, all, f, out);

test('everyone is there once, with their scores where they have them', () => {
  assert.equal(all.length, players.length);
  assert.equal(all.find((s) => s.pid === 4)!.row, rows[1]);
  assert.deepEqual(all.find((s) => s.pid === 8)!.roles, [0, 1]);
  const few = new Map([[8, row(8, 1, 90, NaN)]]);
  assert.deepEqual(everyone({ players }, out, few).find((s) => s.pid === 8)!.roles, [1]);
});

test('names as people type them', () => {
  assert.equal(nameMatch('Estêvão', 'estevao'), 0);
  assert.equal(nameMatch('Valentín Barco', 'barco'), 1);
  assert.equal(nameMatch('Valentín Barco', 'val bar'), 3);
  assert.equal(nameMatch('Valentín Barco', 'barco cheshire', 'Cheshire'), 5);
  // the feed's name is shorter than the one everybody knows
  assert.equal(nameMatch('Estêvão', 'Estevao Willian'), 6);
  assert.equal(nameMatch('Willian Pachu', 'Estevao Willian'), -1);
  assert.equal(nameMatch('Valentín Barco', 'bellingham'), -1);
});

test('too few minutes: how many, and the button that shows them', () => {
  const { misses: [m] } = ask('gavi');
  assert.equal(reasonOf(m), 'has played 261 minutes this season, and the list starts at 450.');
  assert.deepEqual(m.fix, { mins: 0 });
  assert.equal(ask('gavi', F({ mins: 0 })).misses.length, 0);
});

test('the search that found nobody: Estevao Willian', () => {
  const { misses } = ask('estevao willian', F({ role: 3 }));
  assert.deepEqual(misses.map((m) => m.who.name), ['Estêvão']);
  assert.deepEqual(misses[0].fix, { mins: 0 });
});

test('several reasons at once are undone together', () => {
  const { misses: [m] } = ask('kross', F({ role: 2, mins: 1200, leagues: ['La Liga'] }));
  assert.deepEqual(m.fix, { mins: 450, role: 3, leagues: ['La Liga', 'Premier League'] });
  assert.match(reasonOf(m), /^has played 900 minutes.* or more\. They also play with the forwards, not the midfielders\. They also play in the Premier League, which is filtered out\.$/);
  assert.equal(m.act, 'lower the minutes to 450, show the forwards and add the Premier League');
});

test('two clubs, neither of them for long enough', () => {
  assert.match(reasonOf(ask('split', F({ role: 3 })).misses[0]), /455 minutes this season, but not 450 at any one club/);
});

test('a goalkeeper has no button, because no filter would help', () => {
  const { misses: [m] } = ask('saver');
  assert.equal(m.fix, null);
  assert.match(reasonOf(m), /goalkeeper/);
});

test('nobody is called that: the nearest names, or nothing', () => {
  assert.deepEqual(ask('kowalcyzk').near.map((s) => s.name), ['Jan Kowalczyk']);
  assert.deepEqual(ask('zzzzzz'), { misses: [], near: [] });
  assert.equal(apart('gavi', 'gvai', 2), 1);
  assert.equal(nearly('abc', all).length, 0);
});

test('a club finds its players when nobody has that name', () => {
  assert.deepEqual(ask('seine').misses.map((m) => m.who.pid), [3, 8]);
});

test('the finishing board: shots, position, minutes', () => {
  const fin = (q: string, f = F()) => whereAre(q, all, f, null).misses[0];
  assert.match(reasonOf(fin('gavi')), /taken 4 shots, and this board keeps players with more than 20\. They are also listed as a midfielder/);
  assert.deepEqual(fin('gavi').fix, { floor: 0, pos: 'FMD' });
  assert.deepEqual(fin('hernan', F({ minutes: 1350 })).fix, { pos: 'FMD', minutes: 900 });
  assert.equal(fin('kowalczyk').fix, null);
  assert.equal(whereAre('kross', all, F(), null).misses.length, 0);
});

test('whatever the button changes is enough to bring them back', () => {
  for (const f of [F(), F({ role: 0, mins: 1200, leagues: ['Bundesliga'], by: 'fin' }), F({ role: 3, floor: 40, minutes: 1800, leagues: ['La Liga'] })]) {
    for (const s of all) for (const o of [out, null]) {
      for (const m of whereAre(s.name, all, f, o).misses.filter((x) => x.who === s && x.fix)) {
        assert.equal(whereAre(s.name, all, { ...f, ...m.fix }, o).misses.some((x) => x.who === s), false, `${s.name}: ${JSON.stringify(m.fix)}`);
      }
    }
  }
});
