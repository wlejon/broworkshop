// dressing.js: what makes rooms lived in and is on no plan: curtains, rugs and pictures. Each room has its own
// colours, by its name and the building's, so that it is dressed the same every time.

import { placeOf } from './furnish.js';
import { add, areaOf, dist, dot, edgesOf, forward, left, overlap, rectAt, sub, turned, unit, within } from './plane.js';

const linear = (hex) => [1, 3, 5].map((i) => { const v = parseInt(hex.slice(i, i + 2), 16) / 255; return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; });
/** A room's stuffs: sofa, its cushions, curtain, the rug and its border, a blanket. */
const SETS = [
    ['#7a4f3a', '#d8a657', '#d9c7a8', '#a8492f', '#e3d3b4', '#b5654a'],
    ['#4e6654', '#d9b98a', '#c9cdb2', '#6d7f5b', '#e6dcc0', '#7f9474'],
    ['#33506b', '#c96f4a', '#d6dbdc', '#38566f', '#d8c39c', '#5f7f98'],
    ['#b89a6e', '#6b3f35', '#e8dcc6', '#8c3b36', '#dcc08c', '#a5554a'],
    ['#8b3f45', '#dcb8a0', '#e2cfc0', '#5a3a3c', '#cfa784', '#a86a62'],
    ['#6b6257', '#c58b3c', '#cbb994', '#c0914c', '#f0e4c8', '#c9a15e'],
    ['#56708a', '#e2c36c', '#e4dfd0', '#c7b48e', '#5d7389', '#8ea3b4'],
    ['#8a7a4a', '#3f5a5a', '#d5ceb0', '#3f5f5c', '#d9c9a0', '#a59a62'],
].map((s) => s.map(linear));
const SKIES = ['#dfe6e6', '#f0d9b5', '#c7d6e0', '#f3e4d0'].map(linear), LANDS = ['#5f7a5a', '#b5613c', '#2f4a5c', '#c99a3f', '#7d3f3a', '#8b9a7a'].map(linear);
const FRAMES = ['#2f2a26', '#b58a5c', '#efece4'].map(linear), MOUNT = linear('#f6f3ea'), ROD = linear('#4a4036');
const COSY = ['living', 'dining', 'bedroom', 'main bedroom', 'study', 'room'];

/** A number from 0 on that a text always comes to. */
export const hash = (text) => { let v = 2166136261; for (const c of String(text)) v = Math.imul(v ^ c.codePointAt(0), 16777619) >>> 0; return v; };
/** The colours of a room, no two rooms of a building alike while there are colours enough: { sofa, cushion, curtain, rug, border, blanket, form }. */
export function stuffsOf(building, roomId) {
    const at = Math.max(0, building.rooms.findIndex((r) => r.id === roomId)), k = hash(building.name) + at, [sofa, cushion, curtain, rug, border, blanket] = SETS[k % SETS.length];
    return { sofa, cushion, curtain, rug, border, blanket, form: k % 3 };
}

/** Dresses a storey: `box(ring, z0, z1, colour)` puts each thing there, its heights over the floor. */
export function dress(building, plan, box) {
    for (const room of plan.rooms) {
        const cosy = COSY.includes(room.use), stuffs = stuffsOf(building, room.id), pieces = plan.storey.furniture.filter((f) => f.room === room.id);
        if (cosy) {
            for (const o of room.openings) if (o.glass && o.exterior) curtain(room, plan, o, pieces, stuffs.curtain, box);
            for (const f of pieces) rug(room, plan, f, stuffs, box);
        }
        if (cosy || room.use === 'hall') pictures(room, plan, pieces, hash(building.name + room.name), box);
    }
}

// ---- Curtains ----

function curtain(room, plan, o, pieces, colour, box) {
    const { edge } = o, inner = edge.left === room ? edge.normal : [-edge.normal[0], -edge.normal[1]], at = (s, off) => add(add(edge.wall.a, edge.dir, s), inner, edge.half + off), top = Math.min(plan.clear - 0.04, o.sill + o.height + 0.16);
    const wide = Math.min(0.42, 0.16 + o.width * 0.13), ends = [];
    for (const k of [-1, 1]) {
        const from = (k < 0 ? o.s0 : o.s1) + k * 0.12, to = from - k * wide, ring = forward([at(Math.min(from, to), 0.035), at(Math.max(from, to), 0.035), at(Math.max(from, to), 0.13), at(Math.min(from, to), 0.13)]);
        // No room beside the window, for a wall or something tall.
        if (!ring.every((p) => within(p, room.ring, room.holes)) || pieces.some((f) => f.height > 1.4 && overlap(placeOf(f), ring))) continue;
        const low = o.sill > 0.2 && pieces.some((f) => overlap(placeOf(f), ring)) ? o.sill - 0.1 : 0.03, folds = Math.max(3, Math.round(wide / 0.055));
        for (let i = 0; i < folds; i++) {
            const a = Math.min(from, to) + wide * i / folds, b = a + wide / folds + 0.004, near = i % 2 ? 0.05 : 0.075, shade = i % 2 ? 0.82 : 1;
            box([at(a, near), at(b, near), at(b, near + 0.04), at(a, near + 0.04)], low, top - 0.02, colour.map((v) => v * shade));
        }
        ends.push(k);
    }
    if (ends.length) box([at(o.s0 - 0.2, 0.076), at(o.s1 + 0.2, 0.076), at(o.s1 + 0.2, 0.094), at(o.s0 - 0.2, 0.094)], top - 0.018, top, ROD);
}

