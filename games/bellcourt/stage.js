// stage.js — the court as it is seen: flagstones at night, four lanterns and their
// light, the masks and the people on it, and the great bell behind. The eye never
// moves. It is told where everybody is (`show`) and what has happened (`happen`);
// words and buttons are view.js's, laid over it.
import { WIDE, DEEP, MASKS, PIKE, FAN, SLING, RAM, RINGER, TWICE, WHEEL, TIDE } from './court.js';
import { block, blend, clamp, ease, mix, noise, rough, shape } from '/lib/together/forms.js';
import { MAKERS, greatBell, keeper, lantern } from './figures.js';

export const CELL = 1.3;
const EYE = [0, 12.6, 9.6], AIM = [0, 0, 0.12], TAU = Math.PI * 2;
export const PEOPLE = [[0.86, 0.5, 0.08], [0.09, 0.5, 0.68], [0.8, 0.2, 0.32], [0.3, 0.55, 0.1]];
const F = (() => { const d = AIM.map((v, i) => v - EYE[i]), l = Math.hypot(...d), f = d.map((v) => v / l); return { f, u: [0, -f[2], f[1]] }; })();
let wide = 1920, high = 1080, fov = 40;
/** The middle of square (x, y) in the world. */
export const worldX = (x) => (x - (WIDE - 1) / 2) * CELL, worldZ = (y) => (y - (DEEP - 1) / 2) * CELL;
/** Where square (x, y), `up` over the ground, is on the screen, and how many pixels a square is wide there. */
export function onScreen(x, y, up = 0) {
    const p = [worldX(x) - EYE[0], up - EYE[1], worldZ(y) - EYE[2]], dot = (a) => a[0] * p[0] + a[1] * p[1] + a[2] * p[2], k = high / 2 / Math.tan(fov * Math.PI / 360) / dot(F.f);
    return [wide / 2 + p[0] * k, high / 2 - dot(F.u) * k, k * CELL];
}
/** The place on the ground under a point of the screen, in squares. */
export function onGround(px, py) {
    const t = Math.tan(fov * Math.PI / 360), a = (px - wide / 2) / (high / 2) * t, b = -(py - high / 2) / (high / 2) * t, d = [F.f[0] + a, F.f[1] + F.u[1] * b, F.f[2] + F.u[2] * b], s = -EYE[1] / d[1];
    return [(EYE[0] + d[0] * s) / CELL + (WIDE - 1) / 2, (EYE[2] + d[2] * s) / CELL + (DEEP - 1) / 2];
}
const quat = (pitch, yaw, roll = 0) => { const a = Math.sin(pitch / 2), b = Math.cos(pitch / 2), c = Math.sin(yaw / 2), d = Math.cos(yaw / 2), e = Math.sin(roll / 2), f = Math.cos(roll / 2); return [a * d * f + b * c * e, b * c * f - a * d * e, b * d * e - a * c * f, b * d * f + a * c * e]; };
const matrix = (x, y, z, yaw, sx, sy = sx, sz = sx) => { const c = Math.cos(yaw), s = Math.sin(yaw); return [c * sx, 0, -s * sx, 0, 0, sy, 0, 0, s * sz, 0, c * sz, 0, x, y, z, 1]; };
const rows = (list) => { const out = new Float32Array(list.length * 16); list.forEach(([m, c = [1, 1, 1, 1]], i) => out.set([m[0], m[4], m[8], m[12], m[1], m[5], m[9], m[13], m[2], m[6], m[10], m[14], ...c], i * 16)); return out; };
const chance = (seed) => { let s = seed; return () => { s = s * 48271 % 2147483647; return s / 2147483647; }; };
/** Which way a figure is turned that looks along face 0-3 (up, right, down, left). */
const YAW = [Math.PI, Math.PI / 2, 0, -Math.PI / 2];
const GREAT = 1.34, NONE = matrix(0, -60, 0, 0, 0.0001);

