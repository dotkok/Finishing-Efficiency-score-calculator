/**
 * The shell (Round R): header with the season switch and the views, the one
 * filter bar every view shares, the phone tab bar, the footer, and "About the
 * score": the method and its caveats live in that drawer, on demand, instead
 * of as prose on the pages ("hiding the raw claims", user 2026-12-03).
 * Round R2 (2026-12-07): six views (Charts and Shots back), 2026/27 in the
 * season switch, the minutes filter back, and the site's F2 footer.
 * 2026/27 (plan §9.11): a live season from Bzzoiro Sports Data; its empty
 * page and the switch's "no data" mark show only while nothing is published.
 * Europe 2026/27 (plan §9.15): its competitions are a season of their own here.
 */
import { useEffect, useLayoutEffect, useRef } from 'react';
import type { Meta } from '../data.ts';
import { starlight, updatedLabel } from '../data.ts';
import type { Filters, LiveSeason, SbBoards } from '../model.ts';
import { FLOORS, isBzzoiro, isEurope, MINUTES, SEASON_LABEL } from '../model.ts';
import type { View } from '../state.ts';
import { WEIGHTS } from '../engine/fes.ts';
import { applyTier, readTier, TIER_HINT, TIER_LABEL, TIER_NEXT, useTier } from '../theme/quality.ts';
import type { Mode } from '../theme/theme.ts';
import { Dagger, FooterWave, ScallopBand } from '../components/glyphs.tsx';
import { OrnamentDraw } from '../components/OrnamentDraw.tsx';
import { Seal } from '../components/Seal.tsx';
import { FindNote } from './Missing.tsx';
import { CloseButton, Segmented, Sheet } from './primitives.tsx';

export const CASE_STUDY = '/work/inchstone/';
const VIEWS: { id: View; label: string; tab: string }[] = [
  { id: 'overview', label: 'Overview', tab: 'Board' },
  { id: 'finishing', label: 'Finishing', tab: 'Finish' },
  { id: 'charts', label: 'Charts', tab: 'Charts' },
  { id: 'shots', label: 'Shots', tab: 'Shots' },
  { id: 'goals', label: 'Goals', tab: 'Goals' },
  { id: 'compare', label: 'Compare', tab: 'Compare' },
  { id: 'leagues', label: 'Leagues', tab: 'Leagues' },
  { id: 'calculator', label: 'Calculator', tab: 'Mix' },
];
/** A view a season can't show: 2015/16 has no totals to calculate from; an unpublished season has no data. */
export const viewOff = (v: View, season: Filters['season'], empty = false) =>
  v !== 'about' && (((v === 'overview' || v === 'goals') && season !== '2026') || (season === '2015' && v === 'calculator') || (empty && v !== 'finishing'));

/**
 * The header fits what is in it at any width. Rather than guess at screen
 * widths (four seasons, eight views and the wordmark outgrew every guess), it
 * measures its own row and gives way one step at a time until nothing spills
 * over the page's edge, marking .app with each step it took (outfield.css):
 * closer spacing, the theme button's mark without its word (as on a phone),
 * short season names, the seal without its word, and last the views and
 * About in the bottom bar. Below 1041 px the stylesheet has put the views in
 * the bottom bar already.
 */
const GIVE = ['data-tight', 'data-icon', 'data-short', 'data-seal', 'data-bar'] as const;
function useFit(row: React.RefObject<HTMLElement | null>, again: unknown[]) {
  useLayoutEffect(() => {
    const el = row.current;
    const app = el?.closest<HTMLElement>('.app');
    if (!el || !app) return;
    // the last thing in the row (the theme button) may not pass the page's edge,
    // which is the row's padding in from its own: overflow alone misses that
    const spills = () => {
      const last = el.lastElementChild;
      const edge = el.getBoundingClientRect().right - parseFloat(getComputedStyle(el).paddingRight);
      return el.scrollWidth > el.clientWidth || (!!last && last.getBoundingClientRect().right > edge + 0.5);
    };
    const fit = () => {
      for (const a of GIVE) app.removeAttribute(a);
      const took: string[] = [];
      for (const a of GIVE) {
        if (!spills()) break;
        app.setAttribute(a, '');
        took.push(a);
      }
      // a later step can make room enough to take back an earlier one: once
      // the views are in the bottom bar the header is half empty
      for (const a of took.slice(0, -1).reverse()) {
        app.removeAttribute(a);
        if (spills()) app.setAttribute(a, '');
      }
    };
    fit();
    // the width changes it, and so does the type arriving
    const ro = new ResizeObserver(fit);
    ro.observe(el);
    let live = true;
    document.fonts?.ready.then(() => { if (live) fit(); });
    return () => {
      live = false;
      ro.disconnect();
      for (const a of GIVE) app.removeAttribute(a);
    };
  }, again); // eslint-disable-line react-hooks/exhaustive-deps
}

