/**
 * One light, one paper. Everything in the stand is lit by the same few lines:
 * a sun, a sky, and what either of them can see. `REST` is the still picture,
 * which is built up from many of these; otherwise it is a frame of a movement.
 */
const LIT = /* glsl */ `
  uniform mat4 uSun, uSky;            // world to each light's own view
  uniform vec3 uSunDir, uSkyDir;
  uniform highp sampler2DShadow uSunMap, uSkyMap;
  uniform float uRest, uTexel;
  uniform vec3 uSunTint, uSkyTint;

  float seen(highp sampler2DShadow map, mat4 view, vec3 at, vec3 n, float wide) {
    vec4 p = view * vec4(at + n * 0.014, 1.0);
    vec3 c = p.xyz * 0.5 + 0.5;
    if (any(lessThan(c, vec3(0.0))) || any(greaterThan(c, vec3(1.0)))) return 1.0;
    c.z -= 0.0011;
    if (wide < 0.5) return texture(map, c);
    float s = 0.0;                    // a soft edge while things move: twelve looks in a ring
    for (int i = 0; i < 12; i++) {
      float a = float(i) * 2.399963, r = sqrt((float(i) + 0.5) / 12.0) * wide * uTexel;
      s += texture(map, vec3(c.xy + vec2(cos(a), sin(a)) * r, c.z));
    }
    return s / 12.0;
  }

  // open: how much sky a point has when nobody has worked it out yet
  vec3 light(vec3 colour, vec3 at, vec3 n, float open, float gloss, vec3 eye) {
    float sun = max(dot(n, uSunDir), 0.0);
    float a = sun > 0.0 ? seen(uSunMap, uSun, at, n, uRest > 0.5 ? 0.0 : 5.0) : 0.0;
    float sky;
    if (uRest > 0.5) {
      float s = max(dot(n, uSkyDir), 0.0);
      sky = s > 0.0 ? 2.0 * s * seen(uSkyMap, uSky, at, n, 0.0) : 0.0;
    } else sky = (0.5 + 0.5 * n.y) * open;
    float under = (0.5 - 0.5 * n.y) * 0.34;   // light the paper throws back up
    vec3 lit = uSunTint * sun * a + uSkyTint * sky + vec3(0.50, 0.44, 0.37) * under;
    vec3 h = normalize(uSunDir + eye);
    float shine = gloss * pow(max(dot(n, h), 0.0), 46.0) * a;
    return colour * lit + shine;
  }
`;

const NOISE = /* glsl */ `
  float hash(vec2 p) { vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
  float grain(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
    return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y); }
`;

/** Edges that catch the light, without the triangles: the normal leans out near an edge. */
const BEVEL = /* glsl */ `
  vec3 bevel(vec3 n, vec3 p, vec3 half_, float r) {
    vec3 e = smoothstep(half_ - r, half_, abs(p)) * sign(p);
    return normalize(n + e * (1.0 - abs(n)) * 0.75);
  }
`;

