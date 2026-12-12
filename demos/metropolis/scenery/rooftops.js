// What stands on the city's flat roofs (shaders/rooftops.bk): air-handling
// units with their fans, louvred plant cabinets, vent stacks and pipes, a
// timber water tank on legs on many a brick or stone midrise, and masts on
// the tallest towers' tops. Each set back from the parapet and clear of the
// stair rooms and the higher masses standing on that roof, every one an
// instance placed from its record; each gone with the mass it stands on (its
// building broken, taken down or cut away: flags 4 and 8 of its record in the
// buildings' mass buffer, lib/city/building_render.js), and dusted by a
// strike's pall as the roofs are.
//
//   const roofs = await createRooftops(scene, city.masses, buildings.masses);
//   roofs.strike({ x, z, wrecked, t0 }); roofs.update(now);

import { MASS_FLOATS, STYLE } from "/lib/city/buildings.js";

const fs = require('fs');
const REC = 12;           // floats a record (rooftops.bk recs: three vec4)
const EDGE = 1.3;         // how far in from the parapet anything stands (m)
// Each kind: how far it is drawn (m).
const KINDS = { unit: { fade: 900 }, pipe: { fade: 350 }, tank: { fade: 1400 }, mast: { fade: 2200 } };

function rng(seed) {
    let s = seed >>> 0 || 1;
    return () => { s ^= s << 13; s ^= s >>> 17; s ^= s << 5; return (s >>> 0) / 4294967296; };
}

/** The roofs' things by kind: [x, y, z, yaw, sx, sy, sz, seed, mass, mat, 0, 0] each. */
export function placeRooftops(masses) {
    const D = masses.data, out = { unit: [], pipe: [], tank: [], mast: [] };
    for (const b of masses.buildings) {
        if (b.zone === 'house' || b.zone === 'rowhouse') continue;
        const R = rng((b.first + 1) * 2654435761);
        let foot = Infinity, top = -Infinity;
        for (let i = b.first; i < b.first + b.count; i++) {
            const o = i * MASS_FLOATS;
            foot = Math.min(foot, D[o + 1]); top = Math.max(top, D[o + 1] + D[o + 5]);
        }
        for (let i = b.first; i < b.first + b.count; i++) {
            const o = i * MASS_FLOATS;
            if (D[o + 12] > 0.5 || D[o + 11] === STYLE.plant || (D[o + 14] & 8) !== 0) continue;
            const cx = D[o], cz = D[o + 2], yaw = D[o + 3], hw = D[o + 4], hd = D[o + 6];
            const y = D[o + 1] + D[o + 5];
            const ax = hw - EDGE, az = hd - EDGE;
            if (ax < 1.2 || az < 1.2) continue;
            const c = Math.cos(yaw), s = Math.sin(yaw);
            // What already stands on this roof (its stair rooms, tanks, the tiers above), in its frame.
            const taken = [];
            for (let j = b.first; j < b.first + b.count; j++) {
                const q = j * MASS_FLOATS;
                if (j === i || Math.abs(D[q + 1] - y) > 0.8) continue;
                const dx = D[q] - cx, dz = D[q + 2] - cz;
                const lx = c * dx - s * dz, lz = s * dx + c * dz;
                const r = Math.hypot(D[q + 4], D[q + 6]);
                taken.push([lx, lz, r, r]);
            }
            const free = (lx, lz, rx, rz) => Math.abs(lx) + rx <= ax && Math.abs(lz) + rz <= az &&
                !taken.some(([tx, tz, tr, ts]) => Math.abs(lx - tx) < rx + tr + 0.6 && Math.abs(lz - tz) < rz + ts + 0.6);
            const put = (kind, lx, lz, ly, sx, sy, sz, turn, mat) => {
                out[kind].push(cx + c * lx + s * lz, y + ly, cz - s * lx + c * lz, yaw + turn, sx, sy, sz, R(), i, mat, 0, 0);
            };
            const area = 4 * ax * az;
            const style = D[o + 11];
            const tower = top - foot > 70 && y > top - 1;
            // A timber tank on its legs, the old midrises' water: brick or stone, under 80 m.
            if ((style === STYLE.brick || style === STYLE.stone) && y - foot < 80 && area > 120 && R() < 0.45) {
                const r = 1.5 + R() * 0.9, h = 3.2 + R() * 1.4, legs = 2.4 + R() * 1.6;
                for (let t = 0; t < 8; t++) {
                    const lx = (R() * 2 - 1) * (ax - r - 0.5), lz = (R() * 2 - 1) * (az - r - 0.5);
                    if (!free(lx, lz, r + 0.4, r + 0.4)) continue;
                    put('tank', lx, lz, 0, r, h + legs, r, R() * 6.28, legs / (h + legs));
                    taken.push([lx, lz, r + 0.4, r + 0.4]);
                    break;
                }
            }
            // Masts on a tall tower's top.
            if (tower && R() < 0.55) {
                const n = 1 + (R() < 0.4 ? 1 : 0);
                for (let k = 0; k < n; k++) {
                    const lx = (R() * 2 - 1) * ax * 0.7, lz = (R() * 2 - 1) * az * 0.7;
                    if (!free(lx, lz, 0.6, 0.6)) continue;
                    put('mast', lx, lz, 0, 0.18 + R() * 0.1, 5 + R() * 9, 0.18, R() * 6.28, 0);
                    taken.push([lx, lz, 0.8, 0.8]);
                }
            }
            // Air handlers and cabinets: big on a big roof, in a row or two along it, each its size.
            const nU = Math.min(12, Math.max(1, Math.round(area / (tower ? 120 : 90))));
            for (let k = 0; k < nU; k++) {
                const big = R() < 0.45;
                const sx = big ? 2.2 + R() * 2.6 : 0.9 + R() * 1.3;
                const sz = big ? 1.4 + R() * 1.0 : 0.7 + R() * 0.8;
                const sy = big ? 1.2 + R() * 0.9 : 0.8 + R() * 0.7;
                const along = hw >= hd;
                for (let t = 0; t < 6; t++) {
                    const lx = (R() * 2 - 1) * (ax - sx * 0.5), lz = (R() * 2 - 1) * (az - sz * 0.5);
                    const [rx, rz] = along ? [sx * 0.5, sz * 0.5] : [sz * 0.5, sx * 0.5];
                    if (!free(lx, lz, rx, rz)) continue;
                    put('unit', lx, lz, 0, sx, sy, sz, along ? 0 : Math.PI / 2, big ? 0 : 1);
                    taken.push([lx, lz, rx, rz]);
                    break;
                }
            }
            // Vent stacks and pipes, small, here and there.
            const nP = Math.min(10, Math.round(area / 110 * R() + R()));
            for (let k = 0; k < nP; k++) {
                const lx = (R() * 2 - 1) * (ax - 0.3), lz = (R() * 2 - 1) * (az - 0.3);
                if (!free(lx, lz, 0.25, 0.25)) continue;
                const r = 0.08 + R() * 0.17;
                put('pipe', lx, lz, 0, r, 0.6 + R() * 1.6, r, 0, R() < 0.5 ? 0 : 1);
            }
        }
    }
    return Object.fromEntries(Object.entries(out).map(([k, v]) => [k, new Float32Array(v)]));
}

