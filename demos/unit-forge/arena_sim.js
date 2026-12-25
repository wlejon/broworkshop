// arena_sim.js — Deterministic 60 Hz combat arena over native bro.ai.game
// (NavGrid, ORCA avoidance, computeLeadAim, hasLineOfSight), dual-pool Flux/Heat
// physics, doctrine-aware autonomous pilot, 1v1 duels, and 4-stage PvE Dungeon Gauntlet.

import { EVENT_BITS } from './machine_compile.js';

export const ARENA_BOUNDS = { minX: -20, maxX: 20, minZ: -14, maxZ: 14 };

export const ARENA_PILLARS = [
    { x: -7.5, z: -4.2, hw: 1.5, hd: 1.5, h: 3.2 },
    { x:  7.5, z: -4.2, hw: 1.5, hd: 1.5, h: 3.2 },
    { x: -7.5, z:  4.2, hw: 1.5, hd: 1.5, h: 3.2 },
    { x:  7.5, z:  4.2, hw: 1.5, hd: 1.5, h: 3.2 },
];

let _sharedNav = null;
export function getSharedNavGrid() {
    if (_sharedNav) return _sharedNav;
    _sharedNav = bro.ai.game.createNavGrid({
        minX: ARENA_BOUNDS.minX,
        minZ: ARENA_BOUNDS.minZ,
        maxX: ARENA_BOUNDS.maxX,
        maxZ: ARENA_BOUNDS.maxZ,
        cellSize: 0.5,
        obstacles: ARENA_PILLARS.map(({ x, z, hw, hd }) => ({ x, z, hw, hd })),
        padding: 0.45,
    });
    return _sharedNav;
}

