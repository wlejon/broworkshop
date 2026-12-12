// Where the city's people walk and stand (scenery/pedestrians.js draws them,
// scenery/ped_walk.js says where each one is at a time). Nothing here keeps
// any state of the eye's or of time: what a street holds is made from the
// city's graph alone, the same whenever it is made, so a street made again
// after the eye has been away holds the same people.
//
//  - The streets: the graph's roads joined through their bends (nodes of two
//    roads of one kind) into runs from junction to junction (`chains`). Along
//    each of a run's two sidewalks a lane, sampled every DS m of the road's
//    centre line: the band the people keep to, from 1.7 m off the kerb (past
//    the lamps, signals, hydrants, bins, benches and street trees, which stand
//    within 1.4 m of it) to 0.35 m short of the sidewalk's back, pushed out
//    from the kerb past a bus shelter; their ground, the street lamps' light
//    there (ground_mesh.bk's lamp_lux) and the shop fronts' by night. A sample
//    is the lane's only where both its edges are on this road's sidewalk (no
//    other's carriageway within 1.2 m) and clear of every building's mass.
//  - The loops the walkers go round: where both sidewalks are whole from end
//    to end and each end is a junction (or a dead end), a circuit: along one
//    side, across the road on the crosswalk (ground_mesh.bk's, just past a
//    junction's mouth), back along the other, across again; waiting at the
//    kerb before each crossing. Elsewhere each whole stretch of a sidewalk
//    is walked to its end and back. Each walker keeps to a half of the lane
//    by the way it goes, the other way's in the other half.
//  - The people standing: at the shop fronts of the dense blocks, by the
//    bus shelters, and in groups on the parks' lawns; and the parks' walkers,
//    strolling straight across the lawns and back, clear of the trees.
//
// How many: by the zone a sidewalk fronts (DENSITY, people a metre of a
// sidewalk by day; a run takes the mean of its two sides).

import { MASS_FLOATS } from "/lib/city/buildings.js";
import { nearestRoad } from "./street_props.js";

/** The lanes' sample spacing along the centre line (m). */
export const DS = 2;
/** A crosswalk's middle, from a junction's node (ground_mesh.bk: jr 11, painted to jr + 3.2). */
const CROSS_S = 12.6;
/** People a metre of sidewalk by day, by the zone it fronts. */
export const DENSITY = { tower: 0.12, mixed: 0.08, urban: 0.065, rowhouse: 0.025, house: 0.012, industrial: 0.006, park: 0.03, open: 0.004 };
/** The shop fronts: the share of 12 m stretches with someone standing at one. */
const SHOP = { tower: 0.3, mixed: 0.24, urban: 0.18 };
/** The shop fronts' light on the sidewalk by night (lux, the windows' at its back). */
const FACADE_LUX = { tower: 14, mixed: 18, urban: 14, rowhouse: 3, house: 2, industrial: 1, park: 0, open: 0 };
const SURF_ZONE = ['open', 'urban', 'house', 'park', 'industrial'];
const GRID = 128;

/** A hash of three integers, in [0, 1). */
export function hash3(a, b, c = 0) {
    let h = (Math.imul(a | 0, 374761393) + Math.imul(b | 0, 668265263) + Math.imul(c | 0, 1440662683)) >>> 0;
    h = Math.imul(h ^ (h >>> 13), 1274126177) >>> 0;
    h = Math.imul(h ^ (h >>> 16), 2246822519) >>> 0;
    return ((h ^ (h >>> 15)) >>> 8) / 16777216;
}

/**
 * The city's walkways: { areas, near(x, z, r) -> area ids, build(area) }. An area is a run of
 * road ({ kind: 'chain' }) or a park ({ kind: 'park' }), made (build) when first wanted:
 * then it holds `loops` (each { legs, legsR, kind, walkers }) and `stands` (people standing).
 * `groundBatch(xz, out)` the ground's height at each (x, z); `shelters` [{ x, z }] the bus
 * shelters; `treeSites` (scenery/tree_sites.js) to keep the parks' walkers off the trunks.
 */
