/** src/ui/cards.ts: which sections bring up a card, and what the Studio may change. */
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import type { CardId, ChoiceId } from '../src/ui/cards.ts';
import { CHOICES, chosen, LIST, picked } from '../src/ui/cards.ts';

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
  assert.deepEqual(chosen('pitch:off goals:off', '?cards=pitch:on'), { ...own, goals: false, pitch: true });
  assert.deepEqual(chosen(null, '?cards=pitch:on,goals:off'), { ...own, pitch: true, goals: false });
});
test('every switch in the list is one the app asks about', () => {
  const src = readdirSync('src', { recursive: true, encoding: 'utf8' }).filter((f) => /\.tsx?$/.test(f) && !f.endsWith('cards.ts')).map((f) => readFileSync(join('src', f), 'utf8')).join('\n');
  for (const id of ids) assert.match(src, new RegExp(`(cards\\(|useCards\\(|Provider value=.?)['"]${id}['"]`), id);
});
test('the whole pitch stays as dots until something is said', () => {
  assert.equal(picked('pitch-look', null, ''), 'dots');
  assert.equal(picked('pitch-look', 'pitch-look:stand', '?cards=pitch-look:both'), 'both');
});
test('a section with more than one way to be shown is one of them, whatever is said', () => {
  for (const id of Object.keys(CHOICES) as ChoiceId[]) assert.ok(CHOICES[id].one in CHOICES[id].of, id);
  assert.equal(picked('near-look', null, ''), 'list');
  assert.equal(picked('near-look', 'pitch:on near-look:star', ''), 'star');
  assert.equal(picked('near-look', 'near-look:star', '?cards=near-look:hill'), 'hill');
  assert.equal(picked('near-look', 'near-look:nonsense', '?cards=all'), 'list');
});
