/**
 * The portfolio's ornaments, from the same path data as the site
 * (site/lib/glyphPaths.ts DAGGER and SPARK4, site/components/ornaments/
 * ScallopBand.tsx). Decorative: always aria-hidden, colour from currentColor.
 * Usage rules (design-language.md §5): the dagger is the brand mark; sparks
 * mark a state, never wallpaper; the scallop band at most twice a page.
 */

/**
 * Inchstone's dagger: the punk version, after the user's reference (a gothic
 * cross with horns and thorns). Horned guard, two thorns curling off it, a
 * barb on the blade. ⚠ It departs from the site's DAGGER (lib/glyphPaths.ts)
 * on purpose; whether the site follows is decided on its /dev/components.
 */
export const THORN_DAGGER = 'M16 1 L14.7 14 Q8.5 15.2 2.2 9.8 Q7.6 18.8 13.8 19.6 Q10.4 22.6 6.4 30.5 Q11.2 25.4 14.1 24.2 L14.3 40.5 L11.8 43.8 L14.6 43.2 L16 63 L17.4 43.2 L20.2 43.8 L17.7 40.5 L17.9 24.2 Q20.8 25.4 25.6 30.5 Q21.6 22.6 18.2 19.6 Q24.4 18.8 29.8 9.8 Q23.5 15.2 17.3 14 Z';
export function Dagger({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 32 64" aria-hidden="true" className={className}>
      <path d={THORN_DAGGER} fill="currentColor" />
    </svg>
  );
}

export function Spark4({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true" className={className}>
      <path d="M12 1 C12.9 8.2 13.8 9.4 23 12 C13.8 14.6 12.9 15.8 12 23 C11.1 15.8 10.2 14.6 1 12 C10.2 9.4 11.1 8.2 12 1 Z"
        fill="currentColor" />
    </svg>
  );
}

/**
 * The scalloped divider, as the site draws it since F2 (site/components/
 * ornaments/ScallopBand.tsx): strokes carry .od-s + pathLength 1 so an
 * <OrnamentDraw> parent can ink them in, fills carry .od-f and pop after.
 * `small` is the footer weight (heavier strokes for a 144-192 px glyph).
 */
const BAND_WEIGHTS = { regular: { stroke: 5, wave: 6, rule: 13 }, small: { stroke: 6, wave: 7, rule: 11 } } as const;

export function ScallopBand({ className, weight = 'regular' }: { className?: string; weight?: keyof typeof BAND_WEIGHTS }) {
  const w = BAND_WEIGHTS[weight];
  const s = { stroke: 'currentColor', strokeWidth: w.stroke, strokeLinecap: 'round' as const, fill: 'none', pathLength: 1, className: 'od-s' };
  return (
    <svg viewBox="0 0 680 180" aria-hidden="true" className={className}>
      <path d="M40 45 C73 120 107 120 140 120 S207 25 240 25 S307 120 340 120 S407 25 440 25 S507 120 540 120 S607 45 640 45"
        {...s} strokeWidth={w.wave} />
      <line x1="28" y1="100" x2="52" y2="100" {...s} />
      <line x1="40" y1="88" x2="40" y2="112" {...s} />
      <line x1="628" y1="100" x2="652" y2="100" {...s} />
      <line x1="640" y1="88" x2="640" y2="112" {...s} />
      <circle cx="140" cy="78" r="15" {...s} />
      <circle className="od-f" cx="140" cy="78" r="4.5" fill="currentColor" />
      <circle cx="540" cy="78" r="15" {...s} />
      <circle className="od-f" cx="540" cy="78" r="4.5" fill="currentColor" />
      <line x1="220" y1="88" x2="260" y2="88" {...s} />
      <line x1="240" y1="68" x2="240" y2="108" {...s} />
      <line x1="225.9" y1="73.9" x2="254.1" y2="102.1" {...s} />
      <line x1="225.9" y1="102.1" x2="254.1" y2="73.9" {...s} />
      <path d="M340 52 L344.2 67.8 L358.4 59.6 L350.2 73.8 L366 78 L350.2 82.2 L358.4 96.4 L344.2 88.2 L340 104 L335.8 88.2 L321.6 96.4 L329.8 82.2 L314 78 L329.8 73.8 L321.6 59.6 L335.8 67.8 Z"
        {...s} strokeLinejoin="round" />
      <path className="od-f" d="M440 64 L443.4 79.7 L457 71 L448.3 84.6 L464 88 L448.3 91.4 L457 105 L443.4 96.3 L440 112 L436.6 96.3 L423 105 L431.7 91.4 L416 88 L431.7 84.6 L423 71 L436.6 79.7 Z"
        fill="currentColor" />
      <line x1="34" y1="160" x2="646" y2="160" {...s} strokeWidth={w.rule} />
    </svg>
  );
}

/**
 * The footer wave (site/components/ornaments/FooterWave.tsx): one static
 * sine, a wavelength longer than the window at each end, slid left by exactly
 * one wavelength on a linear CSS loop. 3.5 waves across 620 units, one
 * wavelength every ~4.83 s, stroke non-scaling. Still under reduced motion.
 */
const WAVE_W = 620;
const WAVE_H = 40;
const LAMBDA = WAVE_W / 3.5;
const WAVE_D = (() => {
  const step = LAMBDA / 16;
  let d = '';
  for (let x = -LAMBDA; x <= WAVE_W + LAMBDA + 0.01; x += step) {
    const y = WAVE_H / 2 + Math.sin((x / LAMBDA) * Math.PI * 2) * 7;
    d += `${d ? ' L' : 'M'}${x.toFixed(1)} ${y.toFixed(2)}`;
  }
  return d;
})();

export function FooterWave({ className = '' }: { className?: string }) {
  return (
    <svg viewBox={`0 0 ${WAVE_W} ${WAVE_H}`} preserveAspectRatio="none" aria-hidden="true"
      className={`footer-wave ${className}`} style={{ ['--wave-lambda' as string]: `${LAMBDA}px` }}>
      <g className="footer-wave-slide">
        <path d={WAVE_D} fill="none" stroke="currentColor" strokeWidth={1.25} strokeLinecap="round" vectorEffect="non-scaling-stroke" />
      </g>
    </svg>
  );
}
