// demos/planet-forge/tests/test_planet_forge.js — boots the demo, forges each archetype, saves
// stills at its landmarks (tests/out/shots/, run from the repo root), and times frames() on a low
// flight view.
import { test, check, frames, done, shot } from "/lib/kit/test.js";

const fs = require('fs');

function waitReady(maxFrames = 180) {
    for (let i = 0; i < maxFrames; i++) {
        frames(1);
        if (globalThis.__planetForge && globalThis.__planetForge.world) return globalThis.__planetForge;
    }
    return null;
}

function waitSettled(app, maxFrames = 110) {
    const t0 = Date.now();
    for (let i = 0; i < maxFrames; i++) {
        frames(1);
        const stale = app.cache.stale ?? 0;
        if (app.cache.pending === 0 && stale === 0 && app.cache.drawCount > 0 && i > 10) break;
    }
    frames(16);
    return Date.now() - t0;
}

test('planet-forge: forge, stills at every landmark, frame timing', () => {
    const app = waitReady(240);
    check(Boolean(app), 'window.__planetForge booted cleanly');
    const w0 = app.world;
    console.log(`[forge] Earthlike in ${w0.timings.totalMs} ms:`, JSON.stringify(w0.timings), `land=${w0.landPct.toFixed(1)}%`);
    check(w0.timings.totalMs < 10000, `planet forged in ${w0.timings.totalMs} ms (< 10s)`);

    const shots = [
        { file: '01_earth_orbit_ui',   arch: 'earth',  jump: 'orbit',     hour: 9.2, ui: true },
        { file: '02_earth_orbit_flip', arch: 'earth',  flipOrbit: true,   hour: 9.2, ui: false },
        { file: '03_earth_continent',  arch: 'earth',  jump: 'continent', hour: 8.8, ui: false },
        { file: '04_earth_coast',      arch: 'earth',  jump: 'coast',     hour: 9.0, ui: false },
        { file: '05_earth_horizon',    arch: 'earth',  jump: 'flight',    hour: 8.4, ui: false },
        { file: '06_earth_seed7777',   arch: 'earth',  seed: 7777, jump: 'orbit', hour: 9.2, ui: false },
        { file: '07_hybrid_orbit',     arch: 'hybrid', jump: 'orbit',     hour: 9.0, ui: false },
        { file: '08_mars_orbit',       arch: 'mars',   jump: 'orbit',     hour: 8.4, ui: false },
        { file: '09_mars_canyon',      arch: 'mars',   jump: 'canyon',    hour: 8.2, ui: false },
        { file: '10_lunar_orbit',      arch: 'lunar',  jump: 'orbit',     hour: 7.4, ui: false },
    ];

    let curKey = 'earth:4096';
    for (const s of shots) {
        const wantKey = `${s.arch}:${s.seed ?? ''}`;
        if (wantKey !== curKey && (s.arch !== 'earth' || s.seed != null)) {
            app.forgeArch(s.arch, s.seed ?? null);
            curKey = wantKey;
        }
        app.setUiVisible(s.ui);
        app.setSunHour(s.hour);
        if (s.flipOrbit) {
            app.setView(-app.landmarks.cont.lat * 0.5, app.landmarks.cont.lon + Math.PI, 500000 * 1.95, 0, -90);
        } else {
            app.jumpToLandmark(s.jump);
        }
        const settleMs = waitSettled(app, 110);
        const outPath = shot(s.file);
        check(app.cache.drawCount > 0, `${s.file} drew tiles (${app.cache.drawCount})`);
        check(fs.existsSync(outPath) && fs.statSync(outPath).size > 15000, `${s.file} captured`);
        console.log(`[SHOT] ${s.file.padEnd(28)} | drawn=${String(app.cache.drawCount).padStart(3)} settle=${settleMs}ms`);
    }

    // Wall time of headless frames() on the flight view: the CPU side of a frame, not GPU frame time.
    app.forgeArch('earth', 4096);
    app.setUiVisible(true);
    app.jumpToLandmark('flight');
    waitSettled(app, 100);
    frames(15);
    const t0 = Date.now();
    frames(120);
    const avgMs = (Date.now() - t0) / 120;
    console.log(`[frames] flight view (${app.cache.drawCount} tiles): ${avgMs.toFixed(2)} ms wall per frames(1)`);
    check(avgMs < 5.0, `frames(1) wall time ${avgMs.toFixed(2)} ms`);
});

done();
