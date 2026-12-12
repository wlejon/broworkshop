// tests/test_main.js — End-to-end headless validation for games/runesiege:
//   1. Part-Graph -> flat JS (Brass MIR) compilation, Brass SMT budget
//      validation/repair, `bro.prove` mitigation certificate, and Sub-Part Contracts.
//   2. Direct-Part `LMReflexModel` + `LMReflexTrainer` GPU training, OOV custom
//      tag pointer-copy, mid-generation SMT stream masking, online DAgger
//      teaching, and Citadel Quartermaster `scoreCandidates`.
//   3. Live 3D PvE MOBA Siege Dungeon gameplay on `bro.ai.game` (`AIWorld` + ORCA),
//      mid-match Forge hot-rewiring, and `bro.eye.audit()` on HUD + Forge drawer.

import { check, eq, frames, press, clickOn, test, shot, done } from '/lib/kit/test.js';

frames(12);

const G = window.__runesiege;
check(G && G.parts && G.compiler, '__runesiege hook exposed');

test('Part compiler emits verified flat JS / Brass-MIR functions & proves mitigation safety', () => {
    const { STARTER_BUILDS, cloneBuild, compileSubPartContract } = G.parts;
    const { compileCharacterBuild, buildSlotSmtRecord, repairSlotWithSmt } = G.compiler;

    for (const key of Object.keys(STARTER_BUILDS)) {
        const b = cloneBuild(STARTER_BUILDS[key]);
        const comp = compileCharacterBuild(b, 1);
        check(comp.allValid === true, key + ' starter build passes Brass SMT budget: ' + JSON.stringify(comp.slotReports));
        check(comp.totalPower <= comp.reactorCap, key + ' within reactorCap');
        check(comp.proof && comp.proof.proven === true, key + ' mitigation formula proven');
        check(comp.source.includes('function exec_0'), key + ' emits inlined JS functions');
    }

    // Intentionally overload a slot and prove Brass SMT catches and repairs it
    const b = cloneBuild(STARTER_BUILDS.cinder_vanguard);
    const comp0 = compileCharacterBuild(b, 1);
    const overloaded = Object.assign({}, b.slots[1], {
        carrier: 'auto_turret',
        modifier: 'fork_echo',
        effector: 'eff_true_rupture',
        secondary: 'eff_detonate_tag',
        powerScalePct: 145,
        cdDs: 10,
        manaCost: 2,
    });
    const otherPwr = comp0.totalPower - comp0.contracts[1].powerDraw;
    const badCheck = buildSlotSmtRecord(overloaded, comp0.stats, otherPwr);
    check(badCheck.valid === false, 'overloaded assembly rejected by SMT invariant');

    const fixed = repairSlotWithSmt(overloaded, comp0.stats, otherPwr);
    check(fixed.changed === true && fixed.smtSolved === true, 'SMT repair found feasible knob assignment');
    const goodCheck = buildSlotSmtRecord(fixed.repaired, comp0.stats, otherPwr);
    check(goodCheck.valid === true, 'repaired assembly passes Brass SMT validator');

    // Hierarchical closure: collapse slot into a reusable Composite Part Contract
    const contract = compileSubPartContract(fixed.repaired, 'VoidForkPylon');
    eq(contract.kind, 'contract', 'sub-assembly reduces to contract');
    check(contract.powerDraw > 10 && contract.ports.length === 2, 'contract carries typed ports and power budget');
});

test('LMReflexModel trains directly on Parts, copies OOV tags, and masks knobs via Brass SMT', () => {
    const rf = G.getReflexForge();
    rf.ensureInitialized();
    const m0 = rf.trainOnPartCorpus(14);
    if (m0.available) {
        check(m0.trainedSteps >= 20, 'ReflexTrainer ran GPU steps: ' + m0.trainedSteps);
        check(m0.lossDropPct > 35, 'ReflexTrainer loss dropped >35%: ' + m0.lossDropPct + '%');
    }

    // Test strictly unseen OOV custom tag + tight live SMT budget ceiling (maxPwr=96, maxRad=34)
    const unseenTag = 'OnyxRupture';
    const synth = rf.synthesizePartSlot(
        'lob siege mortar pull enemies and burst tag',
        unseenTag,
        { maxPwr: 96, maxRad: 34 }
    );
    check(synth && synth.ok === true, 'synthesizePartSlot succeeded');
    eq(synth.spec.tag, unseenTag, 'bound open-vocab custom tag');
    eq(synth.spec.carrier, 'arc_mortar', 'Reflex scoreCandidates selected arc_mortar Part');
    check(synth.spec.powerScalePct >= 75 && synth.spec.powerScalePct <= 96,
        'SMT stream masker enforced powerScalePct <= 96, got ' + synth.spec.powerScalePct);
    check(synth.spec.radiusDm >= 14 && synth.spec.radiusDm <= 34,
        'SMT stream masker enforced radiusDm <= 34, got ' + synth.spec.radiusDm);

    // Online DAgger teaching of a custom player combo + recall check
    const customCombo = {
        carrier: 'phase_dash',
        modifier: 'fork_echo',
        effector: 'eff_true_rupture',
        secondary: 'eff_chrono_refund',
        tag: 'ZephyrHex',
        powerScalePct: 105,
        radiusDm: 30,
    };
    const mTeach = rf.teachCustomPartAssembly('zephyr echo dash void reset', customCombo);
    if (mTeach.available) {
        check(mTeach.trainedSteps > m0.trainedSteps, 'online DAgger incremented GPU step count');
        const recalled = rf.synthesizePartSlot('zephyr echo dash void reset', 'ZephyrHex', { maxPwr: 115, maxRad: 45 });
        eq(recalled.spec.carrier, 'phase_dash', 'online DAgger recalled newly taught Part combo');
        eq(recalled.spec.modifier, 'fork_echo', 'online DAgger recalled newly taught modifier');
    }

    // Citadel Wave Quartermaster respects strict SMT threatBudget
    const wave = rf.selectCitadelWave(21, 'kinetic_spam');
    check(wave && wave.threatCost <= 21, 'Citadel Quartermaster obeyed threatBudget <= 21: ' + JSON.stringify(wave));
});

