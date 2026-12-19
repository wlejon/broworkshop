// herd.js — the deer as they are seen: a body for each of the world's
// (lib/nature/beast.js), walked after where the world says it is. Nothing of
// a deer is here but its body: its place, its way and what it is about are
// the world's.
import { Beast, bodyOf } from "/lib/nature/beast.js";
import { DEER, STAG, deerOpts, deerParts } from "/lib/nature/deer.js";
import { hook } from "/lib/nature/build.js";

const TILE = 16, CELL = 0.25, N = TILE / CELL + 1, KEEP = 600;
/** m a body may be from its deer before it is put there at once. */
const LEAP = 4;

const bent = (a) => Math.atan2(Math.sin(a), Math.cos(a));

/** The land as hooves feel it (as lib/nature/footing.js's), which can be laid again when the land has changed. */
export function createFooting(land) {
    const ground = new bro.creature.Ground(), laid = new Map();
    let stamp = 0;
    const lay = (key, i, j) => {
        const heights = new Float32Array(N * N);
        for (let b = 0; b < N; b++) for (let a = 0; a < N; a++) heights[b * N + a] = land.landAt(i * TILE + a * CELL, j * TILE + b * CELL);
        ground.set(key, i * TILE, j * TILE, CELL, N, N, heights);
    };
    return {
        ground,
        cover(x, z, r = 4) {
            for (let i = Math.floor((x - r) / TILE); i <= Math.floor((x + r) / TILE); i++) for (let j = Math.floor((z - r) / TILE); j <= Math.floor((z + r) / TILE); j++) {
                const key = `${i},${j}`;
                if (!laid.has(key)) { lay(key, i, j); laid.set(key, { stamp }); } else laid.get(key).stamp = stamp;
            }
        },
        tidy() {
            stamp++;
            for (const [key, t] of laid) if (stamp - t.stamp > KEEP) { ground.remove(key); laid.delete(key); }
        },
        /** The land has changed: what was laid is laid again as it is next needed. */
        renew() {
            for (const key of laid.keys()) ground.remove(key);
            laid.clear();
        },
    };
}

/**
 * `body`, a Beast, goes on dt s after the one of the world it is of: `d`, { x,
 * z, yaw, going (m/s), turn (rad/s), down (its head, 0 to 1), look (radians to
 * its left) }, which was told `age` s ago.
 */
export function walkAfter(body, d, age, dt, footing) {
    // Where it has got to since it was last told of.
    const on = Math.min(age, 0.3) * d.going, x = d.x + on * Math.sin(d.yaw), z = d.z + on * Math.cos(d.yaw);
    const dx = x - body.x, dz = z - body.z, off = Math.hypot(dx, dz);
    if (off > LEAP) {
        footing.cover(x, z, 6);
        body.creature.place(x, z, d.yaw);
    }
    // It goes as fast as the one it is of, and what it is behind by is made up as it walks.
    const ahead = dx * Math.sin(body.yaw) + dz * Math.cos(body.yaw), walks = d.going > 0.05 || off > 0.5;
    body.going = walks ? Math.max(0, d.going + 1.5 * ahead) : 0;
    body.turn = walks || Math.abs(d.turn) > 0.02 || Math.abs(bent(d.yaw - body.yaw)) > 0.3 ? Math.max(-2.5, Math.min(2.5, d.turn + 3 * bent(d.yaw - body.yaw))) : 0;
    if (walks && off <= LEAP) body.shift(dx * Math.min(1, 2 * dt), dz * Math.min(1, 2 * dt));
    body.down = d.down;
    body.look = d.look;
    body.step(dt);
}

/**
 * The bodies of `herd`'s deer, on `footing` (createFooting). follow(herd, age, dt) walks each toward where
 * its deer is, which was told `age` s ago; renew() is for when the land has
 * changed under them.
 */
export async function createHerd(scene, footing, herd) {
    const kinds = { stag: bodyOf(scene, STAG, deerParts(true), deerOpts(true)), hind: bodyOf(scene, DEER, deerParts(false), deerOpts(false)) };
    const bodies = new Map();
    for (const [i, d] of herd.each.entries()) {
        const body = new Beast(scene, { name: d.name, ...kinds[d.stag ? 'stag' : 'hind'] }, d.stag ? STAG : DEER, footing, d.x, d.z, { yaw: d.yaw });
        await hook(body.node, 'deer', { tone: d.tone, own: i * 7.3 });
        bodies.set(d.name, body);
    }
    return {
        bodies,
        follow(now, age, dt) {
            if (dt <= 0) return;
            for (const d of now.each) {
                const body = bodies.get(d.name);
                if (body) walkAfter(body, d, age, dt, footing);
            }
        },
        renew() {
            for (const b of bodies.values()) { footing.cover(b.x, b.z, 6); b.creature.place(b.x, b.z, b.yaw); }
        },
    };
}
