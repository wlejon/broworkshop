// touch.js — things that touch: what a plate, a knife, a pan or a drawer full of forks sounds like, from what it is and how it is met.
//
//   import { bar, disc, cup, panel, knock, drop, scrape, loose } from '/lib/foley/touch.js';
//   const plate = disc({ of: 'china', wide: 0.24, thick: 0.005 }), table = panel({ of: 'wood', long: 1.4, wide: 0.8, thick: 0.03 });
//   knock(plate, table, { speed: 0.3 });                       // put down
//   drop(fork, table, { from: 0.02 });                         // let go: it bounces, sooner each time, and lies still
//   scrape(plate, { by: fork, seconds: 0.4, speed: 0.2 });     // drawn over it
//   loose([fork, spoon, ...], { move: (t) => metres, seconds: 1, box });   // pieces that slide about in what is moved
//
// Mono Float32Arrays at 48 kHz, in pascals at 1 m (0.02 is speech, 1 is a hammer), so that things made here are as loud beside each other as
// they are. Metres, kilograms, seconds. A blow lasts as long as Hertz has it for the two stuffs, the weight and the speed: soft or slow is dull,
// hard and quick is bright. The same `seed` gives the same sound.
import { RATE } from '/lib/sing/voice.js';

const TAU = 2 * Math.PI, AIR = 1.2 * 343, C = 343;
export const dice = (seed) => { let s = (Math.imul(Math.round(seed * 1000) ^ 0x71c9e3a5, 48271) >>> 0) || 1; const r = () => { s ^= s << 13; s ^= s >>> 17; s ^= s << 5; return (s >>> 0) / 4294967296; }; for (let i = 0; i < 4; i++) r(); return r; };

/** Stiffness (Pa), how it gives where it is touched (Pa), weight (kg/m3), what is lost in each swing. */
export const STUFF = {
    steel: { stiff: 2.0e11, skin: 2.0e11, rho: 7800, loss: 0.0018 }, iron: { stiff: 1.1e11, skin: 1.1e11, rho: 7200, loss: 0.007 }, brass: { stiff: 1.0e11, skin: 1.0e11, rho: 8500, loss: 0.0015 },
    china: { stiff: 7.0e10, skin: 7.0e10, rho: 2400, loss: 0.004 }, glass: { stiff: 7.0e10, skin: 7.0e10, rho: 2500, loss: 0.002 }, stone: { stiff: 5e10, skin: 5e10, rho: 2700, loss: 0.008 },
    wood: { stiff: 1.1e10, skin: 9e8, rho: 690, loss: 0.032 }, pine: { stiff: 9e9, skin: 5e8, rho: 480, loss: 0.036 }, shell: { stiff: 3e10, skin: 3e10, rho: 2200, loss: 0.05 }, chalk: { stiff: 4e9, skin: 2.5e9, rho: 1500, loss: 0.03 },
    leather: { stiff: 2e8, skin: 3e7, rho: 950, loss: 0.22 }, hand: { stiff: 1e6, skin: 1.2e6, rho: 1000, loss: 0.5 }, cloth: { stiff: 1e5, skin: 3e5, rho: 400, loss: 0.6 },
};
const stuff = (of) => { const s = typeof of === 'string' ? STUFF[of] : of; if (!s) throw new Error(`nothing is made of '${of}': ${Object.keys(STUFF).join(', ')}`); return s; };

// How much of a way's movement reaches a listener: little while the thing is small beside the wave, for front and back cancel; and little below the
// tone at which its bends run as fast as sound does, for neighbouring parts of it then feed each other and not the air. `thick` settles that tone.
const heard = (hz, face, order, s, thick) => { const g = (TAU * hz / C) ** 2 * face / Math.PI / order, runs = C * C / (1.8 * Math.sqrt(s.stiff / s.rho) * thick); return 0.4 * AIR * Math.sqrt(face / (8 * Math.PI)) * g / Math.sqrt(1 + g * g) * Math.min(1, hz / runs); };
// Something big and flat has hundreds of ways: the lowest are kept, and of the rest one for each small step up, as strong as all those it stands for.
const few = (ways, low = 36, high = 44) => {
    if (ways.length <= low + high) return ways; const out = ways.slice(0, low), a = Math.log(ways[low].hz), b = Math.log(ways.at(-1).hz + 1); let i = low;
    for (let k = 1; k <= high; k++) { const from = i; while (i < ways.length && Math.log(ways[i].hz) < a + (b - a) * k / high) i++; if (i > from) out.push({ ...ways[(from + i) >> 1], many: Math.sqrt(i - from) }); } return out;
};
const made = (kind, of, mass, area, thick, ways, face = area) => { const s = stuff(of); return { kind, of, skin: s.skin, mass, face, ways: few(ways.filter((w) => w.hz > 25 && w.hz < 17000).sort((a, b) => a.hz - b.hz)).map((w) => ({ hz: w.hz, loss: w.loss ?? s.loss, mass: w.mass ?? mass / 4, gain: heard(w.hz, face, w.order ?? 1, s, thick) * (w.many ?? 1) })) }; };