/** The kinds' shapes, in their unit sizes: x and z -0.5..0.5 (radius 1 for the round ones), y 0..1; uv.x a part. */
function shapes() {
    const make = () => ({ P: [], N: [], U: [], I: [] });
    const vert = (g, p, n, part) => { g.P.push(...p); g.N.push(...n); g.U.push(part, 0); return g.P.length / 3 - 1; };
    const box = (g, x0, x1, y0, y1, z0, z1, part) => {
        const F = [
            [[1, 0, 0], [[x1, y0, z1], [x1, y0, z0], [x1, y1, z0], [x1, y1, z1]]],
            [[-1, 0, 0], [[x0, y0, z0], [x0, y0, z1], [x0, y1, z1], [x0, y1, z0]]],
            [[0, 1, 0], [[x0, y1, z1], [x1, y1, z1], [x1, y1, z0], [x0, y1, z0]]],
            [[0, 0, 1], [[x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1]]],
            [[0, 0, -1], [[x1, y0, z0], [x0, y0, z0], [x0, y1, z0], [x1, y1, z0]]],
        ];
        for (const [n, q] of F) {
            const a = q.map((p) => vert(g, p, n, part));
            g.I.push(a[0], a[1], a[2], a[0], a[2], a[3]);
        }
    };
    // A ring of `seg` sides from (r0, y0) to (r1, y1), its normals outward (and up as it narrows).
    const ring = (g, r0, y0, r1, y1, seg, part, cx = 0, cz = 0) => {
        const ny = (r0 - r1) / Math.hypot(r0 - r1, y1 - y0), nr = Math.sqrt(1 - ny * ny);
        const base = g.P.length / 3;
        for (let k = 0; k <= seg; k++) {
            const a = (k / seg) * Math.PI * 2, ca = Math.cos(a), sa = Math.sin(a);
            vert(g, [cx + r0 * ca, y0, cz + r0 * sa], [nr * ca, ny, nr * sa], part);
            vert(g, [cx + r1 * ca, y1, cz + r1 * sa], [nr * ca, ny, nr * sa], part);
        }
        for (let k = 0; k < seg; k++) {
            const a = base + 2 * k;
            g.I.push(a, a + 1, a + 3, a, a + 3, a + 2);
        }
    };
    const disc = (g, r, y, seg, part) => {
        const c0 = vert(g, [0, y, 0], [0, 1, 0], part), base = g.P.length / 3;
        for (let k = 0; k <= seg; k++) { const a = (k / seg) * Math.PI * 2; vert(g, [r * Math.cos(a), y, r * Math.sin(a)], [0, 1, 0], part); }
        for (let k = 0; k < seg; k++) g.I.push(c0, base + k + 1, base + k);
    };
    const mesh = (g) => new bro.mesh.Mesh({ positions: new Float32Array(g.P), normals: new Float32Array(g.N), uvs: new Float32Array(g.U), indices: new Uint32Array(g.I) });

    // A unit: its casing, a plinth of rails under it.
    const unit = make();
    box(unit, -0.5, 0.5, 0.08, 1, -0.5, 0.5, 0);
    box(unit, -0.48, 0.48, 0, 0.08, -0.42, 0.42, 1);
    // A pipe: round, a cap over its top.
    const pipe = make();
    ring(pipe, 1, 0, 1, 0.92, 10, 0);
    ring(pipe, 1.6, 0.92, 1.6, 1, 10, 1);
    disc(pipe, 1.6, 1, 10, 1);
    // A water tank (y: 0..1 all of it; the legs' share of its height comes in its record): drawn
    // as its parts, the shader setting their heights (uv.x: 0 legs, 1 tank, 2 roof).
    const tank = make();
    for (const [lx, lz] of [[0.6, 0.6], [-0.6, 0.6], [0.6, -0.6], [-0.6, -0.6]]) ring(tank, 0.07, 0, 0.07, 1, 6, 0, lx, lz);
    ring(tank, 1, 0, 1, 1, 18, 1);
    disc(tank, 1, 0, 18, 1);
    ring(tank, 1.06, 0, 0.0, 1, 18, 2);
    // A mast: a pole, arms near its top.
    const mast = make();
    ring(mast, 1, 0, 0.6, 1, 6, 0);
    box(mast, -4, 4, 0.82, 0.84, -0.3, 0.3, 1);
    box(mast, -0.3, 0.3, 0.9, 0.92, -3, 3, 1);
    return { unit: mesh(unit), pipe: mesh(pipe), tank: mesh(tank), mast: mesh(mast) };
}