export function Header({ view, filters, go, setSeason, mode, setMode, absent, lit, press, inside }: {
  view: View; filters: Filters; go: (v: View) => void; setSeason: (s: Filters['season']) => void;
  mode: Mode; setMode: (m: Mode) => void;
  /** The mark: how many of its layers are down, and what a press of it does. */
  lit: number; press: () => void;
  /** The seasons found to have nothing published yet. */
  absent: Partial<Record<LiveSeason, boolean>>;
  /** A player's page is open over the board. */
  inside?: boolean;
}) {
  const empty26 = !!absent['2026'];
  const emptyEu = !!absent['2026e'];
  const ink = mode === 'dark';
  const row = useRef<HTMLDivElement>(null);
  // what can change the row's width besides the screen: the theme's word, the seasons' marks
  useFit(row, [ink, empty26, emptyEu]);
  return (
    <header className="top">
      <div className="wrap top-row" ref={row}>
        <a className="back" href={CASE_STUDY} aria-label="Back to the case study on the portfolio" title="Back to the case study"><Dagger /></a>
        <a className="brand" href="#/" aria-label="Inchstone: overview" onClick={(e) => { e.preventDefault(); press(); if (view !== 'overview' || inside) go('overview'); else window.scrollTo(0, 0); }}>
          <Seal lit={lit} /><span className="wm">Inch<em>stone</em></span>
        </a>
        <Segmented label="Season" value={filters.season} onChange={setSeason}
          options={[
            { value: '2026', label: <><span className="long">2026/27</span><span className="short">26/27</span>{empty26 && <span className="nodata" aria-hidden="true" />}</>,
              title: empty26 ? '2026/27, the current season: not published yet' : '2026/27, the current season: Bzzoiro Sports Data, updated daily' },
            { value: '2026e', label: <>Europe{emptyEu && <span className="nodata" aria-hidden="true" />}</>,
              title: emptyEu ? 'European competitions, 2026/27: not published yet' : 'Champions, Europa and Conference League, 2026/27: scored among themselves, updated daily' },
            { value: '2025', label: <><span className="long">2025/26</span><span className="short">25/26</span></>, title: '2025/26 season: Understat, to 15 Mar 2026' },
            { value: '2015', label: <><span className="long">2015/16</span><span className="short">15/16</span></>, title: '2015/16 season: StatsBomb open data, scores and ranks' }]} />
        <nav className="views" aria-label="Views">
          {VIEWS.map((v) => (
            <a key={v.id} href={`#/${v.id === 'overview' ? '' : v.id}`} aria-current={view === v.id ? 'page' : undefined}
              aria-disabled={viewOff(v.id, filters.season, filters.season !== '2015' && !!absent[filters.season]) ? 'true' : undefined}
              onClick={(e) => { e.preventDefault(); go(v.id); }}>{v.label}</a>
          ))}
        </nav>
        <div className="top-tools">
          <a className="pill" href="#/about" aria-current={view === 'about' ? 'page' : undefined} onClick={(e) => { e.preventDefault(); go('about'); }}>About</a>
          <button type="button" className="pill" onClick={() => setMode(ink ? 'light' : 'dark')}
            aria-label={ink ? 'Switch to paper mode' : 'Switch to ink mode'}>
            <span className="dot" aria-hidden="true" /><span className="mode-word">{ink ? 'Ink' : 'Paper'}</span>
          </button>
        </div>
      </div>
    </header>
  );
}

/**
 * A phone's browser moves its own toolbars about as you scroll, and on some
 * (Safari's floating bar) a bar fixed to the bottom of the page ends up under
 * them or off the screen. This keeps ours on the bottom edge of what can
 * actually be seen, and out of the way while the keyboard is up.
 */
