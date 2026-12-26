/**
 * Something that opens in place, and what is under it makes room. What is in
 * it is there only while it is open, or on its way to shut.
 */
import type { ReactNode } from 'react';
import { useEffect, useRef, useState } from 'react';
import { moves } from '../../spatial/core/calm.ts';

export function Roll({ id, open, label, children }: { id: string; open: boolean; label: string; children: () => ReactNode }) {
  const [there, setThere] = useState(open);
  const [wide, setWide] = useState(open);
  const el = useRef<HTMLDivElement>(null);
  const show = () => el.current?.scrollIntoView({ block: 'nearest', behavior: moves() ? 'smooth' : 'auto' });
  useEffect(() => {
    if (!open) { setWide(false); if (!moves()) setThere(false); return undefined; }
    setThere(true);
    // shut for one frame, for it to open from
    const f = requestAnimationFrame(() => { setWide(true); if (!moves()) requestAnimationFrame(show); });
    return () => cancelAnimationFrame(f);
  }, [open]);
  const done = () => {
    if (open) show();
    else setThere(false);
  };
  return (
    <div id={id} ref={el} className="lx-roll" data-open={wide || undefined} role="region" aria-label={label} hidden={!there}
      onTransitionEnd={(e) => { if (e.target === e.currentTarget) done(); }}>
      <div>{there && children()}</div>
    </div>
  );
}
