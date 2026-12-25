/**
 * Puppets on sticks, and the hands below that move them.
 *
 *   const ida = puppet({ body: { of: 'ida' }, arm: { of: 'arm', on: 'body', at: [0.6, 3.1], z: 0.1 }, legs: { of: 'legs', on: 'body', at: [0, 1.4], z: -0.1, hangs: 1.6 } });
 *   const way = led([[0, { x: -20 }], [6, { x: -2 }], [8, { x: -2, arm: 60 }]], { seconds: 10, hop: 0.35, puppet: ida });
 *   ida.sheets(way(t), { z: -6 })       // for theatre's see()
 *
 * One says where it is to be and when; a hand takes it there: late, by a little arc, with a bob for each step, never quite still. What is
 * only hung on swings by its own weight.
 */
const dice = (s) => { s = (s * 2654435761) >>> 0 || 1; return () => { s ^= s << 13; s >>>= 0; s ^= s >>> 17; s ^= s << 5; s >>>= 0; return s / 4294967296; }; };
const wander = (seed) => { const at = (i) => dice(seed * 7919 + i + 1000)() * 2 - 1; return (x) => { const i = Math.floor(x), f = x - i, u = f * f * (3 - 2 * f); return at(i) * (1 - u) + at(i + 1) * u; }; };

/** Parts by name: `of` a piece, `on` the part it is joined to (none: the one that is held), `at` where on it, `z` before (+) or behind it, `turn` at rest, `hangs` its length (cm) if it swings freely. */
export function puppet(parts) {
    const names = Object.keys(parts), root = names.find((n) => !parts[n].on); if (!root) throw new Error('puppet: one part is not `on` another: the one the stick is glued to');
    for (const n of names) if (parts[n].on && !parts[parts[n].on]) throw new Error(`puppet: '${n}' is on '${parts[n].on}', which is no part: ${names.join(', ')}`);
    /** `pose`: x, y, turn, flip, size of the whole, and an angle for any part by its name. */
    function sheets(pose, { z = 0, stick = null } = {}) {
        const { x = 0, y = 0, turn = 0, flip = false, size = 1 } = pose, done = {}, side = flip ? -1 : 1, place = (n) => {
            if (done[n]) return done[n]; const p = parts[n], a = (p.turn ?? 0) + (pose[n] ?? 0); if (!p.on) return done[n] = { x, y, z, turn: turn + side * a };
            const q = place(p.on), r = q.turn * Math.PI / 180, dx = p.at[0] * size * side, dy = p.at[1] * size; return done[n] = { x: q.x + dx * Math.cos(r) - dy * Math.sin(r), y: q.y + dx * Math.sin(r) + dy * Math.cos(r), z: q.z + (p.z ?? 0.08), turn: q.turn + side * a };
        };
        const out = names.map((n) => ({ of: parts[n].of, ...place(n), size, flip })); if (stick) out.push({ of: stick, x, y: y + 0.6, z: z - 0.25, turn: turn * 0.5 }); return out;
    }
    /** Where a place on a part has got to: for a lamp it carries. */
    const spot = (pose, part, [px, py]) => { const s = sheets(pose)[names.indexOf(part)], r = s.turn * Math.PI / 180, dx = px * s.size * (s.flip ? -1 : 1), dy = py * s.size; return [s.x + dx * Math.cos(r) - dy * Math.sin(r), s.y + dx * Math.sin(r) + dy * Math.cos(r)]; };
    return { parts, sheets, spot };
}

/**
 * `keys` [[second, { x, y, turn, flip, size, ...parts' angles }], ...]: each value goes on from where it was last named. `late` how long the hand takes to follow (s), `hop` how high it bobs
 * with each step of `step` cm, `lean` how far it tips into its going (degrees), `shake` how unsteady (cm).
 */
