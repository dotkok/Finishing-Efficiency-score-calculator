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

    // ── Theme tokens ──────────────────────────────────────────────────────────
    function tok(isDark) {
        return {
            bg:      isDark ? '#111827' : '#ffffff',
            surface: isDark ? '#1a2235' : '#f8fafc',
            border:  isDark ? '#1e2d45' : '#d1dce8',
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
        dark:  { 'Premier League': '#00d4ff', 'La Liga': '#f59e0b', 'Bundesliga': '#ef4444' },
        light: { 'Premier League': '#0891b2', 'La Liga': '#d97706', 'Bundesliga': '#dc2626' },
    };
    function lc(league, isDark) {
        return (isDark ? LC.dark : LC.light)[league] || (isDark ? '#00d4ff' : '#0891b2');
    }

    // FE colour scale: navy → deep-blue → purple → cyan → amber
    const FE_CS = ['#0a0e1a', '#1e3a5f', '#7c3aed', '#00d4ff', '#f59e0b'];

    function feColorScale(extent) {
        return d3.scaleSequential().domain(extent)
            .interpolator(d3.interpolateRgbBasis(FE_CS));
    }

    // ── Tooltip ───────────────────────────────────────────────────────────────
    function makeTip(el, isDark) {
        const c = tok(isDark);
        return d3.select(el).append('div')
            .style('position', 'absolute')
            .style('pointer-events', 'none')
            .style('opacity', 0)
            .style('background', c.surface)
            .style('border', `1px solid ${c.accent}`)
            .style('border-left', `3px solid ${c.accent}`)
            .style('border-radius', '4px')
            .style('padding', '10px 14px')
            .style('font-family', '"IBM Plex Mono", monospace')
            .style('font-size', '11px')
            .style('color', c.text)
            .style('z-index', 500)
            .style('min-width', '190px')
            .style('line-height', '1.55')
            .style('box-shadow', '0 8px 32px rgba(0,0,0,0.5)');
    }

    function tipHTML(d, isDark) {
        const c   = tok(isDark);
        const col = lc(d.League, isDark);
        const fe  = parseFloat(d['Finishing Efficiency']);
        const diff = (+d.Gls - +d.xG);
        const over = diff >= 0;
        const pct  = parseFloat(d.Percentile || 0);
        const tier = pct >= 90 ? ['Elite', '#f59e0b']
                   : pct >= 75 ? ['Above Avg', '#10b981']
                   : pct >= 50 ? ['Average', '#00d4ff']
                   :             ['Below Avg', '#8899aa'];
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
        const uid  = 'cb' + Math.random().toString(36).slice(2);
        const defs = svg.append('defs');
        const grad = defs.append('linearGradient').attr('id', uid).attr('gradientTransform', 'rotate(90)');
        [['0%','#f59e0b'],['25%','#00d4ff'],['55%','#7c3aed'],['80%','#1e3a5f'],['100%','#0a0e1a']]
            .forEach(([o,col]) => grad.append('stop').attr('offset',o).attr('stop-color',col));
        const c  = tok(isDark);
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
    //  renderAll — entry point called from Dash clientside callback
    // ─────────────────────────────────────────────────────────────────────────
    window._FE.renderAll = function (chartData, theme) {
        if (!chartData || !chartData.players || !chartData.players.length) return;
        const p = chartData.players;
        const t = theme || 'dark';
        // rAF so DOM containers are settled before measuring clientWidth
        requestAnimationFrame(function () {
            window._FE.renderBubble('d3-bubble', p, t);
            window._FE.renderBeeswarm('d3-beeswarm', p, t);
            window._FE.renderPerformance('d3-performance', p, t);
        });
    };

})();
