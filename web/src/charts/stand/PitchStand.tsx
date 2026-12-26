/**
 * The whole pitch folded up into a stand (stand.ts): each row a step, each
 * player a seat in the pile at their score, and a scarf over seven posts for
 * whoever is chosen. Drag to turn it, point to see who somebody is, press to
 * pin them, press a step to go up to it.
 *
 * Three.js comes with this file, so nothing else may import it by name: the
 * chart fetches it when it is shown (WholePitch.tsx). stand.ts knows nothing
 * about football, or React; everything that is said about the picture is here,
 * laid over it and moved with it on every frame it draws.
 */
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import type { Ranked } from '../../model.ts';
import type { LensId } from '../../out.ts';
import { SKILLS } from '../../out.ts';
import { onLook, useInks } from '../../spatial/components/useInks.ts';
import { moves } from '../../spatial/core/calm.ts';
import { holding } from '../../spatial/core/hold.ts';
import type { Inks, RGB } from '../../spatial/core/piles.ts';
import { cards } from '../../ui/cards.ts';
import { askPlayer, leave } from '../../ui/preview/peek.ts';
import { easeHot, setHot, useHot } from '../link.ts';
import { above, best, justAhead, ladder, nth, scoreOf, standing } from '../pitch.ts';
import { noStand } from '../pitch-way.ts';
import { Tip } from '../tip.tsx';
import type { Colours, Stand, Want } from './stand.ts';
import { ends, MIDDLE, stand, ZERO } from './stand.ts';
import './pitch-stand.css';

export interface StandProps {
  w: number; board: readonly Ranked[]; a: Ranked; b: Ranked | null;
  /** The rows from the back of the stand to the front. */
  order: readonly number[];
  /** The step gone up to, by its score. */
  open: number | null; setOpen: (i: number | null) => void;
  /** A step's name is pressed. */
  name: (i: number) => void; by: LensId;
  /** Left out by a filter or a search. */
  out: (r: Ranked) => boolean;
  /** Pressed: pinned, or opened if they already are. */
  press: (key: string) => void;
}
const NAMES = SKILLS.map((_, i) => SKILLS.find((l) => l.i === i)!.name);
const [LEFT, RIGHT] = [-0.5, 0.95];

/** The stand's colours, made out of the page's three. */
function dress({ paper: P, ink: I, accent: A }: Inks): Colours {
  const sum = (c: RGB) => c[0] + c[1] + c[2];
  const dark = sum(P) < sum(I);
  const white: RGB = [255, 255, 255];
  const m = (a: RGB, b: RGB, t: number) => `#${a.map((x, k) => Math.round(x + (b[k] - x) * t).toString(16).padStart(2, '0')).join('')}`;
  return dark
    ? { paper: m(P, P, 0), plate: m(P, I, 0.13), print: m(P, I, 0.45), quiet: m(P, I, 0.36), hot: m(A, A, 0), ink: m(I, I, 0), band: m(A, P, 0.42), stripe: m(I, I, 0), dark }
    : { paper: m(P, P, 0), plate: m(P, white, 0.6), print: m(P, I, 0.36), quiet: m(P, I, 0.24), hot: m(A, A, 0), ink: m(I, I, 0), band: m(A, I, 0.4), stripe: m(P, white, 0.3), dark };
}

