// hud.js — 64-Frame Rollback Ring Timeline Canvas + live sync/certificate HUD
// + P1/P2 Dash & Shockwave cooldown rings/gauges.

import { RING_LEN } from '/app/netpipe.js';

const COLOR_MAP = {
    empty:     '#1a2233',
    confirmed: '#34d399', // emerald
    predicted: '#f5b942', // amber
    rollback:  '#e85dff', // magenta burst
    desync:    '#ff4d5e', // crimson alarm
};

export function createRollbackHud() {
    const canvas = document.getElementById('timeline-canvas');
    const ctx = canvas ? canvas.getContext('2d') : null;

    const elSyncBadge = document.getElementById('rb-sync-badge');
    const elHashCmp   = document.getElementById('rb-hash-cmp');
    const elCounters  = document.getElementById('rb-counters');
    const elCertBadge = document.getElementById('hud-cert');
    const elDesyncBanner = document.getElementById('desync-banner');

    const elP1Dash = document.getElementById('cd-p1-dash');
    const elP1Wave = document.getElementById('cd-p1-wave');
    const elP2Dash = document.getElementById('cd-p2-dash');
    const elP2Wave = document.getElementById('cd-p2-wave');

    function shortHash(h) {
        if (!h || h.length < 8) return '--------';
        return h.slice(0, 8);
    }

    function setGauge(el, cd, maxCd) {
        if (!el) return;
        const safeMax = Math.max(1, maxCd);
        const pct = Math.max(0, Math.min(100, Math.round((1 - cd / safeMax) * 100)));
        el.style.width = pct + '%';
        el.classList.toggle('ready', cd <= 0);
    }

    function update(net) {
        if (!net) return;
        const st = net.getStats();
        const sim = net.sim;

        if (sim) {
            setGauge(elP1Dash, sim.ramCd0, 68);
            setGauge(elP1Wave, sim.waveCd0, 115);
            setGauge(elP2Dash, sim.ramCd1, 68);
            setGauge(elP2Wave, sim.waveCd1, 115);
        }

        if (elCertBadge) {
            const certShort = st.certificateHash ? st.certificateHash.slice(0, 10) : 'verified';
            elCertBadge.textContent = (st.determinismLintPassed ? 'CERT ' : 'UNVERIFIED ') + certShort;
        }

        if (elSyncBadge) {
            if (st.desyncDetected) {
                elSyncBadge.textContent = 'DESYNC DETECTED';
                elSyncBadge.className = 'rb-badge err';
            } else if (st.recentRollbackFlash > 0) {
                elSyncBadge.textContent = 'ROLLBACK RE-SIM';
                elSyncBadge.className = 'rb-badge rb';
            } else {
                elSyncBadge.textContent = 'SYNC OK';
                elSyncBadge.className = 'rb-badge ok';
            }
        }

        if (elDesyncBanner) {
            elDesyncBanner.hidden = !st.desyncDetected;
        }

        if (elHashCmp) {
            const eq = !st.desyncDetected && st.hashA === st.hashB;
            elHashCmp.textContent =
                'FNV-1a  A:' + shortHash(st.hashA) + (eq ? ' == ' : ' != ') + 'B:' + shortHash(st.hashB);
        }

        if (elCounters) {
            elCounters.textContent =
                'F' + st.frame +
                '  ·  Rollbacks: ' + st.rollbackCount +
                '  ·  Re-sim: ' + st.totalFramesResimulated +
                '  ·  RTT: ' + Math.round(st.latencyMs * 2) + 'ms' +
                (st.lagSpikeHold > 0 ? '  [SPIKE -' + st.lagSpikeHold + 'f]' : '');
        }

        drawTimeline(net, st);
    }

    function drawTimeline(net, st) {
        if (!canvas || !ctx) return;
        const w = canvas.clientWidth || 900;
        const h = canvas.clientHeight || 34;
        if (canvas.width !== w || canvas.height !== h) {
            canvas.width = w;
            canvas.height = h;
        }

        ctx.fillStyle = '#090d16';
        ctx.fillRect(0, 0, w, h);

        const padX = 4;
        const padY = 4;
        const gap = 2;
        const availW = Math.max(64, w - padX * 2);
        const cellW = Math.max(2, (availW - gap * (RING_LEN - 1)) / RING_LEN);
        const cellH = Math.max(8, h - padY * 2);

        const headFrame = st.frame;
        const startFrame = Math.max(0, headFrame - RING_LEN + 1);

        for (let i = 0; i < RING_LEN; i++) {
            const f = startFrame + i;
            const slot = net.timeline[f % RING_LEN];
            const valid = slot && slot.frame === f;
            const status = valid ? slot.status : 'empty';

            const x = padX + i * (cellW + gap);
            const barH = status === 'rollback' ? cellH : (status === 'empty' ? cellH * 0.45 : cellH * 0.82);
            const y = padY + (cellH - barH);

            ctx.fillStyle = COLOR_MAP[status] || COLOR_MAP.empty;
            ctx.fillRect(x, y, cellW, barH);

            if (f === headFrame && headFrame > 0) {
                ctx.fillStyle = '#ffffff';
                ctx.fillRect(x, padY, cellW, 2.5);
            }
        }
    }

    return { update };
}
