// strike.js — a blow, and the sound that comes of it.
//
//   import { strike, sound, rung } from '/lib/ring/strike.js';
//   const s = strike(air, { by: 'iron', weight: 30, speed: 1.2 });       // `air` from radiate()
//   const x = sound(s, { seconds: 20, away: 10, from: 100 });            // mono samples, Pa at 10 m, 100 degrees from the top
//   const y = rung(bell({ wide: 1.2 }));                                 // all of it with nothing said: a bell, struck
//
// The two press on each other as two curved bodies do (Hertz), and the whole of the bell's modes gives way under them as
// they do: so a hard light clapper stays a third of a millisecond and wakes everything, a heavy soft one stays long
// and wakes only the low ones, and one that is hit back by the bell's own ringing strikes twice.
import { modes } from './modes.js';
import { radiate } from './air.js';
import { metal } from './shape.js';

export const RATE = 48000;
const TAU = 2 * Math.PI;
const dice = (seed) => { let s = (Math.imul(Math.round(seed * 1000) ^ 0x1b873593, 48271) >>> 0) || 1; const r = () => { s ^= s << 13; s ^= s >>> 17; s ^= s << 5; return (s >>> 0) / 4294967296; }; for (let i = 0; i < 6; i++) r(); return r; };
// What strikes, where it is no metal: a mallet's face, a finger's end, wood.
const STRIKERS = { wood: { E: 1.1e10, nu: 0.35 }, leather: { E: 1.2e8, nu: 0.45 }, felt: { E: 6e6, nu: 0.3 }, rubber: { E: 1.2e7, nu: 0.48 } };

/** The node of the skin nearest to a height, on the inner or the outer face. */
function place(grid, at, inside) {
    const row = inside ? grid.inner : grid.outer; let best = row[0], far = Infinity;
    for (const i of row) { const d = Math.abs(grid.at[i][1] - at); if (d < far) { far = d; best = i; } }
    return best;
}

/**
 * A blow. `by` what strikes ('iron', 'steel', 'wood', 'leather', 'felt'), `weight` kg of it that bears on the blow (a clapper's: a
 * 45th of the bell), `speed` m/s, `round` m its radius where it touches (a ball of that weight), `flat` m the radius of the patch worn on it (a clapper's:
 * a 50th of the bell's width; it is what makes a bell bright), `at` m the height of the place (the thickest of the rim), `inside` true for a clapper.
 * No casting is quite round: `uneven` (0 perfect, 1 as bells are) sets the two of each pair a little apart in pitch, and they beat;
 * `seed` which way. Gives `list`: each mode with `cos` and `sin`, the speeds the blow leaves the pair with, and their `hz`.
 */
export function strike(air, { by = 'iron', weight, speed = 2, round, flat, at, inside = true, uneven = 1, seed = 1 } = {}) {
    const { shape, grid } = air, stuff = STRIKERS[by] || metal(by), own = shape.metal, mass = weight ?? shape.weight / 45, R = round ?? Math.cbrt(3 * mass / (4 * Math.PI * (stuff.rho || 700))), patch = flat ?? (inside ? 0.02 * shape.wide : 0);
    let spot = at; if (spot === undefined) { let most = 0; for (const p of grid.line.slice(0, Math.ceil(grid.line.length / 2))) { const t = Math.hypot(p[0] - p[2], p[1] - p[3]); if (t > most) { most = t; spot = (p[1] + p[3]) / 2; } } }
    const node = place(grid, spot, inside), other = place(grid, spot, !inside), away = [0, 1].map((c) => grid.at[other][c] - grid.at[node][c]), l = Math.hypot(...away), n = away.map((v) => v / l);
    // How far a mode gives way there, for 1 of itself, and what the striker feels of all of them.
    const give = Float64Array.from(air.list, (m) => m.move[3 * node] * n[0] + m.move[3 * node + 1] * n[1]), N = give.length, w = Float64Array.from(air.list, (m) => TAU * m.hz);
    // A ball gives as its dent to the power of 3/2, a flat patch as the dent itself.
    const both = 1 / ((1 - stuff.nu ** 2) / stuff.E + (1 - own.nu ** 2) / own.E), stiff = 4 / 3 * Math.sqrt(R) * both, press = 2 * patch * both;
    // Steps short beside the touch and beside the highest mode.
    const touch = Math.min(2.87 * (mass * mass / (R * speed * both * both)) ** 0.2, press ? Math.PI * Math.sqrt(mass / press) : Infinity), dt = Math.min(touch / 200, 0.25 / Math.max(...w)), C = Float64Array.from(w, (v) => Math.cos(v * dt)), S = Float64Array.from(w, (v) => Math.sin(v * dt)), q = new Float64Array(N), v = new Float64Array(N);
    let x = 0, u = speed, t = 0, last = 0, hits = 0, on = false, most = 0; const force = [];
    for (; t < 0.03 && (t < 1.5 * touch || t - last < 0.004); t += dt) {
        let y = 0; for (let i = 0; i < N; i++) y += give[i] * q[i];
        const d = x - y, F = d > 0 ? (stiff * Math.sqrt(d) + press) * d : 0; if (F > 0) { if (!on) hits++; last = t; most = Math.max(most, F); } on = F > 0;
        if (force.length < 4000) force.push(F);
        u -= F / mass * dt; x += u * dt;
        for (let i = 0; i < N; i++) { const p = v[i] + F * give[i] * dt, a = q[i]; q[i] = a * C[i] + p / w[i] * S[i]; v[i] = p * C[i] - a * w[i] * S[i]; }
        if (u < -0.02 * speed && d < 0 && t - last > 0.002) break;
    }
    const rnd = dice(seed), list = air.list.map((m, i) => {
        // The state now, put back to the moment of the blow: its size and its phase there.
        const back = w[i] * t, a = q[i] * w[i], cos = v[i] * Math.cos(back) + a * Math.sin(back), sin = a * Math.cos(back) - v[i] * Math.sin(back);
        // A pair lies as the casting's faults have it, turned `lean` from the blow, a few parts in ten thousand apart.
        const lean = m.m ? rnd() * TAU / m.m : 0, apart = m.m ? uneven * 7e-4 * Math.exp(0.9 * (rnd() + rnd() - 1)) * (0.4 + 1.2 * rnd()) : 0;
        return { mode: m, give: give[i], cos, sin, lean, hz: [m.hz * (1 - apart / 2), m.hz * (1 + apart / 2)] };
    });
    return { air, list, touch: last, hits, force, dt, most, speed, weight: mass };
}

