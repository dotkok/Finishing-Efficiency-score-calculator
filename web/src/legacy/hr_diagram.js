/* Copied from assets/hr_diagram.js at af46d26 for the static build (Round 2).
 * The Dash app loads the original as a classic script; this copy runs as an
 * ES module after src/legacy/setup.ts has put d3 and simple-statistics on
 * window. Changes from the original are marked [static]. Rounds 3+ replace
 * these renderers; until then, edit both copies or neither. */
/**
 * hr_diagram.js — H–R Diagram for Finishing Efficiency
 *
 * Encodes three dimensions:
 *   x-axis: xG (expected goals)
 *   y-axis: FES (Finishing Efficiency Score, 0–10)
 *   size:   Goals scored
 *
 * Quadrant labels, league colours, tooltip, click-to-modal.
 */
'use strict';

(function () {

    function _getSkin() {
        var pw = document.getElementById('pw');
        return pw && pw.dataset.skin === 'chromatic' ? 'chromatic' : 'default';
    }

    function tok(isDark) {
        var sk = _getSkin();
        if (sk === 'chromatic') {
            return {
                bg:      isDark ? '#0d0d16' : '#ffffff',
                surface: isDark ? '#121220' : '#eeeef6',
                border:  isDark ? 'rgba(255,255,255,0.058)' : 'rgba(0,0,0,0.08)',
                brd2:    isDark ? 'rgba(255,255,255,0.10)' : 'rgba(0,0,0,0.14)',
                grid:    isDark ? 'rgba(255,255,255,0.058)' : 'rgba(0,0,0,0.06)',
                text:    isDark ? '#e0e0f0' : '#12121e',
                muted:   isDark ? '#5a5a7a' : '#7a7a9a',
                dim:     isDark ? '#28283e' : '#b8b8d0',
                accent:  '#4c68f5',
            };
        }
        return {
            bg:      isDark ? '#111827' : '#ffffff',
            surface: isDark ? '#1a2235' : '#f8fafc',
            border:  isDark ? '#1e2d45' : '#d1dce8',
            brd2:    isDark ? '#2a3d55' : '#b8c8d8',
            grid:    isDark ? '#162032' : '#eef2f7',
            text:    isDark ? '#e2e8f0' : '#0d1117',
            muted:   isDark ? '#8899aa' : '#4a5568',
            dim:     isDark ? '#4a6080' : '#94a3b8',
            accent:  isDark ? '#00d4ff' : '#0891b2',
        };
    }

    var LC = {
        dark:  { 'Premier League': '#00d4ff', 'La Liga': '#f59e0b', 'Bundesliga': '#ef4444', 'Serie A': '#34d399', 'Ligue 1': '#a78bfa' },
        light: { 'Premier League': '#0891b2', 'La Liga': '#d97706', 'Bundesliga': '#dc2626', 'Serie A': '#059669', 'Ligue 1': '#7c3aed' },
    };

    function lc(league, isDark) {
        return (isDark ? LC.dark : LC.light)[league] || (isDark ? '#00d4ff' : '#0891b2');
    }

    window._FE = window._FE || {};

    window._FE.renderHRDiagram = function (containerId, players, theme) {
        var el = document.getElementById(containerId);
        if (!el || !players || !players.length) return;

        var isDark = theme !== 'light';
        var c = tok(isDark);

        d3.select(el).selectAll('*').remove();
        el.style.position = 'relative';

        var rect = el.getBoundingClientRect();
        var W = rect.width || 800;
        var H = Math.max(420, Math.min(560, W * 0.55));

        var margin = { top: 40, right: 30, bottom: 50, left: 55 };
        var w = W - margin.left - margin.right;
        var h = H - margin.top - margin.bottom;

        var svg = d3.select(el).append('svg')
            .attr('width', W).attr('height', H)
            .style('font-family', '"IBM Plex Mono", monospace');

        var g = svg.append('g')
            .attr('transform', 'translate(' + margin.left + ',' + margin.top + ')');

        // Scales
        var xMax = d3.max(players, function (d) { return d.xG || 0; });
        var x = d3.scaleLinear().domain([0, xMax * 1.08]).range([0, w]).nice();
        var y = d3.scaleLinear().domain([0, 10]).range([h, 0]);

        var glsMax = d3.max(players, function (d) { return d.Gls || 1; });
        var r = d3.scaleSqrt().domain([0, glsMax]).range([3, 22]);

        // Gridlines
        g.append('g').selectAll('line')
            .data(y.ticks(5)).enter().append('line')
            .attr('x1', 0).attr('x2', w)
            .attr('y1', function (d) { return y(d); })
            .attr('y2', function (d) { return y(d); })
            .style('stroke', c.grid).style('stroke-dasharray', '3,3');

        g.append('g').selectAll('line')
            .data(x.ticks(6)).enter().append('line')
            .attr('y1', 0).attr('y2', h)
            .attr('x1', function (d) { return x(d); })
            .attr('x2', function (d) { return x(d); })
            .style('stroke', c.grid).style('stroke-dasharray', '3,3');

        // Quadrant labels
        var medXG = d3.median(players, function (d) { return d.xG || 0; });
        var medFE = d3.median(players, function (d) { return d['Finishing Efficiency'] || 0; });

        var quads = [
            { label: 'Clinical Elite',       x: w * 0.78, y: 18,        align: 'end'   },
            { label: 'High Volume',          x: w * 0.78, y: h - 8,     align: 'end'   },
            { label: 'Efficient but Quiet',  x: w * 0.08, y: 18,        align: 'start' },
            { label: 'Low Impact',           x: w * 0.08, y: h - 8,     align: 'start' },
        ];

        quads.forEach(function (q) {
            g.append('text')
                .attr('x', q.x).attr('y', q.y)
                .attr('text-anchor', q.align)
                .style('fill', c.dim).style('font-size', '9px')
                .style('font-weight', '600').style('letter-spacing', '0.5px')
                .style('text-transform', 'uppercase').style('opacity', 0.6)
                .text(q.label);
        });

        // Median crosshairs
        g.append('line')
            .attr('x1', x(medXG)).attr('x2', x(medXG))
            .attr('y1', 0).attr('y2', h)
            .style('stroke', c.dim).style('stroke-dasharray', '6,4')
            .style('opacity', 0.35);
        g.append('line')
            .attr('x1', 0).attr('x2', w)
            .attr('y1', y(medFE)).attr('y2', y(medFE))
            .style('stroke', c.dim).style('stroke-dasharray', '6,4')
            .style('opacity', 0.35);

        // Axes
        var xAxis = d3.axisBottom(x).ticks(6);
        var yAxis = d3.axisLeft(y).ticks(5);

        g.append('g').attr('transform', 'translate(0,' + h + ')').call(xAxis)
            .call(function (a) {
                a.selectAll('text').style('fill', c.muted).style('font-size', '10px');
                a.selectAll('line').style('stroke', c.border);
                a.select('.domain').style('stroke', c.border);
            });
        g.append('g').call(yAxis)
            .call(function (a) {
                a.selectAll('text').style('fill', c.muted).style('font-size', '10px');
                a.selectAll('line').style('stroke', c.border);
                a.select('.domain').style('stroke', c.border);
            });

        // Axis labels
        svg.append('text')
            .attr('x', margin.left + w / 2).attr('y', H - 8)
            .attr('text-anchor', 'middle')
            .style('fill', c.muted).style('font-size', '11px')
            .text('Expected Goals (xG)');

        svg.append('text')
            .attr('transform', 'rotate(-90)')
            .attr('x', -(margin.top + h / 2)).attr('y', 14)
            .attr('text-anchor', 'middle')
            .style('fill', c.muted).style('font-size', '11px')
            .text('Finishing Efficiency Score');

        // Title
        svg.append('text')
            .attr('x', margin.left).attr('y', 16)
            .style('fill', c.text).style('font-size', '13px')
            .style('font-weight', '700').style('font-family', '"Syne", sans-serif')
            .text('H\u2013R Diagram: Efficiency vs Expected Goals');

        svg.append('text')
            .attr('x', margin.left).attr('y', 30)
            .style('fill', c.dim).style('font-size', '9px')
            .text('Bubble size = goals scored');

        // Tooltip
        var chromatic = _getSkin() === 'chromatic';
        var tip = d3.select(el).append('div')
            .style('position', 'absolute').style('pointer-events', 'none')
            .style('background', isDark ? 'rgba(10,14,26,0.95)' : 'rgba(255,255,255,0.97)')
            .style('border', '1px solid ' + (chromatic ? (c.brd2 || c.border) : c.border))
            .style('border-radius', chromatic ? '7px' : '6px')
            .style('padding', '10px 14px').style('font-size', '11px')
            .style('line-height', '1.6').style('color', c.text)
            .style('box-shadow', chromatic ? '0 8px 24px rgba(0,0,0,0.4)' : '0 4px 12px rgba(0,0,0,0.25)')
            .style('display', 'none').style('z-index', '20')
            .style('max-width', chromatic ? '210px' : '240px');

        // Bubbles
        var bubbles = g.selectAll('.hr-bubble')
            .data(players.filter(function (d) { return d.xG != null && d['Finishing Efficiency'] != null; }))
            .enter().append('circle')
            .attr('class', 'hr-bubble')
            .attr('cx', function (d) { return x(d.xG); })
            .attr('cy', function (d) { return y(d['Finishing Efficiency']); })
            .attr('r', 0)
            .style('fill', function (d) { return lc(d.League, isDark); })
            .style('fill-opacity', 0.55)
            .style('stroke', function (d) { return lc(d.League, isDark); })
            .style('stroke-opacity', 0.8)
            .style('stroke-width', 1)
            .style('cursor', 'pointer');

        bubbles.transition().duration(600).delay(function (d, i) { return i * 2; })
            .attr('r', function (d) { return r(d.Gls || 0); });

        bubbles.on('mouseover', function (ev, d) {
            d3.select(this).style('fill-opacity', 0.9).style('stroke-width', 2);
            tip.style('display', 'block').html(
                '<b style="color:' + lc(d.League, isDark) + '">' + d.Player + '</b><br>' +
                d.Squad + ' · ' + d.League + '<br>' +
                '<span style="color:' + c.muted + '">FES:</span> ' + (d['Finishing Efficiency'] || 0).toFixed(2) +
                ' · <span style="color:' + c.muted + '">xG:</span> ' + (d.xG || 0).toFixed(1) +
                ' · <span style="color:' + c.muted + '">Goals:</span> ' + (d.Gls || 0)
            );
        }).on('mousemove', function (ev) {
            var bounds = el.getBoundingClientRect();
            var px = ev.clientX - bounds.left + 14;
            var py = ev.clientY - bounds.top - 10;
            if (px + 200 > bounds.width) px = ev.clientX - bounds.left - 220;
            tip.style('left', px + 'px').style('top', py + 'px');
        }).on('mouseout', function () {
            d3.select(this).style('fill-opacity', 0.55).style('stroke-width', 1);
            tip.style('display', 'none');
        }).on('click', function (ev, d) {
            if (typeof window._feClickPlayer === 'function') {
                window._feClickPlayer(d);
            }
        });

        // Legend
        var leagues = {};
        players.forEach(function (d) { leagues[d.League] = true; });
        var leagueList = Object.keys(leagues).sort();

        var legG = svg.append('g')
            .attr('transform', 'translate(' + (margin.left + 4) + ',' + (H - 8) + ')');
        // Use bottom-right for size legend
        var sizeG = svg.append('g')
            .attr('transform', 'translate(' + (W - margin.right - 120) + ',' + (margin.top + 8) + ')');

        var lx = 0;
        leagueList.forEach(function (lg) {
            legG.append('circle').attr('cx', lx + 5).attr('cy', -3).attr('r', 4)
                .style('fill', lc(lg, isDark)).style('opacity', 0.7);
            var txt = legG.append('text').attr('x', lx + 13).attr('y', 1)
                .style('fill', c.muted).style('font-size', '9px')
                .text(lg);
            lx += (txt.node().getComputedTextLength() || 60) + 22;
        });

        // Size legend
        var sizes = [5, Math.round(glsMax / 2), glsMax];
        sizeG.append('text').attr('x', 0).attr('y', -4)
            .style('fill', c.dim).style('font-size', '8px')
            .style('text-transform', 'uppercase').style('letter-spacing', '0.5px')
            .text('Goals');
        var sx = 0;
        sizes.forEach(function (s) {
            var rad = r(s);
            sizeG.append('circle')
                .attr('cx', sx + rad + 4).attr('cy', 14 + rad)
                .attr('r', rad)
                .style('fill', 'none').style('stroke', c.dim)
                .style('stroke-dasharray', '2,2');
            sizeG.append('text')
                .attr('x', sx + rad + 4).attr('y', 14 + rad * 2 + 12)
                .attr('text-anchor', 'middle')
                .style('fill', c.dim).style('font-size', '8px')
                .text(s);
            sx += rad * 2 + 14;
        });
    };

})();
