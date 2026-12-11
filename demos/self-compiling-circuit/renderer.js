// renderer.js — High-DPI 60-120 FPS Canvas hardware-oscilloscope visualizer for
// the Self-Compiling Neural Circuit. Purely visual, zero interactive controls,
// zero prose walls: packets visibly split between the emerald Fast Lane (~17 ms)
// and amber Qwen4 Cold Core (~1,050 ms), firing violet GPU compilation waves
// that spawn new Specialist Nodes live while the 5-regime mastery bars climb.

const COLORS = {
    bg: '#070b12',
    grid: 'rgba(148, 163, 184, 0.055)',
    border: 'rgba(148, 163, 184, 0.14)',
    text: '#e2e8f0',
    muted: '#64748b',
    fast: '#10b981',
    fastGlow: 'rgba(16, 185, 129, 0.32)',
    cold: '#f59e0b',
    coldGlow: 'rgba(245, 158, 11, 0.30)',
    compile: '#8b5cf6',
    compileGlow: 'rgba(139, 92, 246, 0.42)',
    err: '#ef4444',
    script: '#f43f5e',
    cyan: '#38bdf8',
};

function bezierPt(p0, p1, p2, p3, t) {
    const u = 1 - t;
    const tt = t * t, uu = u * u;
    const uuu = uu * u, ttt = tt * t;
    return {
        x: uuu * p0.x + 3 * uu * t * p1.x + 3 * u * tt * p2.x + ttt * p3.x,
        y: uuu * p0.y + 3 * uu * t * p1.y + 3 * u * tt * p2.y + ttt * p3.y,
    };
}

function drawRoundedRect(ctx, x, y, w, h, r) {
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.lineTo(x + w - r, y);
    ctx.quadraticCurveTo(x + w, y, x + w, y + r);
    ctx.lineTo(x + w, y + h - r);
    ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
    ctx.lineTo(x + r, y + h);
    ctx.quadraticCurveTo(x, y + h, x, y + h - r);
    ctx.lineTo(x, y + r);
    ctx.quadraticCurveTo(x, y, x + r, y);
    ctx.closePath();
}

