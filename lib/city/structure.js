// lib/city/structure.js — a building's load-bearing structure, from its
// masses, for lib/destruct to break.
//
// buildingStructure(data, building, groundAt) -> { members, joints }
//
// Each mass becomes members, boxes in the mass's own frame (buildings.js:
// x across, y up from its foot, z out of its street front):
//   foundation  the plinth under the ground floor, on the ground (anchored)
//   wall        a facade panel: one storey of one structural bay of a face,
//               its outer face the facade the building drew there
//   slab        a floor plate: one structural bay of one floor (the roof the
//               top one)
//   column      one storey of a column at an inner grid line (and, behind a
//               curtain wall, the perimeter's)
// Structural bays are whole facade bays (interior.js's layoutFor), so a panel
// breaks between windows, at the piers, as a real facade would.
// Joints say what rests on what (V: `b` stands on `a`) and what is tied to
// what beside it (H, its `span` the lever a load hung from it has).
// A mass standing on another (rooftop plant, a shaft on its podium's roof)
// rests on that mass's roof slabs under it instead of on a foundation.

import { MASS_FLOATS, STYLE } from "./buildings.js";
import { massRecord, layoutFor, floorsOf } from "./interior.js";

// (A roof is a pitched roof's box, its top the roof's slope where it is
// drawn: a framed shell of tiles, weighed by its plan.)
export const KIND = { foundation: 0, slab: 1, column: 2, wall: 3, roof: 4 };
export const MAT = { concrete: 0, masonry: 1, glass: 2, steel: 3, timber: 4 };
export const JOINT = { V: 0, H: 1 };

// Per style: the facade's material and thickness, the structural bay the
// floors span (m), the slab's, and whether columns stand behind the facade too.
function system(style) {
    switch (style) {
        case STYLE.glass: return { mat: MAT.glass, t: 0.18, bay: 7.5, slab: 0.3, slabMat: MAT.concrete, perimeter: true };
        case STYLE.office: return { mat: MAT.concrete, t: 0.3, bay: 6.0, slab: 0.3, slabMat: MAT.concrete, perimeter: false };
        case STYLE.industrial: return { mat: MAT.steel, t: 0.12, bay: 9.0, slab: 0.2, slabMat: MAT.concrete, perimeter: true };
        case STYLE.siding: return { mat: MAT.timber, t: 0.18, bay: 4.0, slab: 0.25, slabMat: MAT.timber, perimeter: false };
        case STYLE.plant: return { mat: MAT.concrete, t: 0.25, bay: 5.0, slab: 0.25, slabMat: MAT.concrete, perimeter: false };
        default: return { mat: MAT.masonry, t: 0.36, bay: 4.8, slab: 0.28, slabMat: MAT.concrete, perimeter: false };
    }
}

// Grid lines along a face of width W (from -W/2): whole facade bays grouped
// into structural bays of about `target` metres.
function gridLines(W, bay, target) {
    const nb = Math.max(1, Math.floor(W / bay + 0.501));
    const bw = W / nb;
    const k = Math.max(1, Math.round(target / bw));
    let n = Math.max(1, Math.round(nb / k));
    const lines = [-W / 2];
    for (let i = 1; i < n; i++) lines.push(-W / 2 + Math.round(nb * i / n) * bw);
    lines.push(W / 2);
    return lines;
}

/**
 * The structure of building `b` (one of buildMasses' buildings) over the mass
 * records `data`. `groundAt(x, z)` is the ground's height there (a mass whose
 * foot is well above it stands on another mass).
 */
