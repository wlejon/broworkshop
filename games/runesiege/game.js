// game.js — Arcade 3D Plugin for RuneSiege.
//
// Bridges player controls (WASD / Mouse Left-Click Move+Attack / QWER Cast /
// F Live Part Forge), the 3D Vulkan MOBA stage (`scene_view.js`), the direct-Part
// `LMReflexModel` + `LMReflexTrainer` (`reflex_forge.js`), and the PvE Siege
// Dungeon simulation (`sim.js`).

import { statsBlock, newBest } from '/lib/arcade/scores.js';
import { createDungeonSim, TEAM_ALLY } from '/app/sim.js';
import { createDungeonSceneView } from '/app/scene_view.js';
import { createReflexPartForge } from '/app/reflex_forge.js';
import { createForgeUI } from '/app/ui_forge.js';

const CUES = {
    cast: [[540, 45], [760, 60]],
    proc: [[680, 35]],
    compile: [[440, 40], [660, 45], [880, 70]],
    level: [[523, 55], [659, 55], [784, 90]],
    relic: [[587, 60], [784, 60], [1046, 110]],
    tower: [[320, 80], [480, 110]],
    hurt: [[190, 75]],
    win: [[523, 70], [659, 70], [784, 70], [1046, 140]],
    lose: [[320, 90], [240, 130]],
};

let sceneView = null;
let reflexForge = null;
let forgeUI = null;
let shellApi = null;
let activeRun = null;
let chosenPreset = 'cinder_vanguard';
let pointerWired = false;
const cursorClient = { x: 680, y: 420, hasMoved: false };

function setMatchChromeVisible(visible) {
    for (const id of ['wave-strip', 'skill-bar']) {
        const el = document.getElementById(id);
        if (el) {
            el.hidden = !visible;
            el.style.display = visible ? '' : 'none';
        }
    }
    const drawer = document.getElementById('forge-drawer');
    if (!visible && drawer) {
        drawer.hidden = true;
        drawer.style.display = 'none';
    }
    if (!visible && forgeUI) forgeUI.setOpen(false);
}

