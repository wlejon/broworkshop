// lib/chem/cages.js: the cages that books draw in perspective: norbornane, bicyclo[2.2.2]octane, tropane's skeleton,
// adamantane, cubane and morphinan, whatever elements stand in them.
//
// A corner is [x, y, z], z toward the eye; it says which of two bonds that cross runs behind, and which hand a bridgehead has.
// `seats` are directions in degrees for what hangs on a corner where the widest gap is no good place.

import { embed, odd } from './embed.js';

const CAGES = [
    {
        name: 'norbornane', at: [[-0.6, -0.18, 0.3], [0.2, -0.95, 0.9], [1.1, -0.65, 0.5], [0.6, 0.18, -0.3], [-0.1, -0.32, -0.9], [-1.05, -0.6, -0.4], [0, 0.72, 0.2]],
        bonds: [[0, 1], [1, 2], [2, 3], [3, 4], [4, 5], [5, 0], [0, 6], [6, 3]], seats: { 4: [258, 112] },
    },
    {
        name: 'bicyclo[2.2.2]octane', at: [[-0.95, -0.05, 0.3], [-0.55, 0.85, 0.2], [0.45, 0.95, -0.1], [0.95, 0.15, -0.3], [0.75, -0.8, 0.5], [-0.25, -0.95, 0.9], [-0.1, -0.38, -0.9], [-1.2, -0.62, -0.5]],
        bonds: [[0, 1], [1, 2], [2, 3], [3, 4], [4, 5], [5, 0], [3, 6], [6, 7], [7, 0]], seats: { 6: [285, 100] },
    },
    {
        name: 'bicyclo[3.2.1]octane', at: [[-0.6, -0.18, 0.3], [0, -1, 0.9], [0.95, -1.25, 1.1], [1.35, -0.4, 0.4], [0.6, 0.18, -0.3], [-0.1, -0.32, -0.9], [-1.05, -0.6, -0.4], [0, 0.72, 0.2]],
        bonds: [[0, 1], [1, 2], [2, 3], [3, 4], [4, 5], [5, 6], [6, 0], [0, 7], [7, 4]], seats: { 5: [246, 112] },
    },
    {
        // A CH on top, three CH2 below it, a CH under each of those, and three CH2 that join these.
        name: 'adamantane', at: [[0, 0.966, 0], [-0.911, 0.707, 0.1], [0.667, 0.817, 0.5], [0.244, 0.408, -1], [-0.911, -0.259, 0.3], [0.667, -0.149, 0.7], [0.244, -0.558, -0.8], [-0.244, -0.408, 1], [0.911, -0.707, 0], [-0.667, -0.817, -0.4]],
        bonds: [[0, 1], [0, 2], [0, 3], [1, 4], [2, 5], [3, 6], [4, 7], [7, 5], [5, 8], [8, 6], [6, 9], [9, 4]], seats: {},
    },
    {
        name: 'cubane', at: [[0, 0, 0.5], [1, 0, 0.5], [1, 1, 0.5], [0, 1, 0.5], [0.45, 0.38, -0.5], [1.45, 0.38, -0.5], [1.45, 1.38, -0.5], [0.45, 1.38, -0.5]],
        bonds: [[0, 1], [1, 2], [2, 3], [3, 0], [4, 5], [5, 6], [6, 7], [7, 4], [0, 4], [1, 5], [2, 6], [3, 7]], seats: { 4: [292, 155] },
    },
];
// Morphinan as books draw it: three rings flat on the page, benzene on top, and the bridge with the nitrogen lying across them,
// in front or behind (`turns`). Only the two corners that carry the bridge are told by it; the others get wedges.
const MORPHINAN = {
    //        C1      C2             C3           C4           C11     C12           C10          C9
    at: [[0, 2, 0], [-0.866, 2.5, 0], [-1.732, 2, 0], [-1.732, 1, 0], [0, 1, 0], [-0.866, 0.5, 0], [0.866, 0.5, 0], [0.866, -0.5, 0],
        // C14     C13                C5              C6              C7               C8          C15               C16              N              O
        [0, -1, 0], [-0.866, -0.5, 0], [-1.732, -1, 0], [-1.732, -2, 0], [-0.866, -2.5, 0], [0, -2, 0], [-0.2, -0.02, 0.8], [0.5, 0.05, 0.9], [1.6, -0.05, 0.8], [-2.3, 0, 0]],
    bonds: [[0, 1], [1, 2], [2, 3], [3, 5], [5, 4], [4, 0], [4, 6], [6, 7], [7, 8], [8, 9], [9, 5], [8, 13], [13, 12], [12, 11], [11, 10], [10, 9], [9, 14], [14, 15], [15, 16], [16, 7], [3, 17], [17, 10]],
};
CAGES.push({ name: 'epoxymorphinan', ...MORPHINAN, seats: {}, turns: true, tells: [7, 9] });
CAGES.push({ name: 'morphinan', at: MORPHINAN.at.slice(0, 17), bonds: MORPHINAN.bonds.slice(0, 20), seats: {}, turns: true, tells: [7, 9] });

