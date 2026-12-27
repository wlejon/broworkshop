// keeper.js — a hundred keepers, each a great head and two hands of stone, grown from
// the number of its floor and marked by its habits.
import { ball, block, blend, carve, clamp, ease, egg, limb, melt, mix, noise, rough, shape } from '/lib/together/forms.js';

function dice(seed) { let s = seed * 2654435761 >>> 0; return () => { s = s + 0x6d2b79f5 >>> 0; let t = Math.imul(s ^ s >>> 15, s | 1); t ^= t + Math.imul(t ^ t >>> 7, t | 61); return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
const STONES = [[[0.17, 0.19, 0.2], [0.4, 0.42, 0.4]], [[0.2, 0.14, 0.11], [0.48, 0.34, 0.25]], [[0.08, 0.16, 0.16], [0.2, 0.42, 0.38]], [[0.3, 0.28, 0.23], [0.66, 0.61, 0.5]], [[0.07, 0.07, 0.1], [0.22, 0.22, 0.3]], [[0.2, 0.1, 0.13], [0.45, 0.24, 0.27]]];
// Its fire has the colour of the kind it fears; one that fears embers burns warm.
const FEARED = [0, 1, 2, 4];
const FIRES = [[1, 0.45, 0.12], [0.35, 0.9, 1], [0.7, 1, 0.3], [1, 0.25, 0.3], [0.8, 0.45, 1], [1, 0.8, 0.35]];

/** What makes one keeper look unlike another. */
export function traits(floor, habits, great, fears = 0) {
    const r = dice(floor * 31 + 7), pick = (n) => Math.floor(r() * n), has = (h) => habits.includes(h);
    return {
        great, stone: STONES[pick(6)], fire: FIRES[fears ? FEARED[fears] : [0, 3, 5][pick(6) % 3]], wide: mix(1.95, 2.75, r()), tall: mix(1.45, 2.05, r()), jaw: mix(0.75, 1.25, r()), square: r(),
        eyes: has('twin') || has('swarm') ? 4 : has('learn') && !great ? 1 : r() < 0.2 ? 6 : 2, eyeAt: mix(0.2, 0.5, r()), eyeApart: mix(0.4, 0.56, r()), eyeSize: mix(0.25, 0.36, r()),
        horns: has('pound') || has('rage') ? 1 + pick(2) : pick(3), hornOut: mix(0.4, 1.5, r()), hornUp: mix(0.7, 1.9, r()), hornCurl: mix(-0.9, 0.9, r()),
        plates: has('shell') || r() < 0.25, beak: has('snatch') || r() < 0.2, mouth: pick(3), teeth: has('gaps') || has('crowd') || r() < 0.3, crown: great, moss: mix(0.1, 0.8, r()), seam: mix(1.1, 2, r()), odd: r() * 50, pupil: pick(3),
    };
}

/** Its head, about 5 high from the water up, looking to +z; `eyes` shines apart from it. */
export function makeHead(k) {
    const { wide: W, tall: T } = k, face = W * 0.66, eyes = [];
    const rows = k.eyes === 1 ? [[0, k.eyeAt, k.eyeSize * 1.8]] : k.eyes === 2 ? [[k.eyeApart * W, k.eyeAt, k.eyeSize * 1.25]] : k.eyes === 4 ? [[k.eyeApart * W, k.eyeAt + 0.18, k.eyeSize], [k.eyeApart * W * 0.52, k.eyeAt - 0.22, k.eyeSize * 0.75]]
        : [[k.eyeApart * W * 1.15, k.eyeAt + 0.3, k.eyeSize * 0.7], [k.eyeApart * W * 0.75, k.eyeAt, k.eyeSize * 0.8], [k.eyeApart * W * 0.35, k.eyeAt - 0.28, k.eyeSize * 0.6]];
    const mid = 2.2, zAt = (x, y) => face * Math.sqrt(Math.max(0.08, 1 - (x / (W * 1.08)) ** 2 - ((y - mid) / (T * 1.12)) ** 2));
    for (const [x, y, r] of rows) eyes.push([x, mid + y, zAt(x, mid + y) + 0.02, r]);
    const seam = (x, y, z) => Math.abs(noise(x * k.seam + k.odd, y * k.seam, z * k.seam) + 0.22 * noise(x * k.seam * 2.3, y * k.seam * 2.3 + k.odd, z * k.seam * 2.3));
    const f = (x, y, z) => {
        const s = Math.abs(x);
        let d = mix(egg(x, y, z, [0, mid, 0], [W, T, face]), block(x, y, z, [0, mid, 0], [W * 0.9, T * 0.9, face * 0.92], 0.5), 0.25 + k.square * 0.65);
        d = melt(d, egg(x, y, z, [0, mid - T * 0.55, face * 0.32], [W * 0.62 * k.jaw, T * 0.36, face * 0.62]), 0.35);
        d = melt(d, egg(x, y, z, [0, -0.7, -0.5], [W * 1.55, 1.5, 1.6]), 0.5);
        // A brow over the eyes, a nose or a beak under them.
        const by = mid + k.eyeAt + 0.42, bz = zAt(W * 0.35, by);
        d = melt(d, limb(s, y, z, [0.05, by - 0.12, bz + 0.12], [W * 0.82, by + 0.2, bz * 0.62], 0.2, 0.13), 0.16);
        const ny = mid + k.eyeAt - 0.35, nz = zAt(0, ny);
        d = melt(d, k.beak ? limb(x, y, z, [0, ny + 0.2, nz], [0, ny - 0.75, nz + 0.72], 0.34, 0.03) : limb(x, y, z, [0, ny + 0.45, nz], [0, ny - 0.3, nz + 0.16], 0.12, 0.23), 0.14);
        for (const [ex, ey, ez, r] of eyes) d = carve(d, egg(ex ? s : x, y, z, [ex, ey, ez + 0.06], [r * 1.35, r * 1.05, r * 1.25]), 0.07);
        if (!k.beak) {
            const my = mid - T * 0.5, mw = W * 0.6, curve = k.mouth === 0 ? 0.12 : k.mouth === 1 ? -0.14 : 0, mz = zAt(0, my) + 0.32;
            d = carve(d, block(x, y - curve * (s / mw) ** 2, z, [0, my, mz], [mw, k.teeth ? 0.27 : 0.15, 0.6], 0.06), 0.05);
            if (k.teeth) d = Math.min(d, Math.max(block(((x + 9) % 0.34) - 0.17, y - curve * (s / mw) ** 2, z, [0, my, mz - 0.32], [0.12, 0.22, 0.12], 0.05), s - mw));
        }
        const hx = W * 0.62, hy = mid + T * 0.72;
        for (let i = 0; i < k.horns; i++) {
            const o = i * 0.55, a = [hx - o * 0.75, hy + o * 0.3, -0.1], b = [hx + k.hornOut * 0.6 - o, hy + k.hornUp * 0.55, -0.15 + k.hornCurl * 0.3], c = [hx + k.hornOut * (0.75 + 0.3 * k.hornCurl) - o, hy + k.hornUp * 1.05, k.hornCurl * 0.8];
            d = melt(d, limb(s, y, z, a, b, 0.3 - 0.07 * i, 0.19 - 0.04 * i), 0.14);
            d = melt(d, limb(s, y, z, b, c, 0.19 - 0.04 * i, 0.03), 0.05);
        }
        if (k.plates) for (let i = 0; i < 3; i++) d = melt(d, Math.max(egg(x, y, z, [0, mid - 0.1 + i * 0.62, -0.18 * i - 0.1], [W * (1.16 - i * 0.13), T * 0.55, face * (1.06 - i * 0.1)]), -(y - (mid + 0.62 + i * 0.5)) + 0.02 * Math.sin(x * 6)), 0.05);
        if (k.crown) for (let i = -3; i <= 3; i++) { const a = i * 0.36, cx = Math.sin(a) * W * 0.95, h = 0.9 - Math.abs(i) * 0.13 + (i % 2 ? 0 : 0.35); d = melt(d, limb(x, y, z, [cx, mid + T * 0.8 * Math.cos(a * 0.8), 0.1], [cx * 1.22, mid + T * 0.86 * Math.cos(a * 0.8) + h, 0], 0.16, 0.025), 0.07); }
        return d;
    };
    const top = mid + T + (k.horns ? k.hornUp * 1.1 : 0.2) + (k.crown ? 1 : 0), out = W * 1.6 + Math.max(0, k.horns ? k.hornOut * 0.6 : 0);
    const body = shape(f, { relief: (x, y, z) => 0.09 * ease(0.07, 0, seam(x, y, z)) + 0.1 * rough(x * 2.4 + k.odd, y * 2.4, z * 2.4) + 0.012 * noise(x * 13, y * 13, z * 13), from: [-out, -1, -2.1], to: [out, top + 0.3, face + 1.3], cell: 0.062, paint: ([x, y, z], n) => {
        const g = clamp(0.5 + 0.6 * rough(x * 1.7 + 3, y * 1.7, z * 1.7 + k.odd) + 0.12 * noise(x * 15, y * 15, z * 15));
        let c = blend(k.stone[0], k.stone[1], g);
        c = blend(c, [0.02, 0.035, 0.035], ease(1.5, -0.3, y + 0.5 * noise(x, 3, z)) * 0.85);
        const moss = ease(0.35, 0.8, n[1] + 0.35 * rough(x * 3, y * 3, z * 3)) * k.moss;
        c = blend(c, blend([0.07, 0.15, 0.04], [0.26, 0.38, 0.1], g), moss);
        // Its fire shows in the deepest seams, and round its eyes.
        const deep = ease(0.07, 0.01, seam(x, y, z)) * ease(0.25, 0.6, noise(x * 0.8 + k.odd, y * 0.8, z * 0.8) + 0.3);
        let near = 0;
        for (const [ex, ey, ez, r] of eyes) near = Math.max(near, ease(r * 2.1, r * 0.9, Math.hypot((ex ? Math.abs(x) : x) - ex, y - ey, z - ez)));
        return blend(c, k.fire.map((v) => 1 + v * 2.2), Math.max(deep, near * 0.35));
    } });
    const light = shape((x, y, z) => { let d = 9; for (const [ex, ey, ez, r] of eyes) d = Math.min(d, ball(ex ? Math.abs(x) : x, y, z, [ex, ey, ez - r * 0.42], r * 0.78)); return d; }, { from: [-W * 1.3, 1, 0], to: [W * 1.3, mid + 1.7, face + 0.6], cell: 0.042, paint: ([x, y]) => {
        let best = 9, r0 = 1, cx = 0, cy = 0; for (const [ex, ey, , r] of eyes) { const d = Math.hypot((ex ? Math.abs(x) : x) - ex, y - ey); if (d < best) { best = d; r0 = r; cx = ex ? Math.sign(x) * ex : 0; cy = ey; } }
        // A pupil, looking down at whoever is on the stair.
        const px = (x - cx * 0.985) / r0, py = (y - cy + r0 * 0.12) / r0, slit = k.pupil === 0 ? Math.hypot(px * 3.4, py * 1.25) : k.pupil === 1 ? Math.hypot(px * 1.3, py * 3.2) : Math.hypot(px * 2, py * 2);
        return blend([0.004, 0.004, 0.004], blend(k.fire.map((v) => 0.35 + v * 0.75), k.fire.map((v) => v * 0.7), ease(0.2, 0.85, best / r0)), ease(0.62, 0.8, slit));
    } });
    return { body, light, eyes, top };
}

/** A hand, palm down on y = 0, its fingers to +z, about 2.4 long; `side` 1 the one on the right of the picture, -1 the left. */
export function makeHand(k, side) {
    const n = 3 + (k.odd > 25 ? 1 : 0), fingers = Array.from({ length: n }, (_, i) => { const x = (i - (n - 1) / 2) * 0.46; return [x, 1 - 0.13 * Math.abs(i - (n - 1) / 2)]; });
    const f = (x, y, z) => {
        let d = melt(block(x, y, z, [0, 0.42, 0], [0.78, 0.3, 0.72], 0.24), limb(x, y, z, [0, 0.55, -0.5], [0.1, 1.5, -2.4], 0.46, 0.7), 0.3);
        for (const [fx, l] of fingers) { d = melt(d, limb(x, y, z, [fx, 0.5, 0.5], [fx * 1.12, 0.66, 0.5 + 0.7 * l], 0.24, 0.22), 0.09); d = melt(d, limb(x, y, z, [fx * 1.12, 0.66, 0.5 + 0.7 * l], [fx * 1.2, 0.14, 0.5 + 1.35 * l], 0.225, 0.13), 0.06); }
        d = melt(d, limb(x, y, z, [-0.62, 0.42, 0.1], [-1.22, 0.36, 0.62], 0.25, 0.2), 0.12);
        return melt(d, limb(x, y, z, [-1.22, 0.36, 0.62], [-1.1, 0.13, 1.1], 0.2, 0.11), 0.05);
    };
    return shape((x, y, z) => f(x * side, y, z), { relief: (x, y, z) => 0.035 * rough(x * 3 + k.odd, y * 3, z * 3) + 0.01 * noise(x * 13, y * 13, z * 13), from: [-1.6, -0.1, -3.3], to: [1.6, 2.4, 2.2], cell: 0.05, paint: ([x, y, z], nn) => {
        const g = clamp(0.5 + 0.6 * rough(x * 2 + 1, y * 2, z * 2 + k.odd) + 0.12 * noise(x * 15, y * 15, z * 15));
        return blend(blend(k.stone[0], k.stone[1], g * 0.7).map((v) => v * 0.62), [0.16, 0.26, 0.07], ease(0.5, 0.9, nn[1] + 0.3 * rough(x * 3, y * 3, z * 3)) * k.moss * 0.8);
    } });
}