function useVisibleBottom(bar: React.RefObject<HTMLElement | null>) {
  useEffect(() => {
    const vv = window.visualViewport;
    const el = bar.current;
    if (!vv || !el) return;
    let frame = 0;
    let settle = 0;
    const place = () => {
      frame = 0;
      if (vv.scale > 1.05) return; // pinch-zoomed: leave it where the page put it
      const gap = Math.max(0, window.innerHeight - vv.height - vv.offsetTop);
      el.style.setProperty('--vv-gap', `${Math.round(gap)}px`);
      el.toggleAttribute('data-keyboard', gap > 140);
    };
    // and once more when things have settled: mid-resize the two heights can
    // disagree for a frame, and a bar placed then would stay there
    const soon = () => {
      if (!frame) frame = requestAnimationFrame(place);
      clearTimeout(settle);
      settle = window.setTimeout(place, 300);
    };
    place();
    vv.addEventListener('resize', soon);
    vv.addEventListener('scroll', soon);
    window.addEventListener('scroll', soon, { passive: true });
    window.addEventListener('resize', soon);
    return () => {
      cancelAnimationFrame(frame);
      clearTimeout(settle);
      vv.removeEventListener('resize', soon);
      vv.removeEventListener('scroll', soon);
      window.removeEventListener('scroll', soon);
      window.removeEventListener('resize', soon);
    };
  }, [bar]);
}

export function TabBar({ view, go, season, empty }: { view: View; go: (v: View) => void; season: Filters['season']; empty: boolean }) {
  const bar = useRef<HTMLElement>(null);
  useVisibleBottom(bar);
  // a narrow phone shows seven of the eight: bring the one being read into view
  useEffect(() => {
    const [b, a] = [bar.current, bar.current?.querySelector<HTMLElement>('[aria-current]')];
    if (b && a && b.scrollWidth > b.clientWidth) b.scrollTo({ left: a.offsetLeft - (b.clientWidth - a.offsetWidth) / 2 });
  }, [view]);
  return (
    <nav className="tabbar" aria-label="Views" ref={bar}>
      {[...VIEWS, { id: 'about' as View, label: 'About', tab: 'About' }].filter((v) => !viewOff(v.id, season, empty)).map((v) => (
        <a key={v.id} href={`#/${v.id === 'overview' ? '' : v.id}`} aria-current={view === v.id ? 'page' : undefined}
          aria-label={v.label} onClick={(e) => { e.preventDefault(); go(v.id); }}>
          <span className="tick" aria-hidden="true" />{v.tab}
        </a>
      ))}
    </nav>
  );
}

