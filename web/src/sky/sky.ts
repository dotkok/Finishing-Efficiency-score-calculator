/**
 * The sky: every player as a star (plan §6.1, §6.6). Round 3 part B.
 * ===================================================================
 * Canvas 2D draws the stars; an SVG overlay carries the axes, the eyepiece
 * and the names (crisp, selectable). Encodings (§6.1):
 *   position    x = xG per 90, y = FES (0-10)
 *   brightness  shots taken: how much evidence the score stands on (E6)
 *   size        goals
 *   colour AND shape  league (never colour alone: the palette's all-pairs
 *               CVD separation is 5.7, under the floor, so shape carries it)
 *
 * Object constancy: a star is keyed by player + squad + league. setData()
 * moves the stars that stay, fades in the new ones and fades out the rest.
 *
 * No state depends on animation frames (the plan's time machine, §6.5):
 * progress(t) draws any point of a transition directly, the final frame is
 * drawn by a timer even when requestAnimationFrame never fires (a hidden tab),
 * and Still draws only final frames.
 */
import {
  axisBottom, axisLeft, Delaunay, quantile, scaleLinear, scaleSqrt, select, symbol,
  symbolCircle, symbolCross, symbolDiamond, symbolSquare, symbolTriangle,
} from 'd3';
import { leagueColor } from '../theme/palette.ts';
import { readTier } from '../theme/quality.ts';

export interface StarIn<P = unknown> {
  key: string;
  name: string;
  league: string;
  fes: number;
  xg90: number;
  goals: number;
  shots: number;
  payload: P;
}

interface Vis { x: number; y: number; r: number; a: number }
interface Star<P> { d: StarIn<P>; from: Vis; to: Vis; cur: Vis; leaving: boolean }

export interface SkyOptions<P> {
  height: number;
  onPick?: (p: P) => void;
  /** Keys always named (the featured player). */
  pinned?: string[];
  /** Accessible summary of what the sky shows; the host is role="img". */
  label?: string;
}

/** League -> shape. Fixed, like the colours (a filter never repaints a survivor). */
export const LEAGUE_SHAPE: Record<string, unknown> = {
  Bundesliga: symbolSquare,
  'La Liga': symbolTriangle,
  'Ligue 1': symbolDiamond,
  'Premier League': symbolCircle,
  'Serie A': symbolCross,
};
export const LEAGUE_SHAPE_NAME: Record<string, string> = {
  Bundesliga: 'square', 'La Liga': 'triangle', 'Ligue 1': 'diamond', 'Premier League': 'circle', 'Serie A': 'cross',
};

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type D3 = any;

const DUR: Record<string, number> = { full: 650, reduced: 0, still: 0 };
const FADE_MS: Record<string, number> = { full: 5000, reduced: 1200, still: 0 };
const EYE_R = 64; // px: the eyepiece's field
const EYE_MAX = 8; // names at once, nearest first
const ease = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;

function css(name: string): string {
  return getComputedStyle(document.documentElement).getPropertyValue(name).trim();
}

export class Sky<P = unknown> {
  readonly host: HTMLElement;
  private opts: SkyOptions<P>;
  private canvas: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D;
  private svg: D3;
  private stars = new Map<string, Star<P>>();
  private order: Star<P>[] = [];
  private w = 0;
  private h = 0;
  private dpr = 1;
  private m = { t: 28, r: 18, b: 44, l: 46 };
  private x = scaleLinear();
  private y = scaleLinear().domain([0, 10]);
  private t = 1;
  private start = 0;
  private dur = 0;
  private raf = 0;
  private finalTimer = 0;
  private delaunay: { find(x: number, y: number): number } | null = null;
  private lit = new Map<string, number>(); // eyepiece: key -> last time in the field
  private pointer: [number, number] | null = null;
  private fadeRaf = 0;
  private ro: ResizeObserver;
  private paths = new Map<string, Path2D>();

  constructor(host: HTMLElement, opts: SkyOptions<P>) {
    this.host = host;
    this.opts = opts;
    host.style.position = 'relative';
    host.style.height = `${opts.height}px`;
    host.setAttribute('role', 'img');
    if (opts.label) host.setAttribute('aria-label', opts.label);
    this.canvas = document.createElement('canvas');
    this.canvas.setAttribute('aria-hidden', 'true');
    Object.assign(this.canvas.style, { position: 'absolute', inset: '0', width: '100%', height: '100%' });
    host.appendChild(this.canvas);
    this.ctx = this.canvas.getContext('2d')!;
    this.svg = select(host).append('svg').attr('aria-hidden', 'true')
      .style('position', 'absolute').style('inset', '0').style('width', '100%').style('height', '100%')
      .style('overflow', 'visible').style('pointer-events', 'none');
    host.addEventListener('pointermove', this.onMove);
    host.addEventListener('pointerleave', this.onLeave);
    host.addEventListener('click', this.onClick);
    this.ro = new ResizeObserver(() => this.resize());
    this.ro.observe(host);
    this.resize(false);
  }

