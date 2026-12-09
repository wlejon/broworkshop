// Simulated OS Desktop Backdrop & Live Hit-Region X-Ray Canvas Renderer.
// Both canvases keep pointer-events: none so bro's hit_region.cpp input mask treats
// every pixel outside the glass companion islands as true OS pass-through void.

const IDE_TABS = [
    {
        name: 'hit_region.cpp',
        lines: [
            '// Automatic CSS hit-test input mask for clickThrough windows',
            'std::vector<Rect> computeInputRegion(const Engine& engine) {',
            '  // Every cell where hitTest(x,y) lands on <html>/<body>',
            '  // passes pointer events straight to the OS desktop below.',
            '  return mergeHitCells(engine.boxGrid(), [](Element* el) {',
            '    return el && el->tag() != "html" && el->tag() != "body";',
            '  });',
            '}',
        ],
    },
    {
        name: 'window_wl.cpp',
        lines: [
            '// Wayland wl_surface.set_input_region update on frame paint',
            'void WaylandWindow::setInputRegion(span<const Rect> rects) {',
            '  wl_region* reg = wl_compositor_create_region(compositor_);',
            '  for (const Rect& r : rects)',
            '    wl_region_add(reg, r.x, r.y, r.w, r.h);',
            '  wl_surface_set_input_region(surface_, reg);',
            '  wl_region_destroy(reg);',
            '}',
        ],
    },
    {
        name: 'overlay.js',
        lines: [
            '// Zero native glue: pure CSS controls OS click-through!',
            'bro.window.alwaysOnTop = true;',
            'bro.window.clickThrough = true;',
            '// Expanding a drawer or dragging an island automatically',
            '// updates the OS window input mask on the next frame.',
            'drawer.hidden = !drawer.hidden;',
        ],
    },
];

export function createBackdropState() {
    return {
        activeTab: 0,
        activeIconId: null,
        buildRuns: 0,
        lastBuildFlashMs: 0,
        consoleLines: [
            '[ready] Click through open glass void to interact with Mock IDE & OS tiles',
        ],
        lastToast: 'Simulated OS Desktop ready — click open space to test pass-through',
        ripples: [],
        hitTargets: [],
    };
}