export function buildingStructure(data, b, groundAt) {
    const members = [];
    const joints = [];
    const add = (m) => { members.push(m); return members.length - 1; };
    const join = (a, bb, type, span = 0) => { if (a >= 0 && bb >= 0 && a !== bb) joints.push({ a, b: bb, type, span }); };
    // Each mass's roof slabs, to stand a mass on top of it on them.
    const roofs = [];

    const masses = [];
    for (let i = b.first; i < b.first + b.count; i++) masses.push(massRecord(data, i));
    // Lower feet first, so a mass's host is built before it.
    masses.sort((p, q) => p.y0 - q.y0 || p.i - q.i);

    for (const M of masses) {
        const S = system(M.style);
        const L = layoutFor(M.style, false, false);
        const xs = gridLines(2 * M.hw, L.bay, S.bay);
        const zs = gridLines(2 * M.hd, L.bay, S.bay);
        const nx = xs.length - 1, nz = zs.length - 1;
        const t = Math.min(S.t, M.hw * 0.4, M.hd * 0.4);
        const st = Math.min(S.slab, M.h * 0.1);
        const floors = floorsOf(M);
        const n = floors.length;
        const base = { frame: M.i, style: M.style };
        const ground = groundAt(M.cx, M.cz);
        const onRoof = M.y0 - ground > 1.5 && M.plinth < 0.5;
        const bearing = !S.perimeter;    // the facade carries the floors (else the columns behind it do)

        // What it stands on: its foundation, or the roof slabs under it.
        let found = -1;
        let host = [];
        if (onRoof) {
            for (const r of roofs) {
                for (const k of r.slabs) {
                    const s = members[k];
                    if (Math.abs(r.top - M.y0) < 0.6 && overlapsXZ(data, s, M)) host.push(k);
                }
            }
        }
        if (!host.length) {
            found = add({ ...base, kind: KIND.foundation, mat: MAT.concrete, c: [0, -M.plinth / 2, 0], h: [M.hw, Math.max(M.plinth / 2, 0.05), M.hd], anchor: true });
            host = [found];
        }

        // Per storey: slab cells (the storey's floor; the ground floor's is the
        // foundation), walls by face and bay, columns at the grid's vertices.
        let prevWalls = null, prevCols = null;
        for (let k = 0; k <= n; k++) {
            const top = k === n;
            const yb = top ? M.h : floors[k].y0;
            // Slabs: the floor of storey k (k >= 1), or the roof (k == n).
            let slabs = null;
            if (k >= 1) {
                slabs = new Int32Array(nx * nz).fill(-1);
                for (let ix = 0; ix < nx; ix++) for (let iz = 0; iz < nz; iz++) {
                    const x0 = xs[ix] + (ix === 0 ? t : 0), x1 = xs[ix + 1] - (ix === nx - 1 ? t : 0);
                    const z0 = zs[iz] + (iz === 0 ? t : 0), z1 = zs[iz + 1] - (iz === nz - 1 ? t : 0);
                    if (x1 - x0 < 0.2 || z1 - z0 < 0.2) continue;
                    slabs[ix * nz + iz] = add({ ...base, kind: KIND.slab, mat: S.slabMat, storey: k, roof: top,
                        c: [(x0 + x1) / 2, yb - st / 2, (z0 + z1) / 2], h: [(x1 - x0) / 2, st / 2, (z1 - z0) / 2] });
                }
                // Tied to their neighbours across the floor.
                for (let ix = 0; ix < nx; ix++) for (let iz = 0; iz < nz; iz++) {
                    const s = slabs[ix * nz + iz];
                    if (ix + 1 < nx) join(s, slabs[(ix + 1) * nz + iz], JOINT.H, (xs[ix + 2] - xs[ix]) / 2);
                    if (iz + 1 < nz) join(s, slabs[ix * nz + iz + 1], JOINT.H, (zs[iz + 2] - zs[iz]) / 2);
                }
            }
            // The slabs rest on the storey below's walls along the faces (where
            // the facade bears: a curtain wall or cladding hangs off the slabs
            // instead) and its columns.
            if (slabs && prevWalls && bearing) {
                for (const w of prevWalls) {
                    for (const [ix, iz] of w.cells) join(w.id, slabs[ix * nz + iz], JOINT.V);
                }
            }
            if (slabs && prevCols) {
                for (const col of prevCols) {
                    for (const [ix, iz] of col.cells) join(col.id, slabs[ix * nz + iz], JOINT.V);
                }
            }
            // A mass too low for walls or columns (a crown's box under its pyramid or spire): its
            // slabs rest on what it stands on.
            if (slabs && !prevWalls?.length && !prevCols?.length) {
                for (const s of slabs) if (s >= 0) for (const hh of host) join(hh, s, JOINT.V);
            }
            if (top) {
                roofs.push({ top: M.y0 + M.h, slabs: [...slabs].filter((s) => s >= 0) });
                if (M.roof > 0.5) pitched(M, xs, zs, nx, nz, slabs, base, add, join, members);
                break;
            }

            const yt = k === n - 1 ? M.h : floors[k + 1].y0;
            const w0 = k === 0 ? 0 : yb - st;                   // a wall covers its floor slab's edge
            const w1 = k === n - 1 ? M.h : yt - st;          // the top storey's to the parapet
            const walls = [];
            const wallAt = (x0, x1, z0, z1, cells) => {
                if (x1 - x0 < 0.1 || z1 - z0 < 0.1 || w1 - w0 < 0.3) return -1;
                const id = add({ ...base, kind: KIND.wall, mat: S.mat, storey: k,
                    c: [(x0 + x1) / 2, (w0 + w1) / 2, (z0 + z1) / 2], h: [(x1 - x0) / 2, (w1 - w0) / 2, (z1 - z0) / 2] });
                walls.push({ id, cells });
                return id;
            };
            // Front and back across the whole width; the sides between them.
            const front = [], back = [], right = [], left = [];
            for (let ix = 0; ix < nx; ix++) {
                front.push(wallAt(xs[ix], xs[ix + 1], M.hd - t, M.hd, [[ix, nz - 1]]));
                back.push(wallAt(xs[ix], xs[ix + 1], -M.hd, -M.hd + t, [[ix, 0]]));
            }
            for (let iz = 0; iz < nz; iz++) {
                const z0 = zs[iz] + (iz === 0 ? t : 0), z1 = zs[iz + 1] - (iz === nz - 1 ? t : 0);
                right.push(wallAt(M.hw - t, M.hw, z0, z1, [[nx - 1, iz]]));
                left.push(wallAt(-M.hw, -M.hw + t, z0, z1, [[0, iz]]));
            }
            // Tied along each face, and round the corners.
            for (const row of [front, back, right, left]) {
                for (let i = 0; i + 1 < row.length; i++) join(row[i], row[i + 1], JOINT.H, Math.max(members[row[i]]?.h[0] ?? 0, members[row[i]]?.h[2] ?? 0));
            }
            join(front[0], left[left.length - 1], JOINT.H, 1); join(front[nx - 1], right[right.length - 1], JOINT.H, 1);
            join(back[0], left[0], JOINT.H, 1); join(back[nx - 1], right[0], JOINT.H, 1);
            // A wall stands on the wall below it (or on what the mass stands on),
            // and is tied to the slab at its foot.
            for (let wi = 0; wi < walls.length; wi++) {
                const w = walls[wi];
                if (prevWalls) { if (prevWalls[wi] && bearing) join(prevWalls[wi].id, w.id, JOINT.V); }
                else for (const hh of host) join(hh, w.id, JOINT.V);
                if (slabs) for (const [ix, iz] of w.cells) join(slabs[ix * nz + iz], w.id, JOINT.H, 0.5);
            }

            // Columns: at the grid's inner vertices (and behind a curtain wall
            // along its edges too). Thicker the more storeys stand on them.
            const cols = [];
            const above = n - k;
            const cw = Math.min(0.25 + 0.022 * above * Math.sqrt(S.bay / 6), 1.4);
            for (let ix = 0; ix <= nx; ix++) for (let iz = 0; iz <= nz; iz++) {
                const edge = ix === 0 || iz === 0 || ix === nx || iz === nz;
                if (edge && !S.perimeter) continue;
                const cx = Math.min(Math.max(xs[ix], -M.hw + t + cw / 2), M.hw - t - cw / 2);
                const cz = Math.min(Math.max(zs[iz], -M.hd + t + cw / 2), M.hd - t - cw / 2);
                const c1 = k === n - 1 ? M.h - st : yt - st;
                if (c1 - yb < 0.5) continue;
                const cells = [];
                for (const [dx, dz] of [[-1, -1], [-1, 0], [0, -1], [0, 0]]) {
                    const cx_ = ix + dx, cz_ = iz + dz;
                    if (cx_ >= 0 && cx_ < nx && cz_ >= 0 && cz_ < nz) cells.push([cx_, cz_]);
                }
                const id = add({ ...base, kind: KIND.column, mat: MAT.concrete, storey: k,
                    c: [cx, (yb + c1) / 2, cz], h: [cw / 2, (c1 - yb) / 2, cw / 2] });
                cols.push({ id, cells, key: ix * (nz + 1) + iz });
            }
            // A column stands on the one below it, and on the floor it rises from.
            const prevByKey = new Map((prevCols ?? []).map((c) => [c.key, c.id]));
            for (const col of cols) {
                const below = prevByKey.get(col.key);
                if (below !== undefined) join(below, col.id, JOINT.V);
                else if (k === 0) for (const hh of host) join(hh, col.id, JOINT.V);
                if (slabs) for (const [ix, iz] of col.cells) join(slabs[ix * nz + iz], col.id, JOINT.V);
            }
            prevWalls = walls; prevCols = cols;
        }
    }
    return { members, joints };
}

