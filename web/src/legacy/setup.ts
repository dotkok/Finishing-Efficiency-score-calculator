/**
 * The legacy renderers expect d3 and simple-statistics as globals, as the Dash
 * page provided them from CDNs. Here both are bundled (so the app works
 * offline) and put on window BEFORE the renderer modules evaluate:
 * d3_config.js calls d3.format at load. main.tsx imports this file first.
 *
 * Only what the renderers call is imported (listed with
 * `grep -ohE "\bd3\.[a-zA-Z]+" src/legacy/*.js src/theme/*.ts`), so the
 * bundler can drop the rest of d3 (Round 3's first-view budget). A renderer
 * that starts calling something new fails loudly ("d3.x is not a function"):
 * add it here. `transition` is listed so d3-transition loads: it is what
 * gives selections their .transition() method.
 */
import {
  axisBottom, axisLeft, curveMonotoneX, curveStepAfter, easeBounceOut, easeCubicInOut, easeCubicOut, easeExpOut,
  extent, forceCollide, forceSimulation, forceX, forceY, format, interpolateRgb, interval, line, max, mean, median,
  pointer, range, scaleLinear, scaleSequential, scaleSqrt, select, transition,
} from 'd3';
import { linearRegression, linearRegressionLine, rSquared } from 'simple-statistics';

const d3 = {
  axisBottom, axisLeft, curveMonotoneX, curveStepAfter, easeBounceOut, easeCubicInOut, easeCubicOut, easeExpOut,
  extent, forceCollide, forceSimulation, forceX, forceY, format, interpolateRgb, interval, line, max, mean, median,
  pointer, range, scaleLinear, scaleSequential, scaleSqrt, select, transition,
};

const w = window as unknown as Record<string, unknown>;
w.d3 = d3;
w.ss = { linearRegression, linearRegressionLine, rSquared };
