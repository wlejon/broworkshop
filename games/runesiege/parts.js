// parts.js — Typed Compositional RPG Character Parts & Hierarchical Contracts.
//
// There is no text DSL in the middle: a character is an assembly of Parts
// wired across typed port domains:
//   'mnt'    Chassis <-> Core structural & reactor power bus
//   'trig'   Causal event pulse ({ casterId, targetId, x, z, dirX, dirZ, gen })
//   'locus'  Spatial carrier impact/tick locus in the 3D MOBA arena
//   'sig'    Scalar multiplier / conditional gate signal
//   'flow'   Resource draw / generation / cooldown modulation
//
// Any wired slot assembly also reduces to a reusable Composite Part Contract
// (`compileSubPartContract`) with the same port/budget shape as a primitive.

export const MAX_PROC_GEN = 4;

export const CHASSIS_PARTS = {
    ironclad_frame: {
        id: 'ironclad_frame',
        label: 'Ironclad Vanguard Frame',
        role: 'Frontline Siege Chassis',
        hp: 760,
        armor: 28,
        magicResist: 20,
        moveSpeed: 5.4,
        attackRange: 3.1,
        attacksPerSec: 1.15,
        baseAttackDmg: 34,
        reactorCap: 168,
        might: 24,
        mind: 12,
        vitality: 26,
        haste: 10,
        tint: [0.26, 0.76, 0.96],
    },
    strider_rig: {
        id: 'strider_rig',
        label: 'Zephyr Strider Rig',
        role: 'Skirmisher & Kinetic Duelist',
        hp: 580,
        armor: 15,
        magicResist: 16,
        moveSpeed: 6.7,
        attackRange: 6.8,
        attacksPerSec: 1.55,
        baseAttackDmg: 29,
        reactorCap: 174,
        might: 22,
        mind: 18,
        vitality: 15,
        haste: 22,
        tint: [0.32, 0.95, 0.68],
    },
    arcanist_mantle: {
        id: 'arcanist_mantle',
        label: 'Aetherweaver Mantle',
        role: 'High-Reactor Artillery Frame',
        hp: 520,
        armor: 11,
        magicResist: 26,
        moveSpeed: 5.8,
        attackRange: 8.4,
        attacksPerSec: 1.2,
        baseAttackDmg: 22,
        reactorCap: 188,
        might: 10,
        mind: 30,
        vitality: 14,
        haste: 18,
        tint: [0.76, 0.48, 1.0],
    },
};

export const CORE_PARTS = {
    aether_well: {
        id: 'aether_well',
        label: 'Harmonic Aether Well',
        maxMana: 260,
        manaRegen: 16,
        onHitMana: 4,
        fluxMax: 34,
        spellAmpPct: 12,
        cdrPct: 10,
        note: 'High sustained reservoir and steady cooldown flow.',
    },
    thermal_furnace: {
        id: 'thermal_furnace',
        label: 'Overclock Furnace Core',
        maxMana: 190,
        manaRegen: 12,
        onHitMana: 7,
        fluxMax: 42,
        spellAmpPct: 24,
        cdrPct: 5,
        note: 'High peak flux budget for heavy multi-stage combos.',
    },
    kinetic_capacitor: {
        id: 'kinetic_capacitor',
        label: 'Kinetic Dynamo Core',
        maxMana: 170,
        manaRegen: 10,
        onHitMana: 13,
        fluxMax: 36,
        spellAmpPct: 10,
        cdrPct: 18,
        note: 'Basic attacks rapidly recharge energy and cycle triggers.',
    },
};

