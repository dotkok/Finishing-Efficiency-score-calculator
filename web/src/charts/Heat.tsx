/**
 * A heatmap you read by pointing at it. The picture follows the background of
 * the portfolio's "Correcting my own conclusion" (site/lib/three/scenes/
 * pressingTerrain.ts): soft hills added up, glowing, with contour lines that
 * drift up towards the hottest spot. There it is a 3D library's shader; here
 * it is the same few sums in plain WebGL, so the app carries no library for it.
 *
 * - Nothing is drawn on top of it until it is asked. Point, tap or drag (or
 *   use the arrow keys) and a lens follows: the ground rises round it, what
 *   is inside it lights up, and the line under the map says what is there.
 * - Press and the lens stays: the rest of the map steps back, and each thing
 *   inside it can be pointed at, or walked through with the arrow keys, for a
 *   card of its own. Press again, or Escape, to let go.
 * - Full motion: the points arrive in the order they happened, then the lines
 *   drift. Lighter and Still: the finished picture, unmoving; the lens works.
 *   Nothing runs while the map is off the screen.
 * - The rise under the lens bends the lines only. The glow is the numbers,
 *   lit very faintly from the top left so that a hill looks like one.
 * - Colours come from the theme's accent, read from the page: whichever of
 *   its pair stands out more from the paper gives the hue of one strip of
 *   colour that climbs evenly from faint to hottest (ramp.ts), so hotter is
 *   always stronger and the map never outshouts the text.
 * - One line is firmer than the rest: half of everything lies inside it.
 * - Without colour: the lines close in towards the hottest spot, and the
 *   sentence under the map says where that is (heat.ts).
 * - Without WebGL: the glow alone, from a small canvas stretched; the key
 *   leaves out the firmer line, which is not drawn there.
 */
