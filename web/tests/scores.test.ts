import assert from 'node:assert/strict';
import { test } from 'node:test';
import { readScores, scoreOf } from '../src/scores.ts';

const all = readScores([
  { clubs: ['Frosinone', 'Parma'] },
  ['2026-11-28', 0, 1, [[55, 0, 1, 7, 1, 0, 0], [61, 0, 1, 9, 2, 0, 'P. Masini'], [90, 4, 0, 5, 2, 1, 0]]],
  ['2026-12-05', 1, 0, [[90, 2, 1, 5, 1, 0, 0], [90, 6, 1, 5, 2, 0, 0]]],
]);

test('a goal has the score with it counted, the home side first', () => {
  assert.deepEqual(scoreOf(all, { d: '2026-11-28', s: 9, m: 61 }), { home: 'Frosinone', away: 'Parma', h: 2, a: 0, atHome: true, minute: '61', assist: 'P. Masini' });
  const late = scoreOf(all, { d: '2026-11-28', s: 5, m: 90 })!;
  assert.equal(late.minute, '90+4');
  assert.equal(late.atHome, false);
});

test('the shot file may be a minute out', () => {
  assert.equal(scoreOf(all, { d: '2026-11-28', s: 7, m: 54 })?.h, 1);
  assert.equal(scoreOf(all, { d: '2026-11-28', s: 7, m: 50 }), null);
});

test('two in one written minute could be either, so neither is claimed', () => {
  assert.equal(scoreOf(all, { d: '2026-12-05', s: 5, m: 90 }), null);
  assert.equal(scoreOf(null, { d: '2026-12-05', s: 5, m: 90 }), null);
});