export function createCircuitRenderer(canvas) {
    const ctx = canvas.getContext('2d');
    const packets = [];
    const pulses = [];
    const latencyHistory = []; // { ms, isCold, isCompile }
    const marginHistory = [];  // { margin, isFast, isErr }
    const recentSnippets = [];

    let width = 1360;
    let height = 840;
    let dpr = 1;
    let time = 0;

    function resize() {
        dpr = Math.min(window.devicePixelRatio || 1, 2);
        width = Math.max(320, window.innerWidth || 1360);
        height = Math.max(240, window.innerHeight || 840);
        canvas.width = Math.round(width * dpr);
        canvas.height = Math.round(height * dpr);
    }

    function layoutNodes(specialists) {
        const topH = height * 0.62;
        const streamX = width * 0.11;
        const routerX = width * 0.28;
        const fastX = width * 0.60;
        const outX = width * 0.89;
        const midY = topH * 0.50;

        const n = Math.max(1, specialists.length);
        const fastTop = topH * 0.16;
        const fastBot = topH * 0.54;
        const spNodes = [];
        for (let i = 0; i < n; i++) {
            const denom = n - 1;
            const frac = denom > 0 ? i / denom : 0.5;
            const sx = n <= 3
                ? fastX
                : fastX + ((i & 1) ? 74 : -74);
            const sy = fastTop + frac * (fastBot - fastTop);
            spNodes.push({ id: specialists[i].id, label: specialists[i].label, x: sx, y: sy, info: specialists[i] });
        }

        return {
            topH,
            stream: { x: streamX, y: midY },
            router: { x: routerX, y: midY },
            cold: { x: width * 0.50, y: topH * 0.80 },
            trainer: { x: width * 0.72, y: topH * 0.80 },
            out: { x: outX, y: midY * 0.82 },
            spNodes,
        };
    }

    function onEvent(ev, state) {
        const isFast = ev.path === 'fast_reflex';
        latencyHistory.push({ ms: ev.totalMs, isCold: !isFast, isCompile: false });
        if (latencyHistory.length > 140) latencyHistory.shift();

        marginHistory.push({
            margin: Math.min(10, Math.max(0, ev.extractMinMargin || 0)),
            isFast,
            isErr: !!ev.silentError,
        });
        if (marginHistory.length > 110) marginHistory.shift();

        recentSnippets.unshift({
            text: ev.snippet,
            isFast,
            spId: ev.specialistId,
            wave: ev.waveIdx,
            ms: ev.totalMs,
        });
        if (recentSnippets.length > 7) recentSnippets.pop();

        packets.push({
            t: 0,
            speed: isFast ? 1.55 : 0.72,
            isFast,
            spId: Math.min(ev.specialistId, Math.max(0, state.specialists.length - 1)),
            isErr: !!ev.silentError,
        });
        if (packets.length > 64) packets.shift();
    }

    function onCompile(rep) {
        latencyHistory.push({ ms: 1050, isCold: false, isCompile: true });
        if (latencyHistory.length > 140) latencyHistory.shift();
        pulses.push({
            t: 0,
            spId: rep.specialistId,
            kind: rep.kind,
        });
    }

    function drawTrace(p0, p3, color, lw) {
        const cx = (p0.x + p3.x) * 0.5;
        ctx.beginPath();
        ctx.moveTo(p0.x, p0.y);
        ctx.bezierCurveTo(cx, p0.y, cx, p3.y, p3.x, p3.y);
        ctx.strokeStyle = color;
        ctx.lineWidth = lw;
        ctx.stroke();
    }

    function drawNode(x, y, r, stroke, fill, title, sub, glow) {
        if (glow) {
            ctx.beginPath();
            ctx.arc(x, y, r + 10, 0, Math.PI * 2);
            ctx.fillStyle = glow;
            ctx.fill();
        }
        ctx.beginPath();
        ctx.arc(x, y, r, 0, Math.PI * 2);
        ctx.fillStyle = fill;
        ctx.fill();
        ctx.lineWidth = 2;
        ctx.strokeStyle = stroke;
        ctx.stroke();

        ctx.fillStyle = COLORS.text;
        ctx.font = '600 12px ui-monospace, monospace';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(title, x, y - (sub ? 6 : 0));
        if (sub) {
            ctx.fillStyle = COLORS.muted;
            ctx.font = '10px ui-monospace, monospace';
            ctx.fillText(sub, x, y + 9);
        }
    }

    function render(dt, state) {
        time += dt;
        ctx.save();
        ctx.scale(dpr, dpr);

        // Background + subtle oscilloscope grid
        ctx.fillStyle = COLORS.bg;
        ctx.fillRect(0, 0, width, height);
        ctx.strokeStyle = COLORS.grid;
        ctx.lineWidth = 1;
        const step = 36;
        ctx.beginPath();
        for (let x = step; x < width; x += step) {
            ctx.moveTo(x, 0); ctx.lineTo(x, height);
        }
        for (let y = step; y < height; y += step) {
            ctx.moveTo(0, y); ctx.lineTo(width, y);
        }
        ctx.stroke();

        const lay = layoutNodes(state.specialists);

        // 1. Draw Circuit Bus Traces
        drawTrace(lay.stream, lay.router, 'rgba(56, 189, 248, 0.35)', 2);
        for (const sp of lay.spNodes) {
            drawTrace(lay.router, sp, 'rgba(16, 185, 129, 0.28)', 1.75);
            drawTrace(sp, lay.out, 'rgba(16, 185, 129, 0.25)', 1.75);
        }
        drawTrace(lay.router, lay.cold, 'rgba(245, 158, 11, 0.32)', 2);
        drawTrace(lay.cold, lay.trainer, 'rgba(139, 92, 246, 0.35)', 2);
        drawTrace(lay.cold, lay.out, 'rgba(245, 158, 11, 0.20)', 1.5);
        if (lay.spNodes.length > 0) {
            const newest = lay.spNodes[lay.spNodes.length - 1];
            drawTrace(lay.trainer, newest, state.compiling ? COLORS.compile : 'rgba(139, 92, 246, 0.26)', state.compiling ? 2.5 : 1.5);
        }

        // 2. Animate Signal Packets
        for (let i = packets.length - 1; i >= 0; i--) {
            const pk = packets[i];
            pk.t += dt * pk.speed;
            if (pk.t >= 1) {
                packets.splice(i, 1);
                continue;
            }
            let p0, p3, u;
            if (pk.t < 0.25) {
                p0 = lay.stream; p3 = lay.router; u = pk.t / 0.25;
            } else if (pk.isFast) {
                const sp = lay.spNodes[Math.min(pk.spId, lay.spNodes.length - 1)] || lay.spNodes[0];
                if (pk.t < 0.65) { p0 = lay.router; p3 = sp; u = (pk.t - 0.25) / 0.40; }
                else { p0 = sp; p3 = lay.out; u = (pk.t - 0.65) / 0.35; }
            } else {
                if (pk.t < 0.65) { p0 = lay.router; p3 = lay.cold; u = (pk.t - 0.25) / 0.40; }
                else { p0 = lay.cold; p3 = lay.trainer; u = (pk.t - 0.65) / 0.35; }
            }
            const cx = (p0.x + p3.x) * 0.5;
            const pt = bezierPt(p0, { x: cx, y: p0.y }, { x: cx, y: p3.y }, p3, u);
            const col = pk.isErr ? COLORS.err : (pk.isFast ? COLORS.fast : COLORS.cold);

            ctx.beginPath();
            ctx.arc(pt.x, pt.y, pk.isFast ? 4.2 : 5.2, 0, Math.PI * 2);
            ctx.fillStyle = col;
            ctx.fill();
            ctx.beginPath();
            ctx.arc(pt.x, pt.y, 9.5, 0, Math.PI * 2);
            ctx.fillStyle = pk.isFast ? COLORS.fastGlow : COLORS.coldGlow;
            ctx.fill();
        }

        // 3. Animate Violet GPU Compilation Spawn Pulses
        for (let i = pulses.length - 1; i >= 0; i--) {
            const pl = pulses[i];
            pl.t += dt * 0.65;
            if (pl.t >= 1) { pulses.splice(i, 1); continue; }
            const sp = lay.spNodes[Math.min(pl.spId, lay.spNodes.length - 1)] || lay.spNodes[0];
            const rad = 24 + pl.t * 78;
            ctx.beginPath();
            ctx.arc(sp.x, sp.y, rad, 0, Math.PI * 2);
            ctx.strokeStyle = `rgba(139, 92, 246, ${(1 - pl.t) * 0.85})`;
            ctx.lineWidth = 3 * (1 - pl.t) + 0.5;
            ctx.stroke();
        }

        // 4. Draw Circuit Nodes
        drawNode(lay.stream.x, lay.stream.y, 30, COLORS.cyan, '#0c1626', `R${state.waveIdx}`, 'STREAM', null);
        drawNode(lay.router.x, lay.router.y, 34, COLORS.cyan, '#0d192b', 'ROUTER', 'TF-IDF', null);

        for (const sp of lay.spNodes) {
            const activePulse = (sp.id === state.lastSpId && state.lastWasFast);
            drawNode(
                sp.x, sp.y, 28,
                COLORS.fast,
                '#0a1d1c',
                sp.label,
                `${sp.info.hits || 0} fast`,
                activePulse ? COLORS.fastGlow : null
            );
        }

        drawNode(
            lay.cold.x, lay.cold.y, 40,
            COLORS.cold,
            '#1d150a',
            'QWEN4-35B',
            'COLD ~1s',
            !state.lastWasFast ? COLORS.coldGlow : null
        );

        // GPU Trainer Node with live buffer progress ring
        const fillFrac = Math.min(1, (state.pendingNovel || 0) / Math.max(1, state.spawnTrigger || 24));
        drawNode(
            lay.trainer.x, lay.trainer.y, 40,
            COLORS.compile,
            '#160f26',
            state.compiling ? 'COMPILING' : 'TRAINER',
            state.compiling ? 'GPU ADAMW' : `${state.pendingNovel}/${state.spawnTrigger}`,
            state.compiling ? COLORS.compileGlow : null
        );
        if (fillFrac > 0.01) {
            ctx.beginPath();
            ctx.arc(lay.trainer.x, lay.trainer.y, 46, -Math.PI * 0.5, -Math.PI * 0.5 + fillFrac * Math.PI * 2);
            ctx.strokeStyle = COLORS.compile;
            ctx.lineWidth = 3;
            ctx.stroke();
        }

        drawNode(lay.out.x, lay.out.y, 34, COLORS.fast, '#0c1824', 'SMT OUT', 'VERIFIED', null);

        // 5. Minimal Live Event Tape (top-left, subtle single-line ticks)
        ctx.textAlign = 'left';
        ctx.font = '10px ui-monospace, monospace';
        for (let i = 0; i < Math.min(5, recentSnippets.length); i++) {
            const sn = recentSnippets[i];
            const y = 26 + i * 16;
            const alpha = 0.85 - i * 0.14;
            ctx.fillStyle = sn.isFast ? `rgba(16,185,129,${alpha})` : `rgba(245,158,11,${alpha})`;
            const tag = sn.isFast ? `S${sn.spId} ${sn.ms.toFixed(0)}ms` : `Q4 ${sn.ms.toFixed(0)}ms`;
            ctx.fillText(`[${tag.padStart(9)}] ${sn.text}`, 18, y);
        }

        // 6. Bottom Quantitative Strip (3 crisp visual panels)
        const panelY = lay.topH + 14;
        const panelH = height - panelY - 38;
        const pad = 16;
        const pw = (width - pad * 4) / 3;

        drawLatencyPanel(ctx, pad, panelY, pw, panelH, latencyHistory);
        drawMatrixPanel(ctx, pad * 2 + pw, panelY, pw, panelH, state);
        drawMarginPanel(ctx, pad * 3 + pw * 2, panelY, pw, panelH, marginHistory, state);

        ctx.restore();
    }

    function drawLatencyPanel(ctx, x, y, w, h, hist) {
        drawRoundedRect(ctx, x, y, w, h, 8);
        ctx.fillStyle = 'rgba(15, 23, 42, 0.72)';
        ctx.fill();
        ctx.strokeStyle = COLORS.border;
        ctx.lineWidth = 1;
        ctx.stroke();

        ctx.fillStyle = COLORS.muted;
        ctx.font = '600 10px ui-monospace, monospace';
        ctx.textAlign = 'left';
        ctx.fillText('LATENCY (LOG SCALE: 10ms vs 1050ms)', x + 12, y + 18);

        const ix = x + 12, iy = y + 28, iw = w - 24, ih = h - 40;
        const n = hist.length;
        if (!n) return;
        const bw = Math.max(2, iw / Math.max(40, n));
        for (let i = 0; i < n; i++) {
            const item = hist[i];
            const logNorm = Math.min(1, Math.max(0.05, (Math.log10(Math.max(8, item.ms)) - 0.9) / 2.2));
            const bh = logNorm * ih;
            const bx = ix + (i / Math.max(40, n)) * iw;
            ctx.fillStyle = item.isCompile ? COLORS.compile : (item.isCold ? COLORS.cold : COLORS.fast);
            ctx.fillRect(bx, iy + ih - bh, Math.max(1.8, bw - 0.8), bh);
        }
    }

    function drawMatrixPanel(ctx, x, y, w, h, state) {
        drawRoundedRect(ctx, x, y, w, h, 8);
        ctx.fillStyle = 'rgba(15, 23, 42, 0.72)';
        ctx.fill();
        ctx.strokeStyle = COLORS.border;
        ctx.lineWidth = 1;
        ctx.stroke();

        ctx.fillStyle = COLORS.muted;
        ctx.font = '600 10px ui-monospace, monospace';
        ctx.textAlign = 'left';
        ctx.fillText('HELD-OUT ACCURACY (GREEN: CIRCUIT  RED: SCRIPT)', x + 12, y + 18);

        const ix = x + 14, iy = y + 30, iw = w - 28, ih = h - 54;
        const mat = state.matrix || [];
        const base = state.scriptBaseline || [1, 0.625, 0, 0.25, 0.583];
        const labels = state.regimeLabels || ['R0', 'R1', 'R2', 'R3', 'R4'];
        const slotW = iw / 5;

        for (let r = 0; r < 5; r++) {
            const acc = mat[r] ? mat[r].acc : 0;
            const sc = base[r] || 0;
            const bx = ix + r * slotW + slotW * 0.18;
            const bw = slotW * 0.64;

            // Background bar track
            ctx.fillStyle = 'rgba(148, 163, 184, 0.08)';
            ctx.fillRect(bx, iy, bw, ih);

            // Circuit accuracy bar
            const ch = acc * ih;
            ctx.fillStyle = acc >= 0.75 ? COLORS.fast : (acc >= 0.35 ? COLORS.cold : 'rgba(100,116,139,0.4)');
            ctx.fillRect(bx, iy + ih - ch, bw, ch);

            // Classical script dashed red marker
            const sy = iy + ih - sc * ih;
            ctx.strokeStyle = COLORS.script;
            ctx.lineWidth = 2;
            ctx.beginPath();
            ctx.moveTo(bx - 3, sy);
            ctx.lineTo(bx + bw + 3, sy);
            ctx.stroke();

            ctx.fillStyle = COLORS.text;
            ctx.font = '600 10px ui-monospace, monospace';
            ctx.textAlign = 'center';
            ctx.fillText(`${Math.round(acc * 100)}%`, bx + bw * 0.5, Math.max(iy + 10, iy + ih - ch - 6));
            ctx.fillStyle = r === state.waveIdx ? COLORS.cyan : COLORS.muted;
            ctx.fillText(labels[r].split(' ')[0], bx + bw * 0.5, iy + ih + 14);
        }
    }

    function drawMarginPanel(ctx, x, y, w, h, hist, state) {
        drawRoundedRect(ctx, x, y, w, h, 8);
        ctx.fillStyle = 'rgba(15, 23, 42, 0.72)';
        ctx.fill();
        ctx.strokeStyle = COLORS.border;
        ctx.lineWidth = 1;
        ctx.stroke();

        ctx.fillStyle = COLORS.muted;
        ctx.font = '600 10px ui-monospace, monospace';
        ctx.textAlign = 'left';
        ctx.fillText(`LOGIT MARGIN  |  SILENT ERR: ${state.silentErrors}`, x + 12, y + 18);

        const ix = x + 12, iy = y + 30, iw = w - 24, ih = h - 44;
        // Threshold line at margin=1.2
        const ty = iy + ih - (1.2 / 10) * ih;
        ctx.strokeStyle = 'rgba(245, 158, 11, 0.35)';
        ctx.setLineDash([4, 4]);
        ctx.beginPath();
        ctx.moveTo(ix, ty); ctx.lineTo(ix + iw, ty);
        ctx.stroke();
        ctx.setLineDash([]);

        const n = hist.length;
        for (let i = 0; i < n; i++) {
            const pt = hist[i];
            const px = ix + (i / Math.max(40, n)) * iw;
            const py = iy + ih - (pt.margin / 10) * ih;
            ctx.beginPath();
            ctx.arc(px, py, pt.isErr ? 4.2 : 2.8, 0, Math.PI * 2);
            ctx.fillStyle = pt.isErr ? COLORS.err : (pt.isFast ? COLORS.fast : COLORS.cold);
            ctx.fill();
        }
    }

    resize();
    window.addEventListener('resize', resize);

    return {
        resize,
        onEvent,
        onCompile,
        render,
    };
}
