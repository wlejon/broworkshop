// sim.js — Overlapping Two-Loop PvE MOBA Siege Dungeon on `bro.ai.game`.
//
// No DOM and no SceneGraph here: pure deterministic simulation domain.
//   - Outer/Inner Loop Overlap: the player's RPG Character is a live compiled
//     Part assembly (`compileCharacterBuild` -> flat JS -> Brass SSA MIR) that
//     can be hot-rewired, SMT-repaired, or Reflex-synthesized mid-match as
//     Jungle Rune Guardians and Citadel Siege Waves drop new Parts & Reactor
//     capacity.
//   - Native `bro.ai.game` substrate: `NavGrid` A*, `AIWorld` 60 Hz ORCA local
//     avoidance, 2 siege lanes (Top & Bot), Central Jungle Guardian Pit,
//     Bastion Towers, Sanctuary & Citadel Cores (no enemy heroes — pure PvE
//     tactical dungeon).

import { seededRandom } from '/lib/arcade/random.js';
import {
    STARTER_BUILDS,
    DUNGEON_PART_DROPS,
    CARRIER_PARTS,
    EFFECTOR_PARTS,
    cloneBuild,
    compileSubPartContract,
} from '/app/parts.js';
import { compileCharacterBuild, repairSlotWithSmt } from '/app/compiler.js';
import { createPartRuntimeBridge } from '/app/sim_runtime.js';

export const ARENA_HALF_X = 28;
export const ARENA_HALF_Z = 18;
export const TEAM_ALLY = 0;
export const TEAM_CITADEL = 1;
export const TEAM_JUNGLE = 2;

export const MAP_OBSTACLES = [
    // Upper and lower jungle divider ridges creating Top Lane, Jungle Pit, Bot Lane
    { x: -7.5, z: -5.2, hw: 3.2, hd: 1.1 },
    { x:  7.5, z: -5.2, hw: 3.2, hd: 1.1 },
    { x: -7.5, z:  5.2, hw: 3.2, hd: 1.1 },
    { x:  7.5, z:  5.2, hw: 3.2, hd: 1.1 },
    // Central jungle monolith pillars
    { x:  0.0, z:  0.0, hw: 1.3, hd: 1.3 },
];

const LANE_WAYPOINTS = {
    topAlly: [{ x: -16, z: -11.5 }, { x: 0, z: -12.0 }, { x: 14, z: -11.2 }, { x: 22.5, z: 0 }],
    botAlly: [{ x: -16, z:  11.5 }, { x: 0, z:  12.0 }, { x: 14, z:  11.2 }, { x: 22.5, z: 0 }],
    topEnemy: [{ x: 16, z: -11.5 }, { x: 0, z: -12.0 }, { x: -14, z: -11.2 }, { x: -22.5, z: 0 }],
    botEnemy: [{ x: 16, z:  11.5 }, { x: 0, z:  12.0 }, { x: -14, z:  11.2 }, { x: -22.5, z: 0 }],
};

function clamp(v, lo, hi) {
    return v < lo ? lo : v > hi ? hi : v;
}

