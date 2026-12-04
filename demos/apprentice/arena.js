// arena.js — the skirmish: a hero against waves of chasers in a walled
// square, on bro.ai.game agents (movement, cooldowns, attacks, damage). The
// hero's movement each tick comes from a policy: you, a teacher style
// (styles.js) or the apprentice rule; it attacks the nearest foe in range by
// itself, so how it moves is the whole of its play. No DOM.

const G = bro.ai.game;
export const HALF = 14;            // the arena is [-HALF, HALF] in x and z
export const DT = 1 / 20;
export const CROWD_R = 5;          // "close by", for the crowd count
const HERO = { hp: 100, damage: 11, attackRange: 4, attacksPerSec: 1.6, speed: 4.2, regen: 2.5 };
const FOE = { hp: 30, damage: 7, attackRange: 1.5, attacksPerSec: 1, speed: 3.1 };

export function rng(seed) {
    let s = seed >>> 0 || 1;
    return () => { s ^= s << 13; s >>>= 0; s ^= s >>> 17; s ^= s << 5; s >>>= 0; return s / 4294967296; };
}

// applyAction's stick is in the agent's frame (+x right, -z forward), which
// turns as it moves: a world direction is turned into it.
function move(agent, wx, wz, dt) {
    const c = Math.cos(agent.yaw), s = Math.sin(agent.yaw);
    agent.applyAction({ moveX: wx * c + wz * s, moveZ: -wx * s + wz * c, aimYaw: 0, attackTargetId: -1 }, dt);
}

/**
 * What the hero sees, the rule's inputs: its health (share), the nearest
 * foe's distance and direction (unit), how many foes are within CROWD_R.
 */
export function observe(arena) {
    const h = arena.hero;
    let near = null, nd = Infinity, crowd = 0;
    for (const f of arena.foes) {
        if (!f.unit.alive) continue;
        const d = Math.hypot(f.x - h.x, f.z - h.z);
        if (d < CROWD_R) crowd++;
        if (d < nd) { nd = d; near = f; }
    }
    if (!near) return { hp: h.unit.hp / h.unit.maxHp, dist: 99, crowd: 0, dx: 0, dz: 0, foe: null, wall: wallPush(h) };
    return { hp: h.unit.hp / h.unit.maxHp, dist: nd, crowd, dx: (near.x - h.x) / nd, dz: (near.z - h.z) / nd, foe: near, wall: wallPush(h) };
}

// Away from walls within 2.5 m: what keeps a fleeing hero off the corners.
function wallPush(h) {
    const k = (d) => Math.max(0, 2.5 - d) / 2.5;
    return [k(h.x + HALF) - k(HALF - h.x), k(h.z + HALF) - k(HALF - h.z)];
}

/** A fresh skirmish: the hero in the middle, waves from `seed`. */
export function createArena(seed) {
    const world = G.createWorld();
    const nav = G.createNavGrid({ minX: -HALF, minZ: -HALF, maxX: HALF, maxZ: HALF, cellSize: 1 });
    const hero = G.createAgent({ id: 1, teamId: 0, x: 0, z: 0, navGrid: nav, ...HERO });
    world.addAgent(hero);
    return {
        world, nav, hero, foes: [], t: 0, nextWave: 1, wave: 0, rand: rng(seed), kills: 0, taken: 0, dealt: 0,
        nextId: 2, over: false, trail: [],
    };
}

function spawnWave(a) {
    a.wave++;
    const n = 2 + Math.min(4, Math.floor(a.wave / 2));
    const side = Math.floor(a.rand() * 4);
    for (let i = 0; i < n; i++) {
        const along = (a.rand() * 2 - 1) * (HALF - 2);
        const at = [[along, -HALF + 1], [along, HALF - 1], [-HALF + 1, along], [HALF - 1, along]][side];
        const f = G.createAgent({ id: a.nextId++, teamId: 1, x: at[0], z: at[1], navGrid: a.nav, ...FOE, speed: FOE.speed * (0.85 + 0.3 * a.rand()) });
        a.world.addAgent(f);
        a.foes.push(f);
    }
    a.nextWave = a.t + 7;
}

/**
 * One tick: `policy(obs, arena)` gives the hero's move [x, z] (length <= 1);
 * the hero attacks the nearest foe in range; the foes chase and strike.
 * Returns the observation the policy saw and the move it made.
 */
export function step(a, policy) {
    if (a.over) return null;
    if (a.t >= a.nextWave) spawnWave(a);
    const h = a.hero;
    const obs = observe(a);
    let m = policy(obs, a) || [0, 0];
    const len = Math.hypot(m[0], m[1]);
    if (len > 1) m = [m[0] / len, m[1] / len];
    move(h, m[0], m[1], DT);
    if (obs.foe && obs.dist <= h.unit.attackRange) {
        const hp = obs.foe.unit.hp;
        if (a.world.resolveAttack(h, obs.foe.unit.id)) a.dealt += hp - obs.foe.unit.hp;
    }
    for (const f of a.foes) {
        if (!f.unit.alive) continue;
        const d = Math.hypot(h.x - f.x, h.z - f.z);
        if (d > f.unit.attackRange * 0.8) move(f, (h.x - f.x) / d, (h.z - f.z) / d, DT);
        else move(f, 0, 0, DT);
        if (d <= f.unit.attackRange) {
            const hp = h.unit.hp;
            if (a.world.resolveAttack(f, h.unit.id)) a.taken += hp - h.unit.hp;
        }
    }
    a.world.tick(DT);
    for (const f of a.foes) {
        if (!f.unit.alive && !f.counted) { f.counted = true; a.kills++; a.world.removeAgent(f); }
    }
    a.foes = a.foes.filter((f) => f.unit.alive);
    if (h.unit.alive) h.unit.hp = Math.min(h.unit.maxHp, h.unit.hp + HERO.regen * DT);
    a.t += DT;
    if (a.trail.length > 400) a.trail.shift();
    a.trail.push([h.x, h.z]);
    if (!h.unit.alive) a.over = true;
    return { obs, move: m };
}

/** Plays `seconds` with `policy`; returns {kills, taken, dealt, t, alive, rows} (rows: what step returned). */
export function play(seed, policy, seconds = 60) {
    const a = createArena(seed);
    const rows = [];
    while (!a.over && a.t < seconds) {
        const r = step(a, policy);
        if (r) rows.push(r);
    }
    return { arena: a, kills: a.kills, taken: Math.round(a.taken), dealt: Math.round(a.dealt), t: +a.t.toFixed(1), alive: !a.over, rows };
}
