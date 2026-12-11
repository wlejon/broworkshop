// hud.js — DOM wiring, live 3-Level Neural Circuit Inspector, SMT Evidence
// Ledger, scoreCandidates bar chart, and GPU ReflexTrainer loss sparkline.

import { $ } from '/lib/kit/dom.js';
import { checks } from '/lib/kit/evidence.js';
import { setCameraPreset, orbitCamera } from '/app/scene3d.js';
import { triggerCrisis, randomizeOovCallsigns } from '/app/world.js';
import { recordOverride, compileDoctrineOnGpu, stepCognitiveNow } from '/app/cognitive.js';

const CIRCUIT_META = [
    { key: 'd0_gate', title: 'L0 Gate (3L)', tag: '15 Hz Noise Filter' },
    { key: 'd2_command', title: 'L2 Command (4L+copy)', tag: 'Blackboard & Posture' },
    { key: 'd1_quartermaster', title: 'L1 Quartermaster (4L+SMT)', tag: 'Conservation-Masked' },
    { key: 'd1_scorer', title: 'L1 Scorer (2L varlen)', tag: 'Batched scoreCandidates' },
    { key: 'd1_vanguard', title: 'L1 Vanguard (4L+copy)', tag: 'Order + GPU Plasticity' },
    { key: 'd3_critic', title: 'L3 Critic (2L)', tag: 'Outcome Self-Heal' },
];

