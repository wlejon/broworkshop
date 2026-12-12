// sim_runtime.js — Execution Runtime & Spatial Carrier Stepper for Compiled
// Part Assemblies (`compileCharacterBuild` -> flat JS -> Brass SSA MIR).
//
// Exposes the allocation-light `runtimeApi` object bound into every Brass-JIT
// slot function (`spawnBolts`, `spawnMortar`, `spawnZone`, `spawnTurret`,
// `execDash`, `execChain`, `applyTag`, `consumeTag`, `dealDamage`, `displace`,
// `sustainCaster`, `refundFlow`) plus `stepCarriersAndFx(dt)` advancing all
// active projectiles, mortars, persistent ground rune fields, and turrets.

function clamp(v, lo, hi) {
    return v < lo ? lo : v > hi ? hi : v;
}

export function createPartRuntimeBridge(ctx) {
    const {
        state,
        nav,
        teamAlly,
        clampWalkable,
        applyEntityDamage,
        findNearestHostile,
    } = ctx;

    let nextFxId = 1;

    function triggerAoELocus(casterId, teamId, lx, lz, radius, gen, locusFn) {
        let hitAny = false;
        let first = true;
        for (const e of state.entityList) {
            if (!e.alive || e.teamId === teamId) continue;
            if (Math.hypot(e.x - lx, e.z - lz) <= radius + e.radius) {
                locusFn(casterId, e.id, lx, lz, gen, first);
                first = false;
                hitAny = true;
            }
        }
        if (!hitAny) {
            locusFn(casterId, 0, lx, lz, gen, true);
        }
    }

    const runtimeApi = {
        might: 20,
        mind: 20,
        vitality: 20,
        spellAmpPct: 12,

        getTagStacks(entityId, tag) {
            const e = state.entities.get(entityId);
            if (!e || !e.alive) return 0;
            const rec = e.tags.get(tag);
            return rec ? rec.stacks : 0;
        },

        getMissingHpRatio(entityId) {
            const e = state.entities.get(entityId);
            if (!e || !e.alive || e.maxHp <= 0) return 0;
            return clamp(1 - e.hp / Math.max(1, e.maxHp), 0, 1);
        },

        applyTag(casterId, targetId, tag, addStacks, durationMs, dotPerStack, slowPct) {
            const e = state.entities.get(targetId);
            if (!e || !e.alive || e.isStructure) return;
            const cur = e.tags.get(tag);
            const stacks = Math.min(10, (cur ? cur.stacks : 0) + addStacks);
            e.tags.set(tag, {
                stacks,
                remainingMs: Math.max(cur ? cur.remainingMs : 0, durationMs),
                dotDps: dotPerStack,
                slowPct: Math.max(cur ? cur.slowPct : 0, slowPct || 0),
                sourceId: casterId,
            });
        },

        consumeTag(targetId, tag) {
            const e = state.entities.get(targetId);
            if (!e || !e.alive) return 0;
            const cur = e.tags.get(tag);
            if (!cur) return 0;
            e.tags.delete(tag);
            state.pulses.push({
                x: e.x, z: e.z,
                radius: 1.8 + cur.stacks * 0.2,
                life: 0.32, maxLife: 0.32,
                kind: 'detonate',
            });
            return cur.stacks;
        },

        dealDamage(attackerId, targetId, rawAmount, dmgKind, gen) {
            applyEntityDamage(attackerId, targetId, rawAmount, dmgKind, gen);
        },

        displace(targetId, locusX, locusZ, signedDist, slowPct) {
            const e = state.entities.get(targetId);
            if (!e || !e.alive || e.isStructure || e.role === 'boss') return;
            const dx = e.x - locusX;
            const dz = e.z - locusZ;
            const d = Math.max(0.001, Math.hypot(dx, dz));
            const step = signedDist < 0 ? Math.max(signedDist, -d * 0.82) : signedDist;
            const dst = clampWalkable(e.x + (dx / d) * step, e.z + (dz / d) * step, e.x, e.z);
            e.agent.setPosition(dst.x, dst.z);
            e.x = dst.x;
            e.z = dst.z;
            if (slowPct > 0) {
                const cur = e.tags.get('Slow');
                e.tags.set('Slow', {
                    stacks: 1,
                    remainingMs: 1400,
                    dotDps: 0,
                    slowPct: Math.max(cur ? cur.slowPct : 0, slowPct),
                    sourceId: state.hero ? state.hero.id : 0,
                });
            }
        },

        sustainCaster(casterId, healAmt, shieldAmt) {
            const c = state.entities.get(casterId);
            if (!c || !c.alive) return;
            c.hp = Math.min(c.maxHp, c.hp + Math.max(0, healAmt));
            c.shield = Math.min(c.maxHp * 0.65, c.shield + Math.max(0, shieldAmt));
            state.pulses.push({ x: c.x, z: c.z, radius: 1.5, life: 0.28, maxLife: 0.28, kind: 'aegis' });
        },

        refundFlow(casterId, cdrSec, manaGain) {
            if (!state.hero || casterId !== state.hero.id) return;
            state.hero.mana = Math.min(state.hero.maxMana, state.hero.mana + manaGain);
            for (let i = 0; i < state.hero.slotCds.length; i++) {
                state.hero.slotCds[i] = Math.max(0, state.hero.slotCds[i] - cdrSec);
            }
        },

        spawnBolts(casterId, sx, sz, tx, tz, count, speed, rangeM, radiusM, gen, tag, onHit) {
            const baseAng = Math.atan2(tz - sz, tx - sx);
            const spread = count > 1 ? 0.24 : 0;
            const half = (count - 1) * 0.5;
            const hitR = clamp(radiusM * 0.32, 0.35, 1.1);
            for (let i = 0; i < count; i++) {
                const ang = baseAng + (i - half) * spread;
                const life = rangeM / Math.max(4, speed);
                state.projectiles.push({
                    id: nextFxId++,
                    ownerId: casterId,
                    teamId: teamAlly,
                    x: sx,
                    z: sz,
                    vx: Math.cos(ang) * speed,
                    vz: Math.sin(ang) * speed,
                    radius: hitR,
                    aoeRadius: 0,
                    life,
                    maxLife: life,
                    isMortar: false,
                    gen,
                    tag,
                    onArrive: onHit,
                });
            }
        },

        spawnMortar(casterId, sx, sz, tx, tz, speed, rangeM, radiusM, gen, tag, onHit) {
            const dx = tx - sx;
            const dz = tz - sz;
            const dist = Math.hypot(dx, dz);
            const clamped = Math.min(rangeM, Math.max(1.0, dist));
            const safeDist = Math.max(1e-4, dist);
            const ux = dist > 1e-4 ? dx / safeDist : 1;
            const uz = dist > 1e-4 ? dz / safeDist : 0;
            const gx = sx + ux * clamped;
            const gz = sz + uz * clamped;
            const life = clamped / Math.max(5, speed);
            state.projectiles.push({
                id: nextFxId++,
                ownerId: casterId,
                teamId: teamAlly,
                x: sx,
                z: sz,
                tx: gx,
                tz: gz,
                vx: ux * speed,
                vz: uz * speed,
                radius: 0.45,
                aoeRadius: Math.max(1.5, radiusM),
                life,
                maxLife: life,
                isMortar: true,
                gen,
                tag,
                onArrive: onHit,
            });
        },

        spawnZone(casterId, tx, tz, radiusM, durationMs, ticks, gen, tag, onTick) {
            const p = clampWalkable(tx, tz, tx, tz);
            const durSec = durationMs / 1000;
            const stepSec = durSec / Math.max(1, ticks);
            state.zones.push({
                id: nextFxId++,
                ownerId: casterId,
                teamId: teamAlly,
                x: p.x,
                z: p.z,
                radius: Math.max(1.6, radiusM),
                remaining: durSec,
                duration: durSec,
                tickEvery: stepSec,
                tickAcc: stepSec,
                gen,
                tag,
                onTick,
            });
        },

        spawnTurret(casterId, tx, tz, radiusM, durationMs, ticks, gen, tag, onHit) {
            const p = clampWalkable(tx, tz, state.hero.x, state.hero.z);
            const myTurrets = state.turrets.filter((t) => t.ownerId === casterId);
            if (myTurrets.length >= 2) {
                const idx = state.turrets.indexOf(myTurrets[0]);
                if (idx >= 0) state.turrets.splice(idx, 1);
            }
            const durSec = durationMs / 1000;
            state.turrets.push({
                id: nextFxId++,
                ownerId: casterId,
                teamId: teamAlly,
                x: p.x,
                z: p.z,
                yaw: 0,
                radius: Math.max(3.8, radiusM),
                remaining: durSec,
                duration: durSec,
                fireEvery: durSec / Math.max(2, ticks),
                fireAcc: 0.35,
                gen,
                tag,
                onHit,
            });
        },

        execDash(casterId, sx, sz, tx, tz, rangeM, radiusM, gen, tag, onArrive) {
            const c = state.entities.get(casterId);
            if (!c || !c.alive) return;
            const dx = tx - sx;
            const dz = tz - sz;
            const d = Math.hypot(dx, dz);
            const safeD = Math.max(1e-4, d);
            const ux = d > 1e-4 ? dx / safeD : Math.cos(c.yaw);
            const uz = d > 1e-4 ? dz / safeD : Math.sin(c.yaw);
            const step = Math.min(rangeM, Math.max(2.2, d));
            const dst = clampWalkable(sx + ux * step, sz + uz * step, sx, sz);
            state.beams.push({ x0: sx, z0: sz, x1: dst.x, z1: dst.z, life: 0.24, kind: 'dash' });
            c.agent.setPosition(dst.x, dst.z);
            c.agent.clearTarget();
            c.x = dst.x;
            c.z = dst.z;
            c.yaw = Math.atan2(uz, ux);
            state.pulses.push({ x: dst.x, z: dst.z, radius: Math.max(1.8, radiusM), life: 0.28, maxLife: 0.28, kind: 'dash' });
            triggerAoELocus(casterId, teamAlly, dst.x, dst.z, Math.max(1.8, radiusM), gen, onArrive);
        },

        execChain(casterId, sx, sz, tx, tz, rangeM, radiusM, maxChains, gen, tag, onHit) {
            const visited = new Set();
            let curX = sx;
            let curZ = sz;
            let first = true;
            for (let hop = 0; hop < maxChains; hop++) {
                const maxR = hop === 0 ? rangeM + 1.5 : Math.max(3.2, radiusM);
                let best = null;
                let bestD = Infinity;
                for (const e of state.entityList) {
                    if (!e.alive || e.teamId === teamAlly || visited.has(e.id)) continue;
                    const dOrigin = Math.hypot(e.x - curX, e.z - curZ);
                    if (dOrigin > maxR) continue;
                    const dScore = hop === 0 ? Math.hypot(e.x - tx, e.z - tz) : dOrigin;
                    if (dScore < bestD) {
                        bestD = dScore;
                        best = e;
                    }
                }
                if (!best) break;
                visited.add(best.id);
                state.beams.push({ x0: curX, z0: curZ, x1: best.x, z1: best.z, life: 0.26, kind: 'chain' });
                onHit(casterId, best.id, best.x, best.z, gen, first);
                first = false;
                curX = best.x;
                curZ = best.z;
            }
            if (first) onHit(casterId, 0, tx, tz, gen, true);
        },
    };

    function stepCarriersAndFx(dt) {
        for (let i = state.projectiles.length - 1; i >= 0; i--) {
            const p = state.projectiles[i];
            p.life -= dt;
            p.x += p.vx * dt;
            p.z += p.vz * dt;

            if (p.isMortar) {
                if (p.life <= 0) {
                    state.pulses.push({ x: p.tx, z: p.tz, radius: p.aoeRadius, life: 0.34, maxLife: 0.34, kind: 'mortar' });
                    triggerAoELocus(p.ownerId, p.teamId, p.tx, p.tz, p.aoeRadius, p.gen, p.onArrive);
                    state.projectiles.splice(i, 1);
                }
                continue;
            }

            let hitEnt = null;
            for (const e of state.entityList) {
                if (!e.alive || e.teamId === p.teamId) continue;
                if (state.hero && e.id === state.hero.id && state.hero.respawnTimer > 0) continue;
                if (Math.hypot(e.x - p.x, e.z - p.z) <= p.radius + e.radius) {
                    hitEnt = e;
                    break;
                }
            }
            if (hitEnt) {
                p.onArrive(p.ownerId, hitEnt.id, hitEnt.x, hitEnt.z, p.gen, true);
                state.pulses.push({ x: hitEnt.x, z: hitEnt.z, radius: 1.0, life: 0.2, maxLife: 0.2, kind: 'hit' });
                state.projectiles.splice(i, 1);
            } else if (p.life <= 0 || !nav.isWalkable(p.x, p.z)) {
                state.projectiles.splice(i, 1);
            }
        }

        for (let i = state.zones.length - 1; i >= 0; i--) {
            const z = state.zones[i];
            z.remaining -= dt;
            z.tickAcc += dt;
            while (z.tickAcc >= z.tickEvery) {
                z.tickAcc -= z.tickEvery;
                triggerAoELocus(z.ownerId, z.teamId, z.x, z.z, z.radius, z.gen, z.onTick);
            }
            if (z.remaining <= 0) state.zones.splice(i, 1);
        }

        for (let i = state.turrets.length - 1; i >= 0; i--) {
            const t = state.turrets[i];
            t.remaining -= dt;
            t.fireAcc -= dt;
            if (t.fireAcc <= 0) {
                const foe = findNearestHostile(t.x, t.z, t.teamId, t.radius);
                if (foe) {
                    t.fireAcc = t.fireEvery;
                    t.yaw = Math.atan2(foe.z - t.z, foe.x - t.x);
                    state.beams.push({ x0: t.x, z0: t.z, x1: foe.x, z1: foe.z, life: 0.18, kind: 'turret' });
                    t.onHit(t.ownerId, foe.id, foe.x, foe.z, t.gen, true);
                } else {
                    t.fireAcc = 0.2;
                }
            }
            if (t.remaining <= 0) state.turrets.splice(i, 1);
        }

        for (let i = state.beams.length - 1; i >= 0; i--) {
            state.beams[i].life -= dt;
            if (state.beams[i].life <= 0) state.beams.splice(i, 1);
        }
        for (let i = state.pulses.length - 1; i >= 0; i--) {
            state.pulses[i].life -= dt;
            if (state.pulses[i].life <= 0) state.pulses.splice(i, 1);
        }
    }

    return { runtimeApi, stepCarriersAndFx };
}