/** Stand the roofs' things in `scene`; `massBuf` the buildings' mass buffer (their flags). */
export async function createRooftops(scene, masses, massBuf) {
    const t0 = perf.now();
    const placed = placeRooftops(masses);
    const src = fs.readFileSync(bro.resolvePath('/app/shaders/rooftops.bk'), 'utf8');
    const meshes = shapes();
    const kinds = [];
    await Promise.all(Object.entries(placed).map(async ([name, recs]) => {
        const n = recs.length / REC;
        if (!n) return;
        const spheres = new Float32Array(n * 4);
        for (let i = 0; i < n; i++) {
            const o = i * REC, r = Math.hypot(recs[o + 4], recs[o + 6]) + recs[o + 5] * 0.5;
            spheres.set([recs[o], recs[o + 1] + recs[o + 5] * 0.5, recs[o + 2], r], i * 4);
        }
        const node = scene.createInstancedMesh({
            name: `rooftops_${name}`, mesh: meshes[name], capacity: n, instances: new Float32Array(0),
            color: [1, 1, 1], castsShadow: true, receivesShadow: true,
        });
        node.setCullBounds([-20000, -1000, -20000], [20000, 3000, 20000]);
        await node.setShaderAsync({ module: src, file: 'demos/metropolis/shaders/rooftops.bk',
            uniforms: { now: 0, kind: ['unit', 'pipe', 'tank', 'mast'].indexOf(name), g0x: 0, g0z: 0, g0t: 0, g0r: 0, g1x: 0, g1z: 0, g1t: 0, g1r: 0 } });
        node.setShaderBuffer('recs', bro.kernel.createBuffer(recs));
        node.setShaderBuffer('masses', massBuf);
        node.setInstanceCount(n);
        node.setInstanceCullSpheres(bro.kernel.createBuffer(spheres), { maxDistance: KINDS[name].fade * 1.3 });
        node.fadeOutDist = KINDS[name].fade;
        node.hookStill = true;
        kinds.push({ name, n, node });
    }));
    const counts = Object.fromEntries(kinds.map((k) => [k.name, k.n]));
    console.log(`metropolis: rooftops stood in ${(perf.now() - t0).toFixed(0)} ms: ${JSON.stringify(counts)}`);
    const strikes = [];
    let dustTill = -1, sentAt = -1e9;
    const uniform = (name, v) => { for (const k of kinds) k.node.setShaderUniform(name, v); };
    return {
        nodes: kinds.map((k) => k.node), counts, placed,
        /** The masses' flags changed (a building broken or taken down): read again. */
        rebind() { for (const k of kinds) k.node.setShaderBuffer('masses', massBuf); },
        /** A strike's dust pall at (x, z) from `t0`, as far as it wrecked. */
        strike({ x, z, wrecked, t0: tStrike }) {
            strikes.unshift({ x, z, t0: tStrike, r: wrecked });
            strikes.length = Math.min(strikes.length, 2);
            const g = (i) => strikes[i] ?? { x: 0, z: 0, t0: 0, r: 0 };
            for (const [p, s] of [['g0', g(0)], ['g1', g(1)]]) {
                uniform(p + 'x', s.x); uniform(p + 'z', s.z); uniform(p + 't', s.t0); uniform(p + 'r', s.r);
            }
            dustTill = Math.max(dustTill, tStrike + 361);
        },
        update(now) {
            if (now <= dustTill && now - sentAt > 0.5) { uniform('now', now); sentAt = now; }
        },
    };
}