export function appendIdeConsole(bd, line) {
    bd.consoleLines.push(line);
    if (bd.consoleLines.length > 3) bd.consoleLines.shift();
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

export function drawSimulatedDesktop(canvas, bd, nowMs) {
    const w = canvas.clientWidth | 0;
    const h = canvas.clientHeight | 0;
    if (w <= 0 || h <= 0) return;
    if (canvas.width !== w || canvas.height !== h) {
        canvas.width = w;
        canvas.height = h;
    }
    const ctx = canvas.getContext('2d');
    ctx.clearRect(0, 0, w, h);

    // Rich dark desktop wallpaper gradient
    const grad = ctx.createLinearGradient(0, 0, w, h);
    grad.addColorStop(0, '#09111f');
    grad.addColorStop(0.55, '#0e192c');
    grad.addColorStop(1, '#12182b');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, w, h);

    // Subtle ambient grid
    ctx.strokeStyle = 'rgba(110, 154, 214, 0.08)';
    ctx.lineWidth = 1;
    for (let x = 0; x < w; x += 48) {
        ctx.beginPath(); ctx.moveTo(x + 0.5, 0); ctx.lineTo(x + 0.5, h); ctx.stroke();
    }
    for (let y = 0; y < h; y += 48) {
        ctx.beginPath(); ctx.moveTo(0, y + 0.5); ctx.lineTo(w, y + 0.5); ctx.stroke();
    }

    // High-contrast backdrop badge centered cleanly above Mock IDE
    const ideW = 512, ideH = 368;
    const ideX = Math.max(336, Math.round((w - ideW) / 2));
    const ideY = Math.max(82, Math.round((h - ideH - 134) / 2));

    const bannerText = 'UNDERLYING OS DESKTOP LAYER · SIMULATED PASS-THROUGH PREVIEW';
    ctx.font = 'bold 11px ui-monospace, Menlo, Consolas, monospace';
    const bw = Math.ceil(ctx.measureText(bannerText).width) + 24;
    const bx = Math.round(ideX + (ideW - bw) / 2);
    const by = ideY - 34;
    drawRoundedRect(ctx, bx, by, bw, 24, 6);
    ctx.fillStyle = 'rgba(15, 28, 50, 0.92)';
    ctx.fill();
    ctx.strokeStyle = 'rgba(125, 180, 248, 0.55)';
    ctx.lineWidth = 1;
    ctx.stroke();
    ctx.fillStyle = '#dbeafe';
    ctx.fillText(bannerText, bx + 12, by + 16);

    const targets = [];

    // 3 Mock Desktop Icons centered cleanly beneath the Mock IDE in pass-through space
    const iconRowX = Math.round(ideX + (ideW - 316) / 2);
    const iconRowY = ideY + ideH + 24;
    const icons = [
        { id: 'icon-terminal', label: 'Terminal', glyph: '>_', color: '#1e3a5f', border: '#60a5fa', x: iconRowX, y: iconRowY },
        { id: 'icon-files', label: 'Files', glyph: '[]', color: '#1b3d35', border: '#34d399', x: iconRowX + 116, y: iconRowY },
        { id: 'icon-music', label: 'Synth', glyph: '♪', color: '#3b2452', border: '#c084fc', x: iconRowX + 232, y: iconRowY },
    ];
    for (const ic of icons) {
        const iw = 88, ih = 86;
        const isActive = bd.activeIconId === ic.id;
        drawRoundedRect(ctx, ic.x, ic.y, iw, ih, 10);
        ctx.fillStyle = isActive ? 'rgba(26, 46, 78, 0.94)' : 'rgba(16, 25, 42, 0.84)';
        ctx.fill();
        ctx.strokeStyle = isActive ? '#38bdf8' : 'rgba(130, 170, 224, 0.34)';
        ctx.lineWidth = isActive ? 2 : 1;
        ctx.stroke();

        drawRoundedRect(ctx, ic.x + 22, ic.y + 12, 44, 40, 8);
        ctx.fillStyle = ic.color;
        ctx.fill();
        ctx.strokeStyle = ic.border;
        ctx.lineWidth = 1.5;
        ctx.stroke();

        ctx.fillStyle = '#f8fafc';
        ctx.font = 'bold 16px ui-monospace, Menlo, Consolas, monospace';
        ctx.textAlign = 'center';
        ctx.fillText(ic.glyph, ic.x + 44, ic.y + 38);
        ctx.font = isActive ? 'bold 11px ui-monospace, Menlo, Consolas, monospace' : '11px ui-monospace, Menlo, Consolas, monospace';
        ctx.fillStyle = isActive ? '#bae6fd' : '#dbe6f6';
        ctx.fillText(isActive ? ic.label + ' ●' : ic.label, ic.x + 44, ic.y + 72);
        ctx.textAlign = 'left';

        targets.push({ id: ic.id, kind: 'icon', label: 'Mock OS: ' + ic.label, x: ic.x, y: ic.y, w: iw, h: ih });
    }

    // Mock IDE Window in the center pass-through void
    drawRoundedRect(ctx, ideX, ideY, ideW, ideH, 10);
    ctx.fillStyle = 'rgba(11, 16, 28, 0.94)';
    ctx.fill();
    ctx.strokeStyle = 'rgba(112, 158, 224, 0.42)';
    ctx.lineWidth = 1;
    ctx.stroke();

    // Mock IDE titlebar
    ctx.fillStyle = '#151f33';
    ctx.fillRect(ideX + 1, ideY + 1, ideW - 2, 30);
    ctx.fillStyle = '#ef4444'; ctx.beginPath(); ctx.arc(ideX + 16, ideY + 16, 4.5, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#f59e0b'; ctx.beginPath(); ctx.arc(ideX + 31, ideY + 16, 4.5, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#22c55e'; ctx.beginPath(); ctx.arc(ideX + 46, ideY + 16, 4.5, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#e2e8f4';
    ctx.font = 'bold 11px ui-monospace, Menlo, Consolas, monospace';
    ctx.fillText('Mock IDE — ' + IDE_TABS[bd.activeTab].name + ' (beneath glass HUD)', ideX + 64, ideY + 20);

    // Mock IDE tabs
    let tx = ideX + 10;
    const ty = ideY + 38;
    IDE_TABS.forEach((tab, idx) => {
        const tw = 124, th = 26;
        const active = idx === bd.activeTab;
        drawRoundedRect(ctx, tx, ty, tw, th, 5);
        ctx.fillStyle = active ? '#1e3a63' : '#121b2d';
        ctx.fill();
        ctx.strokeStyle = active ? '#60a5fa' : '#2a3c5c';
        ctx.stroke();
        ctx.fillStyle = active ? '#ffffff' : '#b4c4dc';
        ctx.font = active ? 'bold 11px ui-monospace, Menlo, Consolas, monospace' : '11px ui-monospace, Menlo, Consolas, monospace';
        ctx.fillText(tab.name, tx + 10, ty + 17);
        targets.push({ id: 'ide-tab-' + idx, kind: 'tab', tabIndex: idx, tabName: tab.name, label: 'Mock IDE Tab: ' + tab.name, x: tx, y: ty, w: tw, h: th });
        tx += tw + 8;
    });

    // Mock IDE "Run" button
    const runFlash = (nowMs - bd.lastBuildFlashMs) < 600;
    const runX = ideX + ideW - 96, runY = ty, runW = 86, runH = 26;
    drawRoundedRect(ctx, runX, runY, runW, runH, 5);
    ctx.fillStyle = runFlash ? '#15803d' : '#155e42';
    ctx.fill();
    ctx.strokeStyle = runFlash ? '#86efac' : '#34d399';
    ctx.stroke();
    ctx.fillStyle = '#ecfdf5';
    ctx.font = 'bold 11px ui-monospace, Menlo, Consolas, monospace';
    ctx.fillText('Run (' + bd.buildRuns + ')', runX + 15, runY + 17);
    targets.push({ id: 'ide-run', kind: 'run', label: 'Mock IDE Run', x: runX, y: runY, w: runW, h: runH });

    // Code lines inside Mock IDE
    const codeLines = IDE_TABS[bd.activeTab].lines;
    ctx.font = '12px ui-monospace, Menlo, Consolas, monospace';
    codeLines.forEach((line, idx) => {
        const ly = ideY + 94 + idx * 23;
        ctx.fillStyle = '#7b92b5';
        ctx.fillText(String(idx + 1).padStart(2, ' '), ideX + 14, ly);
        ctx.fillStyle = line.trim().startsWith('//') ? '#7dd3fc' : '#e2ebf8';
        ctx.fillText(line, ideX + 42, ly);
    });

    // Mock IDE Live Output Console at bottom of IDE window
    const conY = ideY + ideH - 82;
    ctx.fillStyle = '#080d18';
    ctx.fillRect(ideX + 1, conY, ideW - 2, 81);
    ctx.strokeStyle = '#243450';
    ctx.beginPath(); ctx.moveTo(ideX + 1, conY + 0.5); ctx.lineTo(ideX + ideW - 1, conY + 0.5); ctx.stroke();

    ctx.fillStyle = '#93c5fd';
    ctx.font = 'bold 10px ui-monospace, Menlo, Consolas, monospace';
    ctx.fillText('IDE CONSOLE (PASS-THROUGH OUTPUT)', ideX + 12, conY + 16);

    ctx.font = '11px ui-monospace, Menlo, Consolas, monospace';
    bd.consoleLines.forEach((cl, idx) => {
        ctx.fillStyle = cl.startsWith('[build') ? '#86efac' : (cl.startsWith('[os') ? '#fde68a' : '#cbd5e1');
        ctx.fillText(cl.slice(0, 68), ideX + 12, conY + 34 + idx * 17);
    });

    // Mock OS bottom taskbar
    const barY = h - 34;
    ctx.fillStyle = 'rgba(10, 15, 26, 0.94)';
    ctx.fillRect(0, barY, w, 34);
    ctx.strokeStyle = 'rgba(120, 162, 224, 0.30)';
    ctx.beginPath(); ctx.moveTo(0, barY + 0.5); ctx.lineTo(w, barY + 0.5); ctx.stroke();

    ctx.fillStyle = '#93c5fd';
    ctx.font = 'bold 11px ui-monospace, Menlo, Consolas, monospace';
    ctx.fillText('OS WORKSPACE', 16, barY + 21);
    ctx.fillStyle = '#e2e8f4';
    ctx.font = '11px ui-monospace, Menlo, Consolas, monospace';
    ctx.fillText(bd.lastToast, 132, barY + 21);

    // Click-through ripple animations
    bd.ripples = bd.ripples.filter((r) => (nowMs - r.t0) < 750);
    for (const r of bd.ripples) {
        const p = Math.min(1, (nowMs - r.t0) / 750);
        const rad = 8 + p * 42;
        ctx.strokeStyle = 'rgba(56, 189, 248, ' + (1 - p).toFixed(2) + ')';
        ctx.lineWidth = 2.2;
        ctx.beginPath();
        ctx.arc(r.x, r.y, rad, 0, Math.PI * 2);
        ctx.stroke();
    }

    bd.hitTargets = targets;
}

export function hitTestSimulatedDesktop(bd, x, y) {
    for (const t of bd.hitTargets) {
        if (x >= t.x && x <= t.x + t.w && y >= t.y && y <= t.y + t.h) {
            return t;
        }
    }
    return null;
}

export function drawXRayOverlay(canvas, rects, probe, visible) {
    const w = canvas.clientWidth | 0;
    const h = canvas.clientHeight | 0;
    if (w <= 0 || h <= 0) return;
    if (canvas.width !== w || canvas.height !== h) {
        canvas.width = w;
        canvas.height = h;
    }
    const ctx = canvas.getContext('2d');
    ctx.clearRect(0, 0, w, h);
    if (!visible) return;

    ctx.font = 'bold 10px ui-monospace, Menlo, Consolas, monospace';
    for (const r of rects) {
        ctx.save();
        ctx.strokeStyle = '#34d399';
        ctx.lineWidth = 2;
        ctx.setLineDash([6, 4]);
        ctx.strokeRect(r.x - 2, r.y - 2, r.width + 4, r.height + 4);
        ctx.restore();

        const tag = (r.label || 'HIT') + ' ' + Math.round(r.width) + '×' + Math.round(r.height);
        const tw = Math.ceil(ctx.measureText(tag).width) + 10;
        const ty = r.y >= 20 ? r.y - 18 : r.y + r.height + 4;
        ctx.fillStyle = 'rgba(10, 44, 30, 0.92)';
        ctx.fillRect(r.x, ty, tw, 16);
        ctx.strokeStyle = '#34d399';
        ctx.lineWidth = 1;
        ctx.strokeRect(r.x + 0.5, ty + 0.5, tw - 1, 15);
        ctx.fillStyle = '#a7f3d0';
        ctx.fillText(tag, r.x + 5, ty + 11);
    }

    // Pointer probe crosshair
    if (probe && probe.active) {
        const px = Math.round(probe.x);
        const py = Math.round(probe.y);
        const color = probe.captured ? '#34d399' : '#38bdf8';
        ctx.strokeStyle = color;
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.moveTo(px - 10, py); ctx.lineTo(px + 10, py);
        ctx.moveTo(px, py - 10); ctx.lineTo(px, py + 10);
        ctx.stroke();

        const label = probe.captured
            ? 'CAPTURED · #' + probe.targetId
            : 'PASS-THROUGH → OS Desktop';
        const tw = Math.ceil(ctx.measureText(label).width) + 12;
        const lx = Math.min(w - tw - 8, px + 14);
        const ly = Math.max(8, py - 24);
        ctx.fillStyle = probe.captured ? 'rgba(12, 46, 33, 0.94)' : 'rgba(13, 36, 58, 0.94)';
        ctx.fillRect(lx, ly, tw, 18);
        ctx.strokeStyle = color;
        ctx.lineWidth = 1;
        ctx.strokeRect(lx + 0.5, ly + 0.5, tw - 1, 17);
        ctx.fillStyle = '#ffffff';
        ctx.fillText(label, lx + 6, ly + 12);
    }
}