  setOptions(o: Partial<SkyOptions<P>>) {
    this.opts = { ...this.opts, ...o };
    if (o.label) this.host.setAttribute('aria-label', o.label);
    if (o.height) this.host.style.height = `${o.height}px`;
    this.drawOverlay();
  }

  /** New population. Stars that stay move; new ones fade in; the rest fade out. */
  setData(list: StarIn<P>[]) {
    const seen = new Set<string>();
    const xs = list.map((d) => d.xg90).filter((v) => Number.isFinite(v));
    // xG per 90 explodes for a few minutes played: the axis stops at the 99th
    // percentile and the rest sit on its edge (the eyepiece still names them)
    this.x.domain([0, Math.max(0.1, (quantile(xs, 0.99) as number) ?? 1)]).nice();
    const rMax = Math.max(1, ...list.map((d) => d.goals));
    const shMax = Math.max(1, (quantile(list.map((d) => d.shots), 0.95) as number) ?? 1);
    const rScale = scaleSqrt().domain([0, rMax]).range([1.6, Math.max(5, Math.min(10, this.w / 90))]);
    const aScale = scaleSqrt().domain([0, shMax]).range([0.14, 1]).clamp(true);
    for (const d of list) {
      seen.add(d.key);
      const to: Vis = this.target(d, rScale(d.goals), aScale(d.shots));
      const s = this.stars.get(d.key);
      if (s) {
        s.d = d;
        s.from = { ...s.cur };
        s.to = to;
        s.leaving = false;
      } else {
        this.stars.set(d.key, { d, from: { ...to, a: 0 }, to, cur: { ...to, a: 0 }, leaving: false });
      }
    }
    for (const [k, s] of this.stars) {
      if (!seen.has(k)) {
        s.from = { ...s.cur };
        s.to = { ...s.cur, a: 0 };
        s.leaving = true;
      }
    }
    this.restack();
    this.transition();
  }

  private target(d: StarIn<P>, r: number, a: number): Vis {
    const [x0, x1] = this.x.range() as number[];
    const xv = Math.min(this.x(Number.isFinite(d.xg90) ? d.xg90 : 0) as number, x1);
    return { x: Math.max(x0, xv), y: this.y(Number.isFinite(d.fes) ? d.fes : 0) as number, r, a };
  }

  /** Faint first, so bright (well-evidenced) stars sit on top. */
  private restack() {
    this.order = [...this.stars.values()].sort((a, b) => a.d.shots - b.d.shots);
  }

  private transition() {
    cancelAnimationFrame(this.raf);
    clearTimeout(this.finalTimer);
    this.dur = DUR[readTier()] ?? 0;
    if (this.dur <= 0) {
      this.progress(1);
      return;
    }
    this.start = performance.now();
    this.progress(0);
    const step = (now: number) => {
      const t = Math.min(1, (now - this.start) / this.dur);
      this.progress(t);
      if (t < 1) this.raf = requestAnimationFrame(step);
    };
    this.raf = requestAnimationFrame(step);
    // content never waits on frames: a hidden tab gets the final state anyway
    this.finalTimer = window.setTimeout(() => this.t < 1 && this.progress(1), this.dur + 120);
  }

  /** The time machine: draw any point of the current transition (0..1). */
  progress(t: number) {
    this.t = Math.max(0, Math.min(1, t));
    const e = ease(this.t);
    for (const s of this.order) {
      s.cur = {
        x: lerp(s.from.x, s.to.x, e), y: lerp(s.from.y, s.to.y, e),
        r: lerp(s.from.r, s.to.r, e), a: lerp(s.from.a, s.to.a, e),
      };
    }
    if (this.t >= 1) {
      for (const [k, s] of this.stars) if (s.leaving) this.stars.delete(k);
      this.restack();
      this.delaunay = Delaunay.from(this.order, (s: Star<P>) => s.cur.x, (s: Star<P>) => s.cur.y);
    }
    this.paint();
    this.drawOverlay();
  }