import { useEffect, useMemo, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { useTier } from '../theme/quality.ts';
import { Segmented } from '../ui/primitives.tsx';
import { Raised, Tip } from './kit.tsx';
import type { Plan, Spot } from './heat.ts';
import { halfway, hills, pile, within } from './heat.ts';
import './heat.css';
import type { RGB } from './ramp.ts';
import { body, gradient, ramp } from './ramp.ts';

/** The theme's ink, and the strip of colour the glow climbs through. */
interface Ink { line: RGB; ramp: Uint8Array }

/** Read from the page: the accent that stands out more on this paper gives the strip its hue. */
export function readInk(): Ink {
  const css = getComputedStyle(document.documentElement);
  const pen = document.createElement('canvas').getContext('2d')!;
  const rgb = (name: string): RGB => {
    pen.fillStyle = '#808080';
    pen.fillStyle = css.getPropertyValue(name).trim(); // the canvas turns any CSS colour into #rrggbb
    const n = parseInt(String(pen.fillStyle).slice(1), 16);
    return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
  };
  const lum = (c: RGB) => {
    const [r, g, b] = c.map((v) => (v / 255 <= 0.03928 ? v / 255 / 12.92 : ((v / 255 + 0.055) / 1.055) ** 2.4));
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
  };
  const paper = lum(rgb('--paper'));
  const contrast = (c: RGB) => (Math.max(lum(c), paper) + 0.05) / (Math.min(lum(c), paper) + 0.05);
  const [a, b] = [rgb('--gold'), rgb('--gold-2')];
  return { line: rgb('--ink'), ramp: ramp(contrast(b) >= contrast(a) ? b : a, paper < 0.25) };
}

type To = (x: number, y: number) => [number, number];
/** Another way of looking at the same map (charts/stand): the picture itself, and how to get from metres to it and back. */
export interface View {
  scene: ReactNode; to: To;
  back: (x: number, y: number) => { x: number; y: number };
  /** The edge of the lens, laid over the picture. */
  ring: (x: number, y: number, r: number) => string;
  /** The colours, for the key under it. */
  key: string;
}
interface Scene { w: number; h: number; plan: Plan; spots: readonly Spot[]; spread: number; upto: number; to: To; moves: boolean; reach: number }
/** Where the ground is lifted, in pixels, and how much of it has risen. */
interface Press { x: number; y: number; up: number; /** How far everything outside the lens has stepped back. */ back: number }
interface Drawer {
  /** `half`: the height, as a share of the top, inside which half of everything lies. */
  draw: (f: Float32Array, top: number, s: Scene, ink: Ink, time: number, p: Press, half: number) => void;
  end: () => void;
  /** Whether it draws the contour lines, the firmer one among them. */
  lines: boolean;
}

// ── the picture ─────────────────────────────────────────────────────────

const VERT = `#version 300 es
in vec2 a; void main() { gl_Position = vec4(a, 0.0, 1.0); }`;
const FRAG = `#version 300 es
precision highp float;
uniform sampler2D uField;
uniform vec2 uCells;   // the grid's columns and rows
uniform vec4 uM;       // a drawing's pixel to a place on the grid: m * (p - uO)
uniform vec2 uO;
uniform vec3 uBox;     // width and height in pixels, and how many of the screen's go to one
uniform float uTop, uTime, uReach, uHalf, uBack;
uniform vec3 uPress;
uniform vec3 uLine;
uniform sampler2D uRamp; // 256 colours, faintest to hottest (ramp.ts)
out vec4 o;

vec4 cubic(float v) {
  vec4 n = vec4(1.0, 2.0, 3.0, 4.0) - v;
  vec4 s = n * n * n;
  float x = s.x, y = s.y - 4.0 * s.x, z = s.z - 4.0 * s.y + 6.0 * s.x;
  return vec4(x, y, z, 6.0 - x - y - z) / 6.0;
}
// the grid is coarse and the eye is not: smoothed between its points, not joined by straight lines
float ground(vec2 g) {
  vec2 f = fract(g);
  g -= f;
  vec4 xc = cubic(f.x), yc = cubic(f.y);
  vec4 c = g.xxyy + vec2(-0.5, 1.5).xyxy;
  vec4 s = vec4(xc.xz + xc.yw, yc.xz + yc.yw);
  vec4 q = (c + vec4(xc.yw, yc.yw) / s) / uCells.xxyy;
  float sx = s.x / (s.x + s.y), sy = s.z / (s.z + s.w);
  return mix(mix(texture(uField, q.yw).r, texture(uField, q.xw).r, sx), mix(texture(uField, q.yz).r, texture(uField, q.xz).r, sx), sy);
}
void main() {
  vec2 p = vec2(gl_FragCoord.x, uBox.y * uBox.z - gl_FragCoord.y) / uBox.z;
  vec2 m = p - uO;
  float v = clamp(ground(vec2(uM.x * m.x + uM.y * m.y, uM.z * m.x + uM.w * m.y)) / uTop, 0.0, 1.0);
  vec2 d = (p - uPress.xy) / uReach;
  float lift = uPress.z * exp(-dot(d, d) * 1.1);
  // the glow comes first: a broad body of warmth, each step up a little brighter than the last,
  // less so near the top, where a new step would show as a dark dot
  float k = (v + lift * 0.2) * 7.0;
  float there = smoothstep(0.02, 0.16, v);
  float climb = smoothstep(0.0, 1.0, fract(k - uTime + 0.5));
  float glow = there * (0.28 + 0.6 * pow(v, 0.85)) * (0.93 + 0.4 * climb * v * (1.0 - v));
  // the lines over it, hair-thin: they say which way is up, not where the edge is
  float px = abs(fract(k - uTime) - 0.5) / max(fwidth(k), 1e-4);
  float thread = 1.0 - smoothstep(0.1 + 0.3 * v, 1.0 + 0.5 * v, px);
  float line = smoothstep(0.03, 0.2, v + lift * 0.14) * thread * (0.16 + 0.34 * v + 0.2 * lift);
  // the colour is looked up, not mixed: the strip climbs evenly from faint to hottest
  vec3 warm = texture(uRamp, vec2(clamp(v, 0.002, 0.998), 0.5)).rgb;
  vec3 c = mix(warm, mix(warm, uLine, 0.35), line);
  // the hills are lit from the top left, by six parts in a hundred at the most: their shape shows, and a colour still means its number
  vec2 slope = vec2(dFdx(v), dFdy(v)) * uBox.z * uReach;
  c *= 1.0 + 0.06 * there * clamp(dot(slope, vec2(0.7, -0.7)) * 1.6, -1.0, 1.0);
  float a = 1.0 - (1.0 - glow) * (1.0 - line);
  // one line firmer than the rest, still: half of everything lies inside it
  if (uHalf > 0.0) {
    float hl = (1.0 - smoothstep(0.3, 1.1, abs(v - uHalf) / max(fwidth(v), 1e-4))) * 0.5;
    c = mix(c, uLine, hl);
    a = max(a, hl);
  }
  // the lens is held: what is outside it steps back
  a *= 1.0 - 0.62 * uBack * smoothstep(0.92, 1.12, length(d));
  // nothing ends on a hard edge
  vec2 e = min(p, uBox.xy - p);
  a *= smoothstep(0.0, 14.0, min(e.x, uBox.y - p.y));
  // a grain finer than one step of colour, so the long soft slopes show no bands
  c += (fract(sin(dot(gl_FragCoord.xy, vec2(12.9898, 78.233))) * 43758.5453) - 0.5) / 255.0;
  o = vec4(c * a, a);
}`;

/** The grid's place under each pixel, as the shader wants it. */
function ground({ plan: p, to }: Scene) {
  const mx = (p.x1 - p.x0) / (p.cols - 1);
  const my = (p.y1 - p.y0) / (p.rows - 1);
  const o = to(p.x0, p.y0);
  const i = to(p.x0 + mx, p.y0);
  const j = to(p.x0, p.y0 + my);
  const [a, b, c, d] = [i[0] - o[0], j[0] - o[0], i[1] - o[1], j[1] - o[1]];
  const det = a * d - b * c;
  return { o, m: [d / det, -b / det, -c / det, a / det] };
}

function webgl(canvas: HTMLCanvasElement): Drawer | null {
  const gl = canvas.getContext('webgl2', { alpha: true, premultipliedAlpha: true, antialias: false, depth: false, powerPreference: 'low-power' });
  if (!gl) return null;
  const prog = gl.createProgram()!;
  for (const [type, src] of [[gl.VERTEX_SHADER, VERT], [gl.FRAGMENT_SHADER, FRAG]] as const) {
    const sh = gl.createShader(type)!;
    gl.shaderSource(sh, src);
    gl.compileShader(sh);
    gl.attachShader(prog, sh);
  }
  gl.linkProgram(prog);
  if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) return null;
  gl.useProgram(prog);
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
  const a = gl.getAttribLocation(prog, 'a');
  gl.enableVertexAttribArray(a);
  gl.vertexAttribPointer(a, 2, gl.FLOAT, false, 0, 0);
  const smooth = () => {
    for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, v);
  };
  // the strip of colour waits on the second unit and changes only with the theme
  gl.activeTexture(gl.TEXTURE1);
  gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
  smooth();
  let strip: Uint8Array | null = null;
  // the numbers on the first, sent again with every picture
  gl.activeTexture(gl.TEXTURE0);
  gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
  smooth();
  const u = (n: string) => gl.getUniformLocation(prog, n);
  const at = { cells: u('uCells'), m: u('uM'), o: u('uO'), box: u('uBox'), top: u('uTop'), time: u('uTime'), reach: u('uReach'), half: u('uHalf'), back: u('uBack'), press: u('uPress'), line: u('uLine') };
  gl.uniform1i(u('uField'), 0);
  gl.uniform1i(u('uRamp'), 1);
  const colour = (l: WebGLUniformLocation | null, c: RGB) => gl.uniform3f(l, c[0] / 255, c[1] / 255, c[2] / 255);
  return {
    lines: true,
    draw(f, top, s, ink, time, p, half) {
      const g = ground(s);
      if (ink.ramp !== strip) {
        gl.activeTexture(gl.TEXTURE1);
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, 256, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, ink.ramp);
        gl.activeTexture(gl.TEXTURE0);
        strip = ink.ramp;
      }
      const dpr = canvas.width / s.w;
      gl.viewport(0, 0, canvas.width, canvas.height);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.R16F, s.plan.cols, s.plan.rows, 0, gl.RED, gl.FLOAT, f);
      gl.uniform2f(at.cells, s.plan.cols, s.plan.rows);
      gl.uniform4f(at.m, g.m[0], g.m[1], g.m[2], g.m[3]);
      gl.uniform2f(at.o, g.o[0], g.o[1]);
      gl.uniform3f(at.box, s.w, canvas.height / dpr, dpr);
      gl.uniform1f(at.top, top);
      gl.uniform1f(at.time, time);
      gl.uniform1f(at.reach, s.reach);
      gl.uniform1f(at.half, half);
      gl.uniform1f(at.back, p.back);
      gl.uniform3f(at.press, p.x, p.y, p.up);
      colour(at.line, ink.line);
      gl.clearColor(0, 0, 0, 0);
      gl.clear(gl.COLOR_BUFFER_BIT);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    },
    // a browser keeps only so many of these open, and a reader opens many players
    end: () => gl.getExtension('WEBGL_lose_context')?.loseContext(),
  };
}

