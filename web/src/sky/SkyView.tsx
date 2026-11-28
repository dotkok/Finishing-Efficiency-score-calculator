/**
 * The sky as a React component: loads the renderer on demand, feeds it the
 * population, keeps it in step with the theme, and registers it with the
 * time machine (window.__fes.sky[id]). Under it: the legend (shape AND
 * colour for league, brightness for evidence, size for goals), the data's age
 * as starlight, and the sky as a table for anyone who cannot use the canvas.
 */
import { useEffect, useMemo, useRef, useState } from 'react';
import type { ChartPlayer, Meta } from '../data.ts';
import { starlight } from '../data.ts';
import { leagueColor } from '../theme/palette.ts';
import type { Sky, StarIn } from './sky.ts';

type Fes = { sky: Record<string, { progress(t: number): void; snapshot(): unknown; redraw(): void }> };
declare global {
  interface Window { __fes?: Fes }
}

export const keyOf = (p: ChartPlayer) => `${p.Player}|${p.Squad}|${p.League}`;

/** League shapes, drawn without d3 so the legend costs nothing (same shapes as sky.ts). */
export function LeagueShape({ league, size = 12 }: { league: string; size?: number }) {
  const c = leagueColor(league);
  const h = size / 2;
  const shape = {
    'Premier League': <circle cx={h} cy={h} r={h * 0.8} fill={c} />,
    Bundesliga: <rect x={h * 0.25} y={h * 0.25} width={h * 1.5} height={h * 1.5} fill={c} />,
    'La Liga': <polygon points={`${h},${h * 0.15} ${size * 0.95},${size * 0.88} ${size * 0.05},${size * 0.88}`} fill={c} />,
    'Ligue 1': <polygon points={`${h},0 ${size},${h} ${h},${size} 0,${h}`} fill={c} />,
    'Serie A': <path d={`M${h * 0.7} 0h${h * 0.6}v${h * 0.7}h${h * 0.7}v${h * 0.6}h-${h * 0.7}v${h * 0.7}h-${h * 0.6}v-${h * 0.7}H0v-${h * 0.6}h${h * 0.7}z`} fill={c} />,
  }[league] ?? <circle cx={h} cy={h} r={h * 0.8} fill={c} />;
  return <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} aria-hidden="true" style={{ flex: 'none' }}>{shape}</svg>;
}

export function SkyView({ id, players, height, pinned, onPick, label, chartKey, meta, tableRows = 25 }: {
  id: string;
  players: readonly ChartPlayer[];
  height: number;
  pinned?: string[];
  onPick: (p: ChartPlayer) => void;
  label: string;
  /** Changes with the theme and accent: the sky repaints in the new tokens. */
  chartKey: string;
  meta: Meta;
  tableRows?: number;
}) {
  const host = useRef<HTMLDivElement>(null);
  const sky = useRef<Sky<ChartPlayer> | null>(null);
  const [ready, setReady] = useState(false);
  const [failed, setFailed] = useState(false);
  const pick = useRef(onPick);
  pick.current = onPick;

  useEffect(() => {
    let live = true;
    import('./sky.ts').then((m) => {
      if (!live || !host.current) return;
      const s = new m.Sky<ChartPlayer>(host.current, { height, label, pinned, onPick: (p) => pick.current(p) });
      sky.current = s;
      window.__fes ??= { sky: {} };
      window.__fes.sky[id] = { progress: (t) => s.progress(t), snapshot: () => s.snapshot(), redraw: () => s.progress(1) };
      setReady(true);
    }, () => live && setFailed(true));
    return () => {
      live = false;
      sky.current?.destroy();
      sky.current = null;
      if (window.__fes) delete window.__fes.sky[id];
    };
  }, [id]); // eslint-disable-line react-hooks/exhaustive-deps

  const stars = useMemo<StarIn<ChartPlayer>[]>(() => players.map((p) => ({
    key: keyOf(p), name: p.Player, league: p.League, fes: Number(p['Finishing Efficiency'] ?? NaN),
    xg90: p.xg90 ?? NaN, goals: p.Gls, shots: p.Sh, payload: p,
  })), [players]);

  useEffect(() => {
    if (ready) sky.current?.setData(stars);
  }, [ready, stars]);
  useEffect(() => {
    if (ready) sky.current?.setOptions({ pinned, label, height });
  }, [ready, pinned?.join('/'), label, height]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (ready) sky.current?.progress(1);
  }, [ready, chartKey]);

  const leagues = useMemo(() => [...new Set(players.map((p) => p.League))].sort(), [players]);
  const light = starlight(meta.fetchedAt);
  const top = useMemo(
    () => [...players].sort((a, b) => Number(b['Finishing Efficiency']) - Number(a['Finishing Efficiency'])).slice(0, tableRows),
    [players, tableRows],
  );

  return (
    <figure className="sky">
      <div ref={host} className="sky-host" style={{ height }}>
        {failed && <p className="kicker" style={{ padding: 16 }}>The sky could not load; the table below has the same stars.</p>}
      </div>
      <figcaption className="sky-key">
        <ul className="sky-legend" aria-label="Legend">
          {leagues.map((l) => (
            <li key={l}><LeagueShape league={l} />{l}</li>
          ))}
          <li className="ev" aria-label="Brightness is shots taken: faint stars rest on few shots">
            <span className="ev-dots" aria-hidden="true"><i style={{ opacity: 0.18 }} /><i style={{ opacity: 0.55 }} /><i /></span>
            Brightness = shots taken
          </li>
          <li>Size = goals</li>
        </ul>
        <p className="kicker starlight">
          The light you are seeing left the pitch on {light.date}: <span className="num">{light.days}</span> days ago.
        </p>
      </figcaption>
      <details className="sky-table">
        <summary className="kicker">The sky as a table: the top {top.length} of {players.length} by FES</summary>
        <div className="board-wrap">
          <table className="board">
            <thead>
              <tr>
                <th className="l"><span className="th">Player</span></th>
                <th className="l"><span className="th">League</span></th>
                <th><span className="th">FES</span></th>
                <th><span className="th">xG / 90</span></th>
                <th><span className="th">Shots</span></th>
                <th><span className="th">Goals</span></th>
              </tr>
            </thead>
            <tbody>
              {top.map((p) => (
                <tr key={keyOf(p)} tabIndex={0} onClick={() => onPick(p)} onKeyDown={(e) => e.key === 'Enter' && onPick(p)}>
                  <td className="l name">{p.Player}</td>
                  <td className="l"><span className="lg"><LeagueShape league={p.League} />{p.League}</span></td>
                  <td>{Number(p['Finishing Efficiency']).toFixed(2)}</td>
                  <td>{p.xg90 === null ? '—' : p.xg90.toFixed(2)}</td>
                  <td>{p.Sh}</td>
                  <td>{p.Gls}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </details>
    </figure>
  );
}