export async function createStage(canvas) {
    const scene = canvas.getContext('scene'), [glow, tile] = await Promise.all(['glow', 'tile'].map(async (n) => (await fetch(`/app/shaders/${n}.bk`)).text())), rnd = chance(41);
    if (!scene) return null;
    scene.setTemporalAA({ sharpness: 0.45 });
    scene.setSSAO({ radius: 0.45, intensity: 1.3, bias: 0.004 });
    scene.setBloom({ threshold: 1.3, intensity: 0.34, radius: 1.2 });
    scene.setAmbient({ color: [0.034, 0.045, 0.085], intensity: 1 });
    const aim = () => scene.setCamera({ eye: EYE, target: AIM, fov, near: 0.5, far: 90 });
    aim();
    // (Without a shadow: that alone would take a third of a picture's time, and by lantern light nobody sees it.)
    scene.createLight({ type: 'directional', direction: [-0.45, -0.85, 0.18], color: [0.5, 0.66, 1], intensity: 0.8 });
    const shining = (node, shine, own = 0, flicker = 0) => { node.setShader({ module: glow, file: 'glow.bk', uniforms: { shine, flicker, own } }); return node; };

    // --- the ground --------------------------------------------------------------------------------
    const flag = (seed, hx, hz) => shape((x, y, z) => block(x, y, z, [0, -0.2, 0], [hx, 0.2, hz], 0.045) + 0.012 * rough(x * 4 + seed, y * 4, z * 4), { from: [-hx - 0.05, -0.44, -hz - 0.05], to: [hx + 0.05, 0.05, hz + 0.05], cell: 0.04,
        paint: ([x, y, z], n) => blend(blend([0.12, 0.115, 0.125], [0.27, 0.25, 0.235], clamp(0.5 + 0.55 * rough(x * 2.2 + seed, y * 2, z * 2.2))), [0.05, 0.075, 0.03], ease(0.45, 0.7, rough(x * 3 + seed * 3, y, z * 3) + 0.4 * (1 - n[1]))) });
    const half = CELL / 2 - 0.03, stones = [3, 17, 31].map((s) => ({ mesh: flag(s, half, half), at: [] })), whose = [];
    for (let y = 0; y < DEEP; y++) for (let x = 0; x < WIDE; x++) { const s = stones[Math.floor(rnd() * 3)]; whose.push([s, s.at.length]); s.at.push([matrix(worldX(x), -rnd() * 0.03, worldZ(y), Math.floor(rnd() * 4) * Math.PI / 2, 1), [1, 1, 1, 0]]); }
    for (const s of stones) { s.node = scene.createInstancedMesh({ mesh: s.mesh, instances: rows(s.at), roughness: 0.78 }); s.node.setShader({ module: tile, file: 'tile.bk', uniforms: { half, beat: 0 } }); }
    // Round it a kerb, a garden of raked sand, and a wall far off in the dark.
    const kerb = flag(5, 0.62, 0.2), along = [], W2 = WIDE * CELL / 2 + 0.24, D2 = DEEP * CELL / 2 + 0.24;
    for (let x = -W2 + 0.4; x < W2; x += 1.27) for (const z of [-D2, D2]) along.push([matrix(x, 0.1, z, rnd() < 0.5 ? 0 : Math.PI, 1), Array(3).fill(0.8 + rnd() * 0.3).concat(1)]);
    for (let z = -D2 + 0.7; z < D2; z += 1.27) for (const x of [-W2, W2]) along.push([matrix(x, 0.1, z, Math.PI / 2, 1), Array(3).fill(0.8 + rnd() * 0.3).concat(1)]);
    scene.createInstancedMesh({ mesh: kerb, instances: rows(along), roughness: 0.85, vertexColorTint: true });
    const sand = shape((x, y, z) => y + 0.12 - 0.016 * Math.sin((Math.max(Math.abs(x) - W2, Math.abs(z) - D2)) * 11) * ease(3.4, 2.2, Math.max(Math.abs(x) - W2, Math.abs(z) - D2)), { from: [-15, -0.3, -12], to: [15, 0.1, 8], cell: 0.075, paint: ([x, , z]) => blend([0.13, 0.12, 0.105], [0.19, 0.175, 0.15], 0.5 + 0.5 * noise(x * 2, 0, z * 2)) });
    scene.createMesh({ mesh: sand, roughness: 0.95, castsShadow: false });
    const boulder = shape((x, y, z) => Math.hypot(x, y * 1.35, z * 1.1) - 0.8 + 0.3 * rough(x * 1.4, y * 1.4, z * 1.4), { from: [-1.2, -1, -1.2], to: [1.2, 1, 1.2], cell: 0.06, paint: ([x, y, z], n) => blend([0.12, 0.12, 0.13], [0.07, 0.12, 0.03], ease(0.5, 0.9, n[1] + 0.4 * noise(x * 5, y * 5, z * 5))) });
    scene.createInstancedMesh({ mesh: boulder, instances: rows([[-7.9, -4.2, 1.2], [-8.7, -3.1, 0.7], [8.3, -4.4, 1.1], [7.7, 3.7, 0.8], [-7.8, 4.4, 1], [9.1, -3.2, 0.6]].map(([x, z, s], i) => [matrix(x, 0.05, z, i * 1.7, s), [1, 1, 1, 1]])), roughness: 0.9 });

    // --- the bell, in its frame --------------------------------------------------------------------
    const wood = (from, to, h, at) => shape((x, y, z) => block(x, y, z, [0, 0, 0], h, 0.05), { from, to, cell: 0.06, paint: ([x, y, z]) => blend([0.1, 0.026, 0.018], [0.24, 0.055, 0.034], 0.5 + 0.5 * noise(x * 6, y * 1.5, z * 6)) });
    const BACK = -D2 - 1.15, post = wood([-0.3, -2.2, -0.3], [0.3, 2.2, 0.3], [0.17, 2.1, 0.17]), beam = wood([-2.7, -0.3, -0.3], [2.7, 0.3, 0.3], [2.55, 0.17, 0.2]), roof = shape((x, y, z) => Math.max(Math.abs(y - 0.55 + Math.abs(z) * 0.62 - 0.035 * x * x) - 0.07, Math.abs(x) - 2.9, Math.abs(z) - 0.95) * 0.8, { from: [-3, -0.3, -1.05], to: [3, 1.1, 1.05], cell: 0.06, paint: ([x, , z]) => blend([0.04, 0.045, 0.055], [0.09, 0.1, 0.12], 0.5 + 0.5 * Math.sin(x * 22)) });
    for (const x of [-1.95, 1.95]) scene.createMesh({ mesh: post, position: [x, 0.35, BACK], roughness: 0.55 });
    for (const y of [2.12, 0.2]) scene.createMesh({ mesh: beam, position: [0, y, BACK], roughness: 0.55 });
    scene.createMesh({ mesh: roof, position: [0, 2.25, BACK - 0.55], roughness: 0.6 });
    const bell = scene.createMesh({ mesh: greatBell(), position: [0, 1.98, BACK + 0.12], scale: [0.86, 0.86, 0.86], roughness: 0.34, metallic: 0.55 });
    scene.createLight({ type: 'point', position: [0, 1.6, BACK + 2.4], color: [1, 0.66, 0.36], intensity: 9, range: 6 });

    // --- lanterns, masks, people -------------------------------------------------------------------
    // (Its own foot would keep the light from the stone it stands on.)
    const l = lantern(), lamps = Array.from({ length: 4 }, () => ({ frame: scene.createMesh({ mesh: l.frame, castsShadow: false, roughness: 0.6 }), paper: shining(scene.createMesh({ mesh: l.paper, castsShadow: false, roughness: 0.8 }), 4.5, 1), light: scene.createLight({ type: 'point', color: [1, 0.62, 0.28], intensity: 0, range: 7.5, castsShadow: true }), on: 1 }));
    // (The masks are carved on a line of their own, so that nothing waits for them but a mask that is wanted at once.)
    const meshes = [], meshOf = (kind) => (meshes[kind] ??= MAKERS[kind]()), carver = new Worker('/app/figures_worker.js');
    carver.onmessage = ({ data: { kind, mesh } }) => { meshes[kind] ??= mesh; if (kind === MAKERS.length - 1) carver.terminate(); };
    const people = PEOPLE.map((c) => { const node = shining(scene.createMesh({ mesh: keeper(c), roughness: 0.7 }), 1); node.visible = false; return { node, x: 0, z: 0, yaw: 0, hop: 0, spin: 0, seen: false }; });
    const masks = new Map(), gone = [];
    const spark = shape((x, y, z) => Math.hypot(x, y, z) - 0.1, { from: [-0.14, -0.14, -0.14], to: [0.14, 0.14, 0.14], cell: 0.04, paint: () => [1, 1, 1] }), SPARKS = 180, sparks = [], swarm = shining(scene.createInstancedMesh({ mesh: spark, instances: rows(Array.from({ length: SPARKS }, () => [NONE])), castsShadow: false }), 5, 1);
    const flash = scene.createLight({ type: 'point', color: [1, 0.4, 0.2], intensity: 0, range: 6, position: [0, 1, 0] });
    const burst = (x, z, many, tint, fast = 3.2, up = 0.6) => { for (let i = 0; i < many && sparks.length < SPARKS; i++) { const a = rnd() * TAU, v = fast * (0.35 + rnd()); sparks.push({ x, y: up, z, vx: Math.cos(a) * v, vy: 1.5 + rnd() * 3.5, vz: Math.sin(a) * v, tint, t: 0, long: 0.5 + rnd() * 0.6, big: 0.5 + rnd() * 0.8 }); } };
    let clock = 0, swing = 0, ringing = 0, light = 0;
    const colours = Array.from({ length: WIDE * DEEP }, () => [1, 1, 1, 0]);

    const near = (o, x, z, k) => { o.x += (x - o.x) * k; o.z += (z - o.z) * k; };
    const turn = (o, yaw, k) => { o.yaw += (((yaw - o.yaw) % TAU + TAU * 1.5) % TAU - Math.PI) * k; };
    const pose = (o, y, pitch, roll, sx, sy) => { o.node.position = [o.x, y, o.z]; o.node.rotation = quat(pitch, o.yaw, roll); o.node.scale = [sx, sy, sx]; };

    return {
        scene, lamps,
        /** Where the figure of mask `id` is now, in squares. */
        maskAt: (id) => { const m = masks.get(id); return m && [m.x / CELL + (WIDE - 1) / 2, m.z / CELL + (DEEP - 1) / 2]; },
        personAt: (i) => [people[i].x / CELL + (WIDE - 1) / 2, people[i].z / CELL + (DEEP - 1) / 2],
        resize(w, h) {
            wide = w; high = h;
            // (The whole court stays in the picture whatever the window's shape.)
            fov = 2 * Math.atan(Math.tan(20 * Math.PI / 180) * Math.max(1, 1.7 * h / w)) * 180 / Math.PI; aim();
            const s = Math.min(globalThis.devicePixelRatio || 1, 2); canvas.width = Math.round(w * s); canvas.height = Math.round(h * s); canvas.style.width = w + 'px'; canvas.style.height = h + 'px';
        },
        fresh() { for (const m of masks.values()) scene.destroyNode(m.node); masks.clear(); for (const m of gone) scene.destroyNode(m.node); gone.length = sparks.length = 0; for (const p of people) p.seen = false; },
        /** Something has happened, as rules.js tells it. */
        happen(e) {
            const m = masks.get(e.mask), x = worldX(e.x), z = worldZ(e.y);
            if (e.what === 'bell') { ringing = 1; }
            if (e.what === 'strike' && m) { m.act = 0; m.how = e.kind; const mid = e.squares.reduce((a, [p, q]) => [a[0] + worldX(p) / e.squares.length, a[1] + worldZ(q) / e.squares.length], [0, 0]); flash.position = [mid[0], 1, mid[1]]; light = 1; if (e.kind === SLING && e.squares.length) { const [p, q] = e.squares.at(-1); m.shot = [worldX(p), worldZ(q)]; } if ([RINGER, TIDE, WHEEL].includes(e.kind)) for (const [p, q] of e.squares) burst(worldX(p), worldZ(q), 3, e.kind === TIDE ? [0.4, 0.75, 1] : [1, 0.6, 0.2], 1.6, 0.2); }
            if (e.what === 'hurt' && m) { m.shake = 1; burst(x, z, 7, [1, 0.45, 0.2]); }
            if (e.what === 'bump') { if (m) m.shake = 1; burst(x, z, 5, [0.9, 0.85, 0.7], 2); }
            if (e.what === 'fell') { if (m) { masks.delete(e.mask); m.out = 0; gone.push(m); } burst(x, z, 26, [1, 0.72, 0.25], 4); }
            if (e.what === 'flees' && m) { masks.delete(e.mask); m.out = 0; m.flees = true; gone.push(m); }
            if (e.what === 'out') burst(x, z, 22, [1, 0.5, 0.15], 3, 0.8);
            if (e.what === 'reel') people[e.p].spin = 1;
            if (e.what === 'deed') people[e.p].hop = 1;
        },
        /**
         * The court `c` as it is to be seen. `light(k)` gives square k's [r, g, b, how strong];
         * `falls` holds the masks that the bell would fell.
         */
        show(c, dt, { light: lit, falls, chosen, reeling }) {
            clock += dt;
            const quick = 1 - Math.exp(-dt * 11);
            for (let k = 0; k < WIDE * DEEP; k++) { const to = lit(k), a = colours[k]; let far = 0; for (let i = 0; i < 4; i++) { far += Math.abs(to[i] - a[i]); a[i] += (to[i] - a[i]) * Math.min(1, dt * 14); } if (far > 0.002) { const [s, i] = whose[k]; s.node.setInstanceColor(i, a); } }
            c.lamps.forEach((o, i) => { const q = lamps[i], x = worldX(o.x), z = worldZ(o.y), flick = 1 + 0.05 * Math.sin(clock * 8 + i * 9) + 0.03 * Math.sin(clock * 21 + i); q.on += ((o.lit ? 1 : 0) - q.on) * Math.min(1, dt * 5); q.frame.position = q.paper.position = [x, 0, z]; q.light.position = [x, 1.55, z]; q.light.intensity = 27 * q.on * flick; q.paper.setShaderUniform('shine', 0.05 + 4.4 * q.on * flick); });
            for (const m of c.masks) {
                let q = masks.get(m.id);
                const great = MASKS[m.kind].great, size = (great ? GREAT : 1.12) * (m.kind === TIDE ? 0.92 : 1), x = worldX(m.x), z = worldZ(m.y);
                if (!q) { masks.set(m.id, q = { node: shining(scene.createMesh({ mesh: meshOf(m.kind), roughness: 0.4 }), 1), x, z, yaw: YAW[m.face], grow: 0, act: 1, shake: 0, size }); }
                const far = Math.hypot(x - q.x, z - q.z);
                near(q, x, z, quick); turn(q, YAW[m.face], quick);
                q.grow = Math.min(1, q.grow + dt * 2.2); q.act = Math.min(1, q.act + dt * 1.7); q.shake = Math.max(0, q.shake - dt * 2.6);
                // Each strikes in its own way: a lunge, a sweep of the fan, a turn on the spot, a leap.
                const t = q.act, hit = t < 1 ? ease(0.28, 0.42, t) * ease(1, 0.55, t) : 0, back = t < 1 ? ease(0, 0.2, t) * ease(0.42, 0.28, t) : 0, X = q.x, Z = q.z, reach = [PIKE, TWICE].includes(q.how) ? 0.85 : q.how === TIDE ? 0.6 : q.how === FAN ? 0.4 : q.how === RAM ? 0 : 0.15, go = hit * reach - back * 0.3;
                q.x += Math.sin(q.yaw) * go; q.z += Math.cos(q.yaw) * go;
                const yaw = q.yaw, up = ([RINGER, WHEEL].includes(q.how) ? 0.7 * (back + hit * 0.4) : 0) + 0.035 * Math.sin(clock * 1.7 + m.id) + 0.12 * Math.min(1, far) + (1 - ease(0, 1, q.grow)) * 2.4;
                if (q.how === FAN) q.yaw += Math.sin(t * 13) * 0.75 * (hit + back * 0.5);
                if (q.how === RINGER || q.how === WHEEL) q.yaw += ease(0.15, 0.95, t) * TAU * (t < 1 ? 1 : 0);
                const wob = q.shake * Math.sin(clock * 46) * 0.16 + (falls.has(m.id) ? 0.07 * Math.sin(clock * 9 + m.id) : 0), big = q.size * ease(0, 0.6, q.grow) * (chosen === m.id ? 1.07 : 1);
                pose(q, up + 0.02, hit * 0.34 - back * 0.3 + 0.03 * Math.sin(clock * 1.1 + m.id * 2) - Math.min(0.25, far * 0.3), wob, big, big * (1 + back * 0.08 - hit * 0.06));
                q.node.setShaderUniform('shine', 1 + 3 * hit + 2 * q.shake);
                q.x = X; q.z = Z; q.yaw = yaw;
                if (q.shot && t > 0.3 && sparks.length < SPARKS) { sparks.push({ x: X + Math.sin(yaw) * 0.7, y: 0.8, z: Z + Math.cos(yaw) * 0.7, to: q.shot, t: 0, long: 0.2, big: 2.6, tint: [1, 0.55, 0.15] }); q.shot = null; }
            }
            for (const [id, q] of masks) if (!c.masks.some((m) => m.id === id)) { masks.delete(id); q.out = 0; gone.push(q); }
            for (let i = gone.length - 1; i >= 0; i--) {
                const q = gone[i]; q.out += dt * (q.flees ? 0.9 : 1.5);
                if (q.out >= 1) { scene.destroyNode(q.node); gone.splice(i, 1); continue; }
                // A felled one tips over and goes to nothing; the last one hops away over the kerb.
                if (q.flees) { q.x += Math.sign(q.x || 1) * dt * 9; turn(q, q.x > 0 ? YAW[1] : YAW[3], 0.2); pose(q, Math.abs(Math.sin(q.out * 14)) * 0.5, 0.2, 0, q.size * (1 - ease(0.7, 1, q.out)), q.size * (1 - ease(0.7, 1, q.out))); }
                else { const t = ease(0, 0.55, q.out), s = q.size * (1 - ease(0.45, 1, q.out)); pose(q, 0.12 * Math.sin(t * Math.PI), -t * 1.45, 0.4 * t, s, s); }
            }
            c.players.forEach((p, i) => {
                const q = people[i]; q.node.visible = p.on;
                if (!p.on) { q.seen = false; return; }
                const x = worldX(p.x), z = worldZ(p.y), dx = x - q.x, dz = z - q.z, far = Math.hypot(dx, dz);
                if (!q.seen) { q.seen = true; q.x = x; q.z = z; }
                near(q, x, z, 1 - Math.exp(-dt * 9)); if (far > 0.15) turn(q, Math.atan2(dx, dz), 0.25);
                q.hop = Math.max(0, q.hop - dt * 3); q.spin = Math.max(0, q.spin - dt * 1.1);
                const yaw = q.yaw; q.yaw += ease(0, 1, q.spin) * TAU * 2;
                pose(q, Math.abs(Math.sin(clock * 13)) * 0.16 * Math.min(1, far * 1.5) + 0.3 * Math.sin(q.hop * Math.PI), 0.3 * Math.sin(q.hop * Math.PI), 0.02 * Math.sin(clock * 1.9 + i) + (reeling[i] ? 0.2 * Math.sin(clock * 5) : 0), 1.12, 1.12 + 0.015 * Math.sin(clock * 2.2 + i));
                q.yaw = yaw;
            });
            // The bell swings for as long as it sounds.
            ringing = Math.max(0, ringing - dt * 0.28); swing += dt * 5.2 * (ringing > 0 ? 1 : 0); if (!ringing) swing = 0;
            bell.rotation = quat(0.42 * Math.sin(swing) * ringing, 0, 0.05 * Math.sin(swing * 1.7) * ringing);
            light = Math.max(0, light - dt * 3.4); flash.intensity = 34 * light;
            for (let i = 0; i < SPARKS; i++) {
                const o = sparks[i];
                if (!o) { swarm.setInstanceTransform(i, NONE); continue; }
                o.t += dt;
                const u = Math.min(1, o.t / o.long);
                if (o.to) { swarm.setInstanceTransform(i, matrix(mix(o.x, o.to[0], u), 0.8, mix(o.z, o.to[1], u), 0, o.big)); swarm.setInstanceColor(i, [...o.tint, 0]); continue; }
                o.vy -= dt * 9; o.x += o.vx * dt; o.z += o.vz * dt; o.y += o.vy * dt; if (o.y < 0.05) { o.y = 0.05; o.vy *= -0.4; }
                swarm.setInstanceTransform(i, matrix(o.x, o.y, o.z, 0, o.big * (1 - u))); swarm.setInstanceColor(i, [...o.tint, 0]);
            }
            for (let i = sparks.length - 1; i >= 0; i--) if (sparks[i].t >= sparks[i].long) { if (sparks[i].to) burst(...sparks[i].to, 8, sparks[i].tint, 2.4); sparks.splice(i, 1); }
        },
    };
}
