// garden.js — what grows where on the reef: places by chance over its rock,
// each given to the kinds that like its light, its slope and its depth, the
// larger first, and none on top of another.
import { hook } from "/lib/nature/build.js";
import { noise, random, smooth } from "/lib/nature/noise.js";
import { clam } from "/app/clam.js";
import { barrel, boulder, bush, fan, fingers, plates, staghorn, table, tentacles, tubes, urchin } from "/app/corals.js";

const mix = (a, b, t) => a.map((v, i) => v + (b[i] - v) * t);

/**
 * Each kind: shape(seed, level); `made`, how many shapes of it; size, the
 * least and most scale; room, how broad it is at scale 1 (m, its half); tries,
 * how many places are tried; likes(site), 0 to 1, how it takes to one ({ p, n,
 * open, up (the normal's), high (over the sand), deep, zone (0 to 1 slowly
 * over the reef), drift (the same, another)}); stands, how far it turns from
 * the rock's normal to straight up; hues; look (coral.bk's), or `hook`, the skin it has of its
 * own; reach, the levels'.
 */
const KINDS = {
    // (Few, and what lives in them needs them: they have their choice before the larger.)
    anemone: { shape: (s, l) => tentacles(s, l), made: 3, size: [1.1, 2.1], room: 0.2, tries: 60, stands: 0.35, reach: [4, 10, 45], likes: (s) => 0.6 * smooth(0, 0.5, s.up) * smooth(0.4, 0.6, s.open),
        hues: [[0.34, 0.22, 0.11], [0.33, 0.17, 0.24], [0.25, 0.25, 0.12]], look: { tipped: 0.8, gives: 0.07, glow: 0.85, tips: [[0.46, 0.16, 0.3], [0.3, 0.16, 0.42], [0.5, 0.3, 0.22]] } },
    clam: { shape: clam, hook: 'clam', made: 3, size: [0.55, 1.3], room: 0.26, tries: 70, stands: 0.6, reach: [4, 11, 60], likes: (s) => 0.6 * smooth(0.35, 0.75, s.up) * smooth(0.5, 0.7, s.open) * smooth(6.2, 5.0, s.deep),
        hues: [[0.05, 0.26, 0.62], [0.04, 0.42, 0.46], [0.30, 0.14, 0.60], [0.42, 0.34, 0.08], [0.06, 0.40, 0.20]], look: {} },
    table: { shape: table, made: 4, size: [0.8, 2.1], room: 0.55, tries: 5200, stands: 0.85, reach: [5, 13, 90], likes: (s) => smooth(0.35, 0.8, s.up) * smooth(0.5, 0.8, s.open) * smooth(0.35, 0.65, s.zone) * smooth(2.0, 3.4, s.high),
        hues: [[0.33, 0.21, 0.10], [0.28, 0.25, 0.11], [0.36, 0.18, 0.16], [0.20, 0.20, 0.34]], look: { cup: 0.006, tipped: 0.75, foots: 0.7 } },
    boulder: { shape: (s, l) => boulder(s, l, 0), made: 4, size: [0.45, 2], room: 0.3, tries: 1500, stands: 0.35, reach: [5, 14, 90], likes: (s) => 0.5 * smooth(-0.1, 0.5, s.up) * smooth(0.35, 0.6, s.open),
        hues: [[0.36, 0.22, 0.09], [0.26, 0.21, 0.08], [0.36, 0.15, 0.09], [0.33, 0.23, 0.16]], look: { maze: 0.011, foots: 0.15 } },
    lumps: { shape: (s, l) => boulder(s, l, 1), made: 4, size: [0.45, 2], room: 0.31, tries: 1500, stands: 0.4, reach: [5, 14, 90], likes: (s) => 0.5 * smooth(0, 0.6, s.up) * smooth(0.35, 0.6, s.open) * smooth(0.7, 0.4, s.zone),
        hues: [[0.42, 0.26, 0.11], [0.35, 0.18, 0.33], [0.34, 0.23, 0.11], [0.48, 0.25, 0.18]], look: { cup: 0.0042, tipped: 0.35, foots: 0.25 } },
    barrel: { shape: barrel, made: 2, size: [0.7, 1.7], room: 0.3, tries: 500, stands: 0.9, reach: [5, 14, 90], likes: (s) => 0.5 * smooth(0.2, 0.6, s.up) * smooth(5.2, 6.6, s.deep),
        hues: [[0.36, 0.17, 0.12], [0.33, 0.20, 0.17]], look: { cup: 0.02, tipped: 0.3, foots: 0.2 } },
    plates: { shape: plates, made: 4, size: [0.8, 2.1], room: 0.36, tries: 4600, stands: 0.55, reach: [5, 13, 80], likes: (s) => smooth(0.85, 0.35, s.up) * smooth(-0.35, 0.1, s.up) * smooth(0.35, 0.6, s.open) * smooth(0.5, 0.72, s.drift),
        hues: [[0.35, 0.19, 0.11], [0.36, 0.25, 0.10], [0.42, 0.15, 0.13], [0.30, 0.18, 0.26]], look: { cup: 0.009, tipped: 0.85, foots: 0.3 } },
    staghorn: { shape: staghorn, made: 5, size: [0.6, 1.25], room: 0.21, tries: 12000, stands: 0.7, reach: [3.2, 9, 60], likes: (s) => smooth(0.25, 0.7, s.up) * smooth(0.45, 0.7, s.open) * smooth(0.5, 0.68, s.drift + 0.25 * (s.zone - 0.5)),
        hues: [[0.32, 0.25, 0.12], [0.20, 0.24, 0.40], [0.36, 0.30, 0.20], [0.27, 0.18, 0.34]], look: { cup: 0.0048, tipped: 1, foots: 0.6 } },
    fan: { shape: fan, made: 4, size: [0.8, 1.9], room: 0.4, tries: 2600, stands: 0.25, across: true, reach: [4, 10, 60], likes: (s) => 0.8 * smooth(0.55, 0.1, s.up) * smooth(-0.6, -0.1, s.up) * smooth(1, 2, s.high) * smooth(0.3, 0.5, s.open),
        hues: [[0.36, 0.10, 0.28], [0.46, 0.13, 0.07], [0.42, 0.29, 0.08], [0.40, 0.08, 0.12]], look: { cup: 0.004, tipped: 0.5, gives: 0.11 } },
    fingers: { shape: fingers, made: 4, size: [0.7, 1.6], room: 0.25, tries: 7000, stands: 0.5, reach: [3.6, 10, 60], likes: (s) => 0.7 * smooth(0.1, 0.6, s.up) * smooth(0.4, 0.65, s.open),
        hues: [[0.40, 0.28, 0.11], [0.33, 0.18, 0.34], [0.31, 0.27, 0.11], [0.44, 0.21, 0.18]], look: { cup: 0.0042, tipped: 0.6, foots: 0.5 } },
    bush: { shape: bush, made: 5, size: [0.6, 1.9], room: 0.15, tries: 16000, stands: 0.35, reach: [3.2, 9, 50], likes: (s) => 0.85 * smooth(-0.1, 0.5, s.up) * smooth(0.4, 0.65, s.open),
        hues: [[0.50, 0.13, 0.21], [0.40, 0.25, 0.12], [0.50, 0.21, 0.09], [0.32, 0.27, 0.13], [0.36, 0.14, 0.34]], look: { cup: 0.0042, tipped: 0.9, foots: 0.4 } },
    tuft: { shape: (s, l) => tentacles(s, l, { count: 34, long: 0.06, thick: 0.0021, spread: 1.3, broad: 0.045, bulbs: 0, dome: 0 }), made: 4, size: [0.7, 2], room: 0.055, tries: 15000, stands: 0.3, reach: [2, 5, 20], likes: (s) => 0.8 * smooth(-0.5, 0.2, s.up) * smooth(0.2, 0.5, s.open),
        hues: [[0.16, 0.13, 0.04], [0.24, 0.07, 0.07], [0.12, 0.14, 0.04], [0.27, 0.19, 0.12]], look: { tipped: 0.3, gives: 0.03, glow: 0.4 } },
    sprig: { shape: bush, made: 4, size: [0.22, 0.5], room: 0.15, tries: 15000, stands: 0.2, reach: [1.8, 5, 24], likes: (s) => 0.8 * smooth(-0.3, 0.3, s.up) * smooth(0.3, 0.6, s.open),
        hues: [[0.46, 0.14, 0.22], [0.42, 0.26, 0.10], [0.30, 0.15, 0.32], [0.48, 0.20, 0.08]], look: { tipped: 0.6, foots: 0.3 } },
    tubes: { shape: tubes, made: 4, size: [0.7, 1.5], room: 0.14, tries: 2200, stands: 0.5, reach: [4, 10, 50], likes: (s) => 0.4 * smooth(0.8, 0.3, s.up) * smooth(0.2, 0.45, s.open) * smooth(3.4, 5, s.deep),
        hues: [[0.50, 0.38, 0.06], [0.36, 0.17, 0.36], [0.46, 0.17, 0.08]], look: { cup: 0.011, tipped: 0.4, glow: 0.25 } },
    leather: { shape: (s, l) => tentacles(s, l, { count: 60, long: 0.15, thick: 0.0115, spread: 1.0, broad: 0.12, bulbs: 0 }), made: 3, size: [0.8, 1.9], room: 0.17, tries: 3800, stands: 0.4, reach: [3.4, 9, 45], likes: (s) => 0.5 * smooth(0.1, 0.6, s.up) * smooth(0.4, 0.6, s.open) * smooth(0.55, 0.4, s.drift),
        hues: [[0.36, 0.32, 0.18], [0.30, 0.32, 0.20], [0.40, 0.28, 0.26]], look: { cup: 0.0036, tipped: 0.4, gives: 0.035, glow: 0.3 } },
    urchin: { shape: urchin, made: 2, size: [0.8, 1.4], room: 0.08, tries: 900, stands: 0.1, reach: [3, 8, 24], likes: (s) => 0.4 * smooth(0.65, 0.4, s.open),
        hues: [[0.018, 0.015, 0.022]], look: { tipped: 0, gives: 0.006 } },
};

