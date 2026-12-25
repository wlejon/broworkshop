// train.js — a train made of its wagons: what each is, what its wheels do to the rails, and what the rails tell of it long before it comes.
//
//   import { createField } from '/lib/foley/passing.js';
//   import { horn, ride, trainOf } from '/lib/foley/train.js';
//   const train = trainOf({ wagons: 26, seed: 3 });                       // two engines, then boxes, tanks, hoppers, flats
//   const go = ride(train, { speed: 19, at: 60, z: -4 });                  // its nose is before us at 60 s
//   go.send(field);  go.sing(field);  field.move({ sound: horn(), at: 50, path: go.path(0), level: 20 });
//
// The rails have joints. A wheel falls into each, so the beat is made of where the axles are and how far apart the joints lie, and is heard from
// the joint, that stands still, while the wagon's own noise goes by. In the steel the blow runs ahead: high tones faster than low, and what is
// left of them after a kilometre sings. As foley.js: 48 kHz, the same for the same `seed`; 1 is a loaded wagon's rolling, 1 m from it.
import { RATE } from '/lib/sing/voice.js';
import { fft } from '/lib/orchestra/fft.js';

const TAU = 2 * Math.PI, clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
const dice = (seed) => { let s = (Math.imul(Math.round(seed * 1000) ^ 0x6e24b1f7, 48271) >>> 0) || 1; const r = () => { s ^= s << 13; s ^= s >>> 17; s ^= s << 5; return (s >>> 0) / 4294967296; }; for (let i = 0; i < 5; i++) r(); return r; };

/** What there is: how long (m), how heavy, the notes of its body and how long they last (s), how much is loose on it, how much its wheels ring. */
export const KINDS = {
    engine: { long: 20.5, weight: 1.5, notes: [38, 61, 84], dies: 0.05, body: 0.5, loose: 0.1, wheels: 0.5, axles: 3 },
    box: { long: 15.4, weight: 0.7, notes: [58, 91, 134, 187, 262, 341], dies: 0.11, body: 1.3, loose: 0.5, wheels: 0.7, axles: 2 },
    tank: { long: 13.6, weight: 1.35, notes: [41, 66, 97], dies: 0.06, body: 0.8, loose: 0.1, wheels: 0.5, axles: 2 },
    'empty tank': { long: 13.6, weight: 0.35, notes: [74, 118, 163, 227, 311, 402], dies: 0.42, body: 1.5, loose: 0.3, wheels: 1.1, axles: 2 },
    hopper: { long: 12.2, weight: 0.32, notes: [88, 131, 176, 243, 331, 455, 612], dies: 0.24, body: 1.9, loose: 0.7, wheels: 1.2, axles: 2 },
    flat: { long: 18.6, weight: 0.4, notes: [120, 211], dies: 0.05, body: 0.5, loose: 1.6, wheels: 0.9, axles: 2 },
    container: { long: 19.2, weight: 1, notes: [49, 72, 108, 152], dies: 0.17, body: 1.4, loose: 0.3, wheels: 0.6, axles: 2 },
    steel: { long: 12.4, weight: 1.6, notes: [52, 77], dies: 0.05, body: 0.6, loose: 0.6, wheels: 0.4, axles: 2 },
};

/**
 * A train: `kinds` in their order, or `wagons` of them drawn from the seed, like by like in short rows as they are put together. Each its
 * `from` (m behind the nose), its axles, its weight, and what is wrong with it: a wheel worn `flat`, a brake that will `squeal`.
 */
