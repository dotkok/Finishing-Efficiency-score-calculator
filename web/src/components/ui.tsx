/**
 * The Dash app's small building blocks, ported one for one:
 * section_header, kpi_card, mini_stat, league_btn_style / pos_btn_style,
 * and the labelled slider. Inline styles are copied from the Python so the
 * port looks the same; Rounds 3+ restyle them.
 */
import type { CSSProperties, ReactNode } from 'react';
import { leagueColor, rgba } from '../data.ts';

export type Theme = 'dark' | 'light';

export const MONO = "'IBM Plex Mono', monospace";
export const SANS = "'Syne', sans-serif";

export const card: CSSProperties = {
  background: 'var(--surface)',
  border: '1px solid var(--border)',
  borderRadius: '6px',
};

export const label: CSSProperties = {
  display: 'block', marginBottom: '10px', fontSize: '9px', fontWeight: 600,
  color: 'var(--text3)', textTransform: 'uppercase', letterSpacing: '1.4px', fontFamily: MONO,
};

export function SectionHeader({ eyebrow, title, subtitle }: { eyebrow: string; title: string; subtitle?: string }) {
  return (
    <div className="section-header">
      <p className="section-eyebrow">{eyebrow}</p>
      <h2 className="section-title">{title}</h2>
      {subtitle && <p className="section-subtitle">{subtitle}</p>}
    </div>
  );
}

export function KpiCard({ icon, title, value, subtitle, color = 'var(--accent)' }: {
  icon: string; title: string; value: string; subtitle?: string; color?: string;
}) {
  return (
    <div className="card-hover" style={{ ...card, display: 'flex', overflow: 'hidden', position: 'relative' }}>
      <div style={{ width: '3px', background: color, flexShrink: 0 }} />
      <div style={{ padding: '18px 20px', flex: 1 }}>
        <p style={{ margin: '0 0 8px 0', fontSize: '9px', fontWeight: 600, color: 'var(--text3)',
          textTransform: 'uppercase', letterSpacing: '1.4px', fontFamily: MONO }}>{title}</p>
        <p style={{ margin: 0, fontSize: '22px', fontWeight: 800, color: 'var(--text)', lineHeight: 1.15,
          wordBreak: 'break-word', fontFamily: SANS }}>{value}</p>
        {subtitle && <p style={{ margin: '6px 0 0', fontSize: '10px', color: 'var(--muted)', fontFamily: MONO }}>{subtitle}</p>}
      </div>
      <div aria-hidden style={{ fontSize: '18px', opacity: 0.08, position: 'absolute', right: '14px', top: '14px' }}>{icon}</div>
    </div>
  );
}

export function MiniStat({ label: l, value }: { label: string; value: ReactNode }) {
  return (
    <div style={{ textAlign: 'center', padding: '12px 8px', background: 'var(--surface2)',
      border: '1px solid var(--border)', borderRadius: '4px' }}>
      <p style={{ margin: 0, fontSize: '20px', fontWeight: 800, color: 'var(--text)', fontFamily: SANS }}>{value}</p>
      <p style={{ margin: '4px 0 0', fontSize: '9px', color: 'var(--text3)', textTransform: 'uppercase',
        letterSpacing: '1px', fontFamily: MONO }}>{l}</p>
    </div>
  );
}

const POS_COLORS: Record<string, string> = { F: '#f59e0b', M: '#22d3ee', D: '#34d399' };

function toggleStyle(color: string, active: boolean): CSSProperties {
  const base: CSSProperties = {
    padding: '4px 14px', borderRadius: '2px', cursor: 'pointer', fontSize: '10px', fontWeight: 600,
    fontFamily: MONO, letterSpacing: '.1em', textTransform: 'uppercase', transition: 'all .15s',
  };
  return active
    ? { ...base, backgroundColor: rgba(color, 0.12), color, border: `1px solid ${color}` }
    : { ...base, backgroundColor: 'transparent', color: 'var(--text3)', border: '1px solid var(--border)' };
}

/** A row of toggle buttons; the last selected one cannot be switched off. */
export function ToggleRow({ options, selected, onChange, colorOf }: {
  options: { value: string; label: string }[];
  selected: string[];
  onChange: (next: string[]) => void;
  colorOf: (value: string) => string;
}) {
  return (
    <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap' }}>
      {options.map((o) => {
        const on = selected.includes(o.value);
        return (
          <button key={o.value} type="button" aria-pressed={on} style={toggleStyle(colorOf(o.value), on)}
            onClick={() => {
              const next = on ? selected.filter((x) => x !== o.value) : [...selected, o.value];
              onChange(next.length ? next : selected);
            }}>
            {o.label}
          </button>
        );
      })}
    </div>
  );
}

export const leagueToggleColor = (theme: Theme) => (lg: string) => leagueColor(lg, theme);
export const posToggleColor = (p: string) => POS_COLORS[p] ?? '#00d4ff';

/** dcc.Slider -> a native range input with the same marks underneath. */
export function Slider({ id, min, max, step, value, onChange, marks }: {
  id: string; min: number; max: number; step: number; value: number;
  onChange: (v: number) => void; marks?: number[];
}) {
  return (
    <div className="fes-slider">
      <input id={id} type="range" min={min} max={max} step={step} value={value}
        onChange={(e) => onChange(Number(e.target.value))} />
      {marks && (
        <div className="fes-slider-marks" aria-hidden>
          {marks.map((m) => (
            <span key={m} style={{ left: `${((m - min) / (max - min)) * 100}%` }}>{m}</span>
          ))}
        </div>
      )}
    </div>
  );
}
