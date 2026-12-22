/**
 * Small pieces every view uses, in the portfolio's idiom (styles.css):
 * pills, a segmented control, the FES bar, component micro-bars, the
 * few-shots mark, a sheet (drawer / mobile panel) and number formatting.
 * No colours here: all of them come from the portfolio's tokens.
 */
import { useEffect, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { LEAGUE_ABBR, thinAt } from '../model.ts';

export const fmt = {
  fes: (v: number) => (Number.isFinite(v) ? v.toFixed(2) : '—'),
  comp: (v: number) => (Number.isFinite(v) ? v.toFixed(2) : '—'),
  pct: (v: number) => (Number.isFinite(v) ? `${Math.round(v)}` : '—'),
  xg: (v: number) => (Number.isFinite(v) ? v.toFixed(1) : '—'),
  // a value that rounds to nothing carries no sign ("0.0", never "−0.0")
  signed: (v: number) => (!Number.isFinite(v) ? '—' : Math.abs(v) < 0.05 ? '0.0' : `${v > 0 ? '+' : '−'}${Math.abs(v).toFixed(1)}`),
  rate: (v: number) => (Number.isFinite(v) ? `${(v * 100).toFixed(0)}%` : '—'),
};

/** A player's score, as it is read out: FES to two places, the new scores to one. */
export const say = (r: { fes: number; sn?: string }) => (!Number.isFinite(r.fes) ? '—' : r.sn && r.sn !== 'FES' ? r.fes.toFixed(1) : r.fes.toFixed(2));
export const sayName = (r: { sn?: string }) => r.sn ?? 'FES';
/** What gold marks: the top ten, or ten from each position on a board of every position. */
export const topTen = (board: readonly { mix?: string }[]) => (board[0]?.mix ? 'Top 10 in each position' : 'Top 10');

/** 1st, 2nd, 11th, 93rd. */
export const ord = (n: number) => {
  const t = n % 100;
  return `${n}${t > 10 && t < 14 ? 'th' : ['th', 'st', 'nd', 'rd'][n % 10] ?? 'th'}`;
};

/** Below 900 px: one column. */
export function useNarrow() {
  const q = '(max-width: 899px)';
  const [narrow, setNarrow] = useState(() => window.matchMedia(q).matches);
  useEffect(() => {
    const mq = window.matchMedia(q);
    const on = () => setNarrow(mq.matches);
    mq.addEventListener('change', on);
    return () => mq.removeEventListener('change', on);
  }, []);
  return narrow;
}

export function Segmented<T extends string>({ label, value, options, onChange, disabled }: {
  label: string;
  value: T;
  options: { value: T; label: React.ReactNode; title?: string; disabled?: boolean }[];
  onChange: (v: T) => void;
  disabled?: boolean;
}) {
  const row = useRef<HTMLDivElement>(null);
  // on a phone the row can be longer than the screen: the one chosen is never left half off it
  useEffect(() => {
    const seg = row.current;
    if (!seg || window.innerWidth > 767) return;
    const box = [seg, seg.parentElement!].find((e) => e.scrollWidth > e.clientWidth + 1 && /auto|scroll/.test(getComputedStyle(e).overflowX));
    const on = seg.querySelector('[aria-checked="true"]')?.getBoundingClientRect();
    if (!box || !on) return;
    const b = box.getBoundingClientRect();
    const by = on.left < b.left + 6 ? on.left - b.left - 24 : on.right > b.right - 6 ? on.right - b.right + 24 : 0;
    if (by) box.scrollLeft += by;
  }, [value]);
  return (
    <div className="seg" role="radiogroup" aria-label={label} ref={row}>
      {options.map((o) => (
        <button key={o.value} type="button" role="radio" aria-checked={value === o.value} title={o.title}
          disabled={disabled || o.disabled} onClick={() => onChange(o.value)}>
          {o.label}
        </button>
      ))}
    </div>
  );
}

/** FES 0-10 as a hairline bar with the number beside it. */
export function FesBar({ v, wide, dp = 2 }: { v: number; wide?: boolean; dp?: number }) {
  const w = Number.isFinite(v) ? Math.max(0, Math.min(10, v)) * 10 : 0;
  return (
    <span className={`fesbar${wide ? ' wide' : ''}`}>
      <span className="num">{Number.isFinite(v) ? v.toFixed(dp) : "—"}</span>
      <span className="track" aria-hidden="true"><span style={{ width: `${w}%` }} /></span>
    </span>
  );
}

const COMP_KEYS = ['WGP', 'SSQ', 'CE', 'BCC'] as const;
const COMP_NAMES: Record<(typeof COMP_KEYS)[number], string> = {
  WGP: 'Goal overperformance', SSQ: 'Shot selection', CE: 'Conversion', BCC: 'Big-chance finishing',
};

/** The four components as four tiny bars: the score's make-up at a glance. */
export function MicroBars({ c }: { c: Record<(typeof COMP_KEYS)[number], number> }) {
  const title = COMP_KEYS.map((k) => `${COMP_NAMES[k]} ${fmt.comp(c[k])}`).join(' · ');
  return (
    <span className="micro" role="img" aria-label={title} title={title}>
      {COMP_KEYS.map((k) => (
        <span key={k} style={{ height: `${Math.max(2, (Number.isFinite(c[k]) ? c[k] : 0) * 100)}%` }} />
      ))}
    </span>
  );
}

/** The evidence mark: a score that stands on few shots (≤ 20; ≤ 10 in Europe) is flagged, not hidden. */
export function FewShots({ sh, league }: { sh: number | undefined; league: string }) {
  if (sh === undefined || sh > thinAt(league)) return null;
  return (
    <span className="few" title={`${sh} shots: a thin sample, read with care`}>
      <span aria-hidden="true" />
      <span className="sr">, only {sh} shots</span>
    </span>
  );
}

/** The league's name; phones' tightest lists (`short`) show its initials. */
export function LeagueTag({ league, short }: { league: string; short?: boolean }) {
  if (!short) return <span className="lg">{league}</span>;
  return <abbr className="lg" title={league}>{LEAGUE_ABBR[league] ?? league}</abbr>;
}

/** A side sheet (desktop) / full-screen sheet (phone) with focus and Escape handled. */
export function Sheet({ label, onClose, children, side = 'right', wide }: {
  label: string; onClose: () => void; children: ReactNode; side?: 'right'; wide?: boolean;
}) {
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const before = document.activeElement as HTMLElement | null;
    box.current?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('keydown', onKey);
      before?.focus?.();
    };
  }, [onClose]);
  return (
    <div className="sheet-scrim" onClick={onClose}>
      <div ref={box} tabIndex={-1} className={`sheet ${side}${wide ? ' wide' : ''}`} role="dialog" aria-modal="true"
        aria-label={label} onClick={(e) => e.stopPropagation()}>
        {children}
      </div>
    </div>
  );
}

export function CloseButton({ onClick, label = 'Close' }: { onClick: () => void; label?: string }) {
  return (
    <button type="button" className="pill icon" onClick={onClick} aria-label={label} title={label}>
      <svg viewBox="0 0 16 16" width="12" height="12" aria-hidden="true">
        <path d="M3 3l10 10M13 3L3 13" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
      </svg>
    </button>
  );
}
