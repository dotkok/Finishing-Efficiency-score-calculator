/** pages/home.py, ported: hero, formula pill, two CTAs, footer. */
import type { Dataset } from '../data.ts';
import { rgba } from '../data.ts';
import { MONO } from '../components/ui.tsx';

function FormulaChip({ abbr, label, color }: { abbr: string; label: string; color: string }) {
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: '6px', padding: '4px 10px',
      backgroundColor: rgba(color, 0.08), border: `1px solid ${color}33`, borderRadius: '3px' }}>
      <span style={{ fontFamily: MONO, fontSize: '10px', fontWeight: 700, color }}>{abbr}</span>
      <span style={{ fontFamily: MONO, fontSize: '9px', color: 'var(--text3)' }}>{label}</span>
    </div>
  );
}

const cta = {
  padding: '10px 28px', borderRadius: '4px', cursor: 'pointer', fontSize: '12px', fontWeight: 700,
  fontFamily: MONO, letterSpacing: '.06em', textTransform: 'uppercase', textDecoration: 'none', display: 'inline-block',
} as const;

export function Home({ ds }: { ds: Dataset | null }) {
  const asOf = ds
    ? new Date(`${ds.meta.fetchedAt.slice(0, 10)}T00:00:00Z`).toLocaleDateString('en-GB', {
        day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' })
    : null;
  return (
    <div className="page-container" style={{ display: 'flex', flexDirection: 'column', minHeight: 'calc(100vh - 58px)',
      justifyContent: 'center' }}>
      <div style={{ textAlign: 'center', maxWidth: '720px', margin: '0 auto', padding: '40px 0' }}>
        <p style={{ fontFamily: MONO, fontSize: '9px', fontWeight: 600, color: 'var(--accent)', textTransform: 'uppercase',
          letterSpacing: '2.5px', marginBottom: '12px' }}>FINISHING EFFICIENCY</p>
        <h1 style={{ fontFamily: "'Syne', sans-serif", fontSize: 'clamp(28px, 5vw, 48px)', fontWeight: 800,
          color: 'var(--text)', letterSpacing: '-0.03em', lineHeight: 1.1, marginBottom: '16px' }}>
          Finishing Efficiency Score
        </h1>
        <p style={{ color: 'var(--text2)', fontSize: '14px', lineHeight: 1.7, maxWidth: '540px', margin: '0 auto 28px' }}>
          Measuring who actually converts their chances. FES is a composite per-shot efficiency metric that combines
          goal overperformance, shot selection quality, conversion efficiency, and clinical finishing into a single
          0–10 score.
        </p>

        <div style={{ background: 'var(--surface)', border: '1px solid var(--border)', borderRadius: '6px',
          padding: '16px 24px', marginBottom: '32px', display: 'inline-block', maxWidth: '100%' }}>
          <span className="formula-block">FES = 0.35×WGP + 0.25×SSQ + 0.25×CE + 0.15×BCC</span>
          <div style={{ display: 'flex', gap: '8px', justifyContent: 'center', marginTop: '12px', flexWrap: 'wrap' }}>
            <FormulaChip abbr="WGP" label="Goal Overperformance" color="#00d4ff" />
            <FormulaChip abbr="SSQ" label="Shot Selection" color="#f59e0b" />
            <FormulaChip abbr="CE" label="Conversion Rate" color="#a78bfa" />
            <FormulaChip abbr="BCC" label="Clinical Finishing" color="#34d399" />
          </div>
        </div>

        <div style={{ display: 'flex', gap: '12px', justifyContent: 'center', flexWrap: 'wrap' }}>
          <a href="#/rankings" style={{ ...cta, backgroundColor: 'var(--accent)', color: '#0a0e1a', border: 'none' }}>
            Explore Rankings
          </a>
          <a href="#/calculator" style={{ ...cta, backgroundColor: 'transparent', color: 'var(--accent)',
            border: '1px solid var(--accent)' }}>
            Calculate a Score
          </a>
        </div>
      </div>

      <div style={{ textAlign: 'center', padding: '40px 0 20px', borderTop: '1px solid var(--border)', marginTop: 'auto' }}>
        <p style={{ color: 'var(--text3)', fontSize: '10px', fontFamily: MONO }}>
          FES Calculator · Data from {ds ? ds.meta.sources.join(' + ') : 'Understat'}
          {asOf && `, a snapshot to ${asOf}`}
        </p>
      </div>
    </div>
  );
}