/** How many times over each kind's tries are made, and the cells (m) what is planted is found by. */
const THICK = 3, CELL = 0.5;

/**
 * Plant `shape` (shape.js's). `net` is surface.js's. Gives { nodes, colonies
 * (each { kind, p, n, size, hue }, for those that live about them) }.
 */
export async function createGarden(scene, shape, { net, field }) {
    const rnd = random(90210), sites = sitesOn(shape, rnd), taken = new Map(), colonies = [], nodes = [];
    const near = (p, r) => {
        const [i, j, k] = p.map((v) => Math.floor(v / CELL)), wide = Math.ceil((r + 0.9) / CELL);
        for (let a = -wide; a <= wide; a++) for (let b = -wide; b <= wide; b++) for (let c = -wide; c <= wide; c++) for (const o of taken.get(`${i + a},${j + b},${k + c}`) ?? []) {
            if (Math.hypot(p[0] - o.p[0], p[1] - o.p[1], p[2] - o.p[2]) < 0.82 * (r + o.r)) return true;
        }
        return false;
    };
    let next = 0;
    for (const [name, kind] of Object.entries(KINDS)) {
        const rows = Array.from({ length: kind.made }, () => []), spheres = Array.from({ length: kind.made }, () => []);
        for (let t = 0; t < THICK * kind.tries; t++) {
            const s = sites[next++ % sites.length];
            if (rnd() >= kind.likes(s)) continue;
            const size = kind.size[0] + (kind.size[1] - kind.size[0]) * rnd() ** 1.8, r = kind.room * size;
            if (near(s.p, r)) continue;
            const id = s.p.map((v) => Math.floor(v / CELL)).join();
            if (!taken.has(id)) taken.set(id, []);
            taken.get(id).push({ p: s.p, r });
            // The same colour grows in drifts, mostly.
            const pick = Math.floor((0.5 + 0.5 * noise(s.p[0] / 4 + kind.made, kind.room * 50, s.p[2] / 4) + 0.35 * (rnd() - 0.5)) * kind.hues.length * 0.999), base = kind.hues[Math.max(0, Math.min(kind.hues.length - 1, pick))];
            const hue = mix(base, kind.hues[Math.floor(rnd() * kind.hues.length)], 0.25 * rnd()).map((v) => v * (0.8 + 0.45 * rnd())), which = Math.floor(rnd() * kind.made);
            rows[which].push(...row(s, kind, size, rnd), ...hue, rnd());
            spheres[which].push(s.p[0] + 0.3 * size * s.n[0], s.p[1] + 0.3 * size * s.n[1], s.p[2] + 0.3 * size * s.n[2], size * Math.max(0.5, 1.7 * kind.room));
            colonies.push({ kind: name, p: s.p, n: s.n, size, hue });
        }
        for (let k = 0; k < kind.made; k++) {
            if (!rows[k].length) continue;
            const lods = [0, 1, 2].map((l) => ({ mesh: kind.shape(k + 1, l), minDistance: l ? kind.reach[l - 1] : 0, maxDistance: kind.reach[l], fade: 0.12, castsShadow: l === 1 }));
            const node = scene.createInstancedMesh({ name: `${name} ${k}`, mesh: lods[0].mesh, lods, instances: new Float32Array(rows[k]), capacity: rows[k].length / 16 });
            const { gives = 0, cup = 0, maze = 0, tipped = 0, glow = 0, foots = 0, tips = [[0, 0, 0]] } = kind.look;
            await hook(node, kind.hook ?? 'coral', kind.hook ? net.uniforms : { ...net.uniforms, gives, cup, maze, tipped, glow, foots, tips: tips[k % tips.length] }, { ...net.textures, field });
            node.hookStill = true;
            node.doubleSided = name === 'fan' || name === 'plates' || name === 'table' || name === 'clam';
            nodes.push(node);
        }
    }
    return { nodes, colonies };
}

