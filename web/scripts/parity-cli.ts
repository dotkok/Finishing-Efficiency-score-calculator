/**
 * Parity harness, TypeScript side. Driven by tests/test_parity.py over
 * stdin/stdout; not part of the app bundle.
 *
 *   node --experimental-strip-types web/scripts/parity-cli.ts < request.json
 *
 * Request:
 *   { dataDir, weights?, combos: [{ name, filter }],
 *     holdOneOut?: { filter, fieldSet: "full" | "no-big-chances" } }
 * Response:
 *   { combos: { [name]: Row[] }, holdOneOut?: HoldRow[] }
 * where Row = [player, squad, league, WGP, SSQ, CE, BCC, fes3, fes, rank, pct]
 * and HoldRow = [player, squad, league, boardFes, calcFes, boardRank,
 *                calcRank, boardPct, calcPct, boardFes3, calcFes3]
 *
 * NaN is sent as null (JSON has no NaN).
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  inputFromRow,
  loadPlayers,
  queryPlayers,
  rankPopulation,
  scoreCandidate,
  WEIGHTS,
} from '../src/engine/fes.ts';
import type { CalculatorInput, PlayerFilter, Weights } from '../src/engine/fes.ts';

interface Request {
  dataDir: string;
  weights?: Weights;
  combos: { name: string; filter: PlayerFilter }[];
  holdOneOut?: { filter: PlayerFilter; fieldSet: 'full' | 'no-big-chances' };
}

const num = (x: number): number | null => (Number.isNaN(x) ? null : x);

const req: Request = JSON.parse(readFileSync(0, 'utf8'));
const snap = JSON.parse(readFileSync(join(req.dataDir, 'players.json'), 'utf8'));
const players = loadPlayers(snap);
const weights = req.weights ?? WEIGHTS;

const out: Record<string, unknown> = { combos: {} };
const combos = out.combos as Record<string, unknown[]>;

for (const { name, filter } of req.combos) {
  combos[name] = rankPopulation(queryPlayers(players, filter), weights).map((s) => [
    s.row.Player, s.row.Squad, s.row.League,
    num(s.WGP), num(s.SSQ), num(s.CE), num(s.BCC),
    num(s.fes3), num(s.fes), s.rank, s.percentile,
  ]);
}

if (req.holdOneOut) {
  const { filter, fieldSet } = req.holdOneOut;
  const pop = queryPlayers(players, filter);
  const board = new Map(rankPopulation(pop, weights).map((s) => [s.row, s]));
  const t0 = performance.now();
  out.holdOneOut = pop.map((row, i) => {
    let input: CalculatorInput = inputFromRow(row);
    if (fieldSet === 'no-big-chances') {
      // The old Dash form's field set: no big-chance inputs at all.
      input = { ...input, bigChances: null, bigChanceGoals: null };
    }
    const rest = pop.slice(0, i).concat(pop.slice(i + 1));
    const { scored } = scoreCandidate(rest, input, weights);
    const b = board.get(row)!;
    return [
      row.Player, row.Squad, row.League,
      num(b.fes), num(scored.fes), b.rank, scored.rank, b.percentile, scored.percentile,
      num(b.fes3), num(scored.fes3),
    ];
  });
  out.holdOneOutMs = Math.round(performance.now() - t0);
}

process.stdout.write(JSON.stringify(out));