/** Something long: a knife, a fork, a spoon, a spatula. It bends, and twists. */
export function bar({ of = 'steel', long = 0.2, wide = 0.02, thick = 0.002 } = {}) {
    const s = stuff(of), c = Math.sqrt(s.stiff / s.rho), ways = [];
    [4.73, 7.853, 10.996, 14.137, 17.279, 20.42, 23.56, 26.7, 29.85, 33].forEach((b, i) => ways.push({ hz: b * b * c * thick / Math.sqrt(12) / (TAU * long * long), order: i + 1 }));
    for (let n = 1; n < 7; n++) ways.push({ hz: n / (2 * long) * c * 0.62 * 2 * thick / wide, order: n + 1 });
    return made('bar', of, s.rho * long * wide * thick, long * wide, thick, ways, Math.min(long, wide * 2.5) * wide); // (The air has only its width to go round.)
}
/** A plate, a lid, the bottom of a pan. `arch` is how much its curved rim stiffens it: 1 flat, 1.6 a dinner plate. */
export function disc({ of = 'china', wide = 0.24, thick = 0.005, arch = 1.5 } = {}) {
    const s = stuff(of), a = wide / 2, k = arch * thick / (a * a * TAU) * Math.sqrt(s.stiff / (12 * s.rho * 0.92)), face = Math.PI * a * a;
    return made('disc', of, s.rho * face * thick, face, thick, [[5.36, 2], [9, 1], [12.4, 3], [20.5, 2], [21.8, 4], [33.5, 5], [35.2, 3], [38.4, 1], [47.4, 6], [52.9, 4], [59.8, 3], [63.7, 7], [73.5, 5], [84.4, 4], [87.8, 2], [97, 6], [111, 5], [124, 7], [140, 4], [160, 6]].map(([l, order]) => ({ hz: l * k, order })));
}
/** Something hollow and round: a glass, a mug, a bowl, a pan with its sides. `full` 0 to 1 of water, which makes it slower. */
export function cup({ of = 'glass', wide = 0.07, tall = 0.12, thick = 0.002, full = 0 } = {}) {
    const s = stuff(of), R = wide / 2, c = Math.sqrt(s.stiff / s.rho), face = Math.PI * wide * tall * 0.5, wet = 1 / Math.sqrt(1 + 1000 * R * full ** 4 / (s.rho * thick * 2.5)), ways = [], mass = s.rho * thick * (Math.PI * wide * tall + Math.PI * R * R);
    for (let m = 2; m < 9; m++) for (let n = 1; n < 4; n++) { const ring = m * (m * m - 1) / Math.sqrt(m * m + 1) * thick * c / (Math.sqrt(12) * R * R * TAU); ways.push({ hz: wet * ring * Math.sqrt(1 + [1.3, 14, 70][n - 1] * (R / tall) ** 4 * (4 / (m * m)) ** 2 + (n - 1) * 0.6), order: m * n / 2, mass: mass / 3, loss: s.loss * (1 + 3 * full) }); }
    return made('cup', of, mass, face, thick, ways);
}
/** A flat thing with corners, held at its edges: a table, a chopping board, a door, a drawer's floor. `rests` is what it stands on taking from it: 0.1 a table, 0.3 a board on a cloth. */
export function panel({ of = 'wood', long = 1, wide = 0.6, thick = 0.025, rests = 0.05 } = {}) {
    const s = stuff(of), k = Math.PI / 2 * thick * Math.sqrt(s.stiff / (12 * s.rho)), grain = of === 'wood' || of === 'pine' ? 0.33 : 1, ways = [];
    for (let i = 1; i < 24; i++) for (let j = 1; j < 24; j++) ways.push({ hz: k * Math.hypot((i / long) ** 2, grain * (j / wide) ** 2, 0.8 * Math.sqrt(grain) * i * j / long / wide), order: Math.sqrt(i * j), loss: s.loss + rests });
    return made('panel', of, s.rho * long * wide * thick, long * wide, thick, ways);
}

