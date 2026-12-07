/**
 * The shell (Round R): header with the season switch and the views, the one
 * filter bar every view shares, the phone tab bar, the footer, and "About the
 * score": the method and its caveats live in that drawer, on demand, instead
 * of as prose on the pages ("hiding the raw claims", user 2026-12-03).
 */
import type { Meta } from '../data.ts';
import { starlight, updatedLabel } from '../data.ts';
import type { Filters, SbBoards } from '../model.ts';
import { LEAGUE_ABBR } from '../model.ts';
import type { View } from '../state.ts';
import { WEIGHTS } from '../engine/fes.ts';
import { applyTier, readTier, TIER_HINT, TIER_LABEL, TIER_NEXT, useTier } from '../theme/quality.ts';
import type { Mode } from '../theme/theme.ts';
import { Dagger, ScallopBand } from '../components/glyphs.tsx';
import { CloseButton, Segmented, Sheet } from './primitives.tsx';

export const CASE_STUDY = '/work/fes-calculator';
const VIEWS: { id: View; label: string }[] = [
  { id: 'overview', label: 'Overview' },
  { id: 'compare', label: 'Compare' },
  { id: 'leagues', label: 'Leagues' },
  { id: 'calculator', label: 'Calculator' },
];

export function Header({ view, filters, go, setSeason, mode, setMode, openAbout }: {
  view: View; filters: Filters; go: (v: View) => void; setSeason: (s: Filters['season']) => void;
  mode: Mode; setMode: (m: Mode) => void; openAbout: () => void;
}) {
  const ink = mode === 'dark';
  return (
    <header className="top">
      <div className="wrap top-row">
        <a className="back" href={CASE_STUDY} aria-label="Back to the FES case study on the portfolio"><Dagger /></a>
        <a className="brand" href="#/" aria-label="Finishing efficiency: overview" onClick={(e) => { e.preventDefault(); go('overview'); }}>
          <span>Finishing <em>efficiency</em></span>
        </a>
        <Segmented label="Season" value={filters.season} onChange={setSeason}
          options={[
            { value: '2025', label: <><span className="long">2025/26</span><span className="short">25/26</span></>, title: '2025/26 season: Understat, to 15 Mar 2026' },
            { value: '2015', label: <><span className="long">2015/16</span><span className="short">15/16</span></>, title: '2015/16 season: StatsBomb open data, scores and ranks' }]} />
        <nav className="views" aria-label="Views">
          {VIEWS.map((v) => (
            <a key={v.id} href={`#/${v.id === 'overview' ? '' : v.id}`} aria-current={view === v.id ? 'page' : undefined}
              aria-disabled={v.id === 'calculator' && filters.season === '2015' ? 'true' : undefined}
              onClick={(e) => { e.preventDefault(); go(v.id); }}>{v.label}</a>
          ))}
        </nav>
        <div className="top-tools">
          <button type="button" className="pill" onClick={openAbout}>About the score</button>
          <button type="button" className="pill" onClick={() => setMode(ink ? 'light' : 'dark')}
            aria-label={ink ? 'Switch to paper mode' : 'Switch to ink mode'}>
            <span className="dot" aria-hidden="true" />{ink ? 'Ink' : 'Paper'}
          </button>
        </div>
      </div>
    </header>
  );
}

export function TabBar({ view, go, season }: { view: View; go: (v: View) => void; season: Filters['season'] }) {
  return (
    <nav className="tabbar" aria-label="Views">
      {VIEWS.filter((v) => !(v.id === 'calculator' && season === '2015')).map((v) => (
        <a key={v.id} href={`#/${v.id === 'overview' ? '' : v.id}`} aria-current={view === v.id ? 'page' : undefined}
          onClick={(e) => { e.preventDefault(); go(v.id); }}>
          <span className="tick" aria-hidden="true" />{v.label}
        </a>
      ))}
    </nav>
  );
}

