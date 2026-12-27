// home.js — where those who came home live: an island with a hill for each kind and a
// village in front of them. Every set there can be has a hut (album.js); the first of its
// kind to come home puts a light in it and walks about before it.
import { block, blend, clamp, ease, egg, limb, melt, mix, noise, rough, shape } from '/lib/together/forms.js';
import { LOOKS } from './creatures.js';
import { setOf, PLACES } from './album.js';

const EYE = [0, 15.5, 21.5], AIM = [0, 0.6, -2.6], WATER = -0.45, HILL = 8.3, HUT = 1.13, STEP = 1.36, RISE = 0.78;
const F = (() => { const d = AIM.map((v, i) => v - EYE[i]), l = Math.hypot(...d), f = d.map((v) => v / l); return { f, u: [0, -f[2], f[1]] }; })();
const hillAt = (k) => (k - 1.5) * HILL;

/** How high the island is. */
export function ground(x, z) {
    let h = 0;
    for (let k = 0; k < 4; k++) {
        const up = clamp((-1.2 - z) / STEP, 0, 6.5), half = (6.4 - up) * HUT / 2;
        h = Math.max(h, RISE * up * ease(half + 2.5, half + 0.55, Math.abs(x - hillAt(k))) * ease(-15, -10.4, z));
    }
    const shore = (Math.abs(x / 19) ** 3.2 + Math.abs((z + 3.6) / 13) ** 3.2) ** (1 / 3.2);
    return mix(h + 0.1 * rough(x * 0.7, 0, z * 0.7), -1.6, ease(0.88, 1.08, shore + 0.05 * noise(x * 0.5, 3, z * 0.5)));
}
/** Where a hut stands: runs on their hill, the longer the higher; those of one number in a lane of the village. */
export function placed(place) {
    let x, z;
    if (place >= 112) { const n = Math.floor((place - 112) / 5), j = (place - 112) % 5; x = (n - 4) * 3 + (j % 2 ? 0.62 : -0.62); z = 0.9 + j * 1.18; }
    else { const { kinds, numbers } = setOf(place), up = numbers.length - 3; x = hillAt(kinds[0]) + (numbers[0] - 1 - (6 - up) / 2) * HUT; z = -2 - up * STEP; }
    return [x, ground(x, z), z];
}

const matrix = (x, y, z, yaw, sx, sy = sx, sz = sx) => { const c = Math.cos(yaw), s = Math.sin(yaw); return [c * sx, 0, -s * sx, 0, 0, sy, 0, 0, s * sz, 0, c * sz, 0, x, y, z, 1]; };
const rows = (list) => { const out = new Float32Array(Math.max(1, list.length) * 16); list.forEach(([m, c], i) => out.set([m[0], m[4], m[8], m[12], m[1], m[5], m[9], m[13], m[2], m[6], m[10], m[14], ...c], i * 16)); return out; };
const NONE = matrix(0, -60, 0, 0, 0.0001);