function flat(canvas: HTMLCanvasElement): Drawer {
  const small = document.createElement('canvas');
  return {
    lines: false,
    draw(f, top, s, ink) {
      const { cols, rows } = s.plan;
      small.width = cols;
      small.height = rows;
      const px = small.getContext('2d')!;
      const im = px.createImageData(cols, rows);
      for (let i = 0; i < f.length; i++) {
        const v = Math.min(1, f[i] / top);
        const j = Math.round(v * 255) * 4;
        for (let k = 0; k < 3; k++) im.data[i * 4 + k] = ink.ramp[j + k];
        const u = Math.max(0, Math.min(1, (v - 0.02) / 0.14));
        im.data[i * 4 + 3] = Math.round(255 * u * u * (3 - 2 * u) * body(v));
      }
      px.putImageData(im, 0, 0);
      const ctx = canvas.getContext('2d')!;
      const dpr = canvas.width / s.w;
      const at = (c: number, r: number) => s.to(s.plan.x0 + ((c - 0.5) * (s.plan.x1 - s.plan.x0)) / (cols - 1), s.plan.y0 + ((r - 0.5) * (s.plan.y1 - s.plan.y0)) / (rows - 1));
      const [o, i1, j1] = [at(0, 0), at(1, 0), at(0, 1)];
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      ctx.scale(dpr, dpr);
      ctx.imageSmoothingQuality = 'high';
      ctx.transform(i1[0] - o[0], i1[1] - o[1], j1[0] - o[0], j1[1] - o[1], o[0], o[1]);
      ctx.drawImage(small, 0, 0);
    },
    end() { /* nothing held */ },
  };
}

