// machine_compile.js — Dual-pool Flux/Heat analyzer, Brass SMT VerifiedValidator,
// structural coherence audit & repair, 48-float machine feature encoder, and
// loop-free topology-cached Flat-JS -> Brass MIR machine compiler.

import {
    ATTR_KEYS, ATTR_BUDGET, ATTR_MAX,
    CHASSIS, LOCOMOTION, CORES, PRIMARY_WEAPONS,
    TRIGGERS, CARRIERS, GATES, EFFECTORS, SECONDARIES, DOCTRINES, ENUM_IDS,
} from './parts_catalog.js';

export const EVENT_BITS = {
    on_hit:            1 << 0,
    on_crit:           1 << 1,
    on_cast:           1 << 2,
    on_damage_taken:   1 << 3,
    on_low_hp:         1 << 4,
    on_kill_or_assist: 1 << 5,
    on_dash:           1 << 6,
    on_block:          1 << 7,
    periodic_2s:       1 << 8,
    on_overheat_vent:  1 << 9,
};

let _attrValidator = null;

function getAttrValidator() {
    if (_attrValidator) return _attrValidator;
    if (typeof bro !== 'undefined' && bro?.lm?.createVerifiedValidator) {
        try {
            _attrValidator = bro.lm.createVerifiedValidator({
                fields: {
                    might:     { min: 0, max: ATTR_MAX },
                    alacrity:  { min: 0, max: ATTR_MAX },
                    fortitude: { min: 0, max: ATTR_MAX },
                    focus:     { min: 0, max: ATTR_MAX },
                    entropy:   { min: 0, max: ATTR_MAX },
                },
                constraints: [
                    `might + alacrity + fortitude + focus + entropy == ${ATTR_BUDGET}`,
                ],
            });
        } catch (_err) {
            _attrValidator = null;
        }
    }
    return _attrValidator;
}

function pickEnum(val, map, fallback) {
    if (typeof val === 'string' && Object.prototype.hasOwnProperty.call(map, val)) return val;
    return fallback;
}

export function sanitizeTag(raw, fallback = 'mark') {
    if (typeof raw !== 'string') return fallback;
    const cleaned = raw.trim().replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 20);
    return cleaned.length > 0 ? cleaned : fallback;
}

export function normalizeSpec(raw, fallbackId = 'unit') {
    const src = (raw && typeof raw === 'object') ? raw : {};
    const rawSlots = Array.isArray(src.slots) ? src.slots : [];
    const attrsIn = (src.attrs && typeof src.attrs === 'object') ? src.attrs : {};
    const attrs = {};
    for (const k of ATTR_KEYS) {
        const v = Number(attrsIn[k]);
        attrs[k] = Number.isFinite(v) ? Math.round(v) : 4;
    }

    const weaponId = pickEnum(src.weapon, PRIMARY_WEAPONS, 'arc_whip');
    const defaultTag = PRIMARY_WEAPONS[weaponId].tagApplied || 'mark';
    const customTag = sanitizeTag(src.customTag || src.tag || '', defaultTag);

    const slots = [];
    for (let i = 0; i < 3; i++) {
        const s = (rawSlots[i] && typeof rawSlots[i] === 'object') ? rawSlots[i] : {};
        slots.push({
            trigger: pickEnum(s.trigger, TRIGGERS, i === 0 ? 'on_hit' : (i === 1 ? 'periodic_2s' : 'on_damage_taken')),
            carrier: pickEnum(s.carrier, CARRIERS, 'bolt'),
            gate: pickEnum(s.gate, GATES, 'always'),
            effector: pickEnum(s.effector, EFFECTORS, i === 0 ? 'burst_dmg' : (i === 1 ? 'apply_tag' : 'shield_barrier')),
            tag: sanitizeTag(s.tag || customTag, defaultTag),
        });
    }

    return {
        id: typeof src.id === 'string' && src.id.length ? src.id : fallbackId,
        name: typeof src.name === 'string' && src.name.trim().length ? src.name.trim().slice(0, 48) : 'Unnamed Frame',
        customTag,
        chassis: pickEnum(src.chassis, CHASSIS, 'skirmisher_rig'),
        locomotion: pickEnum(src.locomotion, LOCOMOTION, 'strider_legs'),
        core: pickEnum(src.core, CORES, 'flux_dynamo'),
        weapon: weaponId,
        secondary: pickEnum(src.secondary, SECONDARIES, 'aegis_dome'),
        doctrine: pickEnum(src.doctrine, DOCTRINES, 'brawl'),
        attrs,
        slots,
    };
}