export function trainOf({ wagons = 24, engines = 2, kinds = null, seed = 1 } = {}) {
    const rnd = dice(seed), names = kinds ? [...kinds] : [], some = Object.keys(KINDS).filter((k) => k !== 'engine'); if (!kinds) { for (let i = 0; i < engines; i++) names.push('engine'); let was = ''; while (names.length < engines + wagons) { const k = some[Math.floor(rnd() * some.length)]; if (k === was) continue; was = k; for (let i = 0, n = 1 + Math.floor(rnd() * 3.6); i < n && names.length < engines + wagons; i++) names.push(k); } }
    let from = 0; const list = names.map((kind, i) => {
        const K = KINDS[kind]; if (!K) throw new Error(`no wagon '${kind}': ${Object.keys(KINDS).join(', ')}`); const long = K.long * (0.96 + 0.08 * rnd()), bogie = long * (0.15 + 0.03 * rnd()), base = K.axles === 3 ? 1.85 : 1.8 + 0.12 * rnd(), axles = [bogie, long - bogie].flatMap((c) => K.axles === 3 ? [c - base, c, c + base] : [c - base / 2, c + base / 2]);
        const w = { ...K, kind, i, long, from, axles, weight: K.weight * (0.85 + 0.3 * rnd()), notes: K.notes.map((n) => n * (0.95 + 0.1 * rnd())), flat: kind !== 'engine' && rnd() < 0.13 ? 0.5 + 0.7 * rnd() : 0, squeal: kind !== 'engine' && rnd() < 0.1 ? 2300 + 1100 * rnd() : 0, seed: seed * 131 + i }; from += long + 0.9; return w;
    });
    return { wagons: list, long: from - 0.9 };
}

/** One wheel into one joint: the sleeper's thud, the rail's clank and the wheel's own ring. */
export function clack({ weight = 1, gap = 1, seed = 1 } = {}) {
    const rnd = dice(seed), out = new Float32Array(Math.round(0.34 * RATE)), ring = (hz, dies, g, at = 0) => { const p = rnd() * 0.5, i0 = Math.round(at * RATE); for (let i = i0; i < out.length; i++) { const t = (i - i0) / RATE; out[i] += g * Math.sin(TAU * hz * t + p) * Math.exp(-t / dies) * Math.min(1, t / 0.0004); } }, near = (v, by = 0.08) => v * (1 + by * (2 * rnd() - 1));
    ring(near(52), 0.04, 0.22 * weight); ring(near(84), 0.04, 0.36 * weight); ring(near(145), 0.03, 0.42 * weight ** 0.7); ring(near(236), 0.024, 0.6);
    for (const [hz, dies, g] of [[420, 0.018, 0.55], [690, 0.02, 0.5], [1070, 0.03, 0.55], [1620, 0.014, 0.3], [2380, 0.026, 0.2], [3300, 0.02, 0.13], [4700, 0.012, 0.07]]) ring(near(hz), dies, g * gap);
    let low = 0; for (let i = 0; i < 0.012 * RATE; i++) { low += (2 * rnd() - 1 - low) * 0.4; out[i] += low * 1.1 * gap * Math.exp(-i / RATE / 0.0022); }
    for (let i = 0, n = Math.round(0.04 * RATE); i < n; i++) out[out.length - 1 - i] *= i / n; return out;
}

// Noise in a band about `hz`, `g` its rms whatever the band; the loops by themselves, that they be quick.
function hum(out, rnd, hz, wide, g) { const r = Math.exp(-Math.PI * wide / RATE), b = 2 * r * Math.cos(TAU * hz / RATE), c = -r * r, a = g * Math.sqrt(1.5 * (1 - r * r)); let y1 = 0, y2 = 0, x1 = 0, x2 = 0; for (let i = 0; i < out.length; i++) { const x = 2 * rnd() - 1, y = a * (x - x2) + b * y1 + c * y2; x2 = x1; x1 = x; y2 = y1; y1 = y; out[i] += y; } }
function struck(out, drive, hz, dies, g) { const r = Math.exp(-1 / (dies * RATE)), w = TAU * hz / RATE, b = 2 * r * Math.cos(w), c = -r * r, a = g * Math.sin(w); let y1 = 0, y2 = 0; for (let i = 0; i < out.length; i++) { const y = a * drive[i] + b * y1 + c * y2; y2 = y1; y1 = y; out[i] += y; } }
const even = (x, to) => { let s = 0; for (const v of x) s += v * v; const g = to / Math.sqrt(s / x.length + 1e-20); for (let i = 0; i < x.length; i++) x[i] *= g; return x; };