const nearOf = (n, bonds) => { const l = Array.from({ length: n }, () => []); for (const [a, b] of bonds) { l[a].push(b); l[b].push(a); } return l; };
const side = (a, b, c) => (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);

/**
 * A ring system as one of these cages, or null: { name, pos: Map, depth: Map, seats: Map(atom -> radians), told: Set of the atoms
 * whose hand the perspective shows }. Of the ways to lay it on the picture, and on its mirror image, the one that shows the right
 * hands is taken, and among those the one that leaves most room for what hangs on it. `gap(angles, n)` gives n free directions.
 */
export function cageOf(m, atoms, gap) {
    const id = new Map(atoms.map((a, i) => [a, i])), near = atoms.map((a) => m.near[a].filter((n) => id.has(n.to) && m.inRing(n.bond)).map((n) => id.get(n.to))), count = near.reduce((s, l) => s + l.length, 0) / 2;
    for (const cage of CAGES) {
        if (cage.at.length !== atoms.length || cage.bonds.length !== count) continue;
        const own = nearOf(cage.at.length, cage.bonds);
        let best = null;
        embed(own, near, {}, (map) => {
            for (const [flip, front] of cage.turns ? [[1, 1], [1, -1], [-1, 1], [-1, -1]] : [[1, 1], [-1, 1]]) {
                const at = cage.at.map(([x, y, z]) => [flip * x, y, front * z]), slot = new Map(map.map((i, k) => [atoms[i], k])), told = new Set();
                let cost = (flip < 0 ? 0.01 : 0) + (front < 0 ? 0.002 : 0);
                const seats = new Map();
                for (const [a, k] of slot) {
                    const kids = m.near[a].filter((n) => !slot.has(n.to)), here = at[k];
                    if (kids.length) {
                        const l = (cage.seats[k] || []).slice(0, kids.length).map((d) => (flip < 0 ? 180 - d : d) * Math.PI / 180);
                        const dirs = l.length === kids.length ? l : gap(own[k].map((j) => Math.atan2(at[j][1] - here[1], at[j][0] - here[0])), kids.length);
                        if (l.length === kids.length) seats.set(a, dirs);
                        for (const t of dirs) {
                            const p = [here[0] + Math.cos(t), here[1] + Math.sin(t)];
                            at.forEach((q, j) => { const d = Math.hypot(q[0] - p[0], q[1] - p[1]); if (j !== k && d < 0.8) cost += 3 * (0.8 - d); });
                            for (const [i, j] of cage.bonds) if (i !== k && j !== k && side(here, p, at[i]) * side(here, p, at[j]) < 0 && side(at[i], at[j], here) * side(at[i], at[j], p) < 0) cost += 1;
                        }
                    }
                    const c = m.atoms[a];
                    if (own[k].length < 3 || !c.turn || c.order.length !== 4 || (cage.tells && !cage.tells.includes(k))) continue;
                    // A fourth neighbour outside points away from the other three; one inside is the one nearest the eye or farthest from it.
                    const corners = own[k].slice().sort((i, j) => Math.abs(at[j][2] - here[2]) - Math.abs(at[i][2] - here[2])), fourth = corners.length > 3 ? corners.shift() : -1;
                    const dirs = corners.map((j) => at[j].map((x, i) => x - here[i])), eye = fourth < 0 ? [0, 0, 0] : at[fourth].map((x, i) => x - here[i]);
                    const [u, v, w] = dirs.map((q) => q.map((x, i) => x - eye[i])), det = u[0] * (v[1] * w[2] - v[2] * w[1]) - u[1] * (v[0] * w[2] - v[2] * w[0]) + u[2] * (v[0] * w[1] - v[1] * w[0]);
                    const inside = corners.map((j) => atoms[map[j]]), outer = c.order.find((x) => !inside.includes(x));
                    if ((det < 0 ? '@' : '@@') === (odd([outer, ...inside], c.order) ? (c.turn === '@' ? '@@' : '@') : c.turn)) told.add(a); else cost += 100;
                }
                if (!best || cost < best.cost - 1e-9) best = { cost, name: cage.name, pos: new Map([...slot].map(([a, k]) => [a, at[k].slice(0, 2)])), depth: new Map([...slot].map(([a, k]) => [a, at[k][2]])), seats, told };
            }
            return false;
        });
        if (best) return best;
    }
    return null;
}