export function computeReactorDraw(spec) {
    const ch = CHASSIS[spec.chassis];
    const lo = LOCOMOTION[spec.locomotion];
    const wp = PRIMARY_WEAPONS[spec.weapon];
    const sec = SECONDARIES[spec.secondary];
    let slotMw = 0;
    for (let i = 0; i < spec.slots.length; i++) {
        const s = spec.slots[i];
        slotMw += TRIGGERS[s.trigger].mw + CARRIERS[s.carrier].mw + EFFECTORS[s.effector].mw;
    }
    const totalMw = lo.mw + wp.mw + sec.mw + slotMw;
    return {
        totalMw,
        capMw: ch.reactorCapMw,
        overloadMw: Math.max(0, totalMw - ch.reactorCapMw),
        mwRatio: totalMw / Math.max(1, ch.reactorCapMw),
    };
}

export function analyzeEquilibrium(spec) {
    const ch = CHASSIS[spec.chassis];
    const lo = LOCOMOTION[spec.locomotion];
    const co = CORES[spec.core];
    const wp = PRIMARY_WEAPONS[spec.weapon];
    const sec = SECONDARIES[spec.secondary];
    const attrs = spec.attrs;

    const haste = 1 + attrs.alacrity * 0.045;
    const focusScale = 1 + attrs.focus * 0.06;
    const cdScale = co.cdScale || 1.0;

    const shotsPerSec = haste / Math.max(0.18, wp.cd * cdScale);
    const secPerSec = 1 / Math.max(1.5, sec.cd * cdScale);

    // Estimate average slot activation rate per second
    let slotFluxPerSec = 0;
    let slotHeatPerSec = 0;
    let hasVent = sec.heatGen < 0;
    let hasTagProducer = Boolean(wp.tagApplied);
    let hasTagConsumer = false;
    const producedTags = new Set();
    if (wp.tagApplied) producedTags.add(wp.tagApplied);

    for (let i = 0; i < spec.slots.length; i++) {
        const s = spec.slots[i];
        const tr = TRIGGERS[s.trigger];
        const ca = CARRIERS[s.carrier];
        const ef = EFFECTORS[s.effector];
        const gateDuty = s.gate === 'always' ? 0.72 : 0.42;
        const rate = gateDuty / Math.max(0.6, tr.baseCd * cdScale);
        slotFluxPerSec += rate * ef.fluxCost * ca.fluxMult;
        const slotHeat = ef.heatGen < 0 ? ef.heatGen : ef.heatGen * ca.heatMult * co.heatScale;
        slotHeatPerSec += rate * slotHeat;
        if (ef.heatGen < 0) hasVent = true;
        if (ef.id === 'apply_tag' || ef.id === 'dot_burn' || ef.id === 'slow_chill' || ef.id === 'stun_emp') {
            hasTagProducer = true;
            producedTags.add(s.tag || ef.tag || 'mark');
        }
        if (ef.consumesTag || s.gate === 'target_has_tag' || s.gate === 'stacks_ge_3') {
            hasTagConsumer = true;
        }
    }

    const fluxDemandPerSec = shotsPerSec * wp.fluxCost + secPerSec * sec.fluxCost + slotFluxPerSec;
    const fluxIncomePerSec = co.fluxRegen * focusScale + shotsPerSec * co.onHitFlux + 0.65 * co.onDmgTakenFlux;
    const fluxRatio = fluxDemandPerSec / Math.max(1, fluxIncomePerSec);

    const heatGenPerSec = shotsPerSec * wp.heatGen * co.heatScale +
        secPerSec * (sec.heatGen < 0 ? sec.heatGen : sec.heatGen * co.heatScale) +
        slotHeatPerSec;
    const heatDissipatePerSec = co.heatDissipate * (1 + attrs.focus * 0.03);
    const heatRatio = Math.max(0, heatGenPerSec) / Math.max(1, heatDissipatePerSec);

    const mw = computeReactorDraw(spec);
    return {
        shotsPerSec,
        fluxDemandPerSec,
        fluxIncomePerSec,
        fluxRatio,
        heatGenPerSec,
        heatDissipatePerSec,
        heatRatio,
        hasVent,
        hasTagProducer,
        hasTagConsumer,
        producedTags: Array.from(producedTags),
        ...mw,
    };
}

