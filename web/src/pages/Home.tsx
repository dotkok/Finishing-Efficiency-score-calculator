/** The landing page: what FES is, the formula, two ways in. Same claims as
 *  the Dash home page; the Observatory's first screen replaces it in part B. */
import type { Dataset } from '../data.ts';

const PARTS = [
  ['WGP', 'Goal overperformance'],
  ['SSQ', 'Shot selection'],
  ['CE', 'Conversion rate'],
  ['BCC', 'Clinical finishing'],
] as const;

export function Home({ ds }: { ds: Dataset | null }) {
  const asOf = ds
    ? new Date(`${ds.meta.fetchedAt.slice(0, 10)}T00:00:00Z`).toLocaleDateString('en-GB', {
        day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' })
    : null;
  return (
    <div className="wrap page">
      <section className="hero">
        <p className="kicker">Finishing efficiency{ds ? ` · ${ds.meta.seasonLabel}` : ''}</p>
        <h1>Who actually <em>finishes</em> their chances?</h1>
        <p className="lede">
          The Finishing Efficiency Score combines goal overperformance, shot selection quality, conversion
          efficiency and clinical finishing into a single 0–10 score, across Europe's top five leagues.
        </p>
        <div className="plate formula-plate">
          <p className="kicker">The formula</p>
          <p className="eq" style={{ marginTop: 8 }}>FES = 0.35×WGP + 0.25×SSQ + 0.25×CE + 0.15×BCC</p>
          <p className="parts">
            {PARTS.map(([abbr, label]) => <span key={abbr}><b>{abbr}</b>{label}</span>)}
          </p>
        </div>
        <div className="ctas">
          <a className="pill solid" href="#/rankings">Explore the rankings</a>
          <a className="pill" href="#/calculator">Calculate a score</a>
        </div>
        {asOf && <p className="kicker" style={{ marginTop: 28 }}>A snapshot of the season to {asOf}</p>}
      </section>
    </div>
  );
}