/** The people. Each is one block that lies on the pitch, and takes a seat as it folds up. */
export const CROWD_V = /* glsl */ `
  attribute vec3 aFlat;   // on the pitch: x, how far across its row; and 1 for whoever is left out
  attribute vec4 aSeat;   // in the stand: x, level, seat back, how open to the sky
  attribute vec4 aWho;    // row, score, player, luck
  uniform vec2 uRow[7];   // each row's height and depth
  uniform vec4 uMark[7];  // chosen x, how chosen (0-1), wave height, unused
  uniform vec2 uTone[7];  // the second: how far a row has stepped back while another is looked at
  uniform float uFold, uSize, uFlatSize, uWho;
  uniform mat4 uView;
  varying vec3 vAt, vN, vP; varying float vOpen, vWho, vLuck, vRow, vX, vFold, vOut;
  void main() {
    int r = int(aWho.x + 0.5); vOut = aFlat.z;
    float late = 0.42 * aFlat.x / 10.0 + 0.30 * aWho.x / 6.0 + 0.14 * aWho.w;
    float f = clamp((uFold * 1.86 - late) / 1.0, 0.0, 1.0); f = f * f * (3.0 - 2.0 * f);
    float size = mix(uFlatSize, uSize, f);
    vec3 at = mix(vec3(aFlat.x, 0.5 * uFlatSize, aFlat.y), vec3(aSeat.x, (aSeat.y + 0.5) * uSize * 1.06, aSeat.z), f);
    at.y += sin(f * 3.14159) * (0.25 + 0.5 * aWho.w);           // up off the pitch, then down into the seat
    float d = (aSeat.x - uMark[r].x) / 0.42;                    // the wave that goes along with the mark
    at.y += f * uMark[r].z * exp(-d * d) * (0.75 + 0.5 * aWho.w) * (0.35 + 0.65 * aSeat.y / 6.0);
    float me = step(abs(aWho.z - uWho), 0.5);
    size *= 1.0 + 0.7 * me * (1.0 - f);
    float low = 1.0 - 1.13 * uTone[r].y * f;                     // the other rows sit down
    vec3 w = vec3(at.x - 5.0, at.y * low + uRow[r].x, at.z + uRow[r].y) + position * size * vec3(1.0, low, 1.0);
    vAt = w; vN = normal; vP = position; vOpen = mix(1.0, aSeat.w, f);
    vWho = me; vLuck = aWho.w; vRow = aWho.x; vX = aWho.y; vFold = f;
    gl_Position = uView * vec4(w, 1.0);
  }`;

export const CROWD_F = /* glsl */ `
  precision highp float;
  ${LIT} ${BEVEL}
  uniform vec4 uMark[7]; uniform vec2 uTone[7];   // how strong the colour is, how far it has faded back
  uniform vec3 uQuiet, uHot, uInk, uPlate, uEye;
  varying vec3 vAt, vN, vP; varying float vOpen, vWho, vLuck, vRow, vX, vFold, vOut;
  void main() {
    int r = int(vRow + 0.5);
    vec3 n = bevel(vN, vP, vec3(0.5), 0.2);
    float past = uMark[r].y * (1.0 - smoothstep(-0.05, 0.05, vX - uMark[r].x - 0.001)) ;
    vec3 quiet = uQuiet * (0.95 + 0.1 * vLuck);
    vec3 hot = uHot * (0.86 + 0.28 * vLuck);
    vec3 c = mix(quiet, hot, past * uTone[r].x);
    c = mix(c, uPlate, 0.78 * vOut);
    c = mix(c, uInk, vWho * uMark[r].y);
    c = mix(c, uPlate, uTone[r].y);
    gl_FragColor = vec4(light(c, vAt, n, vOpen, 0.05 + 0.10 * past, normalize(uEye - vAt)), 1.0);
  }`;

/** The pitch, in seven pieces of card: the steps of the stand. Also the posts. */
export const CARD_V = /* glsl */ `
  uniform vec3 uFrom, uTo; uniform mat4 uView;
  varying vec3 vAt, vN, vL, vHalf;
  void main() {
    vec3 mid = (uFrom + uTo) * 0.5; vHalf = (uTo - uFrom) * 0.5;
    vL = position * vHalf * 2.0; vN = normal; vAt = mid + vL;
    gl_Position = uView * vec4(vAt, 1.0);
  }`;