export function detectPathologies(spec, rawAttrsIn = null) {
    const pathologies = [];
    const attrs = rawAttrsIn || spec.attrs;
    let sum = 0;
    let outOfRange = false;
    for (const k of ATTR_KEYS) {
        const v = Number(attrs[k]);
        if (!Number.isFinite(v) || v < 0 || v > ATTR_MAX) outOfRange = true;
        sum += Number.isFinite(v) ? v : 0;
    }
    if (outOfRange || Math.round(sum) !== ATTR_BUDGET) {
        pathologies.push({
            code: 'ATTR_BUDGET_CHEAT',
            detail: `sum=${Math.round(sum)} (expected ${ATTR_BUDGET})${outOfRange ? ', out-of-range' : ''}`,
        });
    }

    const eq = analyzeEquilibrium(spec);
    if (eq.overloadMw > 0) {
        pathologies.push({
            code: 'REACTOR_OVERLOAD',
            detail: `draw=${eq.totalMw}MW > cap=${eq.capMw}MW (+${eq.overloadMw}MW)`,
        });
    }

    // Check dead tag consumers (consumer tag not produced by weapon or any producer slot)
    const produced = new Set(eq.producedTags);
    for (let i = 0; i < spec.slots.length; i++) {
        const s = spec.slots[i];
        const ef = EFFECTORS[s.effector];
        const needsTag = ef.consumesTag || s.gate === 'target_has_tag' || s.gate === 'stacks_ge_3';
        if (needsTag && !produced.has(s.tag)) {
            pathologies.push({
                code: 'DEAD_TAG_CONSUMER',
                detail: `slot[${i}] consumes tag '${s.tag}' but no weapon/slot produces it`,
            });
            break;
        }
    }

    if (eq.fluxRatio > 1.85) {
        pathologies.push({
            code: 'FLUX_STARVATION',
            detail: `flux demand ${eq.fluxDemandPerSec.toFixed(1)}/s vs income ${eq.fluxIncomePerSec.toFixed(1)}/s (${eq.fluxRatio.toFixed(2)}x)`,
        });
    }

    if (eq.heatRatio > 1.75 && !eq.hasVent) {
        pathologies.push({
            code: 'UNVENTED_MELTDOWN',
            detail: `heat gen ${eq.heatGenPerSec.toFixed(1)}/s vs cool ${eq.heatDissipatePerSec.toFixed(1)}/s (${eq.heatRatio.toFixed(2)}x) with no vent`,
        });
    }

    const wp = PRIMARY_WEAPONS[spec.weapon];
    const lo = LOCOMOTION[spec.locomotion];
    if ((spec.doctrine === 'kite' || spec.doctrine === 'siege') && wp.range <= 4.0) {
        pathologies.push({
            code: 'DOCTRINE_RANGE_CONFLICT',
            detail: `doctrine '${spec.doctrine}' conflicts with melee weapon '${spec.weapon}'`,
        });
    } else if (spec.doctrine === 'brawl' && lo.id === 'siege_anchors' && wp.minRange > 0) {
        pathologies.push({
            code: 'DOCTRINE_RANGE_CONFLICT',
            detail: `doctrine 'brawl' conflicts with planted mortar '${spec.weapon}'`,
        });
    }

    return { pathologies, equilibrium: eq };
}

