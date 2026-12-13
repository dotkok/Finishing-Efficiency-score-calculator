/**
 * A player's bust. Bzzoiro's picture service serves a cut-out by the player's
 * id and asks sites to link to it rather than copy it; a player without one
 * (or a page that may not load outside pictures) shows their initials.
 * Grey until you point at it, so many photographers' pictures read as one set.
 */
import { useEffect, useState } from 'react';

/** After a failed picture, try again this much later (ms): the picture
 *  service can be slow to answer, and on some networks it drops connections. */
const AGAIN = [2500, 9000];

export const pidOf = (r: { o?: { pid: number }; row?: { _us_id: string } } | null | undefined): number | null =>
  r?.o?.pid ?? (Number(/^bz(\d+)-/.exec(r?.row?._us_id ?? '')?.[1]) || null);
const initials = (n: string) => {
  const w = n.split(/[\s-]+/).filter(Boolean);
  return (w.length > 1 ? w[0][0] + w[w.length - 1][0] : n.slice(0, 2)).toUpperCase();
};

export function Bust({ pid, name, tone }: { pid: number | null; name: string; tone?: 'a' | 'b' | 'small' }) {
  const [s, setS] = useState<'wait' | 'in' | 'none'>('wait');
  const [tries, setTries] = useState(0);
  useEffect(() => { setS('wait'); setTries(0); }, [pid]);
  // the initials stay while it waits; a failure is tried again, twice, and only
  // then given up (a picture the service does not have comes back 1 px wide)
  const failed = () => {
    if (tries >= AGAIN.length) return setS('none');
    const t = tries;
    window.setTimeout(() => setTries(t + 1), AGAIN[t]);
  };
  return (
    <span className={`bust ${tone ?? ''} ${s}`} aria-hidden="true">
      <span className="bust-i">{initials(name)}</span>
      {pid && s !== 'none' && (
        <img key={`${pid}-${tries}`} src={`https://sports.bzzoiro.com/img/player/${pid}/?sor=true&bg=transparent${tries ? `&try=${tries}` : ''}`} alt="" width={128} height={128}
          referrerPolicy="no-referrer" onLoad={(e) => setS(e.currentTarget.naturalWidth > 1 ? 'in' : 'none')} onError={failed} />
      )}
    </span>
  );
}
