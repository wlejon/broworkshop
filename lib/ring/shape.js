// shape.js — round things as their drawing: half a section, from the lip to the axis, and what they are made of.
//
//   import { bell, disc, bowl, glass, METALS } from '/lib/ring/shape.js';
//   const b = bell({ wide: 1.2 });                      // a church bell 1.2 m across the mouth
//   b.weight;                                           // kg
//   turned([[r, z, thick], ...], 'bronze');             // a drawing of your own: the outside, and how thick below it
//
// Lengths are m. The axis is z, up. A shape is a strip of stations from the lip to the axis or to another edge, each
// [outer r, outer z, inner r, inner z], with a smooth curve through them.

/** `E` N/m2, `nu`, `rho` kg/m3, and `loss`: the part of a vibration's energy that the metal itself keeps, per radian. */
export const METALS = {
    'bell metal': { E: 99e9, nu: 0.34, rho: 8600, loss: 9e-5 },
    bronze: { E: 105e9, nu: 0.34, rho: 8800, loss: 3e-4 },
    brass: { E: 103e9, nu: 0.34, rho: 8500, loss: 4e-4 },
    steel: { E: 206e9, nu: 0.29, rho: 7850, loss: 2.5e-4 },
    iron: { E: 110e9, nu: 0.26, rho: 7200, loss: 1.5e-3 },
    silver: { E: 80e9, nu: 0.37, rho: 10400, loss: 3e-4 },
    aluminium: { E: 70e9, nu: 0.33, rho: 2700, loss: 2e-4 },
    glass: { E: 70e9, nu: 0.22, rho: 2500, loss: 9e-4 },
    crystal: { E: 60e9, nu: 0.22, rho: 3000, loss: 4e-4 },
    porcelain: { E: 70e9, nu: 0.2, rho: 2400, loss: 2e-3 },
};
export const metal = (m) => {
    if (typeof m === 'object') return m;
    if (!METALS[m]) throw new Error(`no metal '${m}': ${Object.keys(METALS).join(', ')}`);
    return METALS[m];
};

/** A shape by its stations. `held(r, z)` true where it cannot move; without it the thing hangs free. */
export function shape(stations, made = 'bronze', { held = null, name = '' } = {}) {
    if (stations.length < 3) throw new Error('a shape needs three stations or more');
    const s = {
        stations, metal: metal(made), held, name,
        /** The same shape, `k` times as large. */
        scaled: (k) => shape(stations.map((p) => p.map((v) => v * k)), made, { held: held && ((r, z) => held(r / k, z / k)), name }),
        /** With other stations. */
        with: (next) => shape(next, made, { held, name }),
    };
    s.wide = 2 * Math.max(...stations.map((p) => Math.max(p[0], p[2])));
    s.weight = weigh(s);
    return s;
}

/** By the outside and the thickness square to it: rows of [r, z, thick], from the lip to the axis. */
export function turned(rows, made, options) {
    const at = rows.map((p, i) => {
        const a = rows[Math.max(0, i - 1)], b = rows[Math.min(rows.length - 1, i + 1)], dr = b[0] - a[0], dz = b[1] - a[1], l = Math.hypot(dr, dz) || 1;
        // Lip to axis goes up and in: the inside is to the left of that way.
        const last = i === rows.length - 1 && p[0] === 0;
        return last ? [0, p[1], 0, p[1] - p[2]] : [p[0], p[1], Math.max(0, p[0] - dz / l * p[2]), p[1] + dr / l * p[2]];
    });
    return shape(at, made, options);
}

// A bell of the west, a metre wide at its lowest station. No drawing of one was copied: `founded` (tune.js) was given a plain
// cup and five wishes, hum, prime, tierce, quint and nominal as 1 : 2 : 2.4 : 3 : 4, and drew the waist, the flare and the
// thick rim where the clapper strikes.
const BELL = [
    [0.5029, 0.0000, 0.4826, -0.0037], [0.5049, 0.0221, 0.4536, 0.0034], [0.4887, 0.0552, 0.4180, 0.0164], [0.4511, 0.0953, 0.3880, 0.0603], [0.4014, 0.1455, 0.3535, 0.1223],
    [0.3502, 0.2258, 0.3133, 0.2106], [0.3191, 0.3261, 0.2880, 0.3158], [0.3064, 0.4264, 0.2777, 0.4191], [0.2986, 0.5268, 0.2702, 0.5211], [0.2901, 0.6121, 0.2600, 0.6062],
    [0.2793, 0.6773, 0.2462, 0.6652], [0.2539, 0.7274, 0.2248, 0.6987], [0.2026, 0.7596, 0.1897, 0.7192], [0.1082, 0.7746, 0.1043, 0.7332], [0, 0.7776, 0, 0.7360],
];
/** A church bell, `wide` m across the mouth. */
export const bell = ({ wide = 1, of = 'bell metal' } = {}) => shape(BELL.map((p) => p.map((v) => v * wide / 1.0098)), of, { name: 'bell' });

