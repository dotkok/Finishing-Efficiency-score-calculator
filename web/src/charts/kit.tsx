/**
 * The chart kit (Round R2): what every chart shares.
 * ==================================================
 * - useWidth: the measured width, set in a transition (a pre-paint
 *   measurement once forced a 341 ms synchronous re-render, Round R).
 * - useInView: charts mount when they come near the screen, so a page of
 *   twelve charts costs only the ones being read.
 * - ChartPlate: a titled plate with a one-line reading guide, its own tools,
 *   and a body that mounts on approach at its real width.
 * - Tip, the statistics (median, mean, least squares), and colour helpers
 *   built only from the portfolio's tokens (dataviz: one-hue ramps; the
 *   component palette validated 2026-12-07, plan §5.000).
 * Motion stays Round R's: marks bloom, bars grow, lines draw, all off under
 * the Lighter and Still tiers (styles.css, [data-quality]).
 */
import { startTransition, useEffect, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import type { CompKey } from '../model.ts';

export function useWidth<T extends HTMLElement>() {
  const ref = useRef<T>(null);
  const [w, setW] = useState(0);
  useEffect(() => {
    if (!ref.current) return;
    const ro = new ResizeObserver(([e]) => {
      const next = Math.round(e.contentRect.width);
      startTransition(() => setW(next));
    });
    ro.observe(ref.current);
    return () => ro.disconnect();
  }, []);
  return [ref, w] as const;
}

export function useInView<T extends Element>(margin = '400px') {
  const ref = useRef<T>(null);
  const [seen, setSeen] = useState(false);
  useEffect(() => {
    if (seen || !ref.current) return;
    if (!('IntersectionObserver' in window)) {
      setSeen(true);
      return;
    }
    const io = new IntersectionObserver(([e]) => {
      if (e.isIntersecting) {
        startTransition(() => setSeen(true));
        io.disconnect();
      }
    }, { rootMargin: margin });
    io.observe(ref.current);
    return () => io.disconnect();
  }, [seen, margin]);
  return [ref, seen] as const;
}

/** Measures its own box, so content that appears late (after data) still gets a width. */
export function Measure({ children, className }: { children: (w: number) => ReactNode; className?: string }) {
  const [ref, w] = useWidth<HTMLDivElement>();
  return <div ref={ref} className={className}>{w > 0 && children(w)}</div>;
}

export function ChartPlate({ id, title, guide, tools, children, minH = 320, wide, note }: {
  id: string;
  title: ReactNode;
  /** One line on how to read it: the chart says the rest. */
  guide?: ReactNode;
  tools?: ReactNode;
  children: (w: number) => ReactNode;
  minH?: number;
  wide?: boolean;
  note?: ReactNode;
}) {
  const [box, seen] = useInView<HTMLElement>();
  const [ref, w] = useWidth<HTMLDivElement>();
  return (
    <section ref={box} id={id} className={`plate pad cplate${wide ? ' wide' : ''}`} aria-labelledby={`${id}-t`}>
      <header className="cplate-head">
        <div className="cplate-text">
          <h3 id={`${id}-t`} className="ctitle">{title}</h3>
          {guide && <p className="cguide">{guide}</p>}
        </div>
        {tools && <div className="ctools">{tools}</div>}
      </header>
      <div ref={ref} className="cbody" style={{ minHeight: seen && w > 0 ? undefined : minH }}>
        {seen && w > 0 && children(w)}
      </div>
      {note && <p className="hint">{note}</p>}
    </section>
  );
}

/** Beside the mark, on whichever side has room, so it never sits on what it names. */
export function Tip({ x, y, w, children }: { x: number; y: number; w: number; children: ReactNode }) {
  const left = x + 14 + 220 > w && x > w / 2;
  return (
    <div className="tip" role="status"
      style={{ ...(left ? { right: Math.max(0, w - x + 14) } : { left: Math.max(0, x + 14) }), top: Math.max(0, y - 70) }}>
      {children}
    </div>
  );
}

/** A row of controls inside a chart's plate: its own choices, above the marks. */
export function ChartBar({ children }: { children: ReactNode }) {
  return <div className="cctl">{children}</div>;
}

// ── statistics ──────────────────────────────────────────────────────────

export function median(v: readonly number[]): number {
  const s = v.filter(Number.isFinite).sort((a, b) => a - b);
  if (!s.length) return NaN;
  return s.length % 2 ? s[(s.length - 1) / 2] : (s[s.length / 2 - 1] + s[s.length / 2]) / 2;
}

export function mean(v: readonly number[]): number {
  const s = v.filter(Number.isFinite);
  return s.length ? s.reduce((a, b) => a + b, 0) / s.length : NaN;
}

/** Ordinary least squares y = a + b·x, with R². */
export function linreg(xs: readonly number[], ys: readonly number[]) {
  const n = Math.min(xs.length, ys.length);
  if (n < 3) return null;
  const mx = mean(xs);
  const my = mean(ys);
  let sxy = 0;
  let sxx = 0;
  let syy = 0;
  for (let i = 0; i < n; i++) {
    sxy += (xs[i] - mx) * (ys[i] - my);
    sxx += (xs[i] - mx) ** 2;
    syy += (ys[i] - my) ** 2;
  }
  if (!sxx || !syy) return null;
  const slope = sxy / sxx;
  return { slope, intercept: my - slope * mx, r2: (sxy * sxy) / (sxx * syy) };
}

// ── colour, from tokens only ────────────────────────────────────────────

/** A one-hue gold ramp, 0 = faint, 1 = full gold (sequential: FES as colour). */
export const goldRamp = (t: number) =>
  `color-mix(in srgb, var(--gold) ${Math.round(26 + 74 * Math.max(0, Math.min(1, t)))}%, var(--paper-2))`;

/** The four components, in the validated order WGP · SSQ · CE · BCC. */
export const COMP_FILL: Record<CompKey, string> = {
  WGP: 'var(--chart-1)', SSQ: 'var(--chart-2)', CE: 'var(--chart-3)', BCC: 'var(--chart-4)',
};

/** Up to `n` evenly spread integer ticks for a 0..max count axis. */
export function countTicks(max: number, n = 5): number[] {
  if (max <= 0) return [0];
  const raw = max / n;
  const mag = 10 ** Math.floor(Math.log10(raw));
  const step = [1, 2, 5, 10].map((k) => k * mag).find((s) => s >= raw) ?? raw;
  const out: number[] = [];
  for (let v = 0; v <= max + 1e-9; v += step) out.push(Math.round(v * 1e6) / 1e6);
  return out;
}
