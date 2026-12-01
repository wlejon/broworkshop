// The land a Metropolis is grown on, from a seed: rolling country, with no
// water on it. terrain_field.js reads it (useLand) and the GPU tile kernel
// compiles it in as constants (landModule), so both draw the same ground.
//
// The relief is layers summed, each drawn from the seed, so seeds differ in
// character, not only in detail:
//   swells   broad rises and hollows a few kilometres across
//   hills    the rolling hills on them, a few hundred metres across
//   downs    long rounded ridges (some lands have none)
//   massifs  one to three high hills anywhere
//   the rim  foothills rising toward the world's edges
// and the character is one of a few kinds: gentle (low, long swells), rolling
// (the hills plain to see), hilly (steep hills, high ridges), rugged (rare:
// too steep almost everywhere for a city). Where a city can stand on it is
// site.js's to judge.

/** A seeded stream of numbers in [0, 1) (mulberry32). */
export function rng(seed) {
    let a = (seed >>> 0) ^ 0x9e3779b9;
    return () => {
        a = (a + 0x6d2b79f5) >>> 0;
        let t = a;
        t = Math.imul(t ^ (t >>> 15), t | 1);
        t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
}

const f = Math.fround;
export const MAX_MASSIFS = 3;

/** The land for `seed`: plain data (it goes into the city cache's key). */
export function makeLand(seed) {
    const r = rng(seed);
    const U = (a, b) => a + (b - a) * r();
    const int = () => 1 + Math.floor(r() * 1e6);

    // The kind sets the ranges the layers are drawn from: [swell height,
    // hill height, downs height] and their sizes.
    const k = r();
    const kind = k < 0.25 ? 'gentle' : k < 0.6 ? 'rolling' : k < 0.88 ? 'hilly' : 'rugged';
    const K = {
        gentle:  { swell: [10, 30],  hill: [4, 10],  downs: [0, 12],  massif: [20, 60] },
        rolling: { swell: [25, 55],  hill: [10, 22], downs: [0, 30],  massif: [40, 100] },
        hilly:   { swell: [40, 80],  hill: [20, 36], downs: [20, 55], massif: [60, 140] },
        rugged:  { swell: [60, 110], hill: [32, 50], downs: [40, 80], massif: [100, 180] },
    }[kind];

    // Massifs: one to three, anywhere but the world's very middle.
    const n = 1 + Math.floor(r() * MAX_MASSIFS);
    const massifs = [];
    for (let i = 0; i < MAX_MASSIFS; i++) {
        let m = { x: 0, z: 0, h: 0, reach: 1000 };
        if (i < n) {
            for (let t = 0; t < 16; t++) {
                const ang = U(0, 2 * Math.PI), d = U(1800, 5000);
                const x = Math.cos(ang) * d, z = Math.sin(ang) * d;
                if (massifs.some((o) => Math.hypot(o.x - x, o.z - z) < 2600)) continue;
                m = { x, z, h: U(...K.massif), reach: U(1300, 3000) };
                break;
            }
        }
        massifs.push({ x: f(m.x), z: f(m.z), h: f(m.h), reach: f(m.reach) });
    }

    return {
        seed: seed >>> 0,
        kind,
        massifs,
        base: f(U(14, 30)),               // the land's lowest level, about
        swell: f(U(...K.swell)), swellCell: f(U(1700, 3200)),
        hill: f(U(...K.hill)), hillCell: f(U(380, 800)),
        downs: f(U(...K.downs)), downsCell: f(U(1300, 2600)),
        rise0: f(U(3600, 4600)),           // where the rim begins to rise, from the middle
        foot: f(U(0.5, 1.2)),              // the rim's foothills' height, x
        noise: { swell: int(), hill: int(), fine: int(), micro: int(), downs: int(), rim: int(), cover: int(), park: int(), industry: int() },
        industry: { x: f(U(-1400, 1400)), z: f(U(-1400, 1400)) },
    };
}

// A number as a brokernel f32 literal (the f32 the JS side rounded to).
const lit = (v) => {
    const s = String(f(v));
    return /[.e]/.test(s) ? s : s + '.0';
};

/** The land as a brokernel module (`import land;`): its numbers as constants. */
export function landModule(L) {
    const c = [];
    const F = (n, v) => c.push(`pub const ${n}: f32 = ${lit(v)};`);
    const I = (n, v) => c.push(`pub const ${n}: i32 = ${v | 0};`);
    L.massifs.forEach((m, i) => { F(`M${i}_X`, m.x); F(`M${i}_Z`, m.z); F(`M${i}_H`, m.h); F(`M${i}_REACH`, m.reach); });
    F('BASE', L.base);
    F('SWELL', L.swell); F('SWELL_CELL', L.swellCell);
    F('HILL', L.hill); F('HILL_CELL', L.hillCell);
    F('DOWNS', L.downs); F('DOWNS_CELL', L.downsCell);
    F('RISE0', L.rise0); F('FOOT', L.foot);
    for (const [k, v] of Object.entries(L.noise)) I(`N_${k.toUpperCase()}`, v);
    return `// The land (demos/metropolis/world/land.js), seed ${L.seed}.\n${c.join('\n')}\n`;
}
