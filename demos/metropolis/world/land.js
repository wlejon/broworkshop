// The land a Metropolis is grown on, from a seed: the river (its heading
// across the world, its course and width), the hills (massifs, foothills,
// a valley or a plain) and the noise seeds of the ground. terrain_field.js
// reads it (useLand) and the GPU tile kernel compiles it in as constants
// (landModule), so both draw the same ground.
//
// The river is laid in its own frame: `along` its heading (u) and `across`
// it (v), its centreline v = off + three meanders summed in u. A land is
// drawn from kinds, so seeds differ in character, not only in detail:
//   the river   gentle (nearly straight), meandering, or one great sweep;
//               narrow to broad; at any heading; through the middle or off it
//   the relief  one to three massifs anywhere off the river; a plain, or a
//               valley whose sides rise from the river; low or high hills
// What every land keeps: banks the city can build on (the meanders' slopes
// together under ~37° off the heading) and a river that passes within
// ~900 m of the middle.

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
    const sign = () => (r() < 0.5 ? -1 : 1);
    const int = () => 1 + Math.floor(r() * 1e6);

    // The river's kind: its three meanders' amplitudes and wavelengths.
    const kind = r();
    let a, l;
    if (kind < 0.3) {          // gentle: nearly straight, a slow drift
        l = [U(1400, 2200), U(600, 900), U(2600, 3600)];
        a = [U(60, 170), U(25, 80), U(30, 120)];
    } else if (kind < 0.7) {   // meandering
        l = [U(950, 1450), U(480, 720), U(1900, 2900)];
        a = [U(240, 380), U(120, 210), U(50, 130)];
    } else {                   // one great sweep, with small bends on it
        l = [U(2300, 3300), U(600, 900), U(1300, 1800)];
        a = [U(600, 1000), U(60, 150), U(40, 110)];
    }
    const slope = a[0] / l[0] + a[1] / l[1] + a[2] / l[2];
    if (slope > 0.75) for (let i = 0; i < 3; i++) a[i] *= 0.75 / slope;
    const p = [U(0, 2 * Math.PI), U(0, 2 * Math.PI), U(0, 2 * Math.PI)];
    const heading = U(0, Math.PI);   // the axis it runs along (flow picks the way)
    const flow = sign();
    const center0 = a[0] * Math.sin(p[0]) + a[1] * Math.sin(p[1]) + a[2] * Math.sin(p[2]);
    const off = U(-900, 900) - center0;
    const w0 = U(38, 84);
    const river = {
        kind: kind < 0.3 ? 'gentle' : kind < 0.7 ? 'meandering' : 'sweep',
        cu: f(Math.cos(heading)), su: f(Math.sin(heading)),
        off: f(off), a: a.map(f), l: l.map(f), p: p.map(f), flow,
        w0: f(w0), wGrow: f(U(0.15, 0.6) * w0), wWave: f(U(4, 12)), wWaveL: f(U(600, 840)),
    };
    // (Across distance from the centreline, for placing the hills off it.)
    const across = (x, z) => {
        const u = x * river.cu + z * river.su, v = x * river.su - z * river.cu;
        let c = river.off;
        for (let i = 0; i < 3; i++) c += river.a[i] * Math.sin(u / river.l[i] + river.p[i]);
        return Math.abs(v - c);
    };

    // Massifs: one to three, out from the middle and off the river.
    const n = 1 + Math.floor(r() * MAX_MASSIFS);
    const massifs = [];
    for (let k = 0; k < MAX_MASSIFS; k++) {
        let m = { x: 0, z: 0, h: 0, reach: 1000 };
        if (k < n) {
            for (let t = 0; t < 16; t++) {
                const ang = U(0, 2 * Math.PI), d = U(2900, 5200);
                const x = Math.cos(ang) * d, z = Math.sin(ang) * d;
                if (across(x, z) < 1700 || massifs.some((o) => Math.hypot(o.x - x, o.z - z) < 2600)) continue;
                m = { x, z, h: U(18, 70), reach: U(1500, 3200) };
                break;
            }
        }
        massifs.push({ x: f(m.x), z: f(m.z), h: f(m.h), reach: f(m.reach) });
    }

    // The relief: a plain (the edges rise far out), or a valley (its sides
    // rising from the river).
    const valley = r() < 0.45;
    return {
        seed: seed >>> 0,
        river,
        massifs,
        relief: valley ? 'valley' : 'plain',
        rise0: f(U(3000, 4300)),       // where the edges begin to rise, from the middle
        foot: f(U(0.5, 1.3)),          // the foothills' height, x
        valley: f(valley ? 1 : 0),
        valley0: f(U(1500, 2800)),     // a valley's sides: begin rising this far from the river
        hills: f(U(4, 38)),            // the inner hills' height
        hillCell: f(U(1100, 2300)),    // ... and their size
        ridge: f(U(14, 40)),           // how sharp the foothill ridges stand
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
    F('RIVER_CU', R.cu); F('RIVER_SU', R.su); F('RIVER_OFF', R.off);
    for (let i = 0; i < 3; i++) { F(`RIVER_A${i}`, R.a[i]); F(`RIVER_L${i}`, R.l[i]); F(`RIVER_P${i}`, R.p[i]); }
    F('RIVER_FLOW', R.flow); F('RIVER_W0', R.w0); F('RIVER_WGROW', R.wGrow); F('RIVER_WWAVE', R.wWave); F('RIVER_WWAVEL', R.wWaveL);
    L.massifs.forEach((m, i) => { F(`M${i}_X`, m.x); F(`M${i}_Z`, m.z); F(`M${i}_H`, m.h); F(`M${i}_REACH`, m.reach); });
    F('RISE0', L.rise0); F('FOOT', L.foot); F('VALLEY', L.valley); F('VALLEY0', L.valley0);
    F('HILLS', L.hills); F('HILL_CELL', L.hillCell); F('RIDGE', L.ridge);
    for (const [k, v] of Object.entries(L.noise)) I(`N_${k.toUpperCase()}`, v);
    return `// The land (demos/metropolis/world/land.js), seed ${L.seed}.\n${c.join('\n')}\n`;
}