function repairAttributesWithSMT(attrs) {
    const clamped = {};
    for (const k of ATTR_KEYS) {
        const v = Number(attrs[k]);
        clamped[k] = Number.isFinite(v) ? Math.max(0, Math.min(ATTR_MAX, Math.round(v))) : 4;
    }
    const val = getAttrValidator();
    let smtSolved = false;
    let violations = [];
    if (val) {
        const check = val.validate(clamped);
        violations = check.violations || [];
        if (check.valid) return { attrs: clamped, smtSolved: false, violations: [] };
        const rep = val.repair(clamped);
        if (rep && rep.valid && rep.repaired) {
            const out = {};
            for (const k of ATTR_KEYS) out[k] = Math.round(rep.repaired[k]);
            return { attrs: out, smtSolved: Boolean(rep.smtSolved), violations };
        }
    }
    // Deterministic proportional projection fallback if SMT unavailable
    const sum = ATTR_KEYS.reduce((a, k) => a + clamped[k], 0);
    const out = { ...clamped };
    if (sum <= 0) {
        for (const k of ATTR_KEYS) out[k] = 4;
    } else {
        let rem = ATTR_BUDGET;
        for (let i = 0; i < ATTR_KEYS.length; i++) {
            const k = ATTR_KEYS[i];
            if (i === ATTR_KEYS.length - 1) {
                out[k] = Math.max(0, Math.min(ATTR_MAX, rem));
            } else {
                const v = Math.max(0, Math.min(ATTR_MAX, Math.round((clamped[k] / sum) * ATTR_BUDGET)));
                out[k] = v;
                rem -= v;
            }
        }
        let cur = ATTR_KEYS.reduce((a, k) => a + out[k], 0);
        let guard = 0;
        while (cur !== ATTR_BUDGET && guard++ < 40) {
            for (const k of ATTR_KEYS) {
                if (cur === ATTR_BUDGET) break;
                if (cur < ATTR_BUDGET && out[k] < ATTR_MAX) { out[k]++; cur++; }
                else if (cur > ATTR_BUDGET && out[k] > 0) { out[k]--; cur--; }
            }
        }
    }
    return { attrs: out, smtSolved, violations };
}

