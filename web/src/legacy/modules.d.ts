/** d3 ships no types and the legacy renderers use it untyped (as a global).
 *  Only setup.ts imports it, to put it on window. */
declare module 'd3';
