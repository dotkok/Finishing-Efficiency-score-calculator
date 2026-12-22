/**
 * What each part of a score counts, in plain words, and the player's own figure
 * for it. In the order of PART_NAMES and PART_W (out.ts).
 */
export interface Part { what: string; fig: (c: Record<string, number>) => string }
export const shown = (v: number, d = 1) => (Number.isFinite(v) ? v.toFixed(d) : '—');
const pc = (v: number) => (Number.isFinite(v) ? `${Math.round(v * 100)}%` : '—');
const perGame = (c: Record<string, number>, k: string) => c[k] / Math.max(c.min / 90, 1e-9);

export const PARTS: Part[][] = [
  [
    { what: 'Loose balls picked up.', fig: (c) => `${shown(c.rec)} a game` },
    { what: 'Tackles made.', fig: (c) => `${shown(c.tkl)} a game` },
    { what: 'Passes cut out.', fig: (c) => `${shown(c.int)} a game` },
    { what: 'Balls headed or kicked clear.', fig: (c) => `${shown(c.clr)} a game` },
    { what: 'Shots and passes blocked.', fig: (c) => `${shown(c.blk)} a game` },
  ],
  [
    { what: 'Tackles won, out of tackles tried and times dribbled past. Ten average tries are added first, so a handful of tackles cannot reach either end.', fig: (c) => `${pc(c.gw)} won` },
    { what: 'Tackles minus times dribbled past, a game, scaled for possession.', fig: (c) => `${shown(c.net)} a game` },
    { what: 'Headers won, out of headers contested, with twelve average tries added first.', fig: (c) => `${pc(c.aw)} won` },
    { what: 'Headers won, a game.', fig: (c) => `${shown(c.aw90)} a game` },
  ],
  [
    { what: 'Passes completed above what is expected of them, given how many go into the other half, how many are long, and how much of the ball the team has.', fig: (c) => `${pc(c.cmp)} completed, ${pc(c.exp)} expected` },
    { what: 'Passes completed in the other team’s half, out of those tried there, with forty average passes added first.', fig: (c) => `${pc(c.oppp)} completed` },
    { what: 'Long passes that found a team-mate.', fig: (c) => `${shown(c.lng)} a game` },
    { what: 'Crosses that found a team-mate.', fig: (c) => `${shown(c.crs)} a game` },
    { what: 'Passes that found a team-mate in the other team’s half.', fig: (c) => `${shown(c.opph)} a game` },
  ],
  [
    { what: 'Runs with the ball that take it well towards goal.', fig: (c) => `${shown(c.pc)} a game` },
    { what: 'Passes straight before a shot.', fig: (c) => `${shown(c.kp)} a game` },
    { what: 'How likely their passes were to become goals, from where the shots came.', fig: (c) => `${shown(c.xa90, 2)} a game` },
    { what: 'Passes before a goal.', fig: (c) => `${c.a ?? 0} in ${Math.round(c.min).toLocaleString('en-GB')} minutes` },
  ],
  [
    { what: 'Players beaten.', fig: (c) => `${shown(c.dw90)} a game` },
    { what: 'Dribbles won, out of those tried, with fifteen average tries added first.', fig: (c) => `${pc(c.dw)} won` },
    { what: 'Wanting the ball and running at people.', fig: (c) => `${shown(c.dt90)} a game` },
    { what: 'Times robbed or let the ball get away, for every touch. Fewer is better.', fig: (c) => `${shown(c.lost)} lost in 100 touches` },
  ],
  [
    { what: 'Expected goals: how good the chances were, penalties left out.', fig: (c) => `${shown(c.npx90, 2)} a game` },
    { what: 'Shots, penalties left out.', fig: (c) => `${shown(c.nsh90)} a game` },
    { what: 'Clear chances: the ones a player is expected to score.', fig: (c) => `${shown(perGame(c, 'big'), 2)} a game` },
  ],
  [{ what: 'Goals against what their chances were worth, how good those chances were, and how many came from the clearest ones.', fig: (c) => (Number.isFinite(c.fes) ? `FES ${shown(c.fes, 2)}` : 'too few shots') }],
];
