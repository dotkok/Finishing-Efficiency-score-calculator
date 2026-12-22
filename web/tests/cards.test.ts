/** src/ui/cards.ts: which sections bring up a card, and what the Studio may change. */
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import type { CardId } from '../src/ui/cards.ts';
import { chosen, LIST } from '../src/ui/cards.ts';

const ids = Object.keys(LIST) as CardId[];
const own = Object.fromEntries(ids.map((id) => [id, LIST[id].on]));

test('with nothing said, every section does as the list says', () => {
  assert.deepEqual(chosen(null, ''), own);
  assert.deepEqual(chosen('', '?cards=perhaps'), own);
});
test('the Studio changes the sections it names, and nothing else', () => {
  assert.deepEqual(chosen('pitch:on goals:off', ''), { ...own, pitch: true, goals: false });
  assert.deepEqual(chosen('nobody:on pitch:maybe <b>', ''), own);
});
test('a link can show either end of it', () => {
  assert.ok(Object.values(chosen('goals:off', '?cards=all')).every((v) => v));
  assert.ok(Object.values(chosen('pitch:on', '?r=3&cards=none')).every((v) => !v));
});
test('a link can show one of them, whatever the Studio says', () => {
  assert.deepEqual(chosen('player-near:off goals:off', '?cards=player-near:on'), { ...own, goals: false, 'player-near': true });
  assert.deepEqual(chosen(null, '?cards=pitch:on,goals:off'), { ...own, pitch: true, goals: false });
});
test('every switch in the list is one the app asks about', () => {
  const src = readdirSync('src', { recursive: true, encoding: 'utf8' }).filter((f) => /\.tsx?$/.test(f) && !f.endsWith('cards.ts')).map((f) => readFileSync(join('src', f), 'utf8')).join('\n');
  for (const id of ids) assert.match(src, new RegExp(`(cards\\(|useCards\\(|Provider value=.?)['"]${id}['"]`), id);
});
