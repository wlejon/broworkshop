// hud.js — Human-centered UI controller: 6-Officer Chain of Command, direct
// 3D map picking & command bar, inline custom entity renaming, live GPU
// officer training & Before-vs-After Battle Comparison, and SMT ledger.

import { $ } from '/lib/kit/dom.js';
import { checks } from '/lib/kit/evidence.js';
import { setCameraPreset, orbitCamera, pickEntityAt } from '/app/scene3d.js';
import { triggerCrisis, randomizeOovCallsigns, renameEntity, applyVanguardOrder, callsignOfSector, squadNameOf } from '/app/world.js';
import { recordOverride, compileDoctrineOnGpu, stepCognitiveNow } from '/app/cognitive.js';
import { launchNextWave, runDoctrineShowdown } from '/app/campaign.js';

const OFFICER_META = [
    { key: 'd0_gate', title: '1. Scout Radar', sub: 'Watches frontier; ignores calm patrol noise' },
    { key: 'd2_command', title: '2. High Command', sub: 'Sets theater strategy & depot reserve' },
    { key: 'd1_quartermaster', title: '3. Quartermaster', sub: 'Dispatches convoys (Budget Solver locked)' },
    { key: 'd1_scorer', title: '4. Maneuver Scorer', sub: 'Ranks all squad moves in 1 GPU pass' },
    { key: 'd1_vanguard', title: '5. Field Commander', sub: 'Orders squads (GPU-trainable live!)' },
    { key: 'd3_critic', title: '6. Field Inspector', sub: 'Checks results & self-heals ambushes' },
];

const LESSON_PREVIEWS = {
    bridge_lure: 'Baseline Vanguard holds the exposed bridge under mortar fire (~18% HP). Train it to lure raiders into North Ridge crossfire (~84% HP).',
    convoy_shield: 'When flankers hit the Quarry road, train Rangers to preemptively escort supply trucks before ambushes strike.',
    recorded: 'Compiles your most recent manual Squad command from the battlefield directly into Field Commander’s GPU weights.',
};

const ORDER_NAMES = {
    hold_choke: 'Hold Choke',
    fall_back_lure: 'Lure to Ridge',
    flank_raid: 'Flank Raid',
    screen_convoy: 'Escort Convoy',
    counter_push: 'Counter Push',
};

