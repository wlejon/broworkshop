// indoors.js: the light in a building's rooms, for an eye inside: the sky's through every window, a lamp in
// each room, what goes round the walls, and the exposure a photographer would set for each room.
//
//     const lights = new Indoors(scene, building, { nits: 5000 }).shine();
//     scene.setExposure({ mode: 'fixed', ev: lights.evOf(room) });
//     lights.close();

import { placeOf } from './furnish.js';
import { add, areaOf, boxOf, centroidOf, inside, mid, perimeterOf } from './plane.js';

const PALE = 0.55;                 // the share of light a furnished room's surfaces send on
const THROUGH = 0.6;               // of the sky's light by a window: glass and frames, and the land in the lower half
const LUMENS = [90, 500, 2600];    // of a lamp for each square metre, and its least and most
const BORROWED = 0.22;             // of the rooms' mean daylight, what a room without windows has through its doors
const ROUND = 0.6;                 // the share of a room's light given evenly; the scene's own bounce carries the rest
const SUN = 0.14;                  // the share of the sun let in: a picture holds less between dark and bright than an eye
const DEEPEST = 0.3;               // no room is shown as if it had less than this of the brightest room's light
const WARM = [1, 0.8, 0.58], DAY = [0.94, 0.97, 1], WALLS = [1, 0.97, 0.92];

export class Indoors {
    /** `nits`: how bright the sky is that the windows see (5000 on a clear day). */
    constructor(scene, building, { nits = 5000 } = {}) {
        Object.assign(this, { scene, nodes: [], light: new Map() });
        building.storeys.forEach((_, n) => { const plan = building.plan(n); for (const room of plan.rooms) this.light.set(room, this.measure(building, plan, n, room, nits)); });
        const all = [...this.light.values()], mean = all.reduce((s, l) => s + l.day, 0) / Math.max(1, all.length);
        for (const l of all) { l.day = Math.max(l.day, BORROWED * mean); l.all = l.day + l.lamps; }
        this.most = Math.max(1e-6, ...all.map((l) => l.all));
        this.nits = nits;
    }
    /** Puts the lights in the scene, if they are not there already. */
    shine() {
        if (!this.nodes.length) for (const [room, l] of this.light) this.lit(room, l, this.nits);
        return this;
    }
    // How bright a room's walls are on the mean, by the sky and by its lamp: what comes in, over what is swallowed.
    measure(building, plan, n, room, nits) {
        const floor = Math.abs(areaOf(room.ring)), surface = 2 * floor + perimeterOf(room.ring) * plan.clear, swallowed = Math.PI * surface * (1 - PALE);
        const windows = room.openings.filter((o) => o.glass && o.exterior), glass = windows.reduce((s, o) => s + o.width * o.height, 0);
        const lumens = Math.max(LUMENS[1], Math.min(LUMENS[2], floor * LUMENS[0])), lamp = lampOf(building, plan, n, room);
        return { plan, windows, lamp, lumens, day: Math.PI * nits * THROUGH * glass / swallowed, lamps: lamp ? lumens / swallowed : 0 };
    }
    lit(room, l, nits) {
        const { scene, nodes } = this, { plan, lamp, lumens } = l, { lo, size, middle } = boxOf(room.ring), z0 = plan.z - 0.02, z1 = plan.z + (plan.over ? plan.height : plan.clear) + 0.02, warm = l.lamps / l.all;
        // (A little into the walls, so that the volumes of two rooms meet in a doorway.)
        nodes.push(scene.createInteriorVolume({
            position: [lo[0] + size[0] / 2, (z0 + z1) / 2, -(lo[1] + size[1] / 2)], size: [size[0] + 0.16, z1 - z0, size[1] + 0.16], blendDistance: 0.03,
            skyVisibility: 0, sunVisibility: SUN, ambientColor: WALLS.map((v, i) => v + (WARM[i] - v) * warm), ambientIntensity: ROUND * l.all, affectExposure: false,
        }));
        for (const o of l.windows) {
            const { edge } = o, inward = edge.left === room ? 1 : -1, count = Math.max(1, Math.round(o.width / 1.5)), aim = [edge.normal[0] * inward, edge.normal[1] * inward];
            for (let i = 0; i < count; i++) {
                const p = add(add(edge.wall.a, edge.dir, o.s0 + o.width * (i + 0.5) / count), aim, edge.half + 0.05);
                nodes.push(scene.createLight({
                    type: 'spot', castsShadow: true, radius: 0.3, range: 10, innerAngle: 0.2, outerAngle: 1.28, color: DAY, intensity: nits * THROUGH * o.width * o.height / count,
                    position: [p[0], plan.z + o.sill + o.height * 0.55, -p[1]], direction: [aim[0], -0.12, -aim[1]],
                }));
            }
        }
        if (!lamp) return;
        const { at: [x, y], z, wide, deep, cord } = lamp, shade = { color: '#f4ead8', roughness: 0.9, castsShadow: false, emissiveColor: WARM, emissive: lumens / (Math.PI * Math.PI * wide * (wide / 2 + deep)) };
        nodes.push(scene.createMesh({ name: `lamp, ${room.name}`, ...drum([x, y], z, z + deep, wide / 2), ...shade }));
        if (cord > 0.01) nodes.push(scene.createMesh({ name: `cord, ${room.name}`, ...drum([x, y], z + deep, z + deep + cord, 0.004), color: '#33373b', roughness: 0.6, castsShadow: false }));
        nodes.push(scene.createLight({ type: 'spot', castsShadow: true, radius: wide / 2, range: 8, innerAngle: 0.5, outerAngle: 1.42, color: WARM, intensity: lumens / Math.PI, position: [x, z - 0.02, -y], direction: [0, -1, 0] }));
    }
    /** The exposure (EV) that shows a room's pale walls pale, its shade readable, and lets the sun on the floor burn. */
    evOf(room) {
        const l = this.light.get(room);
        return Math.log2(Math.max(l ? l.all : 0, DEEPEST * this.most) / 0.75);
    }
    close() {
        for (const n of this.nodes) n.destroy();
        this.nodes = [];
    }
}