// ── what it does over time ──────────────────────────────────────────────

const ARRIVE = 1700;
const MORPH = 500;
/** One line drifts to the next line's place in this long (ms): slow enough to read through. */
const CLIMB = 14000;
const ease = (t: number) => 1 - (1 - Math.max(0, Math.min(1, t))) ** 3;

class Painter {
  private s: Scene | null = null;
  private hs: ReturnType<typeof hills> = [];
  private top = 1;
  private half = 0;
  private cur: Float32Array = new Float32Array(0);
  private from: Float32Array = new Float32Array(0);
  private end: Float32Array = new Float32Array(0);
  private mode: 'arrive' | 'morph' | 'rest' = 'rest';
  private t0 = -1;
  private last = 0;
  private id = 0;
  private seen = false;
  private ink = readInk();
  private press: Press = { x: 0, y: 0, up: 0, back: 0 };
  private held = false;
  private aim: [number, number] | null = null;
  private canvas: HTMLCanvasElement;
  private pen: Drawer;

  constructor(canvas: HTMLCanvasElement) {
    this.canvas = canvas;
    this.pen = webgl(canvas) ?? flat(canvas);
    this.key();
    canvas.addEventListener('webglcontextlost', (e) => e.preventDefault());
    canvas.addEventListener('webglcontextrestored', () => { this.pen = webgl(canvas) ?? this.pen; this.key(); this.paint(); });
  }

