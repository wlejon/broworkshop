// parts_catalog.js — Comprehensive typed RPG Combat Machine parts catalog,
// dual-pool Flux/Heat physics constants, and 12-unit Anchor Roster.

export const ATTR_KEYS = ['might', 'alacrity', 'fortitude', 'focus', 'entropy'];
export const ATTR_BUDGET = 20;
export const ATTR_MAX = 12;

export const CHASSIS = {
    bastion_hull: {
        id: 'bastion_hull', label: 'Bastion Hull', hullClass: 'heavy',
        hp: 1320, armor: 40, ward: 32, mass: 1.55, radius: 0.72, reactorCapMw: 102,
        color: [0.34, 0.44, 0.56], accent: [0.28, 0.76, 0.94],
        desc: 'Armored dreadnought hull with high durability and steady reactor frame.',
    },
    skirmisher_rig: {
        id: 'skirmisher_rig', label: 'Skirmisher Rig', hullClass: 'light',
        hp: 960, armor: 22, ward: 24, mass: 0.85, radius: 0.52, reactorCapMw: 96,
        color: [0.22, 0.54, 0.48], accent: [0.32, 0.96, 0.72],
        desc: 'Agile mid-light frame built for constant movement and kiting.',
    },
    artillery_frame: {
        id: 'artillery_frame', label: 'Artillery Frame', hullClass: 'siege',
        hp: 1040, armor: 24, ward: 24, mass: 1.30, radius: 0.66, reactorCapMw: 108,
        color: [0.54, 0.42, 0.26], accent: [0.98, 0.68, 0.22],
        desc: 'Long-barrel weapon platform with huge reactor capacity for heavy ordnance.',
    },
    hex_conduit: {
        id: 'hex_conduit', label: 'Hex Conduit', hullClass: 'caster',
        hp: 980, armor: 20, ward: 38, mass: 0.92, radius: 0.56, reactorCapMw: 112,
        color: [0.38, 0.28, 0.58], accent: [0.76, 0.46, 1.00],
        desc: 'Arcane-flux lattice with top reactor ceiling and ward shielding.',
    },
    stalker_chassis: {
        id: 'stalker_chassis', label: 'Stalker Chassis', hullClass: 'assassin',
        hp: 900, armor: 18, ward: 20, mass: 0.72, radius: 0.48, reactorCapMw: 96,
        color: [0.26, 0.22, 0.30], accent: [0.96, 0.24, 0.42],
        desc: 'Featherweight burst frame with compact hitbox for ambush kills.',
    },
    carrier_barge: {
        id: 'carrier_barge', label: 'Carrier Barge', hullClass: 'carrier',
        hp: 1140, armor: 28, ward: 30, mass: 1.38, radius: 0.68, reactorCapMw: 108,
        color: [0.28, 0.46, 0.42], accent: [0.44, 0.92, 0.88],
        desc: 'Drone-bay hull balancing high power capacity with sturdy plating.',
    },
    berserker_shell: {
        id: 'berserker_shell', label: 'Berserker Shell', hullClass: 'bruiser',
        hp: 1140, armor: 28, ward: 22, mass: 1.22, radius: 0.64, reactorCapMw: 98,
        color: [0.58, 0.24, 0.22], accent: [1.00, 0.42, 0.20],
        desc: 'Reinforced close-quarters assault frame built to trade blows.',
    },
    warden_tower: {
        id: 'warden_tower', label: 'Warden Tower', hullClass: 'control',
        hp: 1180, armor: 32, ward: 34, mass: 1.40, radius: 0.68, reactorCapMw: 104,
        color: [0.28, 0.42, 0.52], accent: [0.46, 0.86, 1.00],
        desc: 'Fortified zone-control frame resistant to both kinetic and energy bursts.',
    },
};