/** What grows on each hill: a dark and a light tone. */
const SOIL = [[[0.05, 0.03, 0.028], [0.2, 0.085, 0.05]], [[0.03, 0.065, 0.085], [0.085, 0.17, 0.19]], [[0.035, 0.07, 0.022], [0.12, 0.18, 0.05]], [[0.05, 0.032, 0.08], [0.16, 0.1, 0.22]]], MEADOW = [[0.06, 0.09, 0.035], [0.2, 0.2, 0.085]];
function island() {
    const nx = 161, nz = 113, x0 = -20, z0 = -16.5, d = 0.25, positions = new Float32Array(nx * nz * 3), normals = new Float32Array(nx * nz * 3), colors = new Float32Array(nx * nz * 4), indices = new Uint32Array((nx - 1) * (nz - 1) * 6);
    for (let j = 0, i = 0; j < nz; j++) for (let a = 0; a < nx; a++, i++) {
        const x = x0 + a * d, z = z0 + j * d, y = ground(x, z), gx = ground(x + 0.1, z) - ground(x - 0.1, z), gz = ground(x, z + 0.1) - ground(x, z - 0.1), l = Math.hypot(gx, 0.2, gz);
        positions.set([x, y, z], i * 3); normals.set([-gx / l, 0.2 / l, -gz / l], i * 3);
        const k = clamp(Math.round(x / HILL + 1.5 + 0.13 * rough(x * 0.8, 7, z * 0.8) + 0.05 * noise(x * 4, 2, z * 4)), 0, 3), g = clamp(0.5 + 0.75 * rough(x * 1.3, 1, z * 1.3)), hill = ease(0.4, -1.8, z + 0.5 * noise(x, 0, z));
        let c = blend(blend(...MEADOW, g), blend(...SOIL[k], g), hill);
        // Fire shows in the ground of the first hill; paths run between the lanes; sand lies at the shore.
        if (k === 0) c = blend(c, [2.1, 0.5, 0.07], 0.8 * hill * ease(0.07, 0, Math.abs(rough(x * 0.55, 5, z * 0.55))) * ease(0.1, 0.8, y));
        c = blend(c, [0.3, 0.25, 0.16], (1 - hill) * 0.75 * ease(0.55, 0.3, Math.abs(((x / 3 + 100) % 1) - 0.5) * 3 + 0.2 * noise(x * 2, 0, z * 2)));
        colors.set([...blend([0.27, 0.22, 0.15], c, ease(-0.35, 0.02, y)), 1], i * 4);
    }
    for (let j = 0, q = 0; j < nz - 1; j++) for (let a = 0; a < nx - 1; a++) { const i = j * nx + a; indices.set([i, i + nx, i + 1, i + 1, i + nx, i + nx + 1], q); q += 6; }
    return new Mesh({ positions, normals, colors, indices });
}
/** Five ways to build: a kiln, a shell, a stone cabin, a hanging bud, and the tents of the village. Each looks to +z. */
function huts() {
    const box = { from: [-0.55, -0.12, -0.55], to: [0.55, 1.25, 0.55], cell: 0.045 }, door = (x, y, z, r = 0.15) => Math.max(Math.hypot(x, Math.max(0, y - 0.2)) - r, 0.12 - z);
    const make = (f, paint) => shape((x, y, z) => Math.max(f(x, y, z), -door(x, y, z)), { ...box, relief: (x, y, z) => 0.02 * rough(x * 6, y * 6, z * 6), paint });
    const tone = (a, b, top, from) => ([x, y, z], n) => blend(blend(a, b, clamp(0.5 + 0.7 * rough(x * 5, y * 5, z * 5))), top, ease(from, from + 0.08, y + 0.05 * noise(x * 8, 0, z * 8)) * ease(-0.2, 0.3, n[1]));
    return [
        make((x, y, z) => melt(egg(x, y, z, [0, 0.12, 0], [0.45, 0.5, 0.42]), limb(x, y, z, [0.02, 0.5, -0.05], [0.05, 0.98, -0.08], 0.2, 0.11), 0.14), tone([0.1, 0.055, 0.045], [0.26, 0.12, 0.08], [2.4, 0.6, 0.08], 0.99)),
        make((x, y, z) => egg(x, y, z, [0, 0.22, 0], [0.46, 0.44, 0.44]) + 0.025 * Math.cos(Math.atan2(x, z) * 9), tone([0.3, 0.42, 0.48], [0.62, 0.72, 0.74], [0.9, 0.95, 1], 0.56)),
        make((x, y, z) => Math.min(block(x, y, z, [0, 0.24, 0], [0.38, 0.32, 0.34], 0.07), block(x, y + Math.abs(x) * 0.6, z, [0, 0.74, 0], [0.48, 0.09, 0.44], 0.05)), tone([0.16, 0.15, 0.13], [0.36, 0.34, 0.29], [0.18, 0.34, 0.07], 0.42)),
        make((x, y, z) => melt(egg(x, y, z, [0, 0.36, 0], [0.4, 0.42, 0.38]), limb(x, y, z, [0, 0.6, 0], [0.1, 1.12, -0.05], 0.17, 0.015), 0.16), tone([0.2, 0.11, 0.3], [0.42, 0.26, 0.58], [0.75, 0.5, 0.95], 0.8)),
        make((x, y, z) => Math.min(Math.max(Math.hypot(x, z) - 0.4, Math.abs(y - 0.2) - 0.3), (Math.hypot(x, z) - 0.56 * (1.08 - y) / 0.6) * 0.72 + (y < 0.46 ? 0.2 : 0)), tone([0.34, 0.27, 0.17], [0.6, 0.5, 0.33], [0.62, 0.22, 0.12], 0.47)),
    ];
}

