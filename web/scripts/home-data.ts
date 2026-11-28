/**
 * The home page's own data: the rows it actually shows, so its first view
 * stays inside the Round 3 budget (plan §7, ≤ 200 KB gz).
 * =========================================================================
 *   node --experimental-strip-types scripts/home-data.ts    (run by prebuild)
 *
 * Home shows one population: forwards with more than 20 shots (D4). Because
 * every FES score is relative to its population, the rows of that population
 * are ALL the home page needs to compute the same scores and ranks as the
 * full board does. This script selects them with the engine's own
 * queryPlayers (no second copy of the filter), keeps the snapshot's row order
 * (ties stay in the same order), then proves it: the subset ranked alone must
 * equal the full snapshot's ranking of that population, value for value, or
 * the build fails. Output: public/derived/home.json (git-ignored, rebuilt
 * every build).
 */
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadPlayers, queryPlayers, rankPopulation } from '../src/engine/fes.ts';
import type { Snapshot } from '../src/engine/fes.ts';

const WEB = join(dirname(fileURLToPath(import.meta.url)), '..');
const FLOOR = 20; // keep in step with SAMPLE_FLOOR in src/pages/Home.tsx
const filter = { positions: ['F'], minShots: FLOOR };

const snap = JSON.parse(readFileSync(join(WEB, 'public', 'data', 'players.json'), 'utf8')) as Snapshot;
const all = loadPlayers(snap);
const keep = new Set(queryPlayers(all, filter));
const rows = snap.rows.filter((_, i) => keep.has(all[i]));
const subset: Snapshot = { schema: snap.schema, cols: snap.cols, rows };

const a = rankPopulation(queryPlayers(all, filter));
const b = rankPopulation(queryPlayers(loadPlayers(subset), filter));
const same = (x: number, y: number) => (Number.isNaN(x) && Number.isNaN(y)) || x === y;
const bad = a.length !== b.length || a.some((s, i) =>
  s.row.Player !== b[i].row.Player || s.rank !== b[i].rank || !same(s.fes3, b[i].fes3)
  || !same(s.WGP, b[i].WGP) || !same(s.SSQ, b[i].SSQ) || !same(s.CE, b[i].CE) || !same(s.BCC, b[i].BCC));
if (bad) {
  console.error('home-data: the subset does not rank exactly as the full snapshot; refusing to write it');
  process.exit(1);
}
const out = join(WEB, 'public', 'derived', 'home.json');
mkdirSync(dirname(out), { recursive: true });
writeFileSync(out, JSON.stringify(subset));
console.log(`home-data: ${rows.length} of ${snap.rows.length} rows, ranking identical to the full snapshot`);