  private resize(redraw = true) {
    const r = this.host.getBoundingClientRect();
    this.w = Math.max(200, Math.round(r.width));
    this.h = Math.max(160, Math.round(r.height || this.opts.height));
    this.dpr = Math.min(2, window.devicePixelRatio || 1);
    this.canvas.width = Math.round(this.w * this.dpr);
    this.canvas.height = Math.round(this.h * this.dpr);
    this.m.l = this.w < 480 ? 38 : 46;
    this.x.range([this.m.l, this.w - this.m.r]);
    this.y.range([this.h - this.m.b, this.m.t]);
    if (!redraw || !this.stars.size) return;
    // a resize is not a story: re-place instantly
    const list = [...this.stars.values()].filter((s) => !s.leaving).map((s) => s.d);
    this.stars.clear();
    const keep = DUR.full;
    DUR.full = 0;
    this.setData(list);
    DUR.full = keep;
  }

  private shapePath(shape: unknown, area: number): Path2D {
    const k = `${LEAGUE_SHAPE_NAME_BY_FN.get(shape) ?? 'c'}:${Math.round(area * 2) / 2}`;
    let p = this.paths.get(k);
    if (!p) {
      p = new Path2D(symbol().type(shape).size(area)());
      this.paths.set(k, p);
    }
    return p;
  }

  private paint() {
    const { ctx } = this;
    ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    ctx.clearRect(0, 0, this.w, this.h);
    const ring = css('--paper-2');
    for (const s of this.order) {
      const { x, y, r, a } = s.cur;
      if (a <= 0.004) continue;
      const shape = LEAGUE_SHAPE[s.d.league] ?? symbolCircle;
      const path = this.shapePath(shape, Math.PI * r * r);
      ctx.save();
      ctx.translate(x, y);
      ctx.globalAlpha = a;
      ctx.fillStyle = leagueColor(s.d.league);
      ctx.fill(path);
      // a hairline ring in the plate colour separates overlapping stars (dataviz)
      ctx.globalAlpha = Math.min(1, a * 1.2);
      ctx.lineWidth = 0.75;
      ctx.strokeStyle = ring;
      ctx.stroke(path);
      ctx.restore();
    }
  }

  private drawOverlay() {
    // d3 is untyped in this project (src/legacy/modules.d.ts), so chains are plain
    this.svg.select('g.sky-ov').remove();
    const g = this.svg.append('g').attr('class', 'sky-ov');
    const line = css('--line');
    const faint = css('--ink-faint');
    const mono = (sel: D3) => sel.style('font-family', 'var(--font-mono)').style('font-size', '12px');
    const axis = (gen: D3, at: string) => {
      const a = g.append('g').attr('transform', at).call(gen);
      a.select('.domain').attr('stroke', line);
      a.selectAll('.tick line').attr('stroke', line);
      mono(a.selectAll('.tick text').attr('fill', faint));
    };
    axis(axisBottom(this.x).ticks(this.w < 480 ? 4 : 7), `translate(0,${this.h - this.m.b})`);
    axis(axisLeft(this.y).ticks(5), `translate(${this.m.l},0)`);
    const label = (x: number, y: number, text: string, anchor: string, rot = 0) =>
      mono(g.append('text').attr('x', x).attr('y', y).attr('text-anchor', anchor)
        .attr('transform', rot ? `rotate(${rot},${x},${y})` : null))
        .style('letter-spacing', '0.08em').style('text-transform', 'uppercase').style('fill', faint).text(text);
    label(this.w - this.m.r, this.h - 8, 'xG per 90 →', 'end');
    label(13, this.m.t, 'FES →', 'end', -90);

    // the eyepiece: its field, then the names in it (pinned names always)
    const tier = readTier();
    if (this.pointer && tier !== 'still') {
      g.append('circle').attr('cx', this.pointer[0]).attr('cy', this.pointer[1]).attr('r', EYE_R)
        .attr('fill', 'none').attr('stroke', line).attr('stroke-width', 1);
    }
    const now = performance.now();
    const fade = FADE_MS[tier] ?? 0;
    const pinned = new Set(this.opts.pinned ?? []);
    const named: { s: Star<P>; o: number; pin: boolean }[] = [];
    for (const k of pinned) {
      const s = this.stars.get(k);
      if (s && !s.leaving) named.push({ s, o: 1, pin: true });
    }
    for (const [k, at] of this.lit) {
      const s = this.stars.get(k);
      if (pinned.has(k) || !s || s.leaving) continue;
      const o = at === Infinity ? 1 : fade > 0 ? 1 - (now - at) / fade : 0;
      if (o > 0.02) named.push({ s, o, pin: false });
    }
    for (const { s, o, pin } of named) {
      const { x, y, r } = s.cur;
      if (pin) {
        g.append('circle').attr('cx', x).attr('cy', y).attr('r', r + 4).attr('fill', 'none')
          .attr('stroke', css('--gold')).attr('stroke-width', 1.5);
      }
      const flip = x > this.w - 150;
      g.append('text').attr('x', flip ? x - r - 5 : x + r + 5).attr('y', y + 4)
        .attr('text-anchor', flip ? 'end' : 'start')
        .attr('opacity', Math.max(0, Math.min(1, o)))
        .style('font-family', 'var(--font-body)').style('font-size', pin ? '14px' : '12px')
        .style('font-weight', pin ? 600 : 400)
        .style('paint-order', 'stroke').style('stroke', css('--paper-2')).style('stroke-width', '3px')
        .style('fill', pin ? css('--ink') : css('--ink-soft')).text(s.d.name);
    }
  }

