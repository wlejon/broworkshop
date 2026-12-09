// High-DPI Canvas2D renderers for CEGIS Forge:
// 1. Domain & Counterexample Proof Map (2D Cartesian for 2-param, function plot for 1-param)
// 2. Starship Power & Thermal Telemetry schematic (Tab 2)

function setupCanvas(canvas) {
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const w = Math.max(100, canvas.clientWidth || 500);
    const h = Math.max(100, canvas.clientHeight || 300);
    if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) {
        canvas.width = Math.round(w * dpr);
        canvas.height = Math.round(h * dpr);
    }
    const ctx = canvas.getContext('2d');
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    return { ctx, w, h };
}

function fmtCompact(v) {
    const abs = Math.abs(v);
    if (abs >= 1e9) return (v / 1e9).toFixed(2).replace(/\.00$/, '') + 'B';
    if (abs >= 1e6) return (v / 1e6).toFixed(1).replace(/\.0$/, '') + 'M';
    if (abs >= 1e4) return (v / 1e3).toFixed(0) + 'k';
    return String(Math.round(v));
}

function drawRoundedTag(ctx, x, y, text, bg, border, fg) {
    ctx.font = '600 10px ui-monospace, Menlo, Consolas, monospace';
    const tw = ctx.measureText(text).width;
    const padX = 6, boxH = 18;
    const boxW = tw + padX * 2;
    ctx.fillStyle = bg;
    ctx.strokeStyle = border;
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.roundRect(x, y, boxW, boxH, 4);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = fg;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText(text, x + padX, y + boxH / 2 + 0.5);
    return { w: boxW, h: boxH };
}

export function drawProofMap(canvas, state) {
    if (!canvas) return;
    const { ctx, w, h } = setupCanvas(canvas);

    // Background
    ctx.fillStyle = '#090d14';
    ctx.fillRect(0, 0, w, h);

    const pad = { left: 58, right: 24, top: 28, bottom: 42 };
    const pw = Math.max(60, w - pad.left - pad.right);
    const ph = Math.max(60, h - pad.top - pad.bottom);

    const params = state.params || ['a', 'b'];
    const domMin = state.domain ? state.domain[0] : 0;
    const domMax = state.domain ? state.domain[1] : 100;
    const span = Math.max(1, domMax - domMin);
    const verified = !!state.verified;
    const cexs = state.counterexamples || [];
    const probe = state.probe || {};

    // Plot box background
    ctx.fillStyle = verified ? '#0b1815' : '#0e131d';
    ctx.fillRect(pad.left, pad.top, pw, ph);

    if (params.length >= 2) {
        draw2DMap(ctx, pad, pw, ph, params, domMin, domMax, span, verified, cexs, probe, state);
    } else {
        draw1DPlot(ctx, pad, pw, ph, params[0] || 'x', domMin, domMax, span, verified, cexs, probe, state);
    }

    // Outer frame border
    ctx.strokeStyle = verified ? '#2a6f52' : '#26344a';
    ctx.lineWidth = 1.25;
    ctx.strokeRect(pad.left, pad.top, pw, ph);

    // Top-right proof watermark badge
    const badgeText = verified ? 'PROVEN OVER FULL DOMAIN' : (cexs.length > 0 ? 'SMT SEARCHING' : 'READY TO PROVE');
    const bw = ctx.measureText(badgeText).width + 18;
    drawRoundedTag(
        ctx,
        pad.left + pw - bw - 8,
        pad.top + 8,
        badgeText,
        verified ? 'rgba(16, 62, 46, 0.92)' : 'rgba(30, 41, 59, 0.9)',
        verified ? '#34d399' : '#475569',
        verified ? '#86efac' : '#cbd5e1'
    );
}