// Trigger / Sensor Parts: domain out = 'trig'
export const TRIGGER_PARTS = {
    cast_active: {
        id: 'cast_active',
        label: 'Active Command Trigger',
        portOut: 'trig',
        isActive: true,
        powerDraw: 2,
        minCdDs: 12,
        note: 'Fires when the player activates this slot (Q/W/E/R).',
    },
    on_basic_hit: {
        id: 'on_basic_hit',
        label: 'On-Basic-Hit Reflex',
        portOut: 'trig',
        isActive: false,
        powerDraw: 7,
        minCdDs: 8,
        note: 'Pulses at the struck enemy whenever a basic attack lands.',
    },
    on_kill: {
        id: 'on_kill',
        label: 'On-Kill Harvest Sensor',
        portOut: 'trig',
        isActive: false,
        powerDraw: 6,
        minCdDs: 6,
        note: 'Pulses at the slain enemy position whenever you score a kill.',
    },
    on_damaged: {
        id: 'on_damaged',
        label: 'Reactive Ward Sensor',
        portOut: 'trig',
        isActive: false,
        powerDraw: 6,
        minCdDs: 18,
        note: 'Fires defensively when your chassis takes enemy damage.',
    },
    aura_pulse: {
        id: 'aura_pulse',
        label: 'Periodic Reactor Pulse',
        portOut: 'trig',
        isActive: false,
        powerDraw: 8,
        minCdDs: 20,
        note: 'Autonomously pulses on an interval around your chassis.',
    },
};

// Spatial Carrier Parts: domain in = 'trig', domain out = 'locus'
export const CARRIER_PARTS = {
    bolt_volley: {
        id: 'bolt_volley',
        label: 'Kinetic Bolt Volley',
        portIn: 'trig',
        portOut: 'locus',
        powerDraw: 6,
        fluxCost: 7,
        speed: 19.0,
        defaultRadiusDm: 16,
        defaultRangeDm: 115,
        count: 1,
        pierce: 0,
        note: 'Fast directed projectile delivering payload on impact.',
    },
    tri_shard: {
        id: 'tri_shard',
        label: 'Tri-Shard Scatter',
        portIn: 'trig',
        portOut: 'locus',
        powerDraw: 10,
        fluxCost: 11,
        speed: 17.5,
        defaultRadiusDm: 15,
        defaultRangeDm: 95,
        count: 3,
        pierce: 0,
        note: 'Fires a 3-bolt fan cone that triggers payloads per hit.',
    },
    arc_mortar: {
        id: 'arc_mortar',
        label: 'Siege Mortar Lob',
        portIn: 'trig',
        portOut: 'locus',
        powerDraw: 10,
        fluxCost: 12,
        speed: 12.5,
        defaultRadiusDm: 32,
        defaultRangeDm: 130,
        count: 1,
        pierce: 0,
        isAoE: true,
        note: 'Heavy artillery shell exploding across an impact radius.',
    },
    ground_zone: {
        id: 'ground_zone',
        label: 'Persistent Rune Field',
        portIn: 'trig',
        portOut: 'locus',
        powerDraw: 11,
        fluxCost: 13,
        speed: 0,
        defaultRadiusDm: 34,
        defaultRangeDm: 100,
        durationMs: 3200,
        ticks: 4,
        isZone: true,
        note: 'Anchors a pulsing 3.2s ground field that ticks 4 times.',
    },
    phase_dash: {
        id: 'phase_dash',
        label: 'Vector Phase Dash',
        portIn: 'trig',
        portOut: 'locus',
        powerDraw: 9,
        fluxCost: 10,
        speed: 28,
        defaultRadiusDm: 28,
        defaultRangeDm: 58,
        isDash: true,
        note: 'Propels chassis toward target point and pulses at arrival.',
    },
    chain_beam: {
        id: 'chain_beam',
        label: 'Arcane Chain Conduit',
        portIn: 'trig',
        portOut: 'locus',
        powerDraw: 11,
        fluxCost: 12,
        speed: 40,
        defaultRadiusDm: 45,
        defaultRangeDm: 105,
        chains: 3,
        isChain: true,
        note: 'Arcs instantaneously across up to 3 nearby enemies.',
    },
    auto_turret: {
        id: 'auto_turret',
        label: 'Autonomous Sentinel Pylon',
        portIn: 'trig',
        portOut: 'locus',
        powerDraw: 13,
        fluxCost: 15,
        speed: 0,
        defaultRadiusDm: 62,
        defaultRangeDm: 75,
        durationMs: 6500,
        ticks: 6,
        isTurret: true,
        note: 'Deploys a 6.5s lane sentinel firing bolts at nearby foes.',
    },
};

