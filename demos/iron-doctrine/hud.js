// hud.js — Ultra-lean, zero-thrash, visual-first HUD controller.
// No prose sidebars, no innerHTML rebuilds on timers, no 2D overlay canvas:
// just 6 pulsing officer LED pips, 7 lightweight 3D-anchored HP pins,
// inline entity rename & orders, live GPU loss sparkline, and A/B survival bars.

import { $ } from '/lib/kit/dom.js';
import { setCameraPreset, orbitCamera, pickEntityAt, projectWorld } from '/app/scene3d.js';
import {
    ANCHOR_COORDS,
    triggerCrisis,
    randomizeOovCallsigns,
    renameEntity,
    applyVanguardOrder,
    callsignOfSector,
    squadNameOf,
} from '/app/world.js';
import { recordOverride, compileDoctrineAsync, requestCognitiveStepAsync } from '/app/cognitive.js';
import { launchNextWave, runDoctrineShowdown } from '/app/campaign.js';

const PIPS = [
    { key: 'd0_gate', code: 'L0' },
    { key: 'd2_command', code: 'L2' },
    { key: 'd1_quartermaster', code: 'QM' },
    { key: 'd1_scorer', code: 'SC' },
    { key: 'd1_vanguard', code: 'VG' },
    { key: 'd3_critic', code: 'L3' },
];

