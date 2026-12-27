// stage.js — the drowned tower as it is seen: lanes for the nine beats, whoever stands
// on them, the keeper behind, and one lantern, as bright as there is light left.
import { colourOf, numberOf } from '/lib/together/table.js';
import { block, blend, clamp, ease, limb, mix, noise, rough, shape } from '/lib/together/forms.js';
import { STORIES, stones, storyOf } from './stories.js';
import { LOOKS, makeKinds } from './creatures.js';

const EYE = [0, 12.3, 12.7], AIM = [0, 0.35, -1.05], LANE = 1.56, ROW = 1.24, BACK = -4.35, WATER = -1.25, BIG = 1.24;
export const HAND_Z = 5.75;
const text = async (name) => (await fetch('/app/shaders/' + name + '.bk')).text();

// --- the view, worked out here too, so that what is written stands where it is seen ----------
const F = (() => { const d = AIM.map((v, i) => v - EYE[i]), l = Math.hypot(...d), f = d.map((v) => v / l); return { f, r: [1, 0, 0], u: [0, -f[2], f[1]] }; })();
let wide = 1920, high = 1080, fov = 45, squeeze = 1;
export function onScreen(x, y, z) {
    const p = [x - EYE[0], y - EYE[1], z - EYE[2]], dot = (a) => a[0] * p[0] + a[1] * p[1] + a[2] * p[2], w = dot(F.f), k = high / 2 / Math.tan(fov * Math.PI / 360) / w;
    return [wide / 2 + dot(F.r) * k, high / 2 - dot(F.u) * k, k];
}
/** Where a screen point meets the floor. */
export function onFloor(px, py, y = 0.35) {
    const t = Math.tan(fov * Math.PI / 360), a = (px - wide / 2) / (high / 2) * t, b = -(py - high / 2) / (high / 2) * t, d = [0, 1, 2].map((i) => F.f[i] + F.r[i] * a + F.u[i] * b), s = (y - EYE[1]) / d[1];
    return [EYE[0] + d[0] * s, y, EYE[2] + d[2] * s];
}
export const cellAt = ({ col, row }) => [(col - 5) * LANE, 0, BACK + (row * squeeze) * ROW];
export const rowOf = (z) => (z - BACK) / ROW / squeeze;
/** The most rows there are places for; more than seven stand closer. */
export const setRows = (n) => { squeeze = 7 / Math.max(7, n); };
export const LANES = { width: LANE, row: ROW, back: BACK - 0.62, front: BACK + 6.5 * ROW };

const matrix = (x, y, z, yaw, sx, sy, sz, tip = 0) => { const c = Math.cos(yaw), s = Math.sin(yaw), a = Math.cos(tip), b = Math.sin(tip); return [c * sx, 0, -s * sx, 0, s * b * sy, a * sy, c * b * sy, 0, s * a * sz, -b * sz, c * a * sz, 0, x, y, z, 1]; };
const rows = (list) => { const out = new Float32Array(list.length * 16); list.forEach(([m, c = [1, 1, 1, 1]], i) => out.set([m[0], m[4], m[8], m[12], m[1], m[5], m[9], m[13], m[2], m[6], m[10], m[14], ...c], i * 16)); return out; };
const chance = (seed) => { let s = seed; return () => { s = s * 48271 % 2147483647; return s / 2147483647; }; };