// Logic / Signal Combinator Parts: domain in = 'locus', out = 'locus' + 'sig'
export const MODIFIER_PARTS = {
    mod_direct: {
        id: 'mod_direct',
        label: 'Direct Bus Wire',
        portIn: 'locus',
        portOut: 'locus',
        powerDraw: 0,
        fluxCost: 0,
        note: 'Unmodified 1.0x pass-through signal.',
    },
    gate_has_tag: {
        id: 'gate_has_tag',
        label: 'Tag Resonance Amplifier',
        portIn: 'locus',
        portOut: 'locus',
        powerDraw: 4,
        fluxCost: 5,
        bonusPct: 55,
        note: '+55% payload output against targets carrying this slot tag.',
    },
    scale_tag_stacks: {
        id: 'scale_tag_stacks',
        label: 'Stack Harvester Multiplier',
        portIn: 'locus',
        portOut: 'locus',
        powerDraw: 5,
        fluxCost: 6,
        perStackPct: 28,
        note: '+28% payload output per active stack of the slot tag.',
    },
    scale_missing_hp: {
        id: 'scale_missing_hp',
        label: 'Executioner Pressure Curve',
        portIn: 'locus',
        portOut: 'locus',
        powerDraw: 5,
        fluxCost: 5,
        maxBonusPct: 80,
        note: 'Scales payload up to +80% based on target missing health.',
    },
    fork_echo: {
        id: 'fork_echo',
        label: 'Twin-Pulse Echo Repeater',
        portIn: 'locus',
        portOut: 'locus',
        powerDraw: 7,
        fluxCost: 8,
        echoPct: 45,
        note: 'Repeats a secondary 45% echo pulse at the locus.',
    },
};

// Effector / Payload Parts: domain in = 'locus'
export const EFFECTOR_PARTS = {
    eff_none: {
        id: 'eff_none',
        label: 'No Secondary Payload',
        portIn: 'locus',
        powerDraw: 0,
        fluxCost: 0,
        baseVal: 0,
        kind: 'none',
        note: 'Leaves secondary effector port open.',
    },
    eff_kinetic_strike: {
        id: 'eff_kinetic_strike',
        label: 'Kinetic Impact Kernel',
        portIn: 'locus',
        powerDraw: 6,
        fluxCost: 7,
        baseVal: 46,
        mightPct: 125,
        mindPct: 20,
        dmgKind: 'physical',
        kind: 'damage',
        note: 'Physical damage scaling heavily with Might.',
    },
    eff_arcane_burst: {
        id: 'eff_arcane_burst',
        label: 'Arcane Singularity Kernel',
        portIn: 'locus',
        powerDraw: 7,
        fluxCost: 8,
        baseVal: 52,
        mightPct: 20,
        mindPct: 135,
        dmgKind: 'magical',
        kind: 'damage',
        note: 'Magical damage scaling heavily with Mind.',
    },
    eff_true_rupture: {
        id: 'eff_true_rupture',
        label: 'Void Armor-Piercer',
        portIn: 'locus',
        powerDraw: 9,
        fluxCost: 10,
        baseVal: 36,
        mightPct: 70,
        mindPct: 75,
        dmgKind: 'true',
        kind: 'damage',
        note: 'True damage bypassing Citadel armor and spell wards.',
    },
    eff_apply_tag: {
        id: 'eff_apply_tag',
        label: 'Imprint Custom Status Tag',
        portIn: 'locus',
        powerDraw: 4,
        fluxCost: 4,
        stacks: 2,
        durationMs: 6000,
        slowPct: 22,
        dotPerStack: 6,
        kind: 'apply_tag',
        note: 'Applies 2 stacks of custom Tag (DoT + 22% slow for 6s).',
    },
    eff_detonate_tag: {
        id: 'eff_detonate_tag',
        label: 'Detonate Tag Stacks',
        portIn: 'locus',
        powerDraw: 7,
        fluxCost: 8,
        perStackDmg: 34,
        mindPct: 65,
        dmgKind: 'magical',
        kind: 'detonate_tag',
        note: 'Consumes all stacks of custom Tag for burst per stack.',
    },
    eff_vortex_pull: {
        id: 'eff_vortex_pull',
        label: 'Graviton Pull Coil',
        portIn: 'locus',
        powerDraw: 5,
        fluxCost: 5,
        pullDist: 2.6,
        slowPct: 30,
        kind: 'displace_pull',
        note: 'Pulls enemies inward toward the impact locus.',
    },
    eff_shock_push: {
        id: 'eff_shock_push',
        label: 'Repulsor Knockback Ram',
        portIn: 'locus',
        powerDraw: 4,
        fluxCost: 4,
        pushDist: 3.0,
        kind: 'displace_push',
        note: 'Knocks enemies away from your chassis or locus.',
    },
    eff_aegis_mend: {
        id: 'eff_aegis_mend',
        label: 'Siphon Barrier Matrix',
        portIn: 'locus',
        powerDraw: 6,
        fluxCost: 7,
        healBase: 28,
        shieldBase: 38,
        vitPct: 110,
        kind: 'sustain',
        note: 'Restores HP and grants temporary Aegis Shield to caster.',
    },
    eff_chrono_refund: {
        id: 'eff_chrono_refund',
        label: 'Chrono Flux Recycler',
        portIn: 'locus',
        powerDraw: 6,
        fluxCost: 6,
        cdrSec: 1.4,
        manaRefund: 14,
        kind: 'refund',
        note: 'Shaves 1.4s off active cooldowns and restores 14 Mana.',
    },
};