export function auditAndRepairMachine(rawInput, fallbackId = 'unit') {
    const rawAttrsIn = (rawInput && typeof rawInput === 'object' && rawInput.attrs) ? rawInput.attrs : null;
    const rawSpec = normalizeSpec(rawInput, fallbackId);
    const pre = detectPathologies(rawSpec, rawAttrsIn);

    const spec = JSON.parse(JSON.stringify(rawSpec));
    const repairsApplied = [];

    // 1. SMT attribute budget enforcement
    const attrRep = repairAttributesWithSMT(spec.attrs);
    let attrChanged = false;
    for (const k of ATTR_KEYS) {
        if (attrRep.attrs[k] !== spec.attrs[k]) attrChanged = true;
    }
    if (attrChanged) {
        spec.attrs = attrRep.attrs;
        repairsApplied.push(attrRep.smtSolved ? 'smt_attr_budget_repair' : 'attr_budget_projection');
    }

    // 2. Doctrine-range conflict repair
    const wp = PRIMARY_WEAPONS[spec.weapon];
    if ((spec.doctrine === 'kite' || spec.doctrine === 'siege') && wp.range <= 4.0) {
        spec.doctrine = 'brawl';
        repairsApplied.push('doctrine_aligned_to_brawl');
    } else if (spec.doctrine === 'brawl' && spec.locomotion === 'siege_anchors' && wp.minRange > 0) {
        spec.doctrine = 'siege';
        repairsApplied.push('doctrine_aligned_to_siege');
    }

    // 3. Dead tag consumer repair: align consumer tag to weapon/producer tag or insert producer in slot 0
    let eq = analyzeEquilibrium(spec);
    const produced = new Set(eq.producedTags);
    for (let i = 0; i < spec.slots.length; i++) {
        const s = spec.slots[i];
        const ef = EFFECTORS[s.effector];
        const needsTag = ef.consumesTag || s.gate === 'target_has_tag' || s.gate === 'stacks_ge_3';
        if (needsTag && !produced.has(s.tag)) {
            if (wp.tagApplied) {
                s.tag = wp.tagApplied;
                produced.add(wp.tagApplied);
                repairsApplied.push(`slot${i}_tag_bound_to_${wp.tagApplied}`);
            } else {
                const targetTag = s.tag || 'mark';
                const prodIdx = i === 0 ? 1 : 0;
                spec.slots[prodIdx].effector = 'apply_tag';
                spec.slots[prodIdx].tag = targetTag;
                produced.add(targetTag);
                repairsApplied.push(`slot${prodIdx}_inserted_tag_producer_${targetTag}`);
            }
        }
    }

    // 4. Reactor MW overload repair: step down heaviest slot carrier/effector MW until within cap
    eq = analyzeEquilibrium(spec);
    if (eq.overloadMw > 0) {
        for (let i = 2; i >= 0 && eq.overloadMw > 0; i--) {
            if (CARRIERS[spec.slots[i].carrier].mw > 5) {
                spec.slots[i].carrier = 'bolt';
                repairsApplied.push(`slot${i}_carrier_downscaled_mw`);
                eq = analyzeEquilibrium(spec);
            }
        }
        if (eq.overloadMw > 0 && LOCOMOTION[spec.locomotion].mw > 10) {
            spec.locomotion = 'strider_legs';
            repairsApplied.push('locomotion_downscaled_mw');
            eq = analyzeEquilibrium(spec);
        }
        if (eq.overloadMw > 0) {
            spec.secondary = 'heat_purge';
            repairsApplied.push('secondary_downscaled_mw');
            eq = analyzeEquilibrium(spec);
        }
        if (eq.overloadMw > 0) {
            spec.slots[2].effector = 'apply_tag';
            spec.slots[2].trigger = 'on_low_hp';
            repairsApplied.push('slot2_effector_downscaled_mw');
            eq = analyzeEquilibrium(spec);
        }
    }

    // 5. Unvented thermal meltdown repair
    eq = analyzeEquilibrium(spec);
    if (eq.heatRatio > 1.75 && !eq.hasVent) {
        spec.core = 'cryo_sink';
        repairsApplied.push('core_upgraded_cryo_sink');
        eq = analyzeEquilibrium(spec);
        if (eq.heatRatio > 1.75) {
            spec.slots[2].effector = 'vent_heat_buff';
            spec.slots[2].carrier = 'self_pulse';
            spec.slots[2].gate = 'self_high_heat';
            repairsApplied.push('slot2_added_heat_vent');
            eq = analyzeEquilibrium(spec);
        }
    }

    // 6. Flux starvation repair
    eq = analyzeEquilibrium(spec);
    if (eq.fluxRatio > 1.85) {
        spec.core = 'flux_dynamo';
        repairsApplied.push('core_upgraded_flux_dynamo');
        eq = analyzeEquilibrium(spec);
    }

    const post = detectPathologies(spec);
    return {
        rawSpec,
        rawValid: pre.pathologies.length === 0,
        rawPathologies: pre.pathologies,
        rawEquilibrium: pre.equilibrium,
        repairedSpec: spec,
        repairedValid: post.pathologies.length === 0,
        postPathologies: post.pathologies,
        equilibrium: post.equilibrium,
        smtSolved: attrRep.smtSolved,
        smtViolations: attrRep.violations,
        repairsApplied,
    };
}

// 48-float feature vector for neural surrogate power/winrate prediction
export const MACHINE_FEATURE_DIM = 48;

