// The city's people: walking its sidewalks both ways, waiting at the kerb and
// crossing at the junctions' crosswalks, standing at the shop fronts and by
// the bus shelters, strolling and standing about on the parks' lawns
// (scenery/ped_paths.js has where, scenery/ped_walk.js where each one is at a
// time). Busiest downtown and along the shopping streets, sparse among the
// houses, few by industry; fewer at dusk and few by night (the same people:
// a share of them, by each one's rank).
//
// Drawn near the eye only: each frame the streets and parks within DRAW m are
// made (once, when first near) and their people found where the time puts
// them, those within DRAW drawn as instances of one figure (ped_mesh.js),
// each row its place and turn, its pose, looks and light in a record
// (shaders/pedestrians.bk). Past FADE they shrink away, each at its own
// distance, so the crowd thins rather than ends at a line; from the air
// there are none. A row keeps its person from frame to frame while they stay
// in reach (followInstances: temporal antialiasing follows them).
//
// What is drawn is a function of the eye and the time alone (the people's
// places are of the time, the set of the eye), so a view left and returned
// to at the same time is the same, however the eye went.
//
//   const peds = await createPedestrians(scene, city, { groundBatch, heightAt, shelters, poles, treeSites });
//   peds.update(eye, simT);  peds.setNight(n);  peds.strike({ x, z, wrecked, t0, front });

import { walkerMesh } from "./ped_mesh.js";
import { createPedNetwork, hash3 } from "./ped_paths.js";
import { walkersOf, standersOf, personAt } from "./ped_walk.js";

const fs = require('fs');

/** Drawn out to DRAW m from the eye; each shrinks away from its own distance in [FADE, DRAW). */
const DRAW = 230, FADE = 150;
const CAP = 2048;
/** How much of a frame (ms) making streets' people may take while the eye flies; a move farther than JUMP m is a jump. */
const BUILD_MS = 2, JUMP = 150;
/** The share of the people out, by time of day (main.js NIGHT: 0 day, 0.55 dusk, 1 night). */
const outAt = (n) => (n < 0.25 ? 1 : n < 0.75 ? 0.45 : 0.14);
/** The figure's walking hips' swing for a stride of `len` m (the stance foot's sweep keeps to the ground). */
const hipSwing = (len) => (len / (2 * Math.PI * 0.85)) * 1.3;