export const LOCOMOTION = {
    treads: {
        id: 'treads', label: 'Armored Treads', style: 'treads',
        speed: 4.3, accel: 16, turnRate: 6.5, mw: 10, dashCd: 0, dashDist: 0,
        plantedBonus: 0, armorBonus: 10,
        desc: 'Heavy tracked drive granting bonus armor and unshakeable footing.',
    },
    strider_legs: {
        id: 'strider_legs', label: 'Strider Legs', style: 'legs',
        speed: 5.8, accel: 24, turnRate: 9.0, mw: 12, dashCd: 0, dashDist: 0,
        plantedBonus: 0, armorBonus: 2,
        desc: 'Articulated bipedal actuators for nimble strafing and pursuit.',
    },
    blink_thrusters: {
        id: 'blink_thrusters', label: 'Blink Thrusters', style: 'thrusters',
        speed: 6.4, accel: 30, turnRate: 11.0, mw: 16, dashCd: 4.2, dashDist: 5.2,
        plantedBonus: 0, armorBonus: 0,
        desc: 'Vector jets enabling periodic high-speed blink dashes.',
    },
    hover_gyros: {
        id: 'hover_gyros', label: 'Hover Gyros', style: 'hover',
        speed: 6.1, accel: 26, turnRate: 12.0, mw: 14, dashCd: 0, dashDist: 0,
        plantedBonus: 0, armorBonus: 0,
        desc: 'Omnidirectional repulsor rings for crisp reverse-kiting.',
    },
    siege_anchors: {
        id: 'siege_anchors', label: 'Siege Anchors', style: 'anchors',
        speed: 3.4, accel: 14, turnRate: 5.5, mw: 12, dashCd: 0, dashDist: 0,
        plantedBonus: 0.22, armorBonus: 8,
        desc: 'Hydraulic ground spikes granting +22% damage and range when planted.',
    },
};

export const CORES = {
    flux_dynamo: {
        id: 'flux_dynamo', label: 'Flux Dynamo',
        fluxMax: 120, fluxRegen: 16, heatMax: 100, heatDissipate: 18,
        heatScale: 1.0, onHitFlux: 2, onDmgTakenFlux: 0, overheatLockSec: 2.2,
        desc: 'High-throughput flux generator for frequent ability loops.',
    },
    thermal_reactor: {
        id: 'thermal_reactor', label: 'Thermal Reactor',
        fluxMax: 100, fluxRegen: 13, heatMax: 135, heatDissipate: 16,
        heatScale: 1.08, onHitFlux: 1, onDmgTakenFlux: 0, overheatLockSec: 2.0,
        highHeatDmgBonus: 0.24,
        desc: 'Deep thermal reservoir that boosts damage by up to +24% above 60% heat.',
    },
    leech_capacitor: {
        id: 'leech_capacitor', label: 'Leech Capacitor',
        fluxMax: 110, fluxRegen: 9, heatMax: 105, heatDissipate: 19,
        heatScale: 0.95, onHitFlux: 6, onDmgTakenFlux: 4, overheatLockSec: 2.0,
        desc: 'Harvests flux from landing hits and taking fire in sustained fights.',
    },
    overclock_coil: {
        id: 'overclock_coil', label: 'Overclock Coil',
        fluxMax: 130, fluxRegen: 18, heatMax: 95, heatDissipate: 15,
        heatScale: 1.25, onHitFlux: 2, onDmgTakenFlux: 0, overheatLockSec: 2.6,
        cdScale: 0.86,
        desc: 'Cuts cooldowns by 14% at the cost of 25% hotter thermal buildup.',
    },
    cryo_sink: {
        id: 'cryo_sink', label: 'Cryo Sink',
        fluxMax: 105, fluxRegen: 13, heatMax: 120, heatDissipate: 28,
        heatScale: 0.80, onHitFlux: 1, onDmgTakenFlux: 1, overheatLockSec: 1.4,
        desc: 'Rapid cryogenic heat rejection that prevents thermal lockout.',
    },
    kinetic_flywheel: {
        id: 'kinetic_flywheel', label: 'Kinetic Flywheel',
        fluxMax: 95, fluxRegen: 11, heatMax: 115, heatDissipate: 22,
        heatScale: 0.85, onHitFlux: 4, onDmgTakenFlux: 5, overheatLockSec: 1.8,
        desc: 'Stores impact recoil as flux for frontline brawlers and tanks.',
    },
};

