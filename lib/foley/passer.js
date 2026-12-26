// passer.js — somebody who goes by, and what they have with them, known by ear.
//
//   import { bottles, passer, trolley } from '/lib/foley/passer.js';
//   const he = passer({ kg: 78, shoes: 'leather', loose: 'L', seed: 4 });                       // the plate on the left heel is loose: it clicks
//   const steps = he.go(street, (t) => [40 - 1.3 * t, 0, -2], { from: 0, to: 30, with: [bottles({ many: 3 })] });
//   he.go(street, way, { from: 50, to: 70, with: [trolley()] });                                // the same shoes, and a suitcase
//
// `way(t)` is where they are, and all else follows from it: how long a step is and how often it comes, when they run, when they stand. One knows
// somebody again by what does not change: weight, sole, the foot that is put down harder, the time of the step. And what is carried is heard because it is
// carried: it swings and knocks after each step, or rolls as fast as they go, and stops when they stop. `street` is anything with createField's `move` and `knock`.
// Pascals at 1 m, 48 kHz, as touch.js; the same `seed` is the same person.
import { band } from '/lib/foley/foley.js';
import { someone } from '/lib/foley/someone.js';
import { bar, cup, dice, disc, knock, lay, panel } from '/lib/foley/touch.js';
import { RATE } from '/lib/sing/voice.js';

const TAU = 2 * Math.PI, clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v)), mix = (a, b, k) => a + (b - a) * k, blank = (s) => new Float32Array(Math.max(1, Math.round(s * RATE)));
/** Cut off where nothing is left of it. */
const trim = (x) => { let p = 0; for (const v of x) p = Math.max(p, Math.abs(v)); let n = x.length; while (n > 1 && Math.abs(x[n - 1]) < p * 0.002) n--; const out = x.slice(0, n), m = Math.min(400, n); for (let i = 0; i < m; i++) out[n - 1 - i] *= i / m; return out; };

/** Paving: slabs `slab` m long that lie in sand, so that a step on them is a scuff and a click and the boom of it stays in the ground. */
export function pavement({ slab = 0.6 } = {}) { return { slab, boards: { ...panel({ of: 'stone', long: 0.32, wide: 0.28, thick: 0.09, rests: 0.6 }), skin: 9e9 }, under: () => ({ sound: new Float32Array(1), slips: [] }) }; }
const dry = (x) => { let a = 0, b = 0; const k = 1 - Math.exp(-TAU * 330 / RATE); return x.map((v) => { a += (v - a) * k; const u = v - a; b += (u - b) * k; return (u - b) * 3; }); };

/** How long a step is at `v` m/s, for legs `leg` times a grown man's: walking, and over 2.1 m/s running. */
export const strideAt = (v, leg = 1) => (v < 2.1 ? 0.41 + 0.26 * v : 0.35 * v + 0.03) * leg;
/** When each foot comes down on the way: [{ at, place, v, runs, foot: 'L' or 'R', last }]. `last` is the foot that is put beside the other when they stand. */
export function steps(way, { from = 0, to, leg = 1, uneven = 0.02, limp = 0, seed = 1 }) {
    const hz = 200, r = dice(seed + 0.4), out = []; let phase = 0.6, side = 0, goes = false; const speed = (t) => { const a = way(Math.max(from, t - 0.06)), b = way(Math.min(to, t + 0.06)); return Math.hypot(b[0] - a[0], b[2] - a[2]) / Math.max(1e-6, Math.min(to, t + 0.06) - Math.max(from, t - 0.06)); };
    const down = (t, v, last) => { const at = t + uneven * (r() - 0.5) * 2 + (side ? limp * 0.12 : 0); out.push({ at, place: way(Math.min(to, Math.max(from, at))), v, runs: v > 2.1, foot: side ? 'R' : 'L', last }); side = 1 - side; };
    for (let t = from; t < to; t += 1 / hz) { const v = speed(t); if (v < 0.12) { if (goes && phase > 0.2) down(t + 0.12, 0.35, true); goes = false; phase = 0.7; continue; } goes = true; phase += v / strideAt(v, leg) / hz; if (phase >= 1) { phase -= 1; down(t, v, false); } }
    return out;
}

