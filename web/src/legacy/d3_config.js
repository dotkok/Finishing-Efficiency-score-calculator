/* Copied from assets/d3_config.js at af46d26 for the static build (Round 2).
 * The Dash app loads the original as a classic script; this copy runs as an
 * ES module after src/legacy/setup.ts has put d3 and simple-statistics on
 * window. Changes from the original are marked [static]. Rounds 3+ replace
 * these renderers; until then, edit both copies or neither. */
/**
 * d3_config.js — Shared configuration for all D3 charts
 *
 * Dash serves files from assets/ in alphabetical order.
 * This file loads before d3_charts.js (d3_c < d3_ch).
 */
'use strict';

window._FE_CFG = (function () {

    /* ── Margin presets ──────────────────────────────────────── */
    var margins = {
        default_m:  { top: 40, right: 30, bottom: 50, left: 60 },
        compact: { top: 20, right: 20, bottom: 20, left: 40 },
        tall:    { top: 40, right: 30, bottom: 40, left: 160 },
    };

    /* ── Animation durations (ms) ────────────────────────────── */
    var durations = {
        enter:      600,
        update:     500,
        exit:       300,
        hover:      150,
        stagger:    25,
        lineDraw:  1000,
    };

    /* ── Number formatters ───────────────────────────────────── */
    var fmt = {
        dec2:   d3.format('.2f'),
        dec1:   d3.format('.1f'),
        pct:    d3.format('.0f'),
        int:    d3.format('d'),
    };

    return { margins: margins, durations: durations, fmt: fmt };

})();