// A pitched roof (gable or hip, its ridge along x; building.bk's prism, 0.45 m
// eaves): its slopes stepped, in strips no more than STEP_RUN across from the
// ridge down to the eaves (and, a hip, down its ends), each a box from the
// eaves' height up to where the slope crosses its high edge. destruction.bk
// lays each box's top down onto the slope, so the steps are drawn as the one
// slope, and what stands on it or climbs it meets steps no taller than the
// slope rises over a strip, rather than the face of a box as high as the
// ridge. They rest on the roof slab cells under them, each tied to its
// neighbours.
const EAVES = 0.45, STEP_RUN = 0.75;
function pitched(M, xs, zs, nx, nz, slabs, base, add, join, members) {
    const rw = M.hw + EAVES, rd = M.hd + EAVES;
    const y0 = M.h - 0.12, rh = M.roofH + 0.12;
    const hip = M.roof > 1.5, a = Math.max(0, M.hw - M.hd);
    // Where the strips are cut: along z, evenly from the ridge to each eave; along x, at the
    // bays, and (a hip) evenly down each end's slope.
    const even = (from, to) => { const n = Math.max(1, Math.ceil(Math.abs(to - from) / STEP_RUN)), out = []; for (let i = 0; i <= n; i++) out.push(from + (to - from) * i / n); return out; };
    const lines = (list) => [...new Set(list.map((v) => Math.round(v * 1000) / 1000))].sort((p, q) => p - q);
    const zc = lines([...even(-rd, 0), ...even(0, rd)]);
    const xc = lines([-rw, rw, ...xs.slice(1, -1), ...(hip ? [...even(-rw, -a), ...even(a, rw)] : [])])
        .filter((x, i, all) => i === 0 || x - all[i - 1] > 0.05);
    // The slope's height over a strip: where it is highest, the point of it nearest the ridge.
    const near = (lo, hi) => (lo <= 0 && hi >= 0 ? 0 : Math.min(Math.abs(lo), Math.abs(hi)));
    const grid = [];
    for (let i = 0; i + 1 < xc.length; i++) {
        const row = [];
        for (let j = 0; j + 1 < zc.length; j++) {
            const x0 = xc[i], x1 = xc[i + 1], z0 = zc[j], z1 = zc[j + 1];
            const nxa = near(x0, x1), nza = near(z0, z1);
            let f = 1 - nza / rd;
            if (hip && nxa > a) f = Math.min(f, 1 - (nxa - a) / (rw - a));
            const top = y0 + Math.max(0.15, rh * f);
            const id = add({ ...base, kind: KIND.roof, mat: MAT.timber,
                c: [(x0 + x1) / 2, (y0 + top) / 2, (z0 + z1) / 2], h: [(x1 - x0) / 2, (top - y0) / 2, (z1 - z0) / 2] });
            row.push(id);
            if (j > 0) join(row[j - 1], id, JOINT.H);
            if (i > 0) join(grid[i - 1][j], id, JOINT.H);
            // On the roof slab cells under it.
            for (let s of slabs) {
                if (s < 0) continue;
                const S = members[s];
                if (Math.abs(S.c[0] - (x0 + x1) / 2) < S.h[0] + (x1 - x0) / 2 - 1e-3 && Math.abs(S.c[2] - (z0 + z1) / 2) < S.h[2] + (z1 - z0) / 2 - 1e-3) join(s, id, JOINT.V);
            }
        }
        grid.push(row);
    }
}