// ---- Rugs ----

const RUGS = { sofa: ([w, d]) => [0, d / 2 + 0.6, w + 0.5, 1.75], table: ([w, d]) => [0, 0, w + 1.1, d + 1.5], bed: ([w]) => (w > 1.3 ? [0, 0.4, w + 1.1, 1.5] : [w / 2 + 0.5, 0, 0.7, 1.3]) };
function rug(room, plan, f, { rug: main, border }, box) {
    const give = RUGS[f.kind];
    if (!give) return;
    const [x, y, w, d] = give(f.size), u = turned(f.angle), middle = add(add(f.at, u, x), left(u), y), holes = [...plan.stairs.flatMap((s) => s.stands), ...plan.voids.map((v) => v.ring)].map(forward);
    for (const k of [1, 0.88, 0.76]) {
        const ring = (less) => rectAt(middle, u, w * k - less, d * k - less);
        if (!ring(0).every((p) => within(p, room.ring, room.holes)) || holes.some((h) => overlap(h, ring(0)))) continue;
        box(ring(0), 0.001, 0.011, border); box(ring(0.16), 0.01, 0.013, main); box(ring(0.3), 0.012, 0.0145, border); box(ring(0.34), 0.014, 0.0165, main);
        return;
    }
}

// ---- Pictures ----

function pictures(room, plan, pieces, seed, box) {
    const tall = pieces.filter((f) => f.height > 1.3 || (f.kind === 'sideboard' && f.height < 0.7)).map(placeOf), over = pieces.filter((f) => ['sofa', 'bed', 'sideboard', 'table', 'drawers'].includes(f.kind)), stairs = [...plan.stairs.flatMap((s) => s.treads.map((t) => t.ring)), ...plan.voids.map((v) => v.ring)].map(forward), spots = [];
    edgesOf(areaOf(room.ring) < 0 ? room.ring.slice().reverse() : room.ring).forEach(([a, b], side) => {
        const l = dist(a, b), d = unit(sub(b, a)), n = left(d);
        if (l < 1.5) return;
        // Openings on this wall, as stretches along it; curtains hang beside windows.
        const taken = room.openings.filter((o) => Math.abs(dot(o.edge.dir, d)) > 0.99 && Math.abs(dot(sub(o.middle, a), n) + o.edge.half) < 0.02).map((o) => { const s = dot(sub(o.middle, a), d), more = o.glass ? 0.3 : 0.12; return [s - o.width / 2 - more, s + o.width / 2 + more]; });
        for (let s = 0.75; s <= l - 0.75 + 1e-9; s += 0.15) {
            const front = rectAt(add(add(a, d, s), n, 0.32), d, 1.15, 0.6);
            if (taken.some(([p, q]) => s + 0.55 > p && s - 0.55 < q) || [...tall, ...stairs].some((r) => overlap(r, front))) continue;
            const under = over.find((f) => overlap(placeOf(f), front)), middle = under ? Math.abs(dot(sub(under.at, a), d) - s) : Math.abs(s - l / 2) * 0.5 + 1;
            spots.push({ side, s, a, d, n, cost: middle });
        }
    });
    const hung = new Set();
    for (const p of spots.sort((x, y) => x.cost - y.cost)) {
        if (hung.has(p.side) || hung.size >= (room.area > 14 ? 2 : 1)) continue;
        hung.add(p.side);
        hang(p, seed + p.side * 7, box);
    }
}
function hang({ a, d, n, s }, seed, box) {
    const at = (x, off) => add(add(a, d, x), n, off), pane = (x0, x1, off, z0, z1, colour) => box([at(x0, 0.004), at(x1, 0.004), at(x1, off), at(x0, off)], z0, z1, colour), pick = (list, k) => list[(seed >>> k) % list.length];
    // One broad picture, or two upright ones.
    const list = seed % 3 ? [[s, 0.92, 0.64]] : [[s - 0.29, 0.46, 0.62], [s + 0.29, 0.46, 0.62]];
    list.forEach(([x, w, h], i) => {
        const z = 1.28, m = w > 0.6 ? 0.08 : 0.065, line = z + h * (0.34 + 0.08 * ((seed + i) % 3)), far = LANDS[(seed + i) % LANDS.length], near = LANDS[(seed + i + 2) % LANDS.length], [l, r] = [x - w / 2 + m, x + w / 2 - m];
        pane(x - w / 2, x + w / 2, 0.022, z, z + h, pick(FRAMES, 2));
        pane(x - w / 2 + 0.018, x + w / 2 - 0.018, 0.024, z + 0.018, z + h - 0.018, MOUNT);
        pane(l, r, 0.0255, z + m, z + h - m, SKIES[(seed + i) % SKIES.length]);
        pane(l, r, 0.027, z + m, line, far);
        pane(l, l + (r - l) * 0.62, 0.0285, z + m, z + m + (line - z - m) * 0.55, near);
        const sun = l + (r - l) * (0.66 + 0.1 * (seed % 2)), k = 0.032;
        pane(sun - k, sun + k, 0.027, line + 0.09, line + 0.09 + 2 * k, LANDS[3]);
    });
}