export function encodeMachineFeatures(spec, alpha = 1.0) {
    const f = new Float32Array(MACHINE_FEATURE_DIM);
    const ch = CHASSIS[spec.chassis];
    const lo = LOCOMOTION[spec.locomotion];
    const co = CORES[spec.core];
    const wp = PRIMARY_WEAPONS[spec.weapon];
    const sec = SECONDARIES[spec.secondary];
    const doc = DOCTRINES[spec.doctrine];
    const eq = analyzeEquilibrium(spec);

    // [0..7] Chassis & survival stats
    f[0] = ch.hp / 1500;
    f[1] = (ch.armor + (lo.armorBonus || 0)) / 60;
    f[2] = ch.ward / 50;
    f[3] = ch.mass / 1.8;
    f[4] = ch.radius;
    f[5] = ch.reactorCapMw / 120;
    f[6] = eq.mwRatio;
    f[7] = alpha;

    // [8..13] Locomotion & mobility
    f[8] = lo.speed / 8;
    f[9] = lo.accel / 35;
    f[10] = lo.dashDist / 8;
    f[11] = lo.plantedBonus * 3;
    f[12] = doc.prefRangeRatio;
    f[13] = doc.aggression;

    // [14..19] Dual-pool core dynamics
    f[14] = co.fluxMax / 140;
    f[15] = co.fluxRegen / 25;
    f[16] = co.heatMax / 150;
    f[17] = co.heatDissipate / 30;
    f[18] = Math.min(3, eq.fluxRatio) / 3;
    f[19] = Math.min(3, eq.heatRatio) / 3;

    // [20..27] Weapon profile
    f[20] = (wp.dmg / Math.max(0.2, wp.cd)) / 90;
    f[21] = wp.dmg / 90;
    f[22] = wp.range / 16;
    f[23] = Math.min(2.0, eq.shotsPerSec / 3.0);
    f[24] = wp.armorPen * 3;
    f[25] = wp.dmgKind === 'energy' ? 1 : 0;
    f[26] = wp.projKind === 'melee' ? 1 : (wp.projKind === 'aoe' ? 0.5 : 0);
    f[27] = (wp.leechRatio || 0) * 3 + (wp.slowSec || 0) * 0.2;

    // [28..32] Attributes (normalized)
    f[28] = spec.attrs.might / ATTR_MAX;
    f[29] = spec.attrs.alacrity / ATTR_MAX;
    f[30] = spec.attrs.fortitude / ATTR_MAX;
    f[31] = spec.attrs.focus / ATTR_MAX;
    f[32] = spec.attrs.entropy / ATTR_MAX;

    // [33..38] Doctrine 6-way one-hot
    const docIdx = ENUM_IDS.doctrine.indexOf(spec.doctrine);
    if (docIdx >= 0) f[33 + docIdx] = 1;

    // [39..47] Slot graph capabilities & secondary profile
    let dmgSlots = 0, ccSlots = 0, sustainSlots = 0, tagProd = 0, tagDetRate = 0, ventSlots = 0, burstPower = 0;
    const baseTagRate = (wp.tagApplied ? eq.shotsPerSec : 0);
    let slotTagRate = 0;
    for (let i = 0; i < spec.slots.length; i++) {
        const s = spec.slots[i];
        const tr = TRIGGERS[s.trigger];
        const ef = EFFECTORS[s.effector];
        const gt = GATES[s.gate];
        const rate = 1 / Math.max(0.5, tr.baseCd);
        burstPower += (ef.power * gt.powerMult) / 100;
        if (ef.id === 'burst_dmg' || ef.id === 'dot_burn' || ef.id === 'detonate_tag') dmgSlots++;
        if (ef.ccKind || ef.knockForce || ef.pullForce) ccSlots++;
        if (ef.healRatio || ef.shieldSec) sustainSlots++;
        if (ef.id === 'apply_tag' || ef.tag) { tagProd++; slotTagRate += rate * 0.7; }
        if (ef.consumesTag) tagDetRate += rate * gt.powerMult * (ef.power / 44);
        if (ef.heatGen < 0) ventSlots++;
    }
    const trueDetDpsEst = tagDetRate > 0 ? Math.min(1.5, (baseTagRate + slotTagRate) * tagDetRate * 0.35) : 0;
    f[39] = dmgSlots / 3;
    f[40] = ccSlots / 3;
    f[41] = sustainSlots / 3;
    f[42] = tagProd / 3;
    f[43] = trueDetDpsEst;
    f[44] = (ventSlots > 0 || sec.heatGen < 0) ? 1 : 0;
    f[45] = burstPower / 2.5;
    f[46] = sec.power / 160;
    f[47] = (sec.id === 'aegis_dome' || sec.id === 'repair_nanites') ? 1 : (sec.id === 'blink_step' || sec.id === 'cloak_veil' ? -1 : 0);

    return f;
}

// =============================================================================
// Loop-free Topology-Cached Flat-JS -> Brass MIR Compiler
// =============================================================================
// Compiles the 3-slot reactive circuit into straight-line, zero-loop JS so Brass
// compiles it in ~6-12ms on cold miss and 0ms on topology cache hit. All numeric
// stats and the neural balance governor scalar `alpha` flow through `cfg`.