// What each material holds (bro.dynamics member fields), by MAT: `give` is
// how far a joint of it bends before it parts (reinforced concrete and steel
// far, brick little).
export const MATERIAL = [
    { rho: 2400, sigma: 6e6, give: 0.5, crush: 1.2e7 },      // concrete
    { rho: 1900, sigma: 1.5e6, give: 0.12, crush: 6e6 },     // masonry
    { rho: 450, sigma: 2e6, give: 0.4, crush: 2e6 },         // curtain wall
    { rho: 650, sigma: 2e7, give: 1.2, crush: 8e6 },         // steel frame + cladding
    { rho: 550, sigma: 5e6, give: 0.3, crush: 5e6 },         // timber
];
const SLAB_LOAD = 300;   // kg/m² of floor: what a storey holds
const ROOF_LOAD = 120;   // kg/m² of a pitched roof's plan
// A roof's box is its whole slope's height, but what holds is a shell of rafters and
// tiles this thick: its box holds that share of what its material does.
const ROOF_SHELL = 0.15;

/** Member `m`'s mass (kg): its material's, a floor's load on a slab, a pitched roof's by its plan. */
export function memberMass(m) {
    const area = 4 * m.h[0] * m.h[2], volume = 8 * m.h[0] * m.h[1] * m.h[2];
    if (m.kind === KIND.roof) return ROOF_LOAD * area;
    return MATERIAL[m.mat].rho * volume + (m.kind === KIND.slab ? SLAB_LOAD * area : 0);
}