/**
 * Somebody: `shoes` null for soft soles or what the heel is of ('leather', 'wood'); `loose` 'L' or 'R', a heel whose steel plate has come loose; `heavy` how much harder than need be they tread;
 * `drag` how much the soles are not lifted; `leg` how long; `limp` how late the right foot comes.
 */
export function passer({ kg = 72, shoes = 'leather', loose = null, heavy = 1, drag = 0.15, leg = 1, limp = 0, coat = 0.5, on = pavement(), seed = 1 } = {}) {
    const body = someone({ kg, shoes, coat, seed }), made = new Map(), nail = { ...bar({ of: 'steel', long: 0.062, wide: 0.05, thick: 0.002 }), skin: 6e10 }, tread = (foot, how, k) => {
        const key = `${foot}${how}${k}`; if (made.has(key)) return made.get(key); const s = seed * 3.1 + k * 0.77 + (foot === 'R' ? 40 : 0) + how.length, r = dice(s), out = blank(0.6), own = foot === 'R' ? 0.88 : 1;
        // Shoes that run come down flat and hard, and push off; one that stands still is put there.
        lay(out, dry(body.foot(on, { care: how === 'stands' ? 0.4 : how === 'runs' ? 0 : 0.1, hurry: how === 'runs' ? 1 : 0.3, seed: s }).sound), 0, 0.42 * own * (how === 'runs' ? 1.9 : how === 'stands' ? 0.5 : 1));
        // Sand and dust are under every sole: they are crushed when the heel comes, and again, longer and lower, when the rest of the shoe is slapped down. It is most of a step.
        const crush = (at, hz, dies, a) => { const lo = band(hz * 0.5, hz * 0.6), mid = band(hz * 1.25, hz * 1.3), top = band(hz * 4, hz * 4.5), m = Math.round(dies * 7 * RATE); let grain = 0; for (let i = 0, j = Math.round(at * RATE); i < m && j + i < out.length; i++) { const u = i / RATE; if (r() < 0.16) grain = (r() - 0.5) * 2; grain *= 0.8; const w = 0.5 * (r() * 2 - 1) + grain, e = a * Math.min(1, i / 40) * (0.75 * Math.exp(-u / dies) + 0.25 * Math.exp(-u / dies / 2.6)); out[j + i] += e * (2.1 * lo(w) + 2.3 * mid(w) + 0.85 * top(w)); } };
        const force = own * (how === 'runs' ? 1.9 : how === 'stands' ? 0.4 : 1), rolls = how === 'runs' ? 0.022 : 0.085 + 0.03 * r(); crush(0.03, shoes && how !== 'runs' ? 640 : 420, shoes && how !== 'runs' ? 0.009 : 0.018, force * (shoes ? 0.19 : 0.05)); crush(0.03 + rolls, shoes ? 480 : 360, 0.03, force * (shoes ? 0.055 : 0.03));
        // And between the two, and after, the shoe rolls over it and leaves: never nothing, or it is two blocks of wood.
        { const lo = band(300, 420), mid = band(900, 1100), e0 = force * (shoes ? 0.03 : 0.016), m = Math.round((how === 'runs' ? 0.16 : 0.3) * RATE); let bump = 1, to = 1; for (let i = 0, j = Math.round(0.034 * RATE); i < m && j + i < out.length; i++) { if (i % 500 === 0) to = 0.4 + 1.2 * r(); bump += (to - bump) * 0.004; const w = r() * 2 - 1; out[j + i] += e0 * bump * (1 - i / m) ** 1.3 * Math.min(1, i / 200) * (2.4 * lo(w) + 1.4 * mid(w)); } }
        const f = band(shoes ? 1900 : 1150, 1700), g = band(4200, 3600), long = how === 'runs' ? 0.05 : 0.06 + 0.12 * drag; for (let i = 0, n = long * RATE; i < n; i++) { const u = i / n, w = r() * 2 - 1; out[Math.round(0.07 * RATE) + i] += (0.004 + 0.02 * drag) * (how === 'runs' ? 2.4 : 1) * Math.sin(Math.PI * u) ** 1.5 * (0.5 + r()) * (f(w) + 0.4 * g(w)); }
        if (loose === foot) lay(out, knock(nail, on.boards, { speed: how === 'runs' ? 1.1 : how === 'stands' ? 0.25 : 0.62, mass: 0.03, round: 0.002, held: [0.018, 0.03], seconds: 0.25, seed: seed + 0.2 }), 0.028, 0.42);
        made.set(key, trim(out)); return made.get(key);
    };
    /** Goes the `way` from `from` to `to` s, with what they have with them; heard in `street`. Gives the steps. */
    function go(street, way, { from = 0, to, with: has = [], level = 1, soft = 0 } = {}) {
        const list = steps(way, { from, to, leg, limp, seed }), r = dice(seed + from); let k = 0;
        for (const s of list) { const how = s.last ? 'stands' : s.runs ? 'runs' : 'walks'; street.knock([s.place[0], 0.04, s.place[2]], [tread(s.foot, how, Math.floor(r() * 5))], [{ at: s.at - 0.03, level: level * heavy * (0.75 + 0.35 * r()) * (s.runs || s.last ? 1 : 0.55 + 0.33 * s.v) * (1 - 0.7 * soft) }]); s.hard = (s.runs ? 1.8 : s.last ? 0.35 : 0.5 + 0.37 * s.v) * heavy; s.n = k++; }
        for (const t of has) t({ street, steps: list, way, from, to, level, on, dice: dice(seed * 1.7 + from + 0.3) }); return list;
    }
    return { go, body, on, tread };
}

