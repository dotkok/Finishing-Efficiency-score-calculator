/**
 * A player's name as a heading, never split inside a word. Beside a photo and
 * a big score the column is narrow, and "Upamecano" used to break as "Upameca"
 * and "no". The name's widest word is measured here in ems, in whatever face
 * the theme has on, and styles.css (.name-head) lets the type give way until
 * that word fits its column. Short names keep the full size.
 */
import { useLayoutEffect, useRef, useState } from 'react';
import type { ComponentProps, CSSProperties } from 'react';

/** The size the words are measured at, near the heading's own: the face is cut wider when small. */
const AT = 40;

export function NameHead({ name, ...rest }: { name: string } & Omit<ComponentProps<'h2'>, 'children'>) {
  const probe = useRef<HTMLSpanElement>(null);
  const [em, setEm] = useState(0);
  useLayoutEffect(() => {
    const el = probe.current;
    if (!el) return;
    // a little over, for rounding and for sizes the face draws wider
    const measure = () => setEm(Math.round((el.offsetWidth / AT) * 1.04 * 100) / 100);
    measure();
    // again when the font arrives or the theme changes it
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, [name]);
  // a line may also end after a hyphen
  const words = name.replace(/-/g, '- ').split(/\s+/);
  return (
    <>
      <h2 {...rest} className={`name-head ${rest.className ?? ''}`.trim()} style={em ? { '--em': em } as CSSProperties : undefined}>{name}</h2>
      <span className="name-probe" aria-hidden="true"><span ref={probe} style={{ fontSize: AT }}>{words.map((w, i) => <span key={i}>{w}</span>)}</span></span>
    </>
  );
}