/** The pitch from above, painted on the steps: its lines in red, the scale in green. The stand turns both into its own colours. */
function paint(c: CanvasRenderingContext2D, w: number, h: number) {
  const m = 0.2;
  const cx = w / 2;
  c.strokeStyle = '#f00';
  c.fillStyle = '#f00';
  c.lineWidth = 0.026;
  c.globalAlpha = 0.85;
  const ring = (y: number, r: number) => { c.beginPath(); c.arc(cx, y, r, 0, 7); };
  c.strokeRect(m, m, w - m * 2, h - m * 2);
  c.beginPath(); c.moveTo(m, h / 2); c.lineTo(w - m, h / 2); c.stroke();
  ring(h / 2, 1.02); c.stroke();
  ring(h / 2, 0.05); c.fill();
  for (const far of [false, true]) {
    c.strokeRect(cx - 3.1, far ? h - m - 1.24 : m, 6.2, 1.24);
    c.strokeRect(cx - 1.4, far ? h - m - 0.44 : m, 2.8, 0.44);
    c.save();
    c.beginPath(); c.rect(0, far ? 0 : m + 1.24, w, far ? h - m - 1.24 : h); c.clip();
    ring(far ? h - m - 0.86 : m + 0.86, 0.74); c.stroke();
    c.restore();
  }
  c.strokeStyle = '#0f0';
  c.globalAlpha = 0.5;
  c.lineWidth = 0.014;
  for (let v = 0; v <= 10; v += 2) { c.beginPath(); c.moveTo(cx - 5 + v, 0); c.lineTo(cx - 5 + v, h); c.stroke(); }
  c.globalAlpha = 1;
  c.lineWidth = 0.03;
  c.setLineDash([0.09, 0.07]);
  c.beginPath(); c.moveTo(cx, 0); c.lineTo(cx, h); c.stroke();
  c.setLineDash([]);
}

const put = (e: HTMLElement | null, x: number, y: number, ax: number, ay: number) => { if (e) e.style.transform = `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px) translate(${ax * 100}%, ${ay * 100}%)`; };