export function wireHud(world, cog, camp, renderer) {
    const el = {
        stage: $('#stage'),
        pinsLayer: $('#pins-layer'),
        neuralBadge: $('#neural-badge'),
        smtBadge: $('#smt-badge'),
        pipBar: $('#pip-bar'),
        drawer: $('#telemetry-drawer'),
        dDepot: $('#d-depot'),
        dSpan: $('#d-span'),
        dWaves: $('#d-waves'),
        dSmt: $('#d-smt'),
        dLog: $('#d-log'),
        fpsBadge: $('#fps-badge'),
        btnPause: $('#btn-pause'),
        btnSpeed: $('#btn-speed'),
        selDot: $('#sel-dot'),
        renameInput: $('#rename-input'),
        squadOrders: $('#squad-orders'),
        sectorCrises: $('#sector-crises'),
        btnCompile: $('#btn-compile'),
        lossSpark: $('#loss-spark'),
        barBase: $('#bar-base'),
        valBase: $('#val-base'),
        barTrained: $('#bar-trained'),
        valTrained: $('#val-trained'),
    };
    const sparkCtx = el.lossSpark ? el.lossSpark.getContext('2d') : null;

    // 1. Build 6 compact officer LED pips once
    const pipNodes = {};
    for (const p of PIPS) {
        const div = document.createElement('div');
        div.className = 'pip';
        const dot = document.createElement('span');
        dot.className = 'pip-dot';
        const lbl = document.createElement('span');
        lbl.textContent = p.code;
        div.appendChild(dot);
        div.appendChild(lbl);
        el.pipBar.appendChild(div);
        pipNodes[p.key] = { div, lbl, code: p.code, lastText: p.code, lastCls: 'pip' };
    }

    // 2. Build 7 lightweight 3D-anchored unit/stronghold pins once (no per-frame DOM creation!)
    const pinSpecs = [
        { id: 'squad:a', type: 'squad', key: 'a', color: '#38bdf8' },
        { id: 'squad:b', type: 'squad', key: 'b', color: '#34d399' },
        { id: 'squad:c', type: 'squad', key: 'c', color: '#f59e0b' },
        { id: 'sector:river_span', type: 'sector', key: 'river_span', color: '#2dd4bf' },
        { id: 'sector:citadel', type: 'sector', key: 'citadel', color: '#38bdf8' },
        { id: 'sector:north_pass', type: 'sector', key: 'north_pass', color: '#f59e0b' },
        { id: 'sector:iron_quarry', type: 'sector', key: 'iron_quarry', color: '#fb923c' },
    ];
    const pins = [];
    for (const ps of pinSpecs) {
        const root = document.createElement('div');
        root.className = 'pin';
        const nameEl = document.createElement('div');
        nameEl.className = 'pin-name';
        const bar = document.createElement('div');
        bar.className = 'pin-bar';
        const fill = document.createElement('div');
        fill.className = 'pin-fill';
        fill.style.background = ps.color;
        bar.appendChild(fill);
        root.appendChild(nameEl);
        root.appendChild(bar);
        el.pinsLayer.appendChild(root);
        pins.push({ ...ps, root, nameEl, fill, lastName: '', lastPct: -1, lastCls: 'pin', lastX: -999, lastY: -999 });
    }

    // State caches to prevent redundant DOM writes
    let lastModeTxt = '', lastSmtTxt = '', lastSparkLen = -1, lastSelKey = '', lastRenameName = '';
    let lastBase = null, lastTrained = null, lastLogKey = '';
    let inputFocused = false;
    el.renameInput.addEventListener('focus', () => { inputFocused = true; });
    el.renameInput.addEventListener('blur', () => { inputFocused = false; });

    function selectEntity(type, key) {
        world.selection = { type, key };
        if (type === 'sector') world.selectedSector = key;
        syncSelection(true);
    }

    function syncSelection(forceInput) {
        const sel = world.selection || { type: 'squad', key: 'a' };
        const selKey = sel.type + ':' + sel.key;
        const name = sel.type === 'squad' ? squadNameOf(world, sel.key) : callsignOfSector(world, sel.key);
        if (selKey !== lastSelKey || forceInput) {
            lastSelKey = selKey;
            el.squadOrders.hidden = sel.type !== 'squad';
            el.sectorCrises.hidden = sel.type !== 'sector';
            el.selDot.style.background = sel.type === 'squad'
                ? (world.squads.find((s) => s.id === sel.key)?.color || '#38bdf8')
                : '#2dd4bf';
        }
        if ((forceInput || name !== lastRenameName) && !inputFocused) {
            lastRenameName = name;
            el.renameInput.value = name;
        }
    }

    // Drawer toggle
    $('#btn-drawer').addEventListener('click', () => {
        el.drawer.hidden = !el.drawer.hidden;
        if (!el.drawer.hidden) updateTelemetry(0, 0, true);
    });

    // Top controls
    el.btnPause.addEventListener('click', () => {
        world.paused = !world.paused;
        el.btnPause.textContent = world.paused ? 'Play' : 'Pause';
    });
    const speeds = [1, 2, 4];
    let spIdx = 0;
    el.btnSpeed.addEventListener('click', () => {
        spIdx = (spIdx + 1) % speeds.length;
        world.speed = speeds[spIdx];
        el.btnSpeed.textContent = world.speed + 'x';
    });
    $('#btn-next-wave').addEventListener('click', () => { launchNextWave(camp, world, cog); });

    for (const preset of ['overview', 'span', 'ridge', 'quarry']) {
        $('#cam-' + preset).addEventListener('click', () => {
            setCameraPreset(renderer, preset);
            for (const p of ['overview', 'span', 'ridge', 'quarry']) {
                $('#cam-' + p).classList.toggle('active', p === preset);
            }
        });
    }

    // Direct 3D left-click picking + right-drag orbit + wheel zoom
    let dragMode = false, lx = 0, ly = 0, moved = false;
    el.stage.addEventListener('contextmenu', (e) => e.preventDefault());
    el.stage.addEventListener('mousedown', (e) => {
        lx = e.clientX; ly = e.clientY; moved = false;
        if (e.button === 2 || e.button === 1) dragMode = true;
    });
    window.addEventListener('mouseup', (e) => {
        if (e.button === 0 && !moved && e.target === el.stage) {
            const rect = el.stage.getBoundingClientRect();
            const hit = pickEntityAt(renderer, world, e.clientX - rect.left, e.clientY - rect.top);
            if (hit) selectEntity(hit.type, hit.key);
        }
        dragMode = false;
    });
    el.stage.addEventListener('mousemove', (e) => {
        if (Math.hypot(e.clientX - lx, e.clientY - ly) > 4) moved = true;
        if (dragMode) {
            orbitCamera(renderer, (e.clientX - lx) * 0.008, (e.clientY - ly) * 0.006, 1.0);
            lx = e.clientX; ly = e.clientY;
        }
    });
    el.stage.addEventListener('wheel', (e) => {
        e.preventDefault();
        orbitCamera(renderer, 0, 0, Math.exp(e.deltaY * 0.001));
    });

    // Inline entity rename + OOV randomizer
    function doRename() {
        const sel = world.selection || { type: 'squad', key: 'a' };
        if (renameEntity(world, sel.type, sel.key, el.renameInput.value)) {
            syncSelection(true);
            el.renameInput.blur();
        }
    }
    $('#btn-rename').addEventListener('click', doRename);
    el.renameInput.addEventListener('keydown', (e) => { if (e.key === 'Enter') doRename(); });
    $('#btn-oov').addEventListener('click', () => { randomizeOovCallsigns(world); syncSelection(true); });

    // Direct manual squad tactical orders (also records override for GPU training!)
    for (const btn of Array.from(document.querySelectorAll('#squad-orders button'))) {
        btn.addEventListener('click', () => {
            const sel = world.selection && world.selection.type === 'squad' ? world.selection.key : 'a';
            const ord = btn.dataset.ord;
            const anchorKey = ord === 'fall_back_lure' ? 'north_pass'
                : (ord === 'screen_convoy' ? 'iron_quarry' : (world.selectedSector || 'river_span'));
            applyVanguardOrder(world, {
                squad: squadNameOf(world, sel), order: ord, anchor: callsignOfSector(world, anchorKey),
            }, false);
            recordOverride(cog, {
                sector: world.selectedSector || 'river_span', event: 'ambush', posture: 'fortify',
                squadSlot: sel, order: ord,
                anchorSlot: anchorKey === 'north_pass' ? 'north' : (anchorKey === 'iron_quarry' ? 'quarry' : 'span'),
            });
        });
    }

    // Sector crises
    $('#btn-raid-span').addEventListener('click', () => { runDoctrineShowdown(camp, world, cog); });
    $('#btn-sabotage').addEventListener('click', () => { triggerCrisis(world, 'sabotage_span'); requestCognitiveStepAsync(cog); });
    $('#btn-convoy-hit').addEventListener('click', () => { triggerCrisis(world, 'convoy_ambush'); requestCognitiveStepAsync(cog); });
    $('#btn-ambush').addEventListener('click', () => { triggerCrisis(world, 'ambush_north'); requestCognitiveStepAsync(cog); });

    // Non-blocking GPU training & Showdown
    el.btnCompile.addEventListener('click', () => { compileDoctrineAsync(cog, 'bridge_lure'); });
    $('#btn-showdown').addEventListener('click', () => { runDoctrineShowdown(camp, world, cog); });

    function drawSparkline() {
        if (!sparkCtx || !el.lossSpark) return;
        const hist = cog.plasticity.lossHistory;
        if (hist.length === lastSparkLen && !cog.trainingActive) return;
        lastSparkLen = hist.length;
        const w = el.lossSpark.width, h = el.lossSpark.height;
        sparkCtx.fillStyle = '#0b1220';
        sparkCtx.fillRect(0, 0, w, h);
        if (!hist.length) {
            sparkCtx.strokeStyle = '#334155';
            sparkCtx.beginPath(); sparkCtx.moveTo(4, h * 0.5); sparkCtx.lineTo(w - 4, h * 0.5); sparkCtx.stroke();
            return;
        }
        const mx = Math.max(1.0, ...hist);
        sparkCtx.strokeStyle = '#34d399';
        sparkCtx.lineWidth = 1.6;
        sparkCtx.beginPath();
        for (let i = 0; i < hist.length; i++) {
            const x = 3 + (i / Math.max(1, hist.length - 1)) * (w - 6);
            const y = h - 3 - (hist[i] / mx) * (h - 6);
            if (i === 0) sparkCtx.moveTo(x, y); else sparkCtx.lineTo(x, y);
        }
        sparkCtx.stroke();
    }

    // Lightweight per-frame pin transform update (only touches CSS transform when pixel changes)
    function updatePins() {
        const sel = world.selection || { type: 'squad', key: 'a' };
        for (let i = 0; i < pins.length; i++) {
            const pn = pins[i];
            let gx, gy, yLift, name, pct;
            if (pn.type === 'squad') {
                const sq = world.squads.find((s) => s.id === pn.key);
                if (!sq) continue;
                gx = sq.x; gy = sq.y; yLift = 1.35;
                const star = (pn.key === 'a' && cog.plasticity.compiledCount > 0) ? ' ★' : '';
                name = squadNameOf(world, pn.key) + star;
                pct = Math.round(sq.hp);
            } else {
                const pt = ANCHOR_COORDS[pn.key];
                gx = pt.x; gy = pt.y;
                yLift = pn.key === 'citadel' ? 3.2 : (pn.key === 'river_span' ? 2.2 : 2.5);
                name = callsignOfSector(world, pn.key);
                pct = pn.key === 'citadel' ? Math.min(100, Math.round(world.depotPool))
                    : (pn.key === 'river_span' ? Math.round(world.spanPct) : Math.round(world.sectors[pn.key].ammo));
            }
            const p = projectWorld(renderer, gx, gy, yLift);
            if (!p) { pn.root.style.display = 'none'; continue; }
            const px = Math.round(p.x - 42), py = Math.round(p.y - 26);
            if (Math.abs(px - pn.lastX) >= 1 || Math.abs(py - pn.lastY) >= 1) {
                pn.lastX = px; pn.lastY = py;
                pn.root.style.display = '';
                pn.root.style.transform = 'translate3d(' + px + 'px,' + py + 'px,0)';
            }
            if (name !== pn.lastName) { pn.lastName = name; pn.nameEl.textContent = name; }
            if (pct !== pn.lastPct) {
                pn.lastPct = pct;
                pn.fill.style.width = Math.max(0, Math.min(100, pct)) + '%';
                if (pn.type === 'squad') {
                    pn.fill.style.background = pct > 65 ? '#34d399' : (pct > 35 ? '#facc15' : '#f43f5e');
                }
            }
            const isSel = sel.type === pn.type && sel.key === pn.key;
            const isTr = pn.type === 'squad' && pn.key === 'a' && cog.plasticity.compiledCount > 0;
            const cls = 'pin' + (isSel ? ' selected' : '') + (isTr ? ' trained' : '');
            if (cls !== pn.lastCls) { pn.lastCls = cls; pn.root.className = cls; }
        }
    }

    // Throttled telemetry update (~4 Hz, strictly dirty-checked!)
    function updateTelemetry(fps, gpuMs, forceDrawer) {
        syncSelection(false);
        const modeTxt = cog.mode === 'neural' ? '6 GPU LIVE' : (cog.mode === 'loading' ? 'LOADING…' : 'HEURISTIC');
        if (modeTxt !== lastModeTxt) {
            lastModeTxt = modeTxt;
            el.neuralBadge.textContent = modeTxt;
            el.neuralBadge.className = cog.mode === 'neural' ? 'dot-badge ok' : 'dot-badge';
        }
        const qmM = cog.metrics.d1_quartermaster;
        const smtTxt = qmM.smtFail === 0 ? ('SMT ✔ ' + qmM.smtPass) : 'SMT ✗';
        if (smtTxt !== lastSmtTxt) { lastSmtTxt = smtTxt; el.smtBadge.textContent = smtTxt; }

        if (fps > 0) {
            el.fpsBadge.textContent = Math.round(fps) + ' FPS' + (gpuMs >= 0 ? (' · ' + gpuMs.toFixed(1) + 'ms') : '');
        }

        // Update 6 officer LED pips
        for (const p of PIPS) {
            const m = cog.metrics[p.key];
            const pn = pipNodes[p.key];
            const fresh = m.calls > 0 && (world.time - m.lastAt) < 1.2;
            const trained = p.key === 'd1_vanguard' && cog.plasticity.compiledCount > 0;
            const cls = 'pip' + (trained ? ' trained' : (fresh ? ' hot' : ''));
            if (cls !== pn.lastCls) { pn.lastCls = cls; pn.div.className = cls; }
            const txt = m.calls > 0 ? (p.code + ' ' + Math.round(m.ms) + 'ms') : p.code;
            if (txt !== pn.lastText) { pn.lastText = txt; pn.lbl.textContent = txt; }
        }

        // Train button progress state
        if (cog.trainingActive) {
            el.btnCompile.textContent = 'GPU ' + Math.round(cog.trainProgress * 100) + '%';
        } else {
            el.btnCompile.textContent = cog.plasticity.compiledCount > 0 ? '★ Trained' : 'Train Lure';
        }

        // Before vs After survival bars
        const cmp = camp.comparison;
        if (cmp.baselineSurvival !== lastBase) {
            lastBase = cmp.baselineSurvival;
            const v = cmp.baselineSurvival == null ? 0 : cmp.baselineSurvival;
            el.barBase.style.width = v + '%';
            el.valBase.textContent = cmp.baselineSurvival == null ? '--' : (v + '%');
        }
        if (cmp.trainedSurvival !== lastTrained) {
            lastTrained = cmp.trainedSurvival;
            const v = cmp.trainedSurvival == null ? 0 : cmp.trainedSurvival;
            el.barTrained.style.width = v + '%';
            el.valTrained.textContent = cmp.trainedSurvival == null ? '--' : (v + '%');
        }
        drawSparkline();

        // Only touch optional drawer DOM when open!
        if (!el.drawer.hidden || forceDrawer) {
            el.dDepot.textContent = Math.round(world.depotPool) + 't';
            el.dSpan.textContent = Math.round(world.spanPct) + '%';
            el.dWaves.textContent = String(world.stats.wavesRepelled);
            el.dSmt.textContent = cog.lastSmtCheck.summary;
            const logKey = world.chronicle.length ? (world.chronicle[0].tag + world.chronicle[0].msg) : '';
            if (logKey !== lastLogKey) {
                lastLogKey = logKey;
                el.dLog.textContent = world.chronicle.slice(0, 6).map((x) => '[' + x.tag + '] ' + x.msg).join('\n');
            }
        }
    }

    syncSelection(true);
    drawSparkline();
    return { updatePins, updateTelemetry, selectEntity };
}
