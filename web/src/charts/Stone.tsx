/**
 * A season as a stone: every match a layer, as wide as it was good, the first
 * at the bottom. Beside it, the average so far. One layer says very little;
 * by the top the line has all but stopped moving.
 */
import { useEffect, useMemo, useState } from 'react';
import { scaleLinear } from 'd3';
import type { Game } from '../out.ts';
import { readTier } from '../theme/quality.ts';
import { Measure, Tip } from './kit.tsx';
import { GameTip } from './matches.tsx';

const an = (v: number) => (v.toFixed(1).startsWith('8') ? 'an' : 'a');
const jit = (i: number, k: number) => (((i * 7 + k * 5) % 11) - 5) * 0.45;

function Draw({ w, games, upto, hot, setHot, setUpto }: { w: number; games: Game[]; upto: number; hot: number | null; setHot: (i: number | null) => void; setUpto: (n: number) => void }) {
  const narrow = w < 560;
  const rh = Math.max(13, Math.min(24, Math.round(400 / Math.max(1, games.length))));
  const m = { t: 26, b: 34 };
  const H = m.t + m.b + rh * games.length;
  const half = narrow ? w * 0.24 : Math.min(210, w * 0.24);
  const cx = narrow ? half + 4 : half + 70;
  const X = scaleLinear().domain([0, 10]).range([narrow ? w * 0.57 : cx + half + 80, w - 40]);
  const Y = (i: number) => H - m.b - rh * (i + 0.5);
  const runs = useMemo(() => {
    let s = 0;
    return games.map((g, i) => { s += g.s.all; return s / (i + 1); });
  }, [games]);
  const line = runs.slice(0, upto).map((v, i) => `${i ? 'L' : 'M'} ${X(v).toFixed(1)} ${Y(i).toFixed(1)}`).join(' ');
  const at = (e: React.PointerEvent | React.MouseEvent) => Math.max(0, Math.min(games.length - 1, Math.floor((H - m.b - (e.clientY - (e.currentTarget as SVGElement).getBoundingClientRect().top)) / rh)));
  const shown = upto > 0 ? runs[upto - 1] : NaN;
  return (
    <div className="fchart stone">
      <svg width={w} height={H} role="application" tabIndex={0} aria-label={`${games.length} matches, the first at the bottom. The up and down arrow keys read them; Enter counts as far as the one being read.`}
        onPointerMove={(e) => setHot(at(e))} onPointerLeave={() => setHot(null)} onClick={(e) => setUpto(at(e) + 1)} onBlur={() => setHot(null)}
        onKeyDown={(e) => {
          if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
            e.preventDefault();
            setHot(Math.max(0, Math.min(games.length - 1, (hot ?? (e.key === 'ArrowUp' ? -1 : games.length)) + (e.key === 'ArrowUp' ? 1 : -1))));
          } else if (e.key === 'Enter' && hot !== null) setUpto(hot + 1);
        }}>
        <g className="axis" aria-hidden="true">
          <text x={cx} y={14} textAnchor="middle">each match</text>
          <text x={(X(0) + X(10)) / 2} y={14} textAnchor="middle">the average so far</text>
          {[0, 5, 10].map((t) => <text key={t} x={X(t)} y={H - 12} textAnchor="middle">{t}</text>)}
        </g>
        <g className="grid" aria-hidden="true">{[0, 5, 10].map((t) => <line key={t} className={t === 5 ? 'zero' : undefined} x1={X(t)} x2={X(t)} y1={m.t} y2={H - m.b} />)}</g>
        {games.map((g, i) => {
          const hw = Math.max(3, (half * g.s.all) / 10);
          const [a, b] = [Y(i) - rh / 2 + 1, Y(i) + rh / 2 - 1];
          const off = jit(i, 1);
          const pts = [[cx - hw + off, a + 0.6], [cx + hw + off + jit(i, 2) * 0.5, a], [cx + hw + off + jit(i, 3), b], [cx - hw + off + jit(i, 4), b - 0.4]];
          return <polygon key={i} className={`mbar${g.s.all >= 5 ? ' up' : ''}${i >= upto ? ' ghost' : ''}${hot === i ? ' on' : ''}`} points={pts.map((p) => p.map((v) => v.toFixed(1)).join(',')).join(' ')} />;
        })}
        {line && <path className="run a" d={line} />}
        {upto > 0 && (
          <g aria-hidden="true">
            <circle className="mk" cx={X(shown)} cy={Y(upto - 1)} r={5.5} />
            <text className="v" x={X(shown) + 11} y={Y(upto - 1) + 5}>{shown.toFixed(1)}</text>
          </g>
        )}
      </svg>
      {hot !== null && <Tip x={cx + half * 0.5} y={Y(hot)} w={w}><GameTip g={games[hot]} by="all" /><p className="tip-nums num">{hot + 1 === 1 ? 'The first match' : `After ${hot + 1}: ${runs[hot].toFixed(1)}`}</p></Tip>}
    </div>
  );
}

export function SeasonStone({ games, name }: { games: Game[]; name: string }) {
  const n = games.length;
  const [upto, setUpto] = useState(n);
  const [playing, setPlaying] = useState(false);
  const [hot, setHot] = useState<number | null>(null);
  useEffect(() => { setUpto(n); setPlaying(false); }, [games, n]);
  useEffect(() => {
    if (!playing) return;
    const t = window.setInterval(() => setUpto((k) => Math.min(n, k + 1)), 380);
    return () => window.clearInterval(t);
  }, [playing, n]);
  useEffect(() => { if (upto >= n) setPlaying(false); }, [upto, n]);
  const avg = (k: number) => games.slice(0, k).reduce((s, g) => s + g.s.all, 0) / Math.max(1, k);
  if (!n) return <p className="hint">No matches to lay.</p>;
  return (
    <>
      <p className="stone-say" aria-live="polite">
        {upto < n ? <>After {upto} {upto === 1 ? 'match' : 'matches'}, {name} looks like {an(avg(upto))} <b>{avg(upto).toFixed(1)}</b>.</>
          : <>After one match, {name} looked like {an(avg(1))} <b>{avg(1).toFixed(1)}</b>. After all {n}, {an(avg(n))} <b>{avg(n).toFixed(1)}</b>.</>}
      </p>
      <Measure>{(w) => <Draw w={w} games={games} upto={upto} hot={hot} setHot={setHot} setUpto={(k) => { setPlaying(false); setUpto(k); }} />}</Measure>
      <div className="cctl gm-play">
        <button type="button" className="pill solid" onClick={() => {
          if (playing) setPlaying(false);
          else if (readTier() === 'still') setUpto(upto >= n ? 1 : n);
          else { if (upto >= n) setUpto(1); setPlaying(true); }
        }}>{playing ? 'Stop' : 'Lay it again'}</button>
        <input type="range" className="scrub" min={1} max={n} value={upto} aria-label="Matches counted" aria-valuetext={`${upto} of ${n} matches`} onChange={(e) => { setPlaying(false); setUpto(Number(e.target.value)); }} />
        <span className="num hint">{upto} of {n}</span>
      </div>
    </>
  );
}