export const PRIMARY_WEAPONS = {
    rail_lance: {
        id: 'rail_lance', label: 'Rail Lance',
        dmg: 82, range: 15.5, minRange: 0, cd: 1.05, projSpeed: 34,
        projKind: 'projectile', dmgKind: 'physical', fluxCost: 5, heatGen: 9,
        mw: 20, armorPen: 0.26, tagApplied: 'breach',
        desc: 'High-velocity sniper slug with armor penetration and long reach.',
    },
    scatter_flak: {
        id: 'scatter_flak', label: 'Scatter Flak',
        dmg: 68, range: 8.2, minRange: 0, cd: 0.80, projSpeed: 22,
        projKind: 'cone', dmgKind: 'physical', fluxCost: 4, heatGen: 7,
        mw: 16, armorPen: 0.12, tagApplied: 'shrapnel',
        desc: 'Wide close-range shrapnel blast punishing rushdown and swarms.',
    },
    arc_whip: {
        id: 'arc_whip', label: 'Arc Whip',
        dmg: 52, range: 9.8, minRange: 0, cd: 0.70, projSpeed: 26,
        projKind: 'chain', dmgKind: 'energy', fluxCost: 5, heatGen: 7,
        mw: 18, armorPen: 0.12, tagApplied: 'shock',
        desc: 'Mid-range lightning lash that arcs between clustered foes.',
    },
    plasma_mortar: {
        id: 'plasma_mortar', label: 'Plasma Mortar',
        dmg: 96, range: 15.0, minRange: 2.4, cd: 1.25, projSpeed: 20,
        projKind: 'aoe', dmgKind: 'energy', fluxCost: 7, heatGen: 11,
        mw: 22, armorPen: 0.18, aoeRadius: 3.1, tagApplied: 'scorch',
        desc: 'Lobbed splash shell devastating stationary or clustered targets.',
    },
    grav_hammer: {
        id: 'grav_hammer', label: 'Grav Hammer',
        dmg: 72, range: 3.4, minRange: 0, cd: 0.88, projSpeed: 0,
        projKind: 'melee', dmgKind: 'physical', fluxCost: 2, heatGen: 6,
        mw: 14, armorPen: 0.20, tagApplied: 'crushed',
        desc: 'Heavy kinetic impact maul with strong cleave and low flux draw.',
    },
    needle_repeater: {
        id: 'needle_repeater', label: 'Needle Repeater',
        dmg: 22, range: 11.2, minRange: 0, cd: 0.42, projSpeed: 26,
        projKind: 'projectile', dmgKind: 'physical', fluxCost: 2, heatGen: 4,
        mw: 16, armorPen: 0.08, tagApplied: 'venom',
        desc: 'Rapid-fire dart autocannon ideal for stacking on-hit triggers.',
    },
    siphon_beam: {
        id: 'siphon_beam', label: 'Siphon Beam',
        dmg: 46, range: 9.4, minRange: 0, cd: 0.66, projSpeed: 0,
        projKind: 'beam', dmgKind: 'energy', fluxCost: 5, heatGen: 7,
        mw: 18, armorPen: 0.12, leechRatio: 0.26, tagApplied: 'drain',
        desc: 'Continuous drain tether converting 26% of dealt damage into hull repair.',
    },
    cryo_projector: {
        id: 'cryo_projector', label: 'Cryo Projector',
        dmg: 42, range: 10.2, minRange: 0, cd: 0.72, projSpeed: 22,
        projKind: 'projectile', dmgKind: 'energy', fluxCost: 5, heatGen: 4,
        mw: 17, armorPen: 0.10, slowSec: 1.4, tagApplied: 'frost',
        desc: 'Low-heat cryogenic lance that chills targets and feeds shatter loops.',
    },
};