export async function createStage(canvas) {
    const scene = canvas.getContext('scene'), [glow, water, haze] = await Promise.all(['glow', 'water', 'haze'].map(text));
    scene.keepAlive = true;
    scene.setTemporalAA({ sharpness: 0.45 });
    scene.setSSAO({ radius: 0.5, intensity: 1.35, bias: 0.004 });
    scene.setSSR({ enabled: true, maxDistance: 30, steps: 56, thickness: 0.5 });
    scene.setBloom({ threshold: 1.25, intensity: 0.4, radius: 1.25 });
    scene.setBounce({ voxel: 0.3 });
    scene.setAmbient({ color: [0.03, 0.06, 0.09], intensity: 1 });
    const aim = () => scene.setCamera({ eye: EYE, target: AIM, fov, near: 0.5, far: 120 });
    aim();
    const heaven = ([a, b, c]) => { const w = 64, h = 32, pixels = new Float32Array(w * h * 3); for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) { const t = Math.max(0, 1 - j / 16), q = (j * w + i) * 3, m = Math.exp(-(((i - 20) / 7) ** 2 + ((j - 7) / 4) ** 2)); pixels[q] = (0.012 + 0.03 * t + 0.25 * m) * a; pixels[q + 1] = (0.024 + 0.055 * t + 0.4 * m) * b; pixels[q + 2] = (0.04 + 0.1 * t + 0.6 * m) * c; } scene.setEnvironment({ panorama: { pixels, width: w, height: h }, intensity: 1 }); };
    heaven(STORIES[0].sky);
    const moon = scene.createLight({ type: 'directional', direction: [0.34, -0.9, 0.3], color: [0.55, 0.78, 1], intensity: 3, castsShadow: true });
    const lamp = scene.createLight({ type: 'point', position: [0, 5.4, 3.4], color: [1, 0.66, 0.34], intensity: 120, range: 26, castsShadow: true, radius: 0.16 });
    const shining = (node, shine, own, flicker = 0) => { node.setShader({ module: glow, file: 'glow.bk', uniforms: { shine, flicker, own: own ? 1 : 0 } }); return node; };

    // --- the tower ---------------------------------------------------------------------------
    const rnd = chance(77), first = stones(0), laid = [[], [], []];
    for (let r = -1; r < 7; r++) for (let c = 1; c <= 9; c++) { const [x, , z] = cellAt({ col: c, row: r }), g = 0.82 + rnd() * 0.3; laid[rnd() * 3 | 0].push([matrix(x, -0.33 + rnd() * 0.035, z, rnd() < 0.5 ? 0 : Math.PI, 1, 1, 1, (rnd() - 0.5) * 0.012), [g, g, g * (0.96 + rnd() * 0.08), 1]]); }
    // The step in front, a little lower, where the hand waits.
    for (let c = -4.5; c <= 4.5; c++) { const g = 0.8 + rnd() * 0.25; laid[rnd() * 3 | 0].push([matrix(c * LANE, -0.62, HAND_Z, 0, 1, 1, 1.15, (rnd() - 0.5) * 0.015), [g, g, g, 1]]); }
    const lay = (made) => [...made.slabs.map((mesh, i) => scene.createInstancedMesh({ mesh, instances: rows(laid[i]), roughness: 0.82, vertexColorTint: true }))];
    const build = (made, room) => made.bricks.map((mesh, i) => scene.createInstancedMesh({ mesh, instances: rows(room.wall[i]), roughness: 0.86, vertexColorTint: true }));
    scene.createMesh({ mesh: 'box', scale: [LANE * 8.9, 3, ROW * 7.9], position: [0, -2.12, BACK + 2.5 * ROW], color: [0.04, 0.045, 0.045], roughness: 0.9 });

    const R = 16.5;
    /** The walls of one floor: how many niches, how high, how much has fallen, how many candles somebody keeps there. */
    function roomOf(floor) {
        const own = chance(77 + floor * 1331), some = (from, to) => from + (to - from) * own(), niches = [10, 8, 12, 9, 7, 11][floor % 6], half = Math.min(2.2, 17.5 / niches), foot = some(0.6, 1.6), top = some(5.2, 8.4), whole = 19 - Math.round(some(0, 7)), kept = some(1.5, 6), turn = floor % 2 ? 0 : 0.5;
        const wall = [[], [], []], lit = [];
        for (let j = -3; j < 23; j++) for (let i = 0; i < 64; i++) {
            const a = (i + (j & 1) / 2) / 64 * Math.PI * 2, y = WATER - 0.3 + j * 0.76, x = Math.sin(a) * R, z = -Math.cos(a) * R - 1;
            if (z > 7) continue;
            // Niches let into the wall, and stones that have fallen out of it.
            const n = Math.abs(((a / (Math.PI * 2) * niches + 0.5 + turn) % 1 + 1) % 1 - 0.5) * 104 / niches, arch = n < half && y > foot && y < top + Math.sqrt(Math.max(0, 1 - (n / half) ** 2)) * half;
            if (arch || own() < 0.025 + (j > whole ? (j - whole) * 0.16 : 0)) continue;
            const g = 0.6 + own() * 0.45, out = (own() - 0.5) * 0.22;
            wall[own() * 3 | 0].push([matrix(x * (1 + out / R), y, z * (1 + out / R), -a, 1, 1, 1), [g, g * (0.98 + own() * 0.05), g * (0.96 + own() * 0.1), 1]]);
        }
        for (let i = 0; i < niches; i++) {
            const a = (i - turn) / niches * Math.PI * 2, z = -Math.cos(a) * (R + 0.2) - 1;
            if (z > 5) continue;
            for (let c = own() * kept; c > 0.4; c--) { const b = a + (own() - 0.5) * 0.16, r = R - 0.1 + own() * 0.5, h = 0.7 + own() * 0.9; lit.push([matrix(Math.sin(b) * r, foot - 0.05, -Math.cos(b) * r - 1, 0, 1, h, 1), [1, 1, 1, own()]]); }
        }
        return { wall, lit, moon: [some(-0.42, 0.42), -0.9, some(0.16, 0.42)], water: WATER - some(0, 1.1), roots: some(-0.2, 1) };
    }
    let room = roomOf(1), standing = lay(first), around = [];
    // Behind the niches it is dark, but for a few candles somebody keeps.
    const candle = shape((x, y, z) => limb(x, y, z, [0, 0, 0], [0, 0.42, 0], 0.13, 0.11), { from: [-0.2, -0.2, -0.2], to: [0.2, 0.6, 0.2], cell: 0.04, paint: () => [0.8, 0.7, 0.5] });
    const wick = shape((x, y, z) => limb(x, y, z, [0, 0.62, 0], [0, 0.95, 0], 0.085, 0.01), { from: [-0.15, 0.45, -0.15], to: [0.15, 1.05, 0.15], cell: 0.03, paint: ([, y]) => blend([1, 0.8, 0.4], [1, 0.4, 0.1], ease(0.6, 0.95, y)) });
    // Roots that came in from above.
    const roots = [];
    for (let i = 0; i < 11; i++) {
        const a = (i / 11 - 0.5) * 3.4, r = R - 1 - rnd() * 1.4, l = 3 + rnd() * 6, w = rnd() * 9;
        const node = scene.createMesh({ mesh: shape((x, y, z) => { const t = clamp(-y / l), bx = 0.5 * Math.sin(t * 5 + w) * t, bz = 0.35 * Math.cos(t * 4 + w) * t; return (Math.hypot(x - bx, z - bz) - mix(0.17, 0.015, t) - 0.02 * noise(x * 8, y * 5, z * 8)) * 0.8 + (y < -l || y > 0 ? 0.3 : 0); }, { from: [-0.8, -l - 0.1, -0.7], to: [0.8, 0.1, 0.7], cell: 0.06, paint: ([x, y]) => blend([0.07, 0.05, 0.035], [0.2, 0.15, 0.09], 0.5 + 0.5 * noise(x * 9, y * 3, w)) }), roughness: 0.9 });
        node.position = [Math.sin(a) * r, 13.5, -Math.cos(a) * r - 1]; roots.push(node);
    }
    const sea = scene.createMesh({ mesh: 'plane', scale: [44, 1, 44], position: [0, WATER, -1], color: [0.01, 0.03, 0.035], roughness: 0.04 });
    sea.setShader({ module: water, file: 'water.bk', uniforms: { stir: 0, ring: [0, 0, 9, 0], depth: STORIES[0].depth, hot: [0, 0, 0] } });
    const air = scene.createVolume({ module: haze, file: 'haze.bk', uniforms: { thick: 0.0065, floor_y: WATER, lamp: [0, 5.4, 3.4, 1], warm: [1, 0.62, 0.3] } });

    // --- the creatures ---------------------------------------------------------------------------
    const none = matrix(0, -50, 0, 0, 0.0001, 0.0001, 0.0001), empty = () => rows(Array.from({ length: 18 }, (_, i) => [none, [1, 1, 1, i / 18]]));
    const kinds = makeKinds(), herds = kinds.map((k, i) => {
        const look = LOOKS[i], many = { instances: empty(), followInstances: true };
        return { nodes: [
            shining(scene.createInstancedMesh({ mesh: k.body, ...many, ...look.body }), 1.1, false),
            shining(scene.createInstancedMesh({ mesh: k.glow, ...many, castsShadow: false, roughness: 0.5 }), look.shine, true, i === 0 ? 1 : 0),
            scene.createInstancedMesh({ mesh: k.eyes, ...many, castsShadow: false, roughness: 0.04 }),
        ] };
    });
    const beings = Array.from({ length: 72 }, (_, id) => ({ id, kind: colourOf(id), slot: (id % 9) + (id >= 36 ? 9 : 0), n: numberOf(id), x: 0, y: 0, z: 9, vx: 0, vz: 0, hop: 0, on: false, size: 0, close: 1, to: null, turn: 0, wait: (id * 37 % 100) / 100, leap: 0, nap: 0, dim: -1 }));

    // --- the keeper ------------------------------------------------------------------------------
    let keeper = null, wanted = 0;
    const worker = new Worker('/app/keeper_worker.js'), made = new Map(), asked = new Set();
    const ask = (floor, habits, great, fears = 0) => { wantStory(storyOf(floor)); if (!asked.has(floor)) { asked.add(floor); worker.postMessage({ floor, habits, great, fears }); } };
    // --- which story it is: the light goes down, the stones are others, and it comes up again ---------
    const DRIFT = 150, drifting = shining(scene.createInstancedMesh({ mesh: shape((x, y, z) => Math.hypot(x, y, z) - 0.12, { from: [-0.16, -0.16, -0.16], to: [0.16, 0.16, 0.16], cell: 0.06, paint: () => [1, 1, 1] }), instances: rows(Array.from({ length: DRIFT }, () => [none])), castsShadow: false, followInstances: true }), 1.2, true);
    const flakes = Array.from({ length: DRIFT }, () => [(rnd() - 0.5) * 26, rnd() * 14, -13 + rnd() * 20, rnd()]), dressed = new Map([[0, first]]), dressing = new Set([0]);
    let story = 0, next = 0, change = 1, floorNow = 1, floorNext = 1;
    /** The walls of a floor go up. */
    function furnish(made) {
        for (const n of around) scene.destroyNode(n);
        around = build(made, room);
        if (room.lit.length) around.push(scene.createInstancedMesh({ mesh: candle, instances: rows(room.lit), roughness: 0.6 }), shining(scene.createInstancedMesh({ mesh: wick, instances: rows(room.lit), castsShadow: false }), 7, true, 0.6));
        moon.direction = room.moon; sea.position = [0, room.water, -1]; air.setShaderUniform('floor_y', room.water);
        roots.forEach((n, i) => { n.visible = (i * 0.618) % 1 < room.roots; });
    }
    furnish(first);
    const wantStory = (n) => { if (!dressing.has(n)) { dressing.add(n); worker.postMessage({ story: n }); } };
    function dress() {
        const made = dressed.get(next), o = STORIES[next];
        floorNow = floorNext; room = roomOf(floorNow); furnish(made);
        if (story === next) return;
        for (const n of standing) scene.destroyNode(n);
        standing = lay(made); story = next;
        heaven(o.sky); moon.color = o.moon; lamp.color = o.lamp;
        sea.setShaderUniform('depth', o.depth); sea.setShaderUniform('hot', o.hot);
        air.setShaderUniform('thick', o.haze); air.setShaderUniform('warm', [o.lamp[0], o.lamp[1] * 0.94, o.lamp[2] * 0.88]);
        flakes.forEach((_, i) => { if (i >= o.drift.many) drifting.setInstanceTransform(i, none); });
    }
    /** How much light there is while one story goes and the next one comes. */
    function turning(dt) {
        if (floorNext !== floorNow && change >= 1 && dressed.has(next)) change = 0;
        if (change < 1) { const was = change; change = Math.min(1, change + dt * 0.7); if (was < 0.5 && change >= 0.5) dress(); }
        // One climbs: the walls of the old floor sink away, those of the new one come down from above.
        const down = change < 1 ? (change < 0.5 ? -3.4 * (change * 2) ** 2 : 3.4 * (2 - change * 2) ** 2) : 0;
        for (const n of around) n.position = [0, down, 0];
        const o = STORIES[story].drift, seen = Math.abs(1 - 2 * change);
        for (let i = 0; i < o.many; i++) {
            const p = flakes[i], w = p[3] * 6.28, k = o.size * (0.5 + 0.8 * p[3]);
            p[1] += o.up * (0.6 + 0.8 * p[3]) * dt; if (p[1] < WATER) p[1] += 15; else if (p[1] > WATER + 15) p[1] -= 15;
            drifting.setInstanceTransform(i, matrix(p[0] + o.sway * Math.sin(clock * 0.5 + w), p[1], p[2] + o.sway * 0.6 * Math.cos(clock * 0.4 + w * 2), 0, k, o.up < -3 ? k * 9 : k, k));
            drifting.setInstanceColor(i, [...o.tint, p[3]]);
        }
        return seen;
    }
    worker.onmessage = ({ data }) => { if (data.story !== undefined) dressed.set(data.story, data); else made.set(data.floor, data); };
    /** Whoever keeps `floor` comes up out of the water, as soon as it is shaped. */
    function meet(floor, habits, great, fears = 0) { wanted = floor; floorNext = floor; next = storyOf(floor); wantStory(next); if (!keeper || keeper.floor !== floor || keeper.gone) ask(floor, habits, great, fears); }
    function arrive() {
        if (!made.has(wanted) || (keeper && ((keeper.floor === wanted && !keeper.gone) || (keeper.gone > 0 && keeper.gone < 1)))) return;
        if (keeper) for (const n of keeper.nodes) scene.destroyNode(n);
        const { k, body, eyes, right, left } = made.get(wanted), nodes = [];
        made.delete(wanted); asked.delete(wanted);
        const add = (mesh, own, shine) => { const n = scene.createMesh({ mesh, roughness: 0.8, position: [0, -30, 0] }); shining(n, shine, own); nodes.push(n); return n; };
        keeper = { floor: wanted, k, size: k.great ? 1.5 : 1.24, nodes, body: add(body, false, 0.9), eyes: add(eyes, true, 2.4), hands: [add(right, false, 0.9), add(left, false, 0.9)], fire: scene.createLight({ type: 'point', color: k.fire, intensity: 0, range: 12, position: [0, 3, -7] }), up: 0, hurt: 0, slam: [null, null], gone: 0 };
        nodes.push(keeper.fire);
    }

    // --- the light sets stand in, and what flies from beat to beat --------------------------------
    const flat = new Mesh({ positions: new Float32Array([-0.5, 0, -0.5, 0.5, 0, -0.5, 0.5, 0, 0.5, -0.5, 0, 0.5]), normals: new Float32Array([0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0]), indices: new Uint32Array([0, 2, 1, 0, 3, 2]) });
    const rug = await text('rug'), rugs = Array.from({ length: 16 }, () => { const n = scene.createMesh({ mesh: flat, color: [1, 1, 1, 0.99], castsShadow: false, roughness: 1, position: [0, -40, 0] }); n.setShader({ module: rug, file: 'rug.bk', uniforms: { half: [1, 1], tint: [1, 1, 1], open: 0, strength: 1 } }); n.visible = false; return n; });
    const lane = scene.createMesh({ mesh: flat, color: [1, 1, 1, 0.99], castsShadow: false, roughness: 1, scale: [LANE, 1, ROW * 7] });
    lane.setShader({ module: rug, file: 'rug.bk', uniforms: { half: [LANE / 2, ROW * 3.5], tint: [1, 0.72, 0.3], open: 0, strength: 1.4 } });
    const MOTES = 64, motes = [], swarm = shining(scene.createInstancedMesh({ mesh: shape((x, y, z) => Math.hypot(x, y, z) - 0.12, { from: [-0.16, -0.16, -0.16], to: [0.16, 0.16, 0.16], cell: 0.04, paint: () => [1, 1, 1] }), instances: rows(Array.from({ length: MOTES }, () => [none])), castsShadow: false }), 7, true);
    const throwMote = (from, to, tint, wait, high = 2.2, big = 1) => { if (motes.length < MOTES) motes.push({ from, to, tint, t: -wait, high, big }); };
    // What a mote leaves behind it and bursts into, and the dust of a hand coming down.
    const sparks = scene.createParticles3D({ maxParticles: 1400, seed: 5, blend: 'additive', space: 'world', lifetime: { min: 0.25, max: 0.6 }, size: { start: 0.2, end: 0.02 }, color: { start: [1, 1, 1, 1], end: [1, 1, 1, 0] }, gravity: [0, -5, 0], drag: 0.25 });
    const dust = scene.createParticles3D({ maxParticles: 300, seed: 9, blend: 'normal', space: 'world', lifetime: { min: 0.5, max: 1.1 }, size: { start: 0.35, end: 1.3 }, color: { start: [0.5, 0.48, 0.42, 0.4], end: [0.4, 0.4, 0.38, 0] }, gravity: [0, 0.4, 0], drag: 0.1, softness: 0.5 });
    const bright = (tint, k) => [tint[0] * k, tint[1] * k, tint[2] * k, 1];

    let clock = 0, feast = 0, brightness = 1, ring = [0, 0, 9, 0], actedLane = 0;
    const stage = {
        scene, beings, air, sea, kinds,
        resize(w, h) { wide = w; high = h; fov = 2 * Math.atan(Math.tan(22.5 * Math.PI / 180) * Math.max(1, 1.72 * h / w)) * 180 / Math.PI; aim(); const s = Math.min(devicePixelRatio || 1, 2); canvas.width = Math.round(w * s); canvas.height = Math.round(h * s); canvas.style.width = w + 'px'; canvas.style.height = h + 'px'; },
        meet, ask,
        get story() { return change >= 1 ? story : -1; },
        get floor() { return keeper ? keeper.floor : 0; },
        get face() { return keeper ? onScreen(keeper.x || 0, (keeper.y || 0) + 2.4 * keeper.size, -7) : onScreen(0, 2, -7); },
        /** `list`: { x, z, half: [w, d], open, warm, asleep } of each set. */
        rugs(list) { rugs.forEach((n, i) => { const o = list[i]; n.visible = !!o; if (!o) return; n.position = [o.x, 0.03, o.z]; n.scale = [o.half[0] * 2, 1, o.half[1] * 2]; n.setShaderUniform('half', o.half); n.setShaderUniform('open', o.open ? 1 : 0); n.setShaderUniform('tint', o.open ? [1, 0.55, 0.12] : o.warm ? [1, 0.75, 0.3] : STORIES[story].rim || [0.55, 0.8, 1]); n.setShaderUniform('strength', o.open || o.warm ? 1.5 : o.asleep ? 0.16 : 0.6); }); },
        /** Where each creature is to be: `at` maps an id to { x, y, z, held?, asleep? }; whoever is not in it goes. */
        place(at) { for (const b of beings) { const t = at.get(b.id); if (t && !b.on) { b.on = true; b.size = 0; b.x = t.x; b.z = t.z + 0.8; b.y = 0; } b.to = t || null; } },
        /** Beat `n` begins: those on it leap, and the keeper does what it does. */
        beat(r) {
            actedLane = r.beat;
            for (const c of r.who) { const b = beings[c.id], from = [b.x, 1.5, b.z]; b.leap = 1; if (b.kind === 1) throwMote(from, [0, 5.4, 3.4], LOOKS[1].light, 0.12, 0.6); else if (b.kind !== 2 && !r.does.shell) throwMote(from, [(b.x) * 0.12, 3.2, -6], LOOKS[b.kind].light, 0.12 + (c.id % 5) * 0.025, 2.2, 1 + Math.min(1.2, c.q / 10)); }
            if (!keeper) return;
            if (r.hit || r.back) keeper.hurt = Math.min(1, 0.35 + (r.hit + r.back) / 60);
            if (r.rears) {
                keeper.hurt = 1; keeper.reared = 1;
                sparks.emit({ count: 260, position: [keeper.x || 0, (keeper.y || 0) + 2.4 * keeper.size, -6], direction: [0, 0.8, 1], spread: 240, speed: 8, speedSpread: 5, sizeScale: 2, lifeScale: 2, tint: bright(keeper.k.fire, 3) });
                for (const x of [-2, 0, 2]) dust.emit({ count: 26, position: [x, WATER + 0.3, -5.6], direction: [0, 1, 0.3], spread: 80, speed: 4.5, speedSpread: 2.5, sizeScale: 1.8, lifeScale: 1.5, tint: [1.2, 1.5, 1.7, 1] });
            }
            if (r.does.strike) { const side = r.beat <= 5 ? 1 : 0; keeper.slam[side] = { t: 0, x: (r.beat - 5) * LANE, held: !r.strike, rung: false }; }
        },
        rest() { actedLane = 0; },
        get sinking() { return !!keeper && keeper.gone < 0.6; },
        fall(great = false) {
            if (!keeper || keeper.gone) return;
            const q = keeper, at = [q.x || 0, (q.y || 0) + 2.4 * q.size, -6];
            q.gone = 0.001; q.hurt = 1;
            // Its fire bursts out of the seams, and the water leaps where it goes under.
            sparks.emit({ count: 320, position: at, direction: [0, 0.6, 1], spread: 260, speed: 8, speedSpread: 6, sizeScale: 2, lifeScale: 2.4, tint: bright(q.k.fire, 3) });
            for (const x of [-2, 0, 2]) dust.emit({ count: 26, position: [at[0] + x, WATER + 0.3, -5.6], direction: [0, 1, 0.3], spread: 80, speed: 4, speedSpread: 2.5, sizeScale: 1.8, lifeScale: 1.5, tint: [1.2, 1.5, 1.7, 1] });
            for (const x of [-1, 1]) dust.emit({ count: 34, position: [x * (LANE * 4.5 + 1.3), WATER + 0.3, BACK - 3], direction: [0, 1, 0.2], spread: 90, speed: 4.4, speedSpread: 2.5, sizeScale: 1.6, lifeScale: 1.4, tint: [1.2, 1.5, 1.7, 1] });
            ring = [at[0], -6, 0, 1];
            if (great) feast = 9;
        },
        /** @param {number} dt s @param {number} light 0..1 */
        draw(dt, light) {
            clock += dt;
            arrive();
            const seen = turning(dt);
            // After the last keeper of a story the four kinds light the sky.
            if (feast > 0 && Math.floor(feast / 0.32) !== Math.floor((feast -= dt) / 0.32)) {
                const n = Math.floor(feast / 0.32);
                for (const k of [0, 1]) {
                    const a = n * 2.4 + k * 2.1, at = [Math.sin(a) * 7 - 1, 2.6 + Math.cos(a * 1.7) * 1.7, -6.5 + Math.cos(a) * 1.5];
                    sparks.emit({ count: 130, position: at, direction: [0, 1, 0], spread: 360, speed: 5.6, speedSpread: 1, sizeScale: 1.9, lifeScale: 2.2, tint: bright(LOOKS[(n + k) & 3].light, 3) });
                }
            }
            moon.intensity = STORIES[story].bright * seen;
            for (let i = 0; i < MOTES; i++) { const o = motes[i]; if (o) o.t += dt * 2.4; if (!o || o.t < 0) { swarm.setInstanceTransform(i, none); continue; }
                const u = Math.min(1, o.t), g = (1.9 - u * 0.6) * o.big * (o.t > 1 ? 0.001 : 1), p = [mix(o.from[0], o.to[0], u), mix(o.from[1], o.to[1], u) + Math.sin(u * Math.PI) * o.high, mix(o.from[2], o.to[2], u)];
                swarm.setInstanceTransform(i, matrix(...p, 0, g, g, g)); swarm.setInstanceColor(i, o.tint);
                // Between two pictures it has come some way: the trail is laid along all of it.
                const was = o.was || p, n = Math.max(1, Math.min(8, Math.ceil(Math.hypot(p[0] - was[0], p[1] - was[1], p[2] - was[2]) / 0.14)));
                for (let k = 0; k < n; k++) sparks.emit({ count: 1, position: [0, 1, 2].map((a) => mix(was[a], p[a], (k + 1) / n)), direction: [0, 1, 0], spread: 360, speed: 0.35, sizeScale: 1.1 * o.big, lifeScale: 0.7, tint: bright(o.tint, 2.2) });
                o.was = p;
                if (o.t >= 1) sparks.emit({ count: Math.round(14 * o.big), position: p, direction: [0, 0.35, 1], spread: 150, speed: 4.5, speedSpread: 3, sizeScale: 0.9 * o.big, tint: bright(o.tint, 3) });
            }
            for (let i = motes.length - 1; i >= 0; i--) if (motes[i].t > 1) motes.splice(i, 1);
            brightness += (light - brightness) * Math.min(1, dt * 3);
            const flick = 1 + 0.05 * Math.sin(clock * 9) + 0.035 * Math.sin(clock * 23.7);
            lamp.intensity = (18 + 125 * brightness) * flick * (0.15 + 0.85 * seen);
            air.setShaderUniform('lamp', [0, 5.4, 3.4, (0.3 + 1.9 * brightness) * flick]);
            for (const b of beings) {
                if (!b.on) continue;
                const t = b.to, herd = herds[b.kind];
                if (!t) { b.size -= dt * 4; if (b.size <= 0) { b.on = false; for (const n of herd.nodes) n.setInstanceTransform(b.slot, none); continue; } }
                else {
                    b.size = Math.min(1, b.size + dt * 4);
                    const dx = t.x - b.x, dz = t.z - b.z, far = Math.hypot(dx, dz), k = 1 - Math.exp(-dt * (t.held ? 30 : 9));
                    b.x += dx * k; b.z += dz * k; b.y += (t.y - b.y) * Math.min(1, dt * 12);
                    if (far > 0.25 && !t.held) { b.hop = Math.min(1, b.hop + dt * 6); b.turn += (Math.atan2(dx, dz) * 0.45 - b.turn) * Math.min(1, dt * 9); } else { b.hop = Math.max(0, b.hop - dt * 5); b.turn += ((t.face || 0) + 0.12 * Math.sin(clock * 0.7 + b.id) - b.turn) * Math.min(1, dt * 6); }
                }
                // Asleep it sinks onto its side with its eyes shut, its light low; woken, it starts up.
                const naps = t && t.asleep && !t.held ? 1 : 0;
                if (!naps && b.nap > 0.9) b.leap = Math.max(b.leap, 0.85);
                b.nap += (naps - b.nap) * Math.min(1, dt * (naps ? 2.2 : 9));
                if (Math.abs(b.nap - b.dim) > 0.01) { b.dim = b.nap; const w = 1 - 0.62 * b.nap, g = 1 - 0.88 * b.nap; herd.nodes[0].setInstanceColor(b.slot, [w, w, w * (1 + 0.12 * b.nap), b.slot / 18]); herd.nodes[1].setInstanceColor(b.slot, [g, g, g, b.slot / 18]); }
                b.leap = Math.max(0, b.leap - dt * 2.1);
                const nap = ease(0, 1, b.nap), go = clock * (2.1 - 1.1 * b.nap) + b.wait * 6.28, breath = (0.022 + 0.03 * nap) * Math.sin(go), hop = Math.abs(Math.sin(clock * 11 + b.id)) * 0.3 * b.hop, u = 1 - b.leap, jump = b.leap > 0 ? Math.sin(Math.min(1, u * 1.35) * Math.PI) * 0.95 : 0, crouch = b.leap > 0 ? 0.24 * ease(0.16, 0, Math.abs(u - 0.02)) + 0.2 * ease(0.14, 0, Math.abs(u - 0.8)) : 0;
                const idle = b.kind === 3 ? (0.05 + 0.04 * Math.sin(go * 1.3)) * (1 - nap) : 0, s = BIG * ease(0, 1, b.size) * (b.close += ((t && t.close ? 0.8 : 1) - b.close) * Math.min(1, dt * 8)), tall = 1 + breath - crouch - 0.24 * nap + (t && t.held ? 0.08 * Math.sin(clock * 14) : 0), round = 1 - breath * 0.6 + crouch * 0.5 + 0.08 * nap;
                const m = matrix(b.x, b.y + hop + jump + idle, b.z - jump * 0.35, b.turn, s * round, s * tall, s * round, t && t.held ? 0.2 : -jump * 0.25 + 0.3 * nap);
                herd.nodes.forEach((n, i) => n.setInstanceTransform(b.slot, i === 2 && b.nap > 0.5 ? none : m));
            }
            lane.visible = actedLane > 0;
            if (lane.visible) lane.position = [(actedLane - 5) * LANE, 0.045, BACK + 2.5 * ROW];
            if (keeper) {
                const q = keeper;
                q.up = Math.min(1, q.up + dt * 0.7); q.hurt = Math.max(0, q.hurt - dt * 1.7); q.reared = Math.max(0, (q.reared || 0) - dt * 0.6);
                if (q.gone) q.gone = Math.min(1, q.gone + dt * 0.55);
                const rise = ease(0, 1, q.up), sink = ease(0, 1, q.gone), y = WATER + (q.k.great ? -0.35 : 0.55) - 6.5 * (1 - rise) - 7.5 * sink + 0.14 * Math.sin(clock * 0.8) + 1.7 * Math.sin(Math.PI * Math.min(1, 1.6 * (1 - (q.reared || 0)))) * (q.reared ? 1 : 0), z = -8.4 - q.hurt * 0.9, x = 0.35 * Math.sin(clock * 0.37) + q.hurt * 0.22 * Math.sin(clock * 47), tip = -0.3 - q.hurt * 0.16 + 0.03 * Math.sin(clock * 0.6), yaw = 0.09 * Math.sin(clock * 0.31);
                q.x = x; q.y = y;
                const turnTo = (n) => { n.position = [x, y, z]; n.rotation = quat(tip, yaw, 0.03 * Math.sin(clock * 0.43)); n.scale = [q.size, q.size, q.size]; };
                turnTo(q.body); turnTo(q.eyes);
                q.eyes.setShaderUniform('shine', (2.1 + 7 * q.hurt) * (1 - sink));
                q.fire.position = [x, y + 0.9 * q.size, z + 5.2]; q.fire.intensity = (4 + 45 * q.hurt) * rise * (1 - sink);
                q.hands.forEach((n, i) => {
                    const s = i ? -1 : 1, home = [s * (LANE * 4.5 + 1.15), WATER + 0.95 - 4 * (1 - rise) - 5 * sink, BACK - 1], a = q.slam[i];
                    let p = [home[0], home[1] + 0.07 * Math.sin(clock * 0.9 + i * 2), home[2]], pitch = 0;
                    if (a) {
                        a.t += dt;
                        const lift = ease(0, 0.2, a.t), down = ease(0.24, 0.34, a.t), back = ease(0.5, 1.0, a.t), goal = [a.x, 0.02, BACK - 1.5];
                        p = [0, 1, 2].map((k) => mix(mix(home[k], goal[k], lift), home[k], back)); p[1] += (lift - down) * 2.7;
                        pitch = -(lift - down) * 0.7;
                        if (down >= 1 && !a.rung) { a.rung = true; ring = [a.x, BACK - 2.5, 0, 1]; dust.emit({ count: 26, position: [a.x, 0.1, BACK - 0.4], direction: [0, 0.5, 1], spread: 170, speed: 2.4, speedSpread: 1.6 }); if (a.held) sparks.emit({ count: 40, position: [a.x, 0.7, BACK - 0.2], direction: [0, 0.8, 1], spread: 160, speed: 4, speedSpread: 3, tint: bright(LOOKS[2].light, 2.5) }); }
                        if (a.t > 1) q.slam[i] = null;
                    }
                    // Falling, an arm tips over backwards: its end goes under first, and the hand reaches out of the water last.
                    if (sink) { const over = ease(0, 0.55, q.gone); pitch = mix(pitch, FALLS, over); p[1] = home[1] + 5 * sink + 1.1 * Math.sin(over * Math.PI) - 4.6 * ease(0.4, 1, q.gone); p[2] -= 1.6 * over; }
                    n.position = p; n.scale = [q.size * 1.05, q.size * 1.05, q.size * 1.05]; n.rotation = quat(pitch, a ? 0 : -s * 0.25, 0);
                });
            }
            ring[2] += dt;
            sea.setShaderUniform('ring', ring);
        },
    };
    return stage;
}
const FALLS = -1.75;
function quat(x, y, z) { const a = Math.sin(x / 2), b = Math.cos(x / 2), c = Math.sin(y / 2), d = Math.cos(y / 2), e = Math.sin(z / 2), f = Math.cos(z / 2); return [a * d * f + b * c * e, b * c * f - a * d * e, b * d * e - a * c * f, b * d * f + a * c * e]; }
