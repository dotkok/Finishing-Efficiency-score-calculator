/**
 * A pitch that folds up into a stand.
 *
 * Seven rows of people, each with a score from 0 to 10. Lying flat it is a
 * chart seen from above. Folded, each row is a step, and each person a seat in
 * the pile at their score, so a pile's height is how many people score that.
 * Choose one: a post stands at their score, and everyone they beat turns colour.
 *
 * Knows nothing about football: rows, scores and colours come from outside.
 * Sideways is always the score. While anything moves it draws quick frames;
 * once still it adds up 72 slightly different ones into a soft picture and
 * then draws nothing at all until it is touched again.
 */
import { AlwaysDepth, BoxGeometry, BufferAttribute, BufferGeometry, Camera, CatmullRomCurve3, CanvasTexture, Color, CustomBlending, DataTexture, DepthTexture, DoubleSide, HalfFloatType, InstancedBufferAttribute, InstancedBufferGeometry, LessEqualCompare, LinearFilter, Matrix4, Mesh, NoBlending, OneMinusSrcAlphaFactor, PlaneGeometry, RedFormat, RGBAFormat, Scene, ShaderMaterial, SrcAlphaFactor, UnsignedIntType, Vector2, Vector3, Vector4, WebGLRenderer, WebGLRenderTarget, } from 'three';
import type { IUniform, Material, Texture } from 'three';
import * as G from './shaders.ts';
const ROWS = 7, HALF = 5.55, THICK = 0.16, SEAT = 0.094, DEEP = 4, POST = 0.13, BOARD = 104, ROOM = 128;
const RISE = SEAT * 1.06; // one level of a pile
const postTop = (score: number) => 0.10 + score * 0.138;
const TAN = 0.15; // a long lens: near things only a little bigger than far ones
const RESTS = 72;
export interface Colours {
  paper: string;
  plate: string;
  print: string;
  quiet: string;
  hot: string;
  ink: string;
  band: string;
  stripe: string;
  dark: boolean;
}
export interface Insets {
  l: number;
  r: number;
  t: number;
  b: number;
}
export interface Want {
  up: boolean;
  who: number | null; /** Rows from the front step to the back. */
  order: readonly number[];
  row: number | null;
  turn: number;
  tip: number;
  insets: Insets;
}
export interface Spot {
  x: number;
  y: number;
}
export type Stand = ReturnType<typeof stand>;
interface Eased {
  v: number;
  to: number;
  s: number;
  pace: number;
}
const eased = (v: number, pace: number): Eased => ({ v, to: v, s: 0, pace });
/** Follows its target and can be sent elsewhere at any moment without a jolt. */
function go(e: Eased, dt: number): boolean {
  const o = 2 / e.pace, x = o * dt, k = 1 / (1 + x + 0.48 * x * x + 0.235 * x * x * x);
  const c = e.v - e.to, t = (e.s + o * c) * dt;
  e.s = (e.s - o * t) * k;
  e.v = e.to + (c + t) * k;
  if (Math.abs(e.v - e.to) < 4e-4 && Math.abs(e.s) < 6e-3) {
    e.v = e.to;
    e.s = 0;
    return false;
  }
  return true;
}
const luck = (i: number) => { const s = Math.sin(i * 127.1 + 11.7) * 43758.5453; return s - Math.floor(s); };
/**
 * How far a step goes on past the scores, in points of a score: the name is written on the left end and the count on the right.
 * The crowd of the step in front stands over whatever is past a score of 0, so the longest name has to end before it, in any order.
 */