export const SLOT_KEYS = ['Q', 'W', 'E', 'R', 'P1', 'P2'];

/**
 * Reduce a wired slot assembly into a first-class Composite Part Contract
 * (hierarchical closure: an assembly exposes the same budget/port contract
 * as a primitive part and can be saved/stamped onto other slots).
 */
export function compileSubPartContract(slotSpec, customName) {
    const trig = TRIGGER_PARTS[slotSpec.trigger] || TRIGGER_PARTS.cast_active;
    const car = CARRIER_PARTS[slotSpec.carrier] || CARRIER_PARTS.bolt_volley;
    const mod = MODIFIER_PARTS[slotSpec.modifier] || MODIFIER_PARTS.mod_direct;
    const eff1 = EFFECTOR_PARTS[slotSpec.effector] || EFFECTOR_PARTS.eff_kinetic_strike;
    const eff2 = EFFECTOR_PARTS[slotSpec.secondary || 'eff_none'] || EFFECTOR_PARTS.eff_none;

    const powerDraw = trig.powerDraw + car.powerDraw + mod.powerDraw + eff1.powerDraw + eff2.powerDraw;
    const fluxCost = car.fluxCost + mod.fluxCost + eff1.fluxCost + eff2.fluxCost;
    const tag = String(slotSpec.tag || 'CinderMark').trim() || 'CinderMark';

    return {
        kind: 'contract',
        id: customName || `${car.id}_${eff1.id}_${tag}`,
        label: customName || `${car.label.split(' ')[0]} ${eff1.label.split(' ')[0]} [${tag}]`,
        ports: [
            { id: 'in', domain: 'trig', dir: 'in' },
            { id: 'out', domain: 'flow', dir: 'out' },
        ],
        powerDraw,
        fluxCost,
        tag,
        spec: Object.assign({}, slotSpec, { tag }),
        summary: `Pwr ${powerDraw} · Flux ${fluxCost} · Tag ${tag}`,
    };
}

