// The street furniture: what stands on the sidewalks at a person's scale,
// placed once from the city's graph when it stands, every kind one instanced
// shape (scenery/prop_meshes.js) drawn by shaders/street_props.bk from a
// record per instance, culled on the GPU and dithered out with distance (from
// the air it is under a pixel; nothing of it is left in the far look).
//
//  - Street lamps where the ground's lamp light says they are
//    (ground_mesh.bk lamp_lux): every 26 m along a major road, 32 m along a
//    street, staggered on its two sides, measured along each road's own arc;
//    the pole on the sidewalk by the curb, its luminaire out over the road at
//    LAMP_H. None in a junction's mouth (the signals' poles light those).
//  - Traffic signals where major roads meet: a pole at each corner, its mast
//    arm out over the lanes leaving the junction, a head over each lane facing
//    the traffic coming across, pedestrian heads facing the crossings, a
//    luminaire on its top.
//  - Stop signs on the minor approaches of the junctions without signals, a
//    street-name sign at a corner of every junction.
//  - Fire hydrants along every built-up street; litter bins at the block
//    ends and benches downtown; bus shelters along the major roads; benches
//    facing the parks; bollards at downtown's corners; a mail box and the
//    newspapers' boxes near some of them; rubbish bags out at the kerb here
//    and there along the walk-ups' and terraces' streets.
//  - Awnings over some shops' windows where a ground floor of shops fronts a
//    sidewalk, a canvas over each bay of the shop under its sign; a café
//    table and chairs before each bay of a place to eat, the sidewalk wide; a
//    sandwich board out before some of the other shops.
//  - Here and there downtown, a bicycle left leaning on a lamp's post.
//  - Downtown's streets, a parking meter at the kerb by each stall the ground paints.
//  - Fire escapes down the street fronts of the brick walk-ups, and air conditioners in some
//    of their windows (and the terraces' and rendered blocks'); flowering window
//    boxes under some of the lower front windows of those and of the houses.
//  - Planters in rows across the towers' plazas.
//  - A dumpster and a stack of pallets on some industrial sheds' yards.
//
// Each stands clear of every carriageway and every building's mass (the
// awnings hang on theirs). A strike
// (strike()) takes what is in its crater and lays the rest over away from it as
// the blast's front reaches it, out to past what it wrecked; the dust settles
// on them, and the lamps go out where the ground's do.

import { SEG_FLOATS } from "/lib/city/ground.js";
import { MASS_FLOATS, STYLE } from "/lib/city/buildings.js";
import { hash3, layoutFor, massRecord, floorsOf, openingsOf } from "/lib/city/interior.js";
import { faceFrame } from "/lib/city/interior_layout.js";
import { eateryAt } from "/lib/city/interior_shop.js";
import * as P from "./prop_meshes.js";

const fs = require('fs');

/** A junction's mouth (ground_mesh.bk jr): its crosswalks are painted just past it. */
const JR = 11;
/** The lamps along a road of `level`, and how far out from its centre line their poles stand. */
export const lampSpacing = (level) => (level === 0 ? 26 : 32);
export const lampPole = (halfW) => halfW + 0.6;
/** Where the ground has their light come from (ground_mesh.bk's `side`): under the lens, its arm's 1.8 m out over the road. */
const lampLight = (halfW) => lampPole(halfW) - 1.8;
const LAMP_CD = 1600;

// Each kind: its shape, how far it is drawn (fadeOutDist; dithered out by 1.35 x), the
// sphere about its foot holding it standing or fallen, whether it casts, how long it falls.
const KINDS = {
    lamp:     { mesh: P.lampMesh, fade: 240, r: 9, shadow: true, fall: 1.6, code: 0 },
    signal:   { mesh: () => P.signalMesh(8.1, [4.2, 7.6]), fade: 280, r: 10.5, shadow: true, fall: 1.7, code: 1 },
    signalSt: { mesh: () => P.signalMesh(4.3, [3.3]), fade: 280, r: 10, shadow: true, fall: 1.7, code: 1 },
    shelter:  { mesh: P.shelterMesh, fade: 160, r: 4.2, shadow: true, fall: 0.9, code: 2 },
    nameSign: { mesh: P.nameSignMesh, fade: 120, r: 3.4, shadow: true, fall: 1.0, code: 2 },
    stop:     { mesh: P.stopMesh, fade: 120, r: 2.7, shadow: true, fall: 1.0, code: 2 },
    bench:    { mesh: P.benchMesh, fade: 90, r: 1.4, shadow: true, fall: 0.6, code: 2 },
    bin:      { mesh: P.binMesh, fade: 80, r: 1.1, shadow: true, fall: 0.5, code: 2 },
    hydrant:  { mesh: P.hydrantMesh, fade: 70, r: 0.8, shadow: true, fall: 0.4, code: 2 },
    bollard:  { mesh: P.bollardMesh, fade: 60, r: 0.9, shadow: true, fall: 0.4, code: 2 },
    awning:   { mesh: P.awningMesh, fade: 2400, r: 2.4, shadow: true, fall: 0.8, code: 2 },
    cafe:     { mesh: P.cafeMesh, fade: 90, r: 0.9, shadow: true, fall: 0.5, code: 2 },
    bike:     { mesh: P.bikeMesh, fade: 80, r: 0.9, shadow: true, fall: 0.4, code: 2 },
    escape:   { mesh: P.escapeMesh, fade: 300, r: 3.2, shadow: true, fall: 1.2, code: 2 },
    planter:  { mesh: P.planterMesh, fade: 220, r: 1.2, shadow: true, fall: 0.6, code: 2 },
    windowUnit: { mesh: P.windowUnitMesh, fade: 120, r: 0.6, shadow: true, fall: 0.8, code: 2 },
    windowBox: { mesh: P.windowBoxMesh, fade: 110, r: 0.6, shadow: true, fall: 0.8, code: 2 },
    dumpster: { mesh: P.dumpsterMesh, fade: 160, r: 1.3, shadow: true, fall: 0.9, code: 2 },
    pallets:  { mesh: P.palletsMesh, fade: 110, r: 0.9, shadow: true, fall: 0.6, code: 2 },
    bags:     { mesh: P.bagsMesh, fade: 90, r: 0.9, shadow: true, fall: 0.4, code: 2 },
    board:    { mesh: P.sandwichBoardMesh, fade: 70, r: 0.5, shadow: true, fall: 0.3, code: 2 },
    corner:   { mesh: P.cornerBoxesMesh, fade: 110, r: 1.3, shadow: true, fall: 0.6, code: 2 },
    meter:    { mesh: P.meterMesh, fade: 70, r: 0.9, shadow: true, fall: 0.4, code: 2 },
};
const REC = 12;   // floats a record (street_props.bk recs)
const NEVER = 1e9;

