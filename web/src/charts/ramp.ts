/**
 * The heatmap's colours (charts/Heat.tsx): one strip of 256, from the faintest
 * to the hottest, that the shader looks up instead of mixing colours itself.
 *
 * - Worked out in OKLCH, where equal steps look equal: the lightness climbs
 *   evenly and the hue barely turns, so hotter always reads as stronger.
 * - The hue comes from the theme's own accent, so each skin has its own. Its
 *   strength is the gold's for every coloured skin, and a grey skin stays grey.
 * - The lightness is fixed for each paper and stops short of the darkest and
 *   the brightest, so the map never outshouts the text around it.
 *
 * Chosen 2026-12-19 from four trials side by side: "softer, more saturated".
 */
export type RGB = [number, number, number];

const lin = (c: number) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
const gam = (c: number) => (c <= 0.0031308 ? 12.92 * c : 1.055 * c ** (1 / 2.4) - 0.055);

/** sRGB (0–255) to lightness, chroma and hue (degrees). */
export function oklch([r, g, b]: RGB): [number, number, number] {
  const [R, G, B] = [r, g, b].map((v) => lin(v / 255));
  const l = Math.cbrt(0.4122214708 * R + 0.5363325363 * G + 0.0514459929 * B);
  const m = Math.cbrt(0.2119034982 * R + 0.6806995451 * G + 0.1073969566 * B);
  const s = Math.cbrt(0.0883024619 * R + 0.2817188376 * G + 0.6299787005 * B);
  const L = 0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s;
  const a = 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s;
  const bb = 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s;
  return [L, Math.hypot(a, bb), ((Math.atan2(bb, a) * 180) / Math.PI + 360) % 360];
}

function linear(L: number, C: number, h: number): number[] {
  const a = C * Math.cos((h * Math.PI) / 180);
  const b = C * Math.sin((h * Math.PI) / 180);
  const l = (L + 0.3963377774 * a + 0.2158037573 * b) ** 3;
  const m = (L - 0.1055613458 * a - 0.0638541728 * b) ** 3;
  const s = (L - 0.0894841775 * a - 1.291485548 * b) ** 3;
  return [4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s, -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s, -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s];
}
const fits = (c: number[]) => c.every((v) => v >= -1e-4 && v <= 1 + 1e-4);

/** Back to sRGB, giving up chroma (never lightness or hue) until the colour can be shown. */
export function fromOklch(L: number, C: number, h: number): RGB {
  let lo = C;
  if (!fits(linear(L, C, h))) {
    let hi = C;
    lo = 0;
    for (let i = 0; i < 22; i++) {
      const mid = (lo + hi) / 2;
      if (fits(linear(L, mid, h))) lo = mid;
      else hi = mid;
    }
  }
  return linear(L, lo, h).map((v) => Math.round(255 * gam(Math.min(1, Math.max(0, v))))) as RGB;
}

/** A place along the strip, then its lightness, chroma and hue. */
type Stop = [t: number, L: number, C: number, h: number];

function along(stops: readonly Stop[], t: number): [number, number, number] {
  let k = 1;
  while (k < stops.length - 1 && t > stops[k][0]) k++;
  const [a, b] = [stops[k - 1], stops[k]];
  const u = Math.max(0, Math.min(1, (t - a[0]) / (b[0] - a[0])));
  const s = u * u * (3 - 2 * u);
  return [a[1] + (b[1] - a[1]) * s, a[2] + (b[2] - a[2]) * s, a[3] + (b[3] - a[3]) * s];
}

/**
 * The strip for this accent on this paper: on paper, pale to a warm middle
 * and no darker than mid-tone; on ink, a dim glow up to a light core that is
 * never white. 256 colours, four numbers each, ready for a texture.
 */
export function ramp(core: RGB, dark: boolean): Uint8Array {
  const [, c0, h] = oklch(core);
  // the gold's own strength, 0.1, for every coloured accent; a grey one keeps its greyness
  const c = Math.min(0.1, c0 * 1.32);
  const stops: Stop[] = dark
    ? [[0, 0.42, c * 0.81, h - 16], [0.35, 0.6, c * 1.38, h - 9], [0.7, 0.77, c * 1.3, h - 2], [1, 0.9, c * 0.68, h + 4]]
    : [[0, 0.88, c * 0.7, h + 4], [0.35, 0.78, c * 1.23, h + 1], [0.7, 0.65, c * 1.45, h - 8], [1, 0.52, c * 1.12, h - 14]];
  const out = new Uint8Array(256 * 4);
  for (let i = 0; i < 256; i++) out.set([...fromOklch(...along(stops, i / 255)), 255], i * 4);
  return out;
}

/** How much of the glow shows at a height t (0–1): the shader's sum, repeated for the key. */
export const body = (t: number) => 0.28 + 0.6 * t ** 0.85;

/** The key under the map, in the map's own colours and strengths. */
export function gradient(strip: Uint8Array): string {
  const at = [0.08, 0.3, 0.55, 0.8, 1].map((t) => {
    const i = Math.round(t * 255) * 4;
    return `rgb(${strip[i]} ${strip[i + 1]} ${strip[i + 2]} / ${body(t).toFixed(2)}) ${Math.round(t * 100)}%`;
  });
  return `linear-gradient(90deg, ${at.join(', ')})`;
}
