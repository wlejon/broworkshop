// tests/test_main.js — Headless validation for games/rollback-arena
import { check, frames, press, clickOn, test, done } from '/lib/kit/test.js';

frames(12);

const G = window.__ROLLBACK_ARENA;
check(G && typeof G.getStats === 'function', '__ROLLBACK_ARENA hook exposed');

test('boots on title screen with Play vs Bot [data-action="play-bot"] selector', () => {
    check(G.getScreen() === 'title', 'starts on title screen');
    const playBtn = document.querySelector('[data-action="play-bot"]');
    check(!!playBtn, '[data-action="play-bot"] button present');
});

test('enters live match via [data-action="play-bot"] with verified determinism cert', () => {
    clickOn('[data-action="play-bot"]');
    frames(10);
    check(G.getScreen() === 'playing', 'switched to playing screen');

    const st = G.getStats();
    check(st.determinismLintPassed === true, 'determinismLintPassed is true');
    check(typeof st.certificateHash === 'string' && st.certificateHash.length >= 16, 'certificateHash populated');
    check(st.desyncDetected === false, 'no desync on initial frames');
    check(st.hashA === st.hashB, 'Peer A and Peer B FNV-1a hashes match');
});

test('moving, dashing, and shockwave drive physics + visual cooldown gauges', () => {
    const sim = G.getNet().sim;
    const p0Before = sim.world.pose(sim.players[0]);
    const x0 = p0Before[0];

    // Move right + Dash + Shockwave
    G.stepFrames(8, G.sim.IN_RIGHT | G.sim.IN_RAM);
    G.stepFrames(4, G.sim.IN_RIGHT | G.sim.IN_WAVE);

    const p0After = sim.world.pose(sim.players[0]);
    check(p0After[0] > x0 + 0.3, 'P1 dashed forward: ' + x0.toFixed(2) + ' -> ' + p0After[0].toFixed(2));
    check(sim.ramCd0 > 0, 'P1 dash cooldown active: ' + sim.ramCd0);
    check(sim.waveCd0 > 0, 'P1 shockwave cooldown active: ' + sim.waveCd0);
    const combatBar = document.getElementById('combat-bar');
    check(combatBar && !combatBar.hidden, 'combat cooldown & control bar visible');
});

test('8-frame lag spike triggers real rollback re-simulation with ZERO desync', () => {
    G.setLatencyMs(64);
    G.setJitterMs(12);
    G.stepFrames(15, G.sim.IN_RIGHT);
    G.triggerLagSpike(8);
    G.stepFrames(12, G.sim.IN_RIGHT | G.sim.IN_RAM);
    G.stepFrames(24, G.sim.IN_UP | G.sim.IN_WAVE);

    const st = G.getStats();
    check(st.rollbackCount > 0, 'rollbacks triggered: ' + st.rollbackCount);
    check(st.totalFramesResimulated > 0, 'frames re-simulated: ' + st.totalFramesResimulated);
    check(st.desyncDetected === false, 'zero desync after lag-spike rollback (A=' + st.hashA + ', B=' + st.hashB + ')');
    check(st.hashA === st.hashB, 'Peer A == Peer B checksum after rollback: ' + st.hashA + ' vs ' + st.hashB);
});

test('toggleTamper triggers DESYNC DETECTED alarm and toggles back to clean lockstep', () => {
    const isTampered = G.toggleTamper();
    frames(4);
    check(isTampered === true, 'toggleTamper activated tamper');
    const tamperedStats = G.getStats();
    check(tamperedStats.desyncDetected === true, 'desyncDetected flipped true on tamper');
    check(tamperedStats.hashA !== tamperedStats.hashB, 'tampered hashes differ');
    const banner = document.getElementById('desync-banner');
    check(banner && !banner.hidden, 'desync alarm banner visible');

    const cleared = G.toggleTamper();
    frames(6);
    check(cleared === false, 'second toggleTamper resynced match');
    const cleanStats = G.getStats();
    check(cleanStats.desyncDetected === false, 'desync cleared after resync');
    check(cleanStats.hashA === cleanStats.hashB, 'Peer A == Peer B after resync');
    check(banner.hidden === true, 'desync banner hidden after resync');
});

test('mode toggle, pause, and resume flow cleanly', () => {
    clickOn('#btn-mode');
    frames(2);
    check(G.getNet().mode === '2p', 'switched to 2p mode');
    clickOn('#btn-mode');
    frames(2);
    check(G.getNet().mode === '1p', 'switched back to 1p mode');

    press('Escape');
    frames(4);
    check(G.getScreen() === 'pause', 'paused on Escape');

    press('Enter');
    frames(4);
    check(G.getScreen() === 'playing', 'resumed on Enter');
});

test('in-game HUD passes bro.eye.audit with zero errors', () => {
    frames(6);
    if (typeof bro !== 'undefined' && bro.eye && typeof bro.eye.audit === 'function') {
        const rep = bro.eye.audit();
        if (!rep || !rep.ok) {
            const errs = (rep && rep.issues ? rep.issues : []).filter((i) => i.severity === 'error');
            throw new Error('in-game eye audit failed: ' + JSON.stringify(errs));
        }
    }
});

done('rollback-arena');
