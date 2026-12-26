# spatial

Depth and motion for paper-and-ink pages: cards that stand off the page, one
popup that travels, piles that show what something is made of, and the timing
under all of it. It knows nothing about football, and needs no library.

- `core/` is plain TypeScript: no React, no page structure assumed.
- `components/` are thin React wrappers, written for React 18 and 19 alike.
- `styles/spatial.css` is loaded by the components.

## The rules it is built on

1. **Depth on surfaces, never on values.** Cards, layers and focus have height.
   Axes, dots, bars and lines stay flat, or they are read wrongly.
2. **Light up at once, explain after a rest.** A highlight never waits for
   `intent`; a card always does.
3. **Everything can be cut off.** Start a new motion at any moment and it goes
   on from what is on screen.
4. **`calm()` decides.** `data-quality="reduced"` or `"still"` on `<html>`, or
   the system's reduced-motion setting, and nothing travels.

## The pieces

| File | What it is for |
| --- | --- |
| `core/motion.ts` | `MS` and `EASE`, the shared timings. `play(el, from)` brings an element to rest from somewhere. `when(curve, far)` says when a pen gets that far along |
| `core/spring.ts` | `follow(start, each)`: values that chase a target without overshooting. Whatever answers the same movement shares `ALONG` |
| `core/intent.ts` | `intent(same, show)`: whether the pointer means it. A rest and a speed gate to open; then it goes along at once. Whether a section has a card at all is `ui/cards.ts`'s to say |
| `core/hold.ts` | `pointByHolding()`: press and hold, for a page that answers a mouse. Call it once. Whatever listens for a pointer resting on it answers a held finger too, so nothing is written twice |
| `core/misprint.ts` | `misprint(el, inks, change)`: the site's glitch, for a drawing. Two inks slip apart, the change lands, and they come back together. For a change that nobody asked for, or for one thing taking another's place; once, and then still |
| `core/place.ts` | `place({ by, size, view })`: where a card goes |
| `core/flip.ts` | `flip(root)`: `read()` before a list changes order, `play()` after |
| `core/carry.ts` | `pickUp(id, parts)` on the way out, `putDown(id, parts)` on the way in |
| `core/solid.ts` | Where the corner of a turned box lands, for flat words beside it |
| `components/DepthCard.tsx` | A layered card, floating square to the page |
| `components/Popup.tsx` | The card that comes, travels and goes. Set `spot`. `tilts` stands it at a slight angle; only the goal card does |
| `components/LayerStack.tsx` | Slabs: thickness is weight, fill is amount, `mark` a second amount, and `on` slides one out of the pile |
| `core/blocks.ts`, `components/Blocks.tsx` | An average opened into what it is the average of: a slab that splits into blocks, wide as their weight and high as their value, with words that go along. Give it another average and it bends into that one. An ordinary 2D canvas, no WebGL. `lit` is the block pointed at, and `outline` is its edge as it is seen, to cut a button to. Worked example: `views/leagues/made.ts` lays it out, `MadeOf.tsx` is the card, `Behind.tsx` a large one whose blocks can be pointed at |
| `core/deck.ts`, `components/Deck.tsx` | Cards of one kind in one place, for a phone: a finger slides the front one away. As a pack (`look="pack"`) the others stand behind it with their names in sight; as a row, the edge of the next one is. The page says which card is in front (`at`), so two decks can go together, and hears of a new one (`onAt`) once it is there. Pass `onSlide` to close a card that is up. Worked example: `views/leagues/Glance.tsx` |
| `core/piles.ts`, `components/Piles.tsx` | A crowd of dots that stands up into piles of blocks on shelves, seen square on, with one person's mark colouring everyone they are past. `onFrame` says where everything is, for words and lines that go along |
| `components/useInks.ts` | The page's three colours as numbers, for anything drawn on a canvas, and again when they change. `onLook` tells when the page may look different, for painted words that need the new typeface |
| `components/Glide.tsx` | A list that changes order, for React: `core/flip.ts` run for you |
| `components/useFollow.ts` | Numbers that chase the page's state, drawn without React |

## Using it

A card with things at different heights:

```tsx
<DepthCard>
  <img className="sp-z" style={z(34)} … />
  <h3 className="sp-z" style={z(20)}>Name</h3>
</DepthCard>
```

A popup that waits for the pointer to mean it:

```tsx
const hover = useMemo(() => intent<Thing>((a, b) => a.id === b.id, setOpen), []);
<li onPointerMove={(e) => hover.over(thing, e.clientX, e.clientY)} onPointerLeave={hover.out} />
<Popup spot={open && { by: boxOf(rowOf(open).getBoundingClientRect()) }}><DepthCard>…</DepthCard></Popup>
```

A list that glides to its new order (items carry `data-flip="id"`):

```tsx
<Glide of={list} on={rows.map((r) => r.id).join()}><ol ref={list}>…</ol></Glide>
```

A mark on a chart that goes along with the pointer, instead of jumping:

```tsx
useFollow(at && [at.x, at.y], ([x, y]) => dot.current?.setAttribute('transform', `translate(${x} ${y})`));
```

One surface turning into the next:

```ts
pickUp('player', { photo, name, card });          // just before the old one goes
putDown('player', { photo, name, card }, { words: ['name'], surface: 'card' }); // once the new one is there
```

## Sharing it with the portfolio site

The site is another repository, so it takes a copy, as this app takes the
site's colours. From `web/`:

```
node scripts/spatial-share.mjs --check   # does the site's copy match this one?
node scripts/spatial-share.mjs --write   # copy it into site/lib/spatial
```

This folder is the original. Change it here, then share it again. Nothing in it
may import from outside it; `tests/spatial.test.ts` fails if something does.