  set(s: Scene) {
    const was = this.s;
    this.s = s;
    const size = s.plan.cols * s.plan.rows;
    const same = was && was.spots === s.spots && was.upto === s.upto && was.spread === s.spread && was.plan === s.plan;
    if (!same) {
      this.hs = hills(s.spots, s.plan, s.spread);
      // measured against the whole set, so a season replayed grows into its own picture
      const all = pile(this.hs, s.plan, new Float32Array(size));
      this.top = all.reduce((a, b) => Math.max(a, b), 0) || 1;
      this.end = s.upto >= s.spots.length ? all : pile(this.hs, s.plan, new Float32Array(size), (i) => (i < s.upto ? 1 : 0));
      // of what is shown, so a season replayed has its own
      this.half = halfway(this.end, this.top);
      const first = !was || was.plan !== s.plan;
      this.from = first ? new Float32Array(size) : this.cur.slice();
      this.cur = s.moves ? this.from.slice() : this.end.slice();
      this.mode = !s.moves ? 'rest' : first ? 'arrive' : 'morph';
      this.t0 = -1;
    } else if (!s.moves && this.mode !== 'rest') {
      this.cur = this.end.slice();
      this.mode = 'rest';
    }
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const [w, h] = [Math.max(1, Math.round(s.w * dpr)), Math.max(1, Math.round(s.h * dpr))];
    if (this.canvas.width !== w || this.canvas.height !== h) {
      this.canvas.width = w;
      this.canvas.height = h;
    }
    this.paint();
    this.run();
  }

  recolour() {
    this.ink = readInk();
    this.key();
    this.paint();
  }

  /** The key under the map is in the map's own colours, and names the firmer line only where it is drawn. */
  private key() {
    const fig = this.canvas.closest<HTMLElement>('.heatmap');
    fig?.style.setProperty('--heat-grad', gradient(this.ink.ramp));
    fig?.classList.toggle('no-lines', !this.pen.lines);
  }

  /** The ground rises here, or settles again. */
  lift(at: [number, number] | null, held: boolean) {
    if (at && this.press.up < 0.02) [this.press.x, this.press.y] = at;
    this.aim = at;
    this.held = held;
    if (this.s && !this.s.moves) {
      // no travelling there: it is there
      if (at) [this.press.x, this.press.y] = at;
      this.press.back = held ? 1 : 0;
      this.paint();
    }
    this.run();
  }

  show(seen: boolean) {
    this.seen = seen;
    if (seen) this.run();
    else this.stop();
  }

  stop() {
    cancelAnimationFrame(this.id);
    this.id = 0;
  }

  close() {
    this.stop();
    this.pen.end();
  }

  private run() {
    if (this.id || !this.seen || !this.s?.moves) return;
    const step = (now: number) => {
      this.id = requestAnimationFrame(step);
      // the drift alone needs no more than 24 frames a second
      const busy = this.mode !== 'rest' || this.aim || this.press.up > 0.002 || this.press.back > 0.002;
      if (!busy && now - this.last < 40) return;
      const dt = Math.min(60, now - this.last);
      this.last = now;
      this.grow(now);
      const p = this.press;
      const k = 1 - Math.exp(-dt / 90);
      if (this.aim) {
        p.x += (this.aim[0] - p.x) * k;
        p.y += (this.aim[1] - p.y) * k;
      }
      p.up += ((this.aim ? 1 : 0) - p.up) * (1 - Math.exp(-dt / 160));
      p.back += ((this.held ? 1 : 0) - p.back) * (1 - Math.exp(-dt / 70));
      this.paint();
    };
    this.id = requestAnimationFrame(step);
  }