// ---- what is carried: each is given the steps, and answers them.
const kept = (n, make) => { let l = null; return () => (l ??= Array.from({ length: n }, (_, i) => trim(make(i)))); }, near = (s, w) => [s.place[0] + w[0], w[1], s.place[2] + w[2]];

/** Keys, or a tag and a buckle: small metal that swings and meets itself after each step. */
export function keys({ many = 4, loud = 1, high = 0.95, of = 'brass' } = {}) {
    const clips = kept(7, (i) => { const r = dice(i + 0.3), a = bar({ of, long: 0.05 + 0.012 * r(), wide: 0.018, thick: 0.0022 }), b = bar({ of: 'steel', long: 0.045 + 0.02 * r(), wide: 0.02, thick: 0.002 }); return knock(a, b, { speed: 0.25, mass: 0.006, round: 0.001, held: [0.035 + 0.05 * r(), 0.03], seconds: 0.3, seed: i }); });
    return ({ street, steps: list, dice: r, level }) => { for (const s of list) for (let k = 0, n = Math.round(many * (0.4 + 0.5 * s.hard) * (0.5 + r())); k < n; k++) street.knock(near(s, [0, high, 0.1]), [clips()[Math.floor(r() * 7)]], [{ at: s.at + 0.05 + 0.16 * r() ** 1.3 * (1 + 0.5 * k / n), level: 0.45 * level * loud * s.hard * (0.25 + 0.9 * r() ** 2) }]); };
}
/** Full bottles in a bag, by somebody who would rather they were not heard: two or three touches, low and soon over, at every other step. */
export function bottles({ many = 3, full = 0.92, loud = 1, high = 0.4 } = {}) {
    const clips = kept(6, (i) => { const r = dice(i + 0.9), one = (k) => cup({ of: 'glass', wide: 0.074 + 0.004 * k, tall: 0.23, thick: 0.0032, full: full - 0.03 * k }); return knock(one(r()), one(1 + r()), { speed: 0.13, mass: 0.35, round: 0.03, held: [0.06, 0.045], seconds: 0.4, seed: i }); });
    return ({ street, steps: list, dice: r, level }) => { for (const s of list) { const n = s.foot === 'L' ? 1 + Math.floor(r() * (many - 0.6)) : r() < 0.35 ? 1 : 0; for (let k = 0; k < n; k++) street.knock(near(s, [0, high, 0.15]), [clips()[Math.floor(r() * 6)]], [{ at: s.at + 0.09 + 0.07 * k + 0.05 * r(), level: 0.5 * level * loud * s.hard * (0.35 + 0.8 * r()) }]); } };
}
/** One bump of a cello in its bag, and its open strings, which say so: a sound of its own for when it is set down. */
export function cello({ hard = 1, seconds = 3.2, seed = 1 } = {}) {
    const r = dice(seed + 0.6), out = blank(seconds), wood = panel({ of: 'pine', long: 0.75, wide: 0.4, thick: 0.0042, rests: 0.07 }), fist = { ...bar({ of: 'hand', long: 0.12, wide: 0.1, thick: 0.08 }), skin: 4e6 }; lay(out, knock(fist, wood, { speed: 0.3 * hard, mass: 0.5, round: 0.05, held: [0.4, 0.09], seconds: 0.6, seed }), 0, 0.5);
    // C, G, D, A: each a string of its harmonics, the box between them and the air.
    for (const [i, f0] of [65.4, 98, 146.8, 220].entries()) { const much = 0.016 * hard * (0.6 + 0.7 * r()); for (let h = 1; h < 14; h++) { const hz = f0 * h * Math.sqrt(1 + 1.2e-4 * h * h), box = 1 / (1 + (90 / hz) ** 3) / (1 + (hz / 950) ** 1.8), dies = (1.5 - 0.2 * i) / (1 + 0.22 * h), a = much * box * Math.abs(Math.sin(Math.PI * h * (0.31 + 0.07 * i))) / h ** 0.5, p0 = r() * TAU; for (let k = 0, n = Math.min(out.length, dies * 6 * RATE); k < n; k++) out[k] += a * Math.sin(p0 + TAU * hz * k / RATE) * Math.exp(-k / RATE / dies) * Math.min(1, k / 300); } }
    return out;
}
/** A cello on somebody's back, that is too big for the way they walk: it knocks against them at every other step or so. */
export function onBack({ loud = 1 } = {}) { const clips = kept(5, (i) => cello({ hard: 0.5 + 0.12 * i, seconds: 2.4, seed: i + 1 })); return ({ street, steps: list, dice: r, level }) => { for (const s of list) if (s.foot === 'R' || r() < 0.12) street.knock(near(s, [0, 1.2, 0.2]), [clips()[Math.floor(r() * 5)]], [{ at: s.at + 0.1 + 0.04 * r(), level: level * loud * s.hard * (0.5 + 0.7 * r()) }]); }; }