const _kernelCache = new Map();

function emitGateExpr(gateId, tagLit) {
    switch (gateId) {
        case 'target_below_40': return '(st.targetHpRatio < 0.40)';
        case 'self_below_50':   return '(st.selfHpRatio < 0.50)';
        case 'target_has_tag':  return `(st.targetTag === ${tagLit} && st.targetTagStacks >= 1)`;
        case 'self_high_heat':  return '(st.selfHeatRatio >= 0.50)';
        case 'in_melee_range':  return '(st.dist <= 4.5)';
        case 'at_long_range':   return '(st.dist >= 9.5)';
        case 'stacks_ge_3':     return `(st.targetTag === ${tagLit} && st.targetTagStacks >= 3)`;
        default:                return 'true';
    }
}

function buildSlotBranch(idx, slot) {
    const bit = EVENT_BITS[slot.trigger] || 1;
    const tagLit = JSON.stringify(slot.tag || 'mark');
    const gateExpr = emitGateExpr(slot.gate, tagLit);
    const k = `s${idx}`;
    const firedBit = idx === 0 ? 1 : (idx === 1 ? 2 : 4);
    return `
    if ((evMask & ${bit}) && st.slotCd${idx} <= 0 && !st.overheated && st.flux >= cfg.${k}Flux && ${gateExpr}) {
        st.slotCd${idx} = cfg.${k}Cd;
        st.flux -= cfg.${k}Flux;
        st.heat = Math.max(0, st.heat + cfg.${k}Heat);
        out.firedMask |= ${firedBit};
        emit(${idx}, cfg.${k}Power, cfg.${k}Effector, cfg.${k}Carrier, ${tagLit}, cfg.${k}Meta);
    }`;
}

function getOrCompileKernel(slots) {
    const topoKey = slots.map(s => `${s.trigger}:${s.gate}:${s.tag}`).join('|');
    const cached = _kernelCache.get(topoKey);
    if (cached) return { fn: cached, cacheHit: true, compileMs: 0, topoKey };

    const t0 = Date.now();
    const body = `'use strict';
    out.firedMask = 0;
    ${buildSlotBranch(0, slots[0])}
    ${buildSlotBranch(1, slots[1])}
    ${buildSlotBranch(2, slots[2])}
    return out.firedMask;`;

    // Straight-line, zero-loop function compiled natively by Brass MIR
    const fn = new Function('evMask', 'st', 'cfg', 'out', 'emit', body);
    const compileMs = Date.now() - t0;
    _kernelCache.set(topoKey, fn);
    return { fn, cacheHit: false, compileMs, topoKey };
}