export function wireHud(world, cog, camp, renderer) {
    const el = {
        neuralBadge: $('#neural-badge'),
        vramBadge: $('#vram-badge'),
        btnPause: $('#btn-pause'),
        btnSpeed: $('#btn-speed'),
        btnAutoCamp: $('#btn-auto-camp'),
        waveTitle: $('#wave-title'),
        waveDetail: $('#wave-detail'),
        guideCard: $('#guide-card'),
        circuitList: $('#circuit-list'),
        lessonSelect: $('#lesson-select'),
        lessonPreview: $('#lesson-preview'),
        plasticityStat: $('#plasticity-stat'),
        compareStrip: $('#compare-strip'),
        lossCanvas: $('#loss-canvas'),
        selSummary: $('#sel-summary'),
        renameInput: $('#rename-input'),
        squadOrders: $('#squad-orders'),
        sectorCrises: $('#sector-crises'),
        hudWaves: $('#hud-waves'),
        hudVgHp: $('#hud-vg-hp'),
        hudConvoys: $('#hud-convoys'),
        hudHeals: $('#hud-heals'),
        smtDetail: $('#smt-detail'),
        scoreBars: $('#score-bars'),
        chronicle: $('#chronicle'),
        status: $('#status'),
        stats: $('#stats'),
    };

    const smtEvidence = checks('#smt-checks');
    const lossCtx = el.lossCanvas ? el.lossCanvas.getContext('2d') : null;

    // Build 6 officer cards
    const officerEls = {};
    for (const om of OFFICER_META) {
        const card = document.createElement('div');
        card.className = 'circuit-node';
        const head = document.createElement('div');
        head.className = 'circuit-head';
        const nameSpan = document.createElement('span');
        nameSpan.textContent = om.title;
        const msSpan = document.createElement('span');
        msSpan.textContent = 'standby';
        head.appendChild(nameSpan);
        head.appendChild(msSpan);
        const sub = document.createElement('div');
        sub.className = 'circuit-sub';
        sub.textContent = om.sub;
        card.appendChild(head);
        card.appendChild(sub);
        el.circuitList.appendChild(card);
        officerEls[om.key] = { card, nameSpan, msSpan, sub };
    }

    function selectEntity(type, key) {
        world.selection = { type, key };
        if (type === 'sector') world.selectedSector = key;
        syncSelectionBar();
        update();
    }

    function syncSelectionBar() {
        const sel = world.selection || { type: 'squad', key: 'a' };
        const chips = Array.from(document.querySelectorAll('#sel-strip button'));
        for (const c of chips) {
            c.classList.toggle('active', c.dataset.sel === sel.type + ':' + sel.key);
        }
        $('#chip-sq-a').textContent = world.squadNames.a;
        $('#chip-sq-b').textContent = world.squadNames.b;
        $('#chip-sq-c').textContent = world.squadNames.c;
        $('#chip-sec-span').textContent = world.names.span;
        $('#chip-sec-north').textContent = world.names.north;
        $('#chip-sec-quarry').textContent = world.names.quarry;
        $('#chip-sec-citadel').textContent = world.names.citadel;

        if (sel.type === 'squad') {
            const sq = world.squads.find((s) => s.id === sel.key) || world.squads[0];
            el.selSummary.textContent = squadNameOf(world, sq.id) + ' · ' + Math.round(sq.hp) + '% HP · ' + Math.round(sq.ammo) + '% Ammo';
            el.squadOrders.hidden = false;
            el.sectorCrises.hidden = true;
            el.renameInput.placeholder = squadNameOf(world, sq.id);
        } else {
            const name = callsignOfSector(world, sel.key);
            const stat = sel.key === 'river_span' ? Math.round(world.spanPct) + '% Integrity'
                : (sel.key === 'citadel' ? Math.round(world.depotPool) + 't Depot' : Math.round(world.sectors[sel.key].ammo) + '% Ammo');
            el.selSummary.textContent = name + ' · ' + stat;
            el.squadOrders.hidden = true;
            el.sectorCrises.hidden = false;
            el.renameInput.placeholder = name;
        }
    }

    // Guide toggle
    $('#btn-guide-close').addEventListener('click', () => { el.guideCard.hidden = true; });
    $('#btn-guide-open').addEventListener('click', () => { el.guideCard.hidden = !el.guideCard.hidden; });

    // Top controls
    el.btnPause.addEventListener('click', () => {
        world.paused = !world.paused;
        el.btnPause.textContent = world.paused ? 'Resume' : 'Pause';
    });
    const speeds = [1, 2, 4];
    let spIdx = 0;
    el.btnSpeed.addEventListener('click', () => {
        spIdx = (spIdx + 1) % speeds.length;
        world.speed = speeds[spIdx];
        el.btnSpeed.textContent = world.speed + 'x';
    });
    el.btnAutoCamp.addEventListener('click', () => {
        camp.auto = !camp.auto;
        el.btnAutoCamp.classList.toggle('active', camp.auto);
        el.btnAutoCamp.textContent = camp.auto ? 'Auto Waves: ON' : 'Sandbox Mode';
    });
    $('#btn-next-wave').addEventListener('click', () => {
        launchNextWave(camp, world, cog);
        update();
    });

    // Camera presets + mouse orbit (right-drag) + direct 3D left-click picking!
    for (const preset of ['overview', 'span', 'north', 'quarry']) {
        $('#cam-' + preset).addEventListener('click', () => {
            setCameraPreset(renderer, preset);
            for (const p of ['overview', 'span', 'north', 'quarry']) {
                $('#cam-' + p).classList.toggle('active', p === preset);
            }
        });
    }
    const tc = $('#theater-canvas');
    let dragMode = false, lx = 0, ly = 0, moved = false;
    tc.addEventListener('contextmenu', (e) => e.preventDefault());
    tc.addEventListener('mousedown', (e) => {
        lx = e.clientX; ly = e.clientY; moved = false;
        if (e.button === 2 || e.button === 1) dragMode = true;
    });
    window.addEventListener('mouseup', (e) => {
        if (e.button === 0 && !moved && e.target === tc) {
            const rect = tc.getBoundingClientRect();
            const hit = pickEntityAt(renderer, world, e.clientX - rect.left, e.clientY - rect.top);
            if (hit) selectEntity(hit.type, hit.key);
        }
        dragMode = false;
    });
    tc.addEventListener('mousemove', (e) => {
        const rect = tc.getBoundingClientRect();
        if (Math.hypot(e.clientX - lx, e.clientY - ly) > 4) moved = true;
        if (dragMode) {
            orbitCamera(renderer, (e.clientX - lx) * 0.008, (e.clientY - ly) * 0.006, 1.0);
            lx = e.clientX; ly = e.clientY;
        } else {
            world.hover = pickEntityAt(renderer, world, e.clientX - rect.left, e.clientY - rect.top);
        }
    });
    tc.addEventListener('wheel', (e) => {
        e.preventDefault();
        orbitCamera(renderer, 0, 0, Math.exp(e.deltaY * 0.001));
    });

    // Selection strip clicks
    for (const btn of Array.from(document.querySelectorAll('#sel-strip button'))) {
        btn.addEventListener('click', () => {
            const [type, key] = btn.dataset.sel.split(':');
            selectEntity(type, key);
        });
    }

    // Inline custom rename + Randomize Names
    function doRename() {
        const sel = world.selection || { type: 'squad', key: 'a' };
        const ok = renameEntity(world, sel.type, sel.key, el.renameInput.value);
        if (ok) { el.renameInput.value = ''; syncSelectionBar(); update(); }
    }
    $('#btn-rename').addEventListener('click', doRename);
    el.renameInput.addEventListener('keydown', (e) => { if (e.key === 'Enter') doRename(); });
    $('#btn-oov').addEventListener('click', () => { randomizeOovCallsigns(world); syncSelectionBar(); update(); });

    // Direct manual Squad Command buttons (issues live order + records override for GPU training!)
    for (const btn of Array.from(document.querySelectorAll('#squad-orders button'))) {
        btn.addEventListener('click', () => {
            const sel = world.selection && world.selection.type === 'squad' ? world.selection.key : 'a';
            const ord = btn.dataset.ord;
            const anchorKey = ord === 'fall_back_lure' ? 'north_pass'
                : (ord === 'screen_convoy' ? 'iron_quarry' : (world.selectedSector || 'river_span'));
            applyVanguardOrder(world, {
                squad: squadNameOf(world, sel),
                order: ord,
                anchor: callsignOfSector(world, anchorKey),
            }, false);
            recordOverride(cog, {
                sector: world.selectedSector || 'river_span',
                event: 'ambush',
                posture: 'fortify',
                squadSlot: sel,
                order: ord,
                anchorSlot: anchorKey === 'north_pass' ? 'north' : (anchorKey === 'iron_quarry' ? 'quarry' : 'span'),
            });
            el.lessonSelect.value = 'recorded';
            el.lessonPreview.textContent = 'Ready to compile your map command: ' + squadNameOf(world, sel) + ' -> ' + (ORDER_NAMES[ord] || ord) + '!';
            update();
        });
    }

    // Contextual sector crisis triggers
    $('#btn-raid-span').addEventListener('click', () => { runDoctrineShowdown(camp, world, cog); update(); });
    $('#btn-sabotage').addEventListener('click', () => { triggerCrisis(world, 'sabotage_span'); stepCognitiveNow(cog); update(); });
    $('#btn-convoy-hit').addEventListener('click', () => { triggerCrisis(world, 'convoy_ambush'); stepCognitiveNow(cog); update(); });
    $('#btn-ambush').addEventListener('click', () => { triggerCrisis(world, 'ambush_north'); stepCognitiveNow(cog); update(); });
    $('#btn-starve').addEventListener('click', () => { triggerCrisis(world, 'starve_quarry'); stepCognitiveNow(cog); update(); });

    // Doctrine pills & GPU Training studio
    const docBtns = Array.from(document.querySelectorAll('#doctrine-bar button'));
    for (const b of docBtns) {
        b.addEventListener('click', () => {
            world.doctrine = b.dataset.doc;
            for (const o of docBtns) o.classList.toggle('active', o === b);
            update();
        });
    }
    el.lessonSelect.addEventListener('change', () => {
        el.lessonPreview.textContent = LESSON_PREVIEWS[el.lessonSelect.value] || LESSON_PREVIEWS.bridge_lure;
    });
    $('#btn-compile').addEventListener('click', () => {
        const choice = el.lessonSelect.value;
        el.lessonPreview.textContent = LESSON_PREVIEWS[choice] || LESSON_PREVIEWS.bridge_lure;
        el.plasticityStat.textContent = 'Training on GPU…';
        compileDoctrineOnGpu(cog, choice === 'recorded' ? cog.overrides : choice);
        update();
    });
    $('#btn-showdown').addEventListener('click', () => {
        runDoctrineShowdown(camp, world, cog);
        update();
    });

    function drawLossPlot() {
        if (!lossCtx || !el.lossCanvas) return;
        const w = el.lossCanvas.width, h = el.lossCanvas.height;
        lossCtx.fillStyle = '#09101a';
        lossCtx.fillRect(0, 0, w, h);
        const hist = cog.plasticity.lossHistory;
        if (!hist.length) {
            lossCtx.fillStyle = '#94a3b8';
            lossCtx.font = '10.5px monospace';
            lossCtx.fillText('Train Officer to plot GPU loss', 10, 32);
            return;
        }
        const mx = Math.max(1.0, ...hist);
        lossCtx.strokeStyle = '#34d399';
        lossCtx.lineWidth = 2;
        lossCtx.beginPath();
        for (let i = 0; i < hist.length; i++) {
            const x = 8 + (i / Math.max(1, hist.length - 1)) * (w - 16);
            const y = h - 8 - (hist[i] / mx) * (h - 20);
            if (i === 0) lossCtx.moveTo(x, y); else lossCtx.lineTo(x, y);
        }
        lossCtx.stroke();
        lossCtx.fillStyle = '#a7f3d0';
        lossCtx.font = '10px monospace';
        lossCtx.fillText('GPU loss ' + hist[0].toFixed(2) + ' -> ' + hist[hist.length - 1].toFixed(2), 8, 12);
    }

    function update() {
        syncSelectionBar();
        el.neuralBadge.textContent = cog.mode === 'neural' ? '6 GPU OFFICERS LIVE' : 'HEURISTIC FALLBACK';
        el.neuralBadge.className = cog.mode === 'neural' ? 'badge ok' : 'badge muted';

        if (globalThis.__host && typeof __host.memory === 'function') {
            try {
                const mem = __host.memory(false);
                if (mem && mem.tensorGpu) {
                    el.vramBadge.textContent = 'GPU ' + (mem.tensorGpu.usedBytes / (1024 * 1024)).toFixed(0) + ' MB';
                }
            } catch (_) {}
        }

        el.waveTitle.textContent = camp.bannerTitle;
        el.waveDetail.textContent = camp.bannerDetail;
        el.hudWaves.textContent = String(world.stats.wavesRepelled);
        el.hudVgHp.textContent = Math.round(world.squads[0].hp) + '%';
        el.hudConvoys.textContent = String(world.stats.convoysDelivered);
        el.hudHeals.textContent = String(cog.metrics.d3_critic.selfHeals);

        // 6-officer human-readable status cards
        for (const om of OFFICER_META) {
            const m = cog.metrics[om.key];
            const node = officerEls[om.key];
            const trained = om.key === 'd1_vanguard' && cog.plasticity.compiledCount > 0;
            node.nameSpan.textContent = om.title + (trained ? ' ★' : '');
            node.msSpan.textContent = m.calls > 0 ? (m.ms.toFixed(1) + ' ms') : 'ready';
            node.card.className = 'circuit-node' + (trained ? ' trained' : (m.calls > 0 && (om.key !== 'd0_gate' || (m.last && m.last.wake)) ? ' hot' : ''));
            if (om.key === 'd0_gate') {
                node.sub.textContent = m.wakes + ' crisis wakes · ' + m.suppressed + ' calm ticks filtered';
            } else if (om.key === 'd2_command') {
                node.sub.textContent = m.last ? ('Strategy: ' + m.last.posture + ' @ ' + m.last.focus) : om.sub;
            } else if (om.key === 'd1_quartermaster') {
                node.sub.textContent = m.last ? ('Sent ' + (m.last.ammo + m.last.fuel + m.last.steel) + 't -> ' + m.last.target + ' (Proof ✔)') : om.sub;
            } else if (om.key === 'd1_scorer') {
                node.sub.textContent = m.last ? ('Top move: ' + (ORDER_NAMES[m.last.order] || m.last.order) + ' (' + Math.round(m.last.prob * 100) + '%)') : om.sub;
            } else if (om.key === 'd1_vanguard') {
                node.sub.textContent = m.last ? (m.last.squad + ' -> ' + (ORDER_NAMES[m.last.order] || m.last.order)) : om.sub;
            } else if (om.key === 'd3_critic') {
                node.sub.textContent = m.selfHeals > 0 ? (m.selfHeals + ' ambush/fault(s) self-healed') : (m.last ? 'Outcome: ' + m.last.verdict : om.sub);
            }
        }

        // Before-vs-After Battle Survival Comparison
        const cmp = camp.comparison;
        if (cmp.baselineSurvival != null && cmp.trainedSurvival != null) {
            const gain = cmp.trainedSurvival - cmp.baselineSurvival;
            el.compareStrip.className = 'compare-strip win';
            el.compareStrip.textContent = 'Bridge Siege Survival: Baseline ' + cmp.baselineSurvival + '% -> Trained ' + cmp.trainedSurvival + '% (' + (gain >= 0 ? '+' : '') + gain + '%)';
        } else if (cmp.trainedSurvival != null) {
            el.compareStrip.className = 'compare-strip win';
            el.compareStrip.textContent = 'Trained Officer Bridge Survival: ' + cmp.trainedSurvival + '% HP (Ridge Crossfire)';
        } else if (cmp.baselineSurvival != null) {
            el.compareStrip.className = 'compare-strip';
            el.compareStrip.textContent = 'Baseline Survival: ' + cmp.baselineSurvival + '% HP — click Train Officer & Test Siege!';
        }

        // SMT Budget Proof
        const qmM = cog.metrics.d1_quartermaster;
        smtEvidence.set([
            { ok: qmM.smtFail === 0, label: '0 Illegal Depot Overspends (' + qmM.smtPass + ' proven)' },
            { ok: cog.lastSmtCheck.valid, label: 'Convoy Cap & Steel Floor Respected' },
            { ok: true, label: 'Calm Ticks Filtered: ' + cog.metrics.d0_gate.suppressed },
        ]);
        el.smtDetail.textContent = cog.lastSmtCheck.summary;

        // Ranked Maneuver Preference Bars
        el.scoreBars.innerHTML = '';
        const top = cog.lastScores.slice(0, 4);
        if (!top.length) {
            el.scoreBars.innerHTML = '<div class="smt-detail">Waiting for Wave 1 crisis…</div>';
        }
        for (let i = 0; i < top.length; i++) {
            const sc = top[i];
            const row = document.createElement('div');
            row.className = 'score-row';
            const lbl = document.createElement('div');
            lbl.className = 'score-label';
            lbl.innerHTML = '<span>' + sc.squad + ' · ' + (ORDER_NAMES[sc.order] || sc.order) + '</span><span>' + Math.round(sc.prob * 100) + '%</span>';
            const track = document.createElement('div');
            track.className = 'score-track';
            const fill = document.createElement('div');
            fill.className = 'score-fill' + (i === 0 ? ' best' : '');
            fill.style.width = Math.max(5, Math.min(100, Math.round(sc.prob * 100))) + '%';
            track.appendChild(fill);
            row.appendChild(lbl);
            row.appendChild(track);
            el.scoreBars.appendChild(row);
        }

        if (cog.plasticity.compiledCount > 0) {
            el.plasticityStat.textContent = '★ ' + cog.plasticity.activeLesson + ' (' + (cog.plasticity.lastTrainMs / 1000).toFixed(1) + 's)';
        } else if (cog.overrides.length > 0) {
            el.plasticityStat.textContent = cog.overrides.length + ' map override(s) ready to train';
        }
        drawLossPlot();

        // Radio log
        el.chronicle.innerHTML = '';
        for (const item of world.chronicle.slice(0, 12)) {
            const div = document.createElement('div');
            div.className = 'log-item ' + item.tone;
            div.innerHTML = '<span class="log-tag">[' + item.tag + ']</span>' + item.msg;
            el.chronicle.appendChild(div);
        }

        el.status.textContent = 'Doctrine: ' + world.doctrine + ' · Bridge: ' + world.names.span + ' (' + Math.round(world.spanPct) + '%)';
        el.stats.textContent = 'Depot ' + Math.round(world.depotPool) + 't · Raiders ' + world.raiders.length + ' · Repelled ' + world.stats.raidersRepelled;
    }

    return { update, selectEntity };
}
