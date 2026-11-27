/**
 * rankings.py _build_modal, ported. Opens from a table row, the spotlight
 * search, or a click on any chart point (on Dash, only the Rankings page
 * could open it, and clicks on the H-R diagram did nothing).
 */
import { useEffect, useRef } from 'react';
import type { ChartPlayer } from '../data.ts';
import { leagueColor, rgba } from '../data.ts';
import { MiniStat, MONO, SANS } from './ui.tsx';

function tier(pct: number): [string, string] {
  if (pct >= 90) return ['Elite', '#f59e0b'];
  if (pct >= 75) return ['Above Average', '#10b981'];
  if (pct >= 50) return ['Average', '#00d4ff'];
  return ['Below Average', '#8899aa'];
}

export function PlayerModal({ player, ranked, onClose }: {
  player: ChartPlayer;
  /** The board the player was opened from, for "#n in league". */
  ranked: readonly ChartPlayer[];
  onClose: () => void;
}) {
  // Focus moves into the dialog and back out on close; otherwise Escape also
  // reaches the search box underneath and clears it.
  const closeBtn = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    const before = document.activeElement as HTMLElement | null;
    closeBtn.current?.focus();
    return () => before?.focus?.();
  }, []);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const color = leagueColor(player.League, 'dark');
  const fe = Number(player['Finishing Efficiency'] ?? 0);
  const pct = Number(player.Percentile ?? 0);
  const [tierName, tc] = tier(pct);
  const inLeague = ranked.filter((r) => r.League === player.League);
  const pos = inLeague.findIndex((r) => r.Player === player.Player) + 1;
  const leagueRank = pos > 0 ? `#${pos} in ${player.League} · #${player.Rank} overall` : '';

  return (
    <div role="dialog" aria-modal="true" aria-label={player.Player} onClick={onClose}
      style={{ display: 'flex', position: 'fixed', inset: 0, backgroundColor: 'rgba(0,0,0,0.8)',
        backdropFilter: 'blur(8px)', WebkitBackdropFilter: 'blur(8px)', zIndex: 1000,
        alignItems: 'center', justifyContent: 'center' }}>
      <div onClick={(e) => e.stopPropagation()}
        style={{ background: 'var(--surface)', border: '1px solid var(--border)', borderTop: '3px solid var(--accent)',
          borderRadius: '6px', maxWidth: '460px', width: '92%', maxHeight: '90vh', overflowY: 'auto',
          boxShadow: '0 40px 100px rgba(0,0,0,0.8)', position: 'relative' }}>
        <button ref={closeBtn} type="button" onClick={onClose} aria-label="Close"
          style={{ position: 'absolute', top: '14px', right: '16px', background: 'rgba(255,255,255,0.08)',
            border: '1px solid var(--border)', color: 'var(--text2)', fontSize: '14px', cursor: 'pointer',
            width: '28px', height: '28px', borderRadius: '50%', lineHeight: '26px', textAlign: 'center',
            zIndex: 10, fontWeight: 700 }}>✕</button>

        <div style={{ padding: '28px 28px 20px', borderBottom: '1px solid var(--border)', position: 'relative', overflow: 'hidden' }}>
          <div style={{ position: 'absolute', top: '-40px', right: '-40px', width: '160px', height: '160px',
            borderRadius: '50%', background: `radial-gradient(circle,${color}28,transparent 70%)`, pointerEvents: 'none' }} />
          <div style={{ display: 'flex', alignItems: 'center', gap: '10px', marginBottom: '12px' }}>
            <div style={{ width: '3px', height: '42px', backgroundColor: color }} />
            <div>
              <h2 style={{ margin: 0, fontSize: '19px', fontWeight: 800, color: 'var(--text)', paddingRight: '32px',
                fontFamily: SANS, letterSpacing: '-.02em' }}>{player.Player}</h2>
              <p style={{ margin: '3px 0 0', color: 'var(--muted)', fontSize: '10px', fontFamily: MONO }}>
                {player.Squad}  ·  {player.League}
              </p>
            </div>
          </div>
          <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
            <span style={{ backgroundColor: rgba(tc, 0.12), border: `1px solid ${tc}`, color: tc, padding: '2px 10px',
              borderRadius: '2px', fontSize: '9px', fontWeight: 600, textTransform: 'uppercase', letterSpacing: '1px',
              fontFamily: MONO }}>{tierName}</span>
            {leagueRank && <span style={{ color: 'var(--text3)', fontSize: '10px', alignSelf: 'center', fontFamily: MONO }}>{leagueRank}</span>}
          </div>
        </div>

        <div style={{ padding: '20px 24px' }}>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(70px, 1fr))', gap: '8px', marginBottom: '18px' }}>
            <MiniStat label="Goals" value={player.Gls} />
            <MiniStat label="xG" value={Number(player.xG).toFixed(2)} />
            <MiniStat label="Shots" value={player.Sh} />
            <MiniStat label="SoT" value={player.SoT ?? '—'} />
          </div>
          <div style={{ background: 'var(--surface2)', border: '1px solid var(--border)', borderLeft: `3px solid ${color}`,
            borderRadius: '4px', padding: '16px 18px' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', marginBottom: '12px' }}>
              <span style={{ fontSize: '9px', color: 'var(--text3)', fontWeight: 600, textTransform: 'uppercase',
                letterSpacing: '1.2px', fontFamily: MONO }}>Finishing Efficiency Score</span>
              <span style={{ fontSize: '36px', fontWeight: 800, color, lineHeight: 1, fontFamily: SANS }}>{fe.toFixed(2)}</span>
            </div>
            <div style={{ backgroundColor: 'var(--border)', borderRadius: '2px', height: '3px', overflow: 'hidden' }}>
              <div style={{ width: `${Math.min(pct, 100).toFixed(1)}%`, height: '100%',
                background: `linear-gradient(90deg,${rgba(color, 0.6)},${color})`, borderRadius: '2px' }} />
            </div>
            <p style={{ margin: '8px 0 0', fontSize: '10px', color: 'var(--text3)', fontFamily: MONO }}>
              {pct.toFixed(0)}th percentile among filtered players
            </p>
            <p style={{ margin: '10px 0 0', fontSize: '10px', color: 'var(--accent)', fontFamily: MONO }}>
              FES = 0.35×WGP + 0.25×SSQ + 0.25×CE + 0.15×BCC  =  {fe.toFixed(2)}
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}
