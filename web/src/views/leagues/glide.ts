/** How things on this page get from one place to the next, in one spot. */
export interface Glide { to: (target: readonly number[], jump?: boolean) => void; now: () => readonly number[]; stop: () => void }
export function glide(start: readonly number[], each: (x: readonly number[]) => void): Glide {
  let x = [...start];
  return { to(t) { x = [...t]; each(x); }, now: () => x, stop: () => {} };
}