function hash(a, b) {
    let h = (Math.imul(a | 0, 374761393) + Math.imul(b | 0, 668265263)) >>> 0;
    h = Math.imul(h ^ (h >>> 13), 1274126177) >>> 0;
    return ((h ^ (h >>> 16)) >>> 8) / 16777216;
}

/** Where everything stands: { kind: [{ x, z, yaw, a, b, seed }] }, from the city's graph, ground and masses. */
export function placeProps(city) {
    const G = city.graph, ground = city.ground, S = ground.segs, info = ground.info;
    const deg = G.nodes.map((n) => n.edges.length);
    const out = Object.fromEntries(Object.keys(KINDS).map((k) => [k, []]));

    const road = (x, z) => nearestRoad(ground, x, z);
    const half = info.half;

    // The masses by 16 m cells, and whether a point is within `pad` of one's footprint.
    const MD = city.masses.data, nM = city.masses.count, mcell = new Map(), MC = 16;
    for (let i = 0; i < nM; i++) {
        const o = i * MASS_FLOATS, r = Math.hypot(MD[o + 4], MD[o + 6]) + 2;
        for (let a = Math.floor((MD[o] - r) / MC); a <= Math.floor((MD[o] + r) / MC); a++)
            for (let b = Math.floor((MD[o + 2] - r) / MC); b <= Math.floor((MD[o + 2] + r) / MC); b++) {
                const k = a * 100003 + b;
                (mcell.get(k) ?? mcell.set(k, []).get(k)).push(i);
            }
    }
    function inMass(x, z, pad) {
        for (const i of mcell.get(Math.floor(x / MC) * 100003 + Math.floor(z / MC)) ?? []) {
            const o = i * MASS_FLOATS, c = Math.cos(MD[o + 3]), s = Math.sin(MD[o + 3]);
            const dx = x - MD[o], dz = z - MD[o + 2];
            if (Math.abs(c * dx - s * dz) < MD[o + 4] + pad && Math.abs(s * dx + c * dz) < MD[o + 6] + pad) return true;
        }
        return false;
    }

    // What has been stood, by 4 m cells: nothing within the sum of two radii of another.
    const taken = new Map(), TC = 4;
    function free(x, z, r) {
        const a0 = Math.floor((x - r - 3) / TC), a1 = Math.floor((x + r + 3) / TC);
        const b0 = Math.floor((z - r - 3) / TC), b1 = Math.floor((z + r + 3) / TC);
        for (let a = a0; a <= a1; a++) for (let b = b0; b <= b1; b++)
            for (const q of taken.get(a * 100003 + b) ?? []) if (Math.hypot(q[0] - x, q[1] - z) < q[2] + r) return false;
        return true;
    }
    function take(x, z, r) {
        const k = Math.floor(x / TC) * 100003 + Math.floor(z / TC);
        (taken.get(k) ?? taken.set(k, []).get(k)).push([x, z, Math.min(r, 3)]);
    }
    // Stand one of `kind` at (x, z), its +x toward the road along (ax, az), if it is on a sidewalk
    // (`kerb` m at least from every carriageway), clear of the masses and of what stands.
    function stand(kind, x, z, ax, az, r, extra = {}, kerb = 0.3) {
        if (road(x, z).kerb < kerb || inMass(x, z, r * 0.6 + 0.2) || !free(x, z, r)) return false;
        take(x, z, r);
        out[kind].push({ x, z, yaw: Math.atan2(-az, ax), a: 0, b: 0, seed: hash(Math.round(x * 10), Math.round(z * 10)), ...extra });
        return true;
    }

    // Each road's arc: where s metres along it is, and its direction there.
    const arcs = G.edges.map((e) => {
        const p = e.pts, m = p.length / 2, cum = new Float64Array(m);
        for (let k = 1; k < m; k++) cum[k] = cum[k - 1] + Math.hypot(p[2 * k] - p[2 * k - 2], p[2 * k + 1] - p[2 * k - 1]);
        return { cum, L: cum[m - 1] };
    });
    function at(ei, s) {
        const p = G.edges[ei].pts, { cum } = arcs[ei], m = cum.length;
        let k = 1;
        while (k < m - 1 && cum[k] < s) k++;
        const l = cum[k] - cum[k - 1] || 1e-9, t = Math.max(0, Math.min(1, (s - cum[k - 1]) / l));
        const tx = (p[2 * k] - p[2 * k - 2]) / l, tz = (p[2 * k + 1] - p[2 * k - 1]) / l;
        return [p[2 * k - 2] + tx * l * t, p[2 * k - 1] + tz * l * t, tx, tz];
    }
    // A point `sn` m from node `ni` along road `ei`, `u` m to the right of the way out of the junction.
    function fromNode(ni, ei, sn, u) {
        const e = G.edges[ei], out1 = e.a === ni, L = arcs[ei].L;
        const [x, z, tx0, tz0] = at(ei, out1 ? sn : L - sn);
        const tx = out1 ? tx0 : -tx0, tz = out1 ? tz0 : -tz0;
        return { x: x - tz * u, z: z + tx * u, tx, tz, rx: -tz, rz: tx };
    }

    // The zones each road's two sides front (their lots'), for what stands where.
    const fronts = G.edges.map(() => [[], []]);
    for (const L of city.lots) {
        const ei = L.edge;
        if (ei == null || ei < 0 || !G.edges[ei]) continue;
        const p = G.edges[ei].pts, { cum } = arcs[ei];
        let bd = 1e18, bs = 0, bu = 0;
        for (let k = 1; k < cum.length; k++) {
            const ax = p[2 * k - 2], az = p[2 * k - 1], dx = p[2 * k] - ax, dz = p[2 * k + 1] - az, l2 = dx * dx + dz * dz || 1e-9;
            const t = Math.max(0, Math.min(1, ((L.x - ax) * dx + (L.z - az) * dz) / l2));
            const ex = L.x - ax - dx * t, ez = L.z - az - dz * t, d = ex * ex + ez * ez;
            if (d < bd) { bd = d; bs = cum[k - 1] + t * Math.sqrt(l2); bu = dx * ez - dz * ex; }
        }
        fronts[ei][bu > 0 ? 0 : 1].push([bs - L.w / 2 - 2, bs + L.w / 2 + 2, L.zone]);
    }
    const sc = info.surfCells, sf = info.surfCell;
    const surf = (x, z) => {
        const i = Math.floor((x + half) / sf), j = Math.floor((z + half) / sf);
        if (i < 0 || j < 0 || i >= sc || j >= sc) return 0;
        const c = j * sc + i;
        return (ground.surf[c >> 2] >>> ((c & 3) * 8)) & 255;
    };
    // The zone road `ei`'s side (+1 right, -1 left) fronts at s: a lot's, or 'park', or null.
    function zoneAt(ei, side, s) {
        for (const [a, b, z] of fronts[ei][side > 0 ? 0 : 1]) if (s >= a && s <= b) return z;
        const e = G.edges[ei], [x, z, tx, tz] = at(ei, s), u = side * (e.halfW + e.walkW + 4);
        return surf(x - tz * u, z + tx * u) === 3 ? 'park' : null;
    }
    const DENSE = { tower: 2, urban: 1, mixed: 1 };

    // Junctions: signals where two major roads meet, else stop signs on the minor approaches;
    // a street-name sign at a corner of each.
    const junctions = [];
    G.nodes.forEach((n, ni) => {
        if (deg[ni] < 3 || n.edges.some((ei) => G.edges[ei].kind === 'bridge')) return;
        const majors = n.edges.filter((ei) => G.edges[ei].level === 0).length;
        // (Where two major roads cross, or one meets a street in the dense blocks: a side
        // street's tee on an arterial out in the houses keeps its stop sign.)
        const dense = n.edges.some((ei) => {
            const e = G.edges[ei], s = e.a === ni ? JR + 6 : arcs[ei].L - JR - 6;
            return DENSE[zoneAt(ei, 1, s)] || DENSE[zoneAt(ei, -1, s)];
        });
        junctions.push({ ni, signals: majors >= 3 || (majors >= 2 && dense), majors });
    });
    for (const { ni, signals } of junctions) {
        if (!signals) continue;
        const n = G.nodes[ni], e0 = n.edges.find((ei) => G.edges[ei].level === 0);
        const a0 = fromNode(ni, e0, 1, 0), seed = hash(ni, 7);
        for (const ei of n.edges) {
            const e = G.edges[ei], u = e.halfW + 0.8;
            // On the corner: past the widest crossing road's carriageway, on its sidewalk.
            const w = Math.max(...n.edges.filter((ej) => ej !== ei).map((ej) => G.edges[ej].halfW)) + 1.2;
            for (const sn of [w, w + 0.8, w + 1.6, w - 0.6, w + 2.4]) {
                const q = fromNode(ni, ei, sn, u);
                // (Approaches nearer the first's axis than across it go together.)
                const b = Math.abs(q.tx * a0.tx + q.tz * a0.tz) > 0.7 ? 0 : 1;
                if (stand(e.level === 0 ? 'signal' : 'signalSt', q.x, q.z, -q.rx, -q.rz, 1.2, { b, seed }, 0.4)) break;
            }
        }
    }
    // The lamps (after the signals: none crowds a signal's pole).
    G.edges.forEach((e, ei) => {
        if (e.kind === 'bridge') return;
        const sp = lampSpacing(e.level), pole = lampPole(e.halfW), L = arcs[ei].L;
        const ja = deg[e.a] > 2, jb = deg[e.b] > 2;
        for (let k = 0; k < 2; k++) {
            const side = k ? -1 : 1;
            for (let s = k ? sp / 2 : 0; s <= L + 1e-6; s += sp) {
                if ((ja && s < JR) || (jb && L - s < JR)) continue;
                const [x, z, tx, tz] = at(ei, s), nx = -tz * side, nz = tx * side;
                // (Kept 4 m from another lamp, where two roads' ends meet; what comes after may
                // stand beside it.)
                const px = x + nx * pole, pz = z + nz * pole;
                if (free(px, pz, 3) && stand('lamp', px, pz, -nx, -nz, 1.0) && DENSE[zoneAt(ei, side, s)] && hash(ei * 977 + k, Math.round(s)) < 0.12) {
                    // A bicycle left against it, along the kerb on the sidewalk's side, leaning in.
                    const bx = px + nx * 0.3, bz = pz + nz * 0.3;
                    if (road(bx, bz).kerb > 0.4 && !inMass(bx, bz, 0.6)) {
                        take(bx, bz, 0.9);
                        out.bike.push({ x: bx, z: bz, yaw: Math.atan2(-nx, -nz), a: 0, b: 0, seed: hash(Math.round(bx * 10), Math.round(bz * 10)) });
                    }
                }
            }
        }
    });
    for (const { ni, signals, majors } of junctions) {
        const n = G.nodes[ni];
        if (!signals) {
            for (const ei of n.edges) {
                const e = G.edges[ei];
                if (majors > 0 && e.level === 0) continue;
                // On the approach's right, before its crossing, facing the traffic coming in.
                for (const sn of [JR + 4.2, JR + 5.5, JR + 7]) {
                    const q = fromNode(ni, ei, sn, -(e.halfW + 0.5));
                    if (stand('stop', q.x, q.z, q.tz, -q.tx, 0.5)) break;
                }
            }
        }
        // The street-name sign: at the corner between the first road and the next round.
        const e0 = n.edges[0], E0 = G.edges[e0];
        const t0 = fromNode(ni, e0, 1, 0);
        let e1 = n.edges[1], ba = 1e9;
        for (const ej of n.edges.slice(1)) {
            const t = fromNode(ni, ej, 1, 0), ang = Math.atan2(t0.tx * t.tz - t0.tz * t.tx, t0.tx * t.tx + t0.tz * t.tz);
            const a = ang < 0 ? ang + 2 * Math.PI : ang;
            if (a < ba) { ba = a; e1 = ej; }
        }
        const t1 = fromNode(ni, e1, 1, 0);
        // (e1 is the next road round to the right of the way out along e0: the corner between them.)
        const w = G.edges[e1].halfW + 1.1;
        for (const sn of [w, w + 1, w + 2, w + 3]) {
            const q = fromNode(ni, e0, sn, E0.halfW + 0.7);
            const yaw = Math.atan2(q.rz, -q.rx);
            if (stand('nameSign', q.x, q.z, -q.rx, -q.rz, 0.4, { a: Math.atan2(-t1.tz, t1.tx) - yaw })) break;
        }
    }

    // Along each road's sides, by the zone they front.
    G.edges.forEach((e, ei) => {
        if (e.kind === 'bridge') return;
        const L = arcs[ei].L, ja = deg[e.a] > 2, jb = deg[e.b] > 2;
        const s0 = ja ? JR + 4 : 3, s1 = L - (jb ? JR + 4 : 3);
        if (s1 <= s0) return;
        for (const side of [1, -1]) {
            const put = (kind, s, u, r, extra) => {
                if (s < s0 || s > s1) return false;
                const [x, z, tx, tz] = at(ei, s), nx = -tz * side, nz = tx * side;
                return stand(kind, x + nx * u, z + nz * u, -nx, -nz, r, extra);
            };
            const zone = (s) => zoneAt(ei, side, s);
            const h = (k) => hash(ei * 4 + (side > 0 ? 0 : 1), k);
            // What stands along the sidewalk stands by a lamp, `off` m from the one nearest s
            // (on the side s is): the gaps between the lamps are the street trees'
            // (scenery/tree_sites.js), so it is 4 m and more from any.
            const sp = lampSpacing(e.level), l0 = side > 0 ? 0 : sp / 2;
            const byLamp = (s, off) => { const ls = Math.round((s - l0) / sp) * sp + l0; return ls + (s >= ls ? off : -off); };
            // Hydrants: one near each built-up block end, and every 110 m along.
            for (let s = s0 + 2 + (side > 0 ? 0 : 55); s <= s1; s += 110) {
                const z = zone(s);
                if (z && z !== 'park') for (const ds of [0, sp, -sp]) if (put('hydrant', byLamp(s + ds, 2.6), e.halfW + 0.45, 0.4)) break;
            }
            // Bins at the dense blocks' ends, and every 70 m along downtown's.
            for (const s of [s0 + 3, s1 - 3]) if (DENSE[zone(s)]) for (const ds of [0, sp, -sp]) if (put('bin', byLamp(s + ds, 1.7), e.halfW + 0.55, 0.4)) break;
            for (let s = s0 + 40; s < s1 - 20; s += 70) if (zone(s) === 'tower') put('bin', byLamp(s, 1.7), e.halfW + 0.55, 0.4);
            // A mail box and the newspapers' boxes near some of downtown's corners.
            for (const [k, s] of [[0, s0 + 9], [1, s1 - 9]]) {
                if ((zone(s) === 'tower' || zone(s) === 'mixed') && h(60 + k) < 0.45) {
                    for (const ds of [0, sp, -sp]) if (put('corner', byLamp(s + ds, 2.4), e.halfW + 0.5, 1.2)) break;
                }
            }
            // Rubbish bags put out at the kerb here and there along the walk-ups' and terraces' streets.
            for (let s = s0 + 20 + h(70) * 20; s < s1 - 15; s += 45) {
                const z = zone(s);
                if ((z === 'urban' || z === 'mixed' || z === 'rowhouse') && h(71 + Math.round(s)) < 0.3) put('bags', byLamp(s, 3.4), e.halfW + 0.75, 0.9);
            }
            // Bus shelters along the major roads, every 300 m on each side, staggered.
            if (e.level === 0 && e.walkW >= 3.2) {
                for (let s = (side > 0 ? 110 : 260); s < s1 - 20; s += 300) {
                    if (s < s0 + 20 || !DENSE[zone(s)]) continue;
                    for (const ds of [0, sp, -sp, 2 * sp]) if (put('shelter', byLamp(s + ds, 4.6), e.halfW + 1.6, 2.6)) break;
                }
            }
            // Benches: downtown every 90 m or so, and along a park's edge facing it.
            for (let s = s0 + 25, k = 0; s < s1 - 10; s += 30, k++) {
                const z = zone(s);
                if ((z === 'park' && h(k) < 0.6) || (DENSE[z] === 2 && k % 3 === 0 && h(k) < 0.7) || (z === 'urban' && k % 4 === 0 && h(k) < 0.4)) {
                    put('bench', byLamp(s, 3.2), e.halfW + Math.min(1.15, e.walkW - 0.6), 1.0);
                }
            }
            // Parking meters downtown, along the streets (not the major roads), one at each
            // stall's line the ground paints (ground_mesh.bk: every 6.1 m of the road's arc,
            // 20 m and more from a junction), at the kerb.
            if (e.level === 1) {
                const m0 = ja ? JR + 9.5 : 0, m1 = L - (jb ? JR + 9.5 : 0);
                for (let s = Math.ceil(m0 / 6.1) * 6.1; s <= m1; s += 6.1) {
                    if (DENSE[zone(s)] && hash(ei * 31 + (side > 0 ? 0 : 1), Math.round(s * 10)) < 0.85) put('meter', s, e.halfW + 0.4, 0.3);
                }
            }
            // Bollards at downtown's corners, a row of three along the kerb.
            for (const [s, dir] of [[s0 + 1, 1], [s1 - 1, -1]]) {
                if (zone(s) !== 'tower') continue;
                for (let k = 0; k < 3; k++) put('bollard', s + dir * k * 1.6, e.halfW + 0.35, 0.3);
            }
        }
    });
    shopFronts(city, out, road);
    fireEscapes(city, out, road);
    plazas(city, out, road);
    yardsOfSheds(city, out, road, inMass);
    return out;
}