export async function createHome(canvas, kinds) {
    const scene = canvas.getContext('scene'), [glow, water] = await Promise.all(['glow', 'water'].map(async (n) => (await fetch('/app/shaders/' + n + '.bk')).text()));
    let wide = 1920, high = 1080, fov = 42, clock = 0;
    scene.setTemporalAA({ sharpness: 0.45 });
    scene.setSSAO({ radius: 0.5, intensity: 1.3, bias: 0.004 });
    scene.setBloom({ threshold: 1.2, intensity: 0.45, radius: 1.3 });
    scene.setAmbient({ color: [0.05, 0.075, 0.12], intensity: 1 });
    // Dusk: the last of the light along the horizon, and night above it.
    const w = 64, h = 32, pixels = new Float32Array(w * h * 3);
    for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) { const t = clamp(1 - j / 16), glowing = Math.exp(-((t / 0.2) ** 2)); pixels.set([0.018 + 0.55 * glowing, 0.03 + 0.25 * glowing, 0.075 + 0.2 * glowing], (j * w + i) * 3); }
    scene.setEnvironment({ panorama: { pixels, width: w, height: h }, intensity: 0.8 });
    scene.createLight({ type: 'directional', direction: [0.5, -0.8, -0.35], color: [0.6, 0.74, 1], intensity: 1.9, castsShadow: true });
    const shining = (node, shine, own, flicker = 0) => { node.setShader({ module: glow, file: 'glow.bk', uniforms: { shine, flicker, own: own ? 1 : 0 } }); return node; };
    shining(scene.createMesh({ mesh: island(), roughness: 0.92 }), 1, false);
    const sea = scene.createMesh({ mesh: 'plane', scale: [90, 1, 90], position: [0, WATER, -10], color: [0.01, 0.03, 0.05], roughness: 0.05 });
    sea.setShader({ module: water, file: 'water.bk', uniforms: { stir: 0, ring: [0, 0, 9, 0], depth: [0.008, 0.026, 0.05], hot: [0, 0, 0] } });

    const built = huts(), light = shape((x, y, z) => egg(x, y, z, [0, 0.17, 0.1], [0.17, 0.2, 0.12]), { from: [-0.2, -0.06, -0.06], to: [0.2, 0.42, 0.26], cell: 0.035, paint: () => [1, 1, 1] });
    const spots = Array.from({ length: PLACES }, (_, i) => { const { kinds: k, numbers } = setOf(i); return { at: placed(i), kinds: k, numbers, style: k.length > 1 ? 4 : k[0], yaw: ((i * 37) % 11 - 5) * 0.05, size: k.length > 1 ? (k.length > 3 ? 0.98 : 0.86) : 0.84 + 0.035 * (numbers.length - 3) }; });
    const lamps = [0, 1, 2, 3, 4].map((k) => scene.createLight({ type: 'point', position: k < 4 ? [hillAt(k), 4.4, -3.2] : [0, 3.6, 5], color: k < 4 ? LOOKS[k].light : [1, 0.7, 0.36], intensity: 0, range: 14 }));
    // Seen from afar and by the hundred, they need far fewer triangles.
    const small = (mesh, most) => { const m = mesh.clone(), n = m.indices.length / 3; return n > most ? m.simplifyWithAttributes(most / n, 0.05, 0, 0.5) : m; };
    const MANY = 128, herds = kinds.map((k, i) => {
        const many = { instances: rows(Array.from({ length: MANY }, (_, n) => [NONE, [1, 1, 1, n / MANY]])), followInstances: true };
        return [shining(scene.createInstancedMesh({ mesh: small(k.body, 1800), ...many, ...LOOKS[i].body }), 1.1, false), shining(scene.createInstancedMesh({ mesh: small(k.glow, 500), ...many, castsShadow: false, roughness: 0.5 }), LOOKS[i].shine * 0.7, true, i === 0 ? 1 : 0), scene.createInstancedMesh({ mesh: small(k.eyes, 160), ...many, castsShadow: false, roughness: 0.04 })];
    });
    let standing = [], folk = [], lit = new Set(), fresh = new Set();

    scene.keepAlive = true;
    return {
        scene,
        resize(a, b) { wide = a; high = b; fov = 2 * Math.atan(Math.tan(21 * Math.PI / 180) * Math.max(1, 1.72 * b / a)) * 180 / Math.PI; scene.setCamera({ eye: EYE, target: AIM, fov, near: 0.5, far: 160 }); const s = Math.min(devicePixelRatio || 1, 2); canvas.width = Math.round(a * s); canvas.height = Math.round(b * s); },
        /** @param {number[]} album the places that are lit @param {number[]} news those lit since the last climb began */
        show(album, news) {
            lit = new Set(album); fresh = new Set(news);
            for (const n of standing) scene.destroyNode(n);
            standing = [];
            built.forEach((mesh, style) => {
                const mine = spots.filter((o) => o.style === style), on = mine.filter((o) => lit.has(spots.indexOf(o))), off = mine.filter((o) => !lit.has(spots.indexOf(o)));
                const put = (list, tint, scale) => rows(list.map((o) => [matrix(...o.at, o.yaw, o.size * scale), tint]));
                if (off.length) standing.push(scene.createInstancedMesh({ mesh, instances: put(off, [0.16, 0.18, 0.24, 0], 0.62), roughness: 0.95, vertexColorTint: true }));
                if (!on.length) return;
                standing.push(shining(scene.createInstancedMesh({ mesh, instances: put(on, [1, 1, 1, 0], 1), roughness: 0.8 }), 1, false));
                standing.push(shining(scene.createInstancedMesh({ mesh: light, instances: rows(on.map((o, i) => [matrix(...o.at, o.yaw, o.size), [1, 0.62, 0.24, i / 40]])), castsShadow: false }), 4.2, true));
            });
            const share = (k) => [...lit].filter((i) => spots[i].style === k).length / (k < 4 ? 28 : 45);
            lamps.forEach((l, k) => { l.intensity = 70 * Math.sqrt(share(k)); });
            const used = [0, 0, 0, 0];
            folk = [...lit].flatMap((i) => { const o = spots[i]; return (o.kinds.length > 1 ? o.kinds : Array(o.numbers.length > 5 ? 2 : 1).fill(o.kinds[0])).map((k, j, all) => ({ k, slot: used[k]++, o, j, turn: 0, wait: (i * 0.618 + j * 0.37) % 1, away: all.length > 1 ? (j - (all.length - 1) / 2) * 0.5 : 0.34, joy: fresh.has(i) })).filter((b) => b.slot < MANY); });
            herds.forEach((nodes, k) => { for (let n = used[k]; n < MANY; n++) for (const e of nodes) e.setInstanceTransform(n, NONE); });
        },
        draw(dt) {
            clock += dt;
            for (const b of folk) {
                // They stroll before their hut, stand a while, and look about; who has just come cannot stand still.
                const t = clock * 0.16 + b.wait * 9, go = Math.sin(t * 2) * Math.cos(t * 0.7 + b.j), walk = clamp(Math.abs(Math.cos(t * 2)) * 1.6 - 0.8), [x0, , z0] = b.o.at, x = x0 + b.away + go * 0.22, z = z0 + 0.6 + 0.12 * Math.sin(t * 1.3 + b.j * 2), hop = Math.abs(Math.sin(clock * (b.joy ? 6 : 8) + b.wait * 20)) * (b.joy ? 0.34 : 0.1 * walk), s = 0.54;
                const m = matrix(x, ground(x, z) + hop, z, 0.5 * Math.cos(t * 2) * walk + 0.2 * Math.sin(clock * 0.6 + b.wait * 30), s, s * (1 + 0.03 * Math.sin(clock * 2 + b.wait * 6)), s);
                for (const n of herds[b.k]) n.setInstanceTransform(b.slot, m);
            }
        },
        /** Where something of the island is on the screen. */
        onScreen(x, y, z) { const p = [x - EYE[0], y - EYE[1], z - EYE[2]], d = (a) => a[0] * p[0] + a[1] * p[1] + a[2] * p[2], k = high / 2 / Math.tan(fov * Math.PI / 360) / d(F.f); return [wide / 2 + p[0] * k, high / 2 - d(F.u) * k, k]; },
        /** The hut under a point of the screen, or -1. */
        at(px, py) { let best = -1, least = 1; spots.forEach((o, i) => { const [x, y, k] = this.onScreen(o.at[0], o.at[1] + 0.35, o.at[2]), far = Math.hypot(px - x, py - y) / (k * 0.62); if (far < least) { least = far; best = i; } }); return best; },
        /** At the foot of a hill, or before the village. */
        over(k) { return k < 4 ? this.onScreen(hillAt(k), 0, -0.3) : this.onScreen(0, 0, 7.7); },
        of: (i) => spots[i],
    };
}
