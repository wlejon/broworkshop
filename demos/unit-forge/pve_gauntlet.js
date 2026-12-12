// pve_gauntlet.js — 4-Stage PvE MOBA Dungeon Gauntlet encounters over arena_sim.js.

import { compileMachine } from './machine_compile.js';
import { createArenaSession } from './arena_sim.js';

function buildPveEncounters() {
    const swarmer = compileMachine({
        id: 'pve_swarmer', name: 'Hive Swarmer',
        chassis: 'stalker_chassis', locomotion: 'strider_legs', core: 'flux_dynamo',
        weapon: 'grav_hammer', secondary: 'overdrive_surge', doctrine: 'brawl',
        attrs: { might: 4, alacrity: 6, fortitude: 2, focus: 4, entropy: 4 },
        slots: [
            { trigger: 'on_hit', carrier: 'bolt', gate: 'always', effector: 'apply_tag', tag: 'venom' },
            { trigger: 'on_hit', carrier: 'self_pulse', gate: 'stacks_ge_3', effector: 'burst_dmg', tag: 'venom' },
            { trigger: 'on_low_hp', carrier: 'self_pulse', gate: 'self_below_50', effector: 'knockback', tag: 'venom' },
        ],
    }, 0.28);

    const bulwark = compileMachine({
        id: 'pve_bulwark', name: 'Dungeon Bulwark',
        chassis: 'bastion_hull', locomotion: 'treads', core: 'kinetic_flywheel',
        weapon: 'scatter_flak', secondary: 'aegis_dome', doctrine: 'brawl',
        attrs: { might: 4, alacrity: 2, fortitude: 9, focus: 3, entropy: 2 },
        slots: [
            { trigger: 'on_damage_taken', carrier: 'self_pulse', gate: 'in_melee_range', effector: 'burst_dmg', tag: 'shrapnel' },
            { trigger: 'on_block', carrier: 'cone_wave', gate: 'always', effector: 'slow_chill', tag: 'shrapnel' },
            { trigger: 'on_low_hp', carrier: 'self_pulse', gate: 'self_below_50', effector: 'shield_barrier', tag: 'shrapnel' },
        ],
    }, 0.44);

    const sniper = compileMachine({
        id: 'pve_sniper', name: 'Citadel Marksman',
        chassis: 'skirmisher_rig', locomotion: 'hover_gyros', core: 'cryo_sink',
        weapon: 'rail_lance', secondary: 'blink_step', doctrine: 'kite',
        attrs: { might: 6, alacrity: 5, fortitude: 2, focus: 4, entropy: 3 },
        slots: [
            { trigger: 'on_hit', carrier: 'bolt', gate: 'at_long_range', effector: 'apply_tag', tag: 'breach' },
            { trigger: 'on_crit', carrier: 'pierce_beam', gate: 'target_has_tag', effector: 'burst_dmg', tag: 'breach' },
            { trigger: 'on_damage_taken', carrier: 'self_pulse', gate: 'in_melee_range', effector: 'knockback', tag: 'breach' },
        ],
    }, 0.42);

    const boss = compileMachine({
        id: 'pve_warden_boss', name: 'Citadel Warden Boss',
        chassis: 'warden_tower', locomotion: 'treads', core: 'thermal_reactor',
        weapon: 'plasma_mortar', secondary: 'aegis_dome', doctrine: 'control',
        attrs: { might: 6, alacrity: 3, fortitude: 6, focus: 3, entropy: 2 },
        slots: [
            { trigger: 'on_hit', carrier: 'ground_zone', gate: 'always', effector: 'dot_burn', tag: 'scorch' },
            { trigger: 'periodic_2s', carrier: 'chain_arc', gate: 'target_has_tag', effector: 'detonate_tag', tag: 'scorch' },
            { trigger: 'on_overheat_vent', carrier: 'self_pulse', gate: 'always', effector: 'shield_barrier', tag: 'scorch' },
        ],
    }, 0.92);

    return [
        { name: 'Swarm Wave (4x)', enemies: [swarmer, swarmer, swarmer, swarmer] },
        { name: 'Bulwark Pair (2x)', enemies: [bulwark, bulwark] },
        { name: 'Crossfire Snipers (2x)', enemies: [sniper, sniper] },
        { name: 'Citadel Warden Boss', enemies: [boss] },
    ];
}

let _pveEncounters = null;

export function runPveGauntlet(compUnit, seed = 404) {
    if (!_pveEncounters) _pveEncounters = buildPveEncounters();
    let stagesCleared = 0;
    const stageResults = [];
    for (let i = 0; i < _pveEncounters.length; i++) {
        const enc = _pveEncounters[i];
        const sess = createArenaSession([compUnit], enc.enemies, {
            seed: seed + i * 31,
            maxDurationSec: 45.0,
            recordFx: false,
        });
        while (!sess.step(1 / 60)) { /* step */ }
        const sum = sess.getSummary();
        sess.destroy();
        const cleared = sum.winner === 0;
        if (cleared) stagesCleared++;
        stageResults.push({ stage: enc.name, cleared, durationSec: sum.durationSec, hpRatio: sum.hpRatioA });
    }
    return {
        stagesCleared,
        totalStages: _pveEncounters.length,
        clearRate: stagesCleared / Math.max(1, _pveEncounters.length),
        stageResults,
    };
}