export const TRIGGERS = {
    on_hit:           { id: 'on_hit',           label: 'On Hit',           baseCd: 1.2, mw: 4 },
    on_crit:          { id: 'on_crit',          label: 'On Crit',          baseCd: 1.4, mw: 4 },
    on_cast:          { id: 'on_cast',          label: 'On Secondary',     baseCd: 1.0, mw: 3 },
    on_damage_taken:  { id: 'on_damage_taken',  label: 'On Damage Taken',  baseCd: 1.8, mw: 4 },
    on_low_hp:        { id: 'on_low_hp',        label: 'On Low HP (<45%)', baseCd: 4.5, mw: 3 },
    on_kill_or_assist:{ id: 'on_kill_or_assist',label: 'On Takedown',      baseCd: 1.5, mw: 3 },
    on_dash:          { id: 'on_dash',          label: 'On Dash/Blink',    baseCd: 1.6, mw: 4 },
    on_block:         { id: 'on_block',         label: 'On Shield Hit',    baseCd: 1.5, mw: 4 },
    periodic_2s:      { id: 'periodic_2s',      label: 'Every 2.0s',       baseCd: 2.0, mw: 5 },
    on_overheat_vent: { id: 'on_overheat_vent', label: 'On Heat Vent',     baseCd: 2.2, mw: 4 },
};

export const CARRIERS = {
    bolt:        { id: 'bolt',        label: 'Bolt',        range: 14.0, radius: 0.7, projSpeed: 22, fluxMult: 1.0, heatMult: 1.0, mw: 5 },
    pierce_beam: { id: 'pierce_beam', label: 'Pierce Beam', range: 13.5, radius: 1.0, projSpeed: 0,  fluxMult: 1.1, heatMult: 1.15,mw: 7 },
    cone_wave:   { id: 'cone_wave',   label: 'Cone Wave',   range: 7.0,  radius: 2.8, projSpeed: 0,  fluxMult: 1.0, heatMult: 1.05,mw: 6 },
    ground_zone: { id: 'ground_zone', label: 'Ground Zone', range: 12.0, radius: 3.0, projSpeed: 16, fluxMult: 1.15,heatMult: 1.05,mw: 8 },
    homing_orb:  { id: 'homing_orb',  label: 'Homing Orb',  range: 13.0, radius: 0.9, projSpeed: 14, fluxMult: 1.1, heatMult: 0.95,mw: 7 },
    chain_arc:   { id: 'chain_arc',   label: 'Chain Arc',   range: 10.5, radius: 3.2, projSpeed: 0,  fluxMult: 1.1, heatMult: 1.1, mw: 7 },
    orbital_drop:{ id: 'orbital_drop',label: 'Orbital Drop',range: 15.0, radius: 2.7, projSpeed: 0,  fluxMult: 1.25,heatMult: 1.25,mw: 9 },
    self_pulse:  { id: 'self_pulse',  label: 'Self Pulse',  range: 4.8,  radius: 4.5, projSpeed: 0,  fluxMult: 0.9, heatMult: 0.9, mw: 5 },
    orbit_drone: { id: 'orbit_drone', label: 'Orbit Drone', range: 10.0, radius: 1.1, projSpeed: 19, fluxMult: 1.05,heatMult: 0.95,mw: 8 },
};

export const GATES = {
    always:          { id: 'always',          label: 'Always',              powerMult: 1.00 },
    target_below_40: { id: 'target_below_40', label: 'Target HP < 40%',     powerMult: 1.38 },
    self_below_50:   { id: 'self_below_50',   label: 'Self HP < 50%',       powerMult: 1.32 },
    target_has_tag:  { id: 'target_has_tag',  label: 'Target Has Tag',      powerMult: 1.28 },
    self_high_heat:  { id: 'self_high_heat',  label: 'Self Heat >= 50%',    powerMult: 1.34 },
    in_melee_range:  { id: 'in_melee_range',  label: 'Target Dist <= 4.5m', powerMult: 1.26 },
    at_long_range:   { id: 'at_long_range',   label: 'Target Dist >= 9.5m', powerMult: 1.26 },
    stacks_ge_3:     { id: 'stacks_ge_3',     label: 'Tag Stacks >= 3',     powerMult: 1.48 },
};