/** The share of its material's strength member `m` holds (a roof's box is mostly air under its shell). */
export function memberShell(m) {
    return m.kind === KIND.roof ? Math.min(1, ROOF_SHELL / (2 * m.h[1])) : 1;
}

/** The ground under building `b` ({first, count}) at (x, z): the ground under its nearest mass's centre (`mg`, one per mass). */
export function massGroundAt(data, b, mg) {
    return (x, z) => {
        let best = 1e9, h = 0;
        for (let k = 0; k < b.count; k++) {
            const o = (b.first + k) * MASS_FLOATS;
            const d2 = (data[o] - x) * (data[o] - x) + (data[o + 2] - z) * (data[o + 2] - z);
            if (d2 < best) { best = d2; h = mg[k]; }
        }
        return h;
    };
}

/**
 * Building `b` as World.addStructure's options ({frames, members, ties}, packed),
 * each mass its own frame; and its members (S, and packed as `info`), each frame's
 * turn ({mass, x, y, z, c, s, qy, qw}) and the building's world bounds [minX, minY,
 * minZ, maxX, maxY, maxZ].
 */
export function buildingDesc(data, b, groundAt) {
    const S = buildingStructure(data, b, groundAt);
    const frameOf = new Map(), frames = [], turn = [];
    const bounds = [Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity];
    const frame = (i) => {
        let f = frameOf.get(i);
        if (f === undefined) {
            const m = i * MASS_FLOATS, yaw = data[m + 3];
            const x = data[m], y = data[m + 1], z = data[m + 2];
            const c = Math.cos(yaw), s = Math.sin(yaw);
            const hw = data[m + 4], h = data[m + 5], hd = data[m + 6], plinth = data[m + 9], roofH = data[m + 13];
            const ex = Math.abs(c) * hw + Math.abs(s) * hd, ez = Math.abs(s) * hw + Math.abs(c) * hd;
            bounds[0] = Math.min(bounds[0], x - ex); bounds[3] = Math.max(bounds[3], x + ex);
            bounds[1] = Math.min(bounds[1], y - plinth); bounds[4] = Math.max(bounds[4], y + h + roofH);
            bounds[2] = Math.min(bounds[2], z - ez); bounds[5] = Math.max(bounds[5], z + ez);
            frameOf.set(i, f = frames.length);
            frames.push({ position: [x, y, z], rotation: [0, Math.sin(yaw / 2), 0, Math.cos(yaw / 2)] });
            turn.push({ mass: i, x, y, z, c, s, qy: Math.sin(yaw / 2), qw: Math.cos(yaw / 2) });
        }
        return f;
    };
    // (Packed, as addStructure reads them straight from memory: 12 floats a member, frame,
    // centre, half, mass, sigma, crush, give, anchored; the ties two indices each.)
    const members = new Float32Array(S.members.length * MEMBER_FLOATS);
    S.members.forEach((m, i) => {
        const M = MATERIAL[m.mat], shell = memberShell(m);
        members.set([
            frame(m.frame), m.c[0], m.c[1], m.c[2], m.h[0], m.h[1], m.h[2],
            memberMass(m), M.sigma * shell, M.crush * shell, M.give, m.kind === KIND.foundation ? 1 : 0,
        ], i * MEMBER_FLOATS);
    });
    const ties = new Int32Array(S.joints.length * 2);
    S.joints.forEach((j, i) => { ties[2 * i] = j.a; ties[2 * i + 1] = j.b; });
    // (What the page asks of a member once it stands, packed: no objects to send from a worker.)
    const info = new Float32Array(S.members.length * INFO_FLOATS);
    S.members.forEach((m, i) => info.set([m.kind, m.frame, m.c[0], m.c[1], m.c[2], m.h[0], m.h[1], m.h[2], m.mat], i * INFO_FLOATS));
    return { S, desc: { frames, members, ties }, info, turn, bounds };
}