export function wireHud(world, cog, renderer) {
    const el = {
        neuralBadge: $('#neural-badge'),
        vramBadge: $('#vram-badge'),
        btnPause: $('#btn-pause'),
        btnSpeed: $('#btn-speed'),
        callsignSummary: $('#callsign-summary'),
        circuitList: $('#circuit-list'),
        lessonSelect: $('#lesson-select'),
        plasticityStat: $('#plasticity-stat'),
        lossCanvas: $('#loss-canvas'),
        hudDepot: $('#hud-depot'),
        hudSpan: $('#hud-span'),
        hudNammo: $('#hud-nammo'),
        hudQammo: $('#hud-qammo'),
        hudRaiders: $('#hud-raiders'),
        hudHeals: $('#hud-heals'),
        smtDetail: $('#smt-detail'),
        scoreBars: $('#score-bars'),
        chronicle: $('#chronicle'),
        status: $('#status'),
        stats: $('#stats'),
    };

    const smtEvidence = checks('#smt-checks');
    const lossCtx = el.lossCanvas ? el.lossCanvas.getContext('2d') : null;

    // Build static circuit cards once
    const circuitEls = {};
    for (const cm of CIRCUIT_META) {
        const card = document.createElement('div');
        card.className = 'circuit-node';
        const head = document.createElement('div');
        head.className = 'circuit-head';
        const nameSpan = document.createElement('span');
        nameSpan.textContent = cm.title;
        const msSpan = document.createElement('span');
        msSpan.textContent = '0.0 ms';
        head.appendChild(nameSpan);
        head.appendChild(msSpan);
        const sub = document.createElement('div');
        sub.className = 'circuit-sub';
        sub.textContent = cm.tag;
        card.appendChild(head);
        card.appendChild(sub);
        el.circuitList.appendChild(card);
        circuitEls[cm.key] = { card, msSpan, sub };
    }

    // Toolbar actions
    el.btnPause.addEventListener('click', () => {
        world.paused = !world.paused;
        el.btnPause.textContent = world.paused ? 'Resume' : 'Pause';
    });
    const speeds = [1, 2, 4];
    let spIdx = 0;
    el.btnSpeed.addEventListener('click', () => {
        spIdx = (spIdx + 1) % speeds.length;
        world.speed = speeds[spIdx];
        el.btnSpeed.textContent = 'Speed ' + world.speed + 'x';
    });

    $('#btn-ambush').addEventListener('click', () => { triggerCrisis(world, 'ambush_north'); stepCognitiveNow(cog); });
    $('#btn-sabotage').addEventListener('click', () => { triggerCrisis(world, 'sabotage_span'); stepCognitiveNow(cog); });
    $('#btn-raid-span').addEventListener('click', () => { triggerCrisis(world, 'raid_span_intact'); stepCognitiveNow(cog); });
    $('#btn-starve').addEventListener('click', () => { triggerCrisis(world, 'starve_quarry'); stepCognitiveNow(cog); });
    $('#btn-convoy-hit').addEventListener('click', () => { triggerCrisis(world, 'convoy_ambush'); stepCognitiveNow(cog); });
    $('#btn-oov').addEventListener('click', () => { randomizeOovCallsigns(world); update(); });

    // Camera presets + mouse drag orbit
    for (const preset of ['overview', 'span', 'north', 'quarry']) {
        const btn = $('#cam-' + preset);
        btn.addEventListener('click', () => {
            setCameraPreset(renderer, preset);
            for (const p of ['overview', 'span', 'north', 'quarry']) {
                $('#cam-' + p).classList.toggle('active', p === preset);
            }
        });
    }
    const tc = $('#theater-canvas');
    let dragging = false, lx = 0, ly = 0;
    tc.addEventListener('mousedown', (e) => { dragging = true; lx = e.clientX; ly = e.clientY; });
    window.addEventListener('mouseup', () => { dragging = false; });
    tc.addEventListener('mousemove', (e) => {
        if (!dragging) return;
        orbitCamera(renderer, (e.clientX - lx) * 0.008, (e.clientY - ly) * 0.006, 1.0);
        lx = e.clientX; ly = e.clientY;
    });

    // Doctrine selector
    const docBtns = Array.from(document.querySelectorAll('#doctrine-bar button'));
    for (const b of docBtns) {
        b.addEventListener('click', () => {
            world.doctrine = b.dataset.doc;
            for (const o of docBtns) o.classList.toggle('active', o === b);
            update();
        });
    }

    // Override recording & live GPU compile
    $('#btn-record-ov').addEventListener('click', () => {
        recordOverride(cog, {
            sector: world.selectedSector || 'river_span',
            event: 'ambush',
            posture: 'fortify',
            squadSlot: 'a',
            order: 'fall_back_lure',
            anchorSlot: 'north',
        });
        update();
    });

    $('#btn-compile').addEventListener('click', () => {
        const choice = el.lessonSelect.value;
        el.plasticityStat.textContent = 'Compiling on GPU…';
        const arg = choice === 'recorded' ? cog.overrides : choice;
        compileDoctrineOnGpu(cog, arg);
        update();
    });

    function drawLossPlot() {
        if (!lossCtx || !el.lossCanvas) return;
        const w = el.lossCanvas.width, h = el.lossCanvas.height;
        lossCtx.fillStyle = '#09101a';
        lossCtx.fillRect(0, 0, w, h);
        const hist = cog.plasticity.lossHistory;
        if (!hist.length) {
            lossCtx.fillStyle = '#64748b';
            lossCtx.font = '11px monospace';
            lossCtx.fillText('Click Compile to train GPU weights', 10, 38);
            return;
        }
        const mx = Math.max(1.0, ...hist);
        lossCtx.strokeStyle = '#34d399';
        lossCtx.lineWidth = 2;
        lossCtx.beginPath();
        for (let i = 0; i < hist.length; i++) {
            const x = 8 + (i / Math.max(1, hist.length - 1)) * (w - 16);
            const y = h - 10 - (hist[i] / mx) * (h - 22);
            if (i === 0) lossCtx.moveTo(x, y); else lossCtx.lineTo(x, y);
        }
        lossCtx.stroke();
        lossCtx.fillStyle = '#a7f3d0';
        lossCtx.font = '10px monospace';
        lossCtx.fillText('loss ' + hist[0].toFixed(2) + ' -> ' + hist[hist.length - 1].toFixed(2), 8, 13);
    }

    function update() {
        if (cog.mode === 'neural') {
            el.neuralBadge.textContent = '6 SLIVERS LIVE · VULKAN';
            el.neuralBadge.className = 'badge ok';
        } else {
            el.neuralBadge.textContent = 'TIER-0 HEURISTIC';
            el.neuralBadge.className = 'badge muted';
        }

        // Native GPU memory telemetry when running under bro-headless / __host
        if (globalThis.__host && typeof __host.memory === 'function') {
            try {
                const mem = __host.memory(false);
                if (mem && mem.tensorGpu) {
                    el.vramBadge.textContent = 'GPU ' + (mem.tensorGpu.usedBytes / (1024 * 1024)).toFixed(0) + ' MB';
                }
            } catch (_) {}
        }

        el.callsignSummary.textContent = world.oovIdx >= 0 ? (world.names.span + ' (OOV)') : 'Default';
        el.hudDepot.textContent = String(Math.round(world.depotPool));
        el.hudSpan.textContent = Math.round(world.spanPct) + '%';
        el.hudNammo.textContent = Math.round(world.northAmmo) + '%';
        el.hudQammo.textContent = Math.round(world.quarryAmmo) + '%';
        el.hudRaiders.textContent = String(world.raiders.length);
        el.hudHeals.textContent = String(cog.metrics.d3_critic.selfHeals);

        // Circuit inspector cards
        for (const cm of CIRCUIT_META) {
            const m = cog.metrics[cm.key];
            const node = circuitEls[cm.key];
            node.msSpan.textContent = m.ms.toFixed(1) + ' ms · #' + m.calls;
            node.card.classList.toggle('hot', m.calls > 0 && (cm.key !== 'd0_gate' || (m.last && m.last.wake)));
            if (cm.key === 'd0_gate') {
                node.sub.textContent = 'wakes ' + m.wakes + ' · filtered ' + m.suppressed + ' · hit ' + m.prefixHit + 't';
            } else if (cm.key === 'd1_quartermaster') {
                node.sub.textContent = 'SMT pass ' + m.smtPass + '/' + (m.smtPass + m.smtFail) + ' · ' + (m.last ? m.last.task : 'idle');
            } else if (cm.key === 'd1_scorer') {
                node.sub.textContent = m.last ? ('top: ' + m.last.order + ' (' + m.last.margin.toFixed(2) + ' nats)') : cm.tag;
            } else if (cm.key === 'd1_vanguard') {
                node.sub.textContent = m.last ? (m.last.squad + ': ' + m.last.order) : cm.tag;
            } else if (cm.key === 'd2_command') {
                node.sub.textContent = m.last ? (m.last.posture + ' @ ' + m.last.focus) : cm.tag;
            } else if (cm.key === 'd3_critic') {
                node.sub.textContent = 'heals ' + m.selfHeals + ' · ' + (m.last ? m.last.verdict : 'watching');
            }
        }

        // SMT evidence checks
        const qmM = cog.metrics.d1_quartermaster;
        smtEvidence.set([
            { ok: qmM.smtFail === 0, label: 'Depot Conservation (A+F+S <= budget)' },
            { ok: cog.lastSmtCheck.valid, label: 'Convoy Cap & Multiples-of-5 SMT' },
            { ok: cog.metrics.d0_gate.calls >= 0, label: 'L0 Gate Filtered: ' + cog.metrics.d0_gate.suppressed + ' noise ticks' },
        ]);
        el.smtDetail.textContent = cog.lastSmtCheck.summary;

        // Batched scoreCandidates bars
        el.scoreBars.innerHTML = '';
        const top = cog.lastScores.slice(0, 4);
        for (let i = 0; i < top.length; i++) {
            const sc = top[i];
            const row = document.createElement('div');
            row.className = 'score-row';
            const lbl = document.createElement('div');
            lbl.className = 'score-label';
            lbl.innerHTML = '<span>' + sc.squad + ' · ' + sc.order + '</span><span>' + sc.margin.toFixed(2) + ' nats</span>';
            const track = document.createElement('div');
            track.className = 'score-track';
            const fill = document.createElement('div');
            fill.className = 'score-fill' + (i === 0 ? ' best' : '');
            fill.style.width = Math.max(4, Math.min(100, Math.round(sc.prob * 100))) + '%';
            track.appendChild(fill);
            row.appendChild(lbl);
            row.appendChild(track);
            el.scoreBars.appendChild(row);
        }

        // Plasticity summary & sparkline
        if (cog.plasticity.compiledCount > 0) {
            el.plasticityStat.textContent = cog.plasticity.activeLesson + ' (' + (cog.plasticity.lastTrainMs / 1000).toFixed(1) + 's)';
        } else if (cog.overrides.length > 0) {
            el.plasticityStat.textContent = cog.overrides.length + ' override(s) ready to compile';
        }
        drawLossPlot();

        // Chronicle
        el.chronicle.innerHTML = '';
        for (const item of world.chronicle.slice(0, 14)) {
            const div = document.createElement('div');
            div.className = 'log-item ' + item.tone;
            div.innerHTML = '<span class="log-tag">[' + item.tag + ']</span>' + item.msg;
            el.chronicle.appendChild(div);
        }

        el.status.textContent = 'Doctrine: ' + world.doctrine + ' · Focus: ' + world.names.span;
        el.stats.textContent = 'tick ' + world.tick + ' · convoys ' + world.stats.convoysDelivered + ' · repelled ' + world.stats.raidersRepelled;
    }

    return { update };
}
