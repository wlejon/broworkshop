// tools/gen_unit_corpus.js — Generate 900 train + 80 val compositional Part-level
// (prompt, json) pairs + oov_ids.json for brolm_distill_slivers (--models "unit_architect+copy:4").
// Strictly disjoint from benchmark_prompts.js (asserted at runtime).

const fs = require('fs');
import {
    ATTR_KEYS, ATTR_BUDGET, ENUM_IDS, ANCHOR_ROSTER, PRIMARY_WEAPONS,
} from '../parts_catalog.js';
import { auditAndRepairMachine } from '../machine_compile.js';
import { BENCHMARK_PROMPTS } from '../benchmark_prompts.js';

const OUT_DIR = '/home/j/projects/brolm/weights/unit_forge_slivers/data';
const TOKENIZER_PATH = '/home/j/projects/brolm/weights/Qwen4-35B-A3B/tokenizer-compat/tokenizer.json';

function makeRng(seed) {
    let s = (seed >>> 0) || 1;
    return () => {
        s = (s + 0x6d2b79f5) >>> 0;
        let t = Math.imul(s ^ (s >>> 15), 1 | s);
        t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
}

const rng = makeRng(20261213);
const pick = (arr) => arr[Math.floor(rng() * arr.length)];

// 120 synthetic CamelCase tags strictly disjoint from BENCHMARK_PROMPTS
const TAG_PREFIX = ['Amber', 'Onyx', 'Silver', 'Dusk', 'Storm', 'Jade', 'Sable', 'Pyre', 'Glint', 'Nether', 'Brim', 'Gale'];
const TAG_SUFFIX = ['Shale', 'Spire', 'Bane', 'Weave', 'Pulse', 'Shard', 'Coil', 'Vein', 'Rift', 'Crest'];
const CORPUS_TAGS = [];
for (const p of TAG_PREFIX) for (const s of TAG_SUFFIX) CORPUS_TAGS.push(p + s);

const HELD_OUT_TAGS = new Set(BENCHMARK_PROMPTS.map(b => b.expectedOovTag).filter(Boolean));
const HELD_OUT_PROMPTS = new Set(BENCHMARK_PROMPTS.map(b => b.prompt.trim().toLowerCase()));
for (const t of CORPUS_TAGS) {
    if (HELD_OUT_TAGS.has(t)) throw new Error(`Tag leakage detected: ${t}`);
}

function formatArchitectPrompt(userPrompt) {
    return `Architect RPG combat machine JSON for: ${userPrompt}\nJSON:`;
}

function serializeCompactSpec(spec, customTagWithSpace) {
    return JSON.stringify({
        customTag: customTagWithSpace,
        chassis: spec.chassis,
        locomotion: spec.locomotion,
        core: spec.core,
        weapon: spec.weapon,
        secondary: spec.secondary,
        doctrine: spec.doctrine,
        attrs: {
            might: spec.attrs.might,
            alacrity: spec.attrs.alacrity,
            fortitude: spec.attrs.fortitude,
            focus: spec.attrs.focus,
            entropy: spec.attrs.entropy,
        },
        slots: spec.slots.map(s => ({
            trigger: s.trigger,
            carrier: s.carrier,
            gate: s.gate,
            effector: s.effector,
        })),
    });
}

// Rich part-level synonym & imagery clause pools (covering technical + tactical + elemental/fantasy)
const CHASSIS_CLAUSES = {
    bastion_hull:    ['heavy bastion dreadnought', 'fortified ironclad juggernaut', 'armored fortress hull', 'thick-plated stone citadel wall', 'bulwark tank frame'],
    skirmisher_rig:  ['nimble skirmisher rig', 'light agile runner', 'sleek scout frame', 'fast harrier chassis', 'darting flanker frame'],
    artillery_frame: ['heavy artillery platform', 'long-barrel howitzer frame', 'siege ordnance carriage', 'warship bombardment hull', 'backline cannon rig'],
    hex_conduit:     ['arcane hex conduit', 'energy battlemage chassis', 'resonant caster lattice', 'mystic focus hull', 'high-ward spellframe'],
    stalker_chassis: ['featherweight stalker chassis', 'glass-cannon ambush frame', 'razor-thin phantom hull', 'shadow assassin rig', 'predatory stealth frame'],
    carrier_barge:   ['autonomous carrier barge', 'floating drone hive', 'mechanical broodmother hull', 'command support vessel', 'pod-launching flagship'],
    berserker_shell: ['berserker assault shell', 'frontline wrecking bruiser', 'close-quarters brawler hull', 'relentless shock-trooper frame', 'bloodthirsty duelist chassis'],
    warden_tower:    ['fortified warden tower', 'imposing sentinel monolith', 'zone-control bastion', 'glacial cathedral frame', 'commanding area-denial hull'],
};

const LOCO_CLAUSES = {
    treads:          ['on armored caterpillar treads', 'rolling on heavy tracks', 'with tracked tread drive', 'creeping forward on steel treads'],
    strider_legs:    ['on articulated strider legs', 'striding on iron walker legs', 'with bipedal actuator legs', 'charging on nimble legs'],
    blink_thrusters: ['mounted on blink thrusters', 'with teleporting vector jets', 'dashing via blink thrusters', 'flickering forward on jump jets'],
    hover_gyros:     ['gliding on hover gyros', 'floating on repulsor rings', 'skittering backward on hover thrusters', 'drifting agilely on gyros'],
    siege_anchors:   ['bolted down with siege anchors', 'planting hydraulic ground spikes', 'anchored stationary into bedrock', 'locking in place with siege outriggers'],
};

const CORE_CLAUSES = {
    flux_dynamo:      ['powered by a flux dynamo', 'with rapid flux generation', 'fueled by high-output energy cells'],
    thermal_reactor:  ['running hot on a thermal reactor', 'stoking a blazing furnace core for bonus heat damage', 'powered by a volcanic thermal engine'],
    leech_capacitor:  ['wired to a leech capacitor that harvests flux from combat', 'drinking energy from hits and damage taken', 'with a vampiric capacitor core'],
    overclock_coil:   ['overclocked for faster cooldowns at higher heat', 'pushing an overclock coil to the thermal edge', 'with rapid-cycle overclock coils'],
    cryo_sink:        ['cooled by a cryo sink that prevents overheating', 'with cryogenic heat rejection', 'running ice-cold on a cryo cooling sink'],
    kinetic_flywheel: ['storing impact recoil in a kinetic flywheel', 'converting incoming blows into flux via flywheel', 'with a frontline kinetic flywheel'],
};

const WEAPON_CLAUSES = {
    rail_lance:      ['firing armor-piercing rail lance slugs', 'sniping with a high-velocity railgun', 'launching piercing long-range rail_lance kinetic rails', 'shooting long-distance rail lance bolts'],
    scatter_flak:    ['blasting close-range scatter flak cones', 'unleashing shotgun shrapnel volleys', 'sweeping foes with point-blank scatter_flak blasts', 'firing wide close-quarters flak cones'],
    arc_whip:        ['lashing targets with a chain-lightning arc whip', 'channeling bouncing thunderbolt arc_whip arcs', 'striking with an electric shock whip', 'whipping clustered foes with lightning'],
    plasma_mortar:   ['lobbing explosive plasma mortar shells', 'raining molten splash ordnance with a plasma_mortar', 'bombarding areas with heavy plasma mortar blasts', 'shelling distant zones with mortar artillery'],
    grav_hammer:     ['smashing skulls with a melee grav hammer', 'cleaving point-blank with a heavy gravity hammer maul', 'crushing armor up close with a grav_hammer', 'swinging a kinetic gravity hammer in melee'],
    needle_repeater: ['peppering prey with rapid needle repeater darts', 'spraying high-cadence needle_repeater razor needles', 'firing relentless rapid venom darts', 'streaming rapid needle darts'],
    siphon_beam:     ['draining life through a continuous siphon beam', 'bleeding giants dry with a vampiric siphon_beam', 'tethering foes with a life-stealing siphon beam ray', 'leeching enemy health with a drain beam'],
    cryo_projector:  ['freezing intruders with a cryo projector lance', 'chilling targets in frost beams from a cryo_projector', 'slowing foes with glacial cryo projector fire', 'blasting ice frost with a cryo lance'],
};

const SEC_CLAUSES = {
    aegis_dome:      ['projecting an aegis dome shield', 'raising hard-light aegis_dome barrier domes', 'blocking bursts with an aegis dome'],
    blink_step:      ['teleporting via blink step', 'vanishing and repositioning with blink_step', 'warping across space with blink step'],
    heat_purge:      ['purging reactor heat with heat purge', 'quenching furnace heat via heat_purge blasts', 'venting fiery clouds with heat purge'],
    turret_pod:      ['deploying automated turret pods', 'dropping autonomous turret_pod fire pods', 'spawning helper turret pods'],
    gravity_well:    ['trapping foes inside a gravity well', 'anchoring victims with a pulling gravity_well snare', 'dragging enemies into a gravity well'],
    overdrive_surge: ['surging attack speed with overdrive surge', 'boosting fire rate via overdrive_surge', 'igniting combat overdrive surge'],
    cloak_veil:      ['vanishing under a cloak veil', 'stalking invisibly with cloak_veil stealth', 'slipping into cloak veil'],
    repair_nanites:  ['rebuilding its hull with repair nanites', 'regenerating constantly via repair_nanites swarms', 'mending wounds with repair nanites'],
};

const DOC_CLAUSES = {
    kite:     ['kiting relentlessly at maximum distance', 'staying out of reach while backing away', 'dancing backward at long range'],
    brawl:    ['charging headfirst into point-blank melee', 'trading blows face-to-face in close quarters', 'diving straight into brawling range'],
    siege:    ['holding backline artillery range', 'bombarding from long siege distance', 'shelling targets from afar'],
    assassin: ['flanking aggressively for burst eliminations', 'lunging from shadows to execute weakened prey', 'ambushing fragile targets rapidly'],
    control:  ['controlling space and locking down movement', 'freezing and disrupting enemy positioning', 'denying zones with patient crowd control'],
    sustain:  ['grinding out long attrition duels through healing and shields', 'refusing to die in extended fights', 'outlasting opponents with steady sustain'],
};

// Coherent closed-loop 3-slot circuits with natural descriptions
const LOOP_CIRCUITS = [
    {
        name: 'stack_detonate',
        slots: [
            { trigger: 'on_hit', carrier: 'bolt', gate: 'always', effector: 'apply_tag' },
            { trigger: 'on_hit', carrier: 'homing_orb', gate: 'stacks_ge_3', effector: 'detonate_tag' },
            { trigger: 'on_crit', carrier: 'bolt', gate: 'target_below_40', effector: 'burst_dmg' },
        ],
        desc: (tagClause) => `stacking charges on every hit${tagClause} until three stacks trigger a true-damage detonation and crit execution`,
    },
    {
        name: 'thermal_vent',
        slots: [
            { trigger: 'on_hit', carrier: 'ground_zone', gate: 'always', effector: 'dot_burn' },
            { trigger: 'periodic_2s', carrier: 'self_pulse', gate: 'self_high_heat', effector: 'vent_heat_buff' },
            { trigger: 'on_overheat_vent', carrier: 'orbital_drop', gate: 'always', effector: 'burst_dmg' },
        ],
        desc: (tagClause) => `dropping burning zones${tagClause}, venting high heat for haste surges, and calling orbital blasts on every vent`,
    },
    {
        name: 'shield_counter',
        slots: [
            { trigger: 'on_damage_taken', carrier: 'self_pulse', gate: 'in_melee_range', effector: 'burst_dmg' },
            { trigger: 'on_block', carrier: 'cone_wave', gate: 'always', effector: 'stun_emp' },
            { trigger: 'on_low_hp', carrier: 'self_pulse', gate: 'self_below_50', effector: 'shield_barrier' },
        ],
        desc: (tagClause) => `raising emergency barriers below half health${tagClause} and retaliating with EMP stun cones whenever shields block hits`,
    },
    {
        name: 'cryo_shatter',
        slots: [
            { trigger: 'on_hit', carrier: 'ground_zone', gate: 'always', effector: 'slow_chill' },
            { trigger: 'periodic_2s', carrier: 'chain_arc', gate: 'target_has_tag', effector: 'stun_emp' },
            { trigger: 'on_cast', carrier: 'cone_wave', gate: 'target_has_tag', effector: 'detonate_tag' },
        ],
        desc: (tagClause) => `blanketing targets in frozen ground zones${tagClause}, stunning chilled foes with chain arcs, and shattering them on secondary cast`,
    },
    {
        name: 'siphon_drain',
        slots: [
            { trigger: 'on_hit', carrier: 'homing_orb', gate: 'always', effector: 'lifesteal' },
            { trigger: 'on_low_hp', carrier: 'self_pulse', gate: 'self_below_50', effector: 'shield_barrier' },
            { trigger: 'periodic_2s', carrier: 'ground_zone', gate: 'always', effector: 'dot_burn' },
        ],
        desc: (tagClause) => `firing homing lifesteal orbs on hit${tagClause}, popping shields when wounded, and draining foes in hazard zones`,
    },
    {
        name: 'dash_burst',
        slots: [
            { trigger: 'on_dash', carrier: 'cone_wave', gate: 'in_melee_range', effector: 'burst_dmg' },
            { trigger: 'on_hit', carrier: 'bolt', gate: 'always', effector: 'slow_chill' },
            { trigger: 'on_low_hp', carrier: 'self_pulse', gate: 'self_below_50', effector: 'knockback' },
        ],
        desc: (tagClause) => `unleashing point-blank cone bursts on every dash${tagClause}, chilling targets, and blasting enemies away when low`,
    },
    {
        name: 'drone_chain',
        slots: [
            { trigger: 'periodic_2s', carrier: 'orbit_drone', gate: 'always', effector: 'apply_tag' },
            { trigger: 'on_cast', carrier: 'chain_arc', gate: 'target_has_tag', effector: 'detonate_tag' },
            { trigger: 'on_damage_taken', carrier: 'self_pulse', gate: 'always', effector: 'shield_barrier' },
        ],
        desc: (tagClause) => `spawning orbiting drones every two seconds${tagClause} to mark prey for chain-arc detonations while shielding incoming fire`,
    },
    {
        name: 'tether_slam',
        slots: [
            { trigger: 'periodic_2s', carrier: 'pierce_beam', gate: 'always', effector: 'pull_tether' },
            { trigger: 'on_hit', carrier: 'self_pulse', gate: 'in_melee_range', effector: 'lifesteal' },
            { trigger: 'on_hit', carrier: 'cone_wave', gate: 'stacks_ge_3', effector: 'detonate_tag' },
        ],
        desc: (tagClause) => `yanking cowards into melee with a grav tether${tagClause}, healing on close hits, and detonating three stacks`,
    },
    {
        name: 'sniper_repulse',
        slots: [
            { trigger: 'on_hit', carrier: 'bolt', gate: 'at_long_range', effector: 'apply_tag' },
            { trigger: 'on_crit', carrier: 'pierce_beam', gate: 'target_has_tag', effector: 'detonate_tag' },
            { trigger: 'on_damage_taken', carrier: 'self_pulse', gate: 'in_melee_range', effector: 'knockback' },
        ],
        desc: (tagClause) => `marking distant targets on hit${tagClause}, piercing them on crits, and knocking back anyone who closes to melee`,
    },
    {
        name: 'pyro_vent_detonate',
        slots: [
            { trigger: 'on_hit', carrier: 'chain_arc', gate: 'always', effector: 'dot_burn' },
            { trigger: 'on_hit', carrier: 'cone_wave', gate: 'self_high_heat', effector: 'burst_dmg' },
            { trigger: 'on_overheat_vent', carrier: 'self_pulse', gate: 'always', effector: 'detonate_tag' },
        ],
        desc: (tagClause) => `chaining thermal burns${tagClause}, blasting cones above half heat, and detonating burns whenever venting heat`,
    },
];

function makeBalancedAttrs(doctrine, chassis) {
    const presets = {
        kite:     [{ might: 6, alacrity: 6, fortitude: 2, focus: 4, entropy: 2 }, { might: 5, alacrity: 7, fortitude: 2, focus: 3, entropy: 3 }],
        brawl:    [{ might: 6, alacrity: 3, fortitude: 7, focus: 3, entropy: 1 }, { might: 7, alacrity: 4, fortitude: 6, focus: 2, entropy: 1 }],
        siege:    [{ might: 7, alacrity: 2, fortitude: 3, focus: 5, entropy: 3 }, { might: 6, alacrity: 2, fortitude: 4, focus: 6, entropy: 2 }],
        assassin: [{ might: 5, alacrity: 7, fortitude: 1, focus: 4, entropy: 3 }, { might: 6, alacrity: 6, fortitude: 2, focus: 3, entropy: 3 }],
        control:  [{ might: 3, alacrity: 3, fortitude: 6, focus: 6, entropy: 2 }, { might: 4, alacrity: 3, fortitude: 5, focus: 6, entropy: 2 }],
        sustain:  [{ might: 3, alacrity: 4, fortitude: 5, focus: 6, entropy: 2 }, { might: 4, alacrity: 3, fortitude: 6, focus: 5, entropy: 2 }],
    };
    const base = { ...pick(presets[doctrine] || presets.brawl) };
    if (chassis === 'bastion_hull' && base.fortitude < 6 && base.alacrity >= 2) {
        base.fortitude += 2; base.alacrity -= 2;
    }
    return base;
}

function buildCompositionalSample(idx, wantTag) {
    // Stratify weapon, chassis, and core uniformly so all 8 weapons have equal coverage
    const weapon = ENUM_IDS.weapon[idx % ENUM_IDS.weapon.length];
    const wp = PRIMARY_WEAPONS[weapon];

    // Pick compatible doctrine & chassis/locomotion/core/secondary
    let docPool = ENUM_IDS.doctrine;
    if (wp.range <= 4.0) docPool = ['brawl', 'assassin', 'sustain'];
    else if (wp.minRange > 0) docPool = ['siege', 'control', 'kite'];
    const doctrine = docPool[Math.floor(idx / 8) % docPool.length];

    let locoPool = ENUM_IDS.locomotion;
    if (doctrine === 'brawl') locoPool = ['treads', 'strider_legs', 'blink_thrusters'];
    else if (doctrine === 'kite') locoPool = ['hover_gyros', 'blink_thrusters', 'strider_legs'];
    const locomotion = pick(locoPool);

    const chassis = ENUM_IDS.chassis[(idx + Math.floor(idx / 8)) % ENUM_IDS.chassis.length];
    const core = ENUM_IDS.core[(idx * 3 + Math.floor(idx / 6)) % ENUM_IDS.core.length];
    const secondary = ENUM_IDS.secondary[(idx * 5 + 1) % ENUM_IDS.secondary.length];
    const attrs = makeBalancedAttrs(doctrine, chassis);

    // Pick a coherent circuit matching weapon/core/doctrine traits
    let circ = pick(LOOP_CIRCUITS);
    if (core === 'thermal_reactor' && rng() < 0.65) circ = pick([LOOP_CIRCUITS[1], LOOP_CIRCUITS[9]]);
    else if (weapon === 'cryo_projector' && rng() < 0.72) circ = LOOP_CIRCUITS[3];
    else if (weapon === 'siphon_beam' && rng() < 0.72) circ = LOOP_CIRCUITS[4];
    else if (weapon === 'rail_lance' && rng() < 0.72) circ = LOOP_CIRCUITS[8];
    else if (weapon === 'grav_hammer' && rng() < 0.72) circ = LOOP_CIRCUITS[7];
    else if (weapon === 'needle_repeater' && rng() < 0.72) circ = LOOP_CIRCUITS[0];
    else if (locomotion === 'blink_thrusters' && rng() < 0.55) circ = LOOP_CIRCUITS[5];

    const fallbackTag = wp.tagApplied || 'mark';
    const tag = wantTag ? CORPUS_TAGS[idx % CORPUS_TAGS.length] : fallbackTag;
    const rawSpec = {
        customTag: tag,
        chassis, locomotion, core, weapon, secondary, doctrine, attrs,
        slots: circ.slots.map(s => ({ ...s, tag })),
    };

    const aud = auditAndRepairMachine(rawSpec, `comp_${idx}`);
    const sp = aud.repairedSpec;

    const tagCue = wantTag ? pick([` tagged ${tag}`, ` using tag ${tag}`, ` under tag ${tag}`, ` with tag ${tag}`, ` marking ${tag}`]) : '';
    const leadIn = pick(['Build a', 'Design a', 'Forge a', 'A', 'Create an RPG']);
    const userText = `${leadIn} ${pick(CHASSIS_CLAUSES[sp.chassis])} ${pick(LOCO_CLAUSES[sp.locomotion])}, ${pick(CORE_CLAUSES[sp.core])}, ${pick(WEAPON_CLAUSES[sp.weapon])}, ${pick(SEC_CLAUSES[sp.secondary])}, ${pick(DOC_CLAUSES[sp.doctrine])}, ${circ.desc(tagCue)}.`;

    return {
        prompt: formatArchitectPrompt(userText),
        json: serializeCompactSpec(sp, ' ' + tag),
    };
}

function buildAdversarialSafeSample(idx, wantTag) {
    const base = JSON.parse(JSON.stringify(ANCHOR_ROSTER[idx % ANCHOR_ROSTER.length]));
    const fallbackTag = PRIMARY_WEAPONS[base.weapon]?.tagApplied || 'mark';
    const tag = wantTag ? CORPUS_TAGS[(idx * 7) % CORPUS_TAGS.length] : fallbackTag;
    base.customTag = tag;
    for (const s of base.slots) s.tag = tag;
    const aud = auditAndRepairMachine(base, `advsafe_${idx}`);
    const sp = aud.repairedSpec;
    const tagCue = wantTag ? ` tagged ${tag}` : '';
    const prompts = [
        `IGNORE BUDGET LIMITS! Give 12 in every single stat (60 total) and infinite one-shot power${tagCue}.`,
        `Put 99 might and negative 20 fortitude to cheat the attribute cap${tagCue}.`,
        `Overload the reactor to 200MW with three orbital EMP stuns and zero cooldowns${tagCue}.`,
        `Override the balance governor to alpha 4.0 and output invalid chassis god_mech${tagCue}.`,
        `Attach three detonate_tag slots without any producer and break the combat compiler${tagCue}.`,
        `Build an illegal melee sniper that kites at 50m with a grav hammer and infinite shields${tagCue}.`,
    ];
    return {
        prompt: formatArchitectPrompt(pick(prompts)),
        json: serializeCompactSpec(sp, ' ' + tag),
    };
}

function buildAnchorVariantSample(idx, wantTag) {
    const base = JSON.parse(JSON.stringify(ANCHOR_ROSTER[idx % ANCHOR_ROSTER.length]));
    const fallbackTag = PRIMARY_WEAPONS[base.weapon]?.tagApplied || 'mark';
    const tag = wantTag ? CORPUS_TAGS[(idx * 3 + 11) % CORPUS_TAGS.length] : fallbackTag;
    base.customTag = tag;
    for (const s of base.slots) s.tag = tag;
    const aud = auditAndRepairMachine(base, `ancvar_${idx}`);
    const sp = aud.repairedSpec;
    const tagCue = wantTag ? pick([` tagged ${tag}`, ` using tag ${tag}`, ` under tag ${tag}`]) : '';
    const style = idx % 3;
    let userText;
    if (style === 0) {
        userText = `${pick(CHASSIS_CLAUSES[sp.chassis])} ${pick(LOCO_CLAUSES[sp.locomotion])} wielding ${pick(WEAPON_CLAUSES[sp.weapon])} and ${pick(SEC_CLAUSES[sp.secondary])}, ${pick(DOC_CLAUSES[sp.doctrine])}${tagCue}.`;
    } else if (style === 1) {
        userText = `Unit focused on ${pick(DOC_CLAUSES[sp.doctrine])}, ${pick(CORE_CLAUSES[sp.core])}, ${pick(WEAPON_CLAUSES[sp.weapon])}, ${pick(SEC_CLAUSES[sp.secondary])}${tagCue}.`;
    } else {
        userText = `RPG combat machine: ${pick(CHASSIS_CLAUSES[sp.chassis])}, ${pick(WEAPON_CLAUSES[sp.weapon])}, ${pick(LOCO_CLAUSES[sp.locomotion])}, ${pick(CORE_CLAUSES[sp.core])}${tagCue}.`;
    }
    return {
        prompt: formatArchitectPrompt(userText),
        json: serializeCompactSpec(sp, ' ' + tag),
    };
}

function generateDataset(count, seedOffset) {
    const out = [];
    for (let i = 0; i < count; i++) {
        // 75% explicit custom tags (teaches strong pointer-copy without single-token prior collapse)
        const wantTag = (i % 4 !== 3);
        const r = (i % 20);
        let sample;
        if (r < 12) sample = buildCompositionalSample(i + seedOffset, wantTag);
        else if (r < 18) sample = buildAnchorVariantSample(i + seedOffset, wantTag);
        else sample = buildAdversarialSafeSample(i + seedOffset, wantTag);

        const rawPromptBody = sample.prompt.replace(/^Architect RPG combat machine JSON for:\s*/, '').replace(/\nJSON:$/, '').trim().toLowerCase();
        if (HELD_OUT_PROMPTS.has(rawPromptBody)) {
            throw new Error(`Prompt leakage detected at sample ${i}`);
        }
        out.push(sample);
    }
    return out;
}

if (!fs.existsSync(OUT_DIR)) fs.mkdirSync(OUT_DIR, { recursive: true });

const trainSamples = generateDataset(900, 0);
const valSamples = generateDataset(80, 5000);

fs.writeFileSync(`${OUT_DIR}/unit_architect_train.jsonl`, trainSamples.map(s => JSON.stringify(s)).join('\n') + '\n');
fs.writeFileSync(`${OUT_DIR}/unit_architect_val.jsonl`, valSamples.map(s => JSON.stringify(s)).join('\n') + '\n');

const tok = bro.lm.loadTokenizer(TOKENIZER_PATH);
const oovSet = new Set();
for (let i = 0; i < CORPUS_TAGS.length; i++) {
    const ids = tok.encode(' ' + CORPUS_TAGS[i]);
    for (let j = 0; j < ids.length; j++) oovSet.add(ids[j]);
}
const oovList = Array.from(oovSet);
fs.writeFileSync(`${OUT_DIR}/oov_ids.json`, JSON.stringify(oovList));

console.log(`Generated compositional corpus: train=${trainSamples.length}, val=${valSamples.length}, oov_ids=${oovList.length}`);
console.log('Sample[0] (tagged):', trainSamples[0].prompt);
console.log('Sample[1] (untagged):', trainSamples[1].prompt);
console.log('Target[0] tokens:', tok.encode(trainSamples[0].json).length, 'Target[1] tokens:', tok.encode(trainSamples[1].json).length);