function ensurePlumbing() {
    if (!reflexForge) {
        reflexForge = createReflexPartForge();
    }
    if (!sceneView) {
        sceneView = createDungeonSceneView();
    }
    if (!forgeUI) {
        forgeUI = createForgeUI({
            getReflexMetrics: () => reflexForge.getMetrics(),
            onSwitchPreset(presetId) {
                if (!activeRun) return;
                activeRun.sim.switchPresetBuild(presetId);
                shellApi.play('compile');
                forgeUI.showToast(`Loaded & JIT-compiled blueprint: ${presetId}`);
                forgeUI.renderForge(activeRun.sim, reflexForge.getMetrics());
            },
            onChangeChassisCore(chassisId, coreId) {
                if (!activeRun) return;
                if (chassisId) activeRun.sim.state.build.chassis = chassisId;
                if (coreId) activeRun.sim.state.build.core = coreId;
                activeRun.sim.repairAllSlotsWithSmt();
                shellApi.play('compile');
                forgeUI.showToast('Recompiled Chassis & Core to Brass MIR');
                forgeUI.renderForge(activeRun.sim, reflexForge.getMetrics());
            },
            onUpgradeAttr(attr) {
                if (!activeRun) return;
                if (activeRun.sim.upgradeAttribute(attr)) {
                    shellApi.play('level');
                    forgeUI.showToast(`Upgraded ${attr.toUpperCase()} (+3)`);
                } else {
                    forgeUI.showToast('Need 45 Essence for attribute upgrade');
                }
                forgeUI.renderForge(activeRun.sim, reflexForge.getMetrics());
            },
            onEditSlot(slotIdx, patch) {
                if (!activeRun) return;
                activeRun.sim.updateSlotSpec(slotIdx, patch, false);
                shellApi.play('compile');
                forgeUI.renderForge(activeRun.sim, reflexForge.getMetrics());
            },
            onSmtRepair() {
                if (!activeRun) return;
                const comp = activeRun.sim.repairAllSlotsWithSmt();
                shellApi.play('compile');
                forgeUI.showToast(`Brass SMT repaired budget (${comp.totalPower}/${comp.reactorCap} MW)`);
                forgeUI.renderForge(activeRun.sim, reflexForge.getMetrics());
            },
            onSaveContract(slotIdx) {
                if (!activeRun) return;
                const c = activeRun.sim.saveSlotAsCompositeContract(slotIdx);
                if (c) {
                    shellApi.play('compile');
                    forgeUI.showToast(`Saved Sub-Part Contract: ${c.label}`);
                    forgeUI.renderForge(activeRun.sim, reflexForge.getMetrics());
                }
            },
            onApplySavedContract(slotIdx, contract) {
                if (!activeRun || !contract) return;
                const keepTrig = activeRun.sim.state.build.slots[slotIdx].trigger;
                const patch = Object.assign({}, contract.spec, { trigger: keepTrig });
                activeRun.sim.updateSlotSpec(slotIdx, patch, true);
                shellApi.play('compile');
                forgeUI.showToast(`Stamped Contract "${contract.label}" onto Slot ${slotIdx + 1}`);
                forgeUI.renderForge(activeRun.sim, reflexForge.getMetrics());
            },
            onSocketRelic(relicId, slotIdx) {
                if (!activeRun) return;
                activeRun.sim.applyRelicDropToSlot(relicId, slotIdx);
                shellApi.play('relic');
                forgeUI.showToast(`Socketed Relic Assembly into Slot ${slotIdx + 1}`);
                forgeUI.renderForge(activeRun.sim, reflexForge.getMetrics());
            },
            onReflexSynthesize(slotIdx, intentText, tagText) {
                if (!activeRun) return;
                const st = activeRun.sim.state;
                const maxPwr = st.compiled.stats.fluxMax >= 38 ? 125 : 110;
                const res = reflexForge.synthesizePartSlot(intentText, tagText, { maxPwr, maxRad: 66 });
                activeRun.sim.updateSlotSpec(slotIdx, res.spec, true);
                shellApi.play('compile');
                forgeUI.showToast(`Reflex synthesized Parts (${res.decodeMs}ms · tag [${res.spec.tag}])`);
                forgeUI.renderForge(activeRun.sim, reflexForge.getMetrics());
            },
            onReflexTeach(slotIdx, intentText) {
                if (!activeRun) return;
                const slot = activeRun.sim.state.build.slots[slotIdx];
                const m = reflexForge.teachCustomPartAssembly(intentText || slot.name, slot);
                shellApi.play('level');
                forgeUI.showToast(`Online DAgger synced to GPU (${m.trainedSteps} steps)`);
                forgeUI.renderForge(activeRun.sim, m);
            },
            onReflexTrain() {
                const m = reflexForge.trainOnPartCorpus(12);
                shellApi.play('compile');
                forgeUI.showToast(`Reflex trained +12 GPU steps (loss -${m.lossDropPct}%)`);
                if (activeRun) forgeUI.renderForge(activeRun.sim, m);
            },
            onCastSlot(slotIdx) {
                triggerCastAtCursor(slotIdx);
            },
        });
    }

    if (!pointerWired && sceneView) {
        pointerWired = true;
        const canvas = sceneView.stage.canvas;
        canvas.addEventListener('mousemove', (e) => {
            cursorClient.x = e.clientX;
            cursorClient.y = e.clientY;
            cursorClient.hasMoved = true;
        });
        sceneView.stage.onTap((p) => {
            if (!activeRun || !shellApi || shellApi.getScreen() !== 'playing') return;
            const wp = sceneView.worldPointAtCursor(p.clientX, p.clientY);
            if (!wp) return;
            // Check if player tapped near an enemy/boss/tower to focus-attack it
            let focusId = 0;
            let bestD = 1.8;
            for (const e of activeRun.sim.state.entityList) {
                if (!e.alive || e.teamId === TEAM_ALLY) continue;
                const d = Math.hypot(e.x - wp.x, e.z - wp.z) - e.radius;
                if (d < bestD) {
                    bestD = d;
                    focusId = e.id;
                }
            }
            sceneView.setCameraFollow(true);
            activeRun.sim.commandHeroMove(wp.x, wp.z, focusId);
        }, { button: 0 });
    }
}