export function createPedNetwork(city, { groundBatch, shelters = [], poles = [], treeSites = null }) {
    const G = city.graph, ground = city.ground, info = ground.info, half = info.half;
    const deg = G.nodes.map((n) => n.edges.length);
    const surf = (x, z) => {
        const sc = info.surfCells, sf = info.surfCell;
        const i = Math.floor((x + half) / sf), j = Math.floor((z + half) / sf);
        if (i < 0 || j < 0 || i >= sc || j >= sc) return 0;
        const c = j * sc + i;
        return (ground.surf[c >> 2] >>> ((c & 3) * 8)) & 255;
    };

    // The masses by 16 m cells (street_props.js's), and whether a point is within `pad` of one.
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
    // The shelters by 16 m cells.
    const scell = new Map();
    for (const p of shelters) { const k = Math.floor(p.x / 16) * 100003 + Math.floor(p.z / 16); (scell.get(k) ?? scell.set(k, []).get(k)).push(p); }
    const sheltersNear = (x, z) => {
        const out = [];
        for (let a = Math.floor(x / 16) - 1; a <= Math.floor(x / 16) + 1; a++)
            for (let b = Math.floor(z / 16) - 1; b <= Math.floor(z / 16) + 1; b++) for (const p of scell.get(a * 100003 + b) ?? []) out.push(p);
        return out;
    };

    // The lamps' poles by 8 m cells.
    const pcell = new Map();
    for (let k = 0; k + 1 < poles.length; k += 2) { const key = Math.floor(poles[k] / 8) * 100003 + Math.floor(poles[k + 1] / 8); (pcell.get(key) ?? pcell.set(key, []).get(key)).push([poles[k], poles[k + 1]]); }
    const polesNear = (x, z) => {
        const out = [];
        for (let a = Math.floor(x / 8) - 1; a <= Math.floor(x / 8) + 1; a++)
            for (let b = Math.floor(z / 8) - 1; b <= Math.floor(z / 8) + 1; b++) for (const p of pcell.get(a * 100003 + b) ?? []) out.push(p);
        return out;
    };

    // Each road's arc, and the zones its two sides front (their lots'; street_props.js's fronts).
    const arcs = G.edges.map((e) => {
        const p = e.pts, m = p.length / 2, cum = new Float64Array(m);
        for (let k = 1; k < m; k++) cum[k] = cum[k - 1] + Math.hypot(p[2 * k] - p[2 * k - 2], p[2 * k + 1] - p[2 * k - 1]);
        return cum;
    });
    const fronts = G.edges.map(() => [[], []]);
    for (const L of city.lots) {
        const ei = L.edge;
        if (ei == null || ei < 0 || !G.edges[ei]) continue;
        const p = G.edges[ei].pts, cum = arcs[ei];
        let bd = 1e18, bs = 0, bu = 0;
        for (let k = 1; k < cum.length; k++) {
            const ax = p[2 * k - 2], az = p[2 * k - 1], dx = p[2 * k] - ax, dz = p[2 * k + 1] - az, l2 = dx * dx + dz * dz || 1e-9;
            const t = Math.max(0, Math.min(1, ((L.x - ax) * dx + (L.z - az) * dz) / l2));
            const ex = L.x - ax - dx * t, ez = L.z - az - dz * t, d = ex * ex + ez * ez;
            if (d < bd) { bd = d; bs = cum[k - 1] + t * Math.sqrt(l2); bu = dx * ez - dz * ex; }
        }
        fronts[ei][bu > 0 ? 0 : 1].push([bs - L.w / 2 - 2, bs + L.w / 2 + 2, L.zone]);
    }

    // ── The runs of road ────────────────────────────────────────────────────
    const areas = [];
    const used = new Uint8Array(G.edges.length);
    const through = (ni, ei) => {
        // The road on through node ni past edge ei, when ni is a bend of two roads of one kind.
        if (deg[ni] !== 2) return -1;
        const ej = G.nodes[ni].edges.find((x) => x !== ei);
        if (ej == null || ej === ei || used[ej] || G.edges[ej].kind === 'bridge') return -1;
        const a = G.edges[ei], b = G.edges[ej];
        return a.level === b.level && Math.abs(a.halfW - b.halfW) < 0.01 && Math.abs(a.walkW - b.walkW) < 0.01 ? ej : -1;
    };
    G.edges.forEach((e0, e0i) => {
        if (used[e0i] || e0.kind === 'bridge') return;
        used[e0i] = 1;
        // Out from its two ends through the bends.
        const parts = [{ ei: e0i, rev: false }];
        let n0 = e0.a, n1 = e0.b;
        for (let ej; (ej = through(n1, parts[parts.length - 1].ei)) >= 0;) {
            used[ej] = 1;
            const e = G.edges[ej], rev = e.b === n1;
            parts.push({ ei: ej, rev });
            n1 = rev ? e.a : e.b;
        }
        for (let ej; (ej = through(n0, parts[0].ei)) >= 0;) {
            used[ej] = 1;
            const e = G.edges[ej], rev = e.a === n0;
            parts.unshift({ ei: ej, rev });
            n0 = rev ? e.b : e.a;
        }
        // The centre line, end to end.
        const pts = [];
        let s = 0;
        for (const q of parts) {
            const p = G.edges[q.ei].pts, m = p.length / 2;
            q.s0 = s; q.L = arcs[q.ei][m - 1];
            for (let k = 0; k < m; k++) {
                const kk = q.rev ? m - 1 - k : k;
                if (pts.length && k === 0) continue;
                pts.push(p[2 * kk], p[2 * kk + 1]);
            }
            s += q.L;
        }
        let x0 = 1e18, z0 = 1e18, x1 = -1e18, z1 = -1e18;
        for (let k = 0; k < pts.length; k += 2) { x0 = Math.min(x0, pts[k]); x1 = Math.max(x1, pts[k]); z0 = Math.min(z0, pts[k + 1]); z1 = Math.max(z1, pts[k + 1]); }
        const pad = e0.halfW + e0.walkW + 2;
        areas.push({ kind: 'chain', id: areas.length, parts, pts, L: s, halfW: e0.halfW, walkW: e0.walkW, level: e0.level,
            degA: deg[n0], degB: n0 === n1 ? 2 : deg[n1], box: [x0 - pad, z0 - pad, x1 + pad, z1 + pad], built: false });
    });
    // ── The parks ───────────────────────────────────────────────────────────
    for (const f of G.faces ?? []) {
        if (!f.park) continue;
        const P = f.poly;
        let x0 = 1e18, z0 = 1e18, x1 = -1e18, z1 = -1e18;
        for (let k = 0; k < P.length; k += 2) { x0 = Math.min(x0, P[k]); x1 = Math.max(x1, P[k]); z0 = Math.min(z0, P[k + 1]); z1 = Math.max(z1, P[k + 1]); }
        areas.push({ kind: 'park', id: areas.length, poly: P, area: f.area, box: [x0, z0, x1, z1], built: false });
    }
    // The areas by GRID-metre cells.
    const grid = new Map();
    for (const A of areas) {
        for (let a = Math.floor(A.box[0] / GRID); a <= Math.floor(A.box[2] / GRID); a++)
            for (let b = Math.floor(A.box[1] / GRID); b <= Math.floor(A.box[3] / GRID); b++) {
                const k = a * 100003 + b;
                (grid.get(k) ?? grid.set(k, []).get(k)).push(A.id);
            }
    }
    /** The ids of the areas whose boxes come within r of (x, z), ascending. */
    function near(x, z, r) {
        const ids = new Set();
        for (let a = Math.floor((x - r) / GRID); a <= Math.floor((x + r) / GRID); a++)
            for (let b = Math.floor((z - r) / GRID); b <= Math.floor((z + r) / GRID); b++)
                for (const id of grid.get(a * 100003 + b) ?? []) {
                    const B = areas[id].box;
                    const dx = Math.max(B[0] - x, 0, x - B[2]), dz = Math.max(B[1] - z, 0, z - B[3]);
                    if (dx * dx + dz * dz < r * r) ids.add(id);
                }
        return [...ids].sort((p, q) => p - q);
    }

    function build(A) {
        if (A.built) return A;
        A.built = true;
        if (A.kind === 'chain') buildChain(A); else buildPark(A);
        return A;
    }

    // ── A run's lanes, loops and the people standing on it ───────────────────
    function buildChain(C) {
        const n = Math.floor(C.L / DS) + 1, P = C.pts, m = P.length / 2;
        const cx = new Float32Array(n), cz = new Float32Array(n), tx = new Float32Array(n), tz = new Float32Array(n);
        const cum = new Float64Array(m);
        for (let k = 1; k < m; k++) cum[k] = cum[k - 1] + Math.hypot(P[2 * k] - P[2 * k - 2], P[2 * k + 1] - P[2 * k - 1]);
        for (let i = 0, k = 1; i < n; i++) {
            const s = Math.min(i * DS, C.L);
            while (k < m - 1 && cum[k] < s) k++;
            const l = cum[k] - cum[k - 1] || 1e-9, t = Math.max(0, Math.min(1, (s - cum[k - 1]) / l));
            cx[i] = P[2 * k - 2] + (P[2 * k] - P[2 * k - 2]) * t; cz[i] = P[2 * k - 1] + (P[2 * k + 1] - P[2 * k - 1]) * t;
            tx[i] = (P[2 * k] - P[2 * k - 2]) / l; tz[i] = (P[2 * k + 1] - P[2 * k - 1]) / l;
        }
        // (Each sample's direction the mean of the segments about it, so a bend turns smoothly.)
        for (let i = 1; i < n - 1; i++) {
            const ax = cx[i + 1] - cx[i - 1], az = cz[i + 1] - cz[i - 1], l = Math.hypot(ax, az);
            if (l > 1e-6) { tx[i] = ax / l; tz[i] = az / l; }
        }
        C.n = n; C.cx = cx; C.cz = cz; C.tx = tx; C.tz = tz;
        const hw = C.halfW, lo0 = hw + 1.7, hi0 = Math.max(lo0 + 0.3, hw + C.walkW - 0.35);
        // The zone each side fronts at sample i (by the road the sample is on).
        const zoneAt = (i, side) => {
            const s = i * DS;
            let q = C.parts[0];
            for (const p of C.parts) if (s >= p.s0) q = p;
            const ls = q.rev ? q.L - (s - q.s0) : s - q.s0, es = q.rev ? 1 - side : side;
            for (const [a, b, z] of fronts[q.ei][es]) if (ls >= a && ls <= b) return z;
            const sg = side ? -1 : 1, u = sg * (hw + C.walkW + 5);
            return SURF_ZONE[surf(cx[i] - tz[i] * u, cz[i] + tx[i] * u)] ?? 'open';
        };
        const xz = new Float32Array(2 * n * 2);
        C.side = [0, 1].map((side) => {
            const sg = side ? -1 : 1;
            const L = { lo: new Float32Array(n), hi: new Float32Array(n), y: new Float32Array(n), lux: new Float32Array(n), fac: new Float32Array(n),
                ok: new Uint8Array(n), dodge: new Uint8Array(n), zone: new Array(n), sg };
            for (let i = 0; i < n; i++) {
                const nx = -tz[i] * sg, nz = tx[i] * sg;
                let lo = lo0;
                // A bus shelter's roof and glass reach 2.55 m from the kerb: past it, out by the shop fronts.
                for (const p of sheltersNear(cx[i] + nx * (hw + 1.6), cz[i] + nz * (hw + 1.6))) {
                    const dx = p.x - cx[i], dz = p.z - cz[i], al = dx * tx[i] + dz * tz[i], ac = dx * nx + dz * nz;
                    if (Math.abs(al) < 3.8 && ac > hw && ac < hw + C.walkW) { lo = Math.max(lo, hw + 2.8); L.dodge[i] = 1; }
                }
                const hi = Math.max(hi0, lo + 0.25);
                const ax = cx[i] + nx * lo, az = cz[i] + nz * lo, bx = cx[i] + nx * hi, bz = cz[i] + nz * hi;
                const um = (lo + hi) / 2, mx = cx[i] + nx * um, mz = cz[i] + nz * um;
                const r = nearestRoad(ground, mx, mz);
                L.ok[i] = nearestRoad(ground, ax, az).kerb > 1.2 && nearestRoad(ground, bx, bz).kerb > 1.2 && hi <= hw + C.walkW &&
                    !inMass(ax, az, 0.3) && !inMass(bx, bz, 0.35) ? 1 : 0;
                L.lo[i] = lo; L.hi[i] = hi; L.lux[i] = r.lux;
                const z = zoneAt(i, side);
                L.zone[i] = z; L.fac[i] = FACADE_LUX[z] ?? 0;
                xz[(side * n + i) * 2] = mx; xz[(side * n + i) * 2 + 1] = mz;
            }
            return L;
        });
        // The ends: a crosswalk at a junction, the end of a dead end, else the run's end.
        // (A crossing kept 0.75 m off any lamp's pole at either kerb: within the paint, 11 to 14.2 m out.)
        const clearAt = (s) => {
            const i = Math.max(0, Math.min(n - 1, Math.round(s / DS)));
            for (const sg of [1, -1]) for (let u = hw - 0.2; u <= hw + 1.8; u += 0.4) {
                const x = cx[i] - tz[i] * u * sg, z = cz[i] + tx[i] * u * sg;
                for (const p of polesNear(x, z)) if (Math.hypot(p[0] - x, p[1] - z) < 0.75) return false;
            }
            return true;
        };
        const endS = (d, fromB) => {
            if (d < 3) return d === 1 ? 5 : 1.5;
            for (const s of [CROSS_S, CROSS_S + 0.9, CROSS_S - 0.9, CROSS_S + 1.4]) if (clearAt(fromB ? C.L - s : s)) return s;
            return CROSS_S;
        };
        const a = endS(C.degA, false), b = C.L - endS(C.degB, true);
        const cross = (d) => d >= 3 || d === 1;
        // The ground: along the lanes, and across the road at each end's crossing (CROSS_N points).
        const CN = 7, xs = new Float32Array(2 * CN * 2);
        const ends = [a, b];
        ends.forEach((s, e) => {
            const i = Math.max(0, Math.min(n - 1, Math.round(s / DS)));
            for (let k = 0; k < CN; k++) {
                const u = (hw + 2.2) * (1 - 2 * k / (CN - 1));
                xs[(e * CN + k) * 2] = cx[i] - tz[i] * u; xs[(e * CN + k) * 2 + 1] = cz[i] + tx[i] * u;
            }
        });
        const ys = new Float32Array(2 * n), yc = new Float32Array(2 * CN);
        groundBatch(xz, ys);
        groundBatch(xs, yc);
        C.side[0].y.set(ys.subarray(0, n)); C.side[1].y.set(ys.subarray(n));
        C.crossY = [yc.subarray(0, CN), yc.subarray(CN)];
        C.loops = []; C.stands = [];
        if (b - a < 16) return;

        const i0 = Math.ceil(a / DS), i1 = Math.floor(b / DS);
        const whole = (L) => { for (let i = i0; i <= i1; i++) if (!L.ok[i]) return false; return true; };
        const dens = (L, j0, j1) => { let d = 0, c = 0; for (let i = j0; i <= j1; i++) if (L.ok[i]) { d += DENSITY[L.zone[i]] ?? 0; c++; } return c ? d / c : 0; };
        const side = (sd, s0, s1) => ({ t: 'side', side: sd, s0, s1, len: Math.abs(s1 - s0), dir: Math.sign(s1 - s0) });
        const crossLeg = (s, from, e) => ({ t: 'cross', s, from, to: 1 - from, end: e, len: 2 * hw + 3.4 });
        if (cross(C.degA) && cross(C.degB) && whole(C.side[0]) && whole(C.side[1])) {
            const wa = C.degA >= 3 ? 'corner' : 'turn', wb = C.degB >= 3 ? 'corner' : 'turn';
            const legs = [side(0, a, b), { t: 'wait', w: wb }, crossLeg(b, 0, 1), side(1, b, a), { t: 'wait', w: wa }, crossLeg(a, 1, 0)];
            const legsR = [side(0, b, a), { t: 'wait', w: wa }, crossLeg(a, 0, 0), side(1, a, b), { t: 'wait', w: wb }, crossLeg(b, 1, 1)];
            const d = (dens(C.side[0], i0, i1) + dens(C.side[1], i0, i1)) / 2;
            C.loops.push({ kind: 'circuit', legs, legsR, count: d * 2 * (b - a) });
        } else {
            for (const sd of [0, 1]) {
                const L = C.side[sd];
                for (let i = i0; i <= i1;) {
                    if (!L.ok[i]) { i++; continue; }
                    let j = i;
                    while (j + 1 <= i1 && L.ok[j + 1]) j++;
                    const s0 = Math.max(a, i * DS), s1 = Math.min(b, j * DS);
                    if (s1 - s0 >= 16) {
                        const legs = [side(sd, s0, s1), { t: 'wait', w: 'turn' }, side(sd, s1, s0), { t: 'wait', w: 'turn' }];
                        C.loops.push({ kind: 'pp', legs, legsR: legs, count: dens(L, i, j) * (s1 - s0) });
                    }
                    i = j + 1;
                }
            }
        }
        C.loops.forEach((lp, li) => { lp.D = lp.legs.reduce((q, l) => q + (l.len ?? 0), 0); lp.key = [C.id, li]; });

        // Standing at the shop fronts of the dense blocks: one, or two talking, every so often.
        for (const sd of [0, 1]) {
            const L = C.side[sd];
            for (let s = a + 6, k = 0; s < b - 4; s += 12, k++) {
                const i = Math.round(s / DS);
                const p = SHOP[L.zone[i]] ?? 0;
                if (!p || !L.ok[i] || L.dodge[i] || hash3(C.id, sd * 7919 + k, 11) > p) continue;
                const s1 = s + (hash3(C.id, sd * 7919 + k, 12) - 0.5) * 8, two = hash3(C.id, sd * 7919 + k, 13) < 0.45;
                C.stands.push({ side: sd, s: s1, f: 0.92, face: two ? 'pairA' : 'in', key: [C.id, 1000 + sd * 500 + k * 2] });
                if (two) C.stands.push({ side: sd, s: s1 + 0.75, f: 0.75, face: 'pairB', key: [C.id, 1000 + sd * 500 + k * 2 + 1] });
            }
        }
        // Waiting by the bus shelters, under the roof by the kerb, facing the road.
        for (const sd of [0, 1]) {
            const L = C.side[sd];
            for (let i = i0; i <= i1; i++) {
                if (!L.dodge[i] || (i > 0 && L.dodge[i - 1])) continue;
                let j = i; while (j + 1 < n && L.dodge[j + 1]) j++;
                const sm = (i + j) / 2 * DS, w = 1 + Math.floor(hash3(C.id, i, 21) * 3.2);
                for (let k = 0; k < w; k++) {
                    const s = sm + (k - (w - 1) / 2) * 0.95 + (hash3(C.id, i * 8 + k, 22) - 0.5) * 0.3;
                    C.stands.push({ side: sd, s, uAbs: hw + 1.2 + hash3(C.id, i * 8 + k, 23) * 0.3, face: 'road', key: [C.id, 3000 + i * 8 + k] });
                }
            }
        }
    }

    // ── A park's strollers and groups ───────────────────────────────────────
    function buildPark(A) {
        A.loops = []; A.stands = [];
        const [x0, z0, x1, z1] = A.box;
        // The trunks in it (scenery/tree_sites.js, by its 64 m squares).
        const trunks = new Map();
        if (treeSites) {
            for (let gx = Math.floor(x0 / 64); gx <= Math.floor(x1 / 64); gx++) for (let gz = Math.floor(z0 / 64); gz <= Math.floor(z1 / 64); gz++) {
                const R = treeSites.tile(Math.floor(gx * 64 / 320), Math.floor(gz * 64 / 320), gx * 64, gz * 64, 64);
                for (let o = 0; o < R.length; o += 13) {
                    const k = Math.floor(R[o] / 8) * 100003 + Math.floor(R[o + 2] / 8);
                    (trunks.get(k) ?? trunks.set(k, []).get(k)).push(R[o], R[o + 2]);
                }
            }
        }
        const clearOfTrees = (x, z, r) => {
            for (let a = Math.floor((x - r) / 8); a <= Math.floor((x + r) / 8); a++) for (let b = Math.floor((z - r) / 8); b <= Math.floor((z + r) / 8); b++) {
                const T = trunks.get(a * 100003 + b);
                if (T) for (let k = 0; k < T.length; k += 2) if (Math.hypot(T[k] - x, T[k + 1] - z) < r) return false;
            }
            return true;
        };
        const lawn = (x, z, r = 0.9) => surf(x, z) === 3 && nearestRoad(ground, x, z).kerb > 4 && !inMass(x, z, 1) && clearOfTrees(x, z, r);
        const area = Math.max(0, A.area ?? (x1 - x0) * (z1 - z0));
        const nWalk = Math.min(40, Math.round(area / 1500)), nGroup = Math.min(12, Math.round(area / 6000));
        const pts = [], segs = [];
        for (let k = 0, tries = 0; segs.length < nWalk && tries < nWalk * 8; tries++) {
            const ax = x0 + hash3(A.id, tries, 31) * (x1 - x0), az = z0 + hash3(A.id, tries, 32) * (z1 - z0);
            if (!lawn(ax, az)) continue;
            const th = hash3(A.id, tries, 33) * 2 * Math.PI, len = 25 + hash3(A.id, tries, 34) * 55;
            const dx = Math.cos(th), dz = Math.sin(th);
            let ok = true;
            for (let d = 2; d <= len && ok; d += 2) ok = lawn(ax + dx * d, az + dz * d);
            if (!ok) continue;
            segs.push({ ax, az, dx, dz, len, ys: null, k: k++ });
        }
        for (let k = 0, tries = 0; pts.length < nGroup && tries < nGroup * 8; tries++) {
            const x = x0 + hash3(A.id, tries, 41) * (x1 - x0), z = z0 + hash3(A.id, tries, 42) * (z1 - z0);
            if (lawn(x, z, 2.2)) pts.push({ x, z, k: k++ });
        }
        // Their ground: every 2 m along each stroll, and under each group.
        let nq = pts.length;
        for (const S of segs) nq += Math.floor(S.len / 2) + 1;
        const xz = new Float32Array(2 * nq), ys = new Float32Array(nq);
        let q = 0;
        for (const S of segs) for (let d = 0; d <= S.len; d += 2) { xz[2 * q] = S.ax + S.dx * d; xz[2 * q + 1] = S.az + S.dz * d; q++; }
        for (const p of pts) { xz[2 * q] = p.x; xz[2 * q + 1] = p.z; q++; }
        groundBatch(xz, ys);
        q = 0;
        for (const S of segs) { const c = Math.floor(S.len / 2) + 1; S.ys = ys.slice(q, q + c); q += c; }
        for (const S of segs) {
            const legs = [{ t: 'seg', seg: S, dir: 1, len: S.len }, { t: 'wait', w: 'turn' }, { t: 'seg', seg: S, dir: -1, len: S.len }, { t: 'wait', w: 'turn' }];
            A.loops.push({ kind: 'park', legs, legsR: legs, count: 1 + (hash3(A.id, S.k, 35) < 0.35 ? 1 : 0), D: 2 * S.len, key: [A.id, S.k] });
        }
        // A group: two to four, round its middle, facing in.
        for (const p of pts) {
            const y = ys[q++], w = 2 + Math.floor(hash3(A.id, p.k, 43) * 2.6), r = 0.5 + 0.1 * w, th0 = hash3(A.id, p.k, 44) * 6.283;
            for (let j = 0; j < w; j++) {
                const th = th0 + (j / w) * 6.283 + (hash3(A.id, p.k * 8 + j, 45) - 0.5) * 0.6;
                const x = p.x + Math.cos(th) * r, z = p.z + Math.sin(th) * r;
                A.stands.push({ x, y, z, hx: p.x - x, hz: p.z - z, park: true, key: [A.id, 5000 + p.k * 8 + j] });
            }
        }
    }

    return { areas, near, build, inMass };
}