  private grow(now: number) {
    const s = this.s!;
    if (this.mode === 'rest') return;
    if (this.t0 < 0) this.t0 = now;
    const t = now - this.t0;
    if (this.mode === 'arrive') {
      const n = Math.min(s.upto, s.spots.length);
      const each = 700;
      const gap = (ARRIVE - each) / Math.max(1, n - 1);
      pile(this.hs, s.plan, this.cur, (i) => (i < n ? ease((t - i * gap) / each) : 0));
      if (t < ARRIVE) return;
    } else if (t < MORPH) {
      const k = ease(t / MORPH);
      for (let i = 0; i < this.cur.length; i++) this.cur[i] = this.from[i] + (this.end[i] - this.from[i]) * k;
      return;
    }
    this.cur = this.end.slice();
    this.mode = 'rest';
  }

  private paint() {
    if (this.s) this.pen.draw(this.cur, this.top, this.s, this.ink, this.s.moves ? (this.last / CLIMB) % 1 : 0, this.press, this.half);
  }
}

function Glow({ scene, at, held }: { scene: Omit<Scene, 'moves'>; at: [number, number] | null; held: boolean }) {
  const host = useRef<HTMLDivElement>(null);
  const painter = useRef<Painter | null>(null);
  const moves = useTier() === 'full';
  useEffect(() => {
    // a canvas of its own each time: one that has been let go cannot be drawn on again
    const c = document.createElement('canvas');
    host.current!.append(c);
    const p = (painter.current = new Painter(c));
    // a busy page hands over several sightings at once: only the last one is still true
    const io = new IntersectionObserver((es) => p.show(es[es.length - 1].isIntersecting), { threshold: 0.1 });
    io.observe(c);
    // the theme, the mode and the rotating looks all show as attributes of the page
    const mo = new MutationObserver(() => p.recolour());
    mo.observe(document.documentElement, { attributes: true, attributeFilter: ['class', 'style', 'data-skin', 'data-themes'] });
    return () => {
      io.disconnect();
      mo.disconnect();
      p.close();
      c.remove();
      painter.current = null;
    };
  }, []);
  const { w, h, plan, spots, spread, upto, reach } = scene;
  useEffect(() => { painter.current?.set({ ...scene, moves }); }, [w, h, plan, spots, spread, upto, reach, moves]); // eslint-disable-line react-hooks/exhaustive-deps
  const [x, y] = at ?? [null, null];
  useEffect(() => { painter.current?.lift(x === null || y === null ? null : [x, y], held); }, [x, y, held]);
  return <div ref={host} className="glow" aria-hidden="true" />;
}

// ── the map, and the lens ───────────────────────────────────────────────

