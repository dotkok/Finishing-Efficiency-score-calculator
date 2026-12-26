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
  // built 2026-12-26, and off until Grace has used it
  'club-scores': { page: 'Leagues', name: 'Club by club: what a number is made of', on: false,
    with: 'Rest on any number, or press and hold it on a phone. A score shows its players as blocks, finishing and the xG difference its matches, and Top 100 the players counted.',
    without: 'The numbers only.' },
  'club-two': { page: 'Leagues', name: 'Two clubs, side by side', on: false,
    with: 'A section under Club by club, for one league: two clubs’ scores as lines, and their players in each position. A + on each club’s row sends it there.',
    without: 'No such section, and no + on the rows.' },
  'club-overall': { page: 'A club’s page', name: 'The overall score at the top', on: false,
    with: 'Press “See its players” for the score as blocks. Rest on a block for the club without that player.',
    without: 'The score and its place.' },
  'league-clubs': { page: 'Leagues', name: 'All five: a league’s number', on: false,
    with: 'Rest on a league’s number, or its mark in how each league plays, for the clubs behind it.',
    without: 'The numbers only.' },
  'league-lit': { page: 'Leagues', name: 'All five: one league down the page', on: false,
    with: 'Pointing at a league brings it forward in every section, and the one followed has its name in the accent.',
    without: 'Each section keeps to itself.' },
  'section-names': { page: 'Leagues', name: 'On a phone: the section names', on: false,
    with: 'A row of the page’s sections stays under the header, and a press goes there.',
    without: 'Scroll to find them.' },
  'club-players': { page: 'A club’s page', name: 'The team on the pitch', on: false,
    with: 'Rest on a player for their full card, over their heatmap.',
    without: 'Their heatmap, and a small label. A single match keeps its own card, with that day’s numbers.' },
} as const satisfies Record<string, Section>;
export type CardId = keyof typeof LIST;

/** Where there is more than on and off: one of several ways to show a section, `one` unless Studio says otherwise. */
export interface Choice { page: string; name: string; one: string; /** Where in the app it can be seen, from the # on. */ see: string; of: Record<string, { label: string; says: string }> }
export const CHOICES = {
  // built 2026-12-26: Grace asked for both, and the dots stay until Studio says otherwise
  'pitch-look': { page: 'Overview', name: 'The whole pitch: how it stands', one: 'dots', see: '#/?s=2026&role=all', of: {
    dots: { label: 'Dots', says: 'A dot for each player, lying flat, as it has always been.' },
    blocks: { label: 'Blocks', says: 'The dots gather into piles of blocks on seven shelves, seen square on. A switch over the chart goes back to the dots.' },
    stand: { label: '3D stand', says: 'The pitch folds up into a stand that can be turned. A switch over the chart goes back to the dots. It is a bigger download, fetched only when it is shown; with less motion, the blocks take its place.' },
    both: { label: 'Blocks or 3D stand, whoever is reading chooses', says: 'The blocks first, with a switch over the chart to the stand and to the dots.' },
  } },
  'league-deck': { page: 'Leagues', name: 'All five, on a phone: how the leagues are laid out', one: 'list', see: '#/leagues?s=2026&role=all', of: {
    list: { label: 'One under another', says: 'Every league in full, down the page.' },
    pack: { label: 'A pack of cards', says: 'One league in front and the others behind it, their names in sight. Slide it away, or press a name.' },
    row: { label: 'A row of cards', says: 'One league, and the edge of the next. Slide along, or press a name over them.' },
    both: { label: 'Pack or row, whoever is reading chooses', says: 'The pack first, with a small switch over it to change to the row.' },
  } },
  // Every drawing is shelved (Grace, 2026-12-22: "they all look odd to me"), and kept for when there is something to compare them with.
  'near-look': { page: 'A player’s page', name: 'Around them: how the ten most alike are shown', one: 'list', see: '#/?s=2026&role=3&p=Lamine%20Yamal%7CFC%20Barcelona%7CLa%20Liga', of: {
    glitch: { label: 'Glitch between three (shelved)', says: 'Star, then Orbit, then Branches, with the site’s glitch at every change. It waits while anybody is using the section, and stops for good once a visitor picks one.' },
    star: { label: 'Star (shelved)', says: 'The player is a star, and each point reaches for somebody like them: the more alike, the shorter.' },
    orbit: { label: 'Orbit (shelved)', says: 'They go round the player, whose weight bends the sheet, and trail ink behind them.' },
    branches: { label: 'Branches (shelved)', says: 'Seven scores grow out of the player, and each of the ten hangs on the one where the two are closest.' },
    hill: { label: 'Hill (shelved)', says: 'The player is the top, and each of the ten is a layer.' },
    hillorbit: { label: 'Hill and orbit (shelved)', says: 'The same hill, with the ten standing on it.' },
    list: { label: 'The list by score', says: 'Whoever is just above and just below them by score, and nothing else.' },
  } },
} as const satisfies Record<string, Choice>;
export type ChoiceId = keyof typeof CHOICES;
export type Chosen<I extends ChoiceId> = keyof (typeof CHOICES)[I]['of'];

/** `meta`: "pitch:on goals:off", from the Studio. `query`: ?cards=all or ?cards=none, to see either end of it, or ?cards=pitch:on for one of them. */
export function chosen(meta: string | null, query: string): Record<CardId, boolean> {
  const all = new URLSearchParams(query).get('cards');
  const said = new Map(`${meta ?? ''} ${all ?? ''}`.split(/[\s,]+/).map((w) => w.split(':') as [string, string]));
  return Object.fromEntries(Object.entries(LIST).map(([id, c]) => {
    const s = said.get(id);
    return [id, all === 'all' ? true : all === 'none' ? false : s === 'on' ? true : s === 'off' ? false : c.on];
  })) as Record<CardId, boolean>;
}

/** Which of its ways a section is shown in. The same meta and the same link say it: near-look:star. */
export function picked<I extends ChoiceId>(id: I, meta: string | null, query: string): Chosen<I> {
  const said = `${meta ?? ''} ${new URLSearchParams(query).get('cards') ?? ''}`.split(/[\s,]+/).map((w) => w.split(':')).filter(([k, v]) => k === id && v in CHOICES[id].of);
  return (said.length ? said[said.length - 1][1] : CHOICES[id].one) as Chosen<I>;
}

const said = typeof document === 'undefined' ? [null, ''] as const : [document.querySelector('meta[name="inchstone-cards"]')?.getAttribute('content') ?? null, window.location.search] as const;
const now = chosen(...said);
/** Whether this section has its card. */
export const cards = (id: CardId): boolean => now[id];
/** Which way this section is shown. */
export const look = <I extends ChoiceId>(id: I): Chosen<I> => picked(id, ...said);
