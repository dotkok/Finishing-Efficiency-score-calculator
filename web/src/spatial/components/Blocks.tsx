/**
 * An average opened into blocks (core/blocks.ts), with words that go along.
 * Give it another average and the picture that is there bends into the new
 * one: nothing closes and nothing opens again. Always give it the same number
 * of blocks and of words. One that is not wanted has no width, or is not `on`,
 * and sits where its neighbour ends.
 */
import type { ReactNode } from 'react';
import { useLayoutEffect, useRef } from 'react';
import type { Block, Inks, Stage } from '../core/blocks.ts';
import { inksOf, OPENS, paintBlocks, rowLength, rowOf, wordsAt } from '../core/blocks.ts';
import { moves } from '../core/calm.ts';
import { useFollow } from './useFollow.ts';

export interface Word {
  /** Where it stands on the picture, from its top left corner; what sits on that point is the style's to say (--sp-x, --sp-y). */
  x: number; y: number;
  on: boolean;
  /** Comes once the blocks have their heights. */
  late?: boolean;
  className?: string; children: ReactNode;
}
/** Slower than the card that carries it, so the blocks can be seen changing. */
const PACE = 22;

export function Blocks({ stage, base, level, blocks, words, lit = -1, children }: { stage: Stage; base: number; level: number; blocks: readonly Block[]; words: readonly Word[]; /** The block pointed at. */ lit?: number; /** What answers to a pointer, over the picture. */ children?: ReactNode }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const said = useRef<HTMLDivElement>(null);
  const inks = useRef<Inks | null>(null);
  const row = useRef<readonly number[]>([]);
  const began = useRef(-1);
  const n = blocks.length;

  const draw = () => {
    const g = canvas.current?.getContext('2d');
    if (!g || !inks.current) return;
    const t = began.current < 0 ? OPENS : (performance.now() - began.current) / 1000;
    const dpr = canvas.current!.width / stage.w;
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    paintBlocks(g, stage, row.current, n, inks.current, t, lit);
    const late = wordsAt(t);
    [...said.current!.children].forEach((el, i) => {
      const [x, y, on] = row.current.slice(rowLength(n) + i * 3);
      const { style } = el as HTMLElement;
      style.transform = `translate(${x.toFixed(2)}px, ${y.toFixed(2)}px) translate(var(--sp-x, -50%), var(--sp-y, -50%))`;
      // halfway from one to the next it is neither's
      style.opacity = String(Math.max(0, on * 2 - 1) * (words[i]?.late ? late : 1));
    });
  };

  const dip = () => {
    const css = getComputedStyle(canvas.current!);
    const is = (name: string) => css.getPropertyValue(name).trim();
    const pen = canvas.current!.getContext('2d')!;
    // read back, a mixture is one plain colour, and is not worked out again for every face
    const plain = (c: string) => { pen.fillStyle = c; return String(pen.fillStyle); };
    inks.current = Object.fromEntries(Object.entries(inksOf(is('--sp-paper'), is('--sp-ink'), is('--sp-accent'))).map(([k, c]) => [k, plain(c)])) as unknown as Inks;
  };
  useLayoutEffect(() => {
    const el = canvas.current!;
    dip();
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    el.width = Math.round(stage.w * dpr);
    el.height = Math.round(stage.h * dpr);
    if (row.current.length) draw();
  }, [stage.w, stage.h]); // eslint-disable-line react-hooks/exhaustive-deps

  const paint = useRef(draw);
  paint.current = draw;
  useLayoutEffect(() => {
    // the page may change its colours while a card is up: on <html>, or in a style of its own (the portfolio's demo look)
    const seen = new MutationObserver(() => { dip(); paint.current(); });
    seen.observe(document.documentElement, { attributes: true });
    seen.observe(document.head, { childList: true, characterData: true, subtree: true });
    return () => seen.disconnect();
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  useFollow([...rowOf(base, level, blocks), ...words.flatMap((w) => [w.x, w.y, w.on ? 1 : 0])], (v) => {
    row.current = v;
    // while it opens, that draws
    if (began.current < 0) draw();
  }, PACE);
  useLayoutEffect(() => paint.current(), [lit]);
  useLayoutEffect(() => {
    if (!moves()) return paint.current();
    began.current = performance.now();
    let id = requestAnimationFrame(function open() {
      if (performance.now() - began.current > OPENS * 1000) began.current = -1;
      else id = requestAnimationFrame(open);
      paint.current();
    });
    paint.current();
    return () => { cancelAnimationFrame(id); began.current = -1; };
  }, []);

  return (
    <div className="sp-blocks" style={{ width: stage.w, height: stage.h }}>
      <canvas ref={canvas} style={{ width: stage.w, height: stage.h }} aria-hidden="true" />
      <div ref={said}>{words.map((w, i) => <span key={i} className={w.className}>{w.children}</span>)}</div>
      {children}
    </div>
  );
}
