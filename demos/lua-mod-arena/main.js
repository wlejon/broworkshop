// Lua Mod Arena — One-Heap Lua 5.4 + JS Live Modding Arena
// Showcases bro.lua (brasslua Lua 5.4 JIT + coroutines on the shared Brass GC heap).

import { boot, ids, h, clear, stats, readout, fpsMeter, toggleButton, frameLoop } from '/lib/kit/index.js';
import { CARTRIDGES, loadCartridgeSource, createArenaSim } from './sim.js';
import { renderArena } from './renderer.js';

const app = boot();
const el = ids(
    'lua-badge', 'boss-phase-badge', 'cartridge-btns', 'tier-btns',
    'btn-pause', 'btn-reset', 'btn-bench', 'arena',
    'hw-phase', 'hw-score', 'hw-drone0', 'hw-pulses',
    'telemetry-kv', 'bench-note',
    'bar-auto', 'val-auto', 'bar-baseline', 'val-baseline', 'bar-interp', 'val-interp',
    'editor-file', 'lua-error', 'lua-editor', 'btn-apply', 'btn-revert'
);

const statusStats = stats('#stats', {
    fps: 'fps',
    drones: 'drones',
    score: 'score',
    tier: 'tier',
    mem: 'Lua heap',
});

const telemetry = readout(el.telemetryKv, {
    stepUs: 'Lua step time',
    memKb: 'Lua heap (memoryKb)',
    coros: 'Active Lua coroutines',
    muts: 'Shared-heap mutations/s',
    phase: 'Coroutine boss phase',
});

const fps = fpsMeter();
const sim = createArenaSim(760, 620);

const cartridgeSources = {};
for (const c of CARTRIDGES) {
    cartridgeSources[c.id] = loadCartridgeSource(c.file);
}

let activeCartridge = CARTRIDGES[0];
let activeTier = 'auto';
let lastBench = null;
let uiAccum = 0;

function showLuaError(msg) {
    if (msg) {
        el.luaError.textContent = msg;
        el.luaError.hidden = false;
    } else {
        el.luaError.textContent = '';
        el.luaError.hidden = true;
    }
}

function renderCartridgeButtons() {
    clear(el.cartridgeBtns);
    for (const c of CARTRIDGES) {
        const btn = h('button' + (activeCartridge.id === c.id ? '.active' : ''), {
            id: 'cart-' + c.id,
            title: c.desc,
        }, c.label);
        btn.addEventListener('click', () => loadCartridge(c.id));
        el.cartridgeBtns.appendChild(btn);
    }
}

function updateTierButtons() {
    for (const b of el.tierBtns.querySelectorAll('button[data-tier]')) {
        b.classList.toggle('active', b.dataset.tier === activeTier);
    }
}

function loadCartridge(id) {
    const found = CARTRIDGES.find((c) => c.id === id) || CARTRIDGES[0];
    activeCartridge = found;
    el.editorFile.textContent = found.file;
    el.luaEditor.value = cartridgeSources[found.id];
    renderCartridgeButtons();
    return hotApply(el.luaEditor.value, found.file);
}

function hotApply(code, sourceName) {
    const src = code != null ? String(code) : el.luaEditor.value;
    const name = sourceName || activeCartridge.file;
    const res = sim.applyMod(src, { tier: activeTier, sourceName: name });
    if (res.ok) {
        showLuaError('');
        app.status.ok(`Hot-applied ${name} on tier=${activeTier} (arena state preserved)`);
    } else {
        showLuaError(res.error);
        app.status.warn(`Lua error in ${name} — previous mod still running`);
    }
    updateTelemetry(true);
    return res;
}

function selectTier(tier) {
    activeTier = tier;
    updateTierButtons();
    const res = sim.setTier(tier);
    if (res.ok) {
        showLuaError('');
        app.status.ok(`ExecutionTier switched to ${tier}`);
    } else {
        showLuaError(res.error);
    }
    updateTelemetry(true);
    return res;
}

const benchBars = { auto: el.barAuto, baseline: el.barBaseline, interp: el.barInterp };
const benchVals = { auto: el.valAuto, baseline: el.valBaseline, interp: el.valInterp };

function runBenchmark(ticks = 240, warmup = 600) {
    const res = sim.runTierBenchmark(ticks, warmup);
    if (!res) return null;
    lastBench = res;

    const maxUs = Math.max(1, res.interp.usPerTick, res.baseline.usPerTick, res.auto.usPerTick);
    for (const t of ['auto', 'baseline', 'interp']) {
        const pct = Math.max(6, Math.min(100, (res[t].usPerTick / maxUs) * 100));
        benchBars[t].style.width = pct.toFixed(1) + '%';
        benchVals[t].textContent = res[t].usPerTick.toFixed(1) + ' µs/tick';
    }
    el.benchNote.textContent = `auto ${res.speedup.toFixed(2)}x vs interp (${warmup}w + ${ticks}t)`;
    app.status.ok(
        `Steady-state (${warmup}w + ${ticks}t): auto=${res.auto.usPerTick} µs (${res.speedup}x), baseline=${res.baseline.usPerTick} µs, interp=${res.interp.usPerTick} µs`
    );
    return res;
}

