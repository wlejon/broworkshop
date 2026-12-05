// lib/city/solid_build.js — a city building built into a bro.dynamics Solid
// (docs/dynamics-api.js createSolid), as structure.js cuts it.
//
// A Solid made for buildings steps in SUBSTEPS substeps.
//
// buildIntoSolid(solid, data, building, groundAt, {strength, room}?) -> null (more members
// than `room`) or {
//   members, joints   structure.js's, in its order (and after them, members built into each
//                     other that it did not join: type -1)
//   ids               Int32Array: each member's body
//   jointIds          Int32Array: each structure joint's Solid joint
//   jointFace         Int32Array: per structure joint, the faces of its two members it is on
//                     (bits -x +x -y +y -z +z as 0..5: a's | b's << 8)
//   skin              Int32Array of [body, corner, other body, Solid joint]: where a
//                     member's box corner lies in the box of the member joined to it
//   bounds            [minX, minY, minZ, maxX, maxY, maxZ] of the members as built
// }
// layGround(solid, bounds, groundAt, data, building): the graded ground about `bounds` laid
// in the Solid, cut down to the building's foundations under it.
//
// Each member is a box, asleep (a foundation fixed); each joint between two members a Solid
// joint as strong as the weaker material over the face they share: pushed together its
// crushing strength (a vertical joint, at least LOAD_SAFETY times its share of the weight
// above it), pulled apart or sheared its tensile one, turned that times half the face's
// breadth; giving its material's give, or turning BEND, before it breaks.

import { MASS_FLOATS } from "./buildings.js";
import { buildingStructure, memberMass, memberShell, MATERIAL, KIND } from "./structure.js";

const BEND = 0.25;            // rad a joint turns before it breaks
const GROUND_MARGIN = 40, GROUND_CELL = 1;
const SKIN_TOL = 0.08;        // m: a corner this near a joined member's box is in it
const LOAD_SAFETY = 3;      // a vertical joint holds this many times its share of what stands on it
// The materials' strengths (structure.js MATERIAL) scaled: at 2, the least at which a tower
// woken whole holds itself up, a mech's hit (80 t at 20 to 40 m/s) dents a building and
// leaves it standing, and a 400 t one at 90 m/s takes a few percent of it
// (demos/metropolis/tests/test_wreck.js).
export const STRENGTH = 2;
// A Solid of buildings is stepped in this many substeps.
export const SUBSTEPS = 6;

/** Mass mi's frame: a point in it to the world, and back. */
export function massFrame(data, mi) {
    const o = mi * MASS_FLOATS, cy = Math.cos(data[o + 3]), sy = Math.sin(data[o + 3]);
    const x0 = data[o], y0 = data[o + 1], z0 = data[o + 2];
    return {
        toWorld: (c) => [x0 + cy * c[0] + sy * c[2], y0 + c[1], z0 - sy * c[0] + cy * c[2]],
        toLocal: (p) => { const dx = p[0] - x0, dz = p[2] - z0; return [cy * dx - sy * dz, p[1] - y0, sy * dx + cy * dz]; },
        q: [0, Math.sin(data[o + 3] / 2), 0, Math.cos(data[o + 3] / 2)],
    };
}