test('boots on title screen and launches 3D PvE MOBA Siege Dungeon', () => {
    eq(G.screen, 'title', 'starts on title screen');
    clickOn('[data-action="play-vanguard"]');
    frames(16);
    eq(G.screen, 'playing', 'entered live MOBA dungeon');

    const sim = G.getSim();
    check(!!sim && !!sim.state.hero, 'dungeon simulation & hero initialized');
    check(sim.state.compiled.allValid === true, 'hero Part graph compiled & SMT-valid');
});

test('lanes spawn waves, hero casts Q/W/E/R Part assemblies, and imprints/detonates custom tags', () => {
    const sim = G.getSim();
    // Advance simulation until Wave 1 spawns and marches into lane
    for (let i = 0; i < 90; i++) sim.step(1 / 30);
    frames(6);

    const enemies = sim.state.entityList.filter((e) => e.alive && e.teamId === 1 && e.role === 'minion');
    check(enemies.length >= 4, 'Citadel wave minions spawned on lanes: ' + enemies.length);

    // Move hero near North Jungle Rune Guardian and cast Q, E, W, R
    const boss = sim.state.entityList.find((e) => e.alive && e.role === 'boss');
    check(!!boss, 'Jungle Rune Guardian present');
    const hpBefore = boss.hp;

    sim.commandHeroMove(boss.x - 2.2, boss.z, boss.id);
    for (let i = 0; i < 75; i++) sim.step(1 / 30);

    const cQ = sim.castActiveSlot(0, boss.x, boss.z);
    const cW = sim.castActiveSlot(1, boss.x, boss.z);
    const cE = sim.castActiveSlot(2, boss.x, boss.z);
    check(cQ.ok && cW.ok && cE.ok, 'Q, W, E Part assemblies fired cleanly');

    for (let i = 0; i < 45; i++) sim.step(1 / 30);
    check(boss.hp < hpBefore, 'compiled Part carriers & effectors dealt mitigated damage to Guardian');

    const cR = sim.castActiveSlot(3, boss.x, boss.z);
    check(cR.ok, 'Ultimate R slot fired');
    for (let i = 0; i < 20; i++) sim.step(1 / 30);
    frames(6);
    shot('moba_lane_combat');
});

test('in-game HUD passes bro.eye.audit with zero errors', () => {
    frames(6);
    if (typeof bro !== 'undefined' && bro.eye && typeof bro.eye.audit === 'function') {
        const rep = bro.eye.audit();
        if (!rep || !rep.ok) {
            const errs = (rep && rep.issues ? rep.issues : []).filter((i) => i.severity === 'error');
            throw new Error('HUD eye audit failed: ' + JSON.stringify(errs));
        }
    }
});

test('Live Character Part Forge opens mid-match, hot-rewires Parts via Reflex, and passes bro.eye.audit', () => {
    clickOn('#btn-toggle-forge');
    frames(8);
    const forgeUI = G.getForgeUI();
    check(forgeUI.isOpen === true, 'Live Part Forge drawer opened mid-match');

    // Trigger live Reflex direct-Part synthesis chip onto Slot Q
    clickOn('[data-reflex-chip="deploy sentinel turret true damage armor piercer"]');
    frames(8);

    const sim = G.getSim();
    eq(sim.state.build.slots[0].carrier, 'auto_turret', 'Slot Q hot-rewired to Autonomous Sentinel Pylon');
    check(sim.state.compiled.allValid === true, 'hot-rewired character remains Brass-SMT valid');

    // Cast the newly forged Turret Part assembly right onto the battlefield!
    sim.state.hero.slotCds[0] = 0;
    sim.state.hero.mana = sim.state.hero.maxMana;
    const castTurret = sim.castActiveSlot(0, sim.state.hero.x + 2.0, sim.state.hero.z);
    check(castTurret.ok === true && sim.state.turrets.length >= 1, 'newly compiled Sentinel Turret deployed live in 3D arena');
    frames(8);
    shot('live_part_forge');

    if (typeof bro !== 'undefined' && bro.eye && typeof bro.eye.audit === 'function') {
        const rep = bro.eye.audit();
        if (!rep || !rep.ok) {
            const errs = (rep && rep.issues ? rep.issues : []).filter((i) => i.severity === 'error');
            throw new Error('Forge drawer eye audit failed: ' + JSON.stringify(errs));
        }
    }

    // Close drawer, test pause & resume
    clickOn('#btn-close-forge');
    frames(4);
    check(forgeUI.isOpen === false, 'Forge drawer closed');

    press('Escape');
    frames(4);
    eq(G.screen, 'pause', 'paused cleanly');
    press('Enter');
    frames(4);
    eq(G.screen, 'playing', 'resumed cleanly');
});

done('runesiege');
