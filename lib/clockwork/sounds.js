// sounds.js — what a clock's works sound like, made sample by sample
// and never recorded. Every sound a clock makes but its bell is a blow on its works:
// brass plates and wheels that ring, held in a case that answers lower and
// soon stops. A tooth landing on the pallet is its tick. A clock that strikes
// gives warning a little before the hour, its train let run a tooth or two
// and caught; at the hour it runs, the fly whirring as it brakes it, a hammer
// lifted and let fall at each blow, and it is caught again when the count is
// done.
import { random } from "/lib/nature/noise.js";
import { filtered, level, peaked } from "/lib/nature/voices.js";

const TAU = 2 * Math.PI;

/**
 * Each kind of clock's works: its `plate`s' and wheels' notes (lowest, highest
 * Hz) and how long they ring (`q`, cycles over pi), its case (`box`, Hz, and
 * how much of it is heard, `wood`), and, for those that strike, the turns a
 * second of the fly and the leaves of the fly's pinion. `dome`: under a glass
 * dome's notes [Hz, ...].
 */
const MOVEMENTS = {
    // The long case: a heavy train between broad plates, in a tall trunk of oak.
    great: { plate: [480, 7000], q: 90, box: 150, wood: 1.1, fly: 11, leaves: 7 },
    // Regulators: a fine train in a glazed case hung on the wall.
    deep: { plate: [650, 8000], q: 100, box: 260, wood: 0.7 },
    // The dial clock: a plain train in a small box of wood.
    plain: { plate: [800, 9000], q: 80, box: 520, wood: 0.6 },
    // The cuckoo's works: plates of brass in a box of limewood that speaks loudest.
    light: { plate: [800, 6500], q: 60, box: 420, wood: 1.3, fly: 16, leaves: 6 },
    // The mantel clock's small train in marble.
    stone: { plate: [950, 9500], q: 110, box: 760, wood: 0.25, fly: 19, leaves: 6 },
    // The skeleton clock: all brass in the open but for the glass over it.
    skeleton: { plate: [900, 10000], q: 150, box: 900, wood: 0.04, dome: [1380, 2950, 4700, 6900] },
    // A watch.
    watch: { plate: [2800, 14000], q: 60, box: 3600, wood: 0.1 },
};

/**
 * What the works answer a blow with: [Hz, how loud, how long (s)]. Plates
 * held by pillars at their corners ring less at their lowest; the case's
 * wood stops in a few cycles.
 */
function frame(rnd, { plate: [lo, hi], q, box, wood }) {
    const all = [], many = 34;
    for (let k = 0; k < many; k++) {
        const hz = lo * (hi / lo) ** ((k + rnd()) / many), held = Math.min(1, Math.sqrt(hz / (2 * lo)));
        all.push([hz, (0.4 + rnd()) * (lo / hz) ** 0.3, held * q * (0.6 + 0.8 * rnd()) / (Math.PI * hz)]);
    }
    for (let hz = box * 0.7; hz < box * 4; hz *= 1.1 + 0.15 * rnd()) all.push([hz, wood * (0.4 + rnd()) * Math.exp(-0.5 * Math.log2(hz / box) ** 2), 6 * (0.6 + 0.8 * rnd()) / (Math.PI * hz)]);
    return all;
}
/** The works of a kind, the same each time it sounds. */
const works = (kind, salt = 0) => frame(random(Object.keys(MOVEMENTS).indexOf(kind) * 97 + 11 + salt), MOVEMENTS[kind]);

/** A blow `ms` long laid into `out` at `from`: each note as loud as the blow's spectrum is at it. */
function blow(out, sr, from, notes, loud, ms, rnd) {
    const T = ms / 1000;
    for (const [hz, a, long] of notes) {
        const g = loud * a / (1 + (2 * hz * T) ** 2) * (rnd() < 0.5 ? -1 : 1) * (0.6 + 0.8 * rnd()), w = TAU * hz / sr;
        if (w > 2.8) continue;
        for (let i = 0, m = Math.min(out.length - from, Math.floor(6 * long * sr)); i < m; i++) out[from + i] += g * Math.sin(w * i) * Math.exp(-i / (long * sr));
    }
}

/**
 * What is heard of it, done: under a dome, what comes through the glass, which
 * keeps back more the higher it goes and rings a little itself; and the last
 * of the ringing let go softly.
 */
function heard(out, sr, kind) {
    const { dome } = MOVEMENTS[kind];
    let done = out;
    if (dome) {
        done = filtered(out, sr, 'low', 1400).map((v) => 0.8 * v);
        for (const [k, hz] of dome.entries()) { const ring = filtered(out, sr, 'band', hz, 30); for (let i = 0; i < done.length; i++) done[i] += 0.35 / (1 + k) * ring[i]; }
    }
    const fade = Math.floor(0.08 * sr);
    for (let i = 0; i < fade; i++) done[done.length - 1 - i] *= i / fade;
    return filtered(done, sr, 'high', 90);
}

