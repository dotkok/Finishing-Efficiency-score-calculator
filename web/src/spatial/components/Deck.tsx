/**
 * Cards of one kind in one place, for a phone: a finger slides the front one
 * away and the next is there. As a pack, the others stand behind it with their
 * names in sight, each one a press away. As a row, the edge of the next one is
 * in sight, and the names are over it. The page decides which card is in front
 * (`at`), so two decks can go together. Every card is as tall as the tallest.
 */
import type { CSSProperties, MouseEvent, PointerEvent, ReactNode } from 'react';
import { useEffect, useLayoutEffect, useRef } from 'react';
import { bring, frontOf, letGo, place } from '../core/deck.ts';
import { holding } from '../core/hold.ts';
import type { Follower } from '../core/spring.ts';
import { follow } from '../core/spring.ts';

export interface Card { id: string; /** Its name, for the edge that shows while it is not in front, and a figure to go with it. */ name: string; short: string; figure?: ReactNode; body: ReactNode }
/** Slower than what follows a pointer: a card has a way to go. */
const PACE = 15;
/** Kept from anything that is not in front. React 18 does not know the attribute, and passes it on. */
const quiet = (on: boolean) => (on ? { inert: '' } : {}) as object;

export function Deck({ cards, at, onAt, onSlide, look, label }: {
  cards: readonly Card[]; at: string; onAt: (id: string) => void; look: 'pack' | 'row'; label: string;
  /** A finger has begun to slide: whatever it had begun to ask for, or is still up from before, goes. */
  onSlide?: () => void;
}) {
  const n = cards.length;
  const now = Math.max(0, cards.findIndex((c) => c.id === at));
  const box = useRef<HTMLDivElement>(null);
  const run = useRef<Follower | null>(null);
  const onNow = useRef(onAt);
  onNow.current = onAt;
  /** Where it is going, in whole cards. It goes on counting past the last one. */
  const goal = useRef(now);
  /** Brought to the front here, and the page not told yet: what it draws again for it waits until the card is there. */
  const due = useRef<string | null>(null);
  const hand = useRef<{ x: number; y: number; from: number; w: number; id: number; on: boolean; last: { x: number; t: number }; speed: number } | null>(null);

  const paint = (pos: number) => {
    // a layer each only while they move: two decks of them are a lot for a phone to hold
    box.current?.toggleAttribute('data-going', Math.abs(pos - Math.round(pos)) > 0.001 || !!hand.current?.on);
    box.current?.querySelectorAll<HTMLElement>(':scope > [data-i]').forEach((el) => {
      const d = place(Number(el.dataset.i), pos, n);
      // what is on its way out also comes back in behind the last one
      const own = el.dataset.back === undefined ? d : d < 0 ? d + n : NaN;
      el.style.setProperty('--d', (Number.isNaN(own) ? n : own).toFixed(4));
      el.style.zIndex = own < 0 ? '20' : String(Math.round(18 - own * 2));
      if (el.dataset.back !== undefined) el.style.opacity = d < 0 ? String(-d) : '0';
    });
  };
  const tell = (pos: number) => {
    if (due.current === null || Math.abs(pos - goal.current) > 0.01) return;
    const id = due.current;
    due.current = null;
    onNow.current(id);
  };
  const go = (to: number, jump = false) => {
    goal.current = to;
    run.current ??= follow([to], ([x]) => { paint(x); tell(x); }, { pace: PACE, near: 0.002 });
    run.current.to([to], jump);
  };
  useLayoutEffect(() => {
    if (!run.current) go(now, true);
    else if (due.current === null && frontOf(goal.current, n) !== now) go(bring(now, goal.current, n));
    else paint(run.current.now()[0]);
  });
  useEffect(() => () => { run.current?.stop(); run.current = null; }, []);
  const to = (pos: number) => {
    const i = frontOf(pos, n);
    due.current = i === now ? null : cards[i].id;
    // it can be pressed as soon as it is asked for
    box.current?.querySelector(`:scope > [data-i="${i}"] > .sp-deck-body`)?.removeAttribute('inert');
    go(pos);
  };

  // ── a finger, or a mouse with its button down ──
  /** The press that would follow a slide is not one. */
  const slid = useRef(false);
  const down = (e: PointerEvent<HTMLDivElement>) => {
    slid.current = false;
    if (e.button !== 0 || !e.isPrimary) return;
    const w = box.current!.querySelector<HTMLElement>('[data-i]')!.offsetWidth;
    hand.current = { x: e.clientX, y: e.clientY, from: goal.current, w, id: e.pointerId, on: false, last: { x: e.clientX, t: e.timeStamp }, speed: 0 };
  };
  const move = (e: PointerEvent<HTMLDivElement>) => {
    const h = hand.current;
    if (!h || e.pointerId !== h.id) return;
    const [dx, dy] = [e.clientX - h.x, e.clientY - h.y];
    if (!h.on) {
      // a held finger is pointing at a number, and one going up or down is scrolling
      if (holding() || Math.abs(dy) > Math.max(10, Math.abs(dx))) { hand.current = null; return; }
      if (Math.abs(dx) < 10) return;
      h.on = true;
      slid.current = true;
      window.getSelection()?.removeAllRanges();
      onSlide?.();
      e.currentTarget.setPointerCapture(e.pointerId);
    }
    const dt = Math.max(1, e.timeStamp - h.last.t);
    h.speed = h.speed * 0.4 + ((h.last.x - e.clientX) / h.w / (dt / 1000)) * 0.6;
    h.last = { x: e.clientX, t: e.timeStamp };
    run.current?.to([h.from - dx / h.w], true);
  };
  const up = (e: PointerEvent<HTMLDivElement>) => {
    const h = hand.current;
    hand.current = null;
    if (!h?.on) return;
    // one that has stopped before it lifts is not thrown
    to(e.type === 'pointercancel' ? h.from : letGo(h.from, (h.x - e.clientX) / h.w, e.timeStamp - h.last.t > 90 ? 0 : h.speed));
  };
  const click = (e: MouseEvent) => { if (slid.current) { slid.current = false; e.preventDefault(); e.stopPropagation(); } };

  const name = (c: Card, i: number) => <button type="button" className="sp-deck-name" onClick={() => to(bring(i, goal.current, n))}><span>{c.name}</span>{c.figure !== undefined && <b>{c.figure}</b>}</button>;
  return (
    <div role="group" aria-label={label}>
      {look === 'row' && <div className="sp-deck-names">{cards.map((c, i) => <button key={c.id} type="button" aria-pressed={i === now} aria-label={c.name} onClick={() => to(bring(i, goal.current, n))}>{c.short}</button>)}</div>}
      <div ref={box} className={`sp-deck ${look}`} style={{ '--n': n } as CSSProperties} onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up} onClickCapture={click}>
        {cards.map((c, i) => (
          <div key={c.id} data-i={i} className={i === now ? 'front' : undefined}>
            <div className="sp-deck-body" {...quiet(i !== now)}>{c.body}</div>
            {i !== now && name(c, i)}
          </div>
        ))}
        {look === 'pack' && cards.map((c, i) => <div key={`${c.id} again`} data-i={i} data-back="" aria-hidden="true"><span className="sp-deck-name"><span>{c.name}</span>{c.figure !== undefined && <b>{c.figure}</b>}</span></div>)}
      </div>
    </div>
  );
}