export function led(keys, { seconds = keys.at(-1)[0] + 1, late = 0.16, hop = 0, step = 2.2, lean = 3, shake = 0.02, puppet: who = null, seed = 1 } = {}) {
    const RATE = 120, n = Math.ceil(seconds * RATE) + 2, names = [...new Set(keys.flatMap(([, v]) => Object.keys(v)))], tracks = {}, w = [1, 2, 3].map((k) => wander(seed * 10 + k));
    keys.forEach(([t], i) => { if (i && t < keys[i - 1][0]) throw new Error(`led: second ${t} comes after ${keys[i - 1][0]}`); });
    for (const name of names) {
        const own = keys.filter(([, v]) => name in v), out = tracks[name] = name === 'flip' ? new Uint8Array(n) : new Float32Array(n); let k = 0;
        for (let i = 0; i < n; i++) { const t = i / RATE; while (k < own.length - 1 && own[k + 1][0] <= t) k++; const [a, va] = own[k], next = own[k + 1]; if (name === 'flip') { out[i] = t >= a && va.flip ? 1 : 0; continue; } if (!next || t < a) { out[i] = va[name]; continue; } const u = (t - a) / (next[0] - a), e = 0.35 * u + 0.65 * u * u * (3 - 2 * u); out[i] = va[name] + (next[1][name] - va[name]) * e; }
        // The hand follows as a weight on a spring does, damped so that it goes by a little and comes back.
        if (name !== 'flip') { let x = out[0], v = 0; const f = 1 / late; for (let i = 0; i < n; i++) { for (let q = 0; q < 2; q++) { const h = 0.5 / RATE; v += ((out[i] - x) * f * f * 1.6 - v * f * 1.9) * h; x += v * h; } out[i] = x; } }
    }
    const x = tracks.x ?? new Float32Array(n), y = tracks.y ?? new Float32Array(n), turn = tracks.turn ?? new Float32Array(n), Y = new Float32Array(n), T = new Float32Array(n), X = new Float32Array(n); let gone = 0, tip = 0;
    for (let i = 0; i < n; i++) { const v = i ? (x[i] - x[i - 1]) * RATE : 0, t = i / RATE, go = Math.min(1, Math.abs(v) / 2.5); gone += Math.abs(v) / RATE; const foot = gone / step * Math.PI; tip += (-v * 0.12 * lean - tip) * 0.06; X[i] = x[i] + shake * w[0](t * 1.7); Y[i] = y[i] + shake * w[1](t * 2.1) + hop * go * Math.abs(Math.sin(foot)); T[i] = turn[i] + Math.max(-lean * 2, Math.min(lean * 2, tip)) + shake * 25 * w[2](t * 1.3) + (hop ? go * 1.8 * Math.sin(foot) : 0); }
    // What hangs: a pendulum on a joint that is being moved about.
    const free = {}; for (const [name, p] of Object.entries(who?.parts ?? {})) { if (!p.hangs) continue; const o = free[name] = new Float32Array(n), l = p.hangs; let a = 0, v = 0; const side = (i) => tracks.flip?.[i] ? -1 : 1; for (let i = 1; i < n - 1; i++) { const ax = (X[i + 1] - 2 * X[i] + X[i - 1]) * RATE * RATE, ay = (Y[i + 1] - 2 * Y[i] + Y[i - 1]) * RATE * RATE, h = 1 / RATE; v += (-(981 + Math.max(-700, Math.min(700, ay))) / l * Math.sin(a) * 0.35 - Math.max(-900, Math.min(900, ax)) / l * Math.cos(a) * 0.35 - 3.2 * v) * h; a += v * h; a = Math.max(-1.3, Math.min(1.3, a)); o[i] = (a * 180 / Math.PI - T[i]) * side(i); } }
    return (t) => { const q = Math.max(0, Math.min(n - 2, t * RATE)), i = Math.floor(q), f = q - i, at = (o) => o[i] + (o[i + 1] - o[i]) * f, pose = {}; for (const name of names) if (name !== 'flip') pose[name] = at(tracks[name]); for (const name in free) pose[name] = at(free[name]) + (pose[name] ?? 0); return Object.assign(pose, { x: at(X), y: at(Y), turn: at(T), flip: !!tracks.flip?.[i] }); };
}