/** Starter character presets (comprehensive RPG assemblies). */
export const STARTER_BUILDS = {
    cinder_vanguard: {
        id: 'cinder_vanguard',
        name: 'Cinder Vanguard',
        chassis: 'ironclad_frame',
        core: 'thermal_furnace',
        bonusStats: { might: 4, mind: 2, vitality: 4, haste: 2, reactorBonus: 0 },
        customTags: ['CinderMark', 'SlagBreak', 'AegisPulse'],
        slots: [
            {
                slot: 'Q', name: 'Magma Volley',
                trigger: 'cast_active', carrier: 'tri_shard', modifier: 'mod_direct',
                effector: 'eff_kinetic_strike', secondary: 'eff_apply_tag',
                tag: 'CinderMark', powerScalePct: 100, radiusDm: 18, cdDs: 28, manaCost: 22,
            },
            {
                slot: 'W', name: 'Crucible Mortar',
                trigger: 'cast_active', carrier: 'arc_mortar', modifier: 'gate_has_tag',
                effector: 'eff_arcane_burst', secondary: 'eff_vortex_pull',
                tag: 'CinderMark', powerScalePct: 105, radiusDm: 34, cdDs: 55, manaCost: 36,
            },
            {
                slot: 'E', name: 'Forge Ram Dash',
                trigger: 'cast_active', carrier: 'phase_dash', modifier: 'mod_direct',
                effector: 'eff_aegis_mend', secondary: 'eff_apply_tag',
                tag: 'CinderMark', powerScalePct: 100, radiusDm: 28, cdDs: 50, manaCost: 26,
            },
            {
                slot: 'R', name: 'Furnace Detonation',
                trigger: 'cast_active', carrier: 'ground_zone', modifier: 'scale_tag_stacks',
                effector: 'eff_detonate_tag', secondary: 'eff_true_rupture',
                tag: 'CinderMark', powerScalePct: 110, radiusDm: 40, cdDs: 95, manaCost: 54,
            },
            {
                slot: 'P1', name: 'Tempered Strike',
                trigger: 'on_basic_hit', carrier: 'bolt_volley', modifier: 'mod_direct',
                effector: 'eff_apply_tag', secondary: 'eff_none',
                tag: 'CinderMark', powerScalePct: 85, radiusDm: 14, cdDs: 16, manaCost: 0,
            },
            {
                slot: 'P2', name: 'Slag Recycler',
                trigger: 'on_kill', carrier: 'ground_zone', modifier: 'mod_direct',
                effector: 'eff_chrono_refund', secondary: 'eff_aegis_mend',
                tag: 'CinderMark', powerScalePct: 90, radiusDm: 26, cdDs: 42, manaCost: 0,
            },
        ],
    },

    soulbrand_strider: {
        id: 'soulbrand_strider',
        name: 'Soulbrand Strider',
        chassis: 'strider_rig',
        core: 'kinetic_capacitor',
        bonusStats: { might: 5, mind: 4, vitality: 1, haste: 5, reactorBonus: 0 },
        customTags: ['Soulbrand', 'VoltSnare', 'PhantomStep'],
        slots: [
            {
                slot: 'Q', name: 'Soulbrand Piercer',
                trigger: 'cast_active', carrier: 'bolt_volley', modifier: 'scale_missing_hp',
                effector: 'eff_kinetic_strike', secondary: 'eff_apply_tag',
                tag: 'Soulbrand', powerScalePct: 110, radiusDm: 16, cdDs: 24, manaCost: 24,
            },
            {
                slot: 'W', name: 'Phantom Blink Rupture',
                trigger: 'cast_active', carrier: 'phase_dash', modifier: 'scale_tag_stacks',
                effector: 'eff_detonate_tag', secondary: 'eff_chrono_refund',
                tag: 'Soulbrand', powerScalePct: 105, radiusDm: 30, cdDs: 46, manaCost: 28,
            },
            {
                slot: 'E', name: 'Chain Snare Arc',
                trigger: 'cast_active', carrier: 'chain_beam', modifier: 'mod_direct',
                effector: 'eff_arcane_burst', secondary: 'eff_apply_tag',
                tag: 'Soulbrand', powerScalePct: 100, radiusDm: 44, cdDs: 52, manaCost: 32,
            },
            {
                slot: 'R', name: 'Sentinel Reaper Pylon',
                trigger: 'cast_active', carrier: 'auto_turret', modifier: 'gate_has_tag',
                effector: 'eff_true_rupture', secondary: 'eff_apply_tag',
                tag: 'Soulbrand', powerScalePct: 105, radiusDm: 60, cdDs: 105, manaCost: 50,
            },
            {
                slot: 'P1', name: 'Kinetic Brand Reflex',
                trigger: 'on_basic_hit', carrier: 'chain_beam', modifier: 'mod_direct',
                effector: 'eff_apply_tag', secondary: 'eff_none',
                tag: 'Soulbrand', powerScalePct: 80, radiusDm: 36, cdDs: 22, manaCost: 0,
            },
            {
                slot: 'P2', name: 'Reset on Takedown',
                trigger: 'on_kill', carrier: 'phase_dash', modifier: 'mod_direct',
                effector: 'eff_chrono_refund', secondary: 'eff_aegis_mend',
                tag: 'Soulbrand', powerScalePct: 90, radiusDm: 24, cdDs: 38, manaCost: 0,
            },
        ],
    },

    chrono_artificer: {
        id: 'chrono_artificer',
        name: 'Chrono Artificer',
        chassis: 'arcanist_mantle',
        core: 'aether_well',
        bonusStats: { might: 0, mind: 7, vitality: 2, haste: 5, reactorBonus: 0 },
        customTags: ['AstralRupture', 'StasisFlux', 'ArcOverload'],
        slots: [
            {
                slot: 'Q', name: 'Astral Conduit',
                trigger: 'cast_active', carrier: 'chain_beam', modifier: 'fork_echo',
                effector: 'eff_arcane_burst', secondary: 'eff_apply_tag',
                tag: 'AstralRupture', powerScalePct: 105, radiusDm: 46, cdDs: 30, manaCost: 34,
            },
            {
                slot: 'W', name: 'Graviton Singularity',
                trigger: 'cast_active', carrier: 'ground_zone', modifier: 'gate_has_tag',
                effector: 'eff_vortex_pull', secondary: 'eff_arcane_burst',
                tag: 'AstralRupture', powerScalePct: 100, radiusDm: 38, cdDs: 58, manaCost: 38,
            },
            {
                slot: 'E', name: 'Sentinel Turret Array',
                trigger: 'cast_active', carrier: 'auto_turret', modifier: 'mod_direct',
                effector: 'eff_arcane_burst', secondary: 'eff_apply_tag',
                tag: 'AstralRupture', powerScalePct: 100, radiusDm: 64, cdDs: 75, manaCost: 42,
            },
            {
                slot: 'R', name: 'Cataclysm Mortar',
                trigger: 'cast_active', carrier: 'arc_mortar', modifier: 'scale_tag_stacks',
                effector: 'eff_detonate_tag', secondary: 'eff_chrono_refund',
                tag: 'AstralRupture', powerScalePct: 115, radiusDm: 44, cdDs: 90, manaCost: 56,
            },
            {
                slot: 'P1', name: 'Aether Ward Pulse',
                trigger: 'on_damaged', carrier: 'ground_zone', modifier: 'mod_direct',
                effector: 'eff_shock_push', secondary: 'eff_aegis_mend',
                tag: 'AstralRupture', powerScalePct: 95, radiusDm: 30, cdDs: 35, manaCost: 0,
            },
            {
                slot: 'P2', name: 'Harmonic Reactor Aura',
                trigger: 'aura_pulse', carrier: 'ground_zone', modifier: 'mod_direct',
                effector: 'eff_apply_tag', secondary: 'eff_chrono_refund',
                tag: 'AstralRupture', powerScalePct: 85, radiusDm: 34, cdDs: 36, manaCost: 0,
            },
        ],
    },
};

