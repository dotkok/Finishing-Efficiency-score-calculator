/** src/spatial/core/hold.ts, on a stand-in page: what a finger does to whatever is listening for a mouse. */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { setTimeout as wait } from 'node:timers/promises';

class Spot extends EventTarget { isConnected = true; said: string[] = []; contains(o: unknown) { return o === this; } closest() { return null; }
  override dispatchEvent(e: Event) { this.said.push(e.type); return true; } }
class PE extends Event { pointerType: string; constructor(t: string, i: { pointerType: string }) { super(t); this.pointerType = i.pointerType; } }
const page = new EventTarget();
const [a, b] = [new Spot(), new Spot()];
let under: Spot = a;
Object.assign(globalThis, { window: Object.assign(page, { setTimeout, clearTimeout }), Element: Spot, SVGSVGElement: class {}, PointerEvent: PE, document: { elementFromPoint: () => under } });
const { answer, holding, pointByHolding } = await import('../src/spatial/core/hold.ts');
pointByHolding();
/** Real touches only: the page's own events are the ones the finger makes up. */
const touch = (type: string, more: object = {}) => {
  const e = new Event(type, { cancelable: true });
  for (const [k, v] of Object.entries({ isTrusted: true, pointerType: 'touch', pointerId: 1, isPrimary: true, clientX: 5, clientY: 5, target: under, timeStamp: performance.now(), ...more })) Object.defineProperty(e, k, { value: v });
  page.dispatchEvent(e);
  return e;
};

/** Until the finger counts as held: on a busy computer that comes later than its 300 ms. */
const rested = async () => { for (const t = performance.now(); !holding() && performance.now() - t < 3000;) await wait(10); };
const fresh = () => { for (const s of [a, b]) s.said.length = 0; under = a; };
/** Whether the page got to hear the click. */
const clicked = () => { const e = new Event('click', { cancelable: true }); page.dispatchEvent(e); return !e.defaultPrevented; };

test('held still, it points like a mouse, and slides from one thing to the next', async () => {
  fresh();
  touch('pointerdown');
  assert.deepEqual(a.said, []);
  await rested();
  assert.deepEqual(a.said, ['pointerover', 'pointermove']);
  under = b;
  touch('pointermove', { clientX: 60 });
  assert.deepEqual(a.said, ['pointerover', 'pointermove', 'pointerout']);
  assert.deepEqual(b.said, ['pointerover', 'pointermove']);
  touch('pointerup');
  assert.deepEqual(b.said, ['pointerover', 'pointermove'], 'what it reached stays once the finger is lifted');
});

test('a card that came up takes the click with it; a plain button held for long still works', async () => {
  fresh();
  touch('pointerdown'); await rested(); answer(); touch('pointerup');
  assert.equal(clicked(), false);
  assert.equal(clicked(), true, 'only the one');
  under = b;
  touch('pointerdown'); await rested(); touch('pointerup');
  assert.equal(clicked(), true);
});

test('a chart that answered as it was touched counts as a card', async () => {
  fresh();
  touch('pointerdown'); answer(); await rested(); touch('pointerup');
  assert.equal(clicked(), false);
});

test('a scroll is not a hold, and nor is a tap', async () => {
  fresh();
  touch('pointerdown'); touch('pointermove', { clientY: 40 }); await wait(480); touch('pointerup');
  assert.deepEqual(a.said, []);
  touch('pointerdown'); await wait(60); touch('pointerup'); await wait(300);
  assert.deepEqual(a.said, []);
  assert.equal(clicked(), true);
});

test('a tap that a busy phone hears about late is still a tap', async () => {
  fresh();
  const t = performance.now();
  touch('pointerdown', { timeStamp: t }); await rested(); answer();
  touch('pointerup', { timeStamp: t + 80 });
  assert.equal(a.said.at(-1), 'pointerout');
  assert.equal(clicked(), true);
});
