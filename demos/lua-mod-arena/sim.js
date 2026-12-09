// One-Heap Lua 5.4 + JS Arena Simulation Driver
// Exposes live JS arena objects directly to Lua via bro.lua.setGlobal('arena', state)
// with zero JSON serialization, hot-swappable Lua cartridges, error isolation,
// and an ExecutionTier benchmark (interp vs baseline vs auto).

export const CARTRIDGES = [
    {
        id: 'coroutine_boss',
        file: 'coroutine_boss.lua',
        label: 'Coroutine Boss',
        desc: '5-phase Lua 5.4 coroutine boss (patrol -> telegraph -> dash -> spiral_burst -> recharge) + escort swarm',
    },
    {
        id: 'harvester_flock',
        file: 'harvester_flock.lua',
        label: 'Harvester Flock',
        desc: 'Boids flocking (separation, alignment, cohesion) + autonomous crystal harvesting',
    },
    {
        id: 'orbital_shield',
        file: 'orbital_shield.lua',
        label: 'Orbital Shield',
        desc: '3 counter-rotating geometric shield rings + synchronized counter-pulse waves',
    },
    {
        id: 'chaos_mutator',
        file: 'chaos_mutator.lua',
        label: 'Chaos Mutator',
        desc: 'Dual orbiting gravity wells + alternating vortex pull & burst slingshots',
    },
];

const DRONE_COUNT = 48;
const CRYSTAL_COUNT = 14;
const HAZARD_COUNT = 16;

function seededRand(seedObj) {
    seedObj.s = (seedObj.s * 1664525 + 1013904223) >>> 0;
    return seedObj.s / 4294967296;
}

export function loadCartridgeSource(file) {
    const fs = require('fs');
    const base = String((globalThis.bro && bro.appDir) || '.').replace(/\\/g, '/').replace(/\/+$/, '');
    return fs.readFileSync(`${base}/mods/${file}`, 'utf8');
}

