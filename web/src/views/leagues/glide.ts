/**
 * How things on these pages get from one place to the next, in one spot: the
 * shared follower (spatial/core/spring.ts) at one pace, so a pitch that turns
 * and the players who walk on it set off and arrive together. A new target in
 * the middle of it bends the way there; with less motion asked for, everything
 * is simply where it belongs.
 */
import type { Follower } from '../../spatial/core/spring.ts';
import { follow } from '../../spatial/core/spring.ts';

export type Glide = Follower;
export const glide = (start: readonly number[], each: (x: readonly number[]) => void): Glide => follow(start, each, { pace: 17, near: 0.02 });