export function FilterBar({ filters, leagues, set, search, setSearch, showSearch, showLeagues = true }: {
  filters: Filters; leagues: string[]; set: (f: Partial<Filters>) => void;
  search: string; setSearch: (s: string) => void; showSearch: boolean; showLeagues?: boolean;
}) {
  const sb = filters.season === '2015';
  const toggle = (lg: string) => {
    const on = filters.leagues.includes(lg);
    const next = on ? filters.leagues.filter((x) => x !== lg) : [...filters.leagues, lg];
    set({ leagues: next.length === leagues.length ? [] : next });
  };
  return (
    <div className="filters" role="search" aria-label="Filters">
      <div className="wrap filters-row">
        {showLeagues && (
          <div className="chips" role="group" aria-label="Leagues">
            <button type="button" className="chip" aria-pressed={!filters.leagues.length} onClick={() => set({ leagues: [] })}>All</button>
            {leagues.map((lg) => (
              <button key={lg} type="button" className="chip" title={lg}
                aria-pressed={filters.leagues.includes(lg)} onClick={() => toggle(lg)}>{LEAGUE_ABBR[lg] ?? lg}</button>
            ))}
          </div>
        )}
        <Segmented label="Position" value={filters.pos} onChange={(pos) => set({ pos })}
          options={[{ value: 'F', label: 'Forwards' }, { value: 'FMD', label: 'Outfield' }]} />
        <Segmented label="Sample floor: more than this many shots" value={String(filters.floor)} disabled={sb}
          onChange={(v) => set({ floor: Number(v) })}
          options={[0, 10, 20, 40].map((n) => ({ value: String(n), label: `>${n} shots`,
            title: sb ? '2015/16 is published at more than 20 shots only' : `Players with more than ${n} shots` }))} />
        {showSearch && (
          <input className="input search" type="search" value={search} onChange={(e) => setSearch(e.target.value)}
            placeholder="Find a player or club" aria-label="Find a player or club" data-search />
        )}
      </div>
    </div>
  );
}

export function Footer({ meta, sb, season, openAbout }: { meta: Meta | null; sb: SbBoards | null; season: Filters['season']; openAbout: () => void }) {
  const tier = useTier();
  return (
    <footer className="foot">
      <div className="wrap">
        <ScallopBand className="scallop" />
        {season === '2015' && sb ? (
          <p className="credit"><img src={`./${sb.logo}`} alt="StatsBomb" width={160} height={26} />
            <span className="kicker">{sb.credit}</span></p>
        ) : (
          <p className="kicker">{meta ? `Data: ${meta.sources.join(' + ')} · ${updatedLabel(meta.fetchedAt)}` : 'Data: Understat'}</p>
        )}
        <p className="kicker foot-links">
          <a href={CASE_STUDY}>The FES case study</a>
          <button type="button" className="link" onClick={openAbout}>About the score</button>
          <button type="button" className="link" title={TIER_HINT[tier]} aria-label={`Motion: ${TIER_LABEL[tier]}. Change.`}
            onClick={() => applyTier(TIER_NEXT[readTier()])}>Motion: {TIER_LABEL[tier]}</button>
        </p>
      </div>
    </footer>
  );
}

export function About({ meta, sb, season, onClose }: { meta: Meta | null; sb: SbBoards | null; season: Filters['season']; onClose: () => void }) {
  const age = meta ? starlight(meta.fetchedAt) : null;
  return (
    <Sheet label="About the score" onClose={onClose} wide>
      <div className="about">
        <div className="panel-bar"><p className="kicker">About the score</p><CloseButton onClick={onClose} /></div>
        <h2>How FES is <em>made</em></h2>
        <p className="eq num">FES = {WEIGHTS.WGP}×WGP + {WEIGHTS.SSQ}×SSQ + {WEIGHTS.CE}×CE + {WEIGHTS.BCC}×BCC</p>
        <dl className="defs">
          <div><dt>WGP · goal overperformance</dt><dd>Goals minus xG, weighted up when the chances were hard.</dd></div>
          <div><dt>SSQ · shot selection</dt><dd>xG per shot times the share of shots on target.</dd></div>
          <div><dt>CE · conversion</dt><dd>Goals per shot against the league's average.</dd></div>
          <div><dt>BCC · big-chance finishing</dt><dd>The share of big chances scored, discounted by half the share missed; without big-chance data, non-penalty goals minus xG per game.</dd></div>
        </dl>
        <h3 className="kicker">Relative, always</h3>
        <p>Each part is scaled 0–1 within the players in view, then the weighted sum is scaled so that view runs 0–10. Change the filters and the scores change: compare scores only within one view, and never across seasons or sources.</p>
        <h3 className="kicker">The sample floor</h3>
        <p>A handful of lucky finishes can top a table, so views default to players with more than 20 shots, and any score resting on 20 shots or fewer carries a small open mark.</p>
        <h3 className="kicker">The data</h3>
        {season === '2015' && sb ? (
          <>
            <p className="credit"><img src={`./${sb.logo}`} alt="StatsBomb" width={160} height={26} /></p>
            <p>{sb.credit} {sb.licence}</p>
            <ul className="facts">{sb.notes.map((n) => <li key={n}>{n}</li>)}</ul>
          </>
        ) : meta && (
          <>
            <p>{meta.sources.join(' + ')}, season {meta.seasonLabel}, a snapshot to {age?.date} ({age?.days} days ago):
              {' '}{meta.counts.players?.toLocaleString('en-GB')} player rows and {meta.counts.shots?.toLocaleString('en-GB')} shots.
              A big chance is a shot with xG of at least {meta.bigChanceXg}.</p>
            <ul className="facts">{meta.caveats.map((c) => <li key={c}>{c}</li>)}</ul>
          </>
        )}
      </div>
    </Sheet>
  );
}