export async function createPedestrians(scene, city, { groundBatch, heightAt, shelters = [], poles = [], treeSites = null }) {
    const t0 = perf.now();
    const net = createPedNetwork(city, { groundBatch, shelters, poles, treeSites });
    const src = fs.readFileSync(bro.resolvePath('/app/shaders/pedestrians.bk'), 'utf8');
    const node = scene.createInstancedMesh({
        name: 'pedestrians', mesh: walkerMesh(), capacity: CAP, instances: new Float32Array(0),
        color: [1, 1, 1], castsShadow: true, receivesShadow: true, followInstances: true,
    });
    await node.setShaderAsync({ module: src, file: 'demos/metropolis/shaders/pedestrians.bk', uniforms: { night: 0, lamps: 0 } });
    node.hookStill = false;
    const rows = new Float32Array(CAP * 16), recs = new Float32Array(CAP * 16), spheres = new Float32Array(CAP * 4);
    for (let i = 0; i < CAP; i++) spheres.set([0, -1e5, 0, -1], i * 4);
    const recBuf = bro.kernel.createBuffer(recs.byteLength), sphBuf = bro.kernel.createBuffer(spheres);
    node.setShaderBuffer('recs', recBuf);
    node.setInstances(rows);
    node.setInstanceCullSpheres(sphBuf, { maxDistance: DRAW + 2 });
    node.visible = false;
    console.log(`metropolis: pedestrians: ${net.areas.length} streets and parks in ${(perf.now() - t0).toFixed(0)} ms`);

    // Each area's people, once it is made.
    const people = new Map();
    function peopleOf(id) {
        let L = people.get(id);
        if (L) return L;
        const A = net.build(net.areas[id]);
        L = [];
        A.loops.forEach((_, li) => { for (const w of walkersOf(A, li)) L.push(w); });
        for (const s of standersOf(A)) L.push(s);
        // (Where each one starts to shrink away, its own.)
        for (const X of L) X.fade = FADE + (DRAW - 12 - FADE) * hash3(X.key, 7, 77);
        people.set(id, L);
        return L;
    }

    // The rows: a person keeps theirs while in reach; a row let go is left empty a frame
    // before another takes it (its last place is no one else's motion).
    const slotOf = new Map(), free = [], cooling = [];
    let top = 0, sentTop = 0, simT = 0, out = 1, enabled = true, lastEye = null;
    const strikes = [];
    const stat = { areas: 0, drawn: 0, ms: 0, worstMs: 0 };
    const o = {};

    function update(eye, t) {
        const tw = perf.now();
        if (t !== undefined) simT = t;
        const seen = new Set();
        const agl = eye[1] - (heightAt ? heightAt(eye[0], eye[2]) : 0);
        let n = 0;
        // (Streets not made yet are made nearest first, BUILD_MS of a frame while the eye flies;
        // all at once when it jumps or is set (setPose: no `t`), so what a pose shows is whole.)
        const jumped = t === undefined || !lastEye || Math.hypot(eye[0] - lastEye[0], eye[1] - lastEye[1], eye[2] - lastEye[2]) > JUMP;
        lastEye = [eye[0], eye[1], eye[2]];
        const until = jumped ? Infinity : tw + BUILD_MS;
        if (enabled && agl < DRAW) {
            const rh = Math.sqrt(DRAW * DRAW - Math.max(0, agl) ** 2);
            const ids = net.near(eye[0], eye[2], rh);
            stat.areas = ids.length;
            const dist = (id) => { const B = net.areas[id].box; return Math.hypot(Math.max(B[0] - eye[0], 0, eye[0] - B[2]), Math.max(B[1] - eye[2], 0, eye[2] - B[3])); };
            if (!jumped) ids.sort((p, q) => dist(p) - dist(q));
            for (const id of ids) {
                if (!people.has(id) && perf.now() > until) continue;
                for (const X of peopleOf(id)) {
                    if (X.rank >= out) continue;
                    if (!personAt(X, simT, strikes, o)) continue;
                    const dx = o.x - eye[0], dy = o.y + 0.9 - eye[1], dz = o.z - eye[2], d = Math.sqrt(dx * dx + dy * dy + dz * dz);
                    if (d > DRAW) continue;
                    const size = Math.min(o.size, d < X.fade ? 1 : Math.max(0, 1 - (d - X.fade) / 12));
                    if (size < 0.02) continue;
                    let slot = slotOf.get(X.key);
                    if (slot === undefined) {
                        slot = free.length ? free.pop() : top < CAP ? top++ : -1;
                        if (slot < 0) continue;
                        slotOf.set(X.key, slot);
                    }
                    seen.add(X.key);
                    write(slot, X, o, size);
                    n++;
                }
            }
        }
        // Those gone from reach: their rows emptied, then free again a frame on.
        for (const s of cooling) free.push(s);
        cooling.length = 0;
        for (const [k, slot] of slotOf) if (!seen.has(k)) { slotOf.delete(k); clear(slot); cooling.push(slot); }
        if (!slotOf.size) { top = 0; free.length = 0; cooling.length = 0; }
        else {
            used.fill(0);
            for (const v of slotOf.values()) used[v] = 1;
            for (const v of cooling) used[v] = 1;
            while (top > 0 && !used[top - 1]) top--;
            for (let i = free.length - 1; i >= 0; i--) if (free[i] >= top) free.splice(i, 1);
        }
        // (Every row, always: the rows followed from frame to frame keep their number. A number
        // that changes under followInstances lost the device. The empty rows are culled by
        // their spheres; what changed above the last row in use is sent too.)
        const hi = Math.max(top, sentTop);
        sentTop = top;
        if (top > 0 || hi > 0) {
            node.setInstances(rows);
            recBuf.write(recs.subarray(0, hi * 16));
            sphBuf.write(spheres.subarray(0, hi * 4));
            node.setShaderBuffer('recs', recBuf);
            node.setInstanceCullSpheres(sphBuf, { maxDistance: DRAW + 2 });
        }
        node.visible = enabled && top > 0;
        stat.drawn = n;
        stat.ms = perf.now() - tw;
        stat.worstMs = Math.max(stat.worstMs, stat.ms);
    }
    const used = new Uint8Array(CAP);
    function clear(slot) {
        rows.fill(0, slot * 16, slot * 16 + 16);
        recs.fill(0, slot * 16, slot * 16 + 16);
        spheres.set([0, -1e5, 0, -1], slot * 4);
    }
    function write(slot, X, p, size) {
        const c = Math.cos(p.yaw), s = Math.sin(p.yaw), r = slot * 16;
        // (The figure faces +z: turned so it faces (sin yaw, cos yaw).)
        rows[r] = c; rows[r + 1] = 0; rows[r + 2] = s; rows[r + 3] = p.x;
        rows[r + 4] = 0; rows[r + 5] = 1; rows[r + 6] = 0; rows[r + 7] = p.y;
        rows[r + 8] = -s; rows[r + 9] = 0; rows[r + 10] = c; rows[r + 11] = p.z;
        rows[r + 12] = 1; rows[r + 13] = 1; rows[r + 14] = 1; rows[r + 15] = 1;
        const run = p.gait > 1;
        const stride = run ? 2.5 * X.h / 1.75 : X.stride ?? 1.4;
        // (Walking, the stride's phase; standing, the idle sway's.)
        recs[r] = X.stand && p.gait === 0 ? p.idle % (2 * Math.PI) : ((p.dist / stride) % 1) * 2 * Math.PI;
        recs[r + 1] = p.gait; recs[r + 2] = run ? 0.62 : hipSwing(stride); recs[r + 3] = size;
        recs[r + 4] = X.top[0]; recs[r + 5] = X.top[1]; recs[r + 6] = X.top[2]; recs[r + 7] = X.h;
        recs[r + 8] = X.bottom[0]; recs[r + 9] = X.bottom[1]; recs[r + 10] = X.bottom[2]; recs[r + 11] = X.build;
        recs[r + 12] = p.lux; recs[r + 13] = p.fac; recs[r + 14] = Math.atan2(p.fx, p.fz); recs[r + 15] = X.look;
        spheres[slot * 4] = p.x; spheres[slot * 4 + 1] = p.y + 0.95; spheres[slot * 4 + 2] = p.z; spheres[slot * 4 + 3] = 1.25;
    }

    return {
        node, update,
        /** The share out by the time of day, and the lamps (on from dusk, with the ground's). */
        setNight(n) { out = outAt(n); node.setShaderUniform('night', n); node.setShaderUniform('lamps', n > 0.5 ? 1 : 0); },
        /** A strike at (x, z) on update's clock: see ped_walk.js. */
        strike({ x, z, wrecked, t0, front = 500 }) { strikes.push({ id: strikes.length, x, z, wrecked, t0, front }); },
        /** All drawn or none (for measuring what they cost). */
        setEnabled(on) { enabled = on; node.visible = on && top > 0; },
        get enabled() { return enabled; },
        stats: () => ({ ...stat, built: people.size, rows: top, strikes: strikes.length, simT: +simT.toFixed(2), ms: +stat.ms.toFixed(2), worstMs: +stat.worstMs.toFixed(2) }),
        resetWorst() { stat.worstMs = 0; },
        /** For tests: the people of the areas near (x, z), each where it is at t. */
        peopleNear(x, z, r, t = simT) {
            const res = [];
            for (const id of net.near(x, z, r)) for (const X of peopleOf(id)) { const p = personAt(X, t, strikes, {}); if (p) res.push({ key: X.key, rank: X.rank, stand: !!X.stand, x: p.x, y: p.y, z: p.z, yaw: p.yaw, gait: p.gait }); }
            return res;
        },
        net,
    };
}
