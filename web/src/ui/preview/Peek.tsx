/** The one card that answers the pointer, wherever on the board page it asks. */
import { useEffect, useMemo, useState } from 'react';
import type { ReactNode } from 'react';
import type { Ranked } from '../../model.ts';
import type { LensId, OutData } from '../../out.ts';
import { roleOf } from '../../out.ts';
import type { Spot } from '../../spatial/components/Popup.tsx';
import { Popup } from '../../spatial/components/Popup.tsx';
import { boxOf } from '../../spatial/core/place.ts';
import { expect } from '../Bust.tsx';
import { MeasureCard } from './MeasureCard.tsx';
import type { Peek as Asked } from './peek.ts';
import { peek, usePeek } from './peek.ts';
import { PlayerCard } from './PlayerCard.tsx';
import { view } from './view.ts';
import './preview.css';

const ID = 'peek-card';
function spotOf(p: Asked): Spot {
  const b = boxOf(p.el.getBoundingClientRect());
  if (p.kind === 'move') {
    // past the end of the line where the page has room; over or under the name where it has not
    return b.x + b.w + 340 < document.documentElement.clientWidth ? { by: { x: b.x, y: b.y + p.tip.y - 1, w: b.w, h: 2 }, sides: ['right'], gap: 22, tip: { x: b.x + b.w, y: b.y + p.tip.y, off: 3 } }
      : { by: { x: b.x, y: b.y + p.tip.row - 14, w: b.w, h: 28 }, sides: ['above', 'below'], align: 'end', gap: 8 };
  }
  // beside the list, so the one being read stays clear; over or under it where there is no room
  if (p.from === 'part') {
    const side = b.x > 430 ? 'left' as const : b.x + b.w + 450 < document.documentElement.clientWidth ? 'right' as const : null;
    return { by: b, sides: side ? [side, 'above', 'below'] : ['above', 'below'], align: side ? 'middle' : 'start', gap: 14 };
  }
  // on a row with a line of everybody in it, past the end of that: the names, the figures and the lines all stay clear
  const line = p.from === 'line' && p.el.querySelector('.strip-line')?.getBoundingClientRect();
  if (line && line.right + 400 < document.documentElement.clientWidth) return { by: { x: line.left, y: b.y, w: line.width, h: b.h }, sides: ['right'], gap: 74 };
  if (p.kind === 'score' && p.from === 'line') return { by: b, sides: ['right', 'below', 'above'], align: 'start', gap: 16 };
  if (p.kind === 'score') return p.from === 'head' ? { by: b, sides: ['below', 'above'], align: 'end' } : { by: b, sides: ['left', 'below', 'above'], gap: 26 };
  if (p.from === 'list') return { by: b, sides: ['below', 'above'], align: 'end', gap: 10 };
  if (p.from === 'row') return { by: { ...b, w: b.w - 8 }, sides: p.up ? ['below', 'above'] : ['above', 'below'], align: 'end', gap: 9 };
  const t = { x: b.x + p.tip!.x, y: b.y + p.tip!.y };
  if (p.from === 'strip' && b.x + b.w + 400 < document.documentElement.clientWidth) {
    // past the end of the line and the figure there: every line above and under it stays clear, and so does the one drawn down through them
    return { by: { x: b.x, y: t.y - 1, w: b.w, h: 2 }, sides: ['right'], gap: 74 };
  }
  if (p.from === 'mark' || p.from === 'strip') {
    // up and to the right of a dot, clear of the guides that run left and down from it; over or under a row
    return p.rows ? { by: { x: b.x, y: t.y - 11, w: b.w - 8, h: 22 }, sides: ['above', 'below'], align: 'end', gap: 8 }
      : { by: { x: t.x - 9, y: t.y - 9, w: 18, h: 18 }, sides: ['above', 'below', 'right', 'left'], align: t.x + 330 < document.documentElement.clientWidth ? 'start' : 'end', gap: 8 };
  }
  // beside the chart where there is room, so the line being read stays clear; over or under the row where there is not
  // there, it is tied to the score's name, which is lit: a line on to the dot would run through the word and the crowd
  const name = p.el.querySelector(`[data-i="${p.skill}"]`)?.getBoundingClientRect();
  return b.x > 330 ? { by: { x: b.x, y: t.y - 1, w: b.w, h: 2 }, sides: ['left'], gap: 12, tip: name && { x: name.left, y: name.top + name.height / 2, off: 5 } }
    : { by: { x: t.x - 1, y: t.y - 30, w: 2, h: 60 }, sides: ['above', 'below'], gap: 4, tip: { ...t, off: 8 } };
}