export function PitchStand({ w, board, a, b, order, open, setOpen, name, by, out, press }: StandProps) {
  const small = w < 640;
  const h = Math.round(small ? Math.max(300, w * 0.94) : Math.max(520, Math.min(w * 0.72, window.innerHeight - 250)));
  const root = useRef<HTMLDivElement>(null);
  const host = useRef<HTMLDivElement>(null);
  const over = useRef<HTMLDivElement>(null);
  const st = useRef<Stand | null>(null);
  /** Everybody in it. Someone pinned from outside the board is given a seat of their own. */
  const all = useMemo(() => [...board, ...[a, b].filter((r): r is Ranked => !!r && !board.includes(r))], [board, a, b]);
  const crowd = useMemo(() => ({ people: all.map((r) => SKILLS.map((_, i) => scoreOf(r, i))), out: all.map(out) }), [all, out]);
  const top = useMemo(() => new Set(best(board, a)), [board, a]);
  const next = useMemo(() => {
    if (open === null || scoreOf(a, open) === null) return [];
    const few = justAhead(board, a, open);
    const first = small ? null : board.reduce<Ranked | null>((m, r) => ((scoreOf(r, open) ?? -1) > (m ? scoreOf(m, open)! : -1) ? r : m), null);
    return first && first !== a && !few.includes(first) ? [...few, first] : few;
  }, [board, a, open, small]);
  const [turn, setTurn] = useState<readonly [number, number]>([0, 0]);
  const [mine, setMine] = useState<{ r: Ranked; i: number; x: number; y: number } | null>(null);
  const [said, setSaid] = useState('');
  const hot = useHot();
  const asked = mine && hot === mine.r.key ? mine : null;
  useEffect(() => setMine((m) => (m && m.r.key !== hot ? null : m)), [hot]);
  useEffect(() => setMine(null), [open, order, turn, all]);
  const seen = hot && hot !== a.key ? all.findIndex((r) => r.key === hot) : -1;
  const second = b ? all.indexOf(b) : -1;

  const want = (): Want => ({
    up: true, who: all.indexOf(a), order: [...order].reverse(), row: open, turn: turn[0], tip: turn[1],
    insets: open !== null ? { l: 0, r: 0, t: 44, b: 0 } : small ? { l: 8, r: 8, t: 26, b: 38 } : { l: 34, r: 34, t: 34, b: 32 },
  });

  /** Written on the front of a step: its name, and how many still sit further along than the mark. Red is ink; green is the accent, for the three they are best at. */
  const write = (c: CanvasRenderingContext2D, r: number, wide: number, high: number, at: number, on: boolean) => {
    const css = getComputedStyle(root.current!);
    const [body, mono] = [css.getPropertyValue('--font-body'), css.getPropertyValue('--font-mono')];
    const best_ = top.has(r);
    const { less, more } = ends(small);
    const units = less + MIDDLE + more;                             // the width of a step, in points of a score
    const stretch = (wide / units) / (high / (small ? 0.76 : 0.56)); // the board is not as wide as it is painted
    const y = high * (small ? 0.5 : 0.47);
    c.textBaseline = 'middle';
    c.textAlign = 'left';
    c.fillStyle = best_ ? '#0f0' : '#f00';
    c.save();
    c.scale(small ? 1 : stretch, 1);
    c.font = `${best_ ? 600 : 500} ${small ? 82 : 60}px ${body}`;
    // it ends before a score of 0, where the crowd of the step in front begins: the longest is set a little narrower for that
    const from = small ? 22 : 26, room = (wide / units) * (less + ZERO) / (small ? 1 : stretch) - from - 8;
    c.fillText(NAMES[r], from, y, room);
    c.restore();
    c.save();
    c.scale(stretch, 1);
    const n = above(ladder(board)[r], at);
    // the count has its own end of the step, past a score of 10, where no post can stand in front of it
    const x = (wide / stretch) * ((less + MIDDLE + (small ? (n > 999 ? -0.15 : 0.15) : 0.2)) / units);
    c.fillStyle = '#f00';
    if (!on) {
      c.globalAlpha = 0.8;
      c.font = `400 ${small ? 66 : 48}px ${body}`;
      c.fillText(small ? 'none' : 'too few shots', x, y);
    } else {
      const t = n ? n.toLocaleString('en-GB') : small ? 'none' : 'nobody';
      c.font = n ? `500 ${small ? 66 : 56}px ${mono}` : `600 ${small ? 70 : 54}px ${body}`;
      c.fillText(t, x, y);
      if (!small) {
        const used = c.measureText(t).width;
        c.globalAlpha = 0.78;
        c.font = `400 48px ${body}`;
        c.fillText('ahead', x + used + 14, y);
      }
    }
    c.restore();
  };

  /** Everything laid over the picture goes where the picture has it just now. */
  const place = () => {
    const s = st.current;
    const el = over.current;
    if (!s || !el) return;
    const f = s.folded;
    const one = (q: string) => el.querySelector<HTMLElement>(q);
    let high = { x: 0, y: Infinity };
    SKILLS.forEach((_, i) => {
      const end = s.end(i);
      const lab = one(`.step[data-i="${i}"]`)!;
      put(lab, end.x, end.y, 0, -0.5);
      lab.style.width = `${Math.round(w * 0.45 - end.x)}px`;
      lab.style.height = `${Math.max(24, Math.round(s.board()))}px`;
      const tag = one(`.tag[data-i="${i}"]`);
      if (!tag) return;
      const p = s.post(i);
      // a low score's label stands beside its post, off the name behind it
      const aside = f < 0.5 ? 0 : Math.max(0, Math.min(1, ((small ? 92 : 104) - (p.x - end.x)) / 26));
      put(tag, p.x + aside * (small ? 24 : 30), p.y - (small ? 4 : 7) + aside * 20, -0.5, -1);
      if (p.y < high.y) high = { x: p.x, y: p.y };
      tag.style.opacity = String(open !== null && open !== i ? 0 : Math.max(0, Math.min(1, f * 1.6 - 0.1)));
    });
    el.querySelectorAll<HTMLElement>('.num').forEach((e, k) => { const p = s.scale(k * 2); put(e, p.x, p.y + 7, -0.5, 0); });
    const mid = s.scale(5);
    put(one('.mean'), mid.x, mid.y + (small ? 25 : 7), -0.5, 0);
    const o = s.over();
    // the best score of all stands where this word is, so the word goes on past it
    put(one('.aheads'), Math.abs(high.y - o.y) < 26 ? Math.max(o.x, Math.min(high.x + 46, w - 20)) : o.x, o.y - 8, -0.5, -1);
    // whoever is pointed at, and a second player: their seat in every row
    for (const [who, cls] of [[seen, 'hot'], [second, 'two']] as const) {
      const pts: string[] = [];
      [...order].reverse().forEach((i) => {
        const e = el.querySelector<SVGRectElement>(`rect.${cls}[data-i="${i}"]`)!;
        const p = who < 0 || (open !== null && open !== i) ? null : s.seat(who, i);
        e.style.display = p ? '' : 'none';
        if (!p) return;
        const k = (cls === 'hot' && asked?.i === i ? 13 : 9) * (small ? 0.75 : 1);
        for (const [n, v] of [['x', p.x - k / 2], ['y', p.y - k / 2], ['width', k], ['height', k]] as const) e.setAttribute(n, v.toFixed(1));
        pts.push(`${p.x.toFixed(1)} ${p.y.toFixed(1)}`);
      });
      el.querySelector(`path.${cls}`)!.setAttribute('d', pts.length > 1 ? `M${pts.join('L')}` : '');
    }
    // with a step gone up to: the next few above them, and whoever is top
    next.forEach((r, k) => {
      const e = one(`.nm[data-k="${k}"]`)!;
      const stick = el.querySelector(`path.stick[data-k="${k}"]`)!;
      const p = open === null ? null : s.seat(all.indexOf(r), open);
      const on = !!p && p.x >= 0 && p.x <= w + 20;
      e.style.visibility = on ? '' : 'hidden';
      stick.setAttribute('d', '');
      if (!p || !on || open === null) return;
      const post = s.post(open);
      const y = post.y + 4 + k * (small ? 27 : 32);
      const x = Math.min(w - e.offsetWidth - 8, Math.max(post.x + (small ? 26 : 44), p.x + 14));
      put(e, x, y, 0, -0.5);
      if (p.x >= post.x + (small ? 12 : 22)) stick.setAttribute('d', `M${p.x.toFixed(1)} ${p.y.toFixed(1)}V${y.toFixed(1)}H${x.toFixed(1)}`);
    });
  };

  // what the stand calls back is always the latest: it is built once
  const now = useRef({ write, place });
  now.current = { write, place };
  const inks = useInks(root, (i) => st.current?.recolour(dress(i)));
  const filled = useRef(crowd);
  const size = () => st.current?.resize(w, h, Math.min(window.devicePixelRatio || 1, 2, Math.max(1, Math.sqrt(1.5e6 / (w * h)))));
  useLayoutEffect(() => {
    const canvas = document.createElement('canvas');
    canvas.setAttribute('aria-hidden', 'true');
    host.current!.append(canvas);
    try {
      st.current = stand(canvas, crowd, dress(inks.current!), paint, { narrow: small, write: (...x) => now.current.write(...x) });
    } catch {
      canvas.remove();
      noStand();
      return;
    }
    const lost = (e: Event) => { e.preventDefault(); if (st.current) noStand(); };
    canvas.addEventListener('webglcontextlost', lost);
    st.current.each(() => now.current.place());
    size();
    // it starts as the pitch lying flat, so that it can be seen to fold
    st.current.set({ ...want(), up: false }, true);
    return () => {
      const s = st.current;
      st.current = null;
      s?.stop();
      canvas.remove();
    };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  // the names on the steps are painted, so another typeface has to be painted too, once it has come
  useEffect(() => {
    let was = '';
    const read = () => {
      const css = getComputedStyle(root.current!);
      const is = [css.getPropertyValue('--font-body'), css.getPropertyValue('--font-mono')];
      if (is.join() === was) return;
      was = is.join();
      void Promise.allSettled(is.map((f) => document.fonts.load(`500 60px ${f}`))).then(() => st.current?.rewrite());
    };
    read();
    return onLook(read);
  }, []);
  useLayoutEffect(size, [w, h]); // eslint-disable-line react-hooks/exhaustive-deps
  useLayoutEffect(() => {
    const s = st.current;
    if (!s) return;
    if (filled.current !== crowd) s.fill(crowd.people, crowd.out);
    filled.current = crowd;
    s.set(want(), !moves());
  }, [crowd, a, order, open, turn, w, h]); // eslint-disable-line react-hooks/exhaustive-deps
  useLayoutEffect(place);

  const point = (at: { r: Ranked; i: number } | null) => {
    const p = at && st.current?.seat(all.indexOf(at.r), at.i);
    if (!at || !p) return easeHot();
    setMine((m) => (m?.r === at.r && m.i === at.i ? m : { ...at, x: p.x, y: p.y }));
    setHot(at.r.key);
  };
  const under = (e: React.PointerEvent | React.MouseEvent) => {
    const q = host.current!.getBoundingClientRect();
    return st.current?.pick(e.clientX - q.left, e.clientY - q.top) ?? null;
  };
  const down = useRef<{ x: number; y: number; from: readonly [number, number]; finger: boolean } | null>(null);
  const turning = useRef(false);
  const finger = useRef(false);
  const pressed = useRef<typeof asked>(null);

  // the same keys as the chart lying flat: along a row, from row to row, Enter to pin
  const walk = (e: React.KeyboardEvent) => {
    if (e.target !== e.currentTarget) return;
    const go = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key];
    if ((e.key === 'Enter' || e.key === ' ') && asked) { e.preventDefault(); return press(asked.r.key); }
    if ((e.key === 'o' || e.key === 'O') && asked) { e.preventDefault(); return name(asked.i); }
    if (e.key === 'Escape' && open !== null) return setOpen(null);
    if (!go) return;
    e.preventDefault();
    let { r, i } = asked ?? { r: a, i: open ?? SKILLS.find((l) => l.id === by && l.i >= 0)?.i ?? order.find((k) => scoreOf(a, k) !== null) ?? 0 };
    if (asked && go[0]) {
      const row = all.filter((x) => scoreOf(x, i) !== null).sort((p, q) => scoreOf(p, i)! - scoreOf(q, i)! || (p.key < q.key ? -1 : 1));
      r = row[Math.max(0, Math.min(row.length - 1, row.indexOf(r) + go[0]))];
    } else if (asked && open === null) {
      for (let n = order.indexOf(i) + go[1]; n >= 0 && n < order.length; n += go[1]) if (scoreOf(r, order[n]) !== null) { i = order[n]; break; }
    }
    point({ r, i });
    if (scoreOf(r, i) !== null) setSaid(`${r.name}, ${NAMES[i]} ${scoreOf(r, i)!.toFixed(1)}`);
  };
  const s = open === null ? null : standing(board, a, open);
  const turned = turn[0] !== 0 || turn[1] !== 0;
  const tip = asked && standing(board, asked.r, asked.i);
  return (
    <div className="pstand sp-inks" ref={root}>
      <div className="stage" style={{ height: h }} role="application" tabIndex={0} onKeyDown={walk} onBlur={() => { easeHot(); leave(); }}
        aria-label={`A stand of seven steps, one for each score, with ${board.length} players in it. ${a.name}: ${order.map((i) => `${NAMES[i]} ${scoreOf(a, i)?.toFixed(1) ?? 'none'}`).join(', ')}. The left and right arrows walk a step from player to player, up and down follow one to the next score, Enter pins them, and O goes up to the step.`}
        onPointerDown={(e) => {
          turning.current = false;
          finger.current = e.pointerType === 'touch';
          pressed.current = asked;
          down.current = { x: e.clientX, y: e.clientY, from: turn, finger: finger.current };
        }}
        onPointerMove={(e) => {
          const d = down.current;
          if (d && !holding()) {
            const [dx, dy] = [e.clientX - d.x, e.clientY - d.y];
            if (!turning.current && Math.hypot(dx, dy) < 7) return;
            if (!turning.current) {
              turning.current = true;
              e.currentTarget.setPointerCapture(e.pointerId);
              e.currentTarget.classList.add('turning');
              setHot(null);
              leave();
            }
            return setTurn([Math.max(LEFT, Math.min(RIGHT, d.from[0] - dx * 0.0045)), d.finger ? d.from[1] : Math.max(-0.24, Math.min(0.5, d.from[1] + dy * 0.003))]);
          }
          if (e.pointerType === 'touch') return;
          const p = under(e);
          e.currentTarget.classList.toggle('on', !!p);
          const at = p && p.who !== null ? { r: all[p.who], i: p.row } : null;
          point(at);
          if (!cards('pitch')) return;
          const seat = at && st.current?.seat(p!.who!, at.i);
          if (at && seat) askPlayer({ kind: 'player', key: at.r.key, skill: at.i, from: 'dot', el: host.current!, tip: seat }, e.clientX, e.clientY);
          else leave();
        }}
        onPointerUp={(e) => { down.current = null; e.currentTarget.classList.remove('turning'); }}
        onPointerCancel={(e) => { down.current = null; e.currentTarget.classList.remove('turning'); }}
        onPointerLeave={() => { if (!down.current) { easeHot(); leave(); } }}
        onClick={(e) => {
          if (turning.current) { turning.current = false; return; }
          const p = under(e);
          // a step's name reaches over the crowd of the step in front of it, and whoever is under the pointer comes first. A key has no pointer
          const b = (e.target as Element).closest<HTMLElement>('.step');
          if (b && (!e.detail || !p || p.who === null)) return name(Number(b.dataset.i));
          if (!p) return;
          // a seat is too small for a finger until its step is gone up to
          if (finger.current && open === null) setOpen(p.row);
          else if (p.who !== null) press((!finger.current && pressed.current ? pressed.current.r : all[p.who]).key); // whoever was named as the button went down: the stand may be moving
          else setOpen(open === p.row ? null : p.row);
        }}>
        <div ref={host} className="canvas" />
        <div ref={over} className="over">
          <svg aria-hidden="true">
            <path className="two" /><path className="hot" />
            {next.map((r, k) => <path key={r.key} className="stick" data-k={k} />)}
            {SKILLS.map((l) => <rect key={`b${l.i}`} className="two" data-i={l.i} rx={1.5} />)}
            {SKILLS.map((l) => <rect key={`h${l.i}`} className="hot" data-i={l.i} rx={1.5} />)}
          </svg>
          {order.map((i) => <button key={i} type="button" className="step" data-i={i} hidden={open !== null} aria-label={(() => { const q = standing(board, a, i); return q ? `${NAMES[i]} ${q.v.toFixed(1)}, ${nth(q.ahead + 1)} of ${q.of}` : `${NAMES[i]}, too few shots for a score`; })()} />)}
          {SKILLS.map((l) => scoreOf(a, l.i) !== null && <span key={l.i} className={`tag${top.has(l.i) ? ' best' : ''}`} data-i={l.i} aria-hidden="true">{scoreOf(a, l.i)!.toFixed(1)}</span>)}
          <div hidden={open !== null} aria-hidden="true">
            {[0, 2, 4, 6, 8, 10].map((v) => <span key={v} className="num">{v}</span>)}
            <span className="mean">average</span>
            {small && <span className="aheads">ahead</span>}
          </div>
          {open !== null && <p className="ttl" aria-live="polite"><b>{NAMES[open]}</b> {s ? `${s.level ? 'joint ' : ''}${nth(s.ahead + 1)} of ${s.of.toLocaleString('en-GB')}` : 'Too few shots for a score'}</p>}
          {next.map((r, k) => <span key={r.key} className="nm" data-k={k}>{k === 3 ? 'Best: ' : k === 0 ? 'Next: ' : ''}{r.name} {scoreOf(r, open!)!.toFixed(1)}</span>)}
        </div>
        {asked && tip && !cards('pitch') && (
          <Tip x={asked.x} y={asked.y} w={w}>
            <p className="tip-name">{asked.r.name}</p>
            <p className="tip-sub">{asked.r.squad} · {asked.r.league}</p>
            <p className="tip-nums num">{NAMES[asked.i]} {tip.v.toFixed(1)} · overall {asked.r.all?.toFixed(1)}</p>
          </Tip>
        )}
      </div>
      <p className="sr" role="status">{said}</p>
      {(open !== null || turned) && <p className="pstand-foot"><button type="button" className="chip" onClick={() => (open !== null ? setOpen(null) : setTurn([0, 0]))}>{open !== null ? 'See the whole stand' : 'Turn it back'}</button></p>}
    </div>
  );
}
