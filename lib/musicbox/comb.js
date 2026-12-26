// comb.js — steel teeth held at one end: what each sounds like by its shape, and a comb of them on one bed.
//
//   import { tooth, comb } from '/lib/musicbox/comb.js';
//   const t = tooth({ hz: 880 });                          // filed, and loaded with lead if it must be, until it is in tune
//   t.modes                                                 // [{ hz, root, tip, loss }], the ways it can move
//   t.stiff, t.lift                                         // N/m at its tip, and m a pin lifts it before it lets go
//   const c = comb(notes);                                  // the teeth a tune needs, a second one where a note comes back too soon
//
// A tooth is a beam, thinner towards its tip, of as many weights on a springy line as `parts`. How far each gives way for a push on
// each other is a sum along the beam; the ways it can move are that table's own directions. Nothing about its overtones is typed in.
const TAU = 2 * Math.PI;
export const dice = (seed) => { let s = (Math.imul(Math.round(seed * 1000) ^ 0x51f3a9c7, 48271) >>> 0) || 1; const r = () => { s ^= s << 13; s ^= s >>> 17; s ^= s << 5; return (s >>> 0) / 4294967296; }; for (let i = 0; i < 6; i++) r(); return r; };
export const bell = (rnd) => rnd() + rnd() + rnd() + rnd() - 2;                                             // about 0, seldom past 1
export const hzOf = (key) => 440 * 2 ** ((key - 69) / 12);

/** `loss` is what is lost in each swing at `hz`: the steel's own, and for slow teeth the air and the clamp (as twelve notes of a real box died away). */
export const STEEL = { E: 2.05e11, rho: 7850, loss: (hz) => 1 / 1600 + 280 / (hz * hz) };

/**
 * The ways a beam held at one end can move. `long`, `wide` m; `thick` m at its root, `tip` that times as thick at its end;
 * `lead` kg hung under its last fifth. Each way: `hz`; `tip` how far the end goes for 1 of it, `root` how hard the held end is
 * shaken (sqrt kg). `stiff`: N/m at the tip; `bent`: how much of each way there is in it when 1 N lifts the tip.
 */
export function beam({ long, wide, thick, tip = 0.6, lead = 0, metal = STEEL, ways = 3, parts = 32 }) {
    const N = parts, d = long / N, mass = new Float64Array(N), give = new Float64Array(N * N), at = (i) => thick * (1 - (1 - tip) * (i + 0.5) / N);
    for (let i = 0; i < N; i++) { const m = metal.rho * wide * at(i) * d; mass[i] += m / 2; if (i) mass[i - 1] += m / 2; }
    // (Weight i is at the far end of piece i.)
    const last = Math.max(1, Math.round(N / 5)); for (let i = N - last; i < N; i++) mass[i] += lead / last;
    for (let s = 0; s < N; s++) { const k = d / (metal.E * wide * at(s) ** 3 / 12), x = (s + 0.5) * d; for (let i = s; i < N; i++) for (let j = s; j < N; j++) give[i * N + j] += ((i + 1) * d - x) * ((j + 1) * d - x) * k; }
    const w = mass.map(Math.sqrt), D = give.map((g, i) => g * w[(i / N) | 0] * w[i % N]), found = [];
    for (let n = 0; n < ways; n++) {
        let v = new Float64Array(N).map((_, i) => Math.cos((n + 0.5) * Math.PI * (1 - (i + 1) / N)) + 0.01), l = 0;
        for (let turn = 0; turn < 400; turn++) {
            const u = new Float64Array(N); for (let i = 0; i < N; i++) { let s = 0; for (let j = 0; j < N; j++) s += D[i * N + j] * v[j]; u[i] = s; }
            for (const f of found) { let s = 0; for (let i = 0; i < N; i++) s += u[i] * f.v[i]; for (let i = 0; i < N; i++) u[i] -= s * f.v[i]; }
            const size = Math.hypot(...u), was = l; l = size; for (let i = 0; i < N; i++) u[i] /= size; v = u; if (Math.abs(l - was) < 1e-13 * l) break;
        }
        if (v[N - 1] < 0) v = v.map((q) => -q); found.push({ v, l });
    }
    const modes = found.map(({ v, l }) => { const move = v.map((q, i) => q / w[i]); let root = 0; for (let i = 0; i < N; i++) root += mass[i] * move[i]; const hz = 1 / (TAU * Math.sqrt(l)); return { hz, root, tip: move[N - 1], loss: metal.loss(hz) }; });
    return { long, wide, thick, lead, modes, weight: mass.reduce((s, m) => s + m, 0), stiff: 1 / give[N * N - 1], bent: modes.map((m) => m.tip / (TAU * m.hz) ** 2) };
}

/**
 * A tooth in tune: as long as a tooth for that note is, filed thinner or thicker until it is right; where that would leave it thinner than
 * `least` m, lead is hung under it instead, as a maker does. `cents` is how far off the maker left it. A pin lifts it until it presses
 * with `press` N, or by `most` m.
 */
export function tooth({ hz, cents = 0, long = 0.040 * (200 / hz) ** 0.43, wide = 0.0015, tip = 0.6, least = 0.00045, press = 1.1, most = 0.0006, metal = STEEL, ways = 3 }) {
    const want = hz * 2 ** (cents / 1200), first = (o) => beam({ long, wide, tip, metal, ways: 1, ...o }).modes[0].hz;
    let thick = 0.001; thick *= want / first({ thick }); let lead = 0;
    if (thick < least) {
        thick = least; let a = 0, b = metal.rho * wide * thick * long * 40;
        for (let i = 0; i < 40; i++) { lead = (a + b) / 2; if (first({ thick, lead }) > want) a = lead; else b = lead; }
    }
    const t = beam({ long, wide, thick, tip, lead, metal, ways });
    return { ...t, hz: want, lift: Math.min(most, press / t.stiff) };
}

/**
 * The comb a tune needs, bass at the left. `notes`: [{ at, key }] (s, a MIDI key; at the pace it was pinned for). A tooth must be still before the next pin
 * can lift it: a note back within `rest` s is given to another tooth of the same pitch. `off` cents each tooth is out, at most about.
 * Gives { teeth: [{ ...tooth, key, place (0 left to 1 right) }], notes: each with its `tooth` }.
 */
export function comb(notes, { rest = 0.3, off = 2.5, seed = 1, ...how } = {}) {
    const rnd = dice(seed), free = new Map(), given = [...notes].sort((a, b) => a.at - b.at).map((n) => {
        if (!free.has(n.key)) free.set(n.key, []); const l = free.get(n.key);
        // The one that has rested longest, if it has rested enough.
        let k = l.reduce((m, at, i) => m < 0 || at < l[m] ? i : m, -1); if (k < 0 || n.at - l[k] < rest) { k = l.length; l.push(0); } l[k] = n.at; return { ...n, copy: k };
    });
    const teeth = [...free.keys()].sort((a, b) => a - b).flatMap((key) => free.get(key).map((_, copy) => ({ key, copy })));
    const made = teeth.map(({ key, copy }, i) => ({ ...tooth({ hz: hzOf(key), cents: off * bell(rnd), ...how }), key, copy, place: teeth.length > 1 ? i / (teeth.length - 1) : 0.5 }));
    return { teeth: made, notes: given.map((n) => ({ ...n, tooth: made.findIndex((t) => t.key === n.key && t.copy === n.copy) })) };
}