export const EFFECTORS = {
    burst_dmg:      { id: 'burst_dmg',      label: 'Burst Damage',    power: 52, fluxCost: 11, heatGen: 10, mw: 8, dmgKind: 'energy' },
    dot_burn:       { id: 'dot_burn',       label: 'Thermal Burn',    power: 60, fluxCost: 9,  heatGen: 9,  mw: 7, dmgKind: 'energy', dotSec: 3.0, tag: 'scorch' },
    apply_tag:      { id: 'apply_tag',      label: 'Apply Tag',       power: 28, fluxCost: 6,  heatGen: 5,  mw: 5, dmgKind: 'energy', tag: 'mark', stacks: 1 },
    detonate_tag:   { id: 'detonate_tag',   label: 'Detonate Tag',    power: 44, fluxCost: 12, heatGen: 11, mw: 8, dmgKind: 'true',   consumesTag: true },
    lifesteal:      { id: 'lifesteal',      label: 'Siphon Drain',    power: 38, fluxCost: 10, heatGen: 8,  mw: 7, dmgKind: 'energy', healRatio: 0.55 },
    shield_barrier: { id: 'shield_barrier', label: 'Aegis Barrier',   power: 74, fluxCost: 11, heatGen: 7,  mw: 7, isSelf: true, shieldSec: 3.5 },
    slow_chill:     { id: 'slow_chill',     label: 'Cryo Chill',      power: 30, fluxCost: 8,  heatGen: 5,  mw: 6, dmgKind: 'energy', ccKind: 'slow', ccSec: 2.2, tag: 'frost' },
    stun_emp:       { id: 'stun_emp',       label: 'EMP Stun',        power: 26, fluxCost: 14, heatGen: 12, mw: 9, dmgKind: 'energy', ccKind: 'stun', ccSec: 0.85, tag: 'shock' },
    knockback:      { id: 'knockback',      label: 'Repulsor Blast',  power: 34, fluxCost: 9,  heatGen: 8,  mw: 6, dmgKind: 'physical', knockForce: 4.8 },
    pull_tether:    { id: 'pull_tether',    label: 'Grav Tether',     power: 30, fluxCost: 10, heatGen: 8,  mw: 7, dmgKind: 'physical', pullForce: 4.6 },
    vent_heat_buff: { id: 'vent_heat_buff', label: 'Cryo Vent Surge', power: 36, fluxCost: 7,  heatGen: -28,mw: 6, isSelf: true, ventAmt: 34, hasteSec: 2.5 },
};

export const SECONDARIES = {
    aegis_dome:      { id: 'aegis_dome',      label: 'Aegis Dome',      cd: 7.5, fluxCost: 16, heatGen: 8,  mw: 12, power: 145, duration: 3.5, range: 0 },
    blink_step:      { id: 'blink_step',      label: 'Blink Step',      cd: 5.2, fluxCost: 12, heatGen: 8,  mw: 12, power: 6.0, duration: 0.4, range: 6.0 },
    heat_purge:      { id: 'heat_purge',      label: 'Heat Purge',      cd: 6.0, fluxCost: 8,  heatGen: -48,mw: 10, power: 52,  duration: 2.5, range: 5.0 },
    turret_pod:      { id: 'turret_pod',      label: 'Turret Pod',      cd: 9.0, fluxCost: 18, heatGen: 12, mw: 14, power: 22,  duration: 6.5, range: 9.5 },
    gravity_well:    { id: 'gravity_well',    label: 'Gravity Well',    cd: 8.0, fluxCost: 16, heatGen: 10, mw: 13, power: 42,  duration: 3.0, range: 11.0 },
    overdrive_surge: { id: 'overdrive_surge', label: 'Overdrive Surge', cd: 8.5, fluxCost: 14, heatGen: 18, mw: 13, power: 0.32,duration: 3.2, range: 0 },
    cloak_veil:      { id: 'cloak_veil',      label: 'Cloak Veil',      cd: 7.8, fluxCost: 14, heatGen: 6,  mw: 12, power: 0.45,duration: 2.4, range: 0 },
    repair_nanites:  { id: 'repair_nanites',  label: 'Repair Nanites',  cd: 8.2, fluxCost: 18, heatGen: 7,  mw: 12, power: 135, duration: 3.0, range: 0 },
};