/** What the wheels of a wagon's bogie `b` (0 or 1) make of the rail in `seconds`, no two alike: rough or smooth, and a few of them ring. */
export function bogieNoise(w, b, { seconds, speed = 19 }) {
    const rnd = dice(w.seed * 2 + b + 0.5), n = Math.round(seconds * RATE), out = new Float32Array(n), k = speed / 19, rough = 2 ** (2 * rnd() - 1), turn = speed / (0.46 * TAU);
    // Rough on rough: low from the sleepers and the rail, higher the faster and the emptier.
    hum(out, rnd, 95 * k ** 0.3, 90, 0.42 * w.weight ** 0.3); hum(out, rnd, 270, 260, 0.5 * rough ** 0.4); hum(out, rnd, 690 * k ** 0.5, 560, 0.6 * rough); hum(out, rnd, 1500 * k ** 0.6, 900, 0.24 * rough * w.wheels ** 0.4);
    { const top = 1 - Math.exp(-TAU * 1300 * k ** 0.6 * w.wheels ** 0.3 / RATE); let a = 0; for (let i = 0; i < n; i++) { a += (out[i] - a) * top; out[i] = a * 1.25; } }
    // Wheels ring in tones of their own, once in their turn more than less.
    for (let q = 0; q < 4; q++) { const one = new Float32Array(n), p = rnd() * TAU, f = turn * (0.98 + 0.04 * rnd()), up = 2 ** (1.7 * rnd()); hum(one, rnd, 1450 * up, 9, 0.4 * w.wheels * rnd() ** 3 / up ** 0.8); for (let i = 0; i < n; i++) out[i] += one[i] * (0.6 + 0.5 * Math.sin(TAU * f * i / RATE + p)); }
    // A flat place knocks every time round.
    if (w.flat && b === 0) { let low = 0; for (let t = rnd() / turn; t < seconds - 0.05; t += 1 / turn) { const i0 = Math.round(t * RATE); for (let i = 0; i < 0.03 * RATE; i++) { low += (2 * rnd() - 1 - low) * 0.25; const u = i / RATE; out[i0 + i] += w.flat * (2.6 * Math.sin(TAU * 118 * u) * Math.exp(-u / 0.009) + 1.6 * low * Math.exp(-u / 0.003)); } } }
    return out;
}

/** What a wagon's body makes of it: shaken by `blows` [{ at, hard }] and by the rolling, with what is loose on it and a brake that rubs. */
export function wagonNoise(w, { seconds, speed = 19, blows = [] }) {
    const rnd = dice(w.seed), n = Math.round(seconds * RATE), out = new Float32Array(n), turn = speed / (0.46 * TAU), roll = new Float32Array(n); hum(roll, rnd, 120, 180, 0.8);
    const drive = new Float32Array(n), knock = (at, hard) => { const i0 = Math.round(at * RATE); for (let i = 0; i < 90; i++) if (i0 + i >= 0 && i0 + i < n) drive[i0 + i] += hard * Math.sin(Math.PI * i / 90) * 0.015; }; for (const b of blows) knock(b.at, b.hard);
    if (w.flat) for (let t = rnd() / turn; t < seconds; t += 1 / turn) { knock(t, 1.7 * w.flat); knock(t + 0.012, -0.6 * w.flat); }
    { let low = 0; for (let i = 0; i < n; i++) { low += (roll[i] - low) * 0.05; drive[i] += low * 0.0018; } }
    w.notes.forEach((hz, i) => struck(out, drive, hz, w.dies * (0.7 + 0.6 * rnd()) * (w.notes[0] / hz) ** 0.4, w.body * (hz < 90 ? hz / 90 : 1) / (1 + 0.16 * i)));
    // What is loose jumps when it is shaken: chains, a door, a coupling.
    if (w.loose) { const tones = Array.from({ length: 7 }, () => 900 * 2 ** (2.6 * rnd())); for (const b of blows) for (let q = 0, m = Math.round(w.loose * 9 * rnd() * b.hard); q < m; q++) { const i0 = Math.round((b.at + 0.004 + 0.22 * rnd() ** 1.6) * RATE), hz = tones[Math.floor(rnd() * 7)], g = 0.5 * rnd() ** 2, dies = 0.004 + 0.02 * rnd(); for (let i = Math.max(0, -i0); i < dies * 6 * RATE && i0 + i < n; i++) { const t = i / RATE; out[i0 + i] += g * Math.sin(TAU * hz * t) * Math.exp(-t / dies) * Math.min(1, t / 0.0003); } } }
    // A brake that rubs: it takes hold and lets go.
    if (w.squeal) { let p = 0, a = 0, hold = 0, on = 0; for (let i = 0; i < n; i++) { if (i >= on) { hold = rnd() < 0.55 ? 0.25 + 0.6 * rnd() : 0; on = i + (0.3 + 1.6 * rnd()) * RATE; } a += (hold - a) * 0.0003; p += TAU * w.squeal * (1 + 0.004 * Math.sin(TAU * 5.3 * i / RATE)) / RATE; out[i] += a * 0.5 * (Math.sin(p) + 0.3 * Math.sin(2.01 * p)); } }
    return out;
}

