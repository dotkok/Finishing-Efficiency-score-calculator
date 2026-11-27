/**
 * The player panel (rankings.py _build_modal), as a plate in the portfolio's
 * idiom. Opens from a table row, the spotlight, or any chart point. Focus moves
 * in and back out, so Escape never reaches the search box behind it.
 */
import { useEffect, useRef } from 'react';
import type { ChartPlayer } from '../data.ts';
import { Spark4 } from './glyphs.tsx';
import { LeagueName } from './ui.tsx';

function tier(pct: number): string {
  if (pct >= 90) return 'Elite';
  if (pct >= 75) return 'Above average';
  if (pct >= 50) return 'Average';
  return 'Below average';
}

export function PlayerModal({ player, ranked, onClose }: {
  player: ChartPlayer;
  ranked: readonly ChartPlayer[];
  onClose: () => void;
}) {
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

  const fe = Number(player['Finishing Efficiency'] ?? 0);
  const pct = Number(player.Percentile ?? 0);
  const inLeague = ranked.filter((r) => r.League === player.League);
  const pos = inLeague.findIndex((r) => r.Player === player.Player) + 1;

  return (
    <div className="scrim" onClick={onClose}>
      <div className="dialog" role="dialog" aria-modal="true" aria-labelledby="dialog-title" onClick={(e) => e.stopPropagation()}>
        <button ref={closeBtn} type="button" className="pill close" onClick={onClose} aria-label="Close">✕</button>
        <div className="dialog-head">
          <p className="kicker">{player.Squad}</p>
          <h2 id="dialog-title">{player.Player}</h2>
          <p className="kicker" style={{ marginTop: 10, display: 'flex', flexWrap: 'wrap', gap: '6px 14px' }}>
            <LeagueName league={player.League} />
            <span className="tier">{pct >= 90 && <Spark4 />}{tier(pct)}</span>
            {pos > 0 && <span className="num">#{pos} in league · #{player.Rank} overall</span>}
          </p>
        </div>
        <div className="dialog-body">
          <div className="mini">
            <div><p className="v num">{player.Gls}</p><p className="kicker">Goals</p></div>
            <div><p className="v num">{Number(player.xG).toFixed(2)}</p><p className="kicker">xG</p></div>
            <div><p className="v num">{player.Sh}</p><p className="kicker">Shots</p></div>
            <div><p className="v num">{player.SoT ?? '—'}</p><p className="kicker">On target</p></div>
          </div>
          <div className="score-row">
            <p className="kicker">Finishing efficiency</p>
            <p className="v">{fe.toFixed(2)}</p>
          </div>
          <div className="meter" role="img" aria-label={`${pct.toFixed(0)}th percentile`}>
            <div style={{ width: `${Math.min(pct, 100).toFixed(1)}%` }} />
          </div>
          <p className="kicker" style={{ marginTop: 8 }}>{pct.toFixed(0)}th percentile among the players in view</p>
          <p className="formula">FES = 0.35×WGP + 0.25×SSQ + 0.25×CE + 0.15×BCC = {fe.toFixed(2)}</p>
        </div>
      </div>
    </div>
  );
}