export function FilterBar({ filters, leagues, set, search, setSearch, searchLabel, found, showLeagues = true, under, bare, noted }: {
  filters: Filters; leagues: string[]; set: (f: Partial<Filters>) => void;
  search: string; setSearch: (s: string) => void;
  /** What the search box does in this view; none = no box. */
  searchLabel?: string;
  /** How many players the search finds (null while it is empty). */
  found?: number | null;
  showLeagues?: boolean;
  /** A second row: which score. */
  under?: React.ReactNode;
  /** That row alone. */
  bare?: boolean;
  /** There is no board here to say it: an empty search is answered under the bar. */
  noted?: boolean;
}) {
  const sb = filters.season === '2015';
  // the bar wraps to two rows on narrower screens; whatever sticks under it
  // (the profile column) reads its real height from --filters-h
  const bar = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = bar.current;
    if (!el) return;
    const root = document.documentElement;
    const ro = new ResizeObserver(() => root.style.setProperty('--filters-h', `${Math.round(el.getBoundingClientRect().height)}px`));
    ro.observe(el);
    return () => { ro.disconnect(); root.style.removeProperty('--filters-h'); };
  }, []);
  const toggle = (lg: string) => {
    const on = filters.leagues.includes(lg);
    const next = on ? filters.leagues.filter((x) => x !== lg) : [...filters.leagues, lg];
    set({ leagues: next.length === leagues.length ? [] : next });
  };
  return (
    <div ref={bar} className="filters" role="search" aria-label="Filters">
      {!bare && <div className="wrap filters-row">
        {showLeagues && (
          <div className="chips" role="group" aria-label={isEurope(filters.season) ? 'Competitions' : 'Leagues'}>
            <button type="button" className="chip" aria-pressed={!filters.leagues.length} onClick={() => set({ leagues: [] })}>All</button>
            {leagues.map((lg) => (
              <button key={lg} type="button" className="chip"
                aria-pressed={filters.leagues.includes(lg)} onClick={() => toggle(lg)}>{lg}</button>
            ))}
          </div>
        )}
        <div className="f-rest">
          <Segmented label="Position" value={filters.pos} onChange={(pos) => set({ pos })}
            options={[{ value: 'F', label: 'Forwards' }, { value: 'FMD', label: 'Outfield' }]} />
          <div className="f-shots">
            <span className="f-label" aria-hidden="true">Shots</span>
            <Segmented label="Sample floor: more than this many shots" value={String(filters.floor)} disabled={sb}
              onChange={(v) => set({ floor: Number(v) })}
              options={FLOORS(filters.season).map((n) => ({ value: String(n), label: `>${n}`,
                title: sb ? '2015/16 is published at more than 20 shots only' : `Players with more than ${n} shots` }))} />
          </div>
          <select className="input mins" aria-label="Minimum minutes played" value={String(filters.minutes)} disabled={sb}
            title={sb ? '2015/16 is published without a minutes floor' : 'Keep players with at least this many minutes'}
            onChange={(e) => set({ minutes: Number(e.target.value) })}>
            {MINUTES(filters.season).map((n) => <option key={n} value={n}>{n ? `≥ ${n} min` : 'Any minutes'}</option>)}
          </select>
        </div>
        {searchLabel && (
          <div className="search">
            <input className="input" type="search" value={search} onChange={(e) => setSearch(e.target.value)}
              placeholder={searchLabel.replace(' or club', '').replace('Find a player', 'Find a player or club')} aria-label={searchLabel} data-search />
            {found !== null && found !== undefined && <span className="found num" aria-live="polite">{found}</span>}
          </div>
        )}
      </div>}
      {noted && found === 0 && <div className="wrap hits noted"><FindNote q={search} lead="Nobody with that name is in this view." /></div>}
      {under}
    </div>
  );
}

/**
 * The site's F2 footer (site/components/ui/Footer.tsx, user 2026-11-29): the
 * small scallop glyph centred and drawing itself in, the gold wave running
 * behind it, then who and where, the copyright and the colophon, all at a
 * readable size over a fade to paper. The app adds its own lines: the data
 * credit, the case study, About, and the Motion setting the site shares.
 */
export function Footer({ meta, sb, season, openAbout, openFes }: { meta: Meta | null; sb: SbBoards | null; season: Filters['season']; openAbout: () => void; openFes: () => void }) {
  const tier = useTier();
  return (
    <footer className="foot">
      <div className="foot-fade" aria-hidden="true" />
      <div className="foot-orn">
        <OrnamentDraw className="foot-wave"><FooterWave /></OrnamentDraw>
        <OrnamentDraw className="foot-glyph"><ScallopBand weight="small" /></OrnamentDraw>
      </div>
      <div className="wrap foot-row">
        <div>
          <p className="foot-line">Open to entry-level PM &amp; developer roles<span className="soft"> · Lagos, Nigeria (WAT)</span></p>
          <p className="foot-meta">
            {season === '2015' && sb
              ? <span className="credit"><img src={`./${sb.logo}`} alt="StatsBomb" width={120} height={20} />{sb.credit}</span>
              : <span>{meta ? `Data: ${meta.sources.join(' + ')} · ${updatedLabel(meta.fetchedAt)}` : `Data: ${isBzzoiro(season) ? 'Bzzoiro Sports Data' : 'Understat'}`}</span>}
          </p>
          <p className="foot-meta foot-links">
            <a href={CASE_STUDY}>The case study</a>
            <button type="button" className="link" onClick={openAbout}>About Inchstone</button>
            <button type="button" className="link" onClick={openFes}>How FES is made</button>
            <button type="button" className="link" title={TIER_HINT[tier]} aria-label={`Motion: ${TIER_LABEL[tier]}. Change.`}
              onClick={() => applyTier(TIER_NEXT[readTier()])}>Motion: {TIER_LABEL[tier]}</button>
          </p>
        </div>
        <p className="foot-c"><span aria-hidden="true">©</span><span className="sr">Copyright</span> dotkok</p>
        <p className="foot-colo">Set in Fraunces &amp; Outfit · built with Vite, React and d3 · <a href="/studio">studio</a></p>
      </div>
    </footer>
  );
}