/**
 * On the industrial sheds' yards before their fronts: a dumpster by one front corner of some,
 * a stack of pallets by the other, each where the yard is clear of the sidewalk and of
 * every building.
 */
function yardsOfSheds(city, out, road, inMass) {
    const MD = city.masses.data, nM = city.masses.count;
    for (let i = 0; i < nM; i++) {
        const M = massRecord(MD, i);
        if (M.style !== STYLE.industrial) continue;
        const c = Math.cos(M.yaw), s = Math.sin(M.yaw);
        const world = (x, z) => [M.cx + c * x + s * z, M.cz - s * x + c * z];
        const side = hash3(M.id, 131, 1) < 0.5 ? -1 : 1;
        for (const [kind, sd, out_, r, p] of [['dumpster', side, 1.4, 1.3, 0.45], ['pallets', -side, 1.2, 1.0, 0.35]]) {
            if (hash3(M.id, kind.length, 137) > p) continue;
            const [x, z] = world(sd * (M.hw - 2.0), M.hd + out_);
            if (road(x, z).kerb < 5.5 || inMass(x, z, r)) continue;
            out[kind].push({ x, z, yaw: M.yaw + Math.PI / 2 + (hash3(M.id, kind.length, 139) - 0.5) * 0.3, a: 0, b: 0, seed: hash3(M.id, kind.length, 149) });
        }
    }
}

