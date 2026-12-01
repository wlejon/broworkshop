// The land a Metropolis is grown on, from a seed: the river's course and
// width, the noise seeds of its valley and hills, and the massifs that raise
// the land at its edges. terrain_field.js reads it (useLand) and the GPU
// tile kernel compiles it in as constants (landModule), so both draw the
// same ground.
//
// What makes a good site is held as ranges here rather than numbers: a river
// that winds through the middle (never steeper than ~37° off its axis, so
// its banks stay buildable), wider downstream, and hills that rise at the
// edges and stay off the river's valley.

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

/** The land for `seed`: plain data (it goes into the city cache's key). */
export function makeLand(seed) {
    const r = rng(seed);
    const U = (a, b) => a + (b - a) * r();
    const sign = () => (r() < 0.5 ? -1 : 1);
    const int = () => 1 + Math.floor(r() * 1e6);

    // The river: three meanders summed, the largest slow and broad. Their
    // slopes (amplitude / wavelength) together under 0.75.
    const l = [U(950, 1450), U(480, 720), U(1900, 2900)];
    const a = [U(240, 380), U(120, 210), U(50, 130)];
    const slope = a[0] / l[0] + a[1] / l[1] + a[2] / l[2];
    if (slope > 0.75) for (let i = 0; i < 3; i++) a[i] *= 0.75 / slope;
    const p = [U(0, 2 * Math.PI), U(0, 2 * Math.PI), U(0, 2 * Math.PI)];
    const flow = sign();   // which way along z it runs: downstream is wider, and the harbour's
    const center0 = a[0] * Math.sin(p[0]) + a[1] * Math.sin(p[1]) + a[2] * Math.sin(p[2]);
    const off = U(-260, 260) - center0;   // through the middle, within 260 m of it
    const river = {
        off: f(off), a: a.map(f), l: l.map(f), p: p.map(f), flow,
        w0: f(U(50, 64)), wGrow: f(U(18, 32)), wWave: f(U(6, 12)), wWaveL: f(U(600, 840)),
    };

    // Two massifs out at the edges, on either side of the river and away from
    // its ends, apart from each other.
    const massifs = [];
    const side0 = sign();
    for (let k = 0; k < 2; k++) {
        const s = k === 0 ? side0 : -side0;
        const x = s * U(3800, 4700), z = (k === 0 ? 1 : -1) * sign() * U(2800, 4500);
        massifs.push({ x: f(x), z: f(z), h: f(U(26, 44)), reach: f(U(2300, 2900)) });
    }

    return {
        seed: seed >>> 0,
        river,
        massifs,
        hills: f(U(12, 22)),           // the inner hills' height
        ridge: f(U(22, 36)),           // how sharp the foothill ridges stand
        noise: { big: int(), med: int(), fine: int(), micro: int(), ridge: int(), hills: int(), cover: int(), park: int(), industry: int() },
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
    const R = L.river, c = [];
    const F = (n, v) => c.push(`pub const ${n}: f32 = ${lit(v)};`);
    const I = (n, v) => c.push(`pub const ${n}: i32 = ${v | 0};`);
    F('RIVER_OFF', R.off);
    for (let i = 0; i < 3; i++) { F(`RIVER_A${i}`, R.a[i]); F(`RIVER_L${i}`, R.l[i]); F(`RIVER_P${i}`, R.p[i]); }
    F('RIVER_FLOW', R.flow); F('RIVER_W0', R.w0); F('RIVER_WGROW', R.wGrow); F('RIVER_WWAVE', R.wWave); F('RIVER_WWAVEL', R.wWaveL);
    L.massifs.forEach((m, i) => { F(`M${i}_X`, m.x); F(`M${i}_Z`, m.z); F(`M${i}_H`, m.h); F(`M${i}_REACH`, m.reach); });
    F('HILLS', L.hills); F('RIDGE', L.ridge);
    for (const [k, v] of Object.entries(L.noise)) I(`N_${k.toUpperCase()}`, v);
    return `// The land (demos/metropolis/world/land.js), seed ${L.seed}.\n${c.join('\n')}\n`;
}
