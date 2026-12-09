// Lua Mod Arena — end-to-end test covering One-Heap JS <-> Lua mutation,
// Lua 5.4 coroutine boss phase progression, interactive canvas click crystal/pulse,
// live Shared-Heap Watch strip, all 4 cartridges, live hot-apply error isolation,
// warmed-up steady-state JIT tier benchmark, and eye audit.

import { check, eq, frames, clickOn, text, q, test, done, shot } from '/lib/kit/test.js';

frames(12);

test('boot: bro.lua active, 48 drones, coroutine boss, and Live Shared-Heap Watch', () => {
    check(window.__LUA_ARENA != null, '__LUA_ARENA hook exposed');
    check(bro.lua && bro.lua.available === true, 'bro.lua available');
    const st = window.__LUA_ARENA.getState();
    eq(st.cartridgeId, 'coroutine_boss', 'starts on coroutine_boss');
    eq(st.arena.droneCount, 48, '48 drones active');
    check(st.telemetry.activeCoroutines >= 2, 'Lua coroutines running: ' + st.telemetry.activeCoroutines);
    check(st.telemetry.totalTicks >= 5, 'Lua ticks stepped');
    check(st.telemetry.totalMutations > 500, 'shared-heap mutations recorded: ' + st.telemetry.totalMutations);
    check(st.telemetry.memoryKb > 0, 'Lua memoryKb reported: ' + st.telemetry.memoryKb);
    check(/\(\d+, \d+\)/.test(text('#hw-drone0')), 'Live Shared-Heap Watch shows drones[0] coords');
});

test('interactive canvas click drops Energy Crystal & Shockwave Pulse read by Lua', () => {
    const beforeCount = window.__LUA_ARENA.getState().arena.pulse.count;
    clickOn('#arena');
    frames(6);
    const st = window.__LUA_ARENA.getState();
    check(st.arena.pulse.count === beforeCount + 1, 'canvas click incremented arena.pulse.count');
    check(st.arena.pulse.active === 1, 'arena.pulse.active === 1 on shared heap');
    eq(text('#hw-pulses'), String(st.arena.pulse.count), 'Shared-Heap Watch displays pulse count');
    eq(st.arena.firstDrone.role, 'beacon_rush', 'Lua mod reacted directly to shared-heap pulse beacon');
});

test('coroutine boss advances phases across frames via coroutine.yield', () => {
    const seen = new Set();
    for (let i = 0; i < 240; i++) {
        window.__LUA_ARENA.stepOnce(1 / 45);
        seen.add(window.__LUA_ARENA.getState().arena.boss.phase);
        if (seen.size >= 3) break;
    }
    check(seen.size >= 3, 'boss cycled through >= 3 coroutine phases, saw: ' + Array.from(seen).join(','));
});

shot('boss');

test('switching all 4 Lua cartridges hot-swaps cleanly without errors', () => {
    for (const id of ['harvester_flock', 'orbital_shield', 'chaos_mutator', 'coroutine_boss']) {
        clickOn('#cart-' + id);
        frames(8);
        const st = window.__LUA_ARENA.getState();
        eq(st.cartridgeId, id, 'active cartridge is ' + id);
        check(st.errorVisible === false, 'no error banner for ' + id);
        check(st.telemetry.activeCoroutines >= 1, id + ' coroutine active');
    }
});

test('broken Lua syntax shows inline error banner while simulation keeps running', () => {
    const beforeTicks = window.__LUA_ARENA.getState().telemetry.totalTicks;
    q('#lua-editor').value = 'function step_arena(dt) this is invalid lua !!! end';
    clickOn('#btn-apply');
    frames(6);
    const st = window.__LUA_ARENA.getState();
    check(st.errorVisible === true && st.errorText.length > 0, 'inline error banner shown');
    check(st.telemetry.totalTicks > beforeTicks, 'previous healthy Lua mod kept running');

    // Revert restores clean state
    clickOn('#btn-revert');
    frames(4);
    check(window.__LUA_ARENA.getState().errorVisible === false, 'error banner cleared on revert');
});

test('ExecutionTier toggle and warmed-up steady-state benchmark shows JIT faster than interp', () => {
    for (const tier of ['interp', 'baseline', 'auto']) {
        clickOn(`button[data-tier="${tier}"]`);
        frames(4);
        eq(window.__LUA_ARENA.getState().tier, tier, 'tier switched to ' + tier);
    }

    const beforeBoss = window.__LUA_ARENA.getState().arena.boss;
    const beforeScore = window.__LUA_ARENA.getState().arena.score;
    clickOn('#btn-bench');
    frames(2);
    const afterSt = window.__LUA_ARENA.getState();
    const bench = afterSt.lastBench;
    check(bench && bench.interp && bench.baseline && bench.auto, 'all 3 tier benchmarks ran');
    check(bench.warmup >= 500 && bench.ticks >= 200, 'full multi-cycle warmup + steady-state ticks');
    check(bench.auto.usPerTick > 0 && bench.interp.usPerTick > 0, 'positive steady-state µs/tick timings');
    check(
        bench.auto.usPerTick < bench.interp.usPerTick && bench.speedup > 1.3,
        `steady-state auto (${bench.auto.usPerTick} us) must beat interp (${bench.interp.usPerTick} us), speedup=${bench.speedup}x`
    );
    check(afterSt.arena.score >= beforeScore, 'score preserved across benchmark snapshot/restore');
    check(Math.abs(afterSt.arena.boss.x - beforeBoss.x) < 60, 'live boss position did not jump during benchmark');
    check(/µs\/tick/.test(text('#val-auto')), 'auto benchmark rendered in UI');
    console.log(
        `BENCHMARK_NUMBERS auto=${bench.auto.usPerTick} baseline=${bench.baseline.usPerTick} interp=${bench.interp.usPerTick} speedup=${bench.speedup}x`
    );
});

shot('benchmark');

test('eye audit: zero blocking visual/layout defects and zero text-truncated warnings', () => {
    flush();
    const rep = bro.eye.audit();
    check(rep && rep.ok === true, 'bro.eye.audit ok');
    const trunc = (rep.issues || []).filter((i) => i.kind === 'text-truncated');
    eq(trunc.length, 0, 'zero text-truncated warnings: ' + JSON.stringify(trunc));
});

done('lua-mod-arena');
