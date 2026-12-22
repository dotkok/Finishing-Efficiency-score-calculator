/**
 * Where pointing brings up a card, and where it does not (2026-12-22).
 *
 * Grace, after using the live site: with a card on every section it was too
 * much. So a card has to say something needed there that is not already on the
 * page. Everywhere else the mark lights up at once, with a small label if it
 * has no name of its own.
 *
 * LIST is the one list: every section, whether it has its card, and what it does
 * with and without. The build writes it out as cards.json (vite.config.ts) for
 * the portfolio's Studio, whose switches come back as a <meta> in the page's
 * head. A section Studio says nothing about does as it says here.
 */
export interface Section { page: string; name: string; /** Has its card unless Studio says otherwise. */ on: boolean; with: string; without: string }
export const LIST = {
  'board-players': { page: 'Overview', name: 'The table: a player’s card', on: true,
    with: 'Rest on a row for their photo, their seven scores and how they differ from whoever is pinned.',
    without: 'The row lights up.' },
  'board-scores': { page: 'Overview', name: 'The table: what a score counts', on: true,
    with: 'Rest on a column’s heading for what goes into that score.',
    without: 'The heading only sorts.' },
  'pitch': { page: 'Overview', name: 'The whole pitch', on: false,
    with: 'Resting on a dot or a score’s name brings the full card.',
    without: 'A dot has a small label, and the player’s line still runs through every score.' },
  'goals': { page: 'Goals, wherever they are listed', name: 'The score as the goal went in', on: true,
    with: 'Rest on a goal for the score, the minute, the scorer and the assist.',
    without: 'The list only.' },
  'player-scores': { page: 'A player’s page', name: 'What a score is made of', on: true,
    with: 'Rest on a score, or one of its parts, for what it counts and their own figures.',
    without: 'The names and the bars only.' },
  'player-crowd': { page: 'A player’s page', name: 'Everybody else on each line', on: false,
    with: 'Pointing at a tick brings that player’s card, and draws them through all seven scores.',
    without: 'A small label. Their line is drawn only while a score is opened.' },
  'player-sides': { page: 'A player’s page', name: 'Best and weakest, their shape, around them', on: false,
    with: 'Each line of these brings a card, and other players are laid over the shape.',
    without: 'What is already written there.' },
  'player-near': { page: 'A player’s page', name: 'Around them: who is most alike', on: false,
    with: 'The player in the middle and the ten most like them round about, one of them compared score by score. The list by score is one press away.',
    without: 'The list by score: whoever is just above and just below.' },
  'charts-own': { page: 'Charts', name: 'Draw your own', on: true,
    with: 'Rest on a dot for that player’s card.',
    without: 'A small label.' },
  'charts-rest': { page: 'Charts', name: 'Every other chart', on: false,
    with: 'Rest on any mark for that player’s card.',
    without: 'A small label.' },
  'compare-scores': { page: 'Compare', name: 'What a score is made of', on: true,
    with: 'Rest on a score’s name for its parts, both players side by side.',
    without: 'The name only shows its numbers when pressed.' },
  'compare-players': { page: 'Compare', name: 'Who else to try', on: false,
    with: 'Rest on a suggested name for that player’s card.',
    without: 'The name, and why they are suggested.' },
  'mix-why': { page: 'Calculator', name: 'Why somebody moved', on: true,
    with: 'Rest on a line for which weights moved them up or down.',
    without: 'Their line and their two places.' },
  'mix-scores': { page: 'Calculator', name: 'What a score counts', on: true,
    with: 'Rest on a weight’s name for what goes into that score.',
    without: 'The name only.' },
  'mix-players': { page: 'Calculator', name: 'The top ten', on: false,
    with: 'Rest on a name for that player’s card.',
    without: 'The row lights up.' },
  'club-players': { page: 'A club’s page', name: 'The team on the pitch', on: false,
    with: 'Rest on a player for their full card, over their heatmap.',
    without: 'Their heatmap, and a small label. A single match keeps its own card, with that day’s numbers.' },
} as const satisfies Record<string, Section>;
export type CardId = keyof typeof LIST;

/** `meta`: "pitch:on goals:off", from the Studio. `query`: ?cards=all or ?cards=none, to see either end of it, or ?cards=player-near:on for one of them. */
export function chosen(meta: string | null, query: string): Record<CardId, boolean> {
  const all = new URLSearchParams(query).get('cards');
  const said = new Map(`${meta ?? ''} ${all ?? ''}`.split(/[\s,]+/).map((w) => w.split(':') as [string, string]));
  return Object.fromEntries(Object.entries(LIST).map(([id, c]) => {
    const s = said.get(id);
    return [id, all === 'all' ? true : all === 'none' ? false : s === 'on' ? true : s === 'off' ? false : c.on];
  })) as Record<CardId, boolean>;
}

const now = typeof document === 'undefined' ? chosen(null, '')
  : chosen(document.querySelector('meta[name="inchstone-cards"]')?.getAttribute('content') ?? null, window.location.search);
/** Whether this section has its card. */
export const cards = (id: CardId): boolean => now[id];