export function compileMachine(specInput, governorAlpha = 1.0) {
    const spec = normalizeSpec(specInput);
    const alpha = Math.max(0.18, Math.min(2.0, Number.isFinite(governorAlpha) ? governorAlpha : 1.0));
    const ch = CHASSIS[spec.chassis];
    const lo = LOCOMOTION[spec.locomotion];
    const co = CORES[spec.core];
    const wp = PRIMARY_WEAPONS[spec.weapon];
    const sec = SECONDARIES[spec.secondary];
    const doc = DOCTRINES[spec.doctrine];
    const a = spec.attrs;

    // Alpha scales offensive/defensive throughput cleanly without altering unit identity/range/mechanics
    const atkScale = Math.pow(alpha, 0.95);
    const hpScale = Math.pow(alpha, 0.80);
    const cdScale = (co.cdScale || 1.0) / Math.max(0.5, 1 + a.alacrity * 0.042);

    const maxHp = Math.round((ch.hp + a.fortitude * 72) * hpScale);
    const armor = Math.round((ch.armor + (lo.armorBonus || 0) + a.fortitude * 3.2) * (0.88 + 0.12 * alpha));
    const ward = Math.round((ch.ward + a.focus * 2.5 + a.fortitude * 1.6) * (0.88 + 0.12 * alpha));
    const moveSpeed = Math.max(2.2, lo.speed * (1 + a.alacrity * 0.025) / Math.max(0.4, Math.pow(Math.max(0.2, ch.mass), 0.18)));
    const critChance = Math.min(0.45, 0.08 + a.entropy * 0.028 + a.alacrity * 0.008);
    const weaponDmg = wp.dmg * (1 + a.might * 0.055) * atkScale;
    const weaponCd = Math.max(0.20, wp.cd * cdScale);
    const slotPowerMult = (1 + a.focus * 0.05 + a.entropy * 0.032) * atkScale;

    const cfg = {
        alpha,
        maxHp, armor, ward,
        radius: ch.radius,
        mass: ch.mass,
        moveSpeed,
        accel: lo.accel,
        turnRate: lo.turnRate,
        dashCd: lo.dashCd,
        dashDist: lo.dashDist,
        plantedBonus: lo.plantedBonus,
        fluxMax: co.fluxMax + a.focus * 5,
        fluxRegen: co.fluxRegen * (1 + a.focus * 0.055),
        heatMax: co.heatMax + a.fortitude * 3,
        heatDissipate: co.heatDissipate * (1 + a.focus * 0.03),
        heatScale: co.heatScale,
        onHitFlux: co.onHitFlux,
        onDmgTakenFlux: co.onDmgTakenFlux,
        overheatLockSec: co.overheatLockSec,
        highHeatDmgBonus: co.highHeatDmgBonus || 0,
        critChance,
        weaponId: wp.id,
        weaponDmg,
        weaponRange: wp.range,
        weaponMinRange: wp.minRange,
        weaponCd,
        weaponProjSpeed: wp.projSpeed,
        weaponProjKind: wp.projKind,
        weaponDmgKind: wp.dmgKind,
        weaponFluxCost: wp.fluxCost,
        weaponHeatGen: wp.heatGen * co.heatScale,
        weaponArmorPen: wp.armorPen,
        weaponAoeRadius: wp.aoeRadius || 0,
        weaponLeechRatio: wp.leechRatio || 0,
        weaponSlowSec: wp.slowSec || 0,
        weaponTag: wp.tagApplied || '',
        secondaryId: sec.id,
        secondaryCd: Math.max(2.5, sec.cd * (co.cdScale || 1.0) / Math.max(0.5, 1 + a.focus * 0.025)),
        secondaryFlux: sec.fluxCost,
        secondaryHeat: sec.heatGen < 0 ? sec.heatGen : sec.heatGen * co.heatScale,
        secondaryPower: sec.power * (sec.id === 'aegis_dome' || sec.id === 'repair_nanites' ? hpScale : atkScale),
        secondaryDuration: sec.duration,
        secondaryRange: sec.range,
        doctrine: doc,
    };

    for (let i = 0; i < 3; i++) {
        const s = spec.slots[i];
        const tr = TRIGGERS[s.trigger];
        const ca = CARRIERS[s.carrier];
        const gt = GATES[s.gate];
        const ef = EFFECTORS[s.effector];
        const k = `s${i}`;
        cfg[`${k}Cd`] = Math.max(0.45, tr.baseCd * (co.cdScale || 1.0) / Math.max(0.5, 1 + a.focus * 0.025));
        cfg[`${k}Flux`] = Math.max(0, ef.fluxCost * ca.fluxMult);
        cfg[`${k}Heat`] = ef.heatGen < 0 ? ef.heatGen : ef.heatGen * ca.heatMult * co.heatScale;
        cfg[`${k}Power`] = ef.power * gt.powerMult * (ef.isSelf ? hpScale : slotPowerMult);
        cfg[`${k}Effector`] = ef;
        cfg[`${k}Carrier`] = ca;
        cfg[`${k}Meta`] = s;
    }

    const kernel = getOrCompileKernel(spec.slots);
    return {
        spec,
        cfg,
        stepSlots: kernel.fn,
        topoKey: kernel.topoKey,
        cacheHit: kernel.cacheHit,
        compileMs: kernel.compileMs,
        equilibrium: analyzeEquilibrium(spec),
    };
}

export function getKernelCacheStats() {
    return { cachedTopologies: _kernelCache.size };
}