/** A member's floats in buildingDesc's `info`: kind, its mass, centre (3) and half (3) in the mass's frame, material. */
export const INFO_FLOATS = 9;

/** A member's floats in buildingDesc's `desc.members` (addStructure's packed rows); sigma at 8, crush at 9. */
export const MEMBER_FLOATS = 12;

function hash(a, b = 0) {
    let h = Math.imul(a ^ 0x9e3779b9, 0x85ebca6b) ^ Math.imul(b + 0x632be5ab, 0xc2b2ae35);
    h ^= h >>> 15; h = Math.imul(h, 0x2c1b3c6d); h ^= h >>> 12; h = Math.imul(h, 0x297a2d39); h ^= h >>> 15;
    return (h >>> 0) / 4294967296;
}

/**
 * What destruction.js draws building `g`'s cells from, given buildingDesc's `info` and
 * `turn` and the cells its structure was cut into (Structure.cells, 12 floats each): per
 * cell, its piece row (12 floats: centre in its mass's frame, the mass, half, 0, kind,
 * material, 0, a hash), its body row (20 floats, destruction.bk's: where it stands,
 * unturned, now and a step before) and its bounding sphere; and how many are not
 * foundation.
 */
export function cellRows(info, turn, g, cells) {
    const n = cells.length / 12;
    const pieceInit = new Float32Array(n * 12), bodyRows = new Float32Array(n * 20);
    const sphereInit = new Float32Array(n * 4);
    const frameOf = new Map(turn.map((F, f) => [F.mass, f]));
    let live = 0;
    for (let i = 0; i < n; i++) {
        const c = 12 * i, mi = INFO_FLOATS * cells[c], mass = info[mi + 1], kind = info[mi];
        const f = frameOf.get(mass), F = turn[f];
        const x = cells[c + 1], y = cells[c + 2], z = cells[c + 3], hx = cells[c + 8], hy = cells[c + 9], hz = cells[c + 10];
        const dx = x - F.x, dz = z - F.z;
        pieceInit[c] = F.c * dx - F.s * dz; pieceInit[c + 1] = y - F.y; pieceInit[c + 2] = F.s * dx + F.c * dz; pieceInit[c + 3] = mass;
        pieceInit[c + 4] = hx; pieceInit[c + 5] = hy; pieceInit[c + 6] = hz;
        pieceInit[c + 8] = kind; pieceInit[c + 9] = info[mi + 8]; pieceInit[c + 11] = hash(g * 8191 + cells[c], 77);
        const r = 20 * i;
        bodyRows[r] = x; bodyRows[r + 1] = y; bodyRows[r + 2] = z;
        bodyRows[r + 4] = x; bodyRows[r + 5] = y; bodyRows[r + 6] = z;
        bodyRows[r + 8] = x; bodyRows[r + 9] = y; bodyRows[r + 10] = z;
        bodyRows[r + 15] = 1; bodyRows[r + 19] = 1;
        sphereInit[4 * i] = x; sphereInit[4 * i + 1] = y; sphereInit[4 * i + 2] = z; sphereInit[4 * i + 3] = Math.sqrt(hx * hx + hy * hy + hz * hz);
        if (kind !== KIND.foundation) live++;
    }
    return { count: n, live, pieceInit, bodyRows, sphereInit };
}

// Whether slab member `s` (in its own mass's frame) lies under mass M's footprint.
function overlapsXZ(data, s, M) {
    const o = s.frame * MASS_FLOATS;
    const yaw = data[o + 3], c = Math.cos(yaw), sn = Math.sin(yaw);
    const wx = data[o] + c * s.c[0] + sn * s.c[2], wz = data[o + 2] - sn * s.c[0] + c * s.c[2];
    const mc = Math.cos(M.yaw), ms = Math.sin(M.yaw);
    const dx = wx - M.cx, dz = wz - M.cz;
    const lx = mc * dx - ms * dz, lz = ms * dx + mc * dz;
    const r = Math.max(s.h[0], s.h[2]);
    return Math.abs(lx) < M.hw + r && Math.abs(lz) < M.hd + r;
}