/** Where a thing may stand: the rock's surface by chance, evenly, and what each place is like. */
function sitesOn(shape, rnd) {
    const areas = shape.blocks.map((m) => m.triangleAreas().reduce((a, b) => a + b, 0)), all = areas.reduce((a, b) => a + b, 0), list = [], COUNT = 140000;
    shape.blocks.forEach((mesh, b) => {
        const n = Math.round(COUNT * areas[b] / all);
        if (!n) return;
        const got = mesh.sampleSurface(n, 11 + b), { positions: p, normals: m } = got, open = shape.openAt(new Float32Array(p), new Float32Array(m)), floor = shape.sandAt(Float32Array.from({ length: 2 * n }, (_, i) => p[3 * (i >> 1) + (i & 1 ? 2 : 0)]));
        for (let i = 0; i < n; i++) {
            const [x, y, z] = [p[3 * i], p[3 * i + 1], p[3 * i + 2]], high = y - floor[i];
            if (high < 0.12) continue;
            list.push({ p: [x, y, z], n: [m[3 * i], m[3 * i + 1], m[3 * i + 2]], up: m[3 * i + 1], open: open[i], high, deep: -y, zone: 0.5 + 0.5 * noise(x / 6.5, 3.3, z / 6.5), drift: 0.5 + 0.5 * noise(x / 3.1, 7.3, z / 3.1) });
        }
    });
    for (let i = list.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [list[i], list[j]] = [list[j], list[i]]; }
    return list;
}

/** The three rows that stand a thing at a site, turned about its own upright by chance, or (`across`) across the swell. */
function row({ p, n }, { stands, across }, size, rnd) {
    const l0 = Math.hypot(n[0] * (1 - stands), n[1] * (1 - stands) + stands, n[2] * (1 - stands)), y = [n[0] * (1 - stands) / l0, (n[1] * (1 - stands) + stands) / l0, n[2] * (1 - stands) / l0];
    const a = across ? 0.5 * (rnd() - 0.5) + (rnd() < 0.5 ? Math.PI : 0) : rnd() * 2 * Math.PI, f = [Math.sin(a), 0, Math.cos(a)], d = f[0] * y[0] + f[2] * y[2];
    let z = [f[0] - d * y[0], -d * y[1], f[2] - d * y[2]];
    const l = Math.hypot(...z) || 1;
    z = z.map((v) => v / l);
    const x = [y[1] * z[2] - y[2] * z[1], y[2] * z[0] - y[0] * z[2], y[0] * z[1] - y[1] * z[0]], q = p.map((v, i) => v - 0.02 * n[i]);
    return [0, 1, 2].flatMap((i) => [x[i] * size, y[i] * size, z[i] * size, q[i]]);
}