/** A flat round plate: a gong without a rim, a cymbal without a cup. */
export const disc = ({ wide = 0.5, thick = 0.003, of = 'bronze' } = {}) =>
    turned(Array.from({ length: 9 }, (_, i) => [wide / 2 * (1 - i / 8), 0, thick]), of, { name: 'disc' });

/** A bowl: part of a ball, `deep` m from rim to bottom, standing on the middle of it. */
export function bowl({ wide = 0.18, deep = 0.09, thick = 0.003, rim = thick * 1.6, of = 'bronze' } = {}) {
    const a = wide / 2, R = (a * a + deep * deep) / (2 * deep), end = Math.atan2(a, R - deep), n = 14;
    return shape(Array.from({ length: n }, (_, i) => {
        const w = end * (1 - i / (n - 1)), t = thick + (rim - thick) * Math.exp(-i * 0.9);
        return [i === n - 1 ? 0 : R * Math.sin(w), -R * Math.cos(w), i === n - 1 ? 0 : (R - t) * Math.sin(w), -(R - t) * Math.cos(w)];
    }), of, { name: 'bowl' });
}

/** A drinking glass, standing on its foot: `deep` m of bowl, held where the stem begins. */
export function glass({ wide = 0.066, deep = 0.09, belly = 1.18, thick = 0.0012, of = 'crystal' } = {}) {
    const a = wide / 2, n = 16, rows = Array.from({ length: n }, (_, i) => {
        // Down the wall, then round to the stem.
        const u = i / (n - 1), w = Math.min(1, u / 0.98) * Math.PI / 2, z = deep * (1 - Math.sin(w)), r = a * (Math.cos(w) ** 0.45 + (belly - 1) * Math.sin(2 * w) ** 1.5);
        return [i === n - 1 ? 0 : Math.max(0.0005, r), z, thick * (1 + 2.2 * u ** 6)];
    });
    // The bowl opens upwards, so the outside is on the other hand.
    const at = rows.map((p, i) => {
        const b = rows[Math.min(n - 1, i + 1)], c = rows[Math.max(0, i - 1)], dr = b[0] - c[0], dz = b[1] - c[1], l = Math.hypot(dr, dz);
        return i === n - 1 ? [0, p[1], 0, p[1] + p[2]] : [p[0], p[1], Math.max(0, p[0] + dz / l * p[2]), p[1] - dr / l * p[2]];
    });
    return shape(at, of, { name: 'glass', held: (r, z) => r < 0.005 && z < 0.01 });
}

// ---- the curve through the stations

/** The stations at `n` + 1 places evenly spaced along the middle of the metal. */
export function along(stations, n) {
    const k = stations.length, mid = stations.map((p) => [(p[0] + p[2]) / 2, (p[1] + p[3]) / 2]), way = [0];
    for (let i = 1; i < k; i++) way.push(way[i - 1] + Math.hypot(mid[i][0] - mid[i - 1][0], mid[i][1] - mid[i - 1][1]));
    // Slopes that never overshoot (Fritsch and Carlson), so that a wall never folds through itself.
    const slope = [0, 1, 2, 3].map((c) => {
        const d = [], m = new Array(k);
        for (let i = 0; i < k - 1; i++) d.push((stations[i + 1][c] - stations[i][c]) / (way[i + 1] - way[i]));
        m[0] = d[0]; m[k - 1] = d[k - 2];
        for (let i = 1; i < k - 1; i++) m[i] = d[i - 1] * d[i] <= 0 ? 0 : 2 * d[i - 1] * d[i] / (d[i - 1] + d[i]);
        return m;
    });
    const out = []; let j = 0;
    for (let q = 0; q <= n; q++) {
        const s = way[k - 1] * q / n; while (j < k - 2 && way[j + 1] < s) j++;
        const h = way[j + 1] - way[j], t = Math.min(1, (s - way[j]) / h), a = (1 + 2 * t) * (1 - t) ** 2, b = t * (1 - t) ** 2 * h, c = t * t * (3 - 2 * t), d = t * t * (t - 1) * h;
        out.push([0, 1, 2, 3].map((e) => { const v = a * stations[j][e] + b * slope[e][j] + c * stations[j + 1][e] + d * slope[e][j + 1]; return e % 2 ? v : Math.max(0, v); }));
    }
    return out;
}

function weigh({ stations, metal: { rho } }) {
    const p = along(stations, 200); let v = 0;
    for (let i = 0; i < 200; i++) {
        // Each piece of the strip, turned round the axis (Pappus).
        const q = [[p[i][0], p[i][1]], [p[i + 1][0], p[i + 1][1]], [p[i + 1][2], p[i + 1][3]], [p[i][2], p[i][3]]];
        let a = 0, m = 0; for (let e = 0; e < 4; e++) { const s = q[e], t = q[(e + 1) % 4], w = s[0] * t[1] - t[0] * s[1]; a += w / 2; m += (s[0] + t[0]) * w / 6; }
        v += 2 * Math.PI * m * Math.sign(a);
    }
    return Math.abs(v) * rho;
}
