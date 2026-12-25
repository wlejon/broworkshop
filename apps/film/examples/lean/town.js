// town.js — a small town at 52° north, lit by the sun of a day and an hour.
//
// params: `day` of the year, `hour` by the sun, `round`, how far the eye stands from south
// towards the east, in radians.

import { DECEMBER, clamp01, declination, sunAt } from './sun.js';

const LATITUDE = 52, linear = (hex) => [1, 3, 5].map((i) => (parseInt(hex.slice(i, i + 2), 16) / 255) ** 2.2);

// Numbers that look thrown, and are the same each time.
function thrown(seed) {
    let a = seed;
    return () => {
        a = (a + 0x6d2b79f5) | 0;
        let t = Math.imul(a ^ (a >>> 15), 1 | a);
        t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
}

/** A roof one wide, one deep and one high, its ridge along x, standing on y = 0. */
function roof() {
    const A = [-0.5, 0, 0.5], B = [0.5, 0, 0.5], C = [0.5, 0, -0.5], D = [-0.5, 0, -0.5], E = [-0.5, 1, 0], F = [0.5, 1, 0];
    const positions = [], normals = [], indices = [];
    const face = (...points) => {
        const [p, q, r] = points, u = q.map((v, i) => v - p[i]), v = r.map((x, i) => x - p[i]);
        const n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]], l = Math.hypot(...n), first = positions.length / 3;
        for (const point of points) { positions.push(...point); normals.push(...n.map((x) => x / l)); }
        for (let i = 2; i < points.length; i++) indices.push(first, first + i - 1, first + i);
    };
    // Each the way round that has it face outward.
    face(A, B, F, E);
    face(C, D, E, F);
    face(D, A, E);
    face(B, C, F);
    face(D, C, B, A);
    return { positions: new Float32Array(positions), normals: new Float32Array(normals), indices: new Uint32Array(indices) };
}

class Rows {
    constructor() { this.data = []; }
    /** A thing of a size at a place, turned about the upright. */
    add([x, y, z], [w, h, d], turn, [r, g, b]) {
        const c = Math.cos(turn), s = Math.sin(turn);
        this.data.push(c * w, 0, s * d, x, 0, h, 0, y, -s * w, 0, c * d, z, r, g, b, 1);
    }
    get rows() { return new Float32Array(this.data); }
}

const WALLS = ['#cdb88f', '#c89f6c', '#b9b3a4', '#b98462', '#9fb0b3'].map(linear), TILES = ['#8c3b25', '#743324', '#424a57', '#9a4c30'].map(linear), LEAVES = ['#3d5a2c', '#4a6a34', '#5b6f36'].map(linear);

function build(scene) {
    const some = thrown(23), pick = (list) => list[Math.floor(some() * list.length)], walls = new Rows(), roofs = new Rows(), panes = new Rows(), trunks = new Rows(), crowns = new Rows();
    const tree = (x, z, k) => {
        trunks.add([x, 0.22 * k, z], [0.07, 0.45 * k, 0.07], 0, linear('#5b4636'));
        crowns.add([x, 0.75 * k, z], [0.42 * k, 0.5 * k, 0.42 * k], some() * 3, pick(LEAVES));
    };
    for (let i = -5; i <= 5; i++) for (let j = -5; j <= 5; j++) {
        const x = i * 2.5 + (some() - 0.5) * 0.3, z = j * 2.5 + (some() - 0.5) * 0.3;
        // The square in the middle, and the church beside it.
        if (Math.abs(i) <= 1 && Math.abs(j) <= 1) {
            if (i === -1 && j === -1) {
                walls.add([x, 0.75, z], [1.9, 1.5, 1.1], 0, WALLS[2]);
                roofs.add([x, 1.5, z], [2, 0.95, 1.25], 0, TILES[2]);
                walls.add([x + 1.35, 1.7, z], [0.85, 3.4, 0.85], 0, WALLS[2]);
                roofs.add([x + 1.35, 3.4, z], [0.95, 1.7, 0.95], 0, TILES[2]);
                for (const y of [1.1, 2.5]) panes.add([x + 1.35, y, z + 0.43], [0.2, 0.42, 0.02], 0, [1, 1, 1]);
            } else if (i || j) { if (some() < 0.6) tree(x, z, 0.9 + some() * 0.4); }
            continue;
        }
        if (some() < 0.13) { tree(x, z, 1 + some() * 0.5); tree(x + 0.8, z + 0.5, 0.8 + some() * 0.4); continue; }
        const w = 1.25 + some() * 0.55, d = 1 + some() * 0.35, h = 1 + Math.floor(some() * 4) * 0.42, turn = (some() < 0.5 ? 0 : Math.PI / 2) + (some() - 0.5) * 0.1;
        const c = Math.cos(turn), s = Math.sin(turn), out = (u, v) => [x + c * u + s * v, z - s * u + c * v];
        walls.add([x, h / 2, z], [w, h, d], turn, pick(WALLS));
        roofs.add([x, h, z], [w * 1.08, 0.5 + some() * 0.25, d * 1.14], turn, pick(TILES));
        for (const side of [-1, 1]) for (let y = 0.42; y < h - 0.1; y += 0.42) for (const u of [-0.3, 0, 0.3]) {
            if (some() < 0.25) continue;
            const [px, pz] = out(u * w, side * (d / 2 + 0.005));
            panes.add([px, y, pz], [0.14, 0.2, 0.02], turn, [1, 1, 1]);
        }
    }
    const box = Mesh.box(0.5, 0.5, 0.5), many = (mesh, rows, more = {}) => scene.createInstancedMesh({ mesh, instances: rows.rows, roughness: 0.85, castsShadow: true, ...more });
    many(box, walls);
    many(roof(), roofs);
    many(box, trunks);
    many(Mesh.sphere(1, 20, 14), crowns, { roughness: 0.95 });
    // The ground, and fields as far as the haze lets one see.
    scene.createMesh({ mesh: Mesh.disc(320, 96), color: '#8b9165', roughness: 0.95 });
    return many(box, panes, { color: '#1d2733', roughness: 0.25, emissive: 0, emissiveColor: '#ffb45c', castsShadow: false });
}

