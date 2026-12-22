/**
 * A player's bust. Bzzoiro's picture service serves a cut-out by the player's
 * id and asks sites to link to it rather than copy it; a player without one
 * (or a page that may not load outside pictures) shows their initials.
 * In colour always (2026-12-15: they used to be grey until pointed at).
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

/** Pictures that have already come, so somebody seen a moment ago is not shown as initials first. */
const seen = new Set<number>();
const urlOf = (pid: number) => `https://sports.bzzoiro.com/img/player/${pid}/?sor=true&bg=transparent`;
/** Fetch the picture of whoever is likely to be pointed at next. */
export function expect(pid: number | null | undefined) {
  if (!pid || seen.has(pid)) return;
  const im = new Image();
  im.referrerPolicy = 'no-referrer';
  im.onload = () => { if (im.naturalWidth > 1) seen.add(pid); };
  im.src = urlOf(pid);
}

export function Bust({ pid, name, tone }: { pid: number | null; name: string; tone?: 'a' | 'b' | 'small' }) {
  const [s, setS] = useState<'wait' | 'in' | 'none'>(pid && seen.has(pid) ? 'in' : 'wait');
  const [tries, setTries] = useState(0);
  useEffect(() => { setS(pid && seen.has(pid) ? 'in' : 'wait'); setTries(0); }, [pid]);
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
        <img key={`${pid}-${tries}`} src={`${urlOf(pid)}${tries ? `&try=${tries}` : ''}`} alt="" width={128} height={128}
          referrerPolicy="no-referrer" onLoad={(e) => { const ok = e.currentTarget.naturalWidth > 1; if (ok) seen.add(pid); setS(ok ? 'in' : 'none'); }} onError={failed} />
      )}
    </span>
  );
}