export const CARD_F = /* glsl */ `
  precision highp float;
  ${LIT} ${NOISE} ${BEVEL}
  uniform vec3 uColour, uPrint, uEye; uniform sampler2D uPaint; uniform vec4 uSlice; // where on the painted pitch this piece is cut from
  uniform float uPainted, uFold, uGloss, uRound, uBack, uRiser, uRowNo; uniform sampler2D uBoards; uniform vec3 uTo, uHot, uInk; uniform vec2 uTone[7]; uniform vec3 uHalf;
  varying vec3 vAt, vN, vL, vHalf;
  void main() {
    vec3 n = bevel(vN, vL, vHalf, uRound);
    vec3 c = uColour;
    if (uSlice.w > 0.0) {
      c *= 0.985 + 0.03 * grain(vAt.xz * 46.0) * grain(vAt.zx * vec2(9.0, 60.0) + vL.y * 30.0);
      if (vN.y > 0.5) {
        vec2 uv = vec2((vAt.x + uHalf.x) / (uHalf.x * 2.0), uSlice.x + uSlice.y * (0.5 - vL.z / (vHalf.z * 2.0)));
        vec4 t = texture2D(uPaint, uv);
        c = mix(c, uPrint, t.r * uPainted + t.g * (1.0 - t.r * uPainted));
      } else if (vN.z > 0.5) {                      // the board on the front of the step
        float down = (uTo.y - vAt.y) / uRiser;
        if (down < 1.0) { vec4 t = texture2D(uBoards, vec2((vAt.x + uHalf.x + uHalf.z) / (uHalf.x * 2.0 + uHalf.y + uHalf.z), 1.0 - (uRowNo + down) / 7.0)); float on = 1.0 - 1.28 * max(uTone[0].y, uTone[6].y); c = mix(c, uInk, t.r * on); c = mix(c, uHot * 0.92, t.g * on); }
      }
    }
    float open = 1.0;
    if (vN.y > 0.5 && uBack > 0.0) open = 1.0 - 0.42 * uFold * exp(-(vL.z + vHalf.z) / 0.22);  // in the corner under the next step
    gl_FragColor = vec4(light(c, vAt, n, open, uGloss, normalize(uEye - vAt)), 1.0);
  }`;

/** The scarf from post to post. */
export const BAND_V = /* glsl */ `
  attribute vec3 aN; attribute float aAlong; uniform mat4 uView;
  varying vec3 vAt, vN; varying vec2 vS;
  void main() { vAt = position; vN = aN; vS = vec2(aAlong, uv.y); gl_Position = uView * vec4(position, 1.0); }`;
export const BAND_F = /* glsl */ `
  precision highp float;
  ${LIT}
  uniform vec3 uColour, uStripe, uEye;
  varying vec3 vAt, vN; varying vec2 vS;
  void main() {
    vec3 eye = normalize(uEye - vAt); vec3 n = normalize(vN); if (dot(n, eye) < 0.0) n = -n;
    float edge = smoothstep(0.30, 0.34, abs(vS.y - 0.5));
    vec3 c = mix(uColour, uStripe, edge);
    gl_FragColor = vec4(light(c, vAt, n, 1.0, 0.08, eye) + c * 0.10, 1.0);
  }`;

export const DEPTH_F = /* glsl */ `precision highp float; void main() { gl_FragColor = vec4(1.0); }`;

export const FULL_V = /* glsl */ `varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }`;
export const COPY_F = /* glsl */ `precision highp float; uniform sampler2D uMap; uniform float uPart; varying vec2 vUv; void main() { gl_FragColor = vec4(clamp(texture2D(uMap, vUv).rgb, 0.0, 64.0), uPart); }`;   // clamp: one bad number in the running picture would stay in it for good
export const SHOW_F = /* glsl */ `
  precision highp float; uniform sampler2D uMap; varying vec2 vUv; ${NOISE}
  vec3 enc(vec3 c) { return mix(c * 12.92, 1.055 * pow(max(c, 0.0), vec3(1.0 / 2.4)) - 0.055, step(0.0031308, c)); }
  void main() { vec3 c = enc(clamp(texture2D(uMap, vUv).rgb, 0.0, 1.0)); gl_FragColor = vec4(c + (hash(gl_FragCoord.xy) - 0.5) / 255.0, 1.0); }`;