export function HeatMap({ w, h, plan, spots, spread, to, upto, reach, start, pitch, mark, on, onNear, card, view, label, said, read, less, more, half, note }: {
  w: number; h: number; plan: Plan;
  /** In metres, in the order they happened: that is how they arrive. */
  spots: readonly Spot[];
  spread: number;
  /** Metres on the pitch to pixels on this drawing. */
  to: To;
  /** Only the first so many (a season replayed). */
  upto?: number | null;
  /** How far the lens sees, in metres. */
  reach: number;
  /** Where the arrow keys first put it, in metres: the hottest spot. */
  start: { x: number; y: number };
  pitch: ReactNode;
  /** How a point is drawn when the lens finds it. */
  mark: (i: number) => { r: number; solid: boolean };
  /** Points another chart is asking about. */
  on?: (i: number) => boolean;
  /** The point nearest the middle of the lens, for the other charts. */
  onNear?: (i: number | null) => void;
  /** What a point's own card says. With it, pressing holds the lens still. */
  card?: (i: number) => ReactNode;
  /** Drawn like this instead of flat. `to` and `pitch` are then not used. */
  view?: View;
  label: string;
  /** Under the map: where it is hottest, until the lens has something to say. */
  said: string;
  read: (found: number[]) => string;
  less: string; more: string;
  /** What the firmer line holds half of, for the key. */
  half: string;
  note?: ReactNode;
}) {
  const [at, setAt] = useState<[number, number] | null>(null);
  const [held, setHeld] = useState(false);
  /** Whose card is up, while the lens is held. */
  const [pick, setPick] = useState<number | null>(null);
  const svg = useRef<SVGSVGElement>(null);
  const n = upto ?? spots.length;
  const o = to(0, 0);
  const ix = to(1, 0);
  const iy = to(0, 1);
  const R = reach * Math.hypot(ix[0] - o[0], ix[1] - o[1]);
  const put = view?.to ?? to;
  const eye = at && view ? view.back(at[0], at[1]) : null;
  const found = useMemo(() => {
    if (!at) return [];
    if (view) return within(spots, view.back(at[0], at[1]), reach, n);
    const det = (ix[0] - o[0]) * (iy[1] - o[1]) - (iy[0] - o[0]) * (ix[1] - o[1]);
    const [dx, dy] = [at[0] - o[0], at[1] - o[1]];
    return within(spots, { x: (dx * (iy[1] - o[1]) - dy * (iy[0] - o[0])) / det, y: ((ix[0] - o[0]) * dy - (ix[1] - o[1]) * dx) / det }, reach, n);
  }, [at, spots, reach, n, w, h, view]); // eslint-disable-line react-hooks/exhaustive-deps
  const near = (held ? pick : null) ?? found[0] ?? null;
  const tell = useRef(onNear);
  tell.current = onNear;
  useEffect(() => { tell.current?.(near); }, [near]);
  // a lens over nothing has nothing to hold: another player's map, or a season wound back
  useEffect(() => { if (held && !found.length) setHeld(false); }, [held, found]);
  const place = (e: React.PointerEvent | React.MouseEvent): [number, number] => {
    const b = svg.current!.getBoundingClientRect();
    return [e.clientX - b.left, e.clientY - b.top];
  };
  /** Which of those inside the lens is under this place. */
  const under = ([x, y]: [number, number], slack = 16) => {
    let best: number | null = null;
    let d = slack;
    for (const i of found) {
      const p = put(spots[i].x, spots[i].y);
      const q = Math.hypot(p[0] - x, p[1] - y);
      if (q < d) [best, d] = [i, q];
    }
    return best;
  };
  const point = (e: React.PointerEvent) => {
    if (!held) return setAt(place(e));
    if (e.pointerType === 'touch') return;
    const i = under(place(e));
    if (i !== null) setPick(i);
  };
  const letGo = () => { setHeld(false); setPick(null); };
  const press = (e: React.MouseEvent) => {
    if (!card) return;
    const p = place(e);
    if (!held || !at) {
      if (!found.length) return;
      setHeld(true);
      setPick(under(p) ?? found[0]);
      return;
    }
    const i = under(p, 20);
    // on another of them: that one; anywhere else, the lens is let go, and is where the pointer is
    if (i !== null && i !== pick) setPick(i);
    else {
      letGo();
      setAt(p);
    }
  };
  const key = (e: React.KeyboardEvent) => {
    const d = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key];
    if (e.key === 'Escape') {
      if (held) letGo();
      else setAt(null);
    }
    if (card && (e.key === 'Enter' || e.key === ' ')) {
      e.preventDefault();
      if (held) letGo();
      else if (found.length) {
        setHeld(true);
        setPick(found[0]);
      }
    }
    if (!d) return;
    e.preventDefault();
    if (held && found.length) {
      const k = Math.max(0, found.indexOf(pick ?? -1));
      setPick(found[(k + d[0] + d[1] + found.length) % found.length]);
      return;
    }
    const [x, y] = at ? [at[0] + d[0] * R * 0.6, at[1] + d[1] * R * 0.6] : put(start.x, start.y);
    setAt([Math.max(0, Math.min(w, x)), Math.max(0, Math.min(h, y))]);
  };
  const lit = new Set(found);
  const shown = held && card && pick !== null && lit.has(pick) ? pick : null;
  const its = shown === null ? null : put(spots[shown].x, spots[shown].y);
  // the card is about one of them, and the rest are still being chosen from
  const sides: [number, number] | undefined = !at ? undefined : eye ? [put(eye.x - reach, eye.y)[0], put(eye.x + reach, eye.y)[0]] : [at[0] - R, at[0] + R];
  return (
    <figure className={`heatmap${held ? ' held' : ''}${view ? ' stood' : ''}`} style={view && { '--heat-grad': view.key } as React.CSSProperties}>
      <div className="heat-plot" style={{ width: w, height: h }}>
        {!view && <Glow scene={{ w, h, plan, spots, spread, to, upto: n, reach: R }} at={at} held={held} />}
        <svg ref={svg} width={w} height={h} role="application" tabIndex={0} aria-label={`${label} ${said} The arrow keys move a lens over it, and the line below reads what is inside.${card ? ' Enter holds it there: the arrow keys then go from one to the next, and Escape lets go.' : ''}`}
          onPointerMove={point} onPointerDown={point} onClick={press}
          onPointerLeave={(e) => { if (e.pointerType !== 'touch' && !held) setAt(null); }} onKeyDown={key} onBlur={() => { letGo(); setAt(null); }}>
          {view ? view.scene : pitch}
          <g className="lens-marks" aria-hidden="true">
            {spots.slice(0, n).map((s, i) => {
              const p = put(s.x, s.y);
              const m = mark(i);
              return <circle key={i} className={`${m.solid ? 'solid' : ''}${lit.has(i) || on?.(i) ? ' on' : ''}`.trim() || undefined} cx={p[0]} cy={p[1]} r={m.r} />;
            })}
          </g>
          {its && <Raised x={its[0]} y={its[1]} r={mark(shown!).r + 1.5} top />}
          {eye ? <path className="lens" d={view!.ring(eye.x, eye.y, reach)} aria-hidden="true" /> : at && <circle className="lens" cx={at[0]} cy={at[1]} r={R} aria-hidden="true" />}
        </svg>
        {its && <Tip x={its[0]} y={its[1]} w={w} off={sides}>{card!(shown!)}</Tip>}
      </div>
      <p className="heat-read" aria-live="polite">{at ? read(found) : said}{card && at && !held && found.length > 0 && <span className="muted heat-hold"> Press to hold it there.</span>}{held && <span className="muted heat-hold"> Held: point at any of them. Press the map to let go.</span>}</p>
      <figcaption className="heat-foot">
        <span className="heat-keys">
          <span className="heat-key"><span>{less}</span><i aria-hidden="true" /><span>{more}</span></span>
          <span className="heat-key heat-half"><b aria-hidden="true" /><span>{half}</span></span>
        </span>
        {note && <span className="hint">{note}</span>}
      </figcaption>
    </figure>
  );
}

/** Dots or heat, kept for the next player too. */
export type Look = 'dots' | 'heat';
export function useLook(id: string): [Look, (l: Look) => void] {
  const key = `inchstone-look-${id}`;
  const [look, set] = useState<Look>(() => {
    try { return localStorage.getItem(key) === 'heat' ? 'heat' : 'dots'; } catch { return 'dots'; }
  });
  return [look, (l) => {
    set(l);
    try { localStorage.setItem(key, l); } catch { /* storage blocked: it holds until the player is closed */ }
  }];
}
export function LookSwitch({ look, set, dots = 'Dots', label = 'Draw it as' }: { look: Look; set: (l: Look) => void; dots?: string; label?: string }) {
  return <Segmented label={label} value={look} onChange={set} options={[{ value: 'dots', label: dots }, { value: 'heat', label: 'Heat' }]} />;
}