/** The push between two things that meet, N for each sample. `mass` is the lighter one's, `speed` m/s, `round` m the curve of what touches. */
export function blow(a, b, { speed = 0.5, mass = Math.min(a.mass, b.mass), round = 0.004, back = 0.4 } = {}) {
    const give = 1 / (1 / a.skin + 1 / b.skin), long = 2.87 * (mass * mass / (round * give * give * Math.max(0.005, speed))) ** 0.2, n = Math.max(1, Math.ceil(long * RATE)) + 1, out = new Float32Array(n), J = mass * Math.max(a.mass, b.mass) / (mass + Math.max(a.mass, b.mass)) * speed * (1 + back), done = (i) => (1 - Math.cos(Math.PI * Math.min(1, i / RATE / long))) / 2;
    for (let i = 0; i < n; i++) out[i] = J * (done(i + 1) - done(i)) * RATE;
    return out;
}

/** What a thing gives for pushes on it. `held` is what a hand, a cloth or a neighbour takes in each swing: 0 hung free, 0.004 lying among others, 0.01 put down on a table, 0.15 in the fist. `seed` is where it is met. */
export function rings(body, force, { held = 0.01, seconds = 1.6, seed = 1 } = {}) {
    const rnd = dice(seed), n = Math.round(force.length + seconds * RATE), out = new Float32Array(n);
    for (const w of body.ways) {
        const hz = w.hz * (0.985 + 0.03 * rnd()), at = Math.sin(Math.PI * (0.08 + 0.84 * rnd())) * Math.sin(Math.PI * (0.15 + 0.7 * rnd())), side = rnd() < 0.5 ? -1 : 1; if (hz > RATE * 0.45) continue;
        const die = Math.PI * hz * (w.loss + held) + 3, r = Math.exp(-die / RATE), c = r * Math.cos(TAU * hz / RATE), g = side * at * w.gain / (w.mass * RATE), stop = Math.min(n, force.length + Math.round(9 / die * RATE)); let x1 = 0, y1 = 0, y2 = 0;
        for (let i = 0; i < stop; i++) { const x = i < force.length ? force[i] * g : 0, y = x - c * x1 + 2 * c * y1 - r * r * y2; x1 = x; y2 = y1; y1 = y; out[i] += y; }
    }
    for (let i = 0, m = Math.min(n, 480); i < m; i++) out[n - 1 - i] *= i / m;
    return out;
}
const join = (...clips) => { const out = new Float32Array(Math.max(...clips.map((c) => c.length))); for (const c of clips) for (let i = 0; i < c.length; i++) out[i] += c[i]; return out; };
/** One clip into another, `at` s. */
export const lay = (out, clip, at, g = 1) => { const a = Math.round(at * RATE); for (let i = Math.max(0, -a); i < clip.length && a + i < out.length; i++) out[a + i] += clip[i] * g; return out; };

/** `a` met by `b`, once: both sound. `held` for [a, b]. */
export function knock(a, b, { speed = 0.5, mass, round, held = [0.01, 0.01], seconds = 1.2, seed = 1 } = {}) { const f = blow(a, b, { speed, mass, round }); return join(rings(a, f, { held: held[0], seconds, seed }), rings(b, f, { held: held[1], seconds, seed: seed + 0.5 })); }

/** `a` let go over `b` from `from` m, or put down not quite flat: it comes back `lively` of its speed each time, and what touches last is the rim going round. */
export function drop(a, b, { from = 0.02, lively = 0.45, held = [0.008, 0.01], round, seconds = 1.2, seed = 1 } = {}) {
    const rnd = dice(seed), out = new Float32Array(Math.round((seconds + 1) * RATE)); let v = Math.sqrt(2 * 9.81 * from), t = 0;
    for (let k = 0; k < 14 && v > 0.012 && t < 1; k++) { lay(out, knock(a, b, { speed: v, mass: Math.min(a.mass, b.mass) * (0.3 + 0.7 * rnd()), round, held, seconds, seed: seed + k * 0.37 }), t); v *= lively * (0.75 + 0.5 * rnd()); t += 2 * v / 9.81; }
    return out;
}