/** A diesel that pulls: `turns` a minute, sixteen pistons no two alike, their pipe, a turbine that whines over them. */
export function engineNoise({ seconds, turns = 880, load = 1, seed = 1 }) {
    const rnd = dice(seed), n = Math.round(seconds * RATE), out = new Float32Array(n), drive = new Float32Array(n), fire = Array.from({ length: 16 }, () => 0.7 + 0.6 * rnd()), late = fire.map(() => (rnd() - 0.5) * 0.0012); let sway = 0;
    for (let t = 0, k = 0; t < seconds; k++) { sway += (rnd() - 0.5) * 0.004 - sway * 0.02; t += 120 / turns / 16 * (1 + sway); const i0 = Math.round((t + late[k % 16]) * RATE), g = fire[k % 16] * (0.9 + 0.2 * rnd()); for (let i = 0; i < 200; i++) if (i0 + i < n && i0 + i >= 0) drive[i0 + i] += g * Math.sin(Math.PI * i / 200) ** 2 * (1 - 0.5 * i / 200); }
    let mean = 0; for (let i = 0; i < n; i++) { mean += (drive[i] - mean) * 0.0008; drive[i] -= mean; } for (const [hz, dies, g] of [[44, 0.05, 1.3], [79, 0.035, 1], [131, 0.022, 0.8], [212, 0.014, 0.5], [390, 0.008, 0.3], [760, 0.004, 0.16]]) struck(out, drive, hz, dies, g);
    even(out, 1); const fan = new Float32Array(n); hum(fan, rnd, 520, 420, 0.5); hum(fan, rnd, 1500, 1300, 0.35); // The turbine's one clear tone is what falls most plainly as it goes by.
    let p = 0, q = 0, slow = 0; for (let i = 0; i < n; i++) { slow += (rnd() - 0.5 - slow) * 0.0002; p += TAU * turns * 1.44 * (1 + 0.5 * slow) / RATE; q += TAU * 172 / RATE; out[i] = load * 0.8 * out[i] + 0.45 * fan[i] + load * (0.95 * Math.sin(p) + 0.1 * Math.sin(2 * p + 1)) + 0.1 * Math.sin(q) + 0.05 * Math.sin(3 * q); }
    return out;
}

/** The horn: `notes` in Hz together, blown at `calls` [[from, how long], ...]. The breath in it comes up, and the reeds with it, a little flat at first. */
export function horn({ notes = [277, 349, 440], calls = [[0, 1.6]], seed = 1 } = {}) {
    const rnd = dice(seed), seconds = calls.reduce((m, [a, b]) => Math.max(m, a + b), 0) + 0.5, n = Math.round(seconds * RATE), out = new Float32Array(n), HI = 26;
    for (const [from, long] of calls) for (const [e, hz] of notes.entries()) {
        const start = from + 0.02 * e * rnd(), i0 = Math.round(start * RATE), m = Math.round((long + 0.3) * RATE), parts = Array.from({ length: HI }, (_, k) => ({ g: 1 / (k + 1) ** 0.75 * (0.7 + 0.6 * rnd()) * (k < 6 ? 1 : 0.86 ** (k - 5)), k: k + 1 })); let p = 0, blow = 0, rough = 0;
        for (let i = 0; i < m && i0 + i < n; i++) { const t = i / RATE, want = t < long ? 1 : 0; blow += (want - blow) * (want ? 0.0004 : 0.0007); rough += (rnd() - 0.5 - rough) * 0.004; p += TAU * hz * (0.962 + 0.038 * blow + rough * 0.012) / RATE; let v = 0; if (blow > 1e-4) { const s1 = Math.sin(p), c2 = 2 * Math.cos(p); let a = 0, b = s1, soft = 1; const keep = 0.8 + 0.2 * blow; for (let k = 0; k < HI; k++) { v += b * parts[k].g * soft; soft *= keep; const c = c2 * b - a; a = b; b = c; } } out[i0 + i] += v * blow ** 1.3; }
    }
    return even(out, 1);
}