/**
 * Planters on the towers' plazas (buildings.js: a glass shaft set back behind one, its lobby on
 * the ground): a row across it, halfway between the lobby and the sidewalk, a planter every
 * 5 m, clear of the way in at its middle; a second row nearer the street on the deeper ones.
 */
function plazas(city, out, road) {
    const MD = city.masses.data, nM = city.masses.count;
    for (let i = 0; i < nM; i++) {
        const M = massRecord(MD, i);
        if (M.style !== STYLE.glass || Math.abs(M.groundH - 5.6) > 0.05 || M.h < 30) continue;
        const c = Math.cos(M.yaw), s = Math.sin(M.yaw);
        const world = (x, z) => [M.cx + c * x + s * z, M.cz - s * x + c * z];
        // (The plaza's depth: out from the lobby to where the sidewalk begins.)
        let depth = 0;
        for (let t = 1; t <= 40; t++) {
            const [x, z] = world(0, M.hd + t);
            if (road(x, z).kerb < 3.6) { depth = t - 1; break; }
        }
        if (depth < 7) continue;
        const rows = depth > 15 ? [0.38, 0.72] : [0.5];
        for (const f of rows) {
            const zr = M.hd + depth * f;
            for (let x = -M.hw + 2.5; x <= M.hw - 2.5; x += 5) {
                if (Math.abs(x) < 3.5) continue;
                const [px, pz] = world(x, zr);
                if (road(px, pz).kerb < 4.5) continue;
                out.planter.push({ x: px, z: pz, yaw: M.yaw, a: 0, b: 0, seed: hash3(M.id, Math.round(x), 97) });
            }
        }
    }
}