export function Peek({ out, board, few, by, a, lead, b, plain, move }: {
  out: OutData; board: readonly Ranked[]; few: readonly Ranked[] | null; by: LensId;
  /** Pinned. */
  a: Ranked | null; lead: Ranked | null;
  /** Compared with them: on a score's card too. */
  b?: Ranked | null;
  plain?: boolean;
  /** Why somebody moved, where there is a mix to move them. */
  move?: (key: string) => ReactNode;
}) {
  const p = usePeek();
  const who = p?.kind === 'player' ? board.find((r) => r.key === p.key) ?? few?.find((r) => r.key === p.key) ?? null : null;
  const shown = p && (p.kind === 'score' ? !!(p.of ?? a ?? lead) : p.kind === 'move' ? !!move : !!who) ? p : null;
  const [moved, setMoved] = useState(0);
  const spot = useMemo(() => (shown ? spotOf(shown) : null), [shown, moved]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    const shut = () => peek.cancel();
    // the pointer has moved on when the page scrolls under it; a key brings its row into view, and the card goes along
    const scrolled = () => (peek.open()?.keyed ? setMoved((n) => n + 1) : shut());
    window.addEventListener('scroll', scrolled, { passive: true, capture: true });
    // a finger put down anywhere else has moved on too
    const tapped = (e: PointerEvent) => { if (e.pointerType === 'touch' && !(e.target as Element).closest?.('.carded')) shut(); };
    window.addEventListener('pointerdown', tapped, { passive: true });
    window.addEventListener('resize', shut);
    return () => {
      window.removeEventListener('scroll', scrolled, { capture: true });
      window.removeEventListener('pointerdown', tapped);
      window.removeEventListener('resize', shut);
      peek.cancel();
    };
  }, []);
  // the rows either side are who comes next
  useEffect(() => {
    if (shown?.from !== 'row') return;
    for (const el of [shown.el.previousElementSibling, shown.el.nextElementSibling]) {
      const k = (el as HTMLElement | null)?.dataset.k;
      if (k) expect((board.find((r) => r.key === k) ?? few?.find((r) => r.key === k))?.o?.pid);
    }
  }, [shown, board, few]);
  useEffect(() => {
    if (!shown?.keyed) return;
    const el = shown.el;
    el.setAttribute('aria-describedby', ID);
    return () => el.removeAttribute('aria-describedby');
  }, [shown]);
  return (
    <Popup spot={spot} id={ID} view={view}>
      {shown?.kind === 'move' ? move!(shown.key)
        : shown?.kind === 'score' ? <MeasureCard key={shown.key} id={shown.key} part={shown.part} out={out} p={(shown.of ?? a ?? lead)!} q={shown.of ? null : b} plain={plain} board={board} press={shown.from === 'part' ? undefined : shown.from === 'line' ? (b ? 'Press to see its numbers.' : undefined) : shown.from === 'name' || shown.key !== by ? 'Press to rank by it.' : undefined} />
        : who && shown ? <PlayerCard r={who} board={board} many={roleOf(out, who.o!.role).many} by={by} skill={shown.kind === 'player' ? shown.skill : undefined} against={who.key === a?.key ? null : a} says={shown.kind === 'player' ? shown.says : undefined} tap={shown.kind === 'player' ? shown.tap : undefined} /> : null}
    </Popup>
  );
}