/** 2026/27 (plan §5.000 item 22, §9.11): selectable, and honest about why it is empty. */
export function NoSeason({ season, setSeason }: { season: Filters['season']; setSeason: (s: Filters['season']) => void }) {
  const europe = isEurope(season);
  return (
    <section className="plate pad noseason reveal" aria-labelledby="ns-h">
      <p className="kicker">{SEASON_LABEL[season]} · the current season</p>
      <h2 id="ns-h">Not published <em>yet</em></h2>
      <p>FES needs expected goals (xG) for every shot. Understat, the 2025/26 source, has been offline since early
        November 2026, so this season comes from Bzzoiro Sports Data: per-shot xG for {europe ? 'the three European competitions' : 'the five leagues'}, under a
        licence that allows showing it here.</p>
      <h3 className="kicker">What it waits on</h3>
      <ul className="facts">
        <li>The first fetch, then the same checks every season passes: shots that add up to the scores, penalties
          where penalties are taken, and xG that is mostly measured rather than estimated.</li>
        <li>After that, a daily update.</li>
      </ul>
      <p>{europe ? 'Europe is scored on its own: a score only means something against the players it is compared with.'
        : 'Scores are never compared across seasons: each source has its own xG model.'}</p>
      <div className="ns-go">
        {europe && <button type="button" className="pill solid" onClick={() => setSeason('2026')}>2026/27, the five leagues</button>}
        <button type="button" className={europe ? 'pill' : 'pill solid'} onClick={() => setSeason('2025')}>2025/26, to 15 March 2026</button>
        <button type="button" className="pill" onClick={() => setSeason('2015')}>2015/16, StatsBomb</button>
      </div>
    </section>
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
          <div><dt>CE · conversion</dt><dd>Goals per shot against the {isEurope(season) ? 'competition' : 'league'}'s average.</dd></div>
          <div><dt>BCC · big-chance finishing</dt><dd>The share of big chances scored, discounted by half the share missed; without big-chance data, non-penalty goals minus xG per game.</dd></div>
        </dl>
        <h3 className="kicker">Relative, always</h3>
        <p>Each part is scaled 0–1 within the players in view, then the weighted sum is scaled so that view runs 0–10. Change the filters and the scores change: compare scores only within one view, and never across seasons or sources.</p>
        <h3 className="kicker">The sample floor</h3>
        <p>A handful of lucky finishes can top a table, so views default to players with more than {isEurope(season) ? 10 : 20} shots, and any score resting on {isEurope(season) ? 10 : 20} shots or fewer carries a small open mark.{isEurope(season) ? ' The bar sits lower in Europe, where a team plays far fewer matches.' : ''}</p>
        <h3 className="kicker">The data</h3>
        {season === '2015' && sb ? (
          <>
            <p className="credit"><img src={`./${sb.logo}`} alt="StatsBomb" width={160} height={26} /></p>
            <p>{sb.credit} {sb.licence}</p>
            <ul className="facts">{sb.notes.map((n) => <li key={n}>{n}</li>)}</ul>
          </>
        ) : meta && (
          <>
            <p>{meta.sources.join(' + ')}, {isEurope(season) ? 'the European competitions of' : 'season'} {meta.seasonLabel}, a snapshot to {age?.date} ({age?.days} days ago):
              {' '}{meta.counts.players?.toLocaleString('en-GB')} player rows and {meta.counts.shots?.toLocaleString('en-GB')} shots.
              A big chance is a shot with xG of at least {meta.bigChanceXg}.</p>
            <ul className="facts">{meta.caveats.map((c) => <li key={c}>{c}</li>)}</ul>
            {meta.xgMeasured && (
              <p>Measured xG, by {isEurope(season) ? 'competition' : 'league'}: {Object.entries(meta.xgMeasured).map(([lg, v]) => `${lg} ${Math.round(v * 1000) / 10}%`).join(' · ')}.
                {' '}The rest is the source's own estimate from each shot's position.</p>
            )}
          </>
        )}
      </div>
    </Sheet>
  );
}
