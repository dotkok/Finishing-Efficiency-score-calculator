/**
 * Small building blocks, in the portfolio's idiom (styles.css): page heads
 * with a kicker and one italic gold word, plates, stat plates, pill toggles,
 * and the labelled range. No colours here: everything comes from the tokens,
 * except a league's identity dot, which comes from the palette module.
 */
import type { ReactNode } from 'react';
import { leagueColor } from '../theme/palette.ts';

export function PageHead({ kicker, title, lede }: { kicker: string; title: ReactNode; lede?: ReactNode }) {
  return (
    <header className="page-head">
      <p className="kicker">{kicker}</p>
      <h1 className="page-title">{title}</h1>
      {lede && <p className="lede">{lede}</p>}
    </header>
  );
}

export function Stat({ label, value, sub }: { label: string; value: ReactNode; sub?: ReactNode }) {
  return (
    <div className="plate stat">
      <p className="kicker">{label}</p>
      <p className="value">{value}</p>
      {sub && <p className="sub">{sub}</p>}
    </div>
  );
}

/** Pill toggles; the last one switched on cannot be switched off. */
export function ToggleRow({ label, options, selected, onChange, dot }: {
  label: string;
  options: { value: string; label: string }[];
  selected: string[];
  onChange: (next: string[]) => void;
  /** A colour per option, for identity (the league palette). */
  dot?: (value: string) => string;
}) {
  return (
    <div className="field" role="group" aria-label={label}>
      <span className="kicker">{label}</span>
      <div className="chips">
        {options.map((o) => {
          const on = selected.includes(o.value);
          return (
            <button key={o.value} type="button" className="pill" aria-pressed={on}
              onClick={() => {
                const next = on ? selected.filter((x) => x !== o.value) : [...selected, o.value];
                onChange(next.length ? next : selected);
              }}>
              {dot && <span className="chip-dot" style={{ background: dot(o.value) }} />}
              {o.label}
            </button>
          );
        })}
      </div>
    </div>
  );
}

export const leagueDot = (league: string) => leagueColor(league);

export function Range({ id, label, min, max, step, value, onChange, marks }: {
  id: string; label: ReactNode; min: number; max: number; step: number; value: number;
  onChange: (v: number) => void; marks?: number[];
}) {
  return (
    <div className="field range">
      <label htmlFor={id} className="kicker">{label}</label>
      <input id={id} type="range" min={min} max={max} step={step} value={value}
        onChange={(e) => onChange(Number(e.target.value))} />
      {marks && (
        <div className="range-marks" aria-hidden>
          {marks.map((m) => <span key={m} style={{ left: `${((m - min) / (max - min)) * 100}%` }}>{m}</span>)}
        </div>
      )}
    </div>
  );
}

export function LeagueName({ league }: { league: string }) {
  return (
    <span className="lg">
      <span className="chip-dot" style={{ background: leagueDot(league) }} aria-hidden />
      {league}
    </span>
  );
}