function triggerCastAtCursor(slotIdx) {
    if (!activeRun || !sceneView) return null;
    let aimX = null;
    let aimZ = null;
    if (cursorClient.hasMoved) {
        const wp = sceneView.worldPointAtCursor(cursorClient.x, cursorClient.y);
        if (wp) {
            aimX = wp.x;
            aimZ = wp.z;
        }
    }
    const res = activeRun.sim.castActiveSlot(slotIdx, aimX, aimZ);
    if (!res.ok && forgeUI) {
        if (res.reason === 'mana') forgeUI.showToast('Insufficient Mana for assembly');
        else if (res.reason === 'smt_fault') forgeUI.showToast('Slot overloaded — click SMT Repair Budget');
    }
    return res;
}

export const game = {
    id: 'runesiege',
    clearColor: '#070c14',

    actions: [
        { name: 'castQ', label: 'Cast Slot Q', defaults: ['q'] },
        { name: 'castW', label: 'Cast Slot W', defaults: ['w'] },
        { name: 'castE', label: 'Cast Slot E', defaults: ['e'] },
        { name: 'castR', label: 'Cast Slot R', defaults: ['r'] },
        { name: 'moveN', label: 'Move North', defaults: ['ArrowUp'] },
        { name: 'moveS', label: 'Move South', defaults: ['ArrowDown'] },
        { name: 'moveW', label: 'Move West', defaults: ['ArrowLeft'] },
        { name: 'moveE', label: 'Move East', defaults: ['ArrowRight'] },
        { name: 'forge', label: 'Toggle Part Forge', defaults: ['f', 'Tab'] },
        { name: 'snapCam', label: 'Center Camera', defaults: [' '] },
    ],

    init(api) {
        shellApi = api;
        setMatchChromeVisible(false);
    },

    create(api) {
        shellApi = api;
        ensurePlumbing();
        if (activeRun && activeRun.sim) activeRun.sim.dispose();

        reflexForge.ensureInitialized();
        sceneView.buildStaticArena();
        const sim = createDungeonSim({
            presetId: chosenPreset,
            reflexForge,
        });

        const run = {
            score: 0,
            sim,
            uiTickAcc: 0.25,
        };
        activeRun = run;
        setMatchChromeVisible(true);
        sceneView.sync(sim.state);
        forgeUI.renderForge(sim, reflexForge.getMetrics());
        return run;
    },

    update(run, dt, input) {
        activeRun = run;
        const sim = run.sim;
        const dtSec = Math.min(0.05, Math.max(0, dt / 1000));

        if (input.pressed('forge')) {
            forgeUI.setOpen(!forgeUI.isOpen);
            forgeUI.renderForge(sim, reflexForge.getMetrics());
        }
        if (input.pressed('snapCam')) {
            sceneView.setCameraFollow(true);
        }

        // Direct directional movement (Arrows) alongside Left-Click pathing
        const mx = (input.down('moveE') ? 1 : 0) - (input.down('moveW') ? 1 : 0);
        const mz = (input.down('moveS') ? 1 : 0) - (input.down('moveN') ? 1 : 0);
        if (mx !== 0 || mz !== 0) {
            sceneView.setCameraFollow(true);
            sim.stepHeroDirectMove(mx, mz, dtSec);
        }

        if (input.pressed('castQ')) triggerCastAtCursor(0);
        if (input.pressed('castW')) triggerCastAtCursor(1);
        if (input.pressed('castE')) triggerCastAtCursor(2);
        if (input.pressed('castR')) triggerCastAtCursor(3);

        sim.step(dtSec);

        // Compute live score from kills, towers, bosses, and level progression
        const st = sim.state;
        run.score = st.kills * 25 + st.towerKills * 350 + st.bossKills * 250 + (st.hero.level - 1) * 100 + (st.won ? 1500 : 0);

        for (const ev of sim.drainEvents()) {
            if (ev.type === 'cast') shellApi.play('cast');
            else if (ev.type === 'level_up') {
                shellApi.play('level');
                forgeUI.showToast(`Level ${ev.level}! Reactor Cap & Attributes Expanded`);
            } else if (ev.type === 'boss_relic') {
                shellApi.play('relic');
                forgeUI.showToast(`Guardian Slain! Unlocked ${ev.title} (+${ev.reactorGain} MW)`);
            } else if (ev.type === 'tower_destroyed') {
                shellApi.play('tower');
                forgeUI.showToast(`${ev.label} Shattered! (+6 MW Reactor Cap)`);
            } else if (ev.type === 'hero_down') {
                shellApi.play('hurt');
                forgeUI.showToast('Chassis Down — Reconstructing at Allied Sanctuary...');
            } else if (ev.type === 'wave_spawn') {
                forgeUI.showToast(ev.banner);
            }
        }

        sceneView.sync(st);

        run.uiTickAcc += dtSec;
        if (run.uiTickAcc >= 0.15) {
            run.uiTickAcc = 0;
            forgeUI.renderForge(sim, reflexForge.getMetrics());
        }

        if (st.over) {
            shellApi.play(st.won ? 'win' : 'lose');
            setMatchChromeVisible(false);
            return { status: 'gameover' };
        }
    },

    draw() {
        if (sceneView) sceneView.stage.applyCamera();
    },

    hud(run) {
        if (!run || !run.sim) {
            return { score: '0', essence: '0', wave: '0', citadel: '100%', reactor: 'SMT OK' };
        }
        const st = run.sim.state;
        const cit = st.entities.get(st.citadelId);
        const citPct = cit && cit.alive ? Math.ceil((cit.hp / Math.max(1, cit.maxHp)) * 100) + '%' : '0%';
        const comp = st.compiled;
        return {
            score: String(run.score),
            essence: String(st.essence),
            wave: 'W' + st.wave,
            citadel: citPct,
            reactor: comp ? `${comp.totalPower}/${comp.reactorCap}MW` : 'OK',
        };
    },

    gameOverText(run) {
        const st = run.sim.state;
        const heading = document.getElementById('gameover-heading');
        if (heading) heading.textContent = st.won ? 'CITADEL SHATTERED — VICTORY' : 'SANCTUARY FALLEN';
        return statsBlock([
            ['Outcome', st.won ? 'Dungeon Cleared' : 'Defeated'],
            ['Character', `${st.build.name} (Lv.${st.hero.level})`],
            ['Waves', String(st.wave)],
            ['Units Slain', String(st.kills)],
            ['Bastions & Bosses', `${st.towerKills} Towers · ${st.bossKills} Guardians`],
            ['Reactor Load', `${st.compiled.totalPower} / ${st.compiled.reactorCap} MW`],
            ['Score', String(run.score) + newBest(run)],
        ]);
    },

    onEnterScreen(name) {
        setMatchChromeVisible(name === 'playing');
    },

    onMenuAction(action) {
        if (action === 'play-vanguard') {
            chosenPreset = 'cinder_vanguard';
            return { startRun: true, switchTo: 'playing' };
        }
        if (action === 'play-strider') {
            chosenPreset = 'soulbrand_strider';
            return { startRun: true, switchTo: 'playing' };
        }
        if (action === 'play-artificer') {
            chosenPreset = 'chrono_artificer';
            return { startRun: true, switchTo: 'playing' };
        }
    },

    cue(name, audio) {
        const seq = CUES[name];
        if (seq) audio.sequence(seq);
    },
};

export function getRuneSiegeHooks() {
    return {
        getSim: () => (activeRun ? activeRun.sim : null),
        getReflexForge: () => {
            ensurePlumbing();
            return reflexForge;
        },
        getForgeUI: () => {
            ensurePlumbing();
            return forgeUI;
        },
        getSceneView: () => sceneView,
    };
}