/** What two hard wheels do on paving: they grumble as fast as they go, and fall into every joint. `speed(t)` m/s, `along(t)` m gone; `body` what they are fixed to. */
export function rolling({ seconds, speed, along, slab = 0.6, body = panel({ of: 'shell', long: 0.6, wide: 0.4, thick: 0.0022, rests: 0.13 }), rough = 1, seed = 1 }) {
    const r = dice(seed + 0.8), n = Math.round(seconds * RATE), out = new Float32Array(n), low = band(230, 170), mid = band(640, 480), top = band(1700, 1500), wheel = { ...bar({ of: 'hand', long: 0.05, wide: 0.05, thick: 0.03 }), skin: 6e8 }, stone = pavement().boards;
    const falls = Array.from({ length: 6 }, (_, i) => { const x = blank(0.4); lay(x, knock(wheel, body, { speed: 0.5, mass: 0.35, round: 0.012, held: [0.2, 0.05], seconds: 0.35, seed: seed + i }), 0, 0.09); lay(x, dry(knock(wheel, stone, { speed: 0.5, mass: 0.1, round: 0.004, held: [0.2, 0.05], seconds: 0.2, seed: seed + i })), 0, 0.5); const hit = band(1100, 1300), hollow = band(420, 160); for (let k = 0; k < 0.09 * RATE; k++) { const w = r() * 2 - 1, e = Math.min(1, k / 30); x[k] += 0.3 * e * Math.exp(-k / 330) * hit(w) + 0.5 * e * Math.exp(-k / 900) * hollow(w); } return x; });
    let v = 0, a = 0, grit = 0, last = Math.floor(along(0) / slab);
    for (let i = 0; i < n; i++) {
        if (i % 64 === 0) { const t = i / RATE; v = Math.abs(speed(t)); a = 0.055 * rough * (v / 1.4) ** 1.35; const j = Math.floor(along(t) / slab); if (j !== last) { last = j; for (const e of [0, 0.004 + 0.012 * r()]) lay(out, falls[Math.floor(r() * 6)], t + e, rough * Math.min(1.8, v / 1.4) * (0.55 + 0.7 * dice(j * 1.3 + 9)())); } }
        // (The grain of the stone comes as often as it is gone over: slow, it is single knocks; quick, a growl.)
        if (r() < v * 210 / RATE) grit += (r() - 0.5) * 9; const w = grit + 0.22 * (r() * 2 - 1); grit *= 0.72; out[i] += a * (1.1 * low(w) + 1.3 * mid(w) + 0.7 * top(w));
    }
    return out;
}
const goesOf = (way, from, to) => { const hz = 50, n = Math.ceil((to - from) * hz) + 2, v = new Float32Array(n), d = new Float32Array(n); for (let i = 1; i < n; i++) { const a = way(from + (i - 1) / hz), b = way(Math.min(to, from + i / hz)); d[i] = d[i - 1] + Math.hypot(b[0] - a[0], b[2] - a[2]); } for (let i = 0; i < n; i++) v[i] = (d[Math.min(n - 1, i + 4)] - d[Math.max(0, i - 4)]) * hz / (Math.min(n - 1, i + 4) - Math.max(0, i - 4)); const read = (l) => (t) => { const x = clamp(t * hz, 0, n - 1.01), i = Math.floor(x); return mix(l[i], l[i + 1], x - i); }; return { speed: read(v), along: read(d) }; };
/** A suitcase on wheels, pulled behind. */
export function trolley({ loud = 1, rough = 1, seed = 1 } = {}) { return ({ street, way, from, to, level, on }) => street.move({ at: from, sound: rolling({ seconds: to - from, ...goesOf(way, from, to), slab: on.slab ?? 0.6, rough, seed }), path: (t) => { const p = way(clamp(t - 0.5, from, to)); return [p[0], 0.15, p[2]]; }, level: level * loud }); }
/** A dog on a lead, before them: nails on stone in the four of a trot, and the tag on its collar. `way` it goes itself, or `ahead` s before who has the lead. */
export function dog({ kg = 9, tag = 1, ahead = 0.8, way: own = null, loud = 1, seed = 1 } = {}) {
    const claws = kept(8, (i) => dry(knock({ ...bar({ of: 'shell', long: 0.012, wide: 0.004, thick: 0.003 }), skin: 9e9 }, pavement().boards, { speed: 0.5 + 0.1 * (i % 3), mass: 0.004 * Math.sqrt(kg / 9), round: 0.0012, held: [0.003, 0.02], seconds: 0.08, seed: seed + i }))), rings = kept(5, (i) => { const a = disc({ of: 'brass', wide: 0.026, thick: 0.0014, arch: 1 }); return knock(a, disc({ of: 'steel', wide: 0.022, thick: 0.002, arch: 1 }), { speed: 0.3, mass: 0.003, round: 0.001, held: [0.05 + 0.02 * i, 0.03], seconds: 0.3, seed: seed + i }); });
    return ({ street, way, from, to, level, dice: r }) => {
        const path = own ?? ((t) => way(clamp(t + ahead, from, to))), g = goesOf(path, from, to); let phase = 0;
        for (let t = 0; t < to - from; t += 0.005) { const v = g.speed(t), was = phase; if (v < 0.15) continue; phase += (1.1 + 0.85 * v) * 0.005; for (const [k, off] of [0, 0.06, 0.5, 0.55].entries()) if (Math.floor(phase - off) > Math.floor(was - off)) { const p = path(from + t), at = from + t + 0.012 * r(); for (let c = 0, n = 1 + Math.floor(r() * 2.4); c < n; c++) street.knock([p[0], 0.02, p[2]], [claws()[Math.floor(r() * 8)]], [{ at: at + 0.006 * c * r(), level: level * loud * 1.1 * (0.4 + 0.7 * r()) }]); if (k % 2 === 0 && tag) street.knock([p[0], 0.35, p[2]], [rings()[Math.floor(r() * 5)]], [{ at: at + 0.05 + 0.05 * r(), level: level * loud * tag * (0.3 + 0.8 * r()) }]); } }
    };
}
/** A dog that shakes itself from its ears to its tail: the skin claps, the tag goes round. */
export function shakes({ seconds = 1.1, seed = 1 } = {}) {
    const r = dice(seed + 0.2), out = blank(seconds + 0.3), f = band(520, 700), g = band(1600, 1700), rate = 11; for (let i = 0; i < seconds * RATE; i++) { const t = i / RATE, u = t / seconds, e = Math.sin(Math.PI * u ** 0.6) ** 1.2, p = (t * rate * (1 - 0.15 * u)) % 0.5 * 2, w = r() * 2 - 1; out[i] = 0.09 * e * Math.exp(-p * 7) * Math.min(1, p * 30) * (f(w) * 1.6 + g(w)); }
    const a = disc({ of: 'brass', wide: 0.026, thick: 0.0014, arch: 1 }), b = disc({ of: 'steel', wide: 0.022, thick: 0.002, arch: 1 }), c = [0, 1, 2].map((s) => knock(a, b, { speed: 0.5, mass: 0.003, round: 0.001, held: [0.05, 0.03], seconds: 0.25, seed: seed + s })); for (let t = 0.05; t < seconds; t += 0.5 / rate * (0.8 + 0.4 * r())) lay(out, c[Math.floor(r() * 3)], t, 1.4 * Math.sin(Math.PI * (t / seconds) ** 0.6)); return out;
}
/** A bicycle: its tyres, a mudguard that is loose, and the pawls that tick whenever it is let run. `pedals(t)` true while it is trodden. */
export function bicycle({ way, from, to, pedals = () => false, rattles = 1, slab = 4.2, seed = 1 }) {
    const g = goesOf(way, from, to), r = dice(seed + 0.5), seconds = to - from, out = blank(seconds), guard = panel({ of: 'steel', long: 0.5, wide: 0.06, thick: 0.0007, rests: 0.05 }), stay = bar({ of: 'steel', long: 0.2, wide: 0.004, thick: 0.004 }), hits = [0, 1, 2].map((i) => trim(knock(guard, stay, { speed: 0.35, mass: 0.02, round: 0.002, held: [0.045, 0.03], seconds: 0.3, seed: seed + i })).map((v) => v * 0.16)), low = band(480, 420), top = band(2600, 2600); let turn = 0, last = 0, rub = 0;
    for (let i = 0; i < out.length; i++) {
        const t = i / RATE; if (i % 64 === 0) { const v = g.speed(t); rub = 0.011 * (v / 5) ** 1.4; const j = Math.floor(g.along(t) / slab); if (j !== last) { last = j; for (let k = 0, n = 1 + Math.floor(3 * r()); k < n; k++) lay(out, hits[k % 3], t + 0.035 * k * (0.7 + r()), rattles * v / 5 * (0.3 + 0.7 * r()) / (1 + k)); }
            if (!pedals(from + t)) { const was = Math.floor(turn); turn += v / 2.1 * 20 * 64 / RATE; if (Math.floor(turn) > was) { const a = 0.05 * (0.8 + 0.4 * r()); for (let k = 0; k < 420 && i + k < out.length; k++) out[i + k] += a * Math.exp(-k / 60) * (Math.sin(k * TAU * 3150 / RATE) + 0.7 * Math.sin(k * TAU * 5270 / RATE + 1)); } } }
        const w = r() * 2 - 1; out[i] += rub * (low(w) + 0.9 * top(w));
    }
    return { at: from, sound: out, path: (t) => { const p = way(clamp(t, from, to)); return [p[0], 0.4, p[2]]; } };
}