export function createDungeonSim(opts = {}) {
    const seed = (opts.seed >>> 0) || 20261212;
    const rng = seededRandom(seed);
    const reflexForge = opts.reflexForge || null;

    const nav = bro.ai.game.createNavGrid({
        minX: -ARENA_HALF_X,
        minZ: -ARENA_HALF_Z,
        maxX: ARENA_HALF_X,
        maxZ: ARENA_HALF_Z,
        cellSize: 0.5,
        obstacles: MAP_OBSTACLES,
        padding: 0.45,
    });

    const world = bro.ai.game.createWorld();
    world.seed(seed);
    world.setAvoidance({ navGrid: nav });

    const presetId = opts.presetId && STARTER_BUILDS[opts.presetId] ? opts.presetId : 'cinder_vanguard';
    const initialBuild = cloneBuild(STARTER_BUILDS[presetId]);

    let nextEntityId = 1;

    const state = {
        seed,
        time: 0,
        wave: 0,
        over: false,
        won: false,
        kills: 0,
        towerKills: 0,
        bossKills: 0,
        essence: 120,
        xp: 0,
        nextLevelXp: 120,
        threatBudget: 16,
        lastWaveBanner: 'Wave 0 · Prepare Your Assembly',
        nav,
        world,
        build: initialBuild,
        compiled: null,
        slotFns: [],
        savedContracts: [],
        droppedRelics: [DUNGEON_PART_DROPS[0]],
        entities: new Map(),    // id -> entity record
        entityList: [],         // dense array for fast iteration
        projectiles: [],        // { id, x, z, vx, vz, tx, tz, radius, life, maxLife, kind, color, isMortar, onArrive }
        zones: [],              // { id, x, z, radius, remaining, duration, tickEvery, tickAcc, tag, teamId, onTick }
        turrets: [],            // { id, x, z, radius, remaining, duration, fireEvery, fireAcc, tag, teamId, onHit }
        beams: [],              // { x0, z0, x1, z1, life, color }
        pulses: [],             // { x, z, radius, life, maxLife, kind }
        events: [],             // drained by game.js for SFX / HUD toasts
        hero: null,
        sanctuaryId: 0,
        citadelId: 0,
        waveTimer: 1.2,
        guardianRespawnTimer: 0,
    };

    const { runtimeApi, stepCarriersAndFx } = createPartRuntimeBridge({
        state,
        nav,
        teamAlly: TEAM_ALLY,
        clampWalkable,
        applyEntityDamage: (a, t, r, k, g) => applyEntityDamage(a, t, r, k, g),
        findNearestHostile: (x, z, team, r) => findNearestHostile(x, z, team, r),
    });

    function pushEvent(type, data) {
        state.events.push(Object.assign({ type, t: state.time }, data));
        if (state.events.length > 96) state.events.shift();
    }

    function clampWalkable(x, z, fallbackX, fallbackZ) {
        const cx = clamp(x, -ARENA_HALF_X + 1.2, ARENA_HALF_X - 1.2);
        const cz = clamp(z, -ARENA_HALF_Z + 1.2, ARENA_HALF_Z - 1.2);
        if (nav.isWalkable(cx, cz)) return { x: cx, z: cz };
        for (let r = 0.6; r <= 2.4; r += 0.6) {
            const offsets = [[r, 0], [-r, 0], [0, r], [0, -r], [r, r], [-r, -r]];
            for (const [ox, oz] of offsets) {
                if (nav.isWalkable(cx + ox, cz + oz)) return { x: cx + ox, z: cz + oz };
            }
        }
        return { x: fallbackX, z: fallbackZ };
    }

    function spawnEntity(spec) {
        const id = nextEntityId++;
        const isStatic = !!spec.isStructure;
        const agent = bro.ai.game.createAgent({
            navGrid: isStatic ? undefined : nav,
            x: spec.x,
            z: spec.z,
            speed: isStatic ? 0 : spec.speed,
            radius: spec.radius || 0.55,
            id,
            teamId: spec.teamId,
            hp: spec.maxHp,
            maxHp: spec.maxHp,
            damage: spec.damage || 12,
            attackRange: spec.attackRange || 2.2,
            attacksPerSec: spec.attacksPerSec || 1.0,
            armor: spec.armor || 0,
            magicResist: spec.magicResist || 0,
            avoidance: isStatic ? false : {
                enabled: true,
                radius: spec.radius || 0.55,
                priority: spec.priority != null ? spec.priority : 0.45,
            },
        });
        world.addAgent(agent);

        const ent = {
            id,
            kind: spec.kind,
            role: spec.role || 'minion',     // 'hero' | 'minion' | 'tower' | 'core' | 'boss'
            label: spec.label || spec.kind,
            teamId: spec.teamId,
            isStructure: isStatic,
            agent,
            x: spec.x,
            z: spec.z,
            yaw: spec.yaw || 0,
            radius: spec.radius || 0.55,
            scale: spec.scale || 1.0,
            hp: spec.maxHp,
            maxHp: spec.maxHp,
            shield: spec.shield || 0,
            mana: spec.maxMana || 0,
            maxMana: spec.maxMana || 0,
            manaRegen: spec.manaRegen || 0,
            baseSpeed: isStatic ? 0 : spec.speed,
            armor: spec.armor || 0,
            magicResist: spec.magicResist || 0,
            attackDamage: spec.damage || 12,
            attackRange: spec.attackRange || 2.2,
            attacksPerSec: spec.attacksPerSec || 1.0,
            attackCd: 0,
            bountyEssence: spec.bountyEssence || 14,
            bountyXp: spec.bountyXp || 18,
            affix: spec.affix || 'None',
            waypoints: spec.waypoints || null,
            wpIndex: 0,
            homeX: spec.x,
            homeZ: spec.z,
            alive: true,
            tags: new Map(), // tagName -> { stacks, remainingMs, dotDps, slowPct, sourceId }
            hitFlash: 0,
        };
        state.entities.set(id, ent);
        state.entityList.push(ent);
        return ent;
    }

    // ── Damage, Mitigation, Kill Rewards & Passive Part Triggers ─────────────

    function applyEntityDamage(attackerId, targetId, rawAmount, dmgKind, gen = 0) {
        const target = state.entities.get(targetId);
        if (!target || !target.alive || rawAmount <= 0) return 0;

        // Enemy Citadel Core has fortified plating while any enemy Bastion Tower stands
        let amount = rawAmount;
        if (target.id === state.citadelId) {
            const standingBastions = state.entityList.filter(
                (e) => e.alive && e.teamId === TEAM_CITADEL && e.role === 'tower'
            ).length;
            if (standingBastions > 0) amount *= 0.35;
        }

        let resist = 0;
        if (dmgKind === 'physical') resist = Math.max(0, target.armor);
        else if (dmgKind === 'magical') resist = Math.max(0, target.magicResist);

        let dealt = amount * (100 / (100 + resist));
        if (target.shield > 0) {
            const absorbed = Math.min(target.shield, dealt);
            target.shield -= absorbed;
            dealt -= absorbed;
        }
        target.hp = Math.max(0, target.hp - dealt);
        target.hitFlash = 0.16;

        // Fire hero `on_damaged` passive Parts when hero takes damage
        if (state.hero && target.id === state.hero.id && dealt > 1 && gen < 3) {
            const atk = state.entities.get(attackerId);
            firePassiveTrigger('on_damaged', atk ? atk.x : target.x, atk ? atk.z : target.z, attackerId, gen + 1);
        }

        if (target.hp <= 0) {
            handleEntityDeath(attackerId, target, gen);
        }
        return dealt;
    }

    function handleEntityDeath(killerId, victim, gen) {
        if (!victim.alive) return;
        victim.alive = false;
        world.removeAgent(victim.agent);
        victim.agent.destroy();
        state.pulses.push({ x: victim.x, z: victim.z, radius: victim.radius * 2.2, life: 0.38, maxLife: 0.38, kind: 'kill' });

        if (victim.id === state.citadelId) {
            state.over = true;
            state.won = true;
            pushEvent('victory', { wave: state.wave });
            return;
        }
        if (victim.id === state.sanctuaryId) {
            state.over = true;
            state.won = false;
            pushEvent('defeat', { wave: state.wave });
            return;
        }
        if (state.hero && victim.id === state.hero.id) {
            // Hero respawns at Allied Sanctuary after brief penalty, preserving dungeon run!
            state.hero.alive = true;
            state.hero.respawnTimer = 4.5;
            pushEvent('hero_down', {});
            return;
        }

        // Reward player for enemy & jungle kills
        if (victim.teamId !== TEAM_ALLY) {
            const heroInvolved = killerId === state.hero.id ||
                Math.hypot(victim.x - state.hero.x, victim.z - state.hero.z) < 16;
            if (heroInvolved) {
                state.kills++;
                state.essence += victim.bountyEssence;
                grantHeroXp(victim.bountyXp);
            }
            if (victim.role === 'tower') {
                state.towerKills++;
                state.essence += 90;
                state.build.bonusStats.reactorBonus = (state.build.bonusStats.reactorBonus | 0) + 6;
                recompileHeroBuild();
                pushEvent('tower_destroyed', { label: victim.label });
            } else if (victim.role === 'boss') {
                state.bossKills++;
                state.guardianRespawnTimer = 26;
                const drop = DUNGEON_PART_DROPS[state.bossKills % DUNGEON_PART_DROPS.length];
                if (!state.droppedRelics.some((d) => d.id === drop.id)) {
                    state.droppedRelics.push(drop);
                }
                state.build.bonusStats.reactorBonus = (state.build.bonusStats.reactorBonus | 0) + drop.reactorGain;
                recompileHeroBuild();
                pushEvent('boss_relic', { title: drop.title, reactorGain: drop.reactorGain });
            }
            if (killerId === state.hero.id && gen < 3) {
                firePassiveTrigger('on_kill', victim.x, victim.z, 0, gen + 1);
            }
        }
    }

    function grantHeroXp(amount) {
        state.xp += amount;
        while (state.xp >= state.nextLevelXp && state.hero.level < 12) {
            state.xp -= state.nextLevelXp;
            state.hero.level++;
            state.nextLevelXp = Math.round(state.nextLevelXp * 1.32);
            recompileHeroBuild(true);
            pushEvent('level_up', { level: state.hero.level });
        }
    }

    // ── Hero Setup & Live Mid-Match Part Recompilation ───────────────────────

    function initStructuresAndHero() {
        const sanctuary = spawnEntity({
            kind: 'sanctuary_core', role: 'core', label: 'Allied Sanctuary',
            teamId: TEAM_ALLY, isStructure: true, x: -23.5, z: 0,
            radius: 1.9, scale: 1.8, maxHp: 2600, armor: 25, magicResist: 25,
            damage: 52, attackRange: 8.5, attacksPerSec: 1.1,
        });
        state.sanctuaryId = sanctuary.id;

        spawnEntity({
            kind: 'ally_tower', role: 'tower', label: 'Allied North Tower',
            teamId: TEAM_ALLY, isStructure: true, x: -11.5, z: -10.8,
            radius: 1.15, scale: 1.3, maxHp: 1250, armor: 22, magicResist: 20,
            damage: 46, attackRange: 8.2, attacksPerSec: 1.05,
        });
        spawnEntity({
            kind: 'ally_tower', role: 'tower', label: 'Allied South Tower',
            teamId: TEAM_ALLY, isStructure: true, x: -11.5, z: 10.8,
            radius: 1.15, scale: 1.3, maxHp: 1250, armor: 22, magicResist: 20,
            damage: 46, attackRange: 8.2, attacksPerSec: 1.05,
        });

        const citadel = spawnEntity({
            kind: 'citadel_core', role: 'core', label: 'Iron Citadel Core',
            teamId: TEAM_CITADEL, isStructure: true, x: 23.5, z: 0,
            radius: 2.1, scale: 2.0, maxHp: 3200, armor: 30, magicResist: 30,
            damage: 58, attackRange: 9.0, attacksPerSec: 1.15, bountyEssence: 300, bountyXp: 200,
        });
        state.citadelId = citadel.id;

        spawnEntity({
            kind: 'enemy_tower', role: 'tower', label: 'Citadel North Bastion',
            teamId: TEAM_CITADEL, isStructure: true, x: 11.5, z: -10.8,
            radius: 1.2, scale: 1.35, maxHp: 1350, armor: 26, magicResist: 24,
            damage: 48, attackRange: 8.2, attacksPerSec: 1.0, bountyEssence: 110, bountyXp: 110,
        });
        spawnEntity({
            kind: 'enemy_tower', role: 'tower', label: 'Citadel South Bastion',
            teamId: TEAM_CITADEL, isStructure: true, x: 11.5, z: 10.8,
            radius: 1.2, scale: 1.35, maxHp: 1350, armor: 26, magicResist: 24,
            damage: 48, attackRange: 8.2, attacksPerSec: 1.0, bountyEssence: 110, bountyXp: 110,
        });

        const heroEnt = spawnEntity({
            kind: 'hero', role: 'hero', label: initialBuild.name,
            teamId: TEAM_ALLY, isStructure: false, x: -19.5, z: 0,
            radius: 0.62, scale: 1.15, speed: 5.8, maxHp: 760, maxMana: 220,
            armor: 24, magicResist: 20, damage: 36, attackRange: 4.0, attacksPerSec: 1.2,
            priority: 0.88,
        });
        heroEnt.level = 1;
        heroEnt.respawnTimer = 0;
        heroEnt.slotCds = [0, 0, 0, 0, 0, 0];
        heroEnt.focusTargetId = 0;
        state.hero = heroEnt;

        spawnJungleGuardians();
        recompileHeroBuild(true);
    }

    function spawnJungleGuardians() {
        const spots = [
            { x: 0, z: -3.1, label: 'North Rune Guardian' },
            { x: 0, z:  3.1, label: 'South Rune Guardian' },
        ];
        for (const sp of spots) {
            const already = state.entityList.some(
                (e) => e.alive && e.role === 'boss' && Math.hypot(e.x - sp.x, e.z - sp.z) < 3.5
            );
            if (already) continue;
            const scaleLvl = 1 + state.wave * 0.14;
            spawnEntity({
                kind: 'rune_guardian', role: 'boss', label: sp.label,
                teamId: TEAM_JUNGLE, isStructure: false, x: sp.x, z: sp.z,
                radius: 0.92, scale: 1.45, speed: 3.6,
                maxHp: Math.round(520 * scaleLvl),
                armor: 22, magicResist: 22,
                damage: Math.round(26 * scaleLvl),
                attackRange: 2.5, attacksPerSec: 0.95,
                bountyEssence: 130, bountyXp: 125, priority: 0.8,
            });
        }
    }

    function recompileHeroBuild(healDelta = false) {
        const hero = state.hero;
        const compiled = compileCharacterBuild(state.build, hero.level);
        state.compiled = compiled;
        state.slotFns = compiled.bindRuntime(runtimeApi);

        const st = compiled.stats;
        runtimeApi.might = st.might;
        runtimeApi.mind = st.mind;
        runtimeApi.vitality = st.vitality;
        runtimeApi.spellAmpPct = st.spellAmpPct;

        const hpRatio = hero.maxHp > 0 ? hero.hp / hero.maxHp : 1;
        const manaRatio = hero.maxMana > 0 ? hero.mana / hero.maxMana : 1;
        hero.maxHp = st.maxHp;
        hero.maxMana = st.maxMana;
        hero.hp = healDelta ? Math.min(st.maxHp, Math.max(hero.hp, st.maxHp * hpRatio) + 45) : st.maxHp * hpRatio;
        hero.mana = healDelta ? st.maxMana : st.maxMana * manaRatio;
        hero.manaRegen = st.manaRegen;
        hero.onHitMana = st.onHitMana;
        hero.armor = st.armor;
        hero.magicResist = st.magicResist;
        hero.attackDamage = st.attackDamage;
        hero.attackRange = st.attackRange;
        hero.attacksPerSec = st.attacksPerSec;
        hero.baseSpeed = st.moveSpeed;
        if (hero.respawnTimer <= 0) {
            hero.agent.setSpeed(st.moveSpeed);
        }
        pushEvent('build_compiled', {
            totalPower: compiled.totalPower,
            reactorCap: compiled.reactorCap,
            allValid: compiled.allValid,
        });
        return compiled;
    }

    // ── Player Controls & Active / Passive Slot Invocation ───────────────────

    function firePassiveTrigger(triggerKind, tx, tz, targetId, gen = 1) {
        const hero = state.hero;
        if (!hero || !hero.alive || hero.respawnTimer > 0) return;
        const reports = state.compiled.slotReports;
        for (let i = 0; i < reports.length; i++) {
            const rep = reports[i];
            if (rep.trigger !== triggerKind) continue;
            if (hero.slotCds[i] > 0) continue;
            hero.slotCds[i] = rep.cdSec;
            state.slotFns[i](hero.id, hero.x, hero.z, tx, tz, targetId, gen);
            pushEvent('proc', { slot: rep.slot, trigger: triggerKind });
        }
    }

    function castActiveSlot(slotIndex, aimX, aimZ) {
        const hero = state.hero;
        if (!hero || !hero.alive || hero.respawnTimer > 0) return { ok: false, reason: 'down' };
        const rep = state.compiled.slotReports[slotIndex];
        if (!rep || !rep.isActive) return { ok: false, reason: 'passive_slot' };
        if (!rep.valid) return { ok: false, reason: 'smt_fault' };
        if (hero.slotCds[slotIndex] > 0) return { ok: false, reason: 'cooldown' };
        if (hero.mana < rep.manaCost) return { ok: false, reason: 'mana' };

        let tx = aimX;
        let tz = aimZ;
        if (tx == null || tz == null) {
            const near = findNearestHostile(hero.x, hero.z, TEAM_ALLY, 14);
            if (near) {
                tx = near.x;
                tz = near.z;
            } else {
                tx = hero.x + Math.cos(hero.yaw) * 7;
                tz = hero.z + Math.sin(hero.yaw) * 7;
            }
        }

        hero.mana -= rep.manaCost;
        hero.slotCds[slotIndex] = rep.cdSec;
        hero.yaw = Math.atan2(tz - hero.z, tx - hero.x);
        state.slotFns[slotIndex](hero.id, hero.x, hero.z, tx, tz, 0, 0);
        pushEvent('cast', { slot: rep.slot, name: rep.name });
        return { ok: true, slot: rep.slot };
    }

    function commandHeroMove(x, z, focusTargetId = 0) {
        const hero = state.hero;
        if (!hero || hero.respawnTimer > 0) return;
        const dst = clampWalkable(x, z, hero.x, hero.z);
        hero.focusTargetId = focusTargetId | 0;
        hero.agent.setTarget(dst.x, dst.z);
    }

    function stepHeroDirectMove(moveX, moveZ, dt) {
        const hero = state.hero;
        if (!hero || hero.respawnTimer > 0) return;
        const len = Math.hypot(moveX, moveZ);
        if (len < 1e-3) return;
        hero.focusTargetId = 0;
        const ux = moveX / len;
        const uz = moveZ / len;
        const spd = hero.agent.speed || hero.baseSpeed;
        const dst = clampWalkable(hero.x + ux * spd * dt * 1.05, hero.z + uz * spd * dt * 1.05, hero.x, hero.z);
        hero.agent.clearTarget();
        hero.agent.setPosition(dst.x, dst.z);
        hero.x = dst.x;
        hero.z = dst.z;
        hero.yaw = Math.atan2(uz, ux);
    }

    // ── Mid-Match Character Forge Operations ─────────────────────────────────

    function classifyDominantStyle() {
        let kinetic = 0, arcane = 0, turret = 0;
        for (const s of state.build.slots) {
            if (CARRIER_PARTS[s.carrier] && CARRIER_PARTS[s.carrier].isTurret) turret += 2;
            const eff = EFFECTOR_PARTS[s.effector];
            if (eff && eff.dmgKind === 'physical') kinetic++;
            if (eff && eff.dmgKind === 'magical') arcane++;
        }
        if (state.wave >= 5) return 'late_siege';
        if (turret >= 2) return 'turret_nest';
        return kinetic > arcane ? 'kinetic_spam' : 'arcane_aoe';
    }

    function updateSlotSpec(slotIndex, patch, autoRepair = true) {
        const slot = state.build.slots[slotIndex];
        if (!slot) return null;
        Object.assign(slot, patch);
        if (slot.tag) {
            slot.tag = String(slot.tag).trim() || 'CinderMark';
            if (!state.build.customTags.includes(slot.tag)) {
                state.build.customTags.push(slot.tag);
            }
        }
        if (autoRepair) {
            const tempCompiled = compileCharacterBuild(state.build, state.hero.level);
            const otherPwr = tempCompiled.totalPower - tempCompiled.contracts[slotIndex].powerDraw;
            const rep = repairSlotWithSmt(slot, tempCompiled.stats, otherPwr);
            Object.assign(slot, rep.repaired);
        }
        return recompileHeroBuild(false);
    }

    function repairAllSlotsWithSmt() {
        for (let i = 0; i < state.build.slots.length; i++) {
            const c = compileCharacterBuild(state.build, state.hero.level);
            const otherPwr = c.totalPower - c.contracts[i].powerDraw;
            const rep = repairSlotWithSmt(state.build.slots[i], c.stats, otherPwr);
            Object.assign(state.build.slots[i], rep.repaired);
        }
        return recompileHeroBuild(false);
    }

    function saveSlotAsCompositeContract(slotIndex, customName) {
        const slot = state.build.slots[slotIndex];
        if (!slot) return null;
        const contract = compileSubPartContract(slot, customName || slot.name);
        const existing = state.savedContracts.findIndex((c) => c.id === contract.id);
        if (existing >= 0) state.savedContracts[existing] = contract;
        else state.savedContracts.push(contract);
        return contract;
    }

    function applyRelicDropToSlot(relicId, slotIndex) {
        const relic = state.droppedRelics.find((d) => d.id === relicId);
        if (!relic) return null;
        return updateSlotSpec(slotIndex, Object.assign({ name: relic.title.replace('Relic Assembly: ', '') }, relic.partPatch), true);
    }

    function upgradeAttribute(attrName) {
        const cost = 45;
        if (state.essence < cost) return false;
        if (!['might', 'mind', 'vitality', 'haste'].includes(attrName)) return false;
        state.essence -= cost;
        state.build.bonusStats[attrName] = (state.build.bonusStats[attrName] | 0) + 3;
        recompileHeroBuild(true);
        return true;
    }

    function switchPresetBuild(newPresetId) {
        if (!STARTER_BUILDS[newPresetId]) return null;
        const bonusKeep = Object.assign({}, state.build.bonusStats);
        state.build = cloneBuild(STARTER_BUILDS[newPresetId]);
        state.build.bonusStats.reactorBonus = bonusKeep.reactorBonus | 0;
        return recompileHeroBuild(true);
    }

    // ── Wave Spawning & Unit AI Tick ─────────────────────────────────────────

    function spawnSiegeWave() {
        state.wave++;
        state.threatBudget = Math.min(52, 14 + state.wave * 3);
        const scale = 1 + (state.wave - 1) * 0.14;

        // Allied waves push Top and Bot lanes
        for (const [laneKey, zSign] of [['topAlly', -1], ['botAlly', 1]]) {
            const wps = LANE_WAYPOINTS[laneKey];
            for (let m = 0; m < 3; m++) {
                spawnEntity({
                    kind: 'ally_melee', role: 'minion', label: 'Sanctuary Guard',
                    teamId: TEAM_ALLY, x: -19.0 - m * 1.1, z: zSign * 9.5 + (rng() - 0.5),
                    radius: 0.45, scale: 0.9, speed: 4.5,
                    maxHp: Math.round(135 * scale), armor: 10, magicResist: 8,
                    damage: Math.round(14 * scale), attackRange: 1.9, attacksPerSec: 1.0,
                    waypoints: wps,
                });
            }
            spawnEntity({
                kind: 'ally_caster', role: 'minion', label: 'Sanctuary Arcanist',
                teamId: TEAM_ALLY, x: -21.2, z: zSign * 10.2,
                radius: 0.42, scale: 0.88, speed: 4.3,
                maxHp: Math.round(92 * scale), armor: 5, magicResist: 12,
                damage: Math.round(19 * scale), attackRange: 6.2, attacksPerSec: 0.95,
                waypoints: wps,
            });
        }

        // Citadel Quartermaster chooses SMT-budget-legal counter-wave via ReflexModel
        const style = classifyDominantStyle();
        const wavePkg = reflexForge
            ? reflexForge.selectCitadelWave(state.threatBudget, style)
            : { id: 'balanced_vanguard', label: 'Iron Vanguard Column', melee: 4, caster: 2, juggernaut: 0, affix: 'None' };

        const armorBonus = wavePkg.affix === 'Armored' ? 42 : wavePkg.affix === 'Colossus' ? 30 : 0;
        const resistBonus = wavePkg.affix === 'SpellWard' ? 44 : wavePkg.affix === 'Colossus' ? 30 : 0;
        const spdMul = wavePkg.affix === 'Hasted' ? 1.26 : 1.0;

        for (const [laneKey, zSign] of [['topEnemy', -1], ['botEnemy', 1]]) {
            const wps = LANE_WAYPOINTS[laneKey];
            const nMelee = Math.max(2, Math.ceil(wavePkg.melee * 0.5));
            const nCaster = Math.max(1, Math.ceil(wavePkg.caster * 0.5));
            for (let m = 0; m < nMelee; m++) {
                spawnEntity({
                    kind: 'enemy_melee', role: 'minion', label: 'Citadel Thrall',
                    teamId: TEAM_CITADEL, x: 18.8 + m * 1.1, z: zSign * 9.6 + (rng() - 0.5),
                    radius: 0.46, scale: 0.92, speed: 4.5 * spdMul,
                    maxHp: Math.round(130 * scale), armor: 10 + armorBonus, magicResist: 8 + resistBonus,
                    damage: Math.round(15 * scale), attackRange: 1.9, attacksPerSec: 1.0,
                    bountyEssence: 14, bountyXp: 18, affix: wavePkg.affix, waypoints: wps,
                });
            }
            for (let c = 0; c < nCaster; c++) {
                spawnEntity({
                    kind: 'enemy_caster', role: 'minion', label: 'Citadel Warlock',
                    teamId: TEAM_CITADEL, x: 20.8 + c * 1.0, z: zSign * 10.4,
                    radius: 0.44, scale: 0.9, speed: 4.3 * spdMul,
                    maxHp: Math.round(95 * scale), armor: 6 + armorBonus, magicResist: 14 + resistBonus,
                    damage: Math.round(20 * scale), attackRange: 6.4, attacksPerSec: 0.9,
                    bountyEssence: 17, bountyXp: 22, affix: wavePkg.affix, waypoints: wps,
                });
            }
            if (wavePkg.juggernaut > 0) {
                spawnEntity({
                    kind: 'enemy_juggernaut', role: 'minion', label: 'Siege Juggernaut',
                    teamId: TEAM_CITADEL, x: 17.5, z: zSign * 10.8,
                    radius: 0.72, scale: 1.32, speed: 3.8 * spdMul,
                    maxHp: Math.round(320 * scale),
                    shield: wavePkg.affix === 'Colossus' ? Math.round(140 * scale) : 0,
                    armor: 24 + armorBonus, magicResist: 18 + resistBonus,
                    damage: Math.round(28 * scale), attackRange: 2.3, attacksPerSec: 0.85,
                    bountyEssence: 34, bountyXp: 42, affix: wavePkg.affix, waypoints: wps,
                    priority: 0.72,
                });
            }
        }

        state.lastWaveBanner = `Wave ${state.wave} · ${wavePkg.label}` +
            (wavePkg.affix !== 'None' ? ` [${wavePkg.affix}]` : '');
        pushEvent('wave_spawn', { wave: state.wave, banner: state.lastWaveBanner, affix: wavePkg.affix });
    }

    function findNearestHostile(x, z, myTeam, maxRange) {
        let best = null;
        let bestD = maxRange;
        for (const e of state.entityList) {
            if (!e.alive || e.teamId === myTeam) continue;
            if (myTeam === TEAM_CITADEL && e.teamId === TEAM_JUNGLE) continue;
            if (myTeam === TEAM_ALLY && e.teamId === TEAM_JUNGLE && maxRange > 6.5) continue;
            if (state.hero && e.id === state.hero.id && state.hero.respawnTimer > 0) continue;
            const d = Math.hypot(e.x - x, e.z - z) - e.radius;
            if (d < bestD) {
                bestD = d;
                best = e;
            }
        }
        return best;
    }

    function stepEntityTagsAndAI(dt) {
        const dtMs = dt * 1000;
        for (const e of state.entityList) {
            if (!e.alive) continue;
            e.hitFlash = Math.max(0, e.hitFlash - dt);
            e.attackCd = Math.max(0, e.attackCd - dt);

            if (!e.isStructure && !(state.hero && e.id === state.hero.id && e.respawnTimer > 0)) {
                e.x = e.agent.x;
                e.z = e.agent.z;
            }

            // Decay open-vocab status tags, apply DoTs and dynamic moveSpeed slows
            let maxSlow = 0;
            if (e.tags.size > 0) {
                for (const [tag, rec] of e.tags) {
                    rec.remainingMs -= dtMs;
                    if (rec.dotDps > 0 && e.alive) {
                        applyEntityDamage(rec.sourceId, e.id, rec.dotDps * rec.stacks * dt, 'magical', 3);
                    }
                    if (!e.alive) break;
                    if (rec.slowPct > maxSlow) maxSlow = rec.slowPct;
                    if (rec.remainingMs <= 0) e.tags.delete(tag);
                }
            }
            if (!e.alive) continue;
            if (!e.isStructure) {
                e.agent.setSpeed(e.baseSpeed * (1 - clamp(maxSlow, 0, 70) / 100));
            }

            // Hero regen, cooldowns, auto-attack & periodic aura triggers
            if (e.role === 'hero') {
                if (e.respawnTimer > 0) {
                    e.respawnTimer -= dt;
                    if (e.respawnTimer <= 0) {
                        e.respawnTimer = 0;
                        e.hp = e.maxHp;
                        e.mana = e.maxMana;
                        e.shield = 120;
                        e.agent.setPosition(-19.5, 0);
                        e.agent.clearTarget();
                        e.x = -19.5;
                        e.z = 0;
                    }
                    continue;
                }
                e.mana = Math.min(e.maxMana, e.mana + e.manaRegen * dt);
                // Sanctuary fountain rapid mend
                if (Math.hypot(e.x - (-23.5), e.z) < 4.8) {
                    e.hp = Math.min(e.maxHp, e.hp + e.maxHp * 0.14 * dt);
                    e.mana = Math.min(e.maxMana, e.mana + e.maxMana * 0.2 * dt);
                }
                for (let i = 0; i < e.slotCds.length; i++) {
                    e.slotCds[i] = Math.max(0, e.slotCds[i] - dt);
                }
                firePassiveTrigger('aura_pulse', e.x, e.z, e.id, 1);

                // Hero basic attack (focused enemy or automatic in-range target while standing/chasing)
                let foe = e.focusTargetId ? state.entities.get(e.focusTargetId) : null;
                if (!foe || !foe.alive || foe.teamId === TEAM_ALLY) {
                    e.focusTargetId = 0;
                    foe = findNearestHostile(e.x, e.z, TEAM_ALLY, e.attackRange + 0.4);
                } else {
                    const dist = Math.hypot(foe.x - e.x, foe.z - e.z) - foe.radius;
                    if (dist > e.attackRange) {
                        e.agent.setTarget(foe.x, foe.z);
                        foe = null;
                    } else {
                        e.agent.clearTarget();
                    }
                }
                if (foe && e.attackCd <= 0) {
                    e.attackCd = 1 / Math.max(0.3, e.attacksPerSec);
                    e.yaw = Math.atan2(foe.z - e.z, foe.x - e.x);
                    e.mana = Math.min(e.maxMana, e.mana + (e.onHitMana || 4));
                    state.beams.push({ x0: e.x, z0: e.z, x1: foe.x, z1: foe.z, life: 0.12, kind: 'basic' });
                    applyEntityDamage(e.id, foe.id, e.attackDamage, 'physical', 0);
                    if (foe.alive) firePassiveTrigger('on_basic_hit', foe.x, foe.z, foe.id, 1);
                }
                continue;
            }

            // Structures (Towers & Cores)
            if (e.isStructure) {
                const foe = findNearestHostile(e.x, e.z, e.teamId, e.attackRange);
                if (foe && e.attackCd <= 0) {
                    e.attackCd = 1 / Math.max(0.1, e.attacksPerSec);
                    state.beams.push({
                        x0: e.x, z0: e.z, x1: foe.x, z1: foe.z, life: 0.18,
                        kind: e.teamId === TEAM_ALLY ? 'ally_tower' : 'enemy_tower',
                    });
                    applyEntityDamage(e.id, foe.id, e.attackDamage, 'physical', 1);
                }
                continue;
            }

            // Jungle Rune Guardians (aggro only when hero enters pit, leash back to altar)
            if (e.role === 'boss') {
                const hero = state.hero;
                const dHero = hero && hero.respawnTimer <= 0 ? Math.hypot(hero.x - e.x, hero.z - e.z) : 99;
                const dHome = Math.hypot(e.x - e.homeX, e.z - e.homeZ);
                if (dHero < 6.8 && dHome < 8.5) {
                    if (dHero <= e.attackRange + hero.radius) {
                        e.agent.clearTarget();
                        if (e.attackCd <= 0) {
                            e.attackCd = 1 / Math.max(0.1, e.attacksPerSec);
                            e.yaw = Math.atan2(hero.z - e.z, hero.x - e.x);
                            applyEntityDamage(e.id, hero.id, e.attackDamage, 'physical', 1);
                        }
                    } else {
                        e.agent.setTarget(hero.x, hero.z);
                    }
                } else if (dHome > 0.8) {
                    e.agent.setTarget(e.homeX, e.homeZ);
                    e.hp = Math.min(e.maxHp, e.hp + 18 * dt);
                }
                continue;
            }

            // Lane Minions: engage nearby foes or advance along MOBA lane waypoints
            const aggro = findNearestHostile(e.x, e.z, e.teamId, Math.max(6.8, e.attackRange + 2.0));
            if (aggro) {
                const dist = Math.hypot(aggro.x - e.x, aggro.z - e.z) - aggro.radius;
                if (dist <= e.attackRange) {
                    e.agent.clearTarget();
                    if (e.attackCd <= 0) {
                        e.attackCd = 1 / Math.max(0.1, e.attacksPerSec);
                        e.yaw = Math.atan2(aggro.z - e.z, aggro.x - e.x);
                        if (e.attackRange > 3.5) {
                            state.beams.push({
                                x0: e.x, z0: e.z, x1: aggro.x, z1: aggro.z, life: 0.14,
                                kind: e.teamId === TEAM_ALLY ? 'ally_shot' : 'enemy_shot',
                            });
                        }
                        applyEntityDamage(e.id, aggro.id, e.attackDamage, 'physical', 1);
                    }
                } else {
                    e.agent.setTarget(aggro.x, aggro.z);
                }
            } else if (e.waypoints && e.waypoints.length > 0) {
                const wp = e.waypoints[Math.min(e.wpIndex, e.waypoints.length - 1)];
                if (Math.hypot(wp.x - e.x, wp.z - e.z) < 2.2 && e.wpIndex < e.waypoints.length - 1) {
                    e.wpIndex++;
                }
                const curWp = e.waypoints[e.wpIndex];
                e.agent.setTarget(curWp.x, curWp.z);
            }
        }

        // Periodically compact dead entities from dense list
        if (state.entityList.length > 80) {
            state.entityList = state.entityList.filter((e) => e.alive);
            for (const [id, e] of state.entities) {
                if (!e.alive) state.entities.delete(id);
            }
        }
    }

    function step(dtSec) {
        if (state.over) return;
        const dt = clamp(dtSec, 0, 0.05);
        state.time += dt;

        state.waveTimer -= dt;
        if (state.waveTimer <= 0) {
            state.waveTimer = 15.0;
            spawnSiegeWave();
        }
        if (state.guardianRespawnTimer > 0) {
            state.guardianRespawnTimer -= dt;
            if (state.guardianRespawnTimer <= 0) spawnJungleGuardians();
        }

        world.tick(dt);
        stepEntityTagsAndAI(dt);
        stepCarriersAndFx(dt);
    }

    function drainEvents() {
        if (state.events.length === 0) return [];
        return state.events.splice(0, state.events.length);
    }

    function dispose() {
        for (const e of state.entityList) {
            if (e.alive) {
                world.removeAgent(e.agent);
                e.agent.destroy();
                e.alive = false;
            }
        }
        state.entityList.length = 0;
        state.entities.clear();
    }

    initStructuresAndHero();

    return {
        state,
        step,
        drainEvents,
        castActiveSlot,
        commandHeroMove,
        stepHeroDirectMove,
        updateSlotSpec,
        repairAllSlotsWithSmt,
        saveSlotAsCompositeContract,
        applyRelicDropToSlot,
        upgradeAttribute,
        switchPresetBuild,
        recompileHeroBuild,
        spawnSiegeWave,
        dispose,
    };
}
