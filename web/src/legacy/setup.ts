/**
 * The legacy renderers expect d3 and simple-statistics as globals, as the Dash
 * page provided them from CDNs. Here both are bundled (so the app works
 * offline) and put on window BEFORE the renderer modules evaluate:
 * d3_config.js calls d3.format at load. main.tsx imports this file first.
 */
import * as d3 from 'd3';
import * as ss from 'simple-statistics';

const w = window as unknown as Record<string, unknown>;
w.d3 = d3;
w.ss = ss;