// What a blow on the rail is after `d` m of steel, up to where it is heard: tones that bend the rail run faster the higher they are.
const LONG = 1 << 16, G = fft(LONG), DULL = (hz) => 0.009 + 0.03 / (1 + (hz / 300) ** 2) + 0.02 * (hz / 2000) ** 1.6;
/** What a blow is after `d` metres of rail, from the moment it falls: { clip, late } with `late` s before anything comes. */
export function throughSteel(d, { seed = 1, long = 0.9 } = {}) {
    const rnd = dice(seed), re = new Float32Array(LONG), im = new Float32Array(LONG), late = Math.max(0, d / 3050 - 0.004), own = Array.from({ length: 24 }, () => 0.4 + 1.2 * rnd());
    for (let k = 1; k < LONG / 2; k++) {
        const hz = k * RATE / LONG; if (hz < 90 || hz > 12000) continue; const w = TAU * hz, speed = 1 / Math.sqrt(1 / (18.1 * 18.1 * w) + 1 / 3050 ** 2), o = Math.log2(hz / 90) * 3.2, i = Math.floor(o), fine = own[i % 24] * (1 - o + i) + own[(i + 1) % 24] * (o - i);
        const g = fine * 10 ** (-DULL(hz) * d / 20) / (1 + (300 / hz) ** 2) / (1 + (hz / 5200) ** 2), p = -w * (d / speed - late - 0.003); re[k] = g * Math.cos(p); im[k] = g * Math.sin(p); re[LONG - k] = re[k]; im[LONG - k] = -im[k];
    }
    G(im, re); const n = Math.round(long * RATE), clip = new Float32Array(n); for (let i = 0; i < n; i++) clip[i] = re[i] / LONG * 40 * Math.min(1, i / 60, (n - i) / 4000); return { clip, late };
}

/**
 * A train on its way past x = 0: its nose there `at` s, going `way` (1 to the right), on a line `z` m before us (rails at height `rail`).
 * `every` m a joint, the first at `first`; `worn` [[x, gap], ...] the bad ones, 3 a very bad one: it is these whose beat one makes out in the rail
 * from far off, where all the others run together into a hiss. `send(field)` is what comes through the air, `sing(field)` through the rail, heard beside us.
 */