  private local(e: PointerEvent | MouseEvent): [number, number] {
    const r = this.host.getBoundingClientRect();
    return [e.clientX - r.left, e.clientY - r.top];
  }

  private onMove = (e: PointerEvent) => {
    this.pointer = this.local(e);
    const now = performance.now();
    const [px, py] = this.pointer;
    // everything in the field is lit (Infinity = "in it now"); the rest keep their time
    for (const [k, v] of this.lit) if (v === Infinity) this.lit.set(k, now);
    const inField = this.order
      .filter((s) => !s.leaving && (s.cur.x - px) ** 2 + (s.cur.y - py) ** 2 <= EYE_R * EYE_R)
      .sort((a, b) => ((a.cur.x - px) ** 2 + (a.cur.y - py) ** 2) - ((b.cur.x - px) ** 2 + (b.cur.y - py) ** 2))
      .slice(0, EYE_MAX);
    for (const s of inField) this.lit.set(s.d.key, Infinity);
    this.host.style.cursor = this.nearest(px, py, 14) ? 'pointer' : 'crosshair';
    this.drawOverlay();
    this.startFade();
  };

  private onLeave = () => {
    const now = performance.now();
    this.pointer = null;
    for (const [k, v] of this.lit) if (v === Infinity) this.lit.set(k, now);
    if (readTier() === 'still') this.lit.clear();
    this.drawOverlay();
    this.startFade();
  };

  private startFade() {
    if (this.fadeRaf || readTier() === 'still') return;
    const tick = () => {
      const now = performance.now();
      const fade = FADE_MS[readTier()] ?? 0;
      let any = false;
      for (const [k, v] of this.lit) {
        if (v !== Infinity && now - v > fade) this.lit.delete(k);
        else if (v !== Infinity) any = true;
      }
      this.drawOverlay();
      this.fadeRaf = any ? requestAnimationFrame(tick) : 0;
    };
    this.fadeRaf = requestAnimationFrame(tick);
  }

  private nearest(px: number, py: number, within: number): Star<P> | null {
    if (!this.delaunay || !this.order.length) return null;
    const i = this.delaunay.find(px, py);
    const s = this.order[i];
    if (!s) return null;
    return (s.cur.x - px) ** 2 + (s.cur.y - py) ** 2 <= (within + s.cur.r) ** 2 ? s : null;
  }

  private onClick = (e: MouseEvent) => {
    const [px, py] = this.local(e);
    const s = this.nearest(px, py, 14);
    if (s && this.opts.onPick) this.opts.onPick(s.d.payload);
  };

  /** For the time machine and tests: what is drawn, in layout pixels. */
  snapshot() {
    return {
      t: this.t,
      transitioning: this.t < 1,
      size: [this.w, this.h],
      stars: this.order.filter((s) => s.cur.a > 0.004).map((s) => ({
        key: s.d.key, name: s.d.name, league: s.d.league, x: +s.cur.x.toFixed(2), y: +s.cur.y.toFixed(2),
        r: +s.cur.r.toFixed(2), a: +s.cur.a.toFixed(3), shots: s.d.shots,
      })),
      named: (this.svg.selectAll('text').nodes() as SVGTextElement[]).map((n) => n.textContent ?? '')
        .filter((t) => t && !/→|^[0-9.]+$/.test(t)),
    };
  }

  destroy() {
    cancelAnimationFrame(this.raf);
    cancelAnimationFrame(this.fadeRaf);
    clearTimeout(this.finalTimer);
    this.ro.disconnect();
    this.host.removeEventListener('pointermove', this.onMove);
    this.host.removeEventListener('pointerleave', this.onLeave);
    this.host.removeEventListener('click', this.onClick);
    this.host.innerHTML = '';
  }
}

const LEAGUE_SHAPE_NAME_BY_FN = new Map<unknown, string>(
  Object.entries(LEAGUE_SHAPE).map(([lg, fn]) => [fn, LEAGUE_SHAPE_NAME[lg]]),
);