function makeRng(seed) {
    let s = (seed >>> 0) || 0x9e3779b9;
    return () => {
        s = (s + 0x6d2b79f5) >>> 0;
        let t = Math.imul(s ^ (s >>> 15), 1 | s);
        t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
}

function clamp(v, lo, hi) {
    return v < lo ? lo : (v > hi ? hi : v);
}

function hitPillar(x, z, r = 0.2) {
    for (let i = 0; i < ARENA_PILLARS.length; i++) {
        const p = ARENA_PILLARS[i];
        if (Math.abs(x - p.x) <= p.hw + r && Math.abs(z - p.z) <= p.hd + r) return true;
    }
    return false;
}

function pushOutOfPillars(x, z, r) {
    let nx = clamp(x, ARENA_BOUNDS.minX + r, ARENA_BOUNDS.maxX - r);
    let nz = clamp(z, ARENA_BOUNDS.minZ + r, ARENA_BOUNDS.maxZ - r);
    for (let i = 0; i < ARENA_PILLARS.length; i++) {
        const p = ARENA_PILLARS[i];
        const dx = nx - p.x;
        const dz = nz - p.z;
        const ox = p.hw + r - Math.abs(dx);
        const oz = p.hd + r - Math.abs(dz);
        if (ox > 0 && oz > 0) {
            if (ox < oz) nx += dx >= 0 ? ox : -ox;
            else nz += dz >= 0 ? oz : -oz;
        }
    }
    return { x: nx, z: nz };
}

function makeActor(id, team, compiled, x, z, nav, world) {
    const cfg = compiled.cfg;
    const agent = bro.ai.game.createAgent({
        navGrid: nav,
        x, z,
        speed: cfg.moveSpeed,
        radius: cfg.radius,
        maxAcceleration: cfg.accel,
        maxTurnRate: cfg.turnRate,
        avoidance: { radius: cfg.radius + 0.12, timeHorizon: 1.6 },
        id, teamId: team,
        hp: cfg.maxHp, maxHp: cfg.maxHp,
    });
    world.addAgent(agent);

    return {
        id, team, compiled, cfg, agent,
        x, z, vx: 0, vz: 0, yaw: team === 0 ? 0 : Math.PI,
        turretYaw: team === 0 ? 0 : Math.PI,
        alive: true,
        hp: cfg.maxHp,
        maxHp: cfg.maxHp,
        shield: 0,
        shieldTimer: 0,
        flux: cfg.fluxMax * 0.85,
        heat: 0,
        overheated: false,
        overheatTimer: 0,
        weaponCd: 0.25,
        secCd: 1.2,
        dashCd: 0.6,
        periodicTimer: 2.0,
        slotCd0: 0, slotCd1: 0, slotCd2: 0,
        stunTimer: 0,
        slowTimer: 0,
        hasteTimer: 0,
        cloakTimer: 0,
        overdriveTimer: 0,
        naniteTimer: 0,
        naniteHps: 0,
        plantedTimer: 0,
        isPlanted: false,
        recoil: 0,
        dots: [],        // { dmgPerSec, timer, sourceId }
        tags: new Map(), // tag -> { stacks, timer }
        primaryTag: '',
        primaryTagStacks: 0,
        st: {
            slotCd0: 0, slotCd1: 0, slotCd2: 0,
            flux: 0, heat: 0, overheated: false,
            selfHpRatio: 1, targetHpRatio: 1, selfHeatRatio: 0,
            dist: 10, targetTag: '', targetTagStacks: 0,
        },
        slotOut: { firedMask: 0 },
        telemetry: {
            avgRangeSum: 0, rangeSamples: 0,
            damageDealt: 0,
            damageByKind: { physical: 0, energy: 0, true: 0 },
            mitigatedDmg: 0,
            healingDone: 0,
            shieldAbsorbed: 0,
            fluxStallTicks: 0,
            totalTicks: 0,
            overheatCount: 0,
            heatVented: 0,
            tagsApplied: 0,
            tagsDetonated: 0,
            ccSeconds: 0,
            displacementMeters: 0,
            triggersFired: 0,
            secondaryCasts: 0,
            plantedTicks: 0,
            shotsFired: 0,
            shotsHit: 0,
        },
    };
}

function finalizeTelemetry(actor) {
    const t = actor.telemetry;
    const ticks = Math.max(1, t.totalTicks);
    return {
        avgRange: t.avgRangeSum / Math.max(1, t.rangeSamples),
        damageDealt: t.damageDealt,
        damageByKind: { ...t.damageByKind },
        mitigatedDmg: t.mitigatedDmg,
        healingDone: t.healingDone,
        shieldAbsorbed: t.shieldAbsorbed,
        fluxStallRatio: t.fluxStallTicks / ticks,
        overheatCount: t.overheatCount,
        heatVented: t.heatVented,
        tagsApplied: t.tagsApplied,
        tagsDetonated: t.tagsDetonated,
        ccSeconds: t.ccSeconds,
        displacementMeters: t.displacementMeters,
        triggersFired: t.triggersFired,
        secondaryCasts: t.secondaryCasts,
        plantedRatio: t.plantedTicks / ticks,
        shotsFired: t.shotsFired,
        shotsHit: t.shotsHit,
        hitRate: t.shotsHit / Math.max(1, t.shotsFired),
        remainingHpRatio: Math.max(0, actor.hp / Math.max(1, actor.maxHp)),
    };
}

export function createArenaSession(teamACompiled, teamBCompiled, opts = {}) {
    const seed = opts.seed ?? 1337;
    const rng = makeRng(seed);
    const nav = getSharedNavGrid();
    const world = bro.ai.game.createWorld();
    world.setAvoidance({ navGrid: nav });

    const actors = [];
    const projectiles = [];
    const zones = [];
    const turrets = [];
    const fxEvents = []; // lightweight ring for 3D visual effects
    const recordFx = Boolean(opts.recordFx);

    let nextId = 1;
    const spawnTeam = (list, team) => {
        const baseX = team === 0 ? -13.5 : 13.5;
        const n = list.length;
        for (let i = 0; i < n; i++) {
            const zOff = n === 1 ? 0 : ((i / Math.max(1, n - 1)) - 0.5) * Math.min(14, n * 3.0);
            const pos = pushOutOfPillars(baseX, zOff, list[i].cfg.radius + 0.1);
            actors.push(makeActor(nextId++, team, list[i], pos.x, pos.z, nav, world));
        }
    };

    spawnTeam(teamACompiled, 0);
    spawnTeam(teamBCompiled, 1);

    let elapsed = 0;
    let done = false;
    let winner = -1;
    const maxDurationSec = opts.maxDurationSec ?? 45.0;

    function pushFx(kind, x0, z0, x1, z1, color, radius = 0.6) {
        if (!recordFx || fxEvents.length > 64) return;
        fxEvents.push({ kind, x0, z0, x1, z1, color, radius, ttl: 0.22 });
    }

    function applyTag(attacker, target, tag, count = 1) {
        if (!tag || !target.alive) return;
        const cur = target.tags.get(tag) || { stacks: 0, timer: 0 };
        cur.stacks = Math.min(6, cur.stacks + count);
        cur.timer = 6.5;
        target.tags.set(tag, cur);
        attacker.telemetry.tagsApplied += count;
        refreshPrimaryTag(target);
    }

    function refreshPrimaryTag(target) {
        let bestTag = '';
        let bestStacks = 0;
        for (const [k, v] of target.tags.entries()) {
            if (v.stacks > bestStacks) { bestStacks = v.stacks; bestTag = k; }
        }
        target.primaryTag = bestTag;
        target.primaryTagStacks = bestStacks;
    }

    function applyDamage(attacker, target, rawDmg, dmgKind = 'physical', armorPen = 0, isCrit = false) {
        if (!target.alive || rawDmg <= 0) return 0;
        let mult = 1.0;
        if (attacker && attacker.cfg.highHeatDmgBonus > 0 && attacker.heat >= attacker.cfg.heatMax * 0.6) {
            mult += attacker.cfg.highHeatDmgBonus;
        }
        if (attacker && attacker.isPlanted && attacker.cfg.plantedBonus > 0) {
            mult += attacker.cfg.plantedBonus;
        }
        if (attacker && attacker.overdriveTimer > 0) {
            mult += attacker.cfg.secondaryPower * 0.5;
        }
        if (isCrit) mult *= 1.5;

        const incoming = rawDmg * mult;
        let mitigated = 0;
        let postDmg = incoming;
        if (dmgKind === 'physical') {
            const effArmor = Math.max(0, target.cfg.armor * (1 - armorPen));
            const red = effArmor / (effArmor + 100);
            mitigated = incoming * red;
            postDmg = incoming - mitigated;
        } else if (dmgKind === 'energy') {
            const effWard = Math.max(0, target.cfg.ward * (1 - armorPen * 0.6));
            const red = effWard / (effWard + 100);
            mitigated = incoming * red;
            postDmg = incoming - mitigated;
        }

        target.telemetry.mitigatedDmg += mitigated;

        let blocked = false;
        if (target.shield > 0) {
            const absorbed = Math.min(target.shield, postDmg);
            target.shield -= absorbed;
            postDmg -= absorbed;
            target.telemetry.shieldAbsorbed += absorbed;
            if (absorbed > 1) blocked = true;
        }

        target.hp -= postDmg;
        if (attacker) {
            attacker.telemetry.damageDealt += postDmg;
            if (dmgKind === 'physical' || dmgKind === 'energy' || dmgKind === 'true') {
                attacker.telemetry.damageByKind[dmgKind] += postDmg;
            }
            if (attacker.cfg.onHitFlux > 0) {
                attacker.flux = Math.min(attacker.cfg.fluxMax, attacker.flux + attacker.cfg.onHitFlux * 0.35);
            }
        }
        if (target.cfg.onDmgTakenFlux > 0) {
            target.flux = Math.min(target.cfg.fluxMax, target.flux + target.cfg.onDmgTakenFlux);
        }

        if (target.hp <= 0) {
            target.hp = 0;
            target.alive = false;
            target.agent.stop();
            if (attacker && attacker.alive) fireSlots(attacker, target, EVENT_BITS.on_kill_or_assist);
        } else {
            let ev = EVENT_BITS.on_damage_taken;
            if (blocked) ev |= EVENT_BITS.on_block;
            if (target.hp < target.maxHp * 0.45) ev |= EVENT_BITS.on_low_hp;
            fireSlots(target, attacker || target, ev);
        }
        return postDmg;
    }

    function applyEffector(attacker, target, power, ef, tag, carrierRadius = 0) {
        if (!attacker.alive) return;
        if (ef.id === 'shield_barrier') {
            attacker.shield = Math.min(attacker.maxHp * 0.55, attacker.shield + power);
            attacker.shieldTimer = Math.max(attacker.shieldTimer, ef.shieldSec || 3.5);
            pushFx('shield', attacker.x, attacker.z, attacker.x, attacker.z, [0.3, 0.85, 1.0], attacker.cfg.radius * 1.6);
            return;
        }
        if (ef.id === 'vent_heat_buff') {
            const vented = Math.min(attacker.heat, ef.ventAmt || 34);
            attacker.heat = Math.max(0, attacker.heat - vented);
            attacker.overheated = false;
            attacker.overheatTimer = 0;
            attacker.hasteTimer = Math.max(attacker.hasteTimer, ef.hasteSec || 2.5);
            attacker.telemetry.heatVented += vented;
            pushFx('vent', attacker.x, attacker.z, attacker.x, attacker.z, [0.4, 0.95, 0.95], 1.8);
            fireSlots(attacker, target || attacker, EVENT_BITS.on_overheat_vent);
            return;
        }

        const targets = [];
        if (carrierRadius > 1.2) {
            const cx = target ? target.x : attacker.x;
            const cz = target ? target.z : attacker.z;
            for (let i = 0; i < actors.length; i++) {
                const u = actors[i];
                if (!u.alive || u.team === attacker.team) continue;
                const d = Math.hypot(u.x - cx, u.z - cz);
                if (d <= carrierRadius + u.cfg.radius) targets.push(u);
            }
        } else if (target && target.alive && target.team !== attacker.team) {
            targets.push(target);
        }

        for (let ti = 0; ti < targets.length; ti++) {
            const tgt = targets[ti];
            if (ef.id === 'burst_dmg') {
                applyDamage(attacker, tgt, power, ef.dmgKind, 0.12);
            } else if (ef.id === 'dot_burn') {
                const dur = ef.dotSec || 3.0;
                tgt.dots.push({ dmgPerSec: power / dur, timer: dur, source: attacker });
                applyTag(attacker, tgt, tag || ef.tag || 'scorch', 1);
            } else if (ef.id === 'apply_tag') {
                applyDamage(attacker, tgt, power, ef.dmgKind, 0.08);
                applyTag(attacker, tgt, tag || 'mark', ef.stacks || 1);
            } else if (ef.id === 'detonate_tag') {
                const entry = tgt.tags.get(tag) || (tgt.primaryTag ? tgt.tags.get(tgt.primaryTag) : null);
                const stacks = entry ? entry.stacks : 0;
                if (stacks > 0) {
                    const consumedKey = tgt.tags.has(tag) ? tag : tgt.primaryTag;
                    tgt.tags.delete(consumedKey);
                    refreshPrimaryTag(tgt);
                    attacker.telemetry.tagsDetonated += stacks;
                    const boom = power * (0.7 + 0.55 * stacks);
                    applyDamage(attacker, tgt, boom, 'true', 0);
                    pushFx('detonate', tgt.x, tgt.z, tgt.x, tgt.z, [1.0, 0.55, 0.18], 2.2);
                } else {
                    applyDamage(attacker, tgt, power * 0.35, 'energy', 0);
                }
            } else if (ef.id === 'lifesteal') {
                const dealt = applyDamage(attacker, tgt, power, ef.dmgKind, 0.10);
                const heal = dealt * (ef.healRatio || 0.55);
                const before = attacker.hp;
                attacker.hp = Math.min(attacker.maxHp, attacker.hp + heal);
                attacker.telemetry.healingDone += (attacker.hp - before);
            } else if (ef.id === 'slow_chill') {
                applyDamage(attacker, tgt, power, ef.dmgKind, 0.05);
                const dur = ef.ccSec || 2.2;
                tgt.slowTimer = Math.max(tgt.slowTimer, dur);
                attacker.telemetry.ccSeconds += dur * 0.5;
                applyTag(attacker, tgt, tag || 'frost', 1);
            } else if (ef.id === 'stun_emp') {
                applyDamage(attacker, tgt, power, ef.dmgKind, 0.05);
                const dur = ef.ccSec || 0.85;
                tgt.stunTimer = Math.max(tgt.stunTimer, dur);
                attacker.telemetry.ccSeconds += dur;
                applyTag(attacker, tgt, tag || 'shock', 1);
            } else if (ef.id === 'knockback' || ef.id === 'pull_tether') {
                applyDamage(attacker, tgt, power, ef.dmgKind, 0.08);
                const dx = tgt.x - attacker.x;
                const dz = tgt.z - attacker.z;
                const d = Math.max(0.1, Math.hypot(dx, dz));
                const sign = ef.id === 'knockback' ? 1 : -1;
                const dist = (ef.knockForce || ef.pullForce || 4.5) / Math.max(0.65, tgt.cfg.mass);
                const nx = tgt.x + (dx / d) * sign * dist;
                const nz = tgt.z + (dz / d) * sign * dist;
                const safe = pushOutOfPillars(nx, nz, tgt.cfg.radius);
                const moved = Math.hypot(safe.x - tgt.x, safe.z - tgt.z);
                tgt.x = safe.x; tgt.z = safe.z;
                tgt.agent.setPosition(safe.x, safe.z);
                attacker.telemetry.displacementMeters += moved;
            }
        }
    }

    function dispatchSlotCarrier(attacker, target, power, ef, ca, tag) {
        if (ef.isSelf) {
            applyEffector(attacker, target, power, ef, tag, 0);
            return;
        }
        const tx = target ? target.x : attacker.x + Math.cos(attacker.yaw) * 6;
        const tz = target ? target.z : attacker.z + Math.sin(attacker.yaw) * 6;
        if (ca.id === 'bolt' || ca.id === 'homing_orb' || ca.id === 'orbit_drone') {
            const dx = tx - attacker.x;
            const dz = tz - attacker.z;
            const dist = Math.max(0.1, Math.hypot(dx, dz));
            const spd = ca.projSpeed || 20;
            projectiles.push({
                team: attacker.team, source: attacker, target: ca.id === 'homing_orb' ? target : null,
                x: attacker.x, z: attacker.z,
                vx: (dx / dist) * spd, vz: (dz / dist) * spd, speed: spd,
                radius: ca.radius, ttl: ca.range / Math.max(4, spd) + 0.25,
                kind: 'slot', power, ef, tag, aoeRadius: 0,
            });
        } else if (ca.id === 'ground_zone') {
            zones.push({
                team: attacker.team, source: attacker, x: tx, z: tz,
                radius: ca.radius, ttl: 2.6, tickTimer: 0.05,
                power: power * 0.45, ef, tag,
            });
            pushFx('zone', tx, tz, tx, tz, [0.95, 0.55, 0.2], ca.radius);
        } else if (ca.id === 'self_pulse') {
            applyEffector(attacker, attacker, power, ef, tag, ca.radius);
            pushFx('pulse', attacker.x, attacker.z, attacker.x, attacker.z, [0.4, 0.85, 1.0], ca.radius);
        } else {
            // pierce_beam, cone_wave, chain_arc, orbital_drop resolve instantly with line/AoE check
            if (target && Math.hypot(target.x - attacker.x, target.z - attacker.z) <= ca.range + 1.5) {
                applyEffector(attacker, target, power, ef, tag, ca.radius > 1.2 ? ca.radius : 0);
                pushFx('beam', attacker.x, attacker.z, target.x, target.z, [0.85, 0.45, 1.0], ca.radius);
            }
        }
    }

    let _slotDepth = 0;
    function fireSlots(actor, target, evMask) {
        if (!actor.alive || _slotDepth >= 2) return;
        _slotDepth++;
        const st = actor.st;
        st.slotCd0 = actor.slotCd0;
        st.slotCd1 = actor.slotCd1;
        st.slotCd2 = actor.slotCd2;
        st.flux = actor.flux;
        st.heat = actor.heat;
        st.overheated = actor.overheated;
        st.selfHpRatio = actor.hp / Math.max(1, actor.maxHp);
        st.selfHeatRatio = actor.heat / Math.max(1, actor.cfg.heatMax);
        if (target && target.alive) {
            st.targetHpRatio = target.hp / Math.max(1, target.maxHp);
            st.dist = Math.hypot(target.x - actor.x, target.z - actor.z);
            st.targetTag = target.primaryTag;
            st.targetTagStacks = target.primaryTagStacks;
        } else {
            st.targetHpRatio = 1;
            st.dist = 99;
            st.targetTag = '';
            st.targetTagStacks = 0;
        }

        const fired = actor.compiled.stepSlots(evMask, st, actor.cfg, actor.slotOut, (_idx, power, ef, ca, tag) => {
            actor.telemetry.triggersFired++;
            dispatchSlotCarrier(actor, target, power, ef, ca, tag);
        });

        actor.slotCd0 = st.slotCd0;
        actor.slotCd1 = st.slotCd1;
        actor.slotCd2 = st.slotCd2;
        actor.flux = st.flux;
        actor.heat = st.heat;
        if (actor.heat >= actor.cfg.heatMax && !actor.overheated) {
            triggerOverheat(actor);
        }
        _slotDepth--;
        return fired;
    }

    function triggerOverheat(actor) {
        actor.overheated = true;
        actor.overheatTimer = actor.cfg.overheatLockSec;
        actor.telemetry.overheatCount++;
        pushFx('overheat', actor.x, actor.z, actor.x, actor.z, [1.0, 0.25, 0.1], 1.6);
    }

    function findNearestEnemy(actor) {
        let best = null;
        let bestScore = Infinity;
        for (let i = 0; i < actors.length; i++) {
            const u = actors[i];
            if (!u.alive || u.team === actor.team) continue;
            const d = Math.hypot(u.x - actor.x, u.z - actor.z);
            const cloakPen = u.cloakTimer > 0 ? 12.0 : 0;
            if (d + cloakPen < bestScore) { bestScore = d + cloakPen; best = u; }
        }
        return best;
    }

    function trySecondary(actor, target, dist) {
        const cfg = actor.cfg;
        if (actor.secCd > 0 || actor.overheated || actor.flux < cfg.secondaryFlux) return;
        const id = cfg.secondaryId;
        let shouldCast = false;
        if (id === 'heat_purge') shouldCast = actor.heat >= cfg.heatMax * cfg.doctrine.ventThreshold;
        else if (id === 'aegis_dome') shouldCast = actor.hp < actor.maxHp * 0.85 && dist <= 13;
        else if (id === 'repair_nanites') shouldCast = actor.hp < actor.maxHp * 0.72;
        else if (id === 'blink_step') shouldCast = (cfg.doctrine.id === 'kite' && dist < 5.5) || (cfg.doctrine.id !== 'kite' && dist > 6.5);
        else if (id === 'cloak_veil') shouldCast = dist < 11.5;
        else if (id === 'overdrive_surge') shouldCast = dist <= cfg.weaponRange + 1.5;
        else if (id === 'turret_pod') shouldCast = dist <= 14.5;
        else if (id === 'gravity_well') shouldCast = dist <= cfg.secondaryRange;

        if (!shouldCast) return;
        actor.secCd = cfg.secondaryCd;
        actor.flux -= cfg.secondaryFlux;
        actor.telemetry.secondaryCasts++;

        if (id === 'heat_purge') {
            const vented = Math.min(actor.heat, Math.abs(cfg.secondaryHeat));
            actor.heat = Math.max(0, actor.heat - vented);
            actor.telemetry.heatVented += vented;
            applyEffector(actor, target, cfg.secondaryPower, { id: 'burst_dmg', dmgKind: 'energy' }, 'scorch', cfg.secondaryRange);
            pushFx('vent', actor.x, actor.z, actor.x, actor.z, [1.0, 0.65, 0.2], cfg.secondaryRange);
            fireSlots(actor, target, EVENT_BITS.on_overheat_vent | EVENT_BITS.on_cast);
            return;
        }

        actor.heat = Math.max(0, actor.heat + cfg.secondaryHeat);
        if (id === 'aegis_dome') {
            actor.shield = Math.min(actor.maxHp * 0.65, actor.shield + cfg.secondaryPower);
            actor.shieldTimer = cfg.secondaryDuration;
        } else if (id === 'repair_nanites') {
            actor.naniteTimer = cfg.secondaryDuration;
            actor.naniteHps = cfg.secondaryPower / Math.max(0.5, cfg.secondaryDuration);
        } else if (id === 'blink_step' && target) {
            const dx = target.x - actor.x;
            const dz = target.z - actor.z;
            const d = Math.max(0.1, Math.hypot(dx, dz));
            const dir = cfg.doctrine.id === 'kite' ? -1 : 1;
            const safe = pushOutOfPillars(actor.x + (dx / d) * dir * cfg.secondaryRange, actor.z + (dz / d) * dir * cfg.secondaryRange, actor.cfg.radius);
            actor.telemetry.displacementMeters += Math.hypot(safe.x - actor.x, safe.z - actor.z);
            actor.x = safe.x; actor.z = safe.z;
            actor.agent.setPosition(safe.x, safe.z);
            fireSlots(actor, target, EVENT_BITS.on_dash | EVENT_BITS.on_cast);
            return;
        } else if (id === 'overdrive_surge') {
            actor.overdriveTimer = cfg.secondaryDuration;
        } else if (id === 'cloak_veil') {
            actor.cloakTimer = cfg.secondaryDuration;
        } else if (id === 'turret_pod') {
            turrets.push({
                team: actor.team, source: actor, x: actor.x, z: actor.z,
                ttl: cfg.secondaryDuration, fireCd: 0.4, range: cfg.secondaryRange, dmg: cfg.secondaryPower,
            });
        } else if (id === 'gravity_well' && target) {
            zones.push({
                team: actor.team, source: actor, x: target.x, z: target.z,
                radius: 3.4, ttl: cfg.secondaryDuration, tickTimer: 0.05,
                power: cfg.secondaryPower * 0.4, ef: { id: 'slow_chill', dmgKind: 'energy', ccSec: 1.4 }, tag: 'grav',
            });
            applyEffector(actor, target, cfg.secondaryPower * 0.35, { id: 'pull_tether', dmgKind: 'physical', pullForce: 3.2 }, 'grav', 0);
        }
        fireSlots(actor, target, EVENT_BITS.on_cast);
        if (actor.heat >= cfg.heatMax && !actor.overheated) triggerOverheat(actor);
    }

    function firePrimary(actor, target, dist) {
        const cfg = actor.cfg;
        if (actor.weaponCd > 0 || actor.overheated) return;
        const effRange = cfg.weaponRange * (actor.isPlanted ? (1 + cfg.plantedBonus) : 1.0);
        if (dist > effRange + target.cfg.radius || dist < cfg.weaponMinRange * 0.65) return;
        if (actor.flux < cfg.weaponFluxCost) {
            actor.telemetry.fluxStallTicks += 4;
            return;
        }

        const hasLos = cfg.weaponProjKind === 'aoe' || cfg.weaponProjKind === 'melee' ||
            bro.ai.game.hasLineOfSight(actor.x, actor.z, target.x, target.z, nav);
        if (!hasLos) return;

        const haste = Math.max(0.25, (actor.hasteTimer > 0 ? 1.25 : 1.0) * (actor.overdriveTimer > 0 ? (1 + cfg.secondaryPower) : 1.0));
        actor.weaponCd = cfg.weaponCd / haste;
        actor.flux -= cfg.weaponFluxCost;
        actor.heat += cfg.weaponHeatGen;
        actor.recoil = 1.0;
        actor.telemetry.shotsFired++;

        const isCrit = rng() < cfg.critChance;
        actor.turretYaw = Math.atan2(target.x - actor.x, -(target.z - actor.z));

        if (cfg.weaponProjKind === 'melee' || cfg.weaponProjKind === 'beam' || cfg.weaponProjKind === 'chain' || cfg.weaponProjKind === 'cone') {
            actor.telemetry.shotsHit++;
            const dealt = applyDamage(actor, target, cfg.weaponDmg, cfg.weaponDmgKind, cfg.weaponArmorPen, isCrit);
            if (cfg.weaponLeechRatio > 0 && dealt > 0) {
                const before = actor.hp;
                actor.hp = Math.min(actor.maxHp, actor.hp + dealt * cfg.weaponLeechRatio);
                actor.telemetry.healingDone += (actor.hp - before);
            }
            if (cfg.weaponTag) applyTag(actor, target, cfg.weaponTag, 1);
            if (cfg.weaponProjKind === 'chain' || cfg.weaponProjKind === 'cone') {
                // Splash secondary hit to nearby enemies in PvE swarms
                for (let i = 0; i < actors.length; i++) {
                    const u = actors[i];
                    if (!u.alive || u.team === actor.team || u === target) continue;
                    const d2 = Math.hypot(u.x - target.x, u.z - target.z);
                    if (d2 <= 3.6) {
                        applyDamage(actor, u, cfg.weaponDmg * 0.55, cfg.weaponDmgKind, cfg.weaponArmorPen, false);
                        if (cfg.weaponTag) applyTag(actor, u, cfg.weaponTag, 1);
                    }
                }
            }
            pushFx(cfg.weaponProjKind, actor.x, actor.z, target.x, target.z, [0.4, 0.9, 1.0], 0.9);
            fireSlots(actor, target, EVENT_BITS.on_hit | (isCrit ? EVENT_BITS.on_crit : 0));
        } else {
            // Projectile or AoE mortar using native computeLeadAim
            const lead = bro.ai.game.computeLeadAim(
                actor.x, 1.0, actor.z,
                target.x, 1.0, target.z,
                target.vx, 0, target.vz,
                cfg.weaponProjSpeed
            );
            let dirX = target.x - actor.x;
            let dirZ = target.z - actor.z;
            if (lead && lead.valid) {
                dirX = Math.sin(lead.yaw);
                dirZ = -Math.cos(lead.yaw);
            } else {
                const dn = Math.max(0.01, Math.hypot(dirX, dirZ));
                dirX /= dn; dirZ /= dn;
            }
            projectiles.push({
                team: actor.team, source: actor, target: null,
                x: actor.x, z: actor.z,
                vx: dirX * cfg.weaponProjSpeed, vz: dirZ * cfg.weaponProjSpeed,
                speed: cfg.weaponProjSpeed,
                radius: cfg.weaponProjKind === 'aoe' ? 0.55 : 0.42,
                ttl: (effRange + 2.5) / Math.max(5, cfg.weaponProjSpeed),
                kind: 'primary',
                dmg: cfg.weaponDmg, dmgKind: cfg.weaponDmgKind,
                armorPen: cfg.weaponArmorPen, isCrit,
                aoeRadius: cfg.weaponAoeRadius,
                slowSec: cfg.weaponSlowSec,
                tag: cfg.weaponTag,
            });
        }

        if (actor.heat >= cfg.heatMax && !actor.overheated) triggerOverheat(actor);
    }

    function steerActor(actor, target, dist, dt) {
        const cfg = actor.cfg;
        const doc = cfg.doctrine;
        const effRange = cfg.weaponRange * (actor.isPlanted ? (1 + cfg.plantedBonus) : 1.0);
        const desiredDist = clamp(effRange * doc.prefRangeRatio, Math.max(1.8, cfg.weaponMinRange + 0.6), effRange - 0.5);

        // Siege anchor planting when at range and has LOS
        const hasLos = cfg.weaponProjKind === 'aoe' || bro.ai.game.hasLineOfSight(actor.x, actor.z, target.x, target.z, nav);
        if (cfg.plantedBonus > 0 && dist <= cfg.weaponRange * 1.15 && dist >= cfg.weaponMinRange && hasLos) {
            actor.plantedTimer += dt;
            if (actor.plantedTimer >= 0.45) {
                actor.isPlanted = true;
                actor.telemetry.plantedTicks++;
                actor.agent.stop();
                return;
            }
        } else {
            actor.plantedTimer = 0;
            actor.isPlanted = false;
        }

        // Locomotion blink thruster dash
        if (cfg.dashCd > 0 && actor.dashCd <= 0 && !actor.overheated) {
            const wantGapClose = (doc.id === 'assassin' || doc.id === 'brawl') && dist > effRange + 1.5;
            const wantEscape = doc.id === 'kite' && dist < 4.5;
            if (wantGapClose || wantEscape) {
                actor.dashCd = cfg.dashCd;
                const dx = target.x - actor.x;
                const dz = target.z - actor.z;
                const d = Math.max(0.1, Math.hypot(dx, dz));
                const sign = wantEscape ? -1 : 1;
                const safe = pushOutOfPillars(actor.x + (dx / d) * sign * cfg.dashDist, actor.z + (dz / d) * sign * cfg.dashDist, cfg.radius);
                actor.telemetry.displacementMeters += Math.hypot(safe.x - actor.x, safe.z - actor.z);
                actor.x = safe.x; actor.z = safe.z;
                actor.agent.setPosition(safe.x, safe.z);
                fireSlots(actor, target, EVENT_BITS.on_dash);
                return;
            }
        }

        const speedScale = (actor.slowTimer > 0 ? 0.58 : 1.0) * (actor.hasteTimer > 0 ? 1.2 : 1.0);
        actor.agent.setSpeed(cfg.moveSpeed * speedScale);

        let gx = target.x;
        let gz = target.z;
        if (!hasLos) {
            // Path around pillars to restore LOS
            gx = target.x;
            gz = target.z;
        } else if (dist < desiredDist - 1.2) {
            // Backpedal + strafe
            const dx = actor.x - target.x;
            const dz = actor.z - target.z;
            const d = Math.max(0.1, Math.hypot(dx, dz));
            const strafeSign = (actor.id & 1) ? 1 : -1;
            const perpX = -dz / d * strafeSign;
            const perpZ = dx / d * strafeSign;
            gx = actor.x + (dx / d) * 4.5 + perpX * 3.0 * doc.flankAngle;
            gz = actor.z + (dz / d) * 4.5 + perpZ * 3.0 * doc.flankAngle;
        } else if (dist <= desiredDist + 1.4) {
            // Strafe orbit at preferred range
            const dx = actor.x - target.x;
            const dz = actor.z - target.z;
            const d = Math.max(0.1, Math.hypot(dx, dz));
            const strafeSign = (Math.floor(elapsed * 0.35) + actor.id) % 2 === 0 ? 1 : -1;
            gx = target.x + (dx / d) * desiredDist + (-dz / d) * strafeSign * 2.8 * (0.4 + doc.flankAngle);
            gz = target.z + (dz / d) * desiredDist + (dx / d) * strafeSign * 2.8 * (0.4 + doc.flankAngle);
        }

        const safeGoal = pushOutOfPillars(gx, gz, cfg.radius + 0.15);
        actor.agent.setTarget(safeGoal.x, safeGoal.z);
    }

    function step(dt = 1 / 60) {
        if (done) return true;
        elapsed += dt;

        // Tick FX decay
        for (let i = fxEvents.length - 1; i >= 0; i--) {
            fxEvents[i].ttl -= dt;
            if (fxEvents[i].ttl <= 0) fxEvents.splice(i, 1);
        }

        // Update actors
        for (let i = 0; i < actors.length; i++) {
            const a = actors[i];
            if (!a.alive) continue;
            a.telemetry.totalTicks++;

            // Timers & regen
            a.weaponCd = Math.max(0, a.weaponCd - dt);
            a.secCd = Math.max(0, a.secCd - dt);
            a.dashCd = Math.max(0, a.dashCd - dt);
            a.slotCd0 = Math.max(0, a.slotCd0 - dt);
            a.slotCd1 = Math.max(0, a.slotCd1 - dt);
            a.slotCd2 = Math.max(0, a.slotCd2 - dt);
            a.stunTimer = Math.max(0, a.stunTimer - dt);
            a.slowTimer = Math.max(0, a.slowTimer - dt);
            a.hasteTimer = Math.max(0, a.hasteTimer - dt);
            a.cloakTimer = Math.max(0, a.cloakTimer - dt);
            a.overdriveTimer = Math.max(0, a.overdriveTimer - dt);
            a.recoil = Math.max(0, a.recoil - dt * 5.0);

            if (a.shieldTimer > 0) {
                a.shieldTimer -= dt;
                if (a.shieldTimer <= 0) a.shield = 0;
            }
            if (a.naniteTimer > 0) {
                a.naniteTimer -= dt;
                const before = a.hp;
                a.hp = Math.min(a.maxHp, a.hp + a.naniteHps * dt);
                a.telemetry.healingDone += (a.hp - before);
            }

            // Dual-pool Flux & Heat
            a.flux = Math.min(a.cfg.fluxMax, a.flux + a.cfg.fluxRegen * dt);
            if (a.flux < a.cfg.weaponFluxCost) a.telemetry.fluxStallTicks++;

            const coolRate = a.overheated ? a.cfg.heatDissipate * 1.85 : a.cfg.heatDissipate;
            a.heat = Math.max(0, a.heat - coolRate * dt);
            if (a.overheated) {
                a.overheatTimer -= dt;
                if (a.overheatTimer <= 0 || a.heat <= a.cfg.heatMax * 0.25) {
                    a.overheated = false;
                    a.overheatTimer = 0;
                    const target0 = findNearestEnemy(a);
                    fireSlots(a, target0 || a, EVENT_BITS.on_overheat_vent);
                }
            }

            // DoTs
            for (let dIdx = a.dots.length - 1; dIdx >= 0; dIdx--) {
                const dot = a.dots[dIdx];
                dot.timer -= dt;
                applyDamage(dot.source, a, dot.dmgPerSec * dt, 'energy', 0.05);
                if (dot.timer <= 0 || !a.alive) a.dots.splice(dIdx, 1);
            }
            if (!a.alive) continue;

            // Tag decay
            let tagDirty = false;
            for (const [k, v] of a.tags.entries()) {
                v.timer -= dt;
                if (v.timer <= 0) { a.tags.delete(k); tagDirty = true; }
            }
            if (tagDirty) refreshPrimaryTag(a);

            const target = findNearestEnemy(a);
            if (!target) continue;
            const dist = Math.hypot(target.x - a.x, target.z - a.z);
            a.telemetry.avgRangeSum += dist;
            a.telemetry.rangeSamples++;

            if (a.stunTimer > 0) {
                a.agent.stop();
                continue;
            }

            a.periodicTimer -= dt;
            if (a.periodicTimer <= 0) {
                a.periodicTimer = 2.0;
                fireSlots(a, target, EVENT_BITS.periodic_2s);
            }

            trySecondary(a, target, dist);
            firePrimary(a, target, dist);
            steerActor(a, target, dist, dt);
        }

        // Advance native ORCA + NavGrid steering
        world.tick(dt);
        for (let i = 0; i < actors.length; i++) {
            const a = actors[i];
            if (!a.alive) continue;
            const safe = pushOutOfPillars(a.agent.x, a.agent.z, a.cfg.radius);
            if (safe.x !== a.agent.x || safe.z !== a.agent.z) a.agent.setPosition(safe.x, safe.z);
            a.vx = (safe.x - a.x) / Math.max(1e-4, dt);
            a.vz = (safe.z - a.z) / Math.max(1e-4, dt);
            a.x = safe.x;
            a.z = safe.z;
            if (Math.hypot(a.vx, a.vz) > 0.25) a.yaw = a.agent.yaw;
        }

        // Step projectiles
        for (let i = projectiles.length - 1; i >= 0; i--) {
            const p = projectiles[i];
            p.ttl -= dt;
            if (p.target && p.target.alive) {
                const dx = p.target.x - p.x;
                const dz = p.target.z - p.z;
                const dn = Math.max(0.01, Math.hypot(dx, dz));
                p.vx = (dx / dn) * p.speed;
                p.vz = (dz / dn) * p.speed;
            }
            p.x += p.vx * dt;
            p.z += p.vz * dt;
            let remove = p.ttl <= 0 || hitPillar(p.x, p.z, 0.12) ||
                Math.abs(p.x) > ARENA_BOUNDS.maxX || Math.abs(p.z) > ARENA_BOUNDS.maxZ;

            if (!remove) {
                for (let j = 0; j < actors.length; j++) {
                    const u = actors[j];
                    if (!u.alive || u.team === p.team) continue;
                    if (Math.hypot(u.x - p.x, u.z - p.z) <= u.cfg.radius + p.radius) {
                        if (p.kind === 'primary') {
                            p.source.telemetry.shotsHit++;
                            if (p.aoeRadius > 0) {
                                for (let k = 0; k < actors.length; k++) {
                                    const t2 = actors[k];
                                    if (!t2.alive || t2.team === p.team) continue;
                                    if (Math.hypot(t2.x - p.x, t2.z - p.z) <= p.aoeRadius + t2.cfg.radius) {
                                        applyDamage(p.source, t2, p.dmg, p.dmgKind, p.armorPen, p.isCrit);
                                        if (p.tag) applyTag(p.source, t2, p.tag, 1);
                                    }
                                }
                                pushFx('aoe', p.x, p.z, p.x, p.z, [1.0, 0.55, 0.15], p.aoeRadius);
                            } else {
                                applyDamage(p.source, u, p.dmg, p.dmgKind, p.armorPen, p.isCrit);
                                if (p.slowSec > 0) {
                                    u.slowTimer = Math.max(u.slowTimer, p.slowSec);
                                    p.source.telemetry.ccSeconds += p.slowSec * 0.4;
                                }
                                if (p.tag) applyTag(p.source, u, p.tag, 1);
                            }
                            fireSlots(p.source, u, EVENT_BITS.on_hit | (p.isCrit ? EVENT_BITS.on_crit : 0));
                        } else {
                            applyEffector(p.source, u, p.power, p.ef, p.tag, p.aoeRadius);
                        }
                        remove = true;
                        break;
                    }
                }
            }
            if (remove) projectiles.splice(i, 1);
        }

        // Step zones
        for (let i = zones.length - 1; i >= 0; i--) {
            const z = zones[i];
            z.ttl -= dt;
            z.tickTimer -= dt;
            if (z.tickTimer <= 0) {
                z.tickTimer = 0.65;
                applyEffector(z.source, { x: z.x, z: z.z, alive: true, team: 1 - z.team }, z.power, z.ef, z.tag, z.radius);
            }
            if (z.ttl <= 0) zones.splice(i, 1);
        }

        // Step turrets
        for (let i = turrets.length - 1; i >= 0; i--) {
            const tr = turrets[i];
            tr.ttl -= dt;
            tr.fireCd -= dt;
            if (tr.fireCd <= 0) {
                tr.fireCd = 0.75;
                let nearest = null, bestD = tr.range;
                for (let j = 0; j < actors.length; j++) {
                    const u = actors[j];
                    if (!u.alive || u.team === tr.team) continue;
                    const d = Math.hypot(u.x - tr.x, u.z - tr.z);
                    if (d < bestD) { bestD = d; nearest = u; }
                }
                if (nearest) {
                    applyDamage(tr.source, nearest, tr.dmg, 'energy', 0.08);
                    pushFx('beam', tr.x, tr.z, nearest.x, nearest.z, [0.35, 0.95, 0.85], 0.4);
                }
            }
            if (tr.ttl <= 0) turrets.splice(i, 1);
        }

        // Termination check
        let aliveA = 0, aliveB = 0, hpSumA = 0, hpMaxA = 0, hpSumB = 0, hpMaxB = 0;
        for (let i = 0; i < actors.length; i++) {
            const a = actors[i];
            if (a.team === 0) { if (a.alive) aliveA++; hpSumA += a.hp; hpMaxA += a.maxHp; }
            else { if (a.alive) aliveB++; hpSumB += a.hp; hpMaxB += a.maxHp; }
        }
        if (aliveA === 0 || aliveB === 0 || elapsed >= maxDurationSec) {
            done = true;
            if (aliveA > 0 && aliveB === 0) winner = 0;
            else if (aliveB > 0 && aliveA === 0) winner = 1;
            else {
                const rA = hpSumA / Math.max(1, hpMaxA);
                const rB = hpSumB / Math.max(1, hpMaxB);
                winner = Math.abs(rA - rB) < 0.01 ? -1 : (rA > rB ? 0 : 1);
            }
        }
        return done;
    }

    function destroy() {
        for (let i = 0; i < actors.length; i++) actors[i].agent.destroy();
    }

    return {
        step,
        destroy,
        getState() {
            return { elapsed, done, winner, actors, projectiles, zones, turrets, fxEvents };
        },
        getSummary() {
            const a0 = actors[0];
            const b0 = actors.find(u => u.team === 1) || actors[actors.length - 1];
            return {
                winner,
                durationSec: elapsed,
                hpRatioA: a0 ? a0.hp / Math.max(1, a0.maxHp) : 0,
                hpRatioB: b0 ? b0.hp / Math.max(1, b0.maxHp) : 0,
                telemetryA: a0 ? finalizeTelemetry(a0) : null,
                telemetryB: b0 ? finalizeTelemetry(b0) : null,
            };
        },
    };
}

export function runDuel1v1(compA, compB, opts = {}) {
    const sess = createArenaSession([compA], [compB], {
        seed: opts.seed ?? 101,
        maxDurationSec: opts.maxDurationSec ?? 40.0,
        recordFx: false,
    });
    const dt = 1 / 60;
    while (!sess.step(dt)) { /* run headless */ }
    const summary = sess.getSummary();
    sess.destroy();
    return summary;
}

export { runPveGauntlet } from './pve_gauntlet.js';
