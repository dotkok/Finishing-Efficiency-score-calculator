/**
 * Where pinned players stay while the board is read: one, or two side by
 * side. It stands at the foot of the board's own column, so the chart beside
 * it is never covered; on a phone it is docked above the tabs.
 */
import { useEffect, useLayoutEffect, useMemo, useRef } from 'react';
import { setHot } from '../../charts/link.ts';
import type { Ranked } from '../../model.ts';
import type { LensId } from '../../out.ts';
import { putDown } from '../../spatial/core/carry.ts';
import { flip } from '../../spatial/core/flip.ts';
import { MS, play } from '../../spatial/core/motion.ts';
import { PinnedCard } from './PlayerCard.tsx';

function Pin({ r, onOpen, onDrop, ...rest }: { r: Ranked; many: string; by: LensId; tone: 'a' | 'b'; onOpen: () => void; onDrop: () => void }) {
  const box = useRef<HTMLDivElement | null>(null);
  const landed = useRef(false);
  useLayoutEffect(() => {
    if (landed.current || !box.current) return;
    landed.current = true;
    // from the card they were on, if there was one; up from under the shelf if not
    if (!putDown('pin', { card: box.current }, { ms: MS.state })) play(box.current, { opacity: 0, transform: 'translateY(16px)' }, { ms: MS.state });
  }, []);
  return (
    <li data-flip={r.key} onPointerEnter={(e) => { if (e.pointerType !== 'touch') setHot(r.key); }} onPointerLeave={() => setHot(null)}>
      <PinnedCard r={r} {...rest} onOpen={onOpen} onDrop={onDrop} boxRef={(el) => { box.current = el; }} />
    </li>
  );
}

export function Shelf({ a, b, manyOf, by, docked, onOpen, onDrop, onCompare }: {
  a: Ranked; b: Ranked | null; manyOf: (r: Ranked) => string; by: LensId; docked: boolean;
  onOpen: (key: string) => void; onDrop: (key: string) => void; onCompare: () => void;
}) {
  const list = useRef<HTMLUListElement>(null);
  const move = useMemo(() => flip(() => list.current), []);
  // whoever is left slides into the place that came free
  useLayoutEffect(() => move.play(MS.state), [a.key, b?.key, move]);
  useEffect(() => () => setHot(null), []);
  const pins = b ? [a, b] : [a];
  return (
    <section className={`shelf${docked ? ' docked' : ''}${b ? ' two' : ''}`} aria-label="Pinned players">
      <p className="sr" role="status">{b ? `${a.name} and ${b.name} are pinned.` : `${a.name} is pinned. Press again to open their page.`}</p>
      <ul ref={list}>
        {pins.map((r, k) => <Pin key={r.key} r={r} many={manyOf(r)} by={by} tone={k ? 'b' : 'a'} onOpen={() => onOpen(r.key)} onDrop={() => { move.read(); setHot(null); onDrop(r.key); }} />)}
        {!b && !docked && <li className="shelf-room" key="room"><p>Press another player to set them beside {a.name}.</p></li>}
      </ul>
      {b && <button type="button" className="pill solid shelf-vs" onClick={onCompare}>Compare<span className="sr"> {a.name} with {b.name}</span></button>}
    </section>
  );
}