/**
 * Fire escapes on the brick walk-ups' street fronts (four to eight floors): on most, one (two
 * on a front of six bays or more) centred on a line between two bays, a platform at every
 * floor over the ground floor with its stair down to the next, the lowest's stair stopping
 * short over the sidewalk. And in the windows of the walk-ups, terraces and rendered blocks
 * (front and back, over the ground floor), an air conditioner in one in ten or so, at its sill,
 * none behind an escape.
 */
function fireEscapes(city, out, road) {
    const MD = city.masses.data, nM = city.masses.count;
    const bayW = layoutFor(STYLE.brick, false, false).bay;
    const UNITS = { [STYLE.brick]: 0.12, [STYLE.rowhouse]: 0.06, [STYLE.stucco]: 0.09, [STYLE.siding]: 0, [STYLE.plaster]: 0 };
    const BOXES = { [STYLE.brick]: 0.05, [STYLE.rowhouse]: 0.14, [STYLE.stucco]: 0.12, [STYLE.siding]: 0.08, [STYLE.plaster]: 0.1 };
    for (let i = 0; i < nM; i++) {
        const M = massRecord(MD, i);
        const rate = UNITS[M.style];
        if (rate === undefined || M.h > 40) continue;
        const F = floorsOf(M);
        const c = Math.cos(M.yaw), s = Math.sin(M.yaw);
        const world = (x, z) => [M.cx + c * x + s * z, M.cz - s * x + c * z];
        const [mx, mz] = world(0, M.hd + 1.0);
        const k = road(mx, mz).kerb;
        const nb = Math.max(1, Math.floor(2 * M.hw / bayW + 0.501)), bw = 2 * M.hw / nb;
        const escape = M.style === STYLE.brick && M.h <= 30 && hash3(M.id, 71, 5) <= 0.6 && F.length >= 4 && k >= 0.5 && k <= 8 && nb >= 2;
        const lines = !escape ? [] : nb >= 6 ? [Math.round(nb / 4), nb - Math.round(nb / 4)] : [Math.max(1, Math.round(nb / 2 + (hash3(M.id, 73, 1) < 0.5 ? -0.5 : 0.5)))];
        for (const face of [0, 1]) {
            const { at } = faceFrame(M, face);
            for (const f of F) {
                if (f.ground) continue;
                for (const w of openingsOf(M, face, f).list) {
                    if (w.door || rate === 0 || hash3(M.id * 4 + face, f.fl * 64 + w.bay, 83) > rate) continue;
                    // (The escapes' platforms run a bay to each side of their line.)
                    if (face === 0 && lines.some((ln) => w.bay === ln - 1 || w.bay === ln)) continue;
                    const [lx, lz] = at((w.u0 + w.u1) / 2, 0), [x, z] = world(lx, lz);
                    out.windowUnit.push({ x, z, yaw: M.yaw + (face ? Math.PI : 0), a: 0, b: 0, yAbs: M.y0 + w.y0, seed: hash3(M.id, w.bay, 89) });
                }
            }
        }
        // Window boxes under some of the lower windows of the street front, none at a shop.
        const boxRate = BOXES[M.style] ?? 0;
        if (boxRate > 0 && k >= 0.5 && k <= 12) {
            for (const f of F) {
                if (f.fl > 2 || (f.ground && (M.flags & 2))) continue;
                for (const w of openingsOf(M, 0, f).list) {
                    if (w.door || hash3(M.id * 4, f.fl * 64 + w.bay, 83) <= rate || hash3(M.id, f.fl * 64 + w.bay, 101) > boxRate) continue;
                    if (lines.some((ln) => w.bay === ln - 1 || w.bay === ln)) continue;
                    const [lx, lz] = faceFrame(M, 0).at((w.u0 + w.u1) / 2, 0), [x, z] = world(lx, lz);
                    out.windowBox.push({ x, z, yaw: M.yaw, a: 0, b: 0, yAbs: M.y0 + w.y0, seed: hash3(M.id, w.bay, 103) });
                }
            }
        }
        for (const ln of lines) {
            if (ln < 1 || ln >= nb) continue;
            const [x, z] = world(ln * bw - M.hw, M.hd);
            const seed = hash3(M.id, ln, 79);
            for (const f of F) {
                if (f.ground) continue;
                out.escape.push({ x, z, yaw: M.yaw, a: f.fl === 1 ? 0.9 : M.floorH, b: 0, yAbs: M.y0 + f.y0, seed });
            }
        }
    }
}

