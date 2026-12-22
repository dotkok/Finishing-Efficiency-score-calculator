/**
 * A list that has just changed order: each item goes from where it was seen
 * to where it now is, and whoever climbs passes in front. Mark the items with
 * data-flip="their id". It moves only when `on` changes, so give it the order.
 */
import { Component } from 'react';
import type { ReactNode, RefObject } from 'react';
import type { Flip } from '../core/flip.ts';
import { flip } from '../core/flip.ts';
import '../styles/spatial.css';

interface Props { of: RefObject<HTMLElement | null>; on: string; ms?: number; /** Between one item and the next, for the first eight. */ step?: number; children: ReactNode }

/** A class, because only a class is told just before the page changes. */
export class Glide extends Component<Props> {
  private list: Flip = flip(() => this.props.of.current);
  getSnapshotBeforeUpdate(was: Props) {
    if (was.on !== this.props.on) this.list.read();
    return null;
  }
  componentDidUpdate(was: Props) {
    if (was.on !== this.props.on) this.list.play(this.props.ms, this.props.step);
  }
  render() { return this.props.children; }
}
