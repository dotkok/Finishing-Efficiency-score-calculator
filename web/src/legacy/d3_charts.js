/* Copied from assets/d3_charts.js at af46d26 for the static build (Round 2).
 * The Dash app loads the original as a classic script; this copy runs as an
 * ES module after src/legacy/setup.ts has put d3 and simple-statistics on
 * window. Changes from the original are marked [static]. Rounds 3+ replace
 * these renderers; until then, edit both copies or neither. */
/**
 * d3_charts.js — D3 v7 chart renderers for Finishing Efficiency Dashboard
 *
 * Three charts:
 *   _FE.renderBubble(id, players, theme)     — xG × Goals scatter, size=shots, colour=FE
 *   _FE.renderBeeswarm(id, players, theme)   — per-league force-beeswarm, x=FE score
 *   _FE.renderPerformance(id, players, theme)— diverging bars: Goals − xG differential
 *
 * All charts:
 *   • Animate on entry
 *   • Hover tooltip with full player stats
 *   • Click opens the Dash player-modal via _feClickPlayer()
 *   • Fully theme-aware (dark / light)
 */
'use strict';

(function () {

    // ── Skin detection ─────────────────────────────────────────────────────────
    function _getSkin() {
        var pw = document.getElementById('pw');
        return pw && pw.dataset.skin === 'chromatic' ? 'chromatic' : 'default';
    }

    // ── Theme tokens ──────────────────────────────────────────────────────────
    function tok(isDark, skin) {
        var sk = skin || _getSkin();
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
                green:   isDark ? '#12d990' : '#059669',
                red:     isDark ? '#ef4560' : '#dc2626',
                amber:   '#f0a428',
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
            green:   isDark ? '#10b981' : '#059669',
            red:     isDark ? '#ef4444' : '#dc2626',
            amber:   '#f59e0b',
        };
    }

    const LC = {
        dark:  { 'Premier League': '#00d4ff', 'La Liga': '#f59e0b', 'Bundesliga': '#ef4444', 'Serie A': '#34d399', 'Ligue 1': '#a78bfa' },
        light: { 'Premier League': '#0891b2', 'La Liga': '#d97706', 'Bundesliga': '#dc2626', 'Serie A': '#059669', 'Ligue 1': '#7c3aed' },
    };
    function lc(league, isDark) {
        return (isDark ? LC.dark : LC.light)[league] || (isDark ? '#00d4ff' : '#0891b2');
    }

    // FE colour scale: navy → deep-blue → purple → cyan/indigo → amber
    const FE_CS = ['#0a0e1a', '#1e3a5f', '#7c3aed', '#00d4ff', '#f59e0b'];
    const FE_CS_CHROMATIC = ['#07070c', '#1e3a5f', '#7c3aed', '#4c68f5', '#f0a428'];

    function feColorScale(extent) {
        var cs = _getSkin() === 'chromatic' ? FE_CS_CHROMATIC : FE_CS;
        return d3.scaleSequential().domain(extent)
            .interpolator(d3.interpolateRgbBasis(cs));
    }

    // ── Tooltip ───────────────────────────────────────────────────────────────
    function makeTip(el, isDark, skin) {
        var sk = skin || _getSkin();
        var chromatic = sk === 'chromatic';
        const c = tok(isDark, sk);
        var tip = d3.select(el).append('div')
            .style('position', 'absolute')
            .style('pointer-events', 'none')
            .style('opacity', 0)
            .style('background', c.surface)
            .style('border', chromatic ? ('1px solid ' + c.brd2) : ('1px solid ' + c.accent))
            .style('border-radius', chromatic ? '7px' : '4px')
            .style('padding', '10px 14px')
            .style('font-family', '"IBM Plex Mono", monospace')
            .style('font-size', '11px')
            .style('color', c.text)
            .style('z-index', 500)
            .style('min-width', chromatic ? '210px' : '190px')
            .style('line-height', '1.55')
            .style('box-shadow', chromatic ? '0 8px 24px rgba(0,0,0,0.4)' : '0 8px 32px rgba(0,0,0,0.5)');
        if (!chromatic) {
            tip.style('border-left', '3px solid ' + c.accent);
        }
        return tip;
    }

    function tipHTML(d, isDark) {
        const sk  = _getSkin();
        const c   = tok(isDark, sk);
        const col = lc(d.League, isDark);
        const fe  = parseFloat(d['Finishing Efficiency']);
        const diff = (+d.Gls - +d.xG);
        const over = diff >= 0;
        const pct  = parseFloat(d.Percentile || 0);
        const tier = pct >= 90 ? ['Elite', c.amber]
                   : pct >= 75 ? ['Above Avg', c.green]
                   : pct >= 50 ? ['Average', c.accent]
                   :             ['Below Avg', c.muted];
        return `
<div style="font-family:'Syne',sans-serif;font-weight:800;font-size:13px;color:${c.text};margin-bottom:3px">${d.Player}</div>
<div style="font-size:9px;color:${c.muted};margin-bottom:8px;letter-spacing:.05em">${d.Squad} · <span style="color:${col}">${d.League}</span></div>
<div style="display:grid;grid-template-columns:1fr 1fr;gap:6px 12px;margin-bottom:8px">
  <div><div style="font-size:8px;text-transform:uppercase;letter-spacing:.12em;color:${c.dim}">Goals</div>
       <div style="font-size:17px;font-weight:800;font-family:'Syne',sans-serif;color:${c.text}">${d.Gls}</div></div>
  <div><div style="font-size:8px;text-transform:uppercase;letter-spacing:.12em;color:${c.dim}">xG</div>
       <div style="font-size:17px;font-weight:800;font-family:'Syne',sans-serif;color:${c.text}">${(+d.xG).toFixed(2)}</div></div>
  <div><div style="font-size:8px;text-transform:uppercase;letter-spacing:.12em;color:${c.dim}">Shots</div>
       <div style="font-size:15px;font-weight:700;font-family:'Syne',sans-serif;color:${c.text}">${d.Sh}</div></div>
  <div><div style="font-size:8px;text-transform:uppercase;letter-spacing:.12em;color:${c.dim}">FE Score</div>
       <div style="font-size:15px;font-weight:700;font-family:'Syne',sans-serif;color:${col}">${fe.toFixed(2)}</div></div>
</div>
<div style="display:flex;gap:6px;align-items:center;margin-bottom:6px">
  <span style="background:${tier[1]}20;border:1px solid ${tier[1]};color:${tier[1]};
    font-size:8px;font-weight:600;letter-spacing:.1em;text-transform:uppercase;
    padding:1px 7px;border-radius:2px">${tier[0]}</span>
  <span style="color:${c.dim};font-size:9px">#${d.Rank} overall · ${pct.toFixed(0)}th pct</span>
</div>
<div style="font-size:9px;color:${over ? c.green : c.red};letter-spacing:.03em">
  ${over ? '▲ Outperforming' : '▼ Underperforming'} xG by ${Math.abs(diff).toFixed(2)} goals
</div>`;
    }

    // ── Click → Dash modal ────────────────────────────────────────────────────
    function clickPlayer(d) {
        // [static] no Dash here: the React app sets window._feClickPlayer
        if (typeof window._feClickPlayer === 'function') { window._feClickPlayer(d); return; }
        window._d3ClickData = d;
        // Dash 4 set_props (preferred)
        if (window.dash_clientside && window.dash_clientside.set_props) {
            window.dash_clientside.set_props('d3-click-store', { data: d });
        } else {
            // Fallback: trigger hidden button → clientside callback reads window._d3ClickData
            var btn = document.getElementById('_d3-click-trigger');
            if (btn) btn.click();
        }
    }

    // ── Shared axis styler ────────────────────────────────────────────────────
    function styleAxis(sel, c) {
        sel.select('.domain').style('stroke', c.border);
        sel.selectAll('.tick text')
            .style('fill', c.muted)
            .style('font-size', '9px')
            .style('font-family', '"IBM Plex Mono", monospace');
        sel.selectAll('.tick line').style('stroke', c.border);
    }

    // ── Colour-bar legend ─────────────────────────────────────────────────────
    function colorBar(svg, W, marginRight, h, marginTop, isDark) {
        const sk   = _getSkin();
        const uid  = 'cb' + Math.random().toString(36).slice(2);
        const defs = svg.append('defs');
        const grad = defs.append('linearGradient').attr('id', uid).attr('gradientTransform', 'rotate(90)');
        var stops = sk === 'chromatic'
            ? [['0%','#f0a428'],['25%','#4c68f5'],['55%','#7c3aed'],['80%','#1e3a5f'],['100%','#07070c']]
            : [['0%','#f59e0b'],['25%','#00d4ff'],['55%','#7c3aed'],['80%','#1e3a5f'],['100%','#0a0e1a']];
        stops.forEach(([o,col]) => grad.append('stop').attr('offset',o).attr('stop-color',col));
        const c  = tok(isDark, sk);
        const cx = W - marginRight + 18;
        const cy = marginTop + h / 2 - 60;
        svg.append('rect').attr('x',cx).attr('y',cy).attr('width',7).attr('height',120)
            .attr('rx',2).style('fill',`url(#${uid})`);
        svg.append('text').attr('x',cx+10).attr('y',cy+8)
            .style('fill','#f59e0b').style('font-size','8px').style('font-family','"IBM Plex Mono",monospace').text('High FE');
        svg.append('text').attr('x',cx+10).attr('y',cy+120)
            .style('fill',c.muted).style('font-size','8px').style('font-family','"IBM Plex Mono",monospace').text('Low FE');
        svg.append('text').attr('x',cx+3).attr('y',cy-6).attr('text-anchor','middle')
            .style('fill',c.dim).style('font-size','8px').style('font-family','"IBM Plex Mono",monospace').text('FE');
    }

    // ─────────────────────────────────────────────────────────────────────────
    //  CHART 1 — BUBBLE SCATTER  (xG × Goals · size=shots · colour=FE)
    // ─────────────────────────────────────────────────────────────────────────
    window._FE = window._FE || {};

    window._FE.renderBubble = function (containerId, players, theme) {
        const el = document.getElementById(containerId);
        if (!el || !players || !players.length) return;
        const isDark = theme !== 'light';
        const c = tok(isDark);

        const W = el.clientWidth || 620;
        const H = 400;
        const m = { top: 34, right: 82, bottom: 54, left: 54 };
        const w = W - m.left - m.right;
        const h = H - m.top - m.bottom;

        d3.select(el).selectAll('*').remove();
        el.style.position = 'relative';

        const svg = d3.select(el).append('svg')
            .attr('width', W).attr('height', H)
            .style('background', c.bg).style('display','block');

        const g = svg.append('g').attr('transform', `translate(${m.left},${m.top})`);

        const xMax = d3.max(players, d => +d.xG)  * 1.12;
        const yMax = d3.max(players, d => +d.Gls) * 1.12;
        const xSc  = d3.scaleLinear().domain([0, xMax]).range([0, w]);
        const ySc  = d3.scaleLinear().domain([0, yMax]).range([h, 0]);

        const feExt  = d3.extent(players, d => +d['Finishing Efficiency']);
        const colSc  = feColorScale(feExt);
        const maxSh  = d3.max(players, d => +d.Sh) || 1;
        const rOf    = d => 3.5 + (+d.Sh / maxSh) * 18;

        // Grid lines
        g.append('g').call(d3.axisLeft(ySc).tickSize(-w).tickFormat(''))
            .call(sel => { sel.select('.domain').remove(); sel.selectAll('line').style('stroke', c.grid).style('stroke-width','1'); });

        // Diagonal  Goals = xG
        const dMax = Math.min(xMax, yMax);
        g.append('line')
            .attr('x1', xSc(0)).attr('y1', ySc(0))
            .attr('x2', xSc(dMax)).attr('y2', ySc(dMax))
            .style('stroke', c.border).style('stroke-dasharray','5,4').style('stroke-width', 1.5);
        g.append('text')
            .attr('x', xSc(dMax * 0.72)).attr('y', ySc(dMax * 0.79))
            .attr('transform', `rotate(-44,${xSc(dMax*0.72)},${ySc(dMax*0.79)})`)
            .style('fill', c.dim).style('font-size','9px').style('font-family','"IBM Plex Mono",monospace')
            .text('Goals = xG');

        // Axes
        g.append('g').attr('transform',`translate(0,${h})`).call(d3.axisBottom(xSc).ticks(6))
            .call(sel => styleAxis(sel, c));
        g.append('g').call(d3.axisLeft(ySc).ticks(5))
            .call(sel => styleAxis(sel, c));

        // Axis labels
        g.append('text').attr('x',w/2).attr('y',h+44).attr('text-anchor','middle')
            .style('fill',c.muted).style('font-size','10px').style('font-family','"IBM Plex Mono",monospace')
            .text('Expected Goals (xG)');
        g.append('text').attr('transform','rotate(-90)').attr('x',-h/2).attr('y',-42)
            .attr('text-anchor','middle')
            .style('fill',c.muted).style('font-size','10px').style('font-family','"IBM Plex Mono",monospace')
            .text('Actual Goals');

        // Tooltip
        const tip = makeTip(el, isDark);

        // ── Bubbles — enter from origin, fly to position ──
        const circles = g.selectAll('circle.bub')
            .data(players, d => d.Player)
            .enter().append('circle').attr('class','bub')
            .attr('cx', xSc(0)).attr('cy', ySc(0)).attr('r', 0)
            .style('fill',    d => colSc(+d['Finishing Efficiency']))
            .style('stroke',  isDark ? 'rgba(255,255,255,0.14)' : 'rgba(0,0,0,0.09)')
            .style('stroke-width', 0.6)
            .style('cursor','pointer')
            .style('opacity', 0.82);

        circles.transition()
            .delay((d, i) => i * 1.8)
            .duration(720)
            .ease(d3.easeCubicOut)
            .attr('cx', d => xSc(+d.xG))
            .attr('cy', d => ySc(+d.Gls))
            .attr('r',  d => rOf(d));

        circles
            .on('mouseover', function (ev, d) {
                d3.select(this).raise()
                    .transition().duration(120)
                    .attr('r', rOf(d) * 1.5)
                    .style('stroke', c.accent).style('stroke-width', 2);
                tip.style('opacity', 1).html(tipHTML(d, isDark));
            })
            .on('mousemove', function (ev) {
                const [mx, my] = d3.pointer(ev, el);
                tip.style('left', (mx + 14) + 'px').style('top', (my - 14) + 'px');
            })
            .on('mouseout', function (ev, d) {
                d3.select(this).transition().duration(120)
                    .attr('r', rOf(d))
                    .style('stroke', isDark ? 'rgba(255,255,255,0.14)' : 'rgba(0,0,0,0.09)')
                    .style('stroke-width', 0.6);
                tip.style('opacity', 0);
            })
            .on('click', (ev, d) => clickPlayer(d));

        // Colour-bar legend
        colorBar(svg, W, m.right, h, m.top, isDark);

        // Title
        svg.append('text').attr('x', m.left).attr('y', 18)
            .style('fill', c.muted).style('font-size','10px')
            .style('font-family','"IBM Plex Mono",monospace').style('letter-spacing','.1em')
            .text('GOALS vs xG  ·  bubble size = shots  ·  colour = finishing efficiency');

        // Overperform/underperform zone labels
        g.append('text').attr('x', w - 4).attr('y', 14).attr('text-anchor','end')
            .style('fill', c.green).style('font-size','8px').style('font-family','"IBM Plex Mono",monospace')
            .style('opacity', 0.7).text('▲ Outperforming xG');
        g.append('text').attr('x', 4).attr('y', h - 8)
            .style('fill', c.red).style('font-size','8px').style('font-family','"IBM Plex Mono",monospace')
            .style('opacity', 0.7).text('▼ Underperforming xG');
    };


    // ─────────────────────────────────────────────────────────────────────────
    //  CHART 2 — BEESWARM  (per-league rows · x=FE · force simulation · size=shots)
    // ─────────────────────────────────────────────────────────────────────────
    window._FE.renderBeeswarm = function (containerId, players, theme) {
        const el = document.getElementById(containerId);
        if (!el || !players || !players.length) return;
        const isDark = theme !== 'light';
        const c = tok(isDark);

        const leagues = [...new Set(players.map(d => d.League))].sort();
        const W   = el.clientWidth || 420;
        const ROW = 120;
        const H   = leagues.length * ROW + 68;
        const m   = { top: 40, right: 20, bottom: 38, left: 110 };
        const w   = W - m.left - m.right;

        d3.select(el).selectAll('*').remove();
        el.style.position = 'relative';

        const svg = d3.select(el).append('svg')
            .attr('width', W).attr('height', H)
            .style('background', c.bg).style('display','block');
        const g = svg.append('g').attr('transform', `translate(${m.left},${m.top})`);

        const feExt  = d3.extent(players, d => +d['Finishing Efficiency']);
        const xSc    = d3.scaleLinear().domain(feExt).range([0, w]).nice();
        const colSc  = feColorScale(feExt);

        // X axis
        g.append('g').attr('transform', `translate(0,${leagues.length * ROW})`)
            .call(d3.axisBottom(xSc).ticks(5))
            .call(sel => styleAxis(sel, c));
        g.append('text').attr('x', w/2).attr('y', leagues.length * ROW + 30).attr('text-anchor','middle')
            .style('fill',c.muted).style('font-size','10px').style('font-family','"IBM Plex Mono",monospace')
            .text('Finishing Efficiency Score');

        const tip = makeTip(el, isDark);

        leagues.forEach((league, li) => {
            const cy0 = li * ROW + ROW / 2;
            const col = lc(league, isDark);
            const lP  = players.filter(d => d.League === league);
            const mxSh= d3.max(lP, d => +d.Sh) || 1;

            // Divider
            if (li > 0) {
                g.append('line').attr('x1',0).attr('y1', li * ROW).attr('x2',w).attr('y2', li * ROW)
                    .style('stroke', c.border).style('stroke-width',1);
            }

            // League label (left margin)
            const words = league.split(' ');
            svg.append('text')
                .attr('x', m.left - 10).attr('y', m.top + cy0 - (words.length > 1 ? 6 : 0))
                .attr('text-anchor','end')
                .style('fill', col).style('font-size','9px')
                .style('font-family','"IBM Plex Mono",monospace')
                .style('font-weight','600').style('letter-spacing','.06em')
                .text(words[0].toUpperCase());
            if (words.length > 1) {
                svg.append('text')
                    .attr('x', m.left - 10).attr('y', m.top + cy0 + 8)
                    .attr('text-anchor','end')
                    .style('fill', col).style('font-size','9px')
                    .style('font-family','"IBM Plex Mono",monospace')
                    .style('font-weight','600').style('letter-spacing','.06em')
                    .text(words.slice(1).join(' ').toUpperCase());
            }

            // Player count badge
            svg.append('text')
                .attr('x', m.left - 10).attr('y', m.top + cy0 + 22)
                .attr('text-anchor','end')
                .style('fill', c.dim).style('font-size','8px').style('font-family','"IBM Plex Mono",monospace')
                .text(`n=${lP.length}`);

            // Force simulation (pre-computed, no live animation)
            const nodes = lP.map(d => ({
                ...d,
                fx: null,
                fy: null,
                _x: xSc(+d['Finishing Efficiency']),
                _r: 4 + (+d.Sh / mxSh) * 7,
            }));

            const sim = d3.forceSimulation(nodes)
                .force('x', d3.forceX(n => xSc(+n['Finishing Efficiency'])).strength(1.0))
                .force('y', d3.forceY(cy0).strength(0.4))
                .force('collide', d3.forceCollide(n => n._r + 1.2).iterations(4))
                .stop();
            for (let t = 0; t < 150; t++) sim.tick();

            // Draw dots
            const dots = g.selectAll(`circle.b${li}`)
                .data(nodes).enter().append('circle').attr(`class`,`b${li}`)
                .attr('cx', n => n._x).attr('cy', cy0)
                .attr('r', 0)
                .style('fill',  n => colSc(+n['Finishing Efficiency']))
                .style('stroke', isDark ? 'rgba(255,255,255,0.08)' : 'rgba(0,0,0,0.06)')
                .style('stroke-width', 0.4)
                .style('cursor','pointer')
                .style('opacity', 0.88);

            dots.transition()
                .delay((n, i) => i * 4 + li * 60)
                .duration(550).ease(d3.easeBounceOut)
                .attr('cy', n => n.y)
                .attr('r',  n => n._r);

            dots
                .on('mouseover', function (ev, n) {
                    d3.select(this).raise().transition().duration(120)
                        .attr('r', n._r * 1.7).style('stroke', col).style('stroke-width', 1.5);
                    tip.style('opacity',1).html(tipHTML(n, isDark));
                })
                .on('mousemove', function (ev) {
                    const [mx, my] = d3.pointer(ev, el);
                    tip.style('left',(mx+14)+'px').style('top',(my-14)+'px');
                })
                .on('mouseout', function (ev, n) {
                    d3.select(this).transition().duration(120)
                        .attr('r', n._r)
                        .style('stroke', isDark ? 'rgba(255,255,255,0.08)' : 'rgba(0,0,0,0.06)')
                        .style('stroke-width', 0.4);
                    tip.style('opacity',0);
                })
                .on('click', (ev, n) => clickPlayer(n));

            // Mean dashed line
            const mean = d3.mean(lP, d => +d['Finishing Efficiency']);
            g.append('line')
                .attr('x1', xSc(mean)).attr('y1', cy0 - ROW * 0.42)
                .attr('x2', xSc(mean)).attr('y2', cy0 + ROW * 0.42)
                .style('stroke', col).style('stroke-width', 1.5)
                .style('stroke-dasharray','3,2').style('opacity',0.6);

            // Mean label
            g.append('text').attr('x', xSc(mean)).attr('y', cy0 - ROW * 0.42 - 5)
                .attr('text-anchor','middle')
                .style('fill', col).style('font-size','8px').style('font-family','"IBM Plex Mono",monospace')
                .style('opacity',0.8)
                .text(`μ ${mean.toFixed(2)}`);
        });

        // Title
        svg.append('text').attr('x', m.left).attr('y', 20)
            .style('fill', c.muted).style('font-size','10px')
            .style('font-family','"IBM Plex Mono",monospace').style('letter-spacing','.1em')
            .text('EFFICIENCY DISTRIBUTION  ·  per league  ·  dot size = shots');
    };


    // ─────────────────────────────────────────────────────────────────────────
    //  CHART 3 — xG PERFORMANCE  (diverging bars: Goals − xG · top 40 by FE)
    //  Shows who is over/underperforming their expected goals
    // ─────────────────────────────────────────────────────────────────────────
    window._FE.renderPerformance = function (containerId, players, theme) {
        const el = document.getElementById(containerId);
        if (!el || !players || !players.length) return;
        const isDark = theme !== 'light';
        const c = tok(isDark);

        // Top 40 by FE score
        const data = [...players]
            .sort((a, b) => +b['Finishing Efficiency'] - +a['Finishing Efficiency'])
            .slice(0, 40);

        const BAR = 14;
        const GAP = 5;
        const W   = el.clientWidth || 620;
        const m   = { top: 52, right: 150, bottom: 36, left: 148 };
        const w   = W - m.left - m.right;
        const H   = data.length * (BAR + GAP) + m.top + m.bottom;

        d3.select(el).selectAll('*').remove();
        el.style.position = 'relative';

        const svg = d3.select(el).append('svg')
            .attr('width', W).attr('height', H)
            .style('background', c.bg).style('display','block');
        const g = svg.append('g').attr('transform', `translate(${m.left},${m.top})`);

        const diffExt = d3.extent(data, d => +d.Gls - +d.xG);
        const absMax  = Math.max(Math.abs(diffExt[0]), Math.abs(diffExt[1])) * 1.12;
        const xSc     = d3.scaleLinear().domain([-absMax, absMax]).range([0, w]);
        const feExt   = d3.extent(data, d => +d['Finishing Efficiency']);
        const colSc   = feColorScale(feExt);

        // Zero line
        g.append('line')
            .attr('x1', xSc(0)).attr('y1', -8)
            .attr('x2', xSc(0)).attr('y2', data.length * (BAR + GAP))
            .style('stroke', c.border).style('stroke-width', 1.5);

        // X axis
        g.append('g').attr('transform',`translate(0,${data.length*(BAR+GAP)})`)
            .call(d3.axisBottom(xSc).ticks(6).tickFormat(d => (d > 0 ? '+' : '') + d.toFixed(1)))
            .call(sel => styleAxis(sel, c));

        // Zone labels above zero line
        g.append('text').attr('x', xSc(0) - 10).attr('y', -18).attr('text-anchor','end')
            .style('fill', c.red).style('font-size','9px').style('font-family','"IBM Plex Mono",monospace')
            .text('← Underperforming xG');
        g.append('text').attr('x', xSc(0) + 10).attr('y', -18).attr('text-anchor','start')
            .style('fill', c.green).style('font-size','9px').style('font-family','"IBM Plex Mono",monospace')
            .text('Outperforming xG →');

        const tip = makeTip(el, isDark);

        data.forEach((d, i) => {
            const diff = +d.Gls - +d.xG;
            const y    = i * (BAR + GAP);
            const col  = diff >= 0 ? c.green : c.red;
            const barX = diff >= 0 ? xSc(0) : xSc(diff);
            const barW = Math.abs(xSc(diff) - xSc(0));
            const league = lc(d.League, isDark);

            // League colour left-edge strip (3 px)
            g.append('rect').attr('x',-3).attr('y',y)
                .attr('width',3).attr('height',BAR)
                .style('fill', league).attr('rx',0);

            // Bar (animated)
            const bar = g.append('rect')
                .attr('x', xSc(0)).attr('y', y)
                .attr('width', 0).attr('height', BAR)
                .attr('rx', 2)
                .style('fill', col).style('opacity', 0.72);

            bar.transition()
                .delay(i * 9).duration(480).ease(d3.easeExpOut)
                .attr('x', barX).attr('width', barW);

            // FE score dot at bar end
            const dotX = diff >= 0 ? barX + barW : barX;
            g.append('circle')
                .attr('cx', dotX).attr('cy', y + BAR / 2)
                .attr('r', 5)
                .style('fill', colSc(+d['Finishing Efficiency']))
                .style('stroke', c.bg).style('stroke-width', 1.2)
                .style('opacity', 0)
                .transition().delay(i * 9 + 380).duration(250).style('opacity', 1);

            // Player name (left)
            const lastName = d.Player.split(' ').slice(-1)[0];
            g.append('text')
                .attr('x', -10).attr('y', y + BAR / 2 + 4)
                .attr('text-anchor','end')
                .style('fill', c.muted).style('font-size','10px')
                .style('font-family','"IBM Plex Mono",monospace')
                .style('opacity', 0)
                .text(lastName)
                .transition().delay(i * 9).duration(250).style('opacity', 1);

            // FE score + goals label (right)
            g.append('text')
                .attr('x', w + 8).attr('y', y + BAR / 2 + 4)
                .attr('text-anchor','start')
                .style('fill', c.muted).style('font-size','9px')
                .style('font-family','"IBM Plex Mono",monospace')
                .style('opacity', 0)
                .text(`FE ${(+d['Finishing Efficiency']).toFixed(2)}  ${d.Gls}G / ${(+d.xG).toFixed(1)}xG`)
                .transition().delay(i * 9 + 200).duration(250).style('opacity', 1);

            // Diff value on bar
            if (barW > 22) {
                g.append('text')
                    .attr('x', diff >= 0 ? barX + barW - 4 : barX + 4)
                    .attr('y', y + BAR / 2 + 4)
                    .attr('text-anchor', diff >= 0 ? 'end' : 'start')
                    .style('fill', isDark ? 'rgba(255,255,255,0.6)' : 'rgba(0,0,0,0.5)')
                    .style('font-size','8px').style('font-family','"IBM Plex Mono",monospace')
                    .style('opacity',0)
                    .text((diff >= 0 ? '+' : '') + diff.toFixed(2))
                    .transition().delay(i * 9 + 350).duration(250).style('opacity',1);
            }

            // Invisible hover row
            g.append('rect')
                .attr('x', 0).attr('y', y)
                .attr('width', w).attr('height', BAR)
                .style('fill','transparent').style('cursor','pointer')
                .on('mouseover', function(ev) { tip.style('opacity',1).html(tipHTML(d, isDark)); })
                .on('mousemove', function(ev) {
                    const [mx, my] = d3.pointer(ev, el);
                    tip.style('left',(mx+14)+'px').style('top',(my-14)+'px');
                })
                .on('mouseout', () => tip.style('opacity',0))
                .on('click', () => clickPlayer(d));
        });

        // Title
        svg.append('text').attr('x', m.left).attr('y', 22)
            .style('fill', c.muted).style('font-size','10px')
            .style('font-family','"IBM Plex Mono",monospace').style('letter-spacing','.1em')
            .text('xG PERFORMANCE  ·  goals vs expected goals  ·  top 40 by finishing efficiency');
        svg.append('text').attr('x', m.left).attr('y', 36)
            .style('fill', c.dim).style('font-size','9px')
            .style('font-family','"IBM Plex Mono",monospace')
            .text('dot = FE score  ·  left strip = league colour  ·  click row to open player card');
    };


    // ─────────────────────────────────────────────────────────────────────────
    //  CHART 4 — EFFICIENCY SCATTER  (Goals × FE · size=xG · trendline)
    //  Requirement (i): high goal scorers have high finishing efficiency
    // ─────────────────────────────────────────────────────────────────────────
    window._FE.renderEfficiencyScatter = function (containerId, players, theme) {
        var el = document.getElementById(containerId);
        if (!el || !players || !players.length) return;
        var isDark = theme !== 'light';
        var c = tok(isDark);

        var W = el.clientWidth || 620;
        var H = 400;
        var m = { top: 34, right: 60, bottom: 54, left: 60 };
        var w = W - m.left - m.right;
        var h = H - m.top - m.bottom;

        d3.select(el).selectAll('*').remove();
        el.style.position = 'relative';

        var svg = d3.select(el).append('svg')
            .attr('width', W).attr('height', H)
            .style('background', c.bg).style('display', 'block');
        var g = svg.append('g').attr('transform', 'translate(' + m.left + ',' + m.top + ')');

        var xMax = d3.max(players, function (d) { return +d.Gls; }) * 1.12;
        var yMax = d3.max(players, function (d) { return +d['Finishing Efficiency']; }) * 1.12;
        var xSc = d3.scaleLinear().domain([0, xMax]).range([0, w]).nice();
        var ySc = d3.scaleLinear().domain([0, yMax]).range([h, 0]).nice();

        var feExt = d3.extent(players, function (d) { return +d['Finishing Efficiency']; });
        var colSc = feColorScale(feExt);
        var maxXg = d3.max(players, function (d) { return +d.xG; }) || 1;
        var rOf = function (d) { return 3.5 + (+d.xG / maxXg) * 16; };

        // Grid
        g.append('g').call(d3.axisLeft(ySc).tickSize(-w).tickFormat(''))
            .call(function (s) { s.select('.domain').remove(); s.selectAll('line').style('stroke', c.grid); });

        // Axes
        g.append('g').attr('transform', 'translate(0,' + h + ')').call(d3.axisBottom(xSc).ticks(6))
            .call(function (s) { styleAxis(s, c); });
        g.append('g').call(d3.axisLeft(ySc).ticks(5))
            .call(function (s) { styleAxis(s, c); });

        // Axis labels
        g.append('text').attr('x', w / 2).attr('y', h + 44).attr('text-anchor', 'middle')
            .style('fill', c.muted).style('font-size', '10px').style('font-family', '"IBM Plex Mono",monospace')
            .text('Goals Scored');
        g.append('text').attr('transform', 'rotate(-90)').attr('x', -h / 2).attr('y', -46)
            .attr('text-anchor', 'middle')
            .style('fill', c.muted).style('font-size', '10px').style('font-family', '"IBM Plex Mono",monospace')
            .text('Finishing Efficiency');

        // Regression trendline
        var reg = window._FE_UTIL && window._FE_UTIL.regression
            ? window._FE_UTIL.regression(players, 'Gls', 'Finishing Efficiency')
            : null;

        if (reg && reg.rSquared > 0) {
            var lineData = d3.range(0, xMax, xMax / 50).map(function (x) {
                return { x: x, y: reg.predict(x) };
            });
            var lineFn = d3.line()
                .x(function (d) { return xSc(d.x); })
                .y(function (d) { return ySc(Math.max(0, d.y)); });

            var path = g.append('path').datum(lineData)
                .attr('fill', 'none')
                .attr('stroke', c.accent).attr('stroke-width', 2.5)
                .attr('stroke-dasharray', '6,4').attr('opacity', 0.6)
                .attr('d', lineFn);

            // Animate the line drawing
            var len = path.node().getTotalLength();
            path.style('stroke-dasharray', len + ' ' + len)
                .style('stroke-dashoffset', len)
                .transition().duration(1000).ease(d3.easeCubicInOut)
                .style('stroke-dashoffset', 0)
                .on('end', function () {
                    d3.select(this).style('stroke-dasharray', '6,4');
                });

            // R² badge
            g.append('text').attr('x', w - 6).attr('y', 14).attr('text-anchor', 'end')
                .style('fill', c.muted).style('font-size', '9px')
                .style('font-family', '"IBM Plex Mono",monospace')
                .text('R\u00B2 = ' + reg.rSquared.toFixed(3));
        }

        // Tooltip
        var tip = makeTip(el, isDark);

        // Circles — enter from y=0, fly to position
        var circles = g.selectAll('circle.esc')
            .data(players, function (d) { return d.Player; })
            .enter().append('circle').attr('class', 'esc')
            .attr('cx', function (d) { return xSc(+d.Gls); })
            .attr('cy', ySc(0)).attr('r', 0)
            .style('fill', function (d) { return colSc(+d['Finishing Efficiency']); })
            .style('stroke', isDark ? 'rgba(255,255,255,0.14)' : 'rgba(0,0,0,0.09)')
            .style('stroke-width', 0.6).style('cursor', 'pointer').style('opacity', 0.82);

        circles.transition()
            .delay(function (d, i) { return 400 + i * 2; })
            .duration(720).ease(d3.easeCubicOut)
            .attr('cy', function (d) { return ySc(+d['Finishing Efficiency']); })
            .attr('r', function (d) { return rOf(d); });

        circles
            .on('mouseover', function (ev, d) {
                d3.select(this).raise().transition().duration(120)
                    .attr('r', rOf(d) * 1.5).style('stroke', c.accent).style('stroke-width', 2);
                tip.style('opacity', 1).html(tipHTML(d, isDark));
            })
            .on('mousemove', function (ev) {
                var pos = d3.pointer(ev, el);
                tip.style('left', (pos[0] + 14) + 'px').style('top', (pos[1] - 14) + 'px');
            })
            .on('mouseout', function (ev, d) {
                d3.select(this).transition().duration(120)
                    .attr('r', rOf(d))
                    .style('stroke', isDark ? 'rgba(255,255,255,0.14)' : 'rgba(0,0,0,0.09)')
                    .style('stroke-width', 0.6);
                tip.style('opacity', 0);
            })
            .on('click', function (ev, d) { clickPlayer(d); });

        // Colour-bar legend
        colorBar(svg, W, m.right, h, m.top, isDark);

        // Title
        svg.append('text').attr('x', m.left).attr('y', 18)
            .style('fill', c.muted).style('font-size', '10px')
            .style('font-family', '"IBM Plex Mono",monospace').style('letter-spacing', '.1em')
            .text('GOALS vs FINISHING EFFICIENCY  \u00b7  bubble size = xG  \u00b7  trendline shows correlation');
    };


    // ─────────────────────────────────────────────────────────────────────────
    //  CHART 5 — SHOTS vs GOALS REGRESSION  (Shots × Goals · colour=FE · R²)
    //  Requirement (ii): high shots correlate to higher goals
    // ─────────────────────────────────────────────────────────────────────────
    window._FE.renderShotsGoals = function (containerId, players, theme) {
        var el = document.getElementById(containerId);
        if (!el || !players || !players.length) return;
        var isDark = theme !== 'light';
        var c = tok(isDark);

        var W = el.clientWidth || 620;
        var H = 400;
        var m = { top: 34, right: 30, bottom: 54, left: 54 };
        var w = W - m.left - m.right;
        var h = H - m.top - m.bottom;

        d3.select(el).selectAll('*').remove();
        el.style.position = 'relative';

        var svg = d3.select(el).append('svg')
            .attr('width', W).attr('height', H)
            .style('background', c.bg).style('display', 'block');
        var g = svg.append('g').attr('transform', 'translate(' + m.left + ',' + m.top + ')');

        var xMax = d3.max(players, function (d) { return +d.Sh; }) * 1.12;
        var yMax = d3.max(players, function (d) { return +d.Gls; }) * 1.12;
        var xSc = d3.scaleLinear().domain([0, xMax]).range([0, w]).nice();
        var ySc = d3.scaleLinear().domain([0, yMax]).range([h, 0]).nice();

        var feExt = d3.extent(players, function (d) { return +d['Finishing Efficiency']; });
        var colSc = feColorScale(feExt);

        // Grid
        g.append('g').call(d3.axisLeft(ySc).tickSize(-w).tickFormat(''))
            .call(function (s) { s.select('.domain').remove(); s.selectAll('line').style('stroke', c.grid); });

        // Axes
        g.append('g').attr('transform', 'translate(0,' + h + ')').call(d3.axisBottom(xSc).ticks(6))
            .call(function (s) { styleAxis(s, c); });
        g.append('g').call(d3.axisLeft(ySc).ticks(5))
            .call(function (s) { styleAxis(s, c); });

        // Axis labels
        g.append('text').attr('x', w / 2).attr('y', h + 44).attr('text-anchor', 'middle')
            .style('fill', c.muted).style('font-size', '10px').style('font-family', '"IBM Plex Mono",monospace')
            .text('Shots Taken');
        g.append('text').attr('transform', 'rotate(-90)').attr('x', -h / 2).attr('y', -42)
            .attr('text-anchor', 'middle')
            .style('fill', c.muted).style('font-size', '10px').style('font-family', '"IBM Plex Mono",monospace')
            .text('Goals Scored');

        // Regression line
        var reg = window._FE_UTIL && window._FE_UTIL.regression
            ? window._FE_UTIL.regression(players, 'Sh', 'Gls')
            : null;

        if (reg && reg.rSquared > 0) {
            var lineData = d3.range(0, xMax, xMax / 50).map(function (x) {
                return { x: x, y: reg.predict(x) };
            });
            var lineFn = d3.line()
                .x(function (d) { return xSc(d.x); })
                .y(function (d) { return ySc(Math.max(0, d.y)); });

            var path = g.append('path').datum(lineData)
                .attr('fill', 'none')
                .attr('stroke', isDark ? '#ef4444' : '#dc2626')
                .attr('stroke-width', 3).attr('opacity', 0.7)
                .attr('d', lineFn);

            // Animate the line drawing first
            var len = path.node().getTotalLength();
            path.style('stroke-dasharray', len + ' ' + len)
                .style('stroke-dashoffset', len)
                .transition().duration(1000).ease(d3.easeCubicInOut)
                .style('stroke-dashoffset', 0);

            // R² badge
            g.append('text').attr('x', w - 6).attr('y', 14).attr('text-anchor', 'end')
                .style('fill', c.muted).style('font-size', '9px')
                .style('font-family', '"IBM Plex Mono",monospace')
                .text('R\u00B2 = ' + reg.rSquared.toFixed(3));

            // Slope annotation
            g.append('text').attr('x', w - 6).attr('y', 28).attr('text-anchor', 'end')
                .style('fill', c.dim).style('font-size', '8px')
                .style('font-family', '"IBM Plex Mono",monospace')
                .text('\u2248 1 goal per ' + Math.round(1 / Math.max(reg.slope, 0.001)) + ' shots');
        }

        // Tooltip
        var tip = makeTip(el, isDark);

        // Points — delayed to let regression line draw first
        g.selectAll('circle.sg')
            .data(players, function (d) { return d.Player; })
            .enter().append('circle').attr('class', 'sg')
            .attr('cx', function (d) { return xSc(+d.Sh); })
            .attr('cy', function (d) { return ySc(+d.Gls); })
            .attr('r', 0)
            .style('fill', function (d) { return colSc(+d['Finishing Efficiency']); })
            .style('stroke', isDark ? 'rgba(255,255,255,0.14)' : 'rgba(0,0,0,0.09)')
            .style('stroke-width', 0.6).style('cursor', 'pointer').style('opacity', 0.82)
            .on('mouseover', function (ev, d) {
                d3.select(this).raise().transition().duration(120)
                    .attr('r', 8).style('stroke', c.accent).style('stroke-width', 2);
                tip.style('opacity', 1).html(tipHTML(d, isDark));
            })
            .on('mousemove', function (ev) {
                var pos = d3.pointer(ev, el);
                tip.style('left', (pos[0] + 14) + 'px').style('top', (pos[1] - 14) + 'px');
            })
            .on('mouseout', function (ev, d) {
                d3.select(this).transition().duration(120)
                    .attr('r', 5)
                    .style('stroke', isDark ? 'rgba(255,255,255,0.14)' : 'rgba(0,0,0,0.09)')
                    .style('stroke-width', 0.6);
                tip.style('opacity', 0);
            })
            .on('click', function (ev, d) { clickPlayer(d); })
            .transition()
            .delay(function (d, i) { return 600 + i * 2; })
            .duration(500).ease(d3.easeCubicOut)
            .attr('r', 5);

        // Title
        svg.append('text').attr('x', m.left).attr('y', 18)
            .style('fill', c.muted).style('font-size', '10px')
            .style('font-family', '"IBM Plex Mono",monospace').style('letter-spacing', '.1em')
            .text('SHOTS vs GOALS  \u00b7  colour = finishing efficiency  \u00b7  line = regression');
    };


    // ─────────────────────────────────────────────────────────────────────────
    //  CHART 6 — GLOBAL RANKING LOLLIPOP  (sorted by FE · dot size = goals)
    //  Requirement (v): see where players rank in the database
    // ─────────────────────────────────────────────────────────────────────────
    window._FE.renderGlobalRanking = function (containerId, players, theme) {
        var el = document.getElementById(containerId);
        if (!el || !players || !players.length) return;
        var isDark = theme !== 'light';
        var c = tok(isDark);

        // Take top 30 by FE
        var sorted = players.slice().sort(function (a, b) {
            return +b['Finishing Efficiency'] - +a['Finishing Efficiency'];
        }).slice(0, 30);

        var BAR = 16;
        var GAP = 6;
        var W = el.clientWidth || 620;
        var m = { top: 40, right: 60, bottom: 36, left: 140 };
        var w = W - m.left - m.right;
        var H = sorted.length * (BAR + GAP) + m.top + m.bottom;

        d3.select(el).selectAll('*').remove();
        el.style.position = 'relative';

        var svg = d3.select(el).append('svg')
            .attr('width', W).attr('height', H)
            .style('background', c.bg).style('display', 'block');
        var g = svg.append('g').attr('transform', 'translate(' + m.left + ',' + m.top + ')');

        var feMax = d3.max(sorted, function (d) { return +d['Finishing Efficiency']; }) * 1.08;
        var xSc = d3.scaleLinear().domain([0, feMax]).range([0, w]).nice();
        var feExt = d3.extent(sorted, function (d) { return +d['Finishing Efficiency']; });
        var colSc = feColorScale(feExt);

        var maxGls = d3.max(sorted, function (d) { return +d.Gls; }) || 1;
        var rOf = function (d) { return 4 + (+d.Gls / maxGls) * 8; };

        // X axis at bottom
        g.append('g').attr('transform', 'translate(0,' + sorted.length * (BAR + GAP) + ')')
            .call(d3.axisBottom(xSc).ticks(5))
            .call(function (s) { styleAxis(s, c); });
        g.append('text').attr('x', w / 2).attr('y', sorted.length * (BAR + GAP) + 30)
            .attr('text-anchor', 'middle')
            .style('fill', c.muted).style('font-size', '10px').style('font-family', '"IBM Plex Mono",monospace')
            .text('Finishing Efficiency Score');

        // Tooltip
        var tip = makeTip(el, isDark);

        sorted.forEach(function (d, i) {
            var y = i * (BAR + GAP) + BAR / 2;
            var fe = +d['Finishing Efficiency'];
            var col = colSc(fe);
            var leagueCol = lc(d.League, isDark);

            // Stem line (animated)
            g.append('line')
                .attr('x1', 0).attr('y1', y)
                .attr('x2', 0).attr('y2', y)
                .style('stroke', c.border).style('stroke-width', 1.5)
                .transition().delay(i * 20).duration(400).ease(d3.easeExpOut)
                .attr('x2', xSc(fe));

            // Dot at the end (animated)
            g.append('circle')
                .attr('cx', 0).attr('cy', y).attr('r', 0)
                .style('fill', col)
                .style('stroke', c.bg).style('stroke-width', 1.5)
                .style('cursor', 'pointer')
                .transition().delay(i * 20 + 200).duration(400).ease(d3.easeCubicOut)
                .attr('cx', xSc(fe)).attr('r', rOf(d));

            // Rank badge (left of player name)
            svg.append('text')
                .attr('x', 24).attr('y', m.top + y + 4)
                .style('fill', c.accent).style('font-size', '9px').style('font-weight', '700')
                .style('font-family', '"IBM Plex Mono",monospace')
                .style('opacity', 0)
                .text('#' + (i + 1))
                .transition().delay(i * 20).duration(250).style('opacity', 1);

            // Player name
            var lastName = d.Player.split(' ').slice(-1)[0];
            svg.append('text')
                .attr('x', m.left - 8).attr('y', m.top + y + 4)
                .attr('text-anchor', 'end')
                .style('fill', c.muted).style('font-size', '10px')
                .style('font-family', '"IBM Plex Mono",monospace')
                .style('opacity', 0)
                .text(lastName)
                .transition().delay(i * 20).duration(250).style('opacity', 1);

            // League colour strip
            svg.append('rect')
                .attr('x', m.left - 4).attr('y', m.top + y - BAR / 2 + 2)
                .attr('width', 3).attr('height', BAR - 4).attr('rx', 1)
                .style('fill', leagueCol);

            // FE value label (right of dot)
            g.append('text')
                .attr('x', xSc(fe) + rOf(d) + 6).attr('y', y + 4)
                .style('fill', c.dim).style('font-size', '8px')
                .style('font-family', '"IBM Plex Mono",monospace')
                .style('opacity', 0)
                .text(fe.toFixed(2))
                .transition().delay(i * 20 + 400).duration(200).style('opacity', 1);

            // Invisible hover area
            g.append('rect')
                .attr('x', 0).attr('y', y - BAR / 2)
                .attr('width', w).attr('height', BAR)
                .style('fill', 'transparent').style('cursor', 'pointer')
                .on('mouseover', function (ev) { tip.style('opacity', 1).html(tipHTML(d, isDark)); })
                .on('mousemove', function (ev) {
                    var pos = d3.pointer(ev, el);
                    tip.style('left', (pos[0] + 14) + 'px').style('top', (pos[1] - 14) + 'px');
                })
                .on('mouseout', function () { tip.style('opacity', 0); })
                .on('click', function () { clickPlayer(d); });
        });

        // Title
        svg.append('text').attr('x', m.left).attr('y', 22)
            .style('fill', c.muted).style('font-size', '10px')
            .style('font-family', '"IBM Plex Mono",monospace').style('letter-spacing', '.1em')
            .text('GLOBAL RANKING  \u00b7  sorted by finishing efficiency  \u00b7  dot size = goals');
        svg.append('text').attr('x', m.left).attr('y', 36)
            .style('fill', c.dim).style('font-size', '9px')
            .style('font-family', '"IBM Plex Mono",monospace')
            .text('top 30  \u00b7  left strip = league colour  \u00b7  click row to open player card');
    };


    // ─────────────────────────────────────────────────────────────────────────
    //  CHART 7 — PLAYER MICRO CARD  (Goals bar, xG bar, FE bar + badges)
    //  Requirement (iii): at-a-glance metrics for selected player
    // ─────────────────────────────────────────────────────────────────────────
    // ── Shot map pitch renderer ─────────────────────────────────────────────
    function renderMiniPitch(container, shots, pitchW, pitchH, isDark) {
        var c = tok(isDark);
        var pitchColor = isDark ? '#1a3a1a' : '#2d5a2d';
        var lineColor = isDark ? 'rgba(255,255,255,0.25)' : 'rgba(255,255,255,0.35)';
        var outcomeColors = {
            goal: '#2ecc71', saved: '#3498db', miss: '#e74c3c',
            blocked: '#95a5a6', post: '#f39c12'
        };

        var svg = d3.select(container).append('svg')
            .attr('width', pitchW).attr('height', pitchH)
            .style('display', 'block').style('border-radius', '4px')
            .style('overflow', 'hidden');

        // Pitch background
        svg.append('rect').attr('width', pitchW).attr('height', pitchH)
            .style('fill', pitchColor);

        // Pitch lines (half-pitch, showing attacking half)
        var lw = 1;
        // Outline
        svg.append('rect').attr('x', lw).attr('y', lw)
            .attr('width', pitchW - lw * 2).attr('height', pitchH - lw * 2)
            .style('fill', 'none').style('stroke', lineColor).style('stroke-width', lw);
        // Goal line (right side — goal at x=1 in Understat)
        var goalX = pitchW - 2;
        // 18-yard box (approx 44% of pitch width from goal, 73% of pitch height)
        var boxW = pitchW * 0.28;
        var boxH = pitchH * 0.62;
        var boxY = (pitchH - boxH) / 2;
        svg.append('rect')
            .attr('x', pitchW - boxW).attr('y', boxY)
            .attr('width', boxW).attr('height', boxH)
            .style('fill', 'none').style('stroke', lineColor)
            .style('stroke-width', lw).style('opacity', 0.6);
        // 6-yard box
        var sixW = pitchW * 0.1;
        var sixH = pitchH * 0.32;
        var sixY = (pitchH - sixH) / 2;
        svg.append('rect')
            .attr('x', pitchW - sixW).attr('y', sixY)
            .attr('width', sixW).attr('height', sixH)
            .style('fill', 'none').style('stroke', lineColor)
            .style('stroke-width', lw).style('opacity', 0.4);
        // Penalty spot
        svg.append('circle')
            .attr('cx', pitchW - pitchW * 0.19).attr('cy', pitchH / 2)
            .attr('r', 2).style('fill', lineColor).style('opacity', 0.5);
        // Goal posts
        var postH = pitchH * 0.12;
        svg.append('rect')
            .attr('x', pitchW - 3).attr('y', pitchH / 2 - postH)
            .attr('width', 3).attr('height', postH * 2)
            .style('fill', 'rgba(255,255,255,0.5)');

        // Understat coords: X (0→1, left→right attacking), Y (0→1, top→bottom)
        // We show attacking half: X typically 0.5→1.0 for shots
        var xScale = d3.scaleLinear().domain([0.5, 1.0]).range([0, pitchW]).clamp(true);
        var yScale = d3.scaleLinear().domain([0, 1]).range([0, pitchH]);
        var rScale = d3.scaleSqrt().domain([0, 0.8]).range([2.5, 7]).clamp(true);

        // Sample if too many shots
        var display = shots.length > 30 ? shots.slice(0, 30) : shots;

        // Draw shots with staggered entry
        svg.selectAll('.shot')
            .data(display)
            .enter().append('circle')
            .attr('class', 'shot')
            .attr('cx', function (d) { return xScale(+d.x); })
            .attr('cy', function (d) { return yScale(+d.y); })
            .attr('r', 0)
            .style('fill', function (d) { return outcomeColors[d.outcome] || '#999'; })
            .style('opacity', 0)
            .style('stroke', 'rgba(255,255,255,0.3)')
            .style('stroke-width', 0.5)
            .transition()
            .delay(function (d, i) { return 300 + i * 30; })
            .duration(400)
            .ease(d3.easeCubicOut)
            .attr('r', function (d) { return rScale(+d.xG); })
            .style('opacity', 0.85);

        // Legend
        var legY = pitchH + 6;
        var legData = [
            { label: 'Goal', col: outcomeColors.goal },
            { label: 'Saved', col: outcomeColors.saved },
            { label: 'Miss', col: outcomeColors.miss },
            { label: 'Post', col: outcomeColors.post },
        ];
        var legG = d3.select(container).append('div')
            .style('display', 'flex').style('gap', '10px').style('margin-top', '6px')
            .style('justify-content', 'center');
        legData.forEach(function (l) {
            var item = legG.append('span')
                .style('display', 'flex').style('align-items', 'center').style('gap', '3px')
                .style('font-size', '9px').style('color', c.muted)
                .style('font-family', '"IBM Plex Mono",monospace');
            item.append('span')
                .style('width', '7px').style('height', '7px')
                .style('border-radius', '50%').style('background', l.col)
                .style('display', 'inline-block');
            item.append('span').text(l.label);
        });
    }


    window._FE.renderPlayerCard = function (containerId, player, allPlayers, theme, shotData) {
        var el = document.getElementById(containerId);
        if (!el || !player) return;
        var isDark = theme !== 'light';
        var c = tok(isDark);

        d3.select(el).selectAll('*').remove();
        el.style.position = 'relative';

        var W = el.clientWidth || 380;
        var hasShots = shotData && shotData.length > 0;
        var barSectionH = 220;

        // ── Bar chart section (SVG) ──────────────────────────
        var m = { top: 48, right: 20, bottom: 16, left: 100 };
        var w = (hasShots ? W * 0.55 : W) - m.left - m.right;

        var wrapper = d3.select(el).append('div')
            .style('display', 'flex').style('gap', '16px')
            .style('align-items', 'flex-start').style('flex-wrap', 'wrap');

        var barDiv = wrapper.append('div')
            .style('flex', hasShots ? '1 1 55%' : '1 1 100%')
            .style('min-width', '280px');

        var svg = barDiv.append('svg')
            .attr('width', '100%').attr('height', barSectionH)
            .attr('viewBox', '0 0 ' + (hasShots ? W * 0.55 : W) + ' ' + barSectionH)
            .style('background', c.bg).style('display', 'block');

        var svgW = hasShots ? W * 0.55 : W;
        var bw = svgW - m.left - m.right;

        // Player name header
        svg.append('text').attr('x', m.left).attr('y', 20)
            .style('fill', c.text).style('font-size', '14px').style('font-weight', '800')
            .style('font-family', "'Syne',sans-serif")
            .text(player.Player);
        svg.append('text').attr('x', m.left).attr('y', 36)
            .style('fill', c.muted).style('font-size', '10px')
            .style('font-family', '"IBM Plex Mono",monospace')
            .text(player.Squad + '  \u00b7  ' + player.League);

        var g = svg.append('g').attr('transform', 'translate(' + m.left + ',' + m.top + ')');

        var maxGls = allPlayers ? d3.max(allPlayers, function (d) { return +d.Gls; }) : +player.Gls;
        var maxXg  = allPlayers ? d3.max(allPlayers, function (d) { return +d.xG; }) : +player.xG;
        var maxFe  = allPlayers ? d3.max(allPlayers, function (d) { return +d['Finishing Efficiency']; }) : +player['Finishing Efficiency'];

        var barMax = Math.max(maxGls, maxXg) * 1.05;
        var barScale = d3.scaleLinear().domain([0, barMax]).range([0, bw]).clamp(true);
        var feScale  = d3.scaleLinear().domain([0, maxFe * 1.05]).range([0, bw]).clamp(true);

        var metrics = [
            { label: 'Goals', value: +player.Gls, barW: barScale(+player.Gls),
              col: isDark ? '#10b981' : '#059669' },
            { label: 'xG',    value: +player.xG,  barW: barScale(+player.xG),
              col: isDark ? '#00d4ff' : '#0891b2' },
            { label: 'FES', value: +player['Finishing Efficiency'],
              barW: feScale(+player['Finishing Efficiency']),
              col: isDark ? '#f59e0b' : '#d97706' },
        ];

        var barH = 22;
        var gap = 14;

        metrics.forEach(function (met, i) {
            var y = i * (barH + gap);

            g.append('text')
                .attr('x', -8).attr('y', y + barH / 2 + 4)
                .attr('text-anchor', 'end')
                .style('fill', c.muted).style('font-size', '10px')
                .style('font-family', '"IBM Plex Mono",monospace')
                .text(met.label);

            g.append('rect')
                .attr('x', 0).attr('y', y)
                .attr('width', bw).attr('height', barH)
                .attr('rx', 4)
                .style('fill', c.surface);

            g.append('rect')
                .attr('x', 0).attr('y', y)
                .attr('width', 0).attr('height', barH)
                .attr('rx', 4)
                .style('fill', met.col).style('opacity', 0.75)
                .transition().delay(200 + i * 180).duration(600).ease(d3.easeCubicOut)
                .attr('width', met.barW);

            var valStr = i === 2 ? met.value.toFixed(2) : (i === 1 ? met.value.toFixed(1) : met.value);
            g.append('text')
                .attr('x', Math.max(met.barW - 6, 30)).attr('y', y + barH / 2 + 4)
                .attr('text-anchor', 'end')
                .style('fill', 'rgba(255,255,255,0.85)').style('font-size', '11px')
                .style('font-weight', '700').style('font-family', '"IBM Plex Mono",monospace')
                .style('opacity', 0)
                .text(valStr)
                .transition().delay(600 + i * 180).duration(250).style('opacity', 1);
        });

        // Badges row
        var by = 3 * (barH + gap) + 8;
        var pct = parseFloat(player.Percentile || 0);
        var rank = player.Rank || '?';
        var diff = (+player.Gls - +player.xG);
        var overStr = diff >= 0
            ? '\u25b2 +' + diff.toFixed(1) + ' vs xG'
            : '\u25bc ' + diff.toFixed(1) + ' vs xG';
        var overCol = diff >= 0 ? c.green : c.red;

        var badges = [
            { text: '#' + rank + ' overall', col: c.accent },
            { text: pct.toFixed(0) + 'th pct', col: c.amber },
            { text: overStr, col: overCol },
        ];

        var bx = 0;
        badges.forEach(function (b) {
            var bg = g.append('g').attr('transform', 'translate(' + bx + ',' + by + ')');
            bg.append('rect')
                .attr('rx', 3).attr('height', 18)
                .style('fill', b.col + '18').style('stroke', b.col)
                .style('stroke-width', 0.8);
            var txt = bg.append('text')
                .attr('y', 13).attr('x', 7)
                .style('fill', b.col).style('font-size', '9px').style('font-weight', '600')
                .style('font-family', '"IBM Plex Mono",monospace')
                .text(b.text);
            var tw = txt.node().getComputedTextLength() + 14;
            bg.select('rect').attr('width', tw);
            bx += tw + 8;
        });

        // ── Shot Map (right side) ────────────────────────────
        if (hasShots) {
            var mapDiv = wrapper.append('div')
                .style('flex', '1 1 38%').style('min-width', '200px');

            // Title
            mapDiv.append('div')
                .style('font-size', '10px').style('font-weight', '600')
                .style('color', c.muted).style('text-transform', 'uppercase')
                .style('letter-spacing', '1px').style('margin-bottom', '6px')
                .style('font-family', '"IBM Plex Mono",monospace')
                .text('SHOT MAP  \u00b7  ' + shotData.length + ' shots');

            var pitchW = Math.min(W * 0.4, 300);
            var pitchH = pitchW * 0.68;  // standard pitch ratio

            var pitchContainer = mapDiv.append('div').node();
            renderMiniPitch(pitchContainer, shotData, pitchW, pitchH, isDark);

            // Shot stats below map
            var goals = shotData.filter(function(s) { return s.outcome === 'goal'; }).length;
            var onTarget = shotData.filter(function(s) { return s.on_target === 1; }).length;
            var avgXg = d3.mean(shotData, function(s) { return +s.xG; });

            var statRow = mapDiv.append('div')
                .style('display', 'flex').style('gap', '12px').style('margin-top', '8px')
                .style('justify-content', 'center');

            var miniStats = [
                { label: 'Goals', val: goals, col: '#2ecc71' },
                { label: 'On Target', val: onTarget, col: '#3498db' },
                { label: 'Avg xG', val: avgXg ? avgXg.toFixed(3) : '0', col: '#f59e0b' },
            ];
            miniStats.forEach(function(ms) {
                var cell = statRow.append('div')
                    .style('text-align', 'center').style('padding', '4px 8px')
                    .style('background', c.surface).style('border-radius', '3px')
                    .style('border', '1px solid ' + c.border);
                cell.append('div')
                    .style('font-size', '13px').style('font-weight', '700')
                    .style('color', ms.col).style('font-family', "'Syne',sans-serif")
                    .text(ms.val);
                cell.append('div')
                    .style('font-size', '8px').style('color', c.muted)
                    .style('text-transform', 'uppercase').style('letter-spacing', '0.5px')
                    .style('font-family', '"IBM Plex Mono",monospace')
                    .text(ms.label);
            });
        }
    };


    // ─────────────────────────────────────────────────────────────────────────
    //  CHART 8 — FES COMPONENT RADAR CHART
    //  Spider chart showing WGP, SSQ, CE, BCC axes
    // ─────────────────────────────────────────────────────────────────────────
    window._FE.renderRadar = function (containerId, player, allPlayers, theme) {
        var el = document.getElementById(containerId);
        if (!el || !player) return;
        var isDark = theme !== 'light';
        var c = tok(isDark);

        d3.select(el).selectAll('*').remove();
        el.style.position = 'relative';

        var axes = [
            { key: 'WGP', label: 'Goal\nOverperf.' },
            { key: 'SSQ', label: 'Shot\nSelection' },
            { key: 'CE',  label: 'Conversion\nEfficiency' },
            { key: 'BCC', label: 'Big Chance\nConversion' },
        ];
        var n = axes.length;
        var W = 280, H = 300;
        var cx = W / 2, cy = 140;
        var R = 95;

        // League average for comparison
        var leaguePlayers = allPlayers ? allPlayers.filter(function (p) {
            return p.League === player.League;
        }) : [];
        var avgVals = axes.map(function (a) {
            if (!leaguePlayers.length) return 0;
            return d3.mean(leaguePlayers, function (p) { return +p[a.key] || 0; });
        });

        var svg = d3.select(el).append('svg')
            .attr('width', W).attr('height', H)
            .style('display', 'block').style('margin', '0 auto');

        // Title
        svg.append('text').attr('x', W / 2).attr('y', 16)
            .attr('text-anchor', 'middle')
            .style('fill', c.muted).style('font-size', '9px')
            .style('font-family', '"IBM Plex Mono",monospace')
            .style('text-transform', 'uppercase').style('letter-spacing', '1.5px')
            .text('FES BREAKDOWN');

        var g = svg.append('g').attr('transform', 'translate(' + cx + ',' + cy + ')');

        // Grid rings
        [0.25, 0.5, 0.75, 1.0].forEach(function (frac) {
            var r = R * frac;
            var pts = [];
            for (var i = 0; i < n; i++) {
                var angle = (i * 2 * Math.PI / n) - Math.PI / 2;
                pts.push(r * Math.cos(angle) + ',' + r * Math.sin(angle));
            }
            g.append('polygon')
                .attr('points', pts.join(' '))
                .style('fill', 'none').style('stroke', c.grid)
                .style('stroke-width', frac === 1 ? 1 : 0.5)
                .style('opacity', frac === 1 ? 0.8 : 0.4);
        });

        // Axis lines
        axes.forEach(function (a, i) {
            var angle = (i * 2 * Math.PI / n) - Math.PI / 2;
            g.append('line')
                .attr('x1', 0).attr('y1', 0)
                .attr('x2', R * Math.cos(angle)).attr('y2', R * Math.sin(angle))
                .style('stroke', c.border).style('stroke-width', 0.7);
        });

        // Helper to build polygon points from values array
        function polyPoints(vals, radius) {
            return vals.map(function (v, i) {
                var angle = (i * 2 * Math.PI / n) - Math.PI / 2;
                var r = radius * Math.min(v, 1);
                return r * Math.cos(angle) + ',' + r * Math.sin(angle);
            }).join(' ');
        }

        // League average polygon (dashed)
        var avgPoly = g.append('polygon')
            .attr('points', polyPoints(avgVals.map(function () { return 0; }), R))
            .style('fill', 'none')
            .style('stroke', c.dim).style('stroke-width', 1.2)
            .style('stroke-dasharray', '4,3').style('opacity', 0);

        avgPoly.transition().delay(200).duration(600).ease(d3.easeCubicOut)
            .attr('points', polyPoints(avgVals, R))
            .style('opacity', 0.6);

        // Player polygon
        var playerVals = axes.map(function (a) { return +player[a.key] || 0; });
        var leagueCol = lc(player.League, isDark);

        var playerPoly = g.append('polygon')
            .attr('points', polyPoints(playerVals.map(function () { return 0; }), R))
            .style('fill', leagueCol).style('fill-opacity', 0.18)
            .style('stroke', leagueCol).style('stroke-width', 2);

        playerPoly.transition().delay(100).duration(700).ease(d3.easeCubicOut)
            .attr('points', polyPoints(playerVals, R));

        // Vertex dots on player polygon
        playerVals.forEach(function (v, i) {
            var angle = (i * 2 * Math.PI / n) - Math.PI / 2;
            var r = R * Math.min(v, 1);
            g.append('circle')
                .attr('cx', r * Math.cos(angle)).attr('cy', r * Math.sin(angle))
                .attr('r', 0).style('fill', leagueCol)
                .transition().delay(500 + i * 80).duration(300).ease(d3.easeCubicOut)
                .attr('r', 4);
        });

        // Axis labels + values
        axes.forEach(function (a, i) {
            var angle = (i * 2 * Math.PI / n) - Math.PI / 2;
            var lR = R + 28;
            var x = lR * Math.cos(angle);
            var y = lR * Math.sin(angle);
            var val = (+player[a.key] || 0);
            var lines = a.label.split('\n');

            lines.forEach(function (line, li) {
                g.append('text')
                    .attr('x', x).attr('y', y + li * 11 - (lines.length - 1) * 5)
                    .attr('text-anchor', 'middle')
                    .style('fill', c.muted).style('font-size', '8px')
                    .style('font-family', '"IBM Plex Mono",monospace')
                    .text(line);
            });

            g.append('text')
                .attr('x', x).attr('y', y + lines.length * 11 - (lines.length - 1) * 5 + 1)
                .attr('text-anchor', 'middle')
                .style('fill', leagueCol).style('font-size', '10px')
                .style('font-weight', '700')
                .style('font-family', '"IBM Plex Mono",monospace')
                .text(val.toFixed(2));
        });

        // Legend
        var legG = svg.append('g').attr('transform', 'translate(' + (W / 2 - 80) + ',' + (H - 32) + ')');
        // Player
        legG.append('line').attr('x1', 0).attr('y1', 6).attr('x2', 16).attr('y2', 6)
            .style('stroke', leagueCol).style('stroke-width', 2);
        legG.append('text').attr('x', 20).attr('y', 10)
            .style('fill', c.muted).style('font-size', '8px')
            .style('font-family', '"IBM Plex Mono",monospace')
            .text(player.Player);
        // League avg
        legG.append('line').attr('x1', 0).attr('y1', 22).attr('x2', 16).attr('y2', 22)
            .style('stroke', c.dim).style('stroke-width', 1.2).style('stroke-dasharray', '4,3');
        legG.append('text').attr('x', 20).attr('y', 26)
            .style('fill', c.muted).style('font-size', '8px')
            .style('font-family', '"IBM Plex Mono",monospace')
            .text(player.League + ' avg');
    };


    // ─────────────────────────────────────────────────────────────────────────
    //  CHART 9 — SHOT TIMELINE ANIMATION
    //  Chronological shot-by-shot reveal with play/pause and cumulative xG
    // ─────────────────────────────────────────────────────────────────────────
    window._FE.renderShotTimeline = function (containerId, shotData, player, theme) {
        var el = document.getElementById(containerId);
        if (!el || !shotData || !shotData.length) {
            if (el) { d3.select(el).selectAll('*').remove(); el.style.minHeight = '0'; }
            return;
        }
        var isDark = theme !== 'light';
        var c = tok(isDark);
        d3.select(el).selectAll('*').remove();
        el.style.position = 'relative';
        el.style.minHeight = '360px';

        var pitchColor = isDark ? '#1a3a1a' : '#2d5a2d';
        var lineColor = isDark ? 'rgba(255,255,255,0.25)' : 'rgba(255,255,255,0.35)';
        var outcomeColors = {
            goal: '#2ecc71', saved: '#3498db', miss: '#e74c3c',
            blocked: '#95a5a6', post: '#f39c12'
        };

        // Sort shots chronologically
        var sorted = shotData.slice().sort(function (a, b) {
            return new Date(a.date) - new Date(b.date) || (+a.minute) - (+b.minute);
        });

        // Build cumulative data
        var cumXG = 0, cumGoals = 0;
        sorted.forEach(function (s, i) {
            cumXG += +s.xG;
            if (s.outcome === 'goal') cumGoals++;
            s._cumXG = cumXG;
            s._cumGoals = cumGoals;
            s._idx = i;
        });

        var W = el.clientWidth || 500;
        var pitchW = Math.min(W, 480);
        var pitchH = pitchW * 0.58;
        var tlH = 80;
        var totalH = pitchH + tlH + 70;

        // ── Controls ────────────────────────────────────────────
        var controls = d3.select(el).append('div')
            .style('display', 'flex').style('gap', '8px')
            .style('align-items', 'center').style('margin-bottom', '8px')
            .style('flex-wrap', 'wrap');

        controls.append('span')
            .style('font-size', '9px').style('color', c.muted)
            .style('font-family', '"IBM Plex Mono",monospace')
            .style('text-transform', 'uppercase').style('letter-spacing', '1.5px')
            .text('SHOT TIMELINE');

        var playBtn = controls.append('button')
            .style('background', c.accent + '22').style('border', '1px solid ' + c.accent)
            .style('color', c.accent).style('cursor', 'pointer')
            .style('border-radius', '4px').style('padding', '3px 10px')
            .style('font-size', '11px').style('font-family', '"IBM Plex Mono",monospace')
            .text('▶ Play');

        var scrubber = controls.append('input')
            .attr('type', 'range').attr('min', 0).attr('max', sorted.length)
            .attr('value', 0)
            .style('flex', '1').style('min-width', '100px')
            .style('accent-color', c.accent);

        var speedSel = controls.append('select')
            .style('background', c.surface).style('color', c.text)
            .style('border', '1px solid ' + c.border).style('border-radius', '4px')
            .style('font-size', '10px').style('padding', '2px 4px')
            .style('font-family', '"IBM Plex Mono",monospace');
        ['0.5x', '1x', '2x', '4x'].forEach(function (s) {
            speedSel.append('option').attr('value', s).text(s)
                .property('selected', s === '1x');
        });

        var counterDiv = controls.append('span')
            .style('font-size', '10px').style('color', c.text)
            .style('font-family', '"IBM Plex Mono",monospace')
            .style('min-width', '90px');

        // ── Pitch SVG ───────────────────────────────────────────
        var pitchSvg = d3.select(el).append('svg')
            .attr('width', pitchW).attr('height', pitchH)
            .style('display', 'block').style('border-radius', '4px')
            .style('overflow', 'hidden');

        // Draw pitch (reusing renderMiniPitch pattern)
        pitchSvg.append('rect').attr('width', pitchW).attr('height', pitchH).style('fill', pitchColor);
        var lw = 1;
        pitchSvg.append('rect').attr('x', lw).attr('y', lw)
            .attr('width', pitchW - lw * 2).attr('height', pitchH - lw * 2)
            .style('fill', 'none').style('stroke', lineColor).style('stroke-width', lw);
        var boxW = pitchW * 0.28, boxH = pitchH * 0.62, boxY = (pitchH - boxH) / 2;
        pitchSvg.append('rect').attr('x', pitchW - boxW).attr('y', boxY)
            .attr('width', boxW).attr('height', boxH)
            .style('fill', 'none').style('stroke', lineColor).style('stroke-width', lw).style('opacity', 0.6);
        var sixW = pitchW * 0.1, sixH = pitchH * 0.32, sixY = (pitchH - sixH) / 2;
        pitchSvg.append('rect').attr('x', pitchW - sixW).attr('y', sixY)
            .attr('width', sixW).attr('height', sixH)
            .style('fill', 'none').style('stroke', lineColor).style('stroke-width', lw).style('opacity', 0.4);
        pitchSvg.append('circle').attr('cx', pitchW - pitchW * 0.19).attr('cy', pitchH / 2)
            .attr('r', 2).style('fill', lineColor).style('opacity', 0.5);
        var postH = pitchH * 0.12;
        pitchSvg.append('rect').attr('x', pitchW - 3).attr('y', pitchH / 2 - postH)
            .attr('width', 3).attr('height', postH * 2).style('fill', 'rgba(255,255,255,0.5)');

        var xSc = d3.scaleLinear().domain([0.5, 1.0]).range([0, pitchW]).clamp(true);
        var ySc = d3.scaleLinear().domain([0, 1]).range([0, pitchH]);
        var rSc = d3.scaleSqrt().domain([0, 0.8]).range([3, 9]).clamp(true);

        var shotLayer = pitchSvg.append('g').attr('class', 'shots');

        // ── Timeline SVG ────────────────────────────────────────
        var tlSvg = d3.select(el).append('svg')
            .attr('width', pitchW).attr('height', tlH + 10)
            .style('display', 'block').style('margin-top', '6px');

        var tlM = { left: 40, right: 20, top: 8, bottom: 20 };
        var tlW = pitchW - tlM.left - tlM.right;
        var tlInnerH = tlH - tlM.top - tlM.bottom;
        var tlG = tlSvg.append('g').attr('transform', 'translate(' + tlM.left + ',' + tlM.top + ')');

        // X: shot index, Y: cumulative xG
        var xTl = d3.scaleLinear().domain([0, sorted.length - 1]).range([0, tlW]);
        var yTl = d3.scaleLinear().domain([0, cumXG * 1.1 || 1]).range([tlInnerH, 0]);

        // Axis
        tlG.append('g').attr('transform', 'translate(0,' + tlInnerH + ')')
            .call(d3.axisBottom(xTl).ticks(6).tickFormat(function (i) {
                var s = sorted[Math.round(i)];
                return s ? s.date.substring(5, 10) : '';
            }))
            .call(function (sel) { styleAxis(sel, c); });

        tlG.append('g')
            .call(d3.axisLeft(yTl).ticks(4).tickFormat(d3.format('.1f')))
            .call(function (sel) { styleAxis(sel, c); });

        // Labels
        tlSvg.append('text').attr('x', tlM.left - 6).attr('y', 8)
            .style('fill', c.muted).style('font-size', '8px')
            .style('font-family', '"IBM Plex Mono",monospace')
            .text('cum. xG');

        // Cumulative xG line (will be drawn progressively)
        var lineGen = d3.line()
            .x(function (d) { return xTl(d._idx); })
            .y(function (d) { return yTl(d._cumXG); })
            .curve(d3.curveMonotoneX);

        var xgPath = tlG.append('path')
            .style('fill', 'none').style('stroke', c.accent)
            .style('stroke-width', 1.5).style('opacity', 0.8);

        // Cumulative goals line
        var goalLineGen = d3.line()
            .x(function (d) { return xTl(d._idx); })
            .y(function (d) { return yTl(d._cumGoals); })
            .curve(d3.curveStepAfter);

        var goalPath = tlG.append('path')
            .style('fill', 'none').style('stroke', '#2ecc71')
            .style('stroke-width', 1.5).style('opacity', 0.8)
            .style('stroke-dasharray', '3,2');

        // Playhead marker
        var playhead = tlG.append('line')
            .attr('y1', 0).attr('y2', tlInnerH)
            .style('stroke', c.amber).style('stroke-width', 1.5)
            .style('opacity', 0);

        // ── Playback State ──────────────────────────────────────
        var currentIdx = 0;
        var isPlaying = false;
        var timer = null;

        function getSpeed() {
            var v = speedSel.node().value;
            var map = { '0.5x': 300, '1x': 150, '2x': 75, '4x': 35 };
            return map[v] || 150;
        }

        function showUpTo(idx) {
            idx = Math.max(0, Math.min(idx, sorted.length));
            currentIdx = idx;
            scrubber.node().value = idx;

            var visible = sorted.slice(0, idx);

            // Update shots on pitch
            var circles = shotLayer.selectAll('circle').data(visible, function (d) { return d._idx; });
            circles.exit().remove();
            circles.enter().append('circle')
                .attr('cx', function (d) { return xSc(+d.x); })
                .attr('cy', function (d) { return ySc(+d.y); })
                .attr('r', 0)
                .style('fill', function (d) { return outcomeColors[d.outcome] || '#999'; })
                .style('stroke', 'rgba(255,255,255,0.3)').style('stroke-width', 0.5)
                .style('opacity', 0.85)
                .transition().duration(250).ease(d3.easeCubicOut)
                .attr('r', function (d) { return rSc(+d.xG); });

            // Glow on latest shot
            if (idx > 0) {
                var latest = sorted[idx - 1];
                shotLayer.selectAll('.glow').remove();
                shotLayer.append('circle').attr('class', 'glow')
                    .attr('cx', xSc(+latest.x)).attr('cy', ySc(+latest.y))
                    .attr('r', rSc(+latest.xG) + 6)
                    .style('fill', 'none')
                    .style('stroke', outcomeColors[latest.outcome] || '#fff')
                    .style('stroke-width', 2).style('opacity', 0.8)
                    .transition().duration(500)
                    .attr('r', rSc(+latest.xG) + 12)
                    .style('opacity', 0)
                    .remove();
            }

            // Update cumulative lines
            xgPath.attr('d', lineGen(visible));
            goalPath.attr('d', goalLineGen(visible));

            // Playhead
            if (idx > 0) {
                playhead.attr('x1', xTl(idx - 1)).attr('x2', xTl(idx - 1))
                    .style('opacity', 0.8);
            }

            // Counter
            var goals = idx > 0 ? sorted[idx - 1]._cumGoals : 0;
            var xg = idx > 0 ? sorted[idx - 1]._cumXG.toFixed(1) : '0.0';
            counterDiv.text(idx + '/' + sorted.length + '  G:' + goals + '  xG:' + xg);
        }

        function tick() {
            if (currentIdx >= sorted.length) {
                stopPlay();
                return;
            }
            currentIdx++;
            showUpTo(currentIdx);
        }

        function startPlay() {
            isPlaying = true;
            playBtn.text('⏸ Pause');
            timer = d3.interval(tick, getSpeed());
        }

        function stopPlay() {
            isPlaying = false;
            playBtn.text('▶ Play');
            if (timer) { timer.stop(); timer = null; }
        }

        playBtn.on('click', function () {
            if (isPlaying) {
                stopPlay();
            } else {
                if (currentIdx >= sorted.length) currentIdx = 0;
                startPlay();
            }
        });

        scrubber.on('input', function () {
            stopPlay();
            showUpTo(+this.value);
        });

        speedSel.on('change', function () {
            if (isPlaying) {
                if (timer) timer.stop();
                timer = d3.interval(tick, getSpeed());
            }
        });

        // Initial state: show nothing
        showUpTo(0);

        // Legend
        var legDiv = d3.select(el).append('div')
            .style('display', 'flex').style('gap', '10px').style('margin-top', '6px')
            .style('justify-content', 'center').style('flex-wrap', 'wrap');
        [
            { label: 'Goal', col: outcomeColors.goal },
            { label: 'Saved', col: outcomeColors.saved },
            { label: 'Miss', col: outcomeColors.miss },
            { label: 'Post', col: outcomeColors.post },
            { label: 'cum. xG', col: c.accent },
            { label: 'cum. Goals', col: '#2ecc71' },
        ].forEach(function (l) {
            var item = legDiv.append('span')
                .style('display', 'flex').style('align-items', 'center').style('gap', '3px')
                .style('font-size', '9px').style('color', c.muted)
                .style('font-family', '"IBM Plex Mono",monospace');
            item.append('span')
                .style('width', '7px').style('height', '7px')
                .style('border-radius', '50%').style('background', l.col)
                .style('display', 'inline-block');
            item.append('span').text(l.label);
        });
    };


    // ─────────────────────────────────────────────────────────────────────────
    //  CHART 10 — PLAYER COMPARISON MODE
    //  Side-by-side bars + overlaid radar + dual shot maps
    // ─────────────────────────────────────────────────────────────────────────
    window._FE.renderComparison = function (containerId, playerA, playerB, allPlayers, theme, shotsA, shotsB) {
        var el = document.getElementById(containerId);
        if (!el || !playerA || !playerB) {
            if (el) d3.select(el).selectAll('*').remove();
            return;
        }
        var isDark = theme !== 'light';
        var c = tok(isDark);
        d3.select(el).selectAll('*').remove();
        el.style.position = 'relative';

        var W = el.clientWidth || 700;
        var colA = lc(playerA.League, isDark);
        var colB = lc(playerB.League, isDark);

        var wrapper = d3.select(el).append('div')
            .style('display', 'flex').style('gap', '16px')
            .style('flex-wrap', 'wrap').style('align-items', 'flex-start');

        // ── Left Panel: Diverging Bars ─────────────────────────
        var barDiv = wrapper.append('div')
            .style('flex', '1 1 38%').style('min-width', '260px');

        var barW = Math.min(W * 0.4, 360);
        var barH = 240;
        var bm = { top: 40, right: 10, bottom: 10, left: 10 };
        var halfW = (barW - bm.left - bm.right) / 2;

        var barSvg = barDiv.append('svg')
            .attr('width', barW).attr('height', barH)
            .style('display', 'block');

        // Player names header
        barSvg.append('text').attr('x', bm.left + halfW / 2).attr('y', 14)
            .attr('text-anchor', 'middle')
            .style('fill', colA).style('font-size', '10px').style('font-weight', '700')
            .style('font-family', "'Syne',sans-serif")
            .text(playerA.Player.split(' ').pop());
        barSvg.append('text').attr('x', bm.left + halfW + halfW / 2).attr('y', 14)
            .attr('text-anchor', 'middle')
            .style('fill', colB).style('font-size', '10px').style('font-weight', '700')
            .style('font-family', "'Syne',sans-serif")
            .text(playerB.Player.split(' ').pop());

        // Subtitle
        barSvg.append('text').attr('x', barW / 2).attr('y', 28)
            .attr('text-anchor', 'middle')
            .style('fill', c.dim).style('font-size', '8px')
            .style('font-family', '"IBM Plex Mono",monospace')
            .text(playerA.Squad + '  vs  ' + playerB.Squad);

        var bg = barSvg.append('g').attr('transform', 'translate(' + bm.left + ',' + bm.top + ')');

        var metrics = [
            { label: 'Goals', key: 'Gls', fmt: function(v){return Math.round(v);} },
            { label: 'xG', key: 'xG', fmt: function(v){return v.toFixed(1);} },
            { label: 'Shots', key: 'Sh', fmt: function(v){return Math.round(v);} },
            { label: 'FES', key: 'Finishing Efficiency', fmt: function(v){return v.toFixed(2);} },
        ];

        var rowH = 28, rowGap = 12;
        var maxVal = d3.max(metrics, function (m) {
            return Math.max(+playerA[m.key] || 0, +playerB[m.key] || 0);
        });
        var barScale = d3.scaleLinear().domain([0, maxVal * 1.05]).range([0, halfW - 30]).clamp(true);

        metrics.forEach(function (m, i) {
            var y = i * (rowH + rowGap);
            var vA = +playerA[m.key] || 0;
            var vB = +playerB[m.key] || 0;

            // Center label
            bg.append('text').attr('x', halfW).attr('y', y + rowH / 2 + 4)
                .attr('text-anchor', 'middle')
                .style('fill', c.muted).style('font-size', '9px')
                .style('font-family', '"IBM Plex Mono",monospace')
                .text(m.label);

            // Player A bar (grows left from center)
            bg.append('rect').attr('x', halfW - 2).attr('y', y)
                .attr('width', 0).attr('height', rowH).attr('rx', 3)
                .style('fill', colA).style('opacity', 0.65)
                .transition().delay(150 + i * 100).duration(500).ease(d3.easeCubicOut)
                .attr('x', halfW - 2 - barScale(vA))
                .attr('width', barScale(vA));

            // Player A value
            bg.append('text').attr('x', halfW - barScale(vA) - 8).attr('y', y + rowH / 2 + 4)
                .attr('text-anchor', 'end')
                .style('fill', colA).style('font-size', '10px').style('font-weight', '700')
                .style('font-family', '"IBM Plex Mono",monospace')
                .style('opacity', 0)
                .text(m.fmt(vA))
                .transition().delay(500 + i * 100).duration(200).style('opacity', 1);

            // Player B bar (grows right from center)
            bg.append('rect').attr('x', halfW + 2).attr('y', y)
                .attr('width', 0).attr('height', rowH).attr('rx', 3)
                .style('fill', colB).style('opacity', 0.65)
                .transition().delay(150 + i * 100).duration(500).ease(d3.easeCubicOut)
                .attr('width', barScale(vB));

            // Player B value
            bg.append('text').attr('x', halfW + 2 + barScale(vB) + 8).attr('y', y + rowH / 2 + 4)
                .attr('text-anchor', 'start')
                .style('fill', colB).style('font-size', '10px').style('font-weight', '700')
                .style('font-family', '"IBM Plex Mono",monospace')
                .style('opacity', 0)
                .text(m.fmt(vB))
                .transition().delay(500 + i * 100).duration(200).style('opacity', 1);

            // Winner indicator
            var winner = vA > vB ? 'A' : vB > vA ? 'B' : null;
            if (winner) {
                var wx = winner === 'A' ? halfW - barScale(vA) - 20 : halfW + barScale(vB) + 20;
                bg.append('text').attr('x', wx).attr('y', y + rowH / 2 + 3)
                    .attr('text-anchor', 'middle')
                    .style('fill', winner === 'A' ? colA : colB)
                    .style('font-size', '8px').style('opacity', 0)
                    .text('●')
                    .transition().delay(700 + i * 100).duration(200).style('opacity', 0.7);
            }
        });

        // ── Center Panel: Overlaid Radar ───────────────────────
        var radarDiv = wrapper.append('div')
            .style('flex', '0 0 auto').style('min-width', '180px');

        var radarW = 200, radarH = 210;
        var rcx = radarW / 2, rcy = 95, rR = 70;
        var radarAxes = ['WGP', 'SSQ', 'CE', 'BCC'];
        var rn = radarAxes.length;

        var radarSvg = radarDiv.append('svg')
            .attr('width', radarW).attr('height', radarH).style('display', 'block');

        var rg = radarSvg.append('g').attr('transform', 'translate(' + rcx + ',' + rcy + ')');

        // Grid
        [0.25, 0.5, 0.75, 1.0].forEach(function (frac) {
            var r = rR * frac;
            var pts = [];
            for (var i = 0; i < rn; i++) {
                var angle = (i * 2 * Math.PI / rn) - Math.PI / 2;
                pts.push(r * Math.cos(angle) + ',' + r * Math.sin(angle));
            }
            rg.append('polygon').attr('points', pts.join(' '))
                .style('fill', 'none').style('stroke', c.grid)
                .style('stroke-width', frac === 1 ? 0.8 : 0.4);
        });

        // Axis lines + labels
        radarAxes.forEach(function (key, i) {
            var angle = (i * 2 * Math.PI / rn) - Math.PI / 2;
            rg.append('line').attr('x1', 0).attr('y1', 0)
                .attr('x2', rR * Math.cos(angle)).attr('y2', rR * Math.sin(angle))
                .style('stroke', c.border).style('stroke-width', 0.5);
            var lR = rR + 16;
            rg.append('text').attr('x', lR * Math.cos(angle)).attr('y', lR * Math.sin(angle) + 3)
                .attr('text-anchor', 'middle')
                .style('fill', c.muted).style('font-size', '8px')
                .style('font-family', '"IBM Plex Mono",monospace')
                .text(key);
        });

        function rPoly(vals) {
            return vals.map(function (v, i) {
                var angle = (i * 2 * Math.PI / rn) - Math.PI / 2;
                var r = rR * Math.min(v, 1);
                return r * Math.cos(angle) + ',' + r * Math.sin(angle);
            }).join(' ');
        }

        var valsA = radarAxes.map(function (k) { return +playerA[k] || 0; });
        var valsB = radarAxes.map(function (k) { return +playerB[k] || 0; });
        var zeros = radarAxes.map(function () { return 0; });

        // Player A polygon
        rg.append('polygon')
            .attr('points', rPoly(zeros))
            .style('fill', colA).style('fill-opacity', 0.15)
            .style('stroke', colA).style('stroke-width', 1.8)
            .transition().delay(100).duration(600).ease(d3.easeCubicOut)
            .attr('points', rPoly(valsA));

        // Player B polygon (dashed)
        rg.append('polygon')
            .attr('points', rPoly(zeros))
            .style('fill', colB).style('fill-opacity', 0.12)
            .style('stroke', colB).style('stroke-width', 1.8)
            .style('stroke-dasharray', '5,3')
            .transition().delay(200).duration(600).ease(d3.easeCubicOut)
            .attr('points', rPoly(valsB));

        // Legend
        var rLeg = radarSvg.append('g').attr('transform', 'translate(' + (radarW / 2 - 50) + ',' + (radarH - 24) + ')');
        rLeg.append('circle').attr('cx', 5).attr('cy', 0).attr('r', 4).style('fill', colA);
        rLeg.append('text').attr('x', 12).attr('y', 4)
            .style('fill', c.muted).style('font-size', '8px')
            .style('font-family', '"IBM Plex Mono",monospace')
            .text(playerA.Player.split(' ').pop());
        rLeg.append('circle').attr('cx', 5).attr('cy', 14).attr('r', 4)
            .style('fill', colB).style('stroke-dasharray', '2,1');
        rLeg.append('text').attr('x', 12).attr('y', 18)
            .style('fill', c.muted).style('font-size', '8px')
            .style('font-family', '"IBM Plex Mono",monospace')
            .text(playerB.Player.split(' ').pop());

        // ── Right Panel: Dual Shot Maps ────────────────────────
        var hasA = shotsA && shotsA.length > 0;
        var hasB = shotsB && shotsB.length > 0;
        if (hasA || hasB) {
            var mapDiv = wrapper.append('div')
                .style('flex', '1 1 25%').style('min-width', '180px');

            var mapW = Math.min(W * 0.25, 200);
            var mapH = mapW * 0.68;

            if (hasA) {
                mapDiv.append('div')
                    .style('font-size', '9px').style('color', colA)
                    .style('font-family', '"IBM Plex Mono",monospace')
                    .style('font-weight', '600').style('margin-bottom', '3px')
                    .text(playerA.Player.split(' ').pop() + ' · ' + shotsA.length + ' shots');
                renderMiniPitch(mapDiv.append('div').node(), shotsA, mapW, mapH, isDark);
            }

            if (hasB) {
                mapDiv.append('div')
                    .style('font-size', '9px').style('color', colB)
                    .style('font-family', '"IBM Plex Mono",monospace')
                    .style('font-weight', '600')
                    .style('margin-top', hasA ? '10px' : '0')
                    .style('margin-bottom', '3px')
                    .text(playerB.Player.split(' ').pop() + ' · ' + shotsB.length + ' shots');
                renderMiniPitch(mapDiv.append('div').node(), shotsB, mapW, mapH, isDark);
            }
        }
    };


    // ─────────────────────────────────────────────────────────────────────────
    //  CHART 11 — LEAGUE FLOW DISTRIBUTION
    //  Stacked horizontal bars showing FES tier distribution per league
    // ─────────────────────────────────────────────────────────────────────────
    window._FE.renderLeagueFlow = function (containerId, players, theme) {
        var el = document.getElementById(containerId);
        if (!el || !players || !players.length) return;
        var isDark = theme !== 'light';
        var c = tok(isDark);

        d3.select(el).selectAll('*').remove();
        el.style.position = 'relative';

        var tiers = [
            { name: 'Elite',     min: 90, color: '#f59e0b' },
            { name: 'Above Avg', min: 75, color: '#10b981' },
            { name: 'Average',   min: 50, color: isDark ? '#00d4ff' : '#0891b2' },
            { name: 'Below Avg', min: 0,  color: c.muted },
        ];

        var leagues = [];
        var leagueSet = {};
        players.forEach(function (p) {
            if (!leagueSet[p.League]) { leagues.push(p.League); leagueSet[p.League] = true; }
        });
        leagues.sort();

        // Build data: per league, count players in each tier
        var data = leagues.map(function (lg) {
            var lp = players.filter(function (p) { return p.League === lg; });
            var counts = tiers.map(function (t, i) {
                var nextMin = i > 0 ? tiers[i - 1].min : 101;
                var count = lp.filter(function (p) {
                    var pct = +p.Percentile;
                    return pct >= t.min && pct < nextMin;
                }).length;
                var names = lp.filter(function (p) {
                    var pct = +p.Percentile;
                    return pct >= t.min && pct < nextMin;
                }).sort(function (a, b) { return +b['Finishing Efficiency'] - +a['Finishing Efficiency']; })
                .slice(0, 5).map(function (p) { return p.Player; });
                return { tier: t.name, count: count, color: t.color, pct: lp.length > 0 ? count / lp.length : 0, names: names };
            });
            return { league: lg, tiers: counts, total: lp.length };
        });

        var W = el.clientWidth || 600;
        var m = { top: 40, right: 60, bottom: 50, left: 120 };
        var w = W - m.left - m.right;
        var rowH = 36;
        var H = m.top + leagues.length * (rowH + 12) + m.bottom;

        var svg = d3.select(el).append('svg')
            .attr('width', W).attr('height', H)
            .style('display', 'block').style('background', c.bg);

        // Title
        svg.append('text').attr('x', m.left).attr('y', 18)
            .style('fill', c.text).style('font-size', '11px').style('font-weight', '800')
            .style('font-family', "'Syne',sans-serif")
            .text('LEAGUE FINISHING QUALITY');
        svg.append('text').attr('x', m.left).attr('y', 32)
            .style('fill', c.dim).style('font-size', '9px')
            .style('font-family', '"IBM Plex Mono",monospace')
            .text('player distribution across FES tiers  ·  hover for details');

        var g = svg.append('g').attr('transform', 'translate(' + m.left + ',' + m.top + ')');

        var tip = makeTip(el, isDark);

        // Reference lines at 25%, 50%, 75%
        [0.25, 0.5, 0.75].forEach(function (frac) {
            g.append('line')
                .attr('x1', w * frac).attr('y1', -4)
                .attr('x2', w * frac).attr('y2', leagues.length * (rowH + 12) - 8)
                .style('stroke', c.border).style('stroke-dasharray', '3,3')
                .style('opacity', 0.5);
            g.append('text')
                .attr('x', w * frac).attr('y', -8)
                .attr('text-anchor', 'middle')
                .style('fill', c.dim).style('font-size', '8px')
                .style('font-family', '"IBM Plex Mono",monospace')
                .text((frac * 100) + '%');
        });

        data.forEach(function (d, li) {
            var y = li * (rowH + 12);

            // League color strip
            g.append('rect')
                .attr('x', -6).attr('y', y)
                .attr('width', 3).attr('height', rowH)
                .attr('rx', 1.5)
                .style('fill', lc(d.league, isDark));

            // League label
            g.append('text')
                .attr('x', -12).attr('y', y + rowH / 2 + 4)
                .attr('text-anchor', 'end')
                .style('fill', lc(d.league, isDark)).style('font-size', '10px')
                .style('font-weight', '700')
                .style('font-family', "'Syne',sans-serif")
                .text(d.league);

            // Stacked bars
            var xOff = 0;
            d.tiers.forEach(function (t, ti) {
                var segW = w * t.pct;
                if (segW < 0.5) { xOff += segW; return; }

                var rect = g.append('rect')
                    .attr('x', xOff).attr('y', y)
                    .attr('width', 0).attr('height', rowH)
                    .attr('rx', ti === 0 ? 4 : (ti === d.tiers.length - 1 ? 4 : 0))
                    .style('fill', t.color)
                    .style('opacity', 0.7);

                rect.transition()
                    .delay(li * 80 + ti * 50)
                    .duration(500).ease(d3.easeExpOut)
                    .attr('width', segW);

                // Tooltip on hover
                rect.on('mouseover', function () {
                    d3.select(this).style('opacity', 1);
                    var html = '<div style="font-family:\'IBM Plex Mono\',monospace;font-size:11px;">'
                        + '<b style="color:' + lc(d.league, isDark) + ';">' + d.league + '</b>'
                        + '<br><span style="color:' + t.color + ';">' + t.tier + '</span>'
                        + ': ' + t.count + ' players (' + (t.pct * 100).toFixed(1) + '%)'
                        + (t.names.length ? '<br><span style="font-size:9px;color:' + c.muted + ';">'
                            + t.names.join(', ')
                            + (t.count > 5 ? ' +' + (t.count - 5) + ' more' : '') + '</span>' : '')
                        + '</div>';
                    tip.style('opacity', 1).html(html);
                }).on('mousemove', function (ev) {
                    var pos = d3.pointer(ev, el);
                    tip.style('left', (pos[0] + 14) + 'px').style('top', (pos[1] - 14) + 'px');
                }).on('mouseout', function () {
                    d3.select(this).style('opacity', 0.7);
                    tip.style('opacity', 0);
                });

                // Percentage label inside segment (if wide enough)
                if (segW > 32) {
                    g.append('text')
                        .attr('x', xOff + segW / 2).attr('y', y + rowH / 2 + 4)
                        .attr('text-anchor', 'middle')
                        .style('fill', 'rgba(255,255,255,0.85)').style('font-size', '9px')
                        .style('font-weight', '600')
                        .style('font-family', '"IBM Plex Mono",monospace')
                        .style('opacity', 0)
                        .text((t.pct * 100).toFixed(0) + '%')
                        .transition().delay(li * 80 + ti * 50 + 400).duration(200)
                        .style('opacity', 1);
                }

                xOff += segW;
            });

            // Player count on right
            g.append('text')
                .attr('x', w + 8).attr('y', y + rowH / 2 + 4)
                .style('fill', c.dim).style('font-size', '9px')
                .style('font-family', '"IBM Plex Mono",monospace')
                .text('n=' + d.total);
        });

        // Tier legend below
        var legG = svg.append('g')
            .attr('transform', 'translate(' + m.left + ',' + (H - 20) + ')');
        var lx = 0;
        tiers.forEach(function (t) {
            legG.append('rect').attr('x', lx).attr('y', -4)
                .attr('width', 10).attr('height', 10).attr('rx', 2)
                .style('fill', t.color).style('opacity', 0.7);
            var txt = legG.append('text').attr('x', lx + 14).attr('y', 5)
                .style('fill', c.muted).style('font-size', '9px')
                .style('font-family', '"IBM Plex Mono",monospace')
                .text(t.name + ' (≥' + t.min + 'th pct)');
            lx += txt.node().getComputedTextLength() + 28;
        });
    };


    // ─────────────────────────────────────────────────────────────────────────
    //  renderAll — entry point called from Dash clientside callback
    // ─────────────────────────────────────────────────────────────────────────
    window._FE.renderAll = function (chartData, theme) {
        if (!chartData || !chartData.players || !chartData.players.length) return;
        var p = chartData.players;
        var t = theme || 'dark';
        // Double rAF + 50ms timeout: let React commit DOM and grid reflow before measuring clientWidth
        requestAnimationFrame(function () {
            requestAnimationFrame(function () {
                setTimeout(function () {
                    window._FE.renderBubble('d3-bubble', p, t);
                    window._FE.renderBeeswarm('d3-beeswarm', p, t);
                    window._FE.renderPerformance('d3-performance', p, t);
                    window._FE.renderEfficiencyScatter('d3-efficiency-scatter', p, t);
                    window._FE.renderShotsGoals('d3-shots-goals', p, t);
                    window._FE.renderGlobalRanking('d3-global-ranking', p, t);
                    window._FE.renderLeagueFlow('d3-league-flow', p, t);
                }, 50);
            });
        });
    };

    // renderPlayerCard is called separately from its own callback (player selection)

})();