/**
 * Awnings and café tables before the shop fronts: a ground floor of shops (facade.bk) is shops
 * two to four bays wide (signs.bk's units, by the same hashes), and some of them have an awning
 * over their windows, a canvas a bay wide over each, under the fascia (0.76 of the floor up),
 * where the front faces a sidewalk; a place to eat (signs.bk's eatery, interior_shop.js's) has
 * a table and two chairs out before each bay where the sidewalk is wide enough to pass them.
 */
function shopFronts(city, out, road) {
    const MD = city.masses.data, nM = city.masses.count;
    const bayW = layoutFor(0, true, true).bay;
    for (let i = 0; i < nM; i++) {
        const o = i * MASS_FLOATS;
        if ((Math.round(MD[o + 14]) & 2) === 0) continue;
        const cx = MD[o], cz = MD[o + 2], yaw = MD[o + 3], hw = MD[o + 4], hd = MD[o + 6], gh = MD[o + 8];
        const id = Math.floor(MD[o + 10] * 1048576), c = Math.cos(yaw), s = Math.sin(yaw);
        const nb = Math.max(1, Math.floor(2 * hw / bayW + 0.501)), bw = 2 * hw / nb;
        const span = 2 + Math.floor(Math.fround(hash3(id, 17, 3) * 3));
        const world = (x, z) => [cx + c * x + s * z, cz - s * x + c * z];
        // (The front over a sidewalk: its middle within 8 m of a kerb, a metre out from it clear of the road.)
        const [mx, mz] = world(0, hd + 1.0);
        const k = road(mx, mz).kerb;
        if (k < 0.5 || k > 8) continue;
        for (let bay = 0; bay < nb; bay++) {
            const unit = Math.floor(bay / span), u = (bay + 0.5) * bw;
            if (hash3(unit, id, 47) < 0.45) {
                const [x, z] = world(u - hw, hd);
                out.awning.push({ x, z, yaw, a: bw - 0.25, b: 0.76 * gh, seed: hash3(unit, id, 53) });
            }
            // (A table 1.3 m out, its chairs along the wall to 1.65 m: 2 m of sidewalk past it.)
            if (k > 2.6 &&eateryAt({ id, hw }, u, bw, nb, hash3)) {
                const [x, z] = world(u - hw + (hash3(bay, id, 59) - 0.5) * 0.5, hd + 1.3);
                out.cafe.push({ x, z, yaw: yaw + (hash3(bay, id, 61) - 0.5) * 0.3, a: 0, b: 0, seed: hash3(bay, id, 67) });
            } else if (k > 2.2 && bay % span === 0 && hash3(unit, id, 107) < 0.22) {
                // A sandwich board out on the sidewalk before some shops, at their first bay.
                const [x, z] = world(u - hw + (hash3(unit, id, 109) - 0.5) * 1.2, hd + 0.9);
                out.board.push({ x, z, yaw: yaw + (hash3(unit, id, 113) - 0.5) * 0.4, a: 0, b: 0, seed: hash3(unit, id, 127) });
            }
        }
    }
}