function draw2DMap(ctx, pad, pw, ph, params, domMin, domMax, span, verified, cexs, probe, state) {
    // 1. Discrepancy heatmap of initial buggy draft vs reference
    const gridN = 44;
    const cellW = pw / gridN;
    const cellH = ph / gridN;
    const evalRef = state.evalRef;
    const evalBuggy = state.evalBuggy;

    if (evalRef && evalBuggy) {
        for (let gy = 0; gy < gridN; gy++) {
            const bVal = Math.round(domMin + ((gridN - 1 - gy + 0.5) / gridN) * span);
            for (let gx = 0; gx < gridN; gx++) {
                const aVal = Math.round(domMin + ((gx + 0.5) / gridN) * span);
                const rVal = evalRef(aVal, bVal);
                const bOut = evalBuggy(aVal, bVal);
                const x = pad.left + gx * cellW;
                const y = pad.top + gy * cellH;
                if (rVal !== bOut) {
                    ctx.fillStyle = verified
                        ? 'rgba(248, 113, 113, 0.14)'
                        : 'rgba(248, 113, 113, 0.28)';
                    ctx.fillRect(x, y, cellW + 0.5, cellH + 0.5);
                } else if (verified) {
                    ctx.fillStyle = 'rgba(52, 211, 153, 0.10)';
                    ctx.fillRect(x, y, cellW + 0.5, cellH + 0.5);
                }
            }
        }
    }

    // Verified emerald coverage veil
    if (verified) {
        const grad = ctx.createLinearGradient(pad.left, pad.top, pad.left + pw, pad.top + ph);
        grad.addColorStop(0, 'rgba(52, 211, 153, 0.12)');
        grad.addColorStop(1, 'rgba(16, 185, 129, 0.05)');
        ctx.fillStyle = grad;
        ctx.fillRect(pad.left, pad.top, pw, ph);
    }

    // Grid lines & ticks
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.14)';
    ctx.lineWidth = 1;
    ctx.font = '10px ui-monospace, Menlo, Consolas, monospace';
    ctx.fillStyle = '#8b9ab0';
    for (let i = 0; i <= 4; i++) {
        const frac = i / 4;
        const val = domMin + frac * span;
        const x = pad.left + frac * pw;
        const y = pad.top + (1 - frac) * ph;

        ctx.beginPath();
        ctx.moveTo(x, pad.top);
        ctx.lineTo(x, pad.top + ph);
        ctx.stroke();

        ctx.beginPath();
        ctx.moveTo(pad.left, y);
        ctx.lineTo(pad.left + pw, y);
        ctx.stroke();

        ctx.textAlign = 'center';
        ctx.textBaseline = 'top';
        ctx.fillText(fmtCompact(val), x, pad.top + ph + 7);

        ctx.textAlign = 'right';
        ctx.textBaseline = 'middle';
        ctx.fillText(fmtCompact(val), pad.left - 8, y);
    }

    // Axis labels
    ctx.fillStyle = '#93c5fd';
    ctx.font = '600 11px ui-monospace, Menlo, Consolas, monospace';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'bottom';
    ctx.fillText(params[0] + '  [domain ' + fmtCompact(domMin) + ' .. ' + fmtCompact(domMax) + ']', pad.left + pw / 2, pad.top + ph + 36);

    ctx.save();
    ctx.translate(15, pad.top + ph / 2);
    ctx.rotate(-Math.PI / 2);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'top';
    ctx.fillText(params[1], 0, 0);
    ctx.restore();

    const invSpan = span > 0 ? 1 / span : 0;
    const toX = (v) => pad.left + Math.max(0, Math.min(1, (v - domMin) * invSpan)) * pw;
    const toY = (v) => pad.top + (1 - Math.max(0, Math.min(1, (v - domMin) * invSpan))) * ph;

    // Gold live playground probe crosshair
    const pa = probe[params[0]];
    const pb = probe[params[1]];
    if (typeof pa === 'number' && typeof pb === 'number') {
        const px = toX(pa);
        const py = toY(pb);
        ctx.strokeStyle = 'rgba(251, 191, 36, 0.55)';
        ctx.setLineDash([4, 4]);
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(px, pad.top);
        ctx.lineTo(px, pad.top + ph);
        ctx.moveTo(pad.left, py);
        ctx.lineTo(pad.left + pw, py);
        ctx.stroke();
        ctx.setLineDash([]);

        ctx.fillStyle = '#fbbf24';
        ctx.strokeStyle = '#0c0e12';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(px, py, 5.5, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
    }

    // Red SMT counterexample pins with non-overlapping tags (selected round highlighted)
    const selIdx = typeof state.selectedRoundIdx === 'number' ? state.selectedRoundIdx : -1;
    cexs.forEach((cex, idx) => {
        const aVal = cex.params ? cex.params[params[0]] : cex.inputs[0];
        const bVal = cex.params ? cex.params[params[1]] : cex.inputs[1];
        if (typeof aVal !== 'number' || typeof bVal !== 'number') return;
        const cx = toX(aVal);
        const cy = toY(bVal);
        const isSel = idx === selIdx;

        // Pulse ring
        ctx.strokeStyle = isSel ? 'rgba(251, 191, 36, 0.92)' : 'rgba(248, 113, 113, 0.5)';
        ctx.lineWidth = isSel ? 2.6 : 1.5;
        ctx.beginPath();
        ctx.arc(cx, cy, isSel ? 16 : 12, 0, Math.PI * 2);
        ctx.stroke();

        // Pin dot
        ctx.fillStyle = isSel ? '#f97316' : '#ef4444';
        ctx.strokeStyle = isSel ? '#fef08a' : '#fff1f2';
        ctx.lineWidth = isSel ? 2.2 : 1.6;
        ctx.beginPath();
        ctx.arc(cx, cy, isSel ? 7.5 : 6.5, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();

        // Pin number
        ctx.fillStyle = '#ffffff';
        ctx.font = '700 9px ui-monospace, Menlo, Consolas, monospace';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(String(idx + 1), cx, cy + 0.5);

        // Callout badge
        const label = `R${idx + 1}: (${fmtCompact(aVal)}, ${fmtCompact(bVal)})`;
        ctx.font = '600 10px ui-monospace, Menlo, Consolas, monospace';
        const tw = ctx.measureText(label).width + 12;
        let lx = cx + 11;
        let ly = cy - 22 + (idx % 2 === 1 ? 26 : 0);
        if (lx + tw > pad.left + pw - 6) lx = cx - tw - 11;
        if (ly < pad.top + 28) ly = pad.top + 30 + idx * 22;
        if (ly + 18 > pad.top + ph - 6) ly = pad.top + ph - 24;
        drawRoundedTag(
            ctx, lx, ly, label,
            isSel ? 'rgba(66, 32, 6, 0.95)' : 'rgba(48, 14, 20, 0.92)',
            isSel ? '#fbbf24' : '#f87171',
            isSel ? '#fef08a' : '#fecaca'
        );
    });
}

function draw1DPlot(ctx, pad, pw, ph, param, domMin, domMax, span, verified, cexs, probe, state) {
    const evalRef = state.evalRef;
    const evalBuggy = state.evalBuggy;
    const samples = 160;
    const xs = [], ysRef = [], ysBug = [];
    let yMin = Infinity, yMax = -Infinity;

    for (let i = 0; i <= samples; i++) {
        const xv = Math.round(domMin + (i / samples) * span);
        const rv = evalRef ? evalRef(xv) : xv;
        const bv = evalBuggy ? evalBuggy(xv) : rv;
        xs.push(xv);
        ysRef.push(rv);
        ysBug.push(bv);
        if (rv < yMin) yMin = rv;
        if (rv > yMax) yMax = rv;
        if (bv < yMin) yMin = bv;
        if (bv > yMax) yMax = bv;
    }
    for (const cex of cexs) {
        if (typeof cex.candidateOutput === 'number') {
            yMin = Math.min(yMin, cex.candidateOutput);
            yMax = Math.max(yMax, cex.candidateOutput);
        }
        if (typeof cex.expectedOutput === 'number') {
            yMin = Math.min(yMin, cex.expectedOutput);
            yMax = Math.max(yMax, cex.expectedOutput);
        }
    }
    if (!Number.isFinite(yMin) || yMin === yMax) { yMin = domMin; yMax = domMax; }
    const yPad = Math.max(1, (yMax - yMin) * 0.12);
    yMin -= yPad;
    yMax += yPad;
    const ySpan = Math.max(1, yMax - yMin);

    const invSpan = span > 0 ? 1 / span : 0;
    const invYSpan = ySpan > 0 ? 1 / ySpan : 0;
    const toX = (v) => pad.left + Math.max(0, Math.min(1, (v - domMin) * invSpan)) * pw;
    const toY = (v) => pad.top + (1 - Math.max(0, Math.min(1, (v - yMin) * invYSpan))) * ph;

    // Grid lines
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.14)';
    ctx.lineWidth = 1;
    ctx.font = '10px ui-monospace, Menlo, Consolas, monospace';
    ctx.fillStyle = '#8b9ab0';
    for (let i = 0; i <= 4; i++) {
        const frac = i / 4;
        const x = pad.left + frac * pw;
        const y = pad.top + (1 - frac) * ph;
        ctx.beginPath(); ctx.moveTo(x, pad.top); ctx.lineTo(x, pad.top + ph); ctx.stroke();
        ctx.beginPath(); ctx.moveTo(pad.left, y); ctx.lineTo(pad.left + pw, y); ctx.stroke();

        ctx.textAlign = 'center';
        ctx.textBaseline = 'top';
        ctx.fillText(fmtCompact(domMin + frac * span), x, pad.top + ph + 7);

        ctx.textAlign = 'right';
        ctx.textBaseline = 'middle';
        ctx.fillText(fmtCompact(yMin + frac * ySpan), pad.left - 8, y);
    }

    // Discrepancy vertical shading
    if (evalRef && evalBuggy) {
        const stepW = pw / samples;
        for (let i = 0; i < samples; i++) {
            if (ysRef[i] !== ysBug[i]) {
                ctx.fillStyle = verified ? 'rgba(248, 113, 113, 0.11)' : 'rgba(248, 113, 113, 0.20)';
                ctx.fillRect(pad.left + i * stepW, pad.top, stepW + 0.5, ph);
            } else if (verified) {
                ctx.fillStyle = 'rgba(52, 211, 153, 0.08)';
                ctx.fillRect(pad.left + i * stepW, pad.top, stepW + 0.5, ph);
            }
        }
    }

    // Buggy initial draft curve (dashed coral)
    ctx.strokeStyle = 'rgba(248, 113, 113, 0.85)';
    ctx.setLineDash([5, 4]);
    ctx.lineWidth = 1.75;
    ctx.beginPath();
    for (let i = 0; i <= samples; i++) {
        const px = toX(xs[i]), py = toY(ysBug[i]);
        if (i === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
    }
    ctx.stroke();
    ctx.setLineDash([]);

    // Reference / Proven curve (emerald)
    ctx.strokeStyle = '#34d399';
    ctx.lineWidth = 2.4;
    ctx.beginPath();
    for (let i = 0; i <= samples; i++) {
        const px = toX(xs[i]), py = toY(ysRef[i]);
        if (i === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
    }
    ctx.stroke();

    // Axis labels
    ctx.fillStyle = '#93c5fd';
    ctx.font = '600 11px ui-monospace, Menlo, Consolas, monospace';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'bottom';
    ctx.fillText(param + '  [domain ' + fmtCompact(domMin) + ' .. ' + fmtCompact(domMax) + ']', pad.left + pw / 2, pad.top + ph + 36);

    ctx.save();
    ctx.translate(15, pad.top + ph / 2);
    ctx.rotate(-Math.PI / 2);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'top';
    ctx.fillText('f(' + param + ')', 0, 0);
    ctx.restore();

    // Gold live playground probe
    const pxVal = probe[param];
    if (typeof pxVal === 'number') {
        const px = toX(pxVal);
        const py = toY(evalRef ? evalRef(pxVal) : 0);
        ctx.strokeStyle = 'rgba(251, 191, 36, 0.6)';
        ctx.setLineDash([4, 4]);
        ctx.lineWidth = 1;
        ctx.beginPath(); ctx.moveTo(px, pad.top); ctx.lineTo(px, pad.top + ph); ctx.stroke();
        ctx.setLineDash([]);
        ctx.fillStyle = '#fbbf24';
        ctx.strokeStyle = '#0c0e12';
        ctx.lineWidth = 2;
        ctx.beginPath(); ctx.arc(px, py, 5.5, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    }

    // Counterexample pins
    cexs.forEach((cex, idx) => {
        const xv = cex.params ? cex.params[param] : cex.inputs[0];
        if (typeof xv !== 'number') return;
        const cx = toX(xv);
        const cyGot = toY(cex.candidateOutput);
        const cyExp = typeof cex.expectedOutput === 'number' ? toY(cex.expectedOutput) : cyGot;

        ctx.strokeStyle = 'rgba(248, 113, 113, 0.75)';
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.moveTo(cx, cyGot);
        ctx.lineTo(cx, cyExp);
        ctx.stroke();

        ctx.fillStyle = '#ef4444';
        ctx.strokeStyle = '#fff1f2';
        ctx.lineWidth = 1.5;
        ctx.beginPath(); ctx.arc(cx, cyGot, 6, 0, Math.PI * 2); ctx.fill(); ctx.stroke();

        ctx.fillStyle = '#ffffff';
        ctx.font = '700 9px ui-monospace, Menlo, Consolas, monospace';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(String(idx + 1), cx, cyGot + 0.5);

        const label = `R${idx + 1}: ${param}=${fmtCompact(xv)} got ${fmtCompact(cex.candidateOutput)}`;
        ctx.font = '600 10px ui-monospace, Menlo, Consolas, monospace';
        const tw = ctx.measureText(label).width + 12;
        let lx = cx + 10;
        let ly = pad.top + 32 + idx * 24;
        if (lx + tw > pad.left + pw - 6) lx = cx - tw - 10;
        drawRoundedTag(ctx, lx, ly, label, 'rgba(48, 14, 20, 0.92)', '#f87171', '#fecaca');
    });
}

export function drawStarshipTelemetry(canvas, cfg, valid, repairDeltas) {
    if (!canvas) return;
    const { ctx, w, h } = setupCanvas(canvas);
    ctx.fillStyle = '#090d14';
    ctx.fillRect(0, 0, w, h);

    const pad = 16;
    const innerW = w - pad * 2;
    const usedPower = cfg.shields + cfg.weapons + cfg.engines;
    const powerOver = usedPower > cfg.reactor;
    const thermalLoad = cfg.weapons + cfg.engines;
    const thermalCap = cfg.coolant * 2;
    const thermalOver = thermalLoad > thermalCap;
    const deltas = Array.isArray(repairDeltas) ? repairDeltas : [];

    // 1. Reactor Power Allocation Stacked Bar
    ctx.font = '600 11px ui-monospace, Menlo, Consolas, monospace';
    ctx.fillStyle = '#adb8c9';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'top';
    ctx.fillText('REACTOR POWER ALLOCATION', pad, pad);

    ctx.textAlign = 'right';
    ctx.fillStyle = powerOver ? '#f87171' : '#34d399';
    ctx.fillText(`${usedPower} / ${cfg.reactor} MW`, w - pad, pad);

    const barY = pad + 18;
    const barH = 22;
    const maxScale = Math.max(120, cfg.reactor, usedPower);
    ctx.fillStyle = '#151c29';
    ctx.beginPath();
    ctx.roundRect(pad, barY, innerW, barH, 5);
    ctx.fill();

    const segs = [
        { val: cfg.shields, color: '#38bdf8', label: 'SHD' },
        { val: cfg.weapons, color: '#f97316', label: 'WPN' },
        { val: cfg.engines, color: '#a78bfa', label: 'ENG' },
    ];
    let curX = pad;
    for (const s of segs) {
        const sw = (s.val / maxScale) * innerW;
        if (sw > 1) {
            ctx.fillStyle = s.color;
            ctx.fillRect(curX, barY + 2, sw, barH - 4);
            if (sw > 30) {
                ctx.fillStyle = '#0b0f17';
                ctx.font = '700 10px ui-monospace, Menlo, Consolas, monospace';
                ctx.textAlign = 'center';
                ctx.textBaseline = 'middle';
                ctx.fillText(`${s.label} ${s.val}`, curX + sw / 2, barY + barH / 2);
            }
            curX += sw;
        }
    }

    const limX = pad + (cfg.reactor / maxScale) * innerW;
    ctx.strokeStyle = powerOver ? '#f87171' : '#34d399';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(limX, barY - 3);
    ctx.lineTo(limX, barY + barH + 3);
    ctx.stroke();

    // 2. Thermal Dissipation Bar
    const tY = barY + barH + 20;
    ctx.font = '600 11px ui-monospace, Menlo, Consolas, monospace';
    ctx.fillStyle = '#adb8c9';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'top';
    ctx.fillText('THERMAL LOAD VS COOLANT (2x)', pad, tY);

    ctx.textAlign = 'right';
    ctx.fillStyle = thermalOver ? '#f87171' : '#34d399';
    ctx.fillText(`${thermalLoad} / ${thermalCap} kJ`, w - pad, tY);

    const tBarY = tY + 18;
    const tMax = Math.max(160, thermalCap, thermalLoad);
    ctx.fillStyle = '#151c29';
    ctx.beginPath();
    ctx.roundRect(pad, tBarY, innerW, 18, 5);
    ctx.fill();

    const loadW = (thermalLoad / tMax) * innerW;
    ctx.fillStyle = thermalOver ? '#ef4444' : '#fbbf24';
    ctx.fillRect(pad, tBarY + 2, loadW, 14);

    const capX = pad + (thermalCap / tMax) * innerW;
    ctx.strokeStyle = '#38bdf8';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(capX, tBarY - 3);
    ctx.lineTo(capX, tBarY + 21);
    ctx.stroke();

    // 3. Hull & Shield Ring Schematic (shifted gently up when repair deltas shown)
    const reserveBottom = deltas.length > 0 ? 78 : 20;
    const availH = Math.max(70, h - (tBarY + 28) - reserveBottom);
    const cx = w / 2;
    const cy = tBarY + 28 + availH * 0.5;
    const radius = Math.max(24, Math.min(44, availH * 0.40));

    const shieldFrac = Math.max(0.05, Math.min(1, cfg.shields / 80));
    ctx.strokeStyle = cfg.shields < 15 ? '#f87171' : '#38bdf8';
    ctx.lineWidth = 3.5;
    ctx.beginPath();
    ctx.arc(cx, cy, radius + 7, -Math.PI / 2, -Math.PI / 2 + shieldFrac * Math.PI * 2);
    ctx.stroke();

    ctx.fillStyle = valid ? 'rgba(52, 211, 153, 0.16)' : 'rgba(248, 113, 113, 0.16)';
    ctx.strokeStyle = valid ? '#34d399' : '#f87171';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.arc(cx, cy, radius - 2, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = valid ? '#86efac' : '#fca5a5';
    ctx.font = '700 11px ui-monospace, Menlo, Consolas, monospace';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(valid ? 'NOMINAL' : 'FAULT', cx, cy - 5);
    ctx.fillStyle = '#adb8c9';
    ctx.font = '10px ui-monospace, Menlo, Consolas, monospace';
    ctx.fillText(valid ? 'SMT SAT' : 'UNSAT', cx, cy + 10);

    // 4. Before -> After SMT Repair Delta Strip directly on Telemetry Canvas
    if (deltas.length > 0) {
        const stripY = h - 68;
        ctx.fillStyle = '#0e1622';
        ctx.strokeStyle = '#254c3c';
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.roundRect(pad, stripY, innerW, 54, 6);
        ctx.fill();
        ctx.stroke();

        ctx.font = '600 10px ui-monospace, Menlo, Consolas, monospace';
        ctx.fillStyle = '#34d399';
        ctx.textAlign = 'left';
        ctx.textBaseline = 'top';
        ctx.fillText('BEFORE → AFTER SMT REPAIR DELTAS', pad + 10, stripY + 7);

        let dx = pad + 10;
        let dy = stripY + 25;
        for (const d of deltas) {
            const sign = d.diff > 0 ? `+${d.diff}` : `${d.diff}`;
            const label = `${d.field} ${d.before}→${d.after} (${sign})`;
            const tw = ctx.measureText(label).width + 14;
            if (dx + tw > w - pad - 6) {
                dx = pad + 10;
                dy += 20;
            }
            const pos = d.diff > 0;
            drawRoundedTag(
                ctx, dx, dy, label,
                pos ? 'rgba(16, 54, 40, 0.92)' : 'rgba(56, 38, 16, 0.92)',
                pos ? '#34d399' : '#fbbf24',
                pos ? '#a7f3d0' : '#fde68a'
            );
            dx += tw + 6;
        }
    }
}
