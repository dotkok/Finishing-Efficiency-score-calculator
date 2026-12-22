/** src/spatial/core/hold.ts, on a stand-in page: what a finger does to whatever is listening for a mouse. */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { setTimeout as wait } from 'node:timers/promises';

class Spot extends EventTarget { isConnected = true; said: string[] = []; contains(o: unknown) { return o === this; } chart: unknown = null; closest(s: string) { return s === 'svg' ? this.chart : null; }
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

test('a scroll closes what a finger brought up, however it did', async () => {
  const scroll = () => page.dispatchEvent(new Event('scroll'));
  fresh();
  touch('pointerdown'); answer(); touch('pointermove', { clientY: 40 }); touch('pointercancel');
  scroll();
  assert.equal(a.said.at(-1), 'pointerout', 'it came up as the finger landed, and the finger went on to scroll');
  fresh();
  touch('pointerdown'); await wait(60); touch('pointerup'); answer(); await wait(400);
  scroll();
  assert.equal(a.said.at(-1), 'pointerout', 'it came up on a tap');
  fresh();
  touch('pointerdown'); answer(); await rested();
  under = b;
  touch('pointermove', { clientY: 40, target: a });   // off it, and still telling it
  answer();
  a.said.length = 0;
  touch('pointercancel'); scroll();
  assert.deepEqual(a.said, ['pointerout'], 'what the finger came down on, though it had slid off');
  assert.equal(b.said.at(-1), 'pointerout');
  fresh();
  touch('pointerdown'); await wait(60); touch('pointerup'); await wait(300);
  scroll();
  assert.deepEqual(a.said, [], 'nothing came up, so there is nothing to say');
});

test('slid on to another chart, only that one answers', async () => {
  fresh();
  const heard: string[] = [];
  const hear = () => heard.push('move');
  page.addEventListener('pointermove', hear);
  [a.chart, b.chart] = ['one', 'two'];
  touch('pointerdown'); answer(); await rested();
  touch('pointermove', { clientX: 20 });
  assert.equal(heard.length, 1, 'on its own chart the finger is heard as ever');
  under = b;
  a.said.length = 0;
  touch('pointermove', { clientY: 60, target: a });
  assert.ok(a.said.length && a.said.every((s) => s === 'pointerout'));
  assert.equal(heard.length, 1, 'the browser still tells the first chart, and it must not hear');
  under = a;
  touch('pointermove', { clientY: 5 });
  assert.equal(a.said.at(-1), 'pointermove', 'back again, it is pointed at like anything else');
  touch('pointerup');
  page.removeEventListener('pointermove', hear);
  [a.chart, b.chart] = [null, null];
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