export function ride(train, { speed = 19, at = 60, way = 1, z = -4, rail = 0.35, every = 18.3, first = 2.4, worn = [], near = 520, seed = 1 } = {}) {
    const rnd = dice(seed), nose = (t) => (t - at) * speed * way, joints = []; for (let i = -Math.ceil(1700 / every); i * every < 1700; i++) joints.push({ x: first + i * every, gap: i === 0 ? 1.2 : 0.2 + 0.5 * rnd() ** 3, seed: 1 + Math.floor(rnd() * 9000) });
    for (const [x, gap] of worn) joints.reduce((a, b) => (Math.abs(b.x - x) < Math.abs(a.x - x) ? b : a)).gap = gap;
    const when = (m, x) => at + (way * x + m) / speed, axles = train.wagons.flatMap((w) => w.axles.map((a) => ({ m: w.from + a, w, own: 0.85 + 0.3 * rnd() }))), middle = (w) => w.from + w.long / 2;
    return {
        joints, axles, over: at + train.long / speed,
        /** Where wagon `i` is, `high` m up. */
        path: (i, high = 1) => (t) => [nose(t) - way * middle(train.wagons[i]), high, z],
        /** Each wheel into each joint: when. */
        blows: (j) => axles.map((a) => ({ at: when(a.m, j.x), hard: a.w.weight ** 0.5 * a.own, w: a.w })),
        send(field, { rolling = 0.8, body = 0.55, blows = 1.9, engine = 1.6 } = {}) {
            for (const w of train.wagons) {
                const mid = when(middle(w), 0), from = Math.max(0, mid - near / speed), to = Math.min(field.seconds, mid + near / speed); if (to <= from) continue; const hits = []; for (const a of w.axles) for (const j of joints) { const t = when(w.from + a, j.x) - from; if (t > 0 && t < to - from) hits.push({ at: t, hard: j.gap * (0.6 + 0.5 * rnd()) }); }
                const goes = (sound, path, level) => { const k = Math.round(1.5 * RATE); for (let i = 0; i < k; i++) { const g = (i / k) ** 2; if (from > 0) sound[i] *= g; if (to < field.seconds) sound[sound.length - 1 - i] *= g; } field.move({ sound, at: from, path, level }); };
                goes(wagonNoise(w, { seconds: to - from, speed, blows: hits }), this.path(w.i, 1.6), body);
                for (const b of [0, 1]) { const some = w.axles.slice(b * w.axles.length / 2, (b + 1) * w.axles.length / 2), m = w.from + some.reduce((s, a) => s + a, 0) / some.length; goes(bogieNoise(w, b, { seconds: to - from, speed }), (t) => [nose(t) - way * m, 0.45, z], rolling); }
                if (w.kind === 'engine') field.move({ sound: engineNoise({ seconds: field.seconds, turns: 880 - 27 * w.i, load: 1 - 0.25 * w.i, seed: w.seed }), at: 0, path: this.path(w.i, 3.6), level: engine });
            }
            for (const j of joints) { if (Math.abs(j.x) > near) continue; const clips = [0.4, 1, 1.5].map((weight, i) => clack({ weight, gap: j.gap, seed: j.seed + i })); field.knock([j.x, rail, z], clips, this.blows(j).map((b) => ({ at: b.at, which: b.w.weight < 0.6 ? 0 : b.w.weight < 1.25 ? 1 : 2, level: blows * b.hard * 2.2 }))); }
        },
        /** `far` m of rail are listened to. What it gives off is heard from the piece of it before us. */
        sing(field, { level = 1, far = 1500 } = {}) {
            for (const j of joints) { const d = Math.abs(j.x); if (d > far || d < 6) continue; const { clip, late } = throughSteel(d, { seed: j.seed }); field.knock([0, rail, z], [clip], this.blows(j).map((b) => ({ at: b.at + late, level: level * b.hard * j.gap }))); }
            // And all the rest of the way between the joints: rolling, worn down to the tones that last.
            const n = Math.round(field.seconds * RATE), out = new Float32Array(n), r2 = dice(seed + 7), BANDS = 13; for (let q = 0; q < BANDS; q++) {
                const hz = 420 * 2 ** (q * 0.31), one = new Float32Array(n), dull = DULL(hz), wide = hz * 0.035; hum(one, r2, hz * (0.97 + 0.06 * r2()), wide, 1); let a = r2(), b = r2(); const step = Math.round((0.5 + r2()) * RATE / 64), much = (i) => { const x = nose(i * 64 / RATE) * way, tail = x - train.long, d = x < 0 ? -x : tail > 0 ? tail : 0, u = (i % step) / step, s = a + (b - a) * u * u * (3 - 2 * u); return d > far * 1.2 ? 0 : 10 ** (-dull * d / 20) * (0.25 + 1.1 * s * s) * 0.022 / (1 + (hz / 3000) ** 2); };
                for (let i = 0, g = much(0); i * 64 < n; i++) { if (i && i % step === 0) { a = b; b = r2(); } const to = much(i + 1 - ((i + 1) % step === 0 ? 1 : 0)); for (let k = 0; k < 64 && i * 64 + k < n; k++) out[i * 64 + k] += one[i * 64 + k] * (g + (to - g) * k / 64); g = to; }
            }
            field.move({ sound: out, path: () => [0, rail, z], level });
        },
    };
}