function updateTelemetry(force) {
    const t = sim.getTelemetry();
    const stepStr = t.stepUs > 0 ? t.stepUs.toFixed(1) + ' µs' : '0.0 µs';
    const memStr = t.memoryKb.toFixed(1) + ' KB';
    const mutStr = t.mutationsPerSec.toLocaleString() + ' /s';

    telemetry.set({
        stepUs: stepStr,
        memKb: memStr,
        coros: String(t.activeCoroutines),
        muts: mutStr,
        phase: String(t.bossPhase).toUpperCase(),
    });
    el.bossPhaseBadge.textContent = 'Boss: ' + String(t.bossPhase).toUpperCase();

    // Update compact Live Shared-Heap Watch strip
    const d0 = sim.arena.drones[0];
    el.hwPhase.textContent = String(sim.arena.boss.phase);
    el.hwScore.textContent = String(sim.arena.score);
    el.hwDrone0.textContent = `(${Math.round(d0.x)}, ${Math.round(d0.y)}) E:${d0.energy.toFixed(1)}`;
    el.hwPulses.textContent = String(sim.arena.pulse.count);

    if (force || uiAccum >= 0.12) {
        uiAccum = 0;
        statusStats.set({
            fps: fps.fps > 0 ? fps.fps.toFixed(0) : '60',
            drones: String(sim.arena.droneCount),
            score: String(sim.arena.score),
            tier: t.tier,
            mem: memStr,
        });
    }
}

// Wire controls
el.tierBtns.addEventListener('click', (ev) => {
    const btn = ev.target.closest('button[data-tier]');
    if (btn) selectTier(btn.dataset.tier);
});

el.btnApply.addEventListener('click', () => hotApply());
el.btnRevert.addEventListener('click', () => {
    el.luaEditor.value = cartridgeSources[activeCartridge.id];
    hotApply(el.luaEditor.value, activeCartridge.file);
});
el.btnReset.addEventListener('click', () => {
    sim.resetEntities();
    hotApply(el.luaEditor.value, activeCartridge.file);
    app.status.ok('Arena entities & Lua coroutines reset');
});
el.btnBench.addEventListener('click', () => runBenchmark(240, 600));

// Interactive arena canvas: left-click / drag drops Energy Crystal + Shockwave Pulse
let pointerDown = false;
let lastDropTime = 0;
function triggerCanvasPulse(ev, force) {
    const rect = el.arena.getBoundingClientRect();
    const x = ev.clientX - rect.left;
    const y = ev.clientY - rect.top;
    const now = Date.now();
    if (!force && now - lastDropTime < 120) return;
    lastDropTime = now;
    const dropped = sim.dropPulse(x, y);
    updateTelemetry(true);
    app.status.ok(`Dropped Crystal & Pulse #${dropped.count} at (${Math.round(dropped.x)}, ${Math.round(dropped.y)})`);
}
el.arena.addEventListener('mousedown', (ev) => {
    if (ev.button !== 0) return;
    pointerDown = true;
    triggerCanvasPulse(ev, true);
});
window.addEventListener('mousemove', (ev) => {
    if (pointerDown) triggerCanvasPulse(ev, false);
});
window.addEventListener('mouseup', () => { pointerDown = false; });

el.luaEditor.addEventListener('keydown', (ev) => {
    if ((ev.ctrlKey || ev.metaKey) && ev.key === 'Enter') {
        ev.preventDefault();
        hotApply();
    }
});

// Boot Lua badge + initial cartridge
if (sim.luaAvailable) {
    el.luaBadge.textContent = 'bro.lua 5.4 Active';
    el.luaBadge.className = 'k-badge ok';
} else {
    el.luaBadge.textContent = 'bro.lua Unavailable';
    el.luaBadge.className = 'k-badge err';
}

renderCartridgeButtons();
updateTierButtons();
loadCartridge(CARTRIDGES[0].id);

const loop = frameLoop((dt) => {
    fps.tick();
    uiAccum += dt;
    sim.step(dt);
    renderArena(el.arena, sim);
    updateTelemetry(false);
});

const pauseToggle = toggleButton(el.btnPause, {
    labels: ['Pause', 'Resume'],
    onChange: (paused) => {
        if (paused) loop.pause();
        else loop.resume();
        app.status.set(paused ? 'Arena paused' : 'Arena running', paused ? 'warn' : 'ok');
    },
});

// Interactive testing & inspection hook
window.__LUA_ARENA = {
    cartridges: CARTRIDGES,
    loadCartridge,
    hotApply,
    selectTier,
    runBenchmark,
    dropPulse: (x, y) => {
        const res = sim.dropPulse(x, y);
        renderArena(el.arena, sim);
        updateTelemetry(true);
        return res;
    },
    resetArena: () => { sim.resetEntities(); hotApply(); },
    pause: (on) => { pauseToggle.on = !!on; if (on) loop.pause(); else loop.resume(); },
    stepOnce: (dt = 1 / 60) => { sim.step(dt); renderArena(el.arena, sim); updateTelemetry(true); },
    getState: () => ({
        cartridgeId: activeCartridge.id,
        tier: activeTier,
        telemetry: sim.getTelemetry(),
        lastBench,
        arena: {
            droneCount: sim.arena.droneCount,
            score: sim.arena.score,
            time: sim.arena.time,
            boss: Object.assign({}, sim.arena.boss),
            pulse: Object.assign({}, sim.arena.pulse),
            firstDrone: Object.assign({}, sim.arena.drones[0]),
        },
        errorVisible: !el.luaError.hidden,
        errorText: el.luaError.textContent,
    }),
};