const between = (a, b, u) => a.map((v, i) => v + (b[i] - v) * u), WIDE = 16, HIGH = 256;

/**
 * The whole sky with the sun `up` (the sine of its height), as a panorama and its colour at the horizon: pale or warm
 * there, bluer and darker above. What is higher than one sees only gives light, `light` times as much as at noon.
 */
function skyOf(up, light) {
    const day = clamp01((up + 0.16) / 0.3), high = clamp01(up / 0.3);
    const horizon = between([0.004, 0.007, 0.018], between([0.75, 0.5, 0.36], [0.62, 0.8, 1.05], high), day), above = between([0.002, 0.004, 0.012], between([0.1, 0.13, 0.27], [0.2, 0.4, 0.95], high), day);
    const pixels = new Float32Array(WIDE * HIGH * 3);
    for (let j = 0; j < HIGH; j++) {
        const degrees = 90 - (j + 0.5) / HIGH * 180, colour = degrees < 0 ? (degrees > -14 ? horizon : [0.16 * light, 0.16 * light, 0.17 * light])
            : between(between(horizon, above, 1 - Math.exp(-degrees / 4)), [0.3 * light, 0.44 * light, 0.75 * light], clamp01((degrees - 14) / 12));
        for (let i = 0; i < WIDE; i++) pixels.set(colour, (j * WIDE + i) * 3);
    }
    return { horizon, panorama: { pixels, width: WIDE, height: HIGH } };
}

export function create(scene, { width, height }) {
    scene.setTemporalAA(false);
    scene.setMSAA(4);
    scene.setBounce(false);
    scene.setToneMap({ mode: 'agx' });
    scene.setBloom({ threshold: 1.4, intensity: 0.18, radius: 1 });
    const panes = build(scene), sun = scene.createLight({ type: 'directional', direction: [0, -1, 0], color: [1, 1, 1], intensity: 0, castsShadow: true, shadowDistance: 48 });

    const seek = (t, { params: { day = DECEMBER, hour = 12, round = 0 } }) => {
        const at = sunAt(LATITUDE, declination(day), hour), up = at[1], shines = clamp01((up + 0.02) / 0.1), day01 = clamp01((up + 0.16) / 0.3);
        // Red while it is low, for all the air it comes through, and soon nearly white. North is away from the eye.
        const white = clamp01(up / 0.5);
        sun.color = [1, 0.46 + 0.46 * white, 0.16 + 0.66 * white];
        sun.intensity = 5.4 * shines;
        // One just under the horizon would shine from beneath the ground.
        const level = Math.max(0.02, up);
        sun.direction = [-at[0], -level, -at[2]];
        // Little light from the sky while the sun is low, so that a long shadow is dark, and more of it by day.
        const { panorama, horizon } = skyOf(up, 0.05 + 0.23 * day01 + 0.5 * white);
        scene.setEnvironment({ panorama, intensity: 1, background: true });
        // The haze is the sky's colour where it meets the fields.
        scene.setFog({ mode: 'linear', color: horizon, start: 30, end: 150 });
        // Lamps are lit while it is dark.
        panes.setMaterial({ emissive: 3.2 * (1 - clamp01((up + 0.02) / 0.16)) });
        const far = 22;
        scene.setCamera({ fov: 30, position: [Math.sin(round) * far, 9, Math.cos(round) * far], target: [0, 4.2, 0], near: 0.5, far: 500, aspect: width / height });
    };
    return { seek };
}
