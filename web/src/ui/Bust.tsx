/**
 * A player's bust. Bzzoiro's picture service serves a cut-out by the player's
 * id and asks sites to link to it rather than copy it; a player without one
 * (or a page that may not load outside pictures) shows their initials.
 * Grey until you point at it, so many photographers' pictures read as one set.
 */
import { useEffect, useState } from 'react';

export const pidOf = (r: { o?: { pid: number }; row?: { _us_id: string } } | null | undefined): number | null =>
  r?.o?.pid ?? (Number(/^bz(\d+)-/.exec(r?.row?._us_id ?? '')?.[1]) || null);
const initials = (n: string) => {
  const w = n.split(/[\s-]+/).filter(Boolean);
  return (w.length > 1 ? w[0][0] + w[w.length - 1][0] : n.slice(0, 2)).toUpperCase();
};

export function Bust({ pid, name, tone }: { pid: number | null; name: string; tone?: 'a' | 'b' | 'small' }) {
  const [s, setS] = useState<'wait' | 'in' | 'none'>('wait');
  useEffect(() => setS('wait'), [pid]);
  return (
    <span className={`bust ${tone ?? ''} ${s}`} aria-hidden="true">
      <span className="bust-i">{initials(name)}</span>
      {pid && s !== 'none' && (
        <img key={pid} src={`https://sports.bzzoiro.com/img/player/${pid}/?sor=true&bg=transparent`} alt="" width={128} height={128}
          referrerPolicy="no-referrer" onLoad={(e) => setS(e.currentTarget.naturalWidth > 1 ? 'in' : 'none')} onError={() => setS('none')} />
      )}
    </span>
  );
}