// Where a room's lamp is: low over its table, else flat under the ceiling, clear of stairs and stairwells; null where there is no place.
function lampOf(building, plan, n, room) {
    const table = plan.storey.furniture.filter((f) => f.kind === 'table').map((f) => centroidOf(placeOf(f))).find((p) => inside(p, room.ring));
    const wells = n + 1 < building.storeys.length ? building.plan(n + 1).voids.map((v) => v.ring) : [], stairs = plan.stairs.flatMap((s) => s.treads.map((t) => t.ring));
    const open = (p) => inside(p, room.ring) && ![...wells, ...stairs, ...room.holes].some((r) => inside(p, r));
    if (table && open(table)) { const z = plan.z + 1.5, deep = 0.24; return { at: table, z, wide: 0.46, deep, cord: plan.z + plan.clear - z - deep }; }
    const at = [room.middle, ...room.ring.map((p) => mid(p, room.middle))].find(open);
    return at ? { at, z: plan.z + plan.clear - 0.1, wide: 0.38, deep: 0.095, cord: 0 } : null;
}

// An upright drum, closed above and below, as options of scene.createMesh.
function drum([x, y], z0, z1, r, sides = 32) {
    const positions = [], normals = [], indices = [];
    const turn = (i) => { const a = 2 * Math.PI * i / sides; return [Math.cos(a), Math.sin(a)]; };
    for (let i = 0; i <= sides; i++) { const [c, s] = turn(i); for (const z of [z0, z1]) { positions.push(x + r * c, z, -y - r * s); normals.push(c, 0, -s); } }
    for (let i = 0; i < sides; i++) { const a = 2 * i; indices.push(a, a + 2, a + 3, a, a + 3, a + 1); }
    for (const [z, up] of [[z0, -1], [z1, 1]]) {
        const first = positions.length / 3;
        for (let i = 0; i < sides; i++) { const [c, s] = turn(i); positions.push(x + r * c, z, -y - r * s); normals.push(0, up, 0); }
        for (let i = 1; i + 1 < sides; i++) indices.push(first, first + (up > 0 ? i : i + 1), first + (up > 0 ? i + 1 : i));
    }
    return { positions: new Float32Array(positions), normals: new Float32Array(normals), indices: new Uint32Array(indices) };
}