export const ends = (narrow = false) => (narrow ? { less: 2.4, more: 1.5 } : { less: 1.3, more: 2.15 });
/** The part of a step between its two ends, and how far into it a score of 0 is. */
export const [MIDDLE, ZERO] = [HALF * 2, HALF - 5];
export type People = readonly (readonly (number | null)[])[];
export function stand(canvas: HTMLCanvasElement, first: { people: People; out: readonly boolean[] }, colours: Colours, paint: (c: CanvasRenderingContext2D, w: number, h: number) => void, opts: {
  still?: boolean; /** A narrow screen: deeper, higher steps, so what is written on them can be read. */
  narrow?: boolean; /** What is written on the front of a step. `at` is where the mark is just now. */
  write: (c: CanvasRenderingContext2D, row: number, w: number, h: number, at: number, on: boolean) => void;
}) {
  const D = opts.narrow ? 1.42 : 1.12, STEP = opts.narrow ? 0.76 : 0.56, SIT = opts.narrow ? 0.62 : 0.4, { less: LESS, more: MORE } = ends(opts.narrow), SEEN = 4.2;
  // SIT: how far the first seat is from the step behind it
  const gl = new WebGLRenderer({ canvas, antialias: false, alpha: false, powerPreference: 'high-performance', stencil: false });
  gl.autoClear = false;
  gl.info.autoReset = false;
  const scene = new Scene(), lens = new Camera();
  let W = 1, H = 1, ratio = 1, slow = opts.narrow ? 0.7 : 1;

  // ---- the lights: each has a picture of what it can see
  const shade = (n: number) => {
    const t = new WebGLRenderTarget(n, n, { format: RedFormat, depthBuffer: true });
    t.depthTexture = new DepthTexture(n, n, UnsignedIntType);
    t.depthTexture.compareFunction = LessEqualCompare;
    t.depthTexture.minFilter = t.depthTexture.magFilter = LinearFilter;
    return t;
  };
  const MAP = 2048, sunMap = shade(MAP), skyMap = shade(1024);
  const sunAt = new Vector3(-0.52, 1, 0.74).normalize();
  const U = {
    uSun: { value: new Matrix4() }, uSky: { value: new Matrix4() }, uSunDir: { value: sunAt.clone() }, uSkyDir: { value: new Vector3(0, 1, 0) },
    uSunMap: { value: sunMap.depthTexture as Texture | null }, uSkyMap: { value: skyMap.depthTexture as Texture | null }, uRest: { value: 0 }, uTexel: { value: 1 / MAP },
    uSunTint: { value: new Vector3() }, uSkyTint: { value: new Vector3() }, uView: { value: new Matrix4() }, uEye: { value: new Vector3() },
    uRow: { value: Array.from({ length: ROWS }, () => new Vector2()) }, uMark: { value: Array.from({ length: ROWS }, () => new Vector4()) }, uTone: { value: Array.from({ length: ROWS }, () => new Vector2(1, 0)) },
    uFold: { value: 0 }, uSize: { value: SEAT }, uFlatSize: { value: 0.056 }, uWho: { value: -1 },
    uQuiet: { value: new Color() }, uHot: { value: new Color() }, uInk: { value: new Color() }, uPlate: { value: new Color() }, uPrint: { value: new Color() }, uPainted: { value: 1 }, uRiser: { value: 0.5 },
  } satisfies Record<string, IUniform>;
  const pairs: {
    mesh: Mesh;
    lit: Material;
    dark: Material;
  }[] = [];
  const add = (geo: BufferGeometry, vertexShader: string, fragmentShader: string, own: Record<string, IUniform> = {}, both = false) => {
    const uniforms = { ...U, ...own }, side = both ? DoubleSide : undefined;
    const lit = new ShaderMaterial({ vertexShader, fragmentShader, uniforms, ...(side !== undefined && { side }) });
    const dark = new ShaderMaterial({ vertexShader, fragmentShader: G.DEPTH_F, uniforms, colorWrite: false, ...(side !== undefined && { side }) });
    const mesh = new Mesh(geo, lit);
    mesh.frustumCulled = false;
    scene.add(mesh);
    pairs.push({ mesh, lit, dark });
    return { mesh, uniforms };
  };

  // ---- the people: where each lies on the pitch, and which seat is theirs
  const box = new BoxGeometry(1, 1, 1), crowd = new InstancedBufferGeometry();
  crowd.index = box.index;
  crowd.setAttribute('position', box.getAttribute('position'));
  crowd.setAttribute('normal', box.getAttribute('normal'));
  const high = Array.from({ length: ROWS }, () => new Uint8Array(100));
  let people = first.people, taken: Int32Array[] = [], spots: Float32Array[] = [];
  /** `out`: left out of a selection. They sit at the top of their pile, and fade. */
  function fill(next: People, out: readonly boolean[]) {
    people = next;
    taken = [];
    spots = people.map(() => new Float32Array(ROWS * 4).fill(NaN));
    high.forEach((h) => h.fill(0));
    const flat: number[] = [], seat: number[] = [], who: number[] = [];
    for (let r = 0; r < ROWS; r++) {
      const piles: number[][] = Array.from({ length: 100 }, () => []);
      people.forEach((p, i) => { const v = p[r]; if (v != null)
        piles[Math.min(99, Math.floor(v * 10))].push(i); });
      piles.forEach((pile) => pile.sort((i, j) => Number(out[i]) - Number(out[j])));
      const most = Math.max(1, ...piles.map((x) => x.length)), here = new Int32Array(100 * ROOM).fill(-1);
      piles.forEach((pile, b) => { high[r][b] = Math.ceil(pile.length / DEEP); });
      piles.forEach((pile, b) => {
        let near = 0, n = 0;
        for (let k = -4; k <= 4; k++)
          if (piles[b + k]) {
            near += piles[b + k].length / DEEP;
            n++;
          }
        near /= n;
        const wide = Math.pow(piles.slice(Math.max(0, b - 2), b + 3).reduce((t, x) => t + x.length, 0) / 5 / most, 0.55);
        pile.forEach((i, k) => {
          const level = Math.floor(k / DEEP), back = k % DEEP, v = people[i][r]!, l = luck(i * 7 + r);
          const x = (b + 0.5) / 10, z = -D / 2 + SIT + back * SEAT * 1.06, across = (((k + 0.5) / pile.length + l * 0.35) % 1 - 0.5) * wide * (D - (opts.narrow ? 0.6 : 0.2)) + (opts.narrow ? 0.2 : 0);
          if (k < ROOM) here[b * ROOM + k] = i;
          flat.push(v, across, out[i] ? 1 : 0);
          who.push(r, v, i, l);
          seat.push(x, level, z, Math.max(0.4, Math.min(1, 1.02 - 0.085 * Math.max(0, near - level) - (back < DEEP - 1 ? 0.05 : 0) - (level === 0 ? 0.06 : 0))));
          spots[i].set([v, across, level, z], r * 4);
        });
      });
      taken.push(here);
    }
    crowd.dispose();                              // another number of people needs room of another size
    crowd.setAttribute('aFlat', new InstancedBufferAttribute(new Float32Array(flat), 3));
    crowd.setAttribute('aSeat', new InstancedBufferAttribute(new Float32Array(seat), 4));
    crowd.setAttribute('aWho', new InstancedBufferAttribute(new Float32Array(who), 4));
    crowd.instanceCount = who.length / 4;
  }
  fill(first.people, first.out);
  add(crowd, G.CROWD_V, G.CROWD_F);

  // ---- the pitch, painted once and cut into seven steps
  const sheet = document.createElement('canvas');
  sheet.width = 2048;
  sheet.height = Math.round(2048 * (ROWS * D) / (HALF * 2));
  const brush = sheet.getContext('2d')!;
  brush.fillStyle = '#000';
  brush.fillRect(0, 0, sheet.width, sheet.height);
  brush.globalCompositeOperation = 'lighter';
  brush.scale(sheet.width / (HALF * 2), sheet.width / (HALF * 2));
  paint(brush, HALF * 2, ROWS * D);
  const painted = new CanvasTexture(sheet);
  painted.anisotropy = Math.min(8, gl.capabilities.getMaxAnisotropy());
  const boards = document.createElement('canvas');
  boards.width = 2048;
  boards.height = BOARD * ROWS;
  const pen = boards.getContext('2d')!;
  pen.fillRect(0, 0, 2048, BOARD * ROWS);
  const lettered = new CanvasTexture(boards);
  lettered.anisotropy = 4;
  lettered.generateMipmaps = false;
  lettered.minFilter = LinearFilter;
  const none = new DataTexture(new Uint8Array(4), 1, 1);
  none.needsUpdate = true;
  const card = (slice: number, colour: IUniform, round: number, gloss: number, back: number) => {
    const uFrom = { value: new Vector3() }, uTo = { value: new Vector3() };
    const { mesh } = add(box, G.CARD_V, G.CARD_F, { uFrom, uTo, uColour: colour, uPaint: { value: slice < 0 ? none : painted }, uBoards: { value: slice < 0 ? none : lettered }, uRowNo: { value: slice }, uHalf: { value: new Vector3(HALF, MORE, LESS) }, uSlice: { value: slice < 0 ? new Vector4() : new Vector4(slice / ROWS, 1 / ROWS, 0, 1) }, uGloss: { value: gloss }, uRound: { value: round }, uBack: { value: back } });
    return { from: uFrom.value, to: uTo.value, mesh };
  };
  const uPaper = { value: new Color() }, uPost = { value: new Color() };
  const floor = card(-1, uPaper, 0.0001, 0, 0);
  floor.from.set(-60, -THICK - 0.2, -60);
  floor.to.set(60, -THICK, 60);
  const steps = Array.from({ length: ROWS }, (_, r) => card(r, U.uPlate, 0.02, 0, 1));
  const posts = Array.from({ length: ROWS }, () => card(-1, uPost, 0.03, 0.22, 0));

  // ---- the scarf
  const LONG = 132, bandGeo = new BufferGeometry(), bp = new Float32Array((LONG + 1) * 6), bn = new Float32Array((LONG + 1) * 6), buv: number[] = [], ba: number[] = [], bi: number[] = [];
  for (let i = 0; i <= LONG; i++) {
    buv.push(0, 0, 0, 1);
    ba.push(i / LONG, i / LONG);
    if (i < LONG)
      bi.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 1, i * 2 + 3, i * 2 + 2);
  }
  bandGeo.setAttribute('position', new BufferAttribute(bp, 3));
  bandGeo.setAttribute('aN', new BufferAttribute(bn, 3));
  bandGeo.setAttribute('uv', new BufferAttribute(new Float32Array(buv), 2));
  bandGeo.setAttribute('aAlong', new BufferAttribute(new Float32Array(ba), 1));
  bandGeo.setIndex(bi);
  const uBand = { value: new Color() }, uStripe = { value: new Color() };
  const band = add(bandGeo, G.BAND_V, G.BAND_F, { uColour: uBand, uStripe }, true);

  // ---- the pictures: a quick one, and the one that builds up
  let quick = new WebGLRenderTarget(1, 1), one = quick, sum = quick;
  const flatScene = new Scene(), quad = new Mesh(new PlaneGeometry(2, 2));
  quad.frustumCulled = false;
  flatScene.add(quad);
  const copy = new ShaderMaterial({ vertexShader: G.FULL_V, fragmentShader: G.COPY_F, uniforms: { uMap: { value: null }, uPart: { value: 1 } }, transparent: true, depthTest: false, depthFunc: AlwaysDepth, depthWrite: false, blending: CustomBlending, blendSrc: SrcAlphaFactor, blendDst: OneMinusSrcAlphaFactor });
  const show = new ShaderMaterial({ vertexShader: G.FULL_V, fragmentShader: G.SHOW_F, uniforms: { uMap: { value: null } }, depthTest: false, depthWrite: false, blending: NoBlending });
  const blit = (from: Texture, mat: ShaderMaterial, to: WebGLRenderTarget | null) => { quad.material = mat; mat.uniforms.uMap.value = from; gl.setRenderTarget(to); gl.render(flatScene, lens); };
  function resize(w: number, h: number, dpr: number) {
    if (w === W && h === H && dpr === ratio)
      return;
    W = w;
    H = h;
    ratio = dpr;
    gl.setPixelRatio(1);
    gl.setSize(Math.round(w * dpr), Math.round(h * dpr), false);
    quick.dispose();
    one.dispose();
    sum.dispose();
    const pw = Math.round(w * dpr), ph = Math.round(h * dpr);
    quick = new WebGLRenderTarget(Math.round(pw * slow), Math.round(ph * slow), { type: HalfFloatType, format: RGBAFormat });
    one = new WebGLRenderTarget(pw, ph, { type: HalfFloatType, format: RGBAFormat });
    sum = new WebGLRenderTarget(pw, ph, { type: HalfFloatType, format: RGBAFormat, depthBuffer: false });
    cut = true;
    aim();
    wake();
  }

  // ---- where everything is, and where it is going
  const fold = eased(0, 0.40), yaw = eased(0, 0.40), tip = eased(Math.PI / 2, 0.40), far = eased(3.6, 0.40), at = [0, 1, 2].map(() => eased(0, 0.40)), ins = [0, 1, 2, 3].map(() => eased(0, 0.40));
  const slot = Array.from({ length: ROWS }, (_, r) => eased(r, 0.34)), mark = Array.from({ length: ROWS }, () => eased(5, 0.27)), on = Array.from({ length: ROWS }, () => eased(0, 0.27)), fade = Array.from({ length: ROWS }, () => eased(0, 0.24));
  const tall = Array.from({ length: ROWS }, () => eased(0, 0.27)), paintOn = eased(1, 0.3), wide = eased(0, 0.22);
  const all = [fold, yaw, tip, far, ...at, ...ins, ...slot, ...mark, ...on, ...fade, ...tall, paintOn, wide];
  let want: Want = { up: false, who: null, order: [0, 1, 2, 3, 4, 5, 6], row: null, turn: 0, tip: 0, insets: { l: 0, r: 0, t: 0, b: 0 } };
  const d = new Vector3(), rt = new Vector3(), up = new Vector3(), eye = new Vector3(), tgt = new Vector3(), v3 = new Vector3();
  const basis = (y: number, e: number) => { d.set(Math.sin(y) * Math.cos(e), Math.sin(e), Math.cos(y) * Math.cos(e)); rt.set(Math.cos(y), 0, -Math.sin(y)); up.crossVectors(d, rt); };
  /** The nearest the camera may stand with every point inside the frame. */
  function fit(pts: Vector3[], y: number, e: number, i: Insets) {
    basis(y, e);
    const ih = Math.max(40, H - i.t - i.b), iw = Math.max(40, W - i.l - i.r), ty = TAN, tx = TAN * iw / ih, c = new Vector3();
    let far_ = 10;
    for (let n = 0; n < 14; n++) {
      far_ = 0;
      for (const p of pts) {
        v3.copy(p).sub(c);
        const z = v3.dot(d);
        far_ = Math.max(far_, Math.abs(v3.dot(rt)) / tx + z, Math.abs(v3.dot(up)) / ty + z);
      }
      let x0 = 9, x1 = -9, y0 = 9, y1 = -9;
      for (const p of pts) {
        v3.copy(p).sub(c);
        const z = far_ - v3.dot(d), a = v3.dot(rt) / z, b = v3.dot(up) / z;
        x0 = Math.min(x0, a);
        x1 = Math.max(x1, a);
        y0 = Math.min(y0, b);
        y1 = Math.max(y1, b);
      }
      c.addScaledVector(rt, (x0 + x1) / 2 * far_).addScaledVector(up, (y0 + y1) / 2 * far_);
    }
    return { c, far: far_ };
  }
  function aim() {
    const f = want.up ? 1 : 0, pts: Vector3[] = [], w = want.who;
    const near = want.row === null || w === null ? null : people[w][want.row] ?? 5, x0 = near === null ? 0 : Math.max(-0.2, Math.min(near - (opts.narrow ? 2 : 2.3), 10.6 - SEEN)), x1 = near === null ? 10 : x0 + SEEN;
    for (let r = 0; r < ROWS; r++) {
      const s = want.order.indexOf(r);
      if (want.row !== null && want.row !== r)
        continue;
      const y = s * STEP * f, z = (3 - s) * D;
      for (const x of want.row === null ? [-HALF - LESS * f, HALF + MORE * f] : [x0 - 5, x1 - 5])
        pts.push(new Vector3(x, y, z - D / 2), new Vector3(x, y - f * (want.row !== null ? 0.05 : s === 0 ? STEP : 0), z + D / 2));
      if (f) {
        high[r].forEach((h, b) => { if (h && b / 10 >= x0 && b / 10 <= x1)
          pts.push(new Vector3((b + 0.5) / 10 - 5, y + h * RISE, z - 0.2)); });
        const v = w === null ? null : people[w][r];
        if (v != null)
          pts.push(new Vector3(v - 5, y + postTop(v) + 0.1, z + D / 2 - 0.16));
      }
    }
    yaw.to = f * (want.row === null ? (opts.narrow ? -0.13 : -0.19) : -0.12) + want.turn * f;
    tip.to = f ? (want.row === null ? (opts.narrow ? 0.58 : 0.6) : 0.33) + want.tip : Math.PI / 2;
    const g = fit(pts, yaw.to, tip.to, want.insets);
    at[0].to = g.c.x;
    at[1].to = g.c.y;
    at[2].to = g.c.z;
    far.to = Math.log(g.far);
    [want.insets.l, want.insets.r, want.insets.t, want.insets.b].forEach((v, k) => { ins[k].to = v; });
    fold.to = f;
    paintOn.to = want.order.every((r, k) => r === k) ? 1 : 0;
    for (let r = 0; r < ROWS; r++) {
      const v = w === null ? null : people[w][r];
      slot[r].to = want.order.indexOf(r);
      on[r].to = v == null ? 0 : 1;
      tall[r].to = v == null ? 0 : v;
      if (v != null) {
        if (on[r].v < 0.01) {
          mark[r].v = f && fold.v > 0.5 ? 0 : v;
          mark[r].s = 0;
        }
        mark[r].to = v;
      }
      fade[r].to = want.row === null || want.row === r ? 0 : 0.78;
    }
    U.uWho.value = w ?? -1;
  }
  function set(next: Want, jump = false) { want = next; aim(); if (jump || opts.still) {
    cut = true;
    all.forEach((e) => { e.v = e.to; e.s = 0; });
  } wake(); }

  // ---- one frame
  const P = new Matrix4(), V = new Matrix4(), lightP = new Matrix4(), lightV = new Matrix4(), RADIUS = 7.4, mid = new Vector3(0, 0.9, 0);
  let tanX = 1, tanY = 1, cx = 0, cy = 0;
  function look(jx = 0, jy = 0) {
    basis(yaw.v, tip.v);
    tgt.set(at[0].v, at[1].v, at[2].v);
    const f = Math.exp(far.v);
    eye.copy(tgt).addScaledVector(d, f);
    const [l, r, t, b] = ins.map((e) => e.v), ih = Math.max(40, H - t - b);
    tanY = TAN * H / ih;
    tanX = tanY * W / H;
    cx = ((l + (W - l - r) / 2) / W) * 2 - 1;
    cy = 1 - ((t + ih / 2) / H) * 2;
    const n = Math.max(1, f - 14), q = f + 40;
    P.set(1 / tanX, 0, -(cx + jx), 0, 0, 1 / tanY, -(cy + jy), 0, 0, 0, -(q + n) / (q - n), -2 * q * n / (q - n), 0, 0, -1, 0);
    V.set(rt.x, rt.y, rt.z, -rt.dot(eye), up.x, up.y, up.z, -up.dot(eye), d.x, d.y, d.z, -d.dot(eye), 0, 0, 0, 1);
    U.uView.value.multiplyMatrices(P, V);
    U.uEye.value.copy(eye);
  }
  function from(dir: Vector3, out: Matrix4) {
    const side = v3.set(0, 0, 1).cross(dir).normalize().clone(), top = new Vector3().crossVectors(dir, side), e = mid.clone().addScaledVector(dir, 12);
    lightP.set(1 / RADIUS, 0, 0, 0, 0, 1 / RADIUS, 0, 0, 0, 0, -2 / 23, -1, 0, 0, 0, 1);
    lightV.set(side.x, side.y, side.z, -side.dot(e), top.x, top.y, top.z, -top.dot(e), dir.x, dir.y, dir.z, -dir.dot(e), 0, 0, 0, 1);
    return out.multiplyMatrices(lightP, lightV);
  }
  function shadow(dir: Vector3, out: Matrix4, map: WebGLRenderTarget, sample: 'uSunMap' | 'uSkyMap') {
    from(dir, out);
    U.uView.value.copy(out);
    for (const p of pairs)
      p.mesh.material = p.dark;
    floor.mesh.visible = false;
    U[sample].value = null;
    gl.setRenderTarget(map);
    gl.clear(true, true, false);
    gl.render(scene, lens);
    U[sample].value = map.depthTexture;
    for (const p of pairs)
      p.mesh.material = p.lit;
    floor.mesh.visible = true;
  }
  const rowAt = (r: number) => ({ y: slot[r].v * STEP * fold.v, z: (3 - slot[r].v) * D });
  const N0 = new Vector3(0, D, STEP).normalize(), T = new Vector3(), S = new Vector3(), Q = new Vector3(), B = new Vector3();
  const written = Array(ROWS).fill(''), way = new Float32Array((LONG + 1) * 3), lift = new Float32Array(LONG + 1);
  function arrange() {
    const base = THICK + (STEP - THICK) * fold.v;
    floor.from.y = -base - 0.2;
    floor.to.y = -base;
    U.uRiser.value = STEP;
    let wrote = false;
    U.uFold.value = fold.v;
    U.uPainted.value = paintOn.v;
    // the count on each step goes along with the mark. Sending the lettering to the graphics chip is the dearest thing here, so while it rolls, every third frame will do
    const hold = turnNo % 3 !== 0 && mark.some((e) => e.v !== e.to);
    if (fold.v > 0.02 && !hold)
      for (let r = 0; r < ROWS; r++) {
        const say = want.who + ' ' + (on[r].to > 0 ? mark[r].v.toFixed(2) + (mark[r].v === mark[r].to ? '.' : '') : 'x');
        if (say === written[r])
          continue;
        written[r] = say;
        wrote = true;
        pen.save();
        pen.fillStyle = '#000';
        pen.fillRect(0, r * BOARD, boards.width, BOARD);
        pen.beginPath();
        pen.rect(0, r * BOARD, boards.width, BOARD);
        pen.clip();
        pen.translate(0, r * BOARD);
        opts.write(pen, r, boards.width, BOARD, mark[r].v, on[r].to > 0);
        pen.restore();
      }
    if (wrote)
      lettered.needsUpdate = true;
    const pts: {
      s: number;
      p: Vector3;
    }[] = [];
    for (let r = 0; r < ROWS; r++) {
      const { y, z } = rowAt(r), gap = 0.011;
      U.uRow.value[r].set(y, z);
      steps[r].from.set(-HALF - LESS * fold.v, -base, z - D / 2 + gap);
      steps[r].to.set(HALF + MORE * fold.v, y, z + D / 2 - gap);
      U.uMark.value[r].set(mark[r].v, on[r].v, Math.min(0.34, Math.abs(mark[r].s) * 0.05) * fold.v, 0);
      U.uTone.value[r].set(1, fade[r].v);
      const h = (0.03 + (postTop(tall[r].v) - 0.03) * fold.v) * on[r].v * (1 - fade[r].v / 0.78), x = mark[r].v - 5, zz = z + (D / 2 - 0.16) * fold.v + (1 - fold.v) * (want.who === null ? 0 : (spots[want.who][r * 4 + 1] || 0)), half = POST / 2;
      posts[r].mesh.visible = h > 0.004;
      posts[r].from.set(x - half, y, zz - half);
      posts[r].to.set(x + half, y + h, zz + half);
      if (on[r].to > 0)
        pts.push({ s: slot[r].v, p: new Vector3(x, y + h + 0.012 + 0.07 * (1 - fold.v), zz) });
    }
    const shows = pts.length > 1 && wide.v > 0.02;
    band.mesh.visible = shows;
    if (!shows)
      return;
    pts.sort((a, b) => a.s - b.s);
    const curve = new CatmullRomCurve3(pts.map((p) => p.p), false, 'centripetal'), n = pts.length - 1, broad = wide.v * (0.022 + 0.05 * fold.v);
    for (let i = 0; i <= LONG; i++) {
      const u = i / LONG, k = (u * n) % 1;
      curve.getPoint(u, Q);
      Q.y -= Math.sin(Math.PI * k) * 0.13 * fold.v;
      way[i * 3] = Q.x;
      way[i * 3 + 1] = Q.y;
      way[i * 3 + 2] = Q.z;
      lift[i] = 0;
      for (let r = 0; r < ROWS; r++) {
        const { y, z } = rowAt(r), dz = Q.z - (z - D / 2 + SIT + 0.15);
        if (Math.abs(dz) > 0.34)
          continue;
        const b = Math.floor((Q.x + 5) * 10);
        let h = 0;
        for (let m = -2; m <= 2; m++)
          h = Math.max(h, high[r][b + m] ?? 0);
        lift[i] = Math.max(lift[i], (y + h * RISE + 0.09 - Q.y) * fold.v);
      }
    }
    for (let i = 0; i <= LONG; i++) {
      let m = 0;
      for (let j = Math.max(0, i - 26); j <= Math.min(LONG, i + 26); j++) {
        const e = (i - j) / 11;
        m = Math.max(m, lift[j] * Math.exp(-e * e));
      }
      const u = i / LONG * n, ends = Math.min(1, Math.min(u % 1, 1 - (u % 1)) * 5);
      way[i * 3 + 1] += m * ends * (2 - ends);
    }
    for (let k = 0; k < 3; k++) {
      let was = way[1];
      for (let i = 1; i < LONG; i++) {
        const u = (i / LONG * n) % 1, ends = Math.min(1, Math.min(u, 1 - u) * 7), now = way[i * 3 + 1];
        way[i * 3 + 1] = now + ((was + now + way[i * 3 + 4]) / 3 - now) * ends;
        was = now;
      }
    }
    for (let i = 0; i <= LONG; i++) {
      const p = Math.max(0, i - 1) * 3, q = Math.min(LONG, i + 1) * 3;
      T.set(way[q] - way[p], way[q + 1] - way[p + 1], way[q + 2] - way[p + 2]).normalize();
      Q.set(way[i * 3], way[i * 3 + 1], way[i * 3 + 2]);
      S.crossVectors(N0, T).normalize();
      B.crossVectors(T, S).normalize();
      bp.set([Q.x - S.x * broad, Q.y - S.y * broad, Q.z - S.z * broad, Q.x + S.x * broad, Q.y + S.y * broad, Q.z + S.z * broad], i * 6);
      bn.set([B.x, B.y, B.z, B.x, B.y, B.z], i * 6);
    }
    bandGeo.attributes.position.needsUpdate = true;
    bandGeo.attributes.aN.needsUpdate = true;
  }
  let asked = 0, last = 0, done = 0, fresh = true, cut = true, turnNo = 0, warm = false, cost: number[] = [], told = () => { }, soon = true, spent = { quick: 0, rest: 0 };
  const paper = new Color();
  function draw(to: WebGLRenderTarget) { gl.setClearColor(paper, 1); gl.setRenderTarget(to); gl.clear(true, true, false); gl.render(scene, lens); }
  function rest(n: number) {
    // a different place in the sun, a different piece of sky and a different fraction of a pixel each time
    const a = (n * 0.754877666) % 1, b = (n * 0.569840296) % 1, r = Math.sqrt(a) * 0.115, w = b * 6.28318;
    T.set(sunAt.x + Math.cos(w) * r, sunAt.y, sunAt.z + Math.sin(w) * r).normalize();
    U.uSunDir.value.copy(T);
    shadow(U.uSunDir.value, U.uSun.value, sunMap, 'uSunMap');
    const c = 0.1 + 0.9 * ((n * 0.618033989 + 0.37) % 1), s = Math.sqrt(1 - c * c), q = ((n * 0.754877666 + 0.13) % 1) * 6.28318;
    U.uSkyDir.value.set(Math.cos(q) * s, c, Math.sin(q) * s);
    shadow(U.uSkyDir.value, U.uSky.value, skyMap, 'uSkyMap');
    look((((n * 0.8191725) % 1) - 0.5) * 2 / (W * ratio), (((n * 0.6710436) % 1) - 0.5) * 2 / (H * ratio));
    U.uRest.value = 1;
    draw(one);
    copy.uniforms.uPart.value = 1 / (n + 5);
    blit(one.texture, copy, sum);
  }
  function frame(now: number) {
    asked = 0;
    const gone = last ? now - last : 16;
    last = now;
    let dt = Math.min(0.05, gone / 1000), moving = false;
    gl.info.reset();
    for (let k = 0; k < 2; k++)
      for (const e of all)
        moving = go(e, dt / 2) || moving;
    wide.to = want.who !== null && want.row === null && slot.every((e) => Math.abs(e.v - e.to) < 0.12) ? 1 : 0;
    if (wide.v !== wide.to)
      moving = true;
    if (!warm)
      warmUp();
    if (cut) {
      gl.setRenderTarget(sum);
      gl.clear();
    }
    if (moving || soon) {
      soon = false;
      const t = performance.now();
      arrange();
      U.uRest.value = 0;
      U.uSunDir.value.copy(sunAt);
      shadow(sunAt, U.uSun.value, sunMap, 'uSunMap');
      turnNo++;
      look(((turnNo * 0.7548777) % 1 - 0.5) * 1.6 / (W * ratio), ((turnNo * 0.5698403) % 1 - 0.5) * 1.6 / (H * ratio));
      draw(quick);
      copy.uniforms.uPart.value = done && !cut ? 0.8 : 1;
      cut = false;
      blit(quick.texture, copy, sum);
      blit(sum.texture, show, null);
      look();
      done = 1;
      fresh = true;
      spent.quick = performance.now() - t;
      if (gone < 200)
        cost.push(gone);
      if (cost.length > 24) {
        const mean = cost.sort((a, b) => a - b)[12];
        cost = [];
        if (mean > 34 && slow > 0.8) {
          slow = 0.8;
          quick.setSize(Math.round(W * ratio * slow), Math.round(H * ratio * slow));
        }
      }
      told();
      ask();
      return;
    }
    if (fresh) {
      fresh = false;
      copy.uniforms.uPart.value = 0.75;
      blit(quick.texture, copy, sum);
    }
    const t = performance.now(), many = gone < 20 ? 2 : 1;
    for (let k = 0; k < many && done <= RESTS; k++)
      rest(done++);
    blit(sum.texture, show, null);
    spent.rest = performance.now() - t;
    if (done <= RESTS)
      ask();
    else {
      last = 0;
      told();
    }
  }
  const ask = () => { if (!asked)
    asked = requestAnimationFrame(frame); };
  /** Everything that can be drawn is drawn once out of sight, so the first fold has nothing left to prepare. */
  function warmUp() { warm = true; for (let r = 0; r < ROWS; r++) {
    pen.save();
    pen.translate(0, r * BOARD);
    opts.write(pen, r, boards.width, BOARD, 5, true);
    pen.restore();
  } gl.initTexture(lettered); arrange(); for (const p of pairs)
    p.mesh.visible = true; shadow(sunAt, U.uSun.value, sunMap, 'uSunMap'); shadow(sunAt, U.uSky.value, skyMap, 'uSkyMap'); look(); draw(quick); pen.fillStyle = '#000'; pen.fillRect(0, 0, boards.width, boards.height); written.fill(''); soon = true; }
  function wake() { if (done > 1)
    done = 1; soon = true; cost = []; ask(); }

  // ---- asking it things
  const at2 = (x: number, y: number, z: number): Spot => { const w = new Vector4(x, y, z, 1).applyMatrix4(V).applyMatrix4(P); return { x: (w.x / w.w * 0.5 + 0.5) * W, y: (0.5 - w.y / w.w * 0.5) * H }; };
  function pick(px: number, py: number): {
    row: number;
    who: number | null;
  } | null {
    const a = (px / W * 2 - 1 - cx) * tanX, b = (1 - py / H * 2 - cy) * tanY;
    basis(yaw.v, tip.v);
    const go_ = new Vector3().addScaledVector(rt, a).addScaledVector(up, b).sub(d);
    if (fold.v < 0.5) {
      const t = (0.03 - eye.y) / go_.y, x = eye.x + go_.x * t, z = eye.z + go_.z * t, r = Math.round(3 - z / D);
      if (r < 0 || r >= ROWS || Math.abs(x) > HALF)
        return null;
      let best = 0.13 ** 2, who_: number | null = null;
      spots.forEach((s, i) => { const q = (s[r * 4] - 5 - x) ** 2 + (s[r * 4 + 1] + (3 - r) * D - z) ** 2; if (q < best) {
        best = q;
        who_ = i;
      } });
      return { row: r, who: who_ };
    }
    const rows = [...Array(ROWS).keys()].sort((m, n) => slot[m].v - slot[n].v);
    let step: number | null = null;
    for (const r of rows) {
      const { y, z } = rowAt(r), z1 = z - D / 2 + SIT - 0.05 + DEEP * RISE, t0 = (z1 - eye.z) / go_.z;
      for (let k = 0; k < 24; k++) {
        const t = t0 + (k * DEEP * RISE / 23) / -go_.z, x = eye.x + go_.x * t + 5, yy = eye.y + go_.y * t - y, zz = eye.z + go_.z * t;
        if (x < 0 || x >= 10 || yy < 0)
          break;
        const b_ = Math.floor(x * 10), lv = Math.floor(yy / RISE), back = Math.max(0, Math.min(DEEP - 1, Math.floor((zz - (z - D / 2 + SIT - 0.05)) / RISE))), i = (lv + 1) * DEEP > ROOM ? -1 : taken[r][b_ * ROOM + lv * DEEP + back];
        if (i >= 0)
          return { row: r, who: i };
      }
      const t = (y - eye.y) / go_.y, zf = eye.z + go_.z * t, x = eye.x + go_.x * t;
      if (step === null && x > -HALF - LESS && x < HALF + MORE && zf > z - D / 2 && zf < z + D / 2)
        step = r;
      const tf = (z + D / 2 - eye.z) / go_.z, yf = eye.y + go_.y * tf;
      if (step === null && eye.x + go_.x * tf > -HALF - LESS && eye.x + go_.x * tf < HALF + MORE && yf < y && yf > y - STEP)
        step = r;
      if (step !== null)
        return { row: step, who: null };
    }
    return null;
  }
  function recolour(c: Colours) {
    paper.set(c.paper);
    uPaper.value.set(c.paper);
    U.uPlate.value.set(c.plate);
    U.uPrint.value.set(c.print);
    U.uQuiet.value.set(c.quiet);
    U.uHot.value.set(c.hot);
    U.uInk.value.set(c.ink);
    uPost.value.set(c.ink);
    uBand.value.set(c.band);
    uStripe.value.set(c.stripe);
    const k = c.dark ? 0.62 : 0.56;
    U.uSunTint.value.set(1.03, 1, 0.95).multiplyScalar(k / sunAt.y);
    U.uSkyTint.value.set(0, 0, 0).addScalar(1).addScaledVector(U.uSunTint.value, -sunAt.y);
    cut = true;
    wake();
  }
  recolour(colours);
  return {
    set, resize, pick, recolour, spent, get dpr() { return ratio; }, get quickly() { return slow; }, get settled() { return done > RESTS; }, get moving() { return done < 2; }, get folded() { return fold.v; }, calls: () => gl.info.render.calls,
    each: (f: () => void) => { told = f; },
    /** Where on the screen a post's top is, a step's ends are, and a person's seat is. */
    post: (r: number) => { const p = posts[r]; return at2((p.from.x + p.to.x) / 2, p.to.y, (p.from.z + p.to.z) / 2); },
    /** The left end of a row: the middle of its board when folded, the middle of the row when flat. */
    end: (r: number) => { const { y, z } = rowAt(r), f = fold.v; return at2(-HALF - LESS * f, y - f * STEP / 2, z + f * D / 2 - (1 - f) * (opts.narrow ? 0.45 : 0) * D); },
    /** Above the counts, at the top step's far end. */
    over: () => { const r = slot.reduce((b, e, i) => (e.v > slot[b].v ? i : b), 0), { y, z } = rowAt(r); return at2(HALF + MORE * fold.v * 0.5, y, z - D / 2); },
    board: () => STEP * Math.cos(tip.v) * H / 2 / (tanY * Math.exp(far.v)),
    scale: (x: number) => { const r = slot.reduce((b, e, i) => (e.v < slot[b].v ? i : b), 0), { z } = rowAt(r); return at2(x - 5, -(THICK + (STEP - THICK) * fold.v), z + D / 2); },
    seat: (i: number, r: number) => { const s = spots[i], { y, z } = rowAt(r); if (Number.isNaN(s[r * 4]))
      return null; return fold.v < 0.5 ? at2(s[r * 4] - 5, 0.05, z + s[r * 4 + 1]) : at2(Math.min(9.95, Math.floor(s[r * 4] * 10) / 10 + 0.05) - 5, y + (s[r * 4 + 2] + 0.5) * RISE, z + s[r * 4 + 3]); },
    /** Another crowd in the same stand. `set` has to follow: whoever was chosen may have another number now. */
    fill: (next: People, out: readonly boolean[]) => { fill(next, out); written.fill(''); cut = true; },
    /** What is written on the steps is written again: the page has another typeface. */
    rewrite: () => { written.fill(''); wake(); },
    stop: () => { cancelAnimationFrame(asked); asked = -1; gl.dispose(); gl.forceContextLoss(); },
  };
}
