/**
 * The chart bundle, loaded the first time a page draws a chart (see
 * loadCharts in ../charts.ts). The board, the calculator and the home page need
 * none of it, so their first view skips d3 and the renderers (Round 3 budget).
 * Order matters: setup puts d3 and ss on window before d3_config evaluates.
 */
import './setup.ts';
import '../theme/palette.ts';
import './d3_config.js';
import './d3_utilities.js';
import './d3_charts.js';
import './hr_diagram.js';
