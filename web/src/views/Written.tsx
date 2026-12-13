/**
 * The journal entries written while Inchstone was being made, each tied to the
 * part of this page it changed. Process is product: the reasoning is part of
 * the thing.
 *
 * ⚠ An entry is listed only once the portfolio publishes it. The app lives on
 * the portfolio's own address, so each entry's page is asked for directly: a
 * draft answers 404 there and stays hidden. Publishing one in the studio is
 * all it takes for it to appear here; nothing needs rebuilding. In
 * development every entry shows, so the section can be worked on.
 */
import { useEffect, useState } from 'react';

/** Where on this page an entry's decision can be seen. */
export type Where =
  | { at: 'began' }
  | { at: 'mark' }
  | { at: 'names' }
  | { at: 'hold'; i: number }
  | { at: 'made'; role: number; lens: 'crea' | 'fin' | 'pass' };

export interface Entry { slug: string; title: string; dek: string; where: Where; here: string }

/** In the order the decisions were made. The deks are the entries' own subtitles. */
export const ENTRIES: Entry[] = [
  { slug: 'keep-the-page-change-the-question', title: 'Keep the page, change the question',
    dek: 'Going from one score to seven. The first attempt redesigned everything and was thrown out the same day. The one that worked is the old app’s own code.',
    where: { at: 'began' }, here: 'Where it began' },
  { slug: 'the-score-that-was-marking-the-team', title: 'The score that was marking the team',
    dek: 'Team impact was given 15% of a midfielder’s mark. Tested, 85% of what it measured was which club they play for.',
    where: { at: 'hold', i: 2 }, here: 'A player is not their team' },
  { slug: 'counting-the-same-pass-twice', title: 'Counting the same pass twice',
    dek: 'One pass that set up a shot earned a player marks in two places, and one tackle did too. Reading the weights would never have shown it.',
    where: { at: 'made', role: 2, lens: 'crea' }, here: 'Creating, for midfielders' },
  { slug: 'is-finishing-a-skill-or-a-good-month', title: 'Is finishing a skill, or a good month?',
    dek: 'The finishing score went through the test built for every other score. It came last.',
    where: { at: 'hold', i: 1 }, here: 'Little evidence, little said' },
  { slug: 'the-weight-that-did-nothing', title: 'The weight that did nothing',
    dek: 'Finishing was set to 35% of a forward’s score. It was doing about a quarter of the work dribbling did at half the weight.',
    where: { at: 'made', role: 3, lens: 'fin' }, here: 'Finishing, for forwards' },
  { slug: 'small-things-piled-up', title: 'Small things, piled up',
    dek: 'How a four-character saying gave the app a name, a mark, an About page, and one tagline that doesn’t work.',
    where: { at: 'mark' }, here: 'The mark' },
  { slug: 'the-goal-that-wasnt-on-the-map', title: 'The goal that wasn’t on the map',
    dek: 'Rodri had scored, and the chart of his goals said he hadn’t. A cross and a header is a move too.',
    where: { at: 'names' }, here: 'The score sheet keeps two names' },
];

const href = (e: Entry) => `/journal/${e.slug}/`;

let asked: Promise<Entry[]> | null = null;
function published(): Promise<Entry[]> {
  if (import.meta.env.DEV) return Promise.resolve(ENTRIES);
  asked ??= Promise.all(ENTRIES.map((e) => fetch(href(e), { method: 'HEAD', cache: 'no-store' }).then((r) => r.ok, () => false)))
    .then((ok) => ENTRIES.filter((_, i) => ok[i]));
  return asked;
}

/** The entries the portfolio has published; empty until it is known. */
export function usePublished(): Entry[] {
  const [live, setLive] = useState<Entry[]>([]);
  useEffect(() => {
    let gone = false;
    published().then((v) => { if (!gone) setLive(v); });
    return () => { gone = true; };
  }, []);
  return live;
}

export function Written({ live, show }: { live: Entry[]; show: (w: Where) => void }) {
  const [on, setOn] = useState<string | null>(null);
  if (!live.length) return null;
  return (
    <section className="abt-written" aria-labelledby="ab-written">
      <div className="abt-head">
        <h2 id="ab-written">Written down <em>as it was built</em></h2>
        <p>The choices on this page were argued out in the journal as they were made, wrong turns included. Read the reasoning, or see where it ended up.</p>
      </div>
      <ol className="written">
        {live.map((e, k) => (
          <li key={e.slug} className={on === e.slug ? 'on' : undefined} onPointerEnter={() => setOn(e.slug)} onPointerLeave={() => setOn(null)}>
            <span className="w-n num" aria-hidden="true">{String(k + 1).padStart(2, '0')}</span>
            <div className="w-body">
              <h3><a href={href(e)}>{e.title}</a></h3>
              <p>{e.dek}</p>
              <div className="w-do">
                <a className="pill" href={href(e)}>Read it in the journal</a>
                <button type="button" className="link" onClick={() => show(e.where)}>See it here: {e.here}</button>
              </div>
            </div>
          </li>
        ))}
      </ol>
    </section>
  );
}

/** Lights a part of the page for a moment, after scrolling to it. */
export function light(el: Element | null) {
  if (!el) return;
  const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
  el.scrollIntoView({ behavior: still ? 'auto' : 'smooth', block: 'center' });
  el.removeAttribute('data-lit');
  // a frame between, so pressing twice lights it twice
  requestAnimationFrame(() => el.setAttribute('data-lit', ''));
  window.setTimeout(() => el.removeAttribute('data-lit'), 2600);
}