/**
 * Something drawn over `body` for `seconds`, `speed` m/s (a number, or a function of 0 to 1) and `press` N: every roughness, one each `grain` m, is a small
 * blow, so that faster is higher and louder. `by` what is drawn sounds too. A blade on a board, a spoon round a pan, a drawer on its runners.
 */
export function scrape(body, { by = null, seconds = 0.5, speed = 0.3, press = 3, grain = 0.0006, held = [0.03, 0.1], seed = 1 } = {}) {
    const rnd = dice(seed), n = Math.round(seconds * RATE), f = new Float32Array(n), v = typeof speed === 'function' ? speed : (u) => speed * Math.sin(Math.PI * u) ** 0.6; let next = rnd(), p = 0, low = 0;
    for (let i = 0; i < n; i++) { const s = Math.max(0, v(i / n)); p += s / grain / RATE; low += (rnd() - 0.5 - low) * 0.02; if (p >= next) { f[i] += press * 0.5 * Math.sqrt(s) * (rnd() ** 4 * 3 + 0.15) * (1 + 8 * low); next = p + 0.3 + 1.4 * rnd(); } }
    // The touch is as wide as it is: what is finer than it is not felt.
    let a = 0; for (let i = 0; i < n; i++) { const k = Math.min(1, 0.12 + v(i / n) * 0.9); a += (f[i] - a) * k; f[i] = a; }
    return by ? join(rings(body, f, { held: held[0], seconds: 0.5, seed }), rings(by, f, { held: held[1], seconds: 0.5, seed: seed + 0.5 })) : rings(body, f, { held: held[0], seconds: 0.5, seed });
}

/**
 * Pieces that lie loose in something moved: forks in a drawer, eggs in a box, keys in a pocket. `move(t)` is where it is, m. Each piece is held by its rubbing (`rub`)
 * until it is jerked, slides, and meets its neighbour or the `box`; `slack` m is how far apart they lie. Gives { sound, hits }: `hits` is [{ at, piece, speed }].
 */
export function loose(pieces, { move, seconds = 1, box = null, rub = 0.22, slack = 0.03, held = 0.004, seed = 1 } = {}) {
    const rnd = dice(seed), out = new Float32Array(Math.round((seconds + 1) * RATE)), hits = [], dt = 1 / 4000, steps = Math.round(seconds / dt), jerk = new Float32Array(steps);
    for (let k = 1; k < steps - 1; k++) jerk[k] = (move((k + 1) * dt) - 2 * move(k * dt) + move((k - 1) * dt)) / (dt * dt);
    pieces.forEach((piece, i) => {
        const gap = slack * (0.25 + 1.5 * rnd()), mu = rub * (0.6 + 0.8 * rnd()) * 9.81; let x = gap * rnd(), v = 0;
        for (let k = 1; k < steps; k++) {
            const push = -jerk[k]; if (Math.abs(v) < 1e-4 && Math.abs(push) < mu) { v = 0; continue; }
            const was = v; v += (push - Math.sign(v || push) * mu) * dt; if (was * v < 0 && Math.abs(push) < mu) v = 0; x += v * dt;
            if ((x < 0 && v < 0) || (x > gap && v > 0)) {
                x = x < 0 ? 0 : gap; const s = Math.abs(v); v *= -0.35;
                if (s > 0.015) { const other = box && rnd() < 0.35 ? box : pieces[(i + 1 + Math.floor(rnd() * (pieces.length - 1))) % pieces.length]; hits.push({ at: k * dt, piece: i, speed: s }); lay(out, knock(piece, other, { speed: s, mass: piece.mass * 0.5, round: 0.0015, held: [held * (0.5 + rnd()), held], seconds: 0.6, seed: seed + i * 1.7 + k * 0.013 }), k * dt); }
            }
        }
    });
    return { sound: out, hits: hits.sort((a, b) => a.at - b.at) };
}

/** From 0 to 1 as an arm does it: at rest, quickest in the middle, at rest. */
export const reach = (u) => { const t = Math.min(1, Math.max(0, u)); return t * t * t * (10 - 15 * t + 6 * t * t); };