export function buildIntoSolid(s, data, b, groundAt, { strength = STRENGTH, room = Infinity } = {}) {
    const S = buildingStructure(data, b, groundAt);
    if (S.members.length > room) return null;
    const frames = new Map();
    const frame = (mi) => { let f = frames.get(mi); if (!f) frames.set(mi, f = massFrame(data, mi)); return f; };
    const bounds = [Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity];
    const ids = new Int32Array(S.members.length);
    S.members.forEach((m, i) => {
        const F = frame(m.frame), p = F.toWorld(m.c);
        const half = [Math.max(m.h[0], 0.05), Math.max(m.h[1], 0.05), Math.max(m.h[2], 0.05)];
        ids[i] = s.addBox({ position: p, rotation: F.q, half, mass: m.kind === KIND.foundation ? 0 : memberMass(m), asleep: true, friction: 0.7 });
        const r = Math.hypot(m.h[0], m.h[1], m.h[2]);
        for (let a = 0; a < 3; a++) { bounds[a] = Math.min(bounds[a], p[a] - r); bounds[a + 3] = Math.max(bounds[a + 3], p[a] + r); }
    });

    const corner = (m, ci) => frame(m.frame).toWorld([m.c[0] + ((ci & 1) ? m.h[0] : -m.h[0]), m.c[1] + ((ci & 2) ? m.h[1] : -m.h[1]), m.c[2] + ((ci & 4) ? m.h[2] : -m.h[2])]);
    const inBox = (m, p) => {
        const l = frame(m.frame).toLocal(p);
        return Math.abs(l[0] - m.c[0]) <= m.h[0] + SKIN_TOL && Math.abs(l[1] - m.c[1]) <= m.h[1] + SKIN_TOL && Math.abs(l[2] - m.c[2]) <= m.h[2] + SKIN_TOL;
    };
    // The face of member m a world point is on.
    const faceOf = (m, p) => {
        const l = frame(m.frame).toLocal(p);
        let best = 0, bd = -Infinity;
        for (let a = 0; a < 3; a++) {
            const d = (l[a] - m.c[a]) / Math.max(m.h[a], 1e-3);
            if (Math.abs(d) > bd) { bd = Math.abs(d); best = 2 * a + (d > 0 ? 1 : 0); }
        }
        return best;
    };
    // Members built into each other (a wing standing in its building's main mass, a roof's
    // strips down into the walls under its eaves) are joined too where structure.js did not
    // join them: unjoined, the Solid would push them apart, straining the joints that hold
    // them until they broke, and a building woken whole would not stand.
    const joints = S.joints.slice();
    {
        const joined = new Set(joints.map((J) => J.a < J.b ? J.a * 1e6 + J.b : J.b * 1e6 + J.a));
        const CELL = 4, grid = new Map(), boxes = S.members.map((m, i) => {
            const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
            for (let ci = 0; ci < 8; ci++) { const p = corner(m, ci); for (let a = 0; a < 3; a++) { lo[a] = Math.min(lo[a], p[a]); hi[a] = Math.max(hi[a], p[a]); } }
            for (let x = Math.floor(lo[0] / CELL); x <= Math.floor(hi[0] / CELL); x++)
                for (let y = Math.floor(lo[1] / CELL); y <= Math.floor(hi[1] / CELL); y++)
                    for (let z = Math.floor(lo[2] / CELL); z <= Math.floor(hi[2] / CELL); z++) {
                        const key = (x * 73856093) ^ (y * 19349663) ^ (z * 83492791);
                        let list = grid.get(key);
                        if (!list) grid.set(key, list = []);
                        list.push(i);
                    }
            return { lo, hi };
        });
        // Into each other by more than the Solid's skin (5 cm) every way: b's box in a's frame
        // against a's, shrunk by it.
        const into = (A, B) => {
            const FA = frame(A.frame), lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
            for (let ci = 0; ci < 8; ci++) { const l = FA.toLocal(corner(B, ci)); for (let a = 0; a < 3; a++) { lo[a] = Math.min(lo[a], l[a]); hi[a] = Math.max(hi[a], l[a]); } }
            for (let a = 0; a < 3; a++) if (Math.min(A.c[a] + A.h[a], hi[a]) - Math.max(A.c[a] - A.h[a], lo[a]) < 0.06) return false;
            return true;
        };
        for (const list of grid.values()) {
            for (let x = 0; x < list.length; x++) for (let y = x + 1; y < list.length; y++) {
                const i = Math.min(list[x], list[y]), k = Math.max(list[x], list[y]), key = i * 1e6 + k;
                if (i === k || joined.has(key)) continue;
                const p = boxes[i], q = boxes[k];
                if (p.hi[0] < q.lo[0] || q.hi[0] < p.lo[0] || p.hi[1] < q.lo[1] || q.hi[1] < p.lo[1] || p.hi[2] < q.lo[2] || q.hi[2] < p.lo[2]) continue;
                joined.add(key);
                if (into(S.members[i], S.members[k])) joints.push({ a: i, b: k, type: -1, span: 0 });
            }
        }
    }

    // The face each joint's members share: b's box in a's frame, against a's (each grown a
    // little): its middle (a's frame), its extents, and its area.
    const faces = joints.map((J) => {
        const A = S.members[J.a], B = S.members[J.b], FA = frame(A.frame);
        const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
        for (let ci = 0; ci < 8; ci++) {
            const l = FA.toLocal(corner(B, ci));
            for (let a = 0; a < 3; a++) { lo[a] = Math.min(lo[a], l[a]); hi[a] = Math.max(hi[a], l[a]); }
        }
        const ext = [0, 0, 0], mid = [0, 0, 0];
        for (let a = 0; a < 3; a++) {
            const l0 = Math.max(A.c[a] - A.h[a], lo[a]) - 0.03, l1 = Math.min(A.c[a] + A.h[a], hi[a]) + 0.03;
            mid[a] = (l0 + l1) / 2;
            ext[a] = Math.max(0, l1 - l0);
        }
        const e = ext.slice().sort((p, q) => q - p);
        return { at: FA.toWorld(mid), e, area: Math.max(0.01, e[0] * e[1]) };
    });
    // What the vertical joints carry: the weight of the members above their level (0.5 m
    // levels), shared among that level's vertical joints by their areas. Pushed together, a
    // joint holds LOAD_SAFETY times its share at the least, so a building woken whole stands
    // as it stood (a tall one's lowest storeys carry more than their material over the face
    // they share is given here), and gives where it is struck.
    const level = (y) => Math.round(y * 2);
    const weightAbove = new Map(), areaAt = new Map();
    {
        const ys = S.members.map((m, i) => [frame(m.frame).toWorld(m.c)[1], m.kind === KIND.foundation ? 0 : memberMass(m) * 9.81]);
        ys.sort((p, q) => q[0] - p[0]);
        joints.forEach((J, k) => { if (J.type === 0) { const L = level(faces[k].at[1]); areaAt.set(L, (areaAt.get(L) ?? 0) + faces[k].area); } });
        const levels = [...areaAt.keys()].sort((p, q) => q - p);
        let w = 0, at = 0;
        for (const L of levels) {
            while (at < ys.length && ys[at][0] > L / 2) w += ys[at++][1];
            weightAbove.set(L, w);
        }
    }

    const jointIds = new Int32Array(joints.length), jointFace = new Int32Array(joints.length);
    const skin = [];
    joints.forEach((J, k) => {
        const A = S.members[J.a], B = S.members[J.b];
        const { at, e, area } = faces[k];
        const MA = MATERIAL[A.mat], MB = MATERIAL[B.mat];
        const sigma = Math.min(MA.sigma * memberShell(A), MB.sigma * memberShell(B)) * strength;
        const crush = Math.min(MA.crush * memberShell(A), MB.crush * memberShell(B)) * strength;
        const pull = sigma * area;
        let compression = crush * area;
        if (J.type === 0) {
            const L = level(at[1]);
            compression = Math.max(compression, LOAD_SAFETY * weightAbove.get(L) * area / areaAt.get(L));
        }
        // Turned, it holds over the face's breadth, or (cast into each other, as a column into
        // its floors) over the smaller member's own length, if that is the longer: a thin member
        // held on a small face, turned at once by the least jolt, would bend at every joint.
        const lever = Math.max(e[0] / 2, Math.min(Math.max(...A.h), Math.max(...B.h)));
        const j = s.addJoint({ a: ids[J.a], b: ids[J.b], at, compression, tension: pull, shear: pull,
            torque: pull * lever, give: Math.min(MA.give, MB.give), bend: BEND });
        jointIds[k] = j;
        jointFace[k] = faceOf(A, at) | (faceOf(B, at) << 8);
        for (let ci = 0; ci < 8; ci++) {
            if (inBox(B, corner(A, ci))) skin.push(ids[J.a], ci, ids[J.b], j);
            if (inBox(A, corner(B, ci))) skin.push(ids[J.b], ci, ids[J.a], j);
        }
    });
    return { members: S.members, joints, ids, jointIds, jointFace, skin: new Int32Array(skin), bounds };
}

