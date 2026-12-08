/**
 * Inks its ornaments in when they scroll into view, and resets when they
 * leave, as the site's <OrnamentDraw> does (framer's useInView, once: false,
 * margin -60px); here a plain IntersectionObserver, since the app has no
 * framer. Decorative only: aria-hidden.
 */
import { useEffect, useRef, useState } from 'react';
import type { ReactNode } from 'react';

export function OrnamentDraw({ children, className = '' }: { children: ReactNode; className?: string }) {
  const ref = useRef<HTMLDivElement>(null);
  const [inked, setInked] = useState(false);
  useEffect(() => {
    if (!ref.current || !('IntersectionObserver' in window)) {
      setInked(true);
      return;
    }
    const io = new IntersectionObserver(([e]) => setInked(e.isIntersecting), { rootMargin: '-60px 0px' });
    io.observe(ref.current);
    return () => io.disconnect();
  }, []);
  return <div ref={ref} aria-hidden="true" className={`od${inked ? ' is-inked' : ''} ${className}`}>{children}</div>;
}
