/**
 * d3_utilities.js — Shared utilities for D3 charts
 *
 * Loads after d3_config.js (alphabetical), before d3_charts.js.
 * Provides: _FE_UTIL.showTip, hideTip, regression, getCSSVar
 */
'use strict';

window._FE_UTIL = (function () {

    /* ── CSS variable reader ─────────────────────────────────── */
    function getCSSVar(name) {
        var pw = document.getElementById('pw');
        if (!pw) return '';
        return getComputedStyle(pw).getPropertyValue('--' + name).trim();
    }

    /* ── Linear regression (requires simple-statistics) ──────── */
    function regression(data, xKey, yKey) {
        if (typeof ss === 'undefined') return null;

        var points = data
            .filter(function (d) { return d[xKey] != null && d[yKey] != null; })
            .map(function (d) { return [+d[xKey], +d[yKey]]; });

        if (points.length < 3) return null;

        var reg  = ss.linearRegression(points);
        var line = ss.linearRegressionLine(reg);
        var r2   = ss.rSquared(points, function (p) { return line(p[0]); });

        return { slope: reg.m, intercept: reg.b, predict: line, rSquared: r2 };
    }

    return {
        getCSSVar:  getCSSVar,
        regression: regression,
    };

})();