/**
 * A beat: the escape wheel's tooth drops on a pallet, the wheel recoils, and
 * the lock settles: three small blows on the works in some hundredths of a
 * second. `tock` is the other pallet's, landing a little differently.
 */
export function tick(sr, seed, kind, tock = false) {
    const rnd = random(seed), notes = works(kind), out = new Float32Array(Math.round(sr * 0.8)), at = (s) => Math.floor(s * sr);
    blow(out, sr, at(0.002), notes, tock ? 0.4 : 0.3, 0.2, rnd);
    blow(out, sr, at((tock ? 0.011 : 0.008) + 0.003 * rnd()), notes, 1, tock ? 0.14 : 0.11, rnd);
    blow(out, sr, at(0.020 + 0.008 * rnd()), notes, 0.25, 0.15, rnd);
    if (rnd() < 0.5) blow(out, sr, at(0.040 + 0.02 * rnd()), notes, 0.06, 0.15, rnd);
    // (Its brass rings on, so for the loudness of a tick that rang less it peaks lower.)
    return peaked(heard(out, sr, kind), 0.5);
}

/** A watch going: five beats a second, round the loop. */
export function ticking(sr, seed, { seconds = 4, per = 5 } = {}) {
    const rnd = random(seed), n = Math.round(sr * seconds), out = new Float32Array(n), notes = works('watch', seed).map(([hz, a, long]) => [hz * (0.9 + 0.2 * random(seed)()), a, long]);
    for (let k = 0; k < seconds * per; k++) {
        const one = new Float32Array(Math.round(sr * 0.08));
        blow(one, sr, 1, notes, 0.5, 0.05, rnd);
        blow(one, sr, Math.floor((k & 1 ? 0.0075 : 0.0062) * sr), notes, 1, 0.04, rnd);
        const from = Math.floor((k + (k & 1 ? 0.03 : 0)) / per * sr);
        for (let i = 0; i < one.length; i++) out[(from + i) % n] += one[i];
    }
    return peaked(filtered(out, sr, 'high', 300), 0.7);
}

/**
 * The train running, round its loop: each leaf of the fly's pinion meeting
 * the wheel that drives it, the fly's vanes beating the air twice a turn, all
 * a little uneven as the wheels are. The loop is whole turns of the fly.
 */
export function whirr(sr, seed, kind, { seconds = 2 } = {}) {
    const of = MOVEMENTS[kind], rnd = random(seed);
    if (!of?.fly) throw new Error(`whirr: '${kind}' has no fly to run; ${Object.keys(MOVEMENTS).filter((k) => MOVEMENTS[k].fly).join(', ')} have`);
    const turns = Math.round(of.fly * seconds), n = Math.round(sr * turns / of.fly), out = new Float32Array(n);
    const quiet = works(kind).map(([hz, a, long]) => [hz, a, long * 0.5]), teeth = turns * of.leaves;
    const bent = Array.from({ length: of.leaves }, () => 0.7 + 0.6 * rnd());
    for (let k = 0; k < teeth; k++) {
        const at = Math.floor(k / teeth * n), loud = bent[k % of.leaves] * (1 + 0.3 * Math.sin(TAU * k / of.leaves / 7.3)) * (0.85 + 0.3 * rnd());
        const one = new Float32Array(Math.floor(0.05 * sr));
        blow(one, sr, 0, quiet.filter(() => rnd() < 0.35), loud, 0.15, rnd);
        for (let i = 0; i < one.length; i++) out[(at + i) % n] += one[i];
    }
    const air = new Float32Array(n);
    for (let i = 0; i < n; i++) air[i] = (rnd() * 2 - 1) * (0.4 + Math.sin(TAU * of.fly * i / sr) ** 2);
    // (A fly and its pinion are small: below a few hundred hertz they move
    // too little air to be heard, and what grates in the case's low modes is
    // taken out. The teeth a light buzz on the vane's air, not a roar.)
    // (Filtered over two laps of the loop, the second kept: no seam where it wraps.)
    const looped = (x, f) => { const two = new Float32Array(2 * n); two.set(x); two.set(x, n); return f(two).slice(n); };
    const swish = level(looped(air, (x) => filtered(filtered(x, sr, 'band', 1100, 0.7), sr, 'low', 3000)), 1);
    const click = level(looped(out, (x) => filtered(filtered(x, sr, 'high', 600), sr, 'high', 600)), 1);
    return level(click.map((v, i) => 0.6 * v + 0.5 * swish[i]), 0.1);
}

/**
 * One of the train's single sounds: 'warn' (the lifting piece lets the train
 * run to its warning, the rack falling), 'lift' (a hammer's tail let slip off
 * its pin), 'lock' (the count done and the train caught), 'door' (the
 * cuckoo's two little doors flung open or shut).
 */
