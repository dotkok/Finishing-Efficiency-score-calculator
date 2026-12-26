/**
 * Where each card of a deck is. `pos` is which card is in front, and it goes
 * round: between 1 and 2, the second card is on its way out and the third is
 * coming forward. A card's `d` is how far it is from the front: 0 is in front,
 * 1 is next, and from 0 down to -1 it is sliding out.
 */
export const place = (i: number, pos: number, n: number): number => {
  const d = (((i - pos) % n) + n) % n;
  return d > n - 1 + 1e-6 ? d - n : d;
};
/** Which card is in front when it comes to rest at `pos`. */
export const frontOf = (pos: number, n: number) => ((Math.round(pos) % n) + n) % n;
/** Where to go to bring card `i` to the front. Forwards, as a hand goes through a pack, unless it is the one that was just put away. */
export const bring = (i: number, pos: number, n: number): number => {
  const at = Math.round(pos);
  const on = (((i - at) % n) + n) % n;
  return at + (on === n - 1 && n > 2 ? -1 : on);
};
/** How far a finger has to take a card, as a part of its width, or how fast (widths a second) it has to be going, for the card to go on by itself. */
const FAR = 0.22;
const FAST = 0.5;
export const letGo = (start: number, by: number, speed: number): number => start + (by > FAR || (by > 0.03 && speed > FAST) ? 1 : by < -FAR || (by < -0.03 && speed < -FAST) ? -1 : 0);