export const DOCTRINES = {
    kite:     { id: 'kite',     label: 'Kite',     prefRangeRatio: 0.88, aggression: 0.45, ventThreshold: 0.72, holdStacks: 2, flankAngle: 0.55 },
    brawl:    { id: 'brawl',    label: 'Brawl',    prefRangeRatio: 0.25, aggression: 0.92, ventThreshold: 0.84, holdStacks: 2, flankAngle: 0.20 },
    siege:    { id: 'siege',    label: 'Siege',    prefRangeRatio: 0.92, aggression: 0.35, ventThreshold: 0.75, holdStacks: 3, flankAngle: 0.10 },
    assassin: { id: 'assassin', label: 'Assassin', prefRangeRatio: 0.32, aggression: 0.88, ventThreshold: 0.82, holdStacks: 3, flankAngle: 0.90 },
    control:  { id: 'control',  label: 'Control',  prefRangeRatio: 0.68, aggression: 0.55, ventThreshold: 0.74, holdStacks: 2, flankAngle: 0.45 },
    sustain:  { id: 'sustain',  label: 'Sustain',  prefRangeRatio: 0.52, aggression: 0.65, ventThreshold: 0.70, holdStacks: 2, flankAngle: 0.30 },
};

export const ENUM_IDS = {
    chassis: Object.keys(CHASSIS),
    locomotion: Object.keys(LOCOMOTION),
    core: Object.keys(CORES),
    weapon: Object.keys(PRIMARY_WEAPONS),
    trigger: Object.keys(TRIGGERS),
    carrier: Object.keys(CARRIERS),
    gate: Object.keys(GATES),
    effector: Object.keys(EFFECTORS),
    secondary: Object.keys(SECONDARIES),
    doctrine: Object.keys(DOCTRINES),
};