/** The street lamps' illuminance at (s along, u across) a road (ground_mesh.bk lamp_lux). */
function lampLux(s, u, sp, side) {
    const H = P.LAMP_H;
    let e = 0;
    for (let k = 0; k < 2; k++) {
        const off = k ? sp * 0.5 : 0, su = k ? -side : side, base = Math.floor((s - off) / sp) * sp + off;
        for (let j = 0; j < 2; j++) {
            const dx = s - (base + j * sp), du = u - su, r2 = dx * dx + du * du + H * H;
            e += LAMP_CD * H / (r2 * Math.sqrt(r2));
        }
    }
    return e;
}

/**
 * Stand the city's street furniture in `scene`. `groundBatch(coords, out)` is the ground's
 * height at each (x, z) (the physics field's, which the drawn ground is). Returns
 * { setNight(n), strike({ x, z, radius, wrecked, t0, front }), update(now), lamps, counts, nodes }.
 */
export async function createStreetProps(scene, city, { groundBatch }) {
    const t0 = perf.now();
    const placed = placeProps(city);
    const tp = perf.now();
    const src = fs.readFileSync(bro.resolvePath('/app/shaders/street_props.bk'), 'utf8');
    // (The lamps' light on what stands, measured once at its foot.)
    const lux = (x, z) => nearestRoad(city.ground, x, z).lux;
    const kinds = [];
    for (const [name, list] of Object.entries(placed)) {
        if (!list.length) continue;
        const K = KINDS[name], n = list.length;
        // (Each kind's records in the Z order of 64 m cells: what a strike reaches lies in a
        // span of them, and only that span is sent again.)
        const zkey = (p) => {
            let a = Math.max(0, Math.floor(p.x / 64) + 32768), b = Math.max(0, Math.floor(p.z / 64) + 32768), k = 0;
            for (let bit = 0; bit < 16; bit++) k += (((a >> bit) & 1) * 2 ** (2 * bit)) + (((b >> bit) & 1) * 2 ** (2 * bit + 1));
            return k;
        };
        for (const p of list) p.zk = zkey(p);
        list.sort((p, q) => p.zk - q.zk);
        const coords = new Float32Array(2 * n), ys = new Float32Array(n);
        list.forEach((p, i) => { coords[2 * i] = p.x; coords[2 * i + 1] = p.z; });
        groundBatch(coords, ys);
        // (The spheres held at the foot, standing or fallen: a strike widens a pushed one's.)
        const recs = new Float32Array(n * REC), spheres = new Float32Array(n * 4);
        list.forEach((p, i) => {
            // (What hangs at a height given absolute, `yAbs`, is lifted to it from the ground: b.)
            const b = p.yAbs !== undefined ? p.yAbs - ys[i] : p.b;
            recs.set([p.x, ys[i], p.z, p.yaw, p.a, p.seed, b, lux(p.x, p.z), NEVER, 0, 0, 0], i * REC);
            spheres.set([p.x, ys[i] + (p.yAbs !== undefined ? b : 0), p.z, K.r], i * 4);
        });
        kinds.push({ name, K, n, recs, spheres });
    }
    const nodes = [];
    await Promise.all(kinds.map(async (k) => {
        const node = scene.createInstancedMesh({
            name: `street_${k.name}`, mesh: k.K.mesh(), capacity: k.n, instances: new Float32Array(0),
            color: [1, 1, 1], castsShadow: k.K.shadow, receivesShadow: true,
        });
        node.setCullBounds([-20000, -1000, -20000], [20000, 2000, 20000]);
        await node.setShaderAsync({ module: src, file: 'demos/metropolis/shaders/street_props.bk',
            uniforms: { now: 0, night: 0, fall_t: k.K.fall, lamps: 0, g0x: 0, g0z: 0, g0t: 0, g0r: 0, g1x: 0, g1z: 0, g1t: 0, g1r: 0 } });
        k.buf = bro.kernel.createBuffer(k.recs);
        node.setShaderBuffer('recs', k.buf);
        node.setInstanceCount(k.n);
        k.sbuf = bro.kernel.createBuffer(k.spheres);
        node.setInstanceCullSpheres(k.sbuf, { maxDistance: k.K.fade * 1.4 + k.K.r });
        node.fadeOutDist = k.K.fade;
        node.hookStill = true;
        k.node = node;
        nodes.push(node);
    }));
    const counts = Object.fromEntries(kinds.map((k) => [k.name, k.n]));
    console.log(`metropolis: street furniture placed in ${(tp - t0).toFixed(0)} ms, drawn in ${(perf.now() - tp).toFixed(0)} ms: ${JSON.stringify(counts)}`);

    // The strikes, newest first (two kept for the dust, as the buildings keep them), and how
    // long the props' clock is sent: every frame while something falls, then twice a second
    // while the dust settles.
    const strikes = [];
    let fallsTill = -1, dustTill = -1, sentAt = -1e9;
    const uniform = (name, v) => { for (const k of kinds) k.node.setShaderUniform(name, v); };
    return {
        nodes, counts,
        /** The lamps' poles, x z a pole (for what else stands on the sidewalks to keep clear of). */
        lamps: Float32Array.from((placed.lamp ?? []).flatMap((p) => [p.x, p.z])),
        /** The bus shelters, [{ x, z }] (scenery/pedestrians.js keeps its walkers past them). */
        shelters: (placed.shelter ?? []).map((p) => ({ x: p.x, z: p.z })),
        // (The lamps switch with the ground's: on from dusk.)
        setNight(n) { uniform('night', n); uniform('lamps', n > 0.5 ? 1 : 0); },
        /**
         * A strike at (x, z), called once the ground has its crater: what stands within 1.5
         * `radius` (the bowl and its thrown-up rim) is taken when the front (`front` m/s from
         * `t0`, on update's clock) reaches it, and what stands on the ejecta beyond, out to 2.5,
         * stands on the ground as it now is; what stands within `wrecked` falls flat away from
         * it, and beyond, out to 2.5 x, leans less and less, the small things pushed along.
         */
        strike({ x, z, radius, wrecked, t0: tStrike, front = 500 }) {
            const tw = perf.now();
            let reach = 0;
            for (const k of kinds) {
                const R = k.recs, Sp = k.spheres, rim = [], runs = [];
                const far2 = (2.5 * wrecked) ** 2;
                for (let i = 0; i < k.n; i++) {
                    const o = i * REC, dx = R[o] - x, dz = R[o + 2] - z, d2 = dx * dx + dz * dz;
                    if (d2 > far2 || R[o + 8] < NEVER) continue;
                    const d = Math.sqrt(d2);
                    // (The span of the records changed: sent in one write, which costs far
                    // less than several short ones.)
                    if (!runs.length) runs.push([i, i]); else runs[0][1] = i;
                    const h = R[o + 5], hit = tStrike + d / front;
                    if (d < radius * 1.5) { R.set([hit, 0, 0, -1], o + 8); }
                    else {
                        if (d < radius * 2.5) rim.push(i);
                        const k1 = d < wrecked ? 1 : Math.pow(1 - (d - wrecked) / (1.5 * wrecked), 1.5);
                        const tilt = d < wrecked ? 1.35 + 0.15 * h : k1 * (0.2 + 0.9 * h);
                        if (tilt < 0.03) continue;
                        const slide = k.K.code === 2 ? k1 * 8 * (0.5 + h) * Math.max(0, 1 - d / (2 * wrecked)) : 0;
                        R.set([hit, tilt, Math.atan2(dz, dx) + (h - 0.5) * 0.5, slide], o + 8);
                        Sp[i * 4 + 3] = k.K.r + slide;
                    }
                    reach = Math.max(reach, d);
                }
                if (rim.length) {
                    const xz = new Float32Array(2 * rim.length), ys = new Float32Array(rim.length);
                    rim.forEach((i, j) => { xz[2 * j] = R[i * REC]; xz[2 * j + 1] = R[i * REC + 2]; });
                    groundBatch(xz, ys);
                    rim.forEach((i, j) => { R[i * REC + 1] = ys[j]; Sp[i * 4 + 1] = ys[j]; });
                }
                if (!runs.length) continue;
                for (const [a, b] of runs) {
                    k.buf.write(R.subarray(a * REC, (b + 1) * REC), a * REC * 4);
                    k.sbuf.write(Sp.subarray(a * 4, (b + 1) * 4), a * 16);
                }
                k.node.setShaderBuffer('recs', k.buf);
                k.node.setInstanceCullSpheres(k.sbuf, { maxDistance: k.K.fade * 1.4 + k.K.r });
            }
            console.log(`metropolis: impact: street furniture ${(perf.now() - tw).toFixed(1)} ms`);
            strikes.unshift({ x, z, t0: tStrike, r: wrecked });
            strikes.length = Math.min(strikes.length, 2);
            const g = (i) => strikes[i] ?? { x: 0, z: 0, t0: 0, r: 0 };
            for (const [p, s] of [['g0', g(0)], ['g1', g(1)]]) {
                uniform(p + 'x', s.x); uniform(p + 'z', s.z); uniform(p + 't', s.t0); uniform(p + 'r', s.r);
            }
            fallsTill = Math.max(fallsTill, tStrike + reach / front + 2);
            dustTill = Math.max(dustTill, tStrike + 361);
            for (const k of kinds) k.node.hookStill = false;
        },
        /** Each frame: the props' clock (main.js simT), while a strike's falls or dust go on. */
        update(now) {
            if (now <= fallsTill) { uniform('now', now); sentAt = now; return; }
            if (fallsTill > 0) { for (const k of kinds) k.node.hookStill = true; fallsTill = -1; uniform('now', now); sentAt = now; }
            if (now <= dustTill && now - sentAt > 0.5) { uniform('now', now); sentAt = now; }
        },
    };
}