/**
 * The sound of a blow, as pressure in Pa `away` m off in open air (its way through the air is the caller's, but for the one over
 * the distance). `from` degrees from the axis's top (90: from the side; 'all': the mean of all sides, which is what a room is given), `round` degrees round from where it was struck: each a number or a
 * function of the seconds since the blow, for a bell that swings or a listener who walks. `rests` { from, to, drag }:
 * between those seconds what struck it lies on the place it struck, or a hand does, and drags there by `drag` N for each m/s (0.4 for each kg of the
 * bell): a mode that moves the rim much dies soon, one that does not rings on.
 */
export function sound(blow, { seconds, away = 1, from = 90, round = 0, rests = null, rate = RATE, floor = 90 } = {}) {
    // To all sides alike: what its watts would be, evenly spread.
    const all = from === 'all', { rho, c: fast } = blow.air.air, to = (mode, degrees) => all ? [Math.sqrt(rho * fast * mode.watts / TAU), 0] : mode.to(degrees);
    const { list } = blow, moves = typeof from === 'function' || typeof round === 'function', F = (v, t) => typeof v === 'function' ? v(t) : v;
    const loud = (e) => Math.hypot(e.cos, e.sin) * Math.max(...e.mode.far.map((p) => Math.hypot(p[0], p[1]))), top = Math.max(...list.map(loud)), quiet = top * 10 ** (-floor / 20), some = list.filter((e) => loud(e) > quiet && e.hz[1] < rate * 0.48);
    const long = seconds ?? Math.max(0.1, ...some.map((e) => Math.log(loud(e) / quiet) / e.mode.dies)), n = Math.ceil(long * rate), out = new Float32Array(n), hop = moves || rests ? 240 : n, ears = [], drag = rests ? (rests.drag ?? 0.4 * blow.air.shape.weight) : 0;
    for (let i = 0; i <= n; i += hop) ears.push([F(from, i / rate), F(round, i / rate) * Math.PI / 180]); if (ears.length < 2) ears.push(ears[0]);
    for (const e of some) {
        const { mode } = e, stop = Math.min(n, Math.ceil(Math.log(loud(e) / quiet) / mode.dies * rate)), free = Math.exp(-mode.dies / rate), under = Math.exp(-(mode.dies + drag * e.give ** 2 / 2) / rate), size = 1 / away;
        for (const [k, hz] of mode.m ? [[0, e.hz[0]], [1, e.hz[1]]] : [[0, mode.hz]]) {
            // Its share of the blow and of the listener's side, by how the pair lies.
            const side = (a) => (k ? Math.sin(mode.m * (a - e.lean)) : Math.cos(mode.m * (a - e.lean))), hit = mode.m ? side(0) : 1, w = TAU * hz / rate, c = Math.cos(w), s = Math.sin(w);
            // cos + i sin, going round: the real part of (speed) (far pressure).
            let a = e.cos * hit, b = e.sin * hit;
            for (let i0 = 0, j = 0; i0 < stop; i0 += hop, j++) {
                const p = ears[Math.min(j, ears.length - 1)], q = ears[Math.min(j + 1, ears.length - 1)], P = to(mode, p[0]), Q = to(mode, q[0]), sp = mode.m && !all ? side(p[1]) * size : size, sq = mode.m && !all ? side(q[1]) * size : size, i1 = Math.min(stop, i0 + hop), fall = rests && i0 >= rests.from * rate && i0 < rests.to * rate ? under : free;
                let pr = P[0] * sp, pi = P[1] * sp; const dr = (Q[0] * sq - pr) / hop, di = (Q[1] * sq - pi) / hop;
                for (let i = i0; i < i1; i++) { out[i] += a * pr - b * pi; const t = (a * c - b * s) * fall; b = (a * s + b * c) * fall; a = t; pr += dr; pi += di; }
            }
        }
    }
    // Air does not jump: the first sound comes with the force, not before it.
    const rise = Math.max(2, Math.round(blow.touch * 0.5 * rate)); for (let i = 0; i < rise && i < n; i++) out[i] *= Math.sin(Math.PI / 2 * i / rise) ** 2;
    return out;
}

/** A shape struck, start to end, with nothing said that need not be: its modes up to `upTo` Hz, the air, the blow and the sound. */
export function rung(shape, { upTo = 9000, ...how } = {}) {
    const blow = strike(radiate(modes(shape, { upTo })), how);
    return sound(blow, how);
}