export function layGround(s, bounds, groundAt, data, b) {
    const x0 = Math.floor((bounds[0] - GROUND_MARGIN) / GROUND_CELL) * GROUND_CELL;
    const z0 = Math.floor((bounds[2] - GROUND_MARGIN) / GROUND_CELL) * GROUND_CELL;
    const nx = Math.ceil((bounds[3] + GROUND_MARGIN - x0) / GROUND_CELL) + 1;
    const nz = Math.ceil((bounds[5] + GROUND_MARGIN - z0) / GROUND_CELL) + 1;
    const h = new Float32Array(nx * nz);
    for (let k = 0; k < nz; k++) for (let i = 0; i < nx; i++) h[k * nx + i] = groundAt(x0 + i * GROUND_CELL, z0 + k * GROUND_CELL);
    // Under the building, the ground is its foundation: a building stands sunk into the land
    // (its plinth meets the ground as it falls away), and the ground left in it would push its
    // lowest walls and columns up out of it once they woke. Cut down to each mass's foundation
    // over its footprint (and a cell about it, the heights being taken between points).
    for (let m = b.first; m < b.first + b.count; m++) {
        const o = m * MASS_FLOATS, F = massFrame(data, m), hw = data[o + 4] + GROUND_CELL, hd = data[o + 6] + GROUND_CELL;
        const floor = data[o + 1] - data[o + 9] - 0.1, r = Math.hypot(hw, hd);
        for (let k = Math.max(0, Math.floor((data[o + 2] - r - z0) / GROUND_CELL)); k <= Math.min(nz - 1, Math.ceil((data[o + 2] + r - z0) / GROUND_CELL)); k++)
            for (let i = Math.max(0, Math.floor((data[o] - r - x0) / GROUND_CELL)); i <= Math.min(nx - 1, Math.ceil((data[o] + r - x0) / GROUND_CELL)); i++) {
                const l = F.toLocal([x0 + i * GROUND_CELL, 0, z0 + k * GROUND_CELL]);
                if (Math.abs(l[0]) <= hw && Math.abs(l[2]) <= hd) h[k * nx + i] = Math.min(h[k * nx + i], floor);
            }
    }
    s.addGround({ origin: [x0, z0], dim: [nx, nz], cell: GROUND_CELL, heights: h });
}