/**
 * The nearest carriageway to (x, z) (ground_mesh.bk's search over the paint lists): how far
 * its kerb is (m, below 0 on it), and the street lamps' light there by night (lux).
 */
export function nearestRoad(ground, x, z) {
    const S = ground.segs, info = ground.info, pc = info.paintCell, pn = info.paintCells, half = info.half;
    const ci = Math.floor((x + half) / pc), cj = Math.floor((z + half) / pc);
    if (ci < 0 || cj < 0 || ci >= pn || cj >= pn) return { kerb: 1e9, lux: 0 };
    const c = cj * pn + ci;
    let best = 1e9, lux = 0;
    for (let k = ground.paintStart[c]; k < ground.paintStart[c + 1]; k++) {
        const o = ground.paintSegs[k] * SEG_FLOATS;
        const ax = S[o], az = S[o + 1], dx = S[o + 2] - ax, dz = S[o + 3] - az, l2 = dx * dx + dz * dz || 1e-9;
        const t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / l2));
        const ex = x - ax - dx * t, ez = z - az - dz * t, l = Math.sqrt(l2), d = Math.hypot(ex, ez) - S[o + 6];
        if (d < best) {
            best = d;
            lux = d < S[o + 7] + 0.5 ? lampLux(S[o + 8] + t * l, (dx * ez - dz * ex) / l, lampSpacing(S[o + 10] < 0.5 ? 0 : 1), lampLight(S[o + 6])) : 0;
        }
    }
    return { kerb: best, lux };
}