export function createArenaSim(width = 760, height = 620) {
    const rng = { s: 0x5f3759df };

    const drones = [];
    for (let i = 0; i < DRONE_COUNT; i++) {
        const a = (i / DRONE_COUNT) * Math.PI * 2;
        const r = 130 + (i % 4) * 38;
        drones.push({
            x: width * 0.5 + Math.cos(a) * r,
            y: height * 0.5 + Math.sin(a) * r,
            vx: -Math.sin(a) * 60,
            vy: Math.cos(a) * 60,
            energy: 1.0,
            role: 'escort',
            hue: 195,
            targetX: width * 0.5,
            targetY: height * 0.5,
        });
    }

    const trails = drones.map((d) => [{ x: d.x, y: d.y }]);

    const crystals = [];
    for (let i = 0; i < CRYSTAL_COUNT; i++) {
        crystals.push({
            x: 64 + seededRand(rng) * (width - 128),
            y: 64 + seededRand(rng) * (height - 128),
            value: 10 + (i % 3) * 5,
            pulse: seededRand(rng) * Math.PI * 2,
            active: 1,
        });
    }

    const hazards = [];
    for (let i = 0; i < HAZARD_COUNT; i++) {
        hazards.push({
            x: width * 0.5,
            y: height * 0.5,
            radius: 0,
            maxRadius: 120,
            alpha: 0,
            kind: 'shockwave',
            active: 0,
        });
    }

    const arena = {
        width,
        height,
        dt: 1 / 60,
        time: 0,
        score: 0,
        mutations: 0,
        activeCoroutines: 0,
        modName: 'coroutine_boss.lua',
        droneCount: DRONE_COUNT,
        crystalCount: CRYSTAL_COUNT,
        hazardCount: HAZARD_COUNT,
        drones,
        crystals,
        hazards,
        boss: {
            x: width * 0.5,
            y: height * 0.5,
            vx: 0,
            vy: 0,
            angle: 0,
            phase: 'patrol',
            phaseTimer: 0,
            charge: 0.2,
            hp: 100,
            maxHp: 100,
            targetX: width * 0.5,
            targetY: height * 0.5,
            pulse: 0,
        },
        pulse: {
            x: width * 0.5,
            y: height * 0.5,
            active: 0,
            timer: 0,
            radius: 0,
            count: 0,
        },
    };

    let activeStepFn = null;
    let activeTier = 'auto';
    let activeSource = '';
    let activeSourceName = 'coroutine_boss.lua';
    let lastError = '';
    let lastStepUs = 0;
    let smoothStepUs = 0;
    let mutationsPerSec = 0;
    let totalTicks = 0;
    let totalMutations = 0;

    const luaAvailable = !!(globalThis.bro && bro.lua && bro.lua.available);
    let luaClockFn = null;
    if (luaAvailable) {
        bro.lua.setGlobal('arena', arena);
        try {
            luaClockFn = bro.lua.eval('return os.clock', { tier: 'auto', sourceName: 'clock.lua' });
        } catch (_) {}
    }

    function nowUs() {
        if (typeof luaClockFn === 'function') {
            return luaClockFn() * 1e6;
        }
        return performance.now() * 1000;
    }

    function resize(w, h) {
        if (w < 120 || h < 120) return;
        const sx = w / Math.max(1, arena.width);
        const sy = h / Math.max(1, arena.height);
        if (Math.abs(sx - 1) > 0.01 || Math.abs(sy - 1) > 0.01) {
            for (let i = 0; i < drones.length; i++) {
                drones[i].x = Math.max(20, Math.min(w - 20, drones[i].x * sx));
                drones[i].y = Math.max(20, Math.min(h - 20, drones[i].y * sy));
            }
            for (let i = 0; i < crystals.length; i++) {
                crystals[i].x = Math.max(36, Math.min(w - 36, crystals[i].x * sx));
                crystals[i].y = Math.max(36, Math.min(h - 36, crystals[i].y * sy));
            }
            arena.boss.x = Math.max(40, Math.min(w - 40, arena.boss.x * sx));
            arena.boss.y = Math.max(40, Math.min(h - 40, arena.boss.y * sy));
        }
        arena.width = w;
        arena.height = h;
    }

    function resetEntities() {
        const w = arena.width, h = arena.height;
        arena.time = 0;
        arena.score = 0;
        arena.boss.x = w * 0.5;
        arena.boss.y = h * 0.5;
        arena.boss.vx = 0;
        arena.boss.vy = 0;
        arena.boss.phase = 'patrol';
        arena.boss.charge = 0.2;
        arena.pulse.active = 0;
        arena.pulse.timer = 0;
        arena.pulse.count = 0;
        for (let i = 0; i < DRONE_COUNT; i++) {
            const a = (i / DRONE_COUNT) * Math.PI * 2;
            const r = 120 + (i % 4) * 34;
            drones[i].x = w * 0.5 + Math.cos(a) * r;
            drones[i].y = h * 0.5 + Math.sin(a) * r;
            drones[i].vx = -Math.sin(a) * 65;
            drones[i].vy = Math.cos(a) * 65;
            trails[i].length = 0;
            trails[i].push({ x: drones[i].x, y: drones[i].y });
        }
        for (let i = 0; i < HAZARD_COUNT; i++) hazards[i].active = 0;
        for (let i = 0; i < CRYSTAL_COUNT; i++) {
            crystals[i].x = 56 + seededRand(rng) * Math.max(80, w - 112);
            crystals[i].y = 56 + seededRand(rng) * Math.max(80, h - 112);
            crystals[i].active = 1;
        }
    }

    let pulseCrystalIdx = 0;
    let pulseHazardIdx = 0;

    function dropPulse(x, y) {
        const cx = Math.max(24, Math.min(arena.width - 24, Number(x) || arena.width * 0.5));
        const cy = Math.max(24, Math.min(arena.height - 24, Number(y) || arena.height * 0.5));

        // Update shared-heap pulse beacon so Lua coroutines & drones react immediately
        arena.pulse.x = cx;
        arena.pulse.y = cy;
        arena.pulse.active = 1;
        arena.pulse.timer = 2.8;
        arena.pulse.radius = 14;
        arena.pulse.count += 1;

        // Place a high-value supercharged Energy Crystal at the clicked point
        const cr = crystals[pulseCrystalIdx % CRYSTAL_COUNT];
        pulseCrystalIdx = (pulseCrystalIdx + 1) % CRYSTAL_COUNT;
        cr.x = cx;
        cr.y = cy;
        cr.value = 25;
        cr.pulse = 0;
        cr.active = 1;

        // Emit an expanding golden beacon shockwave
        const hz = hazards[2 + (pulseHazardIdx % Math.max(1, HAZARD_COUNT - 2))];
        pulseHazardIdx += 1;
        hz.x = cx;
        hz.y = cy;
        hz.radius = 12;
        hz.maxRadius = 165;
        hz.alpha = 1.0;
        hz.kind = 'beacon';
        hz.active = 1;

        return { x: cx, y: cy, count: arena.pulse.count };
    }

    /**
     * Compile and hot-swap Lua mod code mid-frame without resetting the arena.
     * On syntax/runtime error, preserves the previous working stepFn so the
     * arena keeps running uninterrupted!
     */
    function applyMod(code, opts = {}) {
        const tier = opts.tier || activeTier;
        const sourceName = opts.sourceName || activeSourceName || 'live_mod.lua';
        if (!luaAvailable) {
            lastError = 'bro.lua capability pack is not available in this build';
            return { ok: false, error: lastError };
        }

        // Preserve previous Lua step_arena in case new chunk fails to compile/run
        const prevFn = activeStepFn;
        try {
            bro.lua.eval('__prev_step_arena = step_arena; step_arena = nil', { tier: 'interp', sourceName: 'swap_save' });
            bro.lua.eval(code, { tier, sourceName });
            const fn = bro.lua.getGlobal('step_arena');
            if (typeof fn !== 'function') {
                throw new Error('Mod must define a global function `step_arena(dt)`');
            }
            // Dry-check one tiny call (dt=0.0001) to catch immediate runtime typos cleanly
            fn(0.0001);
            activeStepFn = fn;
            activeTier = tier;
            activeSource = code;
            activeSourceName = sourceName;
            arena.modName = sourceName;
            lastError = '';
            return { ok: true, tier, sourceName };
        } catch (err) {
            // Restore previous working step_arena cleanly
            try {
                bro.lua.eval('if __prev_step_arena then step_arena = __prev_step_arena end', { tier: 'interp', sourceName: 'swap_restore' });
            } catch (_) {}
            activeStepFn = prevFn;
            lastError = String((err && err.message) || err);
            return { ok: false, error: lastError };
        }
    }

    function setTier(tier) {
        activeTier = tier;
        if (activeSource) {
            return applyMod(activeSource, { tier, sourceName: activeSourceName });
        }
        return { ok: true, tier };
    }

    function step(dt) {
        const clampedDt = Math.max(0.001, Math.min(0.05, dt || 1 / 60));
        arena.dt = clampedDt;
        arena.time += clampedDt;

        // 1. Run active Lua mod directly against shared-heap `arena`
        let stepMuts = 0;
        if (activeStepFn) {
            const t0 = nowUs();
            try {
                const res = activeStepFn(clampedDt);
                stepMuts = typeof res === 'number' ? res : (arena.mutations || 0);
            } catch (err) {
                lastError = 'Runtime Lua error: ' + String((err && err.message) || err);
            }
            const us = Math.max(0.1, nowUs() - t0);
            lastStepUs = us;
            smoothStepUs = smoothStepUs === 0 ? us : (smoothStepUs * 0.88 + us * 0.12);
            totalTicks++;
            totalMutations += stepMuts;
            mutationsPerSec = Math.round(stepMuts / clampedDt);
        }

        // 2. Integrate positions, soft arena bounds, crystal harvesting & hazard fade (in JS on same heap)
        const w = arena.width, h = arena.height;
        const boss = arena.boss;
        boss.x += boss.vx * clampedDt;
        boss.y += boss.vy * clampedDt;
        if (boss.x < 42) { boss.x = 42; boss.vx = Math.abs(boss.vx) * 0.5; }
        if (boss.x > w - 42) { boss.x = w - 42; boss.vx = -Math.abs(boss.vx) * 0.5; }
        if (boss.y < 42) { boss.y = 42; boss.vy = Math.abs(boss.vy) * 0.5; }
        if (boss.y > h - 42) { boss.y = h - 42; boss.vy = -Math.abs(boss.vy) * 0.5; }
        boss.pulse += clampedDt * 5.0;

        for (let i = 0; i < DRONE_COUNT; i++) {
            const d = drones[i];
            const spd = Math.hypot(d.vx, d.vy);
            if (spd > 310) {
                const s = 310 / spd;
                d.vx *= s;
                d.vy *= s;
            }
            d.x += d.vx * clampedDt;
            d.y += d.vy * clampedDt;

            if (d.x < 14) { d.x = 14; d.vx = Math.abs(d.vx) * 0.7; }
            if (d.x > w - 14) { d.x = w - 14; d.vx = -Math.abs(d.vx) * 0.7; }
            if (d.y < 14) { d.y = 14; d.vy = Math.abs(d.vy) * 0.7; }
            if (d.y > h - 14) { d.y = h - 14; d.vy = -Math.abs(d.vy) * 0.7; }

            // Trail ring buffer (10 points for silky motion trails)
            const tr = trails[i];
            tr.push({ x: d.x, y: d.y });
            if (tr.length > 10) tr.shift();

            // Crystal harvest check
            for (let c = 0; c < CRYSTAL_COUNT; c++) {
                const cr = crystals[c];
                if (cr.active === 1) {
                    const dx = d.x - cr.x, dy = d.y - cr.y;
                    if (dx * dx + dy * dy < 324) {
                        arena.score += cr.value;
                        d.energy = Math.min(2.0, d.energy + 0.35);
                        cr.x = 52 + seededRand(rng) * Math.max(80, w - 104);
                        cr.y = 52 + seededRand(rng) * Math.max(80, h - 104);
                    }
                }
            }
            d.energy = Math.max(0.45, d.energy - clampedDt * 0.14);
        }

        for (let c = 0; c < CRYSTAL_COUNT; c++) {
            crystals[c].pulse += clampedDt * 3.2;
        }

        if (arena.pulse.active === 1) {
            arena.pulse.timer -= clampedDt;
            arena.pulse.radius = 22 + Math.sin(arena.time * 8) * 6;
            if (arena.pulse.timer <= 0) {
                arena.pulse.active = 0;
                arena.pulse.timer = 0;
            }
        }

        for (let k = 0; k < HAZARD_COUNT; k++) {
            const hz = hazards[k];
            if (hz.active === 1) {
                if (hz.kind === 'well') {
                    hz.alpha = Math.max(0, hz.alpha - clampedDt * 0.35);
                    if (hz.alpha <= 0.02) hz.active = 0;
                } else {
                    hz.radius += (hz.maxRadius - hz.radius) * Math.min(1, clampedDt * 4.5) + 45 * clampedDt;
                    hz.alpha = Math.max(0, 1 - hz.radius / Math.max(1, hz.maxRadius));
                    if (hz.radius >= hz.maxRadius || hz.alpha <= 0.02) hz.active = 0;
                }
            }
        }
    }

    function snapshotArena() {
        return {
            time: arena.time,
            score: arena.score,
            mutations: arena.mutations,
            activeCoroutines: arena.activeCoroutines,
            boss: Object.assign({}, arena.boss),
            pulse: Object.assign({}, arena.pulse),
            drones: drones.map((d) => Object.assign({}, d)),
            crystals: crystals.map((c) => Object.assign({}, c)),
            hazards: hazards.map((h) => Object.assign({}, h)),
        };
    }

    function restoreArena(snap) {
        arena.time = snap.time;
        arena.score = snap.score;
        arena.mutations = snap.mutations;
        arena.activeCoroutines = snap.activeCoroutines;
        Object.assign(arena.boss, snap.boss);
        Object.assign(arena.pulse, snap.pulse);
        for (let i = 0; i < drones.length; i++) Object.assign(drones[i], snap.drones[i]);
        for (let i = 0; i < crystals.length; i++) Object.assign(crystals[i], snap.crystals[i]);
        for (let i = 0; i < hazards.length; i++) Object.assign(hazards[i], snap.hazards[i]);
    }

    /**
     * Benchmark the active Lua mod in steady-state across all 3 Brass execution
     * tiers (`interp`, `baseline`, `auto`) after warming up >1.5 full 5-phase
     * boss cycles so every phase callback completes Tier-2 JIT compilation.
     * Snapshots and restores live arena entities so the visualization never jumps.
     */
    function runTierBenchmark(ticks = 240, warmup = 600) {
        if (!luaAvailable || !activeSource) return null;
        const safeTicks = ticks > 0 ? ticks : 1;
        const safeWarmup = warmup >= 0 ? warmup : 0;
        const tiers = ['interp', 'baseline', 'auto'];
        const results = { warmup: safeWarmup, ticks: safeTicks };
        const snap = snapshotArena();

        for (const t of tiers) {
            restoreArena(snap);
            bro.lua.eval(activeSource, { tier: t, sourceName: `bench_${t}.lua` });
            const fn = bro.lua.getGlobal('step_arena');
            // Warmup ticks (~10s = ~1.7 full 5-phase boss cycles) so Tier-2 JIT finishes compiling every phase callback
            for (let w = 0; w < safeWarmup; w++) fn(1 / 60);
            const t0 = nowUs();
            for (let i = 0; i < safeTicks; i++) {
                fn(1 / 60);
            }
            const totalUs = Math.max(1, nowUs() - t0);
            const totalMs = totalUs / 1000;
            results[t] = {
                tier: t,
                ticks: safeTicks,
                warmup: safeWarmup,
                totalMs: Number(totalMs.toFixed(3)),
                usPerTick: Number((totalUs / safeTicks).toFixed(1)),
            };
        }

        const autoUs = results.auto.usPerTick > 0 ? results.auto.usPerTick : 1;
        results.speedup = Number((results.interp.usPerTick / autoUs).toFixed(2));

        // Restore live arena entities & user's selected execution tier cleanly
        restoreArena(snap);
        applyMod(activeSource, { tier: activeTier, sourceName: activeSourceName });
        return results;
    }

    return {
        arena,
        trails,
        luaAvailable,
        resize,
        resetEntities,
        dropPulse,
        applyMod,
        setTier,
        step,
        runTierBenchmark,
        getTelemetry: () => ({
            tier: activeTier,
            sourceName: activeSourceName,
            stepUs: smoothStepUs,
            lastStepUs,
            memoryKb: luaAvailable ? bro.lua.memoryKb() : 0,
            activeCoroutines: arena.activeCoroutines,
            mutationsPerSec,
            totalTicks,
            totalMutations,
            bossPhase: arena.boss.phase,
            score: arena.score,
            lastError,
        }),
    };
}