// 12 hand-crafted, balanced reference machines spanning all 6 doctrines & RPS counters.
export const ANCHOR_ROSTER = [
    {
        id: 'anchor_rail_kiter', name: 'Valkyrie Rail-Kiter',
        chassis: 'skirmisher_rig', locomotion: 'hover_gyros', core: 'cryo_sink',
        weapon: 'rail_lance', secondary: 'blink_step', doctrine: 'kite',
        attrs: { might: 6, alacrity: 6, fortitude: 2, focus: 4, entropy: 2 },
        slots: [
            { trigger: 'on_hit', carrier: 'bolt', gate: 'at_long_range', effector: 'apply_tag', tag: 'breach' },
            { trigger: 'on_crit', carrier: 'pierce_beam', gate: 'target_has_tag', effector: 'detonate_tag', tag: 'breach' },
            { trigger: 'on_damage_taken', carrier: 'self_pulse', gate: 'in_melee_range', effector: 'knockback', tag: 'breach' },
        ],
    },
    {
        id: 'anchor_grav_brawler', name: 'Ironjaw Grav-Brawler',
        chassis: 'berserker_shell', locomotion: 'strider_legs', core: 'kinetic_flywheel',
        weapon: 'grav_hammer', secondary: 'overdrive_surge', doctrine: 'brawl',
        attrs: { might: 7, alacrity: 4, fortitude: 6, focus: 2, entropy: 1 },
        slots: [
            { trigger: 'on_hit', carrier: 'self_pulse', gate: 'in_melee_range', effector: 'apply_tag', tag: 'crushed' },
            { trigger: 'on_damage_taken', carrier: 'self_pulse', gate: 'self_below_50', effector: 'shield_barrier', tag: 'crushed' },
            { trigger: 'on_hit', carrier: 'cone_wave', gate: 'stacks_ge_3', effector: 'detonate_tag', tag: 'crushed' },
        ],
    },
    {
        id: 'anchor_siege_mortar', name: 'Howitzer Siege-Rig',
        chassis: 'artillery_frame', locomotion: 'siege_anchors', core: 'thermal_reactor',
        weapon: 'plasma_mortar', secondary: 'heat_purge', doctrine: 'siege',
        attrs: { might: 7, alacrity: 2, fortitude: 3, focus: 5, entropy: 3 },
        slots: [
            { trigger: 'on_hit', carrier: 'ground_zone', gate: 'always', effector: 'dot_burn', tag: 'scorch' },
            { trigger: 'on_overheat_vent', carrier: 'orbital_drop', gate: 'always', effector: 'burst_dmg', tag: 'scorch' },
            { trigger: 'periodic_2s', carrier: 'self_pulse', gate: 'self_high_heat', effector: 'vent_heat_buff', tag: 'scorch' },
        ],
    },
    {
        id: 'anchor_blink_assassin', name: 'Nightshade Blink-Stalker',
        chassis: 'stalker_chassis', locomotion: 'blink_thrusters', core: 'cryo_sink',
        weapon: 'needle_repeater', secondary: 'cloak_veil', doctrine: 'assassin',
        attrs: { might: 5, alacrity: 7, fortitude: 1, focus: 4, entropy: 3 },
        slots: [
            { trigger: 'on_dash', carrier: 'bolt', gate: 'always', effector: 'apply_tag', tag: 'venom' },
            { trigger: 'on_hit', carrier: 'bolt', gate: 'stacks_ge_3', effector: 'detonate_tag', tag: 'venom' },
            { trigger: 'on_crit', carrier: 'bolt', gate: 'target_below_40', effector: 'burst_dmg', tag: 'venom' },
        ],
    },
    {
        id: 'anchor_cryo_controller', name: 'Glacier Warden',
        chassis: 'warden_tower', locomotion: 'treads', core: 'cryo_sink',
        weapon: 'cryo_projector', secondary: 'gravity_well', doctrine: 'control',
        attrs: { might: 3, alacrity: 3, fortitude: 6, focus: 6, entropy: 2 },
        slots: [
            { trigger: 'on_hit', carrier: 'ground_zone', gate: 'always', effector: 'slow_chill', tag: 'frost' },
            { trigger: 'periodic_2s', carrier: 'chain_arc', gate: 'target_has_tag', effector: 'stun_emp', tag: 'frost' },
            { trigger: 'on_cast', carrier: 'cone_wave', gate: 'target_has_tag', effector: 'detonate_tag', tag: 'frost' },
        ],
    },
    {
        id: 'anchor_siphon_sustain', name: 'Leech Sovereign',
        chassis: 'hex_conduit', locomotion: 'hover_gyros', core: 'leech_capacitor',
        weapon: 'siphon_beam', secondary: 'repair_nanites', doctrine: 'sustain',
        attrs: { might: 3, alacrity: 4, fortitude: 5, focus: 6, entropy: 2 },
        slots: [
            { trigger: 'on_hit', carrier: 'homing_orb', gate: 'always', effector: 'lifesteal', tag: 'drain' },
            { trigger: 'on_low_hp', carrier: 'self_pulse', gate: 'self_below_50', effector: 'shield_barrier', tag: 'drain' },
            { trigger: 'periodic_2s', carrier: 'ground_zone', gate: 'always', effector: 'dot_burn', tag: 'drain' },
        ],
    },
    {
        id: 'anchor_thermal_pyro', name: 'Furnace Core-Vent',
        chassis: 'hex_conduit', locomotion: 'strider_legs', core: 'thermal_reactor',
        weapon: 'arc_whip', secondary: 'heat_purge', doctrine: 'control',
        attrs: { might: 5, alacrity: 4, fortitude: 3, focus: 5, entropy: 3 },
        slots: [
            { trigger: 'on_hit', carrier: 'chain_arc', gate: 'always', effector: 'dot_burn', tag: 'scorch' },
            { trigger: 'on_hit', carrier: 'cone_wave', gate: 'self_high_heat', effector: 'burst_dmg', tag: 'scorch' },
            { trigger: 'on_overheat_vent', carrier: 'self_pulse', gate: 'always', effector: 'detonate_tag', tag: 'scorch' },
        ],
    },
    {
        id: 'anchor_bastion_tank', name: 'Aegis Dreadnought',
        chassis: 'bastion_hull', locomotion: 'treads', core: 'kinetic_flywheel',
        weapon: 'scatter_flak', secondary: 'aegis_dome', doctrine: 'brawl',
        attrs: { might: 4, alacrity: 2, fortitude: 9, focus: 3, entropy: 2 },
        slots: [
            { trigger: 'on_damage_taken', carrier: 'self_pulse', gate: 'in_melee_range', effector: 'burst_dmg', tag: 'shrapnel' },
            { trigger: 'on_block', carrier: 'cone_wave', gate: 'always', effector: 'stun_emp', tag: 'shrapnel' },
            { trigger: 'on_low_hp', carrier: 'self_pulse', gate: 'self_below_50', effector: 'shield_barrier', tag: 'shrapnel' },
        ],
    },
    {
        id: 'anchor_drone_carrier', name: 'Hive Barge',
        chassis: 'carrier_barge', locomotion: 'hover_gyros', core: 'flux_dynamo',
        weapon: 'arc_whip', secondary: 'turret_pod', doctrine: 'sustain',
        attrs: { might: 4, alacrity: 4, fortitude: 4, focus: 6, entropy: 2 },
        slots: [
            { trigger: 'periodic_2s', carrier: 'orbit_drone', gate: 'always', effector: 'apply_tag', tag: 'shock' },
            { trigger: 'on_cast', carrier: 'chain_arc', gate: 'target_has_tag', effector: 'detonate_tag', tag: 'shock' },
            { trigger: 'on_damage_taken', carrier: 'self_pulse', gate: 'always', effector: 'shield_barrier', tag: 'shock' },
        ],
    },
    {
        id: 'anchor_flak_harrier', name: 'Riptide Harrier',
        chassis: 'skirmisher_rig', locomotion: 'blink_thrusters', core: 'flux_dynamo',
        weapon: 'scatter_flak', secondary: 'blink_step', doctrine: 'assassin',
        attrs: { might: 6, alacrity: 6, fortitude: 3, focus: 3, entropy: 2 },
        slots: [
            { trigger: 'on_dash', carrier: 'cone_wave', gate: 'in_melee_range', effector: 'burst_dmg', tag: 'shrapnel' },
            { trigger: 'on_hit', carrier: 'bolt', gate: 'always', effector: 'slow_chill', tag: 'shrapnel' },
            { trigger: 'on_low_hp', carrier: 'self_pulse', gate: 'self_below_50', effector: 'knockback', tag: 'shrapnel' },
        ],
    },
    {
        id: 'anchor_tether_jugg', name: 'Maelstrom Hook-Rig',
        chassis: 'bastion_hull', locomotion: 'strider_legs', core: 'leech_capacitor',
        weapon: 'grav_hammer', secondary: 'gravity_well', doctrine: 'brawl',
        attrs: { might: 6, alacrity: 3, fortitude: 7, focus: 3, entropy: 1 },
        slots: [
            { trigger: 'periodic_2s', carrier: 'pierce_beam', gate: 'always', effector: 'pull_tether', tag: 'crushed' },
            { trigger: 'on_hit', carrier: 'self_pulse', gate: 'in_melee_range', effector: 'lifesteal', tag: 'crushed' },
            { trigger: 'on_damage_taken', carrier: 'self_pulse', gate: 'self_below_50', effector: 'vent_heat_buff', tag: 'crushed' },
        ],
    },
    {
        id: 'anchor_needle_kite', name: 'Hornet Striker',
        chassis: 'stalker_chassis', locomotion: 'hover_gyros', core: 'cryo_sink',
        weapon: 'needle_repeater', secondary: 'overdrive_surge', doctrine: 'kite',
        attrs: { might: 5, alacrity: 8, fortitude: 2, focus: 3, entropy: 2 },
        slots: [
            { trigger: 'on_hit', carrier: 'bolt', gate: 'always', effector: 'apply_tag', tag: 'venom' },
            { trigger: 'on_hit', carrier: 'homing_orb', gate: 'stacks_ge_3', effector: 'detonate_tag', tag: 'venom' },
            { trigger: 'on_crit', carrier: 'bolt', gate: 'always', effector: 'slow_chill', tag: 'venom' },
        ],
    },
];