export function clack(sr, seed, kind, what) {
    const rnd = random(seed), notes = works(kind), out = new Float32Array(Math.round(sr * 0.6)), at = (s) => Math.floor(s * sr);
    if (what === 'warn') {
        blow(out, sr, at(0.003), notes, 0.6, 0.25, rnd);
        blow(out, sr, at(0.05 + 0.02 * rnd()), notes, 1, 0.12, rnd);
        blow(out, sr, at(0.11 + 0.02 * rnd()), notes, 0.3, 0.2, rnd);
    } else if (what === 'lift') {
        blow(out, sr, at(0.002), notes.filter(([hz]) => hz > 1200), 0.5, 0.08, rnd);
    } else if (what === 'lock') {
        blow(out, sr, at(0.003), notes, 1, 0.3, rnd);
        blow(out, sr, at(0.018 + 0.006 * rnd()), notes, 0.35, 0.2, rnd);
    } else {
        // (Thin wood on wire hinges, one door a hair after the other.)
        const doors = [[300, 1.1], [520, 0.8], [880, 0.6], [1500, 0.4], [2300, 0.25]].map(([hz, a]) => [hz * (0.9 + 0.2 * rnd()), a, 4 / (Math.PI * hz)]);
        blow(out, sr, at(0.003), doors, 1, 0.6, rnd);
        blow(out, sr, at(0.012 + 0.01 * rnd()), doors.map(([hz, a, l]) => [hz * 1.07, a, l]), 0.8, 0.6, rnd);
    }
    return peaked(heard(out, sr, kind), 0.8);
}

/**
 * A steel wire held at one end and struck near it: a clock's gong, coiled
 * flat behind the movement. A wire a metre or more long and two millimetres
 * through bends slowest at about a cycle a second, so what is heard is its
 * hundredth notes and on, close together: the k-th at `bend` (k - 1/2)^2 Hz,
 * each twice, the coil bending it one way a little stiffer than the other,
 * so that the two beat; and its twisting, at odd multiples of `twist` Hz.
 * Struck near the clamp, the slow notes hardly move; the hammer's leather
 * softens the blow above `soft` Hz; the high notes die first. So thin a wire
 * hardly moves the air: it is heard through the block it is screwed to and
 * the case that holds that, whose low notes (`board`: [Hz, q, how loud])
 * give the gong the note it seems to have, and which, small, moves the air
 * little below `radiates` Hz.
 */
export function rod(sr, seed, { bend = 1.1, twist = 640, seconds = 9, ring = 6, low = 90, soft = 1400, coil = 0.06, knock = 0.12, board = [], radiates = 50 } = {}) {
    const rnd = random(seed), n = Math.round(sr * seconds), out = new Float32Array(n), notes = [];
    for (let k = 1; ; k++) {
        const f = bend * (k - 0.5) ** 2;
        if (f > 12000) break;
        if (f < 0.5 * low) continue;
        for (const twin of [0, 1]) notes.push([f * (1 + twin * coil * (0.5 + rnd())), (twin ? 0.6 : 1) * (1 - Math.exp(-((f / low) ** 2)))]);
    }
    for (let k = 1; twist * (2 * k - 1) < 12000; k++) notes.push([twist * (2 * k - 1) * (1 + 0.01 * (rnd() - 0.5)), 0.5 / k]);
    for (const [f, a] of notes) {
        const g = a * (0.5 + rnd()) / (1 + (f / soft) ** 2) * Math.sqrt(low / f) ** 0.5, long = ring * (low / f) ** 0.6;
        // (Struck, it starts from where it was, at rest: no note starts but from nothing.)
        const w = TAU * f / sr, m = Math.min(n, Math.floor(7 * long * sr));
        for (let i = 0; i < m; i++) out[i] += g * Math.sin(w * i) * Math.exp(-i / (long * sr));
    }
    // (The leather is on it a millisecond or so, and what it gives comes on over that; and its thud.)
    for (let i = 0, m = Math.floor(0.0012 * sr); i < m; i++) out[i] *= 0.5 - 0.5 * Math.cos(Math.PI * i / m);
    let thud = 0;
    for (let i = 0, m = Math.floor(0.01 * sr); i < m; i++) { thud += 0.3 * ((rnd() * 2 - 1) - thud); out[i] += knock * thud * Math.exp(-i / (0.0015 * sr)); }
    const all = out.slice();
    for (const [hz, q, g] of board) { const one = filtered(out, sr, 'band', hz, q); for (let i = 0; i < n; i++) all[i] += g * one[i]; }
    const fade = Math.floor(0.3 * sr);
    for (let i = 0; i < fade; i++) all[n - 1 - i] *= i / fade;
    return peaked(filtered(filtered(all, sr, 'high', radiates), sr, 'high', radiates), 0.7);
}

/** The mantel clock's gong, in its marble. */
export const gong = (sr, seed) => rod(sr, seed, { bend: 2.5, board: [[260, 14, 1], [410, 16, 1.2], [590, 16, 0.9], [870, 18, 0.6], [1300, 18, 0.4]], radiates: 200 });
/** The cuckoo's little gong, a short stiff wire struck with each call. */
export const wire = (sr, seed) => rod(sr, seed, { bend: 3.2, twist: 1500, seconds: 4, ring: 2.2, low: 300, soft: 2500, board: [[420, 6, 0.8], [700, 8, 0.5]], radiates: 300 });