/** Drops awarded mid-match by Jungle Rune Guardians, Towers, and Siege Elites. */
export const DUNGEON_PART_DROPS = [
    {
        id: 'drop_void_turret',
        title: 'Relic Assembly: Void Sentinel Pylon',
        reactorGain: 8,
        partPatch: {
            carrier: 'auto_turret',
            modifier: 'scale_tag_stacks',
            effector: 'eff_true_rupture',
            secondary: 'eff_apply_tag',
            powerScalePct: 115,
            radiusDm: 65,
        },
    },
    {
        id: 'drop_vortex_mortar',
        title: 'Relic Assembly: Graviton Echo Mortar',
        reactorGain: 8,
        partPatch: {
            carrier: 'arc_mortar',
            modifier: 'fork_echo',
            effector: 'eff_arcane_burst',
            secondary: 'eff_vortex_pull',
            powerScalePct: 115,
            radiusDm: 40,
        },
    },
    {
        id: 'drop_chrono_dash',
        title: 'Relic Assembly: Chrono-Siphon Phase Engine',
        reactorGain: 10,
        partPatch: {
            carrier: 'phase_dash',
            modifier: 'gate_has_tag',
            effector: 'eff_detonate_tag',
            secondary: 'eff_chrono_refund',
            powerScalePct: 120,
            radiusDm: 34,
        },
    },
    {
        id: 'drop_storm_chain',
        title: 'Relic Assembly: Tri-Arc Overload',
        reactorGain: 8,
        partPatch: {
            carrier: 'chain_beam',
            modifier: 'fork_echo',
            effector: 'eff_arcane_burst',
            secondary: 'eff_aegis_mend',
            powerScalePct: 110,
            radiusDm: 48,
        },
    },
];

export function cloneBuild(preset) {
    return JSON.parse(JSON.stringify(preset));
}
