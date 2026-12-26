// drape.js — cloth as an animator draws it: a few lines lead, the rest comes late, and it folds from where it is held.
//
//   import { createDrape, late } from '/lib/draw/drape.js';
//   const sheet = createDrape({ wide: 420, long: 380, until: 40, wind: (t) => [900, -80, 100],
//       holds: [{ u: 0, at: () => [-200, -400, 0], to: 6.2 }, { u: 1, at: () => [200, -400, 0] }, { u: 0, at: (t) => hand(t), from: 7 }],
//       bodies: (t) => [[head, head, 40], [neck, hips, 46]] });              // [from, to, thick]
//   const s = sheet.at(t);                                                    // { cols, rows, p, ... }: for lib/draw/fold.js to draw
//
// Nothing is stepped along. A place on the cloth is found by going out from where it is held: `far` lengths out it does now
// what the hold and the wind did `far / speed` seconds ago. So a pull runs down the cloth as a bend, the hem comes last, and any
// drawing can be made first. (`trail`, 0 to 1, is how much of that is its place and not only the way it hangs.) What the lead wants (its weight, the wind, and to be left behind by the hand) it overshoots, and
// comes back to, once each `beat` seconds, less each time (`damp`).
//
// holds: `u` 0 to 1 along the top edge, a place in time, and between which times (`from`, `to`). Between two holds the
// edge sags by what it has to spare; past the last it flies free, on the side `across` points to (a way, or one for each time).
// Cloth whose edge lies along the wind is seen from its edge: to show its breadth, hold it across the wind. When one lets go or takes hold, that runs through the cloth as well.
// Between two that are `tight: true` it is bunched up, and does not sag: all it has to spare is in its folds.
// Or `edge(u, t)`: the whole top edge laid down, as a cape is on shoulders and a skirt round a waist (`closed: true`).
//
// A closed one may `flare` (its hem that many times as wide as its top) and `stands` off from what it hangs on (radians).
// `folds` is how many there are across, `deep` how deep they go for the slack there is, and `gathers` 0 to 1 how much of them is sewn
// in, and stays when the wind pulls the cloth flat; `rays` how strongly folds run out from each hold.
//
// Lengths: y down, z toward us, as everywhere in lib/draw. `weight` is how hard it falls and `wind` how hard it is blown, in the
// same measure: as much of one as of the other, and it flies at 45 degrees.
const V = { add: (a, b, k = 1) => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k], dot: (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], len: (a) => Math.hypot(a[0], a[1], a[2]), cross: (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]] };
const unit = (a) => { const l = V.len(a) || 1e-9; return [a[0] / l, a[1] / l, a[2] / l]; }, mix = (a, b, k) => [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k], ease = (t) => { t = Math.min(1, Math.max(0, t)); return t * t * (3 - 2 * t); };
const HZ = 96;

/** What comes after something: `of(t)`, a place or a way, followed late and past it, swinging once each `beat` seconds. It has been so for a while when it begins. */
export function late(of, { until, beat = 0.7, damp = 0.35 }) {
    const n = Math.ceil(until * HZ) + 2, out = new Float32Array(n * 3), w = 2 * Math.PI / beat, h = 1 / HZ; let x = [...of(0)], v = [0, 0, 0];
    for (let i = 0; i < n; i++) { const goal = of(i * h); for (let q = 0; q < 2; q++) for (let e = 0; e < 3; e++) { v[e] += (w * w * (goal[e] - x[e]) - 2 * damp * w * v[e]) * h / 2; x[e] += v[e] * h / 2; } out.set(x, i * 3); }
    return (t) => { const s = Math.min(n - 1.001, Math.max(0, t * HZ)), i = Math.floor(s), f = s - i; return [0, 1, 2].map((e) => out[i * 3 + e] * (1 - f) + out[i * 3 + 3 + e] * f); };
}

/** The way something light goes that hangs from `at(t)`: down by its weight, off with the wind, and left behind by what holds it. */
export function lead(at, { until, weight = 600, wind = () => [0, 0, 0], drag = 1.6, beat = 0.7, damp = 0.35 }) {
    return late((t) => { const a = at(Math.max(0, t - 0.03)), b = at(t + 0.03), w = wind(t); return [0, 1, 2].map((e) => w[e] + (e === 1 ? weight : 0) - drag * (b[e] - a[e]) / 0.06); }, { until, beat, damp });
}

/** Put out of the bodies, where it is in one, by the shortest way. True if it was. */
export function putOut(p, bodies) {
    let was = false;
    for (const [a, b, thick] of bodies) {
        const d = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], l2 = V.dot(d, d) || 1, k = Math.min(1, Math.max(0, ((p[0] - a[0]) * d[0] + (p[1] - a[1]) * d[1] + (p[2] - a[2]) * d[2]) / l2)), x = p[0] - a[0] - d[0] * k, y = p[1] - a[1] - d[1] * k, z = p[2] - a[2] - d[2] * k, r = Math.hypot(x, y, z) || 1e-6;
        if (r < thick) { const m = (thick - r) / r; p[0] += x * m; p[1] += y * m; p[2] += z * m; was = true; }
    }
    return was;
}

/** What is in a closed cloth, for a line of it on the side `n` ([x, z]): no part of it is further out that way than the line is, so that it goes round all of it. */
function keepIn(p, n, balls) {
    let was = false;
    for (const [x, y, z, r] of balls) { const h = p[1] - y; if (h > r || h < -r) continue; const need = Math.sqrt(r * r - h * h) + x * n[0] + z * n[1], has = p[0] * n[0] + p[2] * n[1]; if (has < need) { p[0] += (need - has) * n[0]; p[2] += (need - has) * n[1]; was = true; } }
    return was;
}
const ballsOf = (bodies) => bodies.flatMap(([a, b, r]) => { const m = Math.max(1, Math.ceil(V.len(V.add(b, a, -1)) / (r * 0.4))); return Array.from({ length: m + 1 }, (_, i) => [...mix(a, b, i / m), r]); });

/** A line laid out from a place, `steps` of it, each going the way(how far out) says and round what is in the way. */
export function reach(from, way, long, steps, bodies = [], out_ = (q) => putOut(q, bodies)) {
    const out = [from], ds = long / steps; let p = from;
    for (let i = 1; i <= steps; i++) { const d = way((i - 0.5) * ds, p); let q = V.add(p, d, ds); if (out_(q)) { q = V.add(p, unit(V.add(q, p, -1)), ds); out_(q); } out.push(q); p = q; }
    return out;
}

/** A way turned toward another by an angle. */
const lean = (d, side, a) => { const c = Math.cos(a), s = Math.sin(a); return [d[0] * c + side[0] * s, d[1] * c + side[1] * s, d[2] * c + side[2] * s]; };

export function createDrape({ wide, long, until, holds = null, edge = null, closed = false, wind = () => [0, 0, 0], bodies = () => [], weight = 600, drag = 1.6, beat = 0.8, damp = 0.32, speed = 900, trail = 0.6, flap = 0.5, waves = 1.4, folds = 7, deep = 1, gathers = 0, rays = 1, spread = 0.7, across = [1, 0, 0], soft = 0.45, cols = 56, rows = 44, floor = null, flare = 1, stands = 0, seed = 1 }) {
    if (!holds === !edge) throw new Error('a drape needs holds, or an edge: one of the two');
    holds = holds?.map((h) => ({ ...h }));   // (its own: two sheets may hang from the same pegs)
    const N = cols * rows, dU = wide / (closed ? cols : cols - 1), dV = long / (rows - 1), U = (i) => i / (closed ? cols : cols - 1), R = closed ? [1, 2, 1, 3].map((k) => k * 2 * Math.PI) : [5.1, 11.3, 2.6, 7.7], uneven = (u) => (0.09 * Math.sin(u * R[0] + seed * 1.7) + 0.05 * Math.sin(u * R[1] + seed * 3.1)) * (closed ? 0.6 : 1);
    // How far its places are apart across, in each row: a skirt is wider below.
    const across_ = Float64Array.from({ length: rows }, (_, r) => dU * (1 + (flare - 1) * r / (rows - 1))), slants = across_.map((w) => Math.hypot(w, dV) * 1.12);
    for (const h of holds ?? []) if (!(h.u >= 0 && h.u <= 1)) throw new Error(`a hold is at u 0 to 1 along the edge, not ${h.u}`);
    // Who holds it when: a new list each time somebody takes hold or lets go.
    const changes = [...new Set((holds ?? []).flatMap((h) => [h.from ?? 0, h.to ?? Infinity]))].filter((t) => t > 0 && t < Infinity).sort((a, b) => a - b), sets = [0, ...changes].map((t) => ({ t, list: (holds ?? []).filter((h) => (h.from ?? 0) <= t && (h.to ?? Infinity) > t).sort((a, b) => a.u - b.u) }));
    if (holds) for (const s of sets) if (!s.list.length) throw new Error(`nobody holds the cloth at ${s.t} s: it would be gone`);
    const setAt = (t) => { let i = sets.length - 1; while (i > 0 && sets[i].t > t) i--; return i; };
    // One lead for each hold, and for an edge five.
    const leads = edge ? Array.from({ length: 5 }, (_, i) => lead((t) => edge((i + 0.5) / 5, t), { until, weight, wind, drag, beat: beat * (1 + 0.06 * Math.sin(i * 2.4 + seed)), damp })) : null;
    for (const h of holds ?? []) h.lead = lead((t) => h.at(Math.min(h.to ?? Infinity, Math.max(h.from ?? 0, t))), { until, weight, wind, drag, beat, damp });
    const gust = (t) => V.len(wind(t)) / weight, blown = late((t) => [gust(t), 0, 0], { until, beat: 0.9, damp: 0.7 });
    // How far a wave has run, by a time: quicker while it blows harder.
    const ran = new Float32Array(Math.ceil(until * HZ) + 2); for (let i = 1; i < ran.length; i++) ran[i] = ran[i - 1] + (0.35 + 0.95 * Math.sqrt(Math.max(0, blown(i / HZ)[0]))) / HZ;
    const phase = (t) => { const s = Math.max(0, Math.min(ran.length - 1.001, t * HZ)), i = Math.floor(s); return t < 0 ? t * 0.9 : ran[i] + (ran[i + 1] - ran[i]) * (s - i); };

    /** The way the cloth goes at `far` out from its hold, and how it flaps there: a bend that runs outward, more the freer it is. */
    const flapping = (t, far, u, out) => { const then = t - far / speed, g = Math.max(0, Math.min(1.6, blown(then)[0])); return flap * Math.min(1, out / (long * 0.7)) ** 0.8 * Math.min(1, g) * (Math.sin(2 * Math.PI * (waves * far / long - phase(t) * 1.5) + 2.1 * Math.sin(u * R[2] + seed)) + 0.35 * Math.sin(2 * Math.PI * (waves * 2.3 * far / long - phase(t) * 2.7) + u * (closed ? 2 * Math.PI : 5))); };

    /** The top edge for one set of holds: where each of its places is, how far that is from a hold, and which way the lead goes there. */
    function top(list, t, solid) {
        const at = list.map((h) => h.at(t)), pts = [], far = [], ways = [];
        // How it lies across, so far as the wind lets it: what is not along the lead.
        const lies = typeof across === 'function' ? unit(across(t)) : across, sideOf = (d) => { let s = V.add(lies, d, -V.dot(lies, d)); if (V.len(s) < 0.2) s = V.add([0, -1, 0], d, d[1]); return unit(s); };
        const free = (h, from, sign, n) => reach(from, (s) => { const d = unit(h.lead(t - s / speed)), side = sideOf(d), nrm = V.cross(d, side), a = spread * sign, b = lean(d, side, a); return lean(b, nrm, flapping(t, s, h.u, s) * 0.8); }, n * dU, Math.max(1, n), solid);
        const first = Math.round(list[0].u * (cols - 1)), last = Math.round(list.at(-1).u * (cols - 1)), left = first ? free(list[0], at[0], -1, first) : [at[0]], right = last < cols - 1 ? free(list.at(-1), at.at(-1), 1, cols - 1 - last) : [at.at(-1)];
        for (let i = 0; i < cols; i++) {
            if (i <= first) { pts.push(left[first - i]); far.push((first - i) * dU); ways.push([list[0], null, 0]); continue; }
            if (i >= last) { pts.push(right[i - last]); far.push((i - last) * dU); ways.push([list.at(-1), null, 0]); continue; }
            let q = 0; const u = i / (cols - 1); while (q < list.length - 2 && u > list[q + 1].u) q++; const a = list[q], b = list[q + 1], k = (u - a.u) / (b.u - a.u), l = (b.u - a.u) * wide, c = V.len(V.add(at[q + 1], at[q], -1)), sag = l > c && !(a.tight && b.tight) ? Math.sqrt(0.375 * l * (l - c)) : 0, d = unit(mix(a.lead(t - 0.06), b.lead(t - 0.06), k));
            pts.push(V.add(mix(at[q], at[q + 1], k), d, 4 * sag * k * (1 - k))); far.push(Math.min(k, 1 - k) * l); ways.push([a, b, k]);
        }
        const open = pts.map((_, i) => (i < first || i > last ? 1 : 0)), alone = list.length === 1 || last - first < 2 ? 1 : 0;
        const since = (h, then) => V.add(h.at(Math.max(h.from ?? 0, 0, then)), h.at(t), -1);
        return { pts, far, open, moved: (i, then) => { const [a, b, k] = ways[i]; return b ? mix(since(a, then), since(b, then), k) : since(a, then); }, way: (i, then) => { const [a, b, k] = ways[i], d = unit(b ? mix(a.lead(then), b.lead(then), k) : a.lead(then)); if (!open[i] && !alone) return d; const sign = i < first ? -1 : i > last ? 1 : first < cols / 2 ? 1 : -1; return lean(d, sideOf(d), -spread * sign * (alone ? 1 : Math.min(1, Math.abs(i - (sign < 0 ? first : last)) / cols * 2))); } };
    }
    const laid = (t) => ({ pts: Array.from({ length: cols }, (_, i) => edge(U(i), t)), far: new Array(cols).fill(0), open: new Array(cols).fill(0), moved: (i, then) => V.add(edge(U(i), Math.max(0, then)), edge(U(i), t), -1), way: (i, then) => { const x = U(i) * 5 - 0.5, a = Math.floor(x), k = x - a, of = (q) => leads[closed ? (q + 5) % 5 : Math.min(4, Math.max(0, q))](then); return unit(mix(of(a), of(a + 1), ease(k))); } });

    function lay(set, t, solid) {
        const T = edge ? laid(t) : top(set.list, t, solid), p = new Float64Array(N * 3);
        const mid = closed ? T.pts.reduce((s, q) => V.add(s, q, 1 / cols), [0, 0, 0]) : null, balls = closed ? ballsOf(solid) : null, sides = closed ? T.pts.map((q) => { const l = Math.hypot(q[0] - mid[0], q[2] - mid[2]) || 1; return [(q[0] - mid[0]) / l, (q[2] - mid[2]) / l]; }) : null;
        for (let i = 0; i < cols; i++) {
            const a = T.pts[Math.max(0, i - 1)], b = T.pts[Math.min(cols - 1, i + 1)], along = closed ? V.add(T.pts[(i + 1) % cols], T.pts[(i + cols - 1) % cols], -1) : V.add(b, a, -1);
            const line = reach(T.pts[i], (s) => { const far = T.far[i] + s, d = T.way(i, t - far / speed), n = unit(V.cross(along, d)); return lean(d, n, flapping(t, far, U(i), s) + stands * (1 - 0.5 * s / long)); }, long, rows - 1, solid, closed ? (q) => keepIn(q, sides[i], balls) : undefined);
            // And its place is late as well as its way: what the pull has not come to yet is still where it was.
            line.forEach((q, r) => { const far = T.far[i] + r * dV, d = r && trail ? T.moved(i, t - far / speed) : null; p.set(d ? V.add(q, d, trail * ease(far / (0.5 * long))) : q, (r * cols + i) * 3); });
        }
        return { p, far: T.far, out: closed ? (q, i) => keepIn(q, sides[i], balls) : (q) => putOut(q, solid) };
    }

    /** The cloth at a time: `p`, cols x rows places, three numbers each, the held edge first. */
    function at(t) {
        const i = setAt(t), solid = bodies(t), now = lay(sets[i], t, solid), p = now.p;
        // For a while after somebody let go or took hold, what is further off has not heard of it.
        if (i > 0 && t - sets[i].t < soft + (wide + long) / speed) {
            const old = lay(sets[i - 1], t, solid).p, who = holds.filter((h) => h.from === sets[i].t || h.to === sets[i].t).map((h) => h.u);
            for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) { const off = Math.min(...who.map((u) => Math.hypot((U(c) - u) * wide, r * dV))), k = ease((t - sets[i].t - off / speed) / soft), q = (r * cols + c) * 3; for (let e = 0; e < 3; e++) p[q + e] = old[q + e] + (p[q + e] - old[q + e]) * k; }
        }
        // It does not stretch: what was laid too far apart is drawn together, from the held edge on, and what is in the way stays out of it.
        const fixed = new Uint8Array(cols); if (edge) fixed.fill(1); else for (const h of sets[i].list) fixed[Math.round(h.u * (cols - 1))] = 1;
        const pull = (a, b, most) => { const x = p[b] - p[a], y = p[b + 1] - p[a + 1], z = p[b + 2] - p[a + 2], d = Math.hypot(x, y, z); if (d <= most) return; const ia = a / 3, ib = b / 3, fa = ia < cols && fixed[ia], fb = ib < cols && fixed[ib]; if (fa && fb) return; const m = (d - most) / d, ka = fa ? 0 : fb ? 1 : 0.5, kb = 1 - ka; p[a] += x * m * ka; p[a + 1] += y * m * ka; p[a + 2] += z * m * ka; p[b] -= x * m * kb; p[b + 1] -= y * m * kb; p[b + 2] -= z * m * kb; };
        const one = [0, 0, 0];
        for (let pass = 0; pass < 14; pass++) {
            for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) { const q = (r * cols + c) * 3, next = c + 1 < cols ? q + 3 : closed ? r * cols * 3 : -1; if (next >= 0) pull(q, next, across_[r]); if (r + 1 < rows) { pull(q, q + cols * 3, dV); if (next >= 0) { pull(q, next + cols * 3, slants[r + 1]); pull(next, q + cols * 3, slants[r + 1]); } } }
            // At the end from the held edge down, thread by thread: where all of it hangs from one place, that takes longest to come right.
            if (pass > 9) for (let q = cols * 3; q < N * 3; q += 3) { const a = q - cols * 3, x = p[q] - p[a], y = p[q + 1] - p[a + 1], z = p[q + 2] - p[a + 2], d = Math.hypot(x, y, z); if (d > dV * 1.08) { const m = dV * 1.08 / d; p[q] = p[a] + x * m; p[q + 1] = p[a + 1] + y * m; p[q + 2] = p[a + 2] + z * m; } }
            if (solid.length || floor !== null) for (let q = cols * 3; q < N * 3; q += 3) { one[0] = p[q]; one[1] = p[q + 1]; one[2] = p[q + 2]; if (floor !== null && one[1] > floor) one[1] = floor; now.out(one, q / 3 % cols); p[q] = one[0]; p[q + 1] = one[1]; p[q + 2] = one[2]; }
        }
        // Where it has less room across than it is wide, the rest goes into folds: a few, wider further from the hold, none at it.
        const n = normals({ cols, rows, closed, p }), was = p.slice(), room = new Float64Array(N);
        for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) { const a = (r * cols + (closed ? (c + cols - 2) % cols : Math.max(0, c - 2))) * 3, b = (r * cols + (closed ? (c + 2) % cols : Math.min(cols - 1, c + 2))) * 3, span = closed ? 4 : (b - a) / 3; room[r * cols + c] = Math.min(1, Math.hypot(was[b] - was[a], was[b + 1] - was[a + 1], was[b + 2] - was[a + 2]) / (span * across_[r])); }
        const smooth = (a) => { for (let k = 0; k < 3; k++) { const o = a.slice(); for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) { let s = 0, m = 0; for (const [x, y] of [[-1, 0], [1, 0], [0, -1], [0, 1], [0, 0]]) { const cc = closed ? (c + x + cols) % cols : c + x, rr = r + y; if (cc < 0 || cc >= cols || rr < 0 || rr >= rows) continue; s += o[rr * cols + cc]; m++; } a[r * cols + c] = s / m; } } return a; };
        smooth(room);
        const pins = edge ? [] : sets[i].list.map((h) => h.u * wide), drift = 0.5 * Math.sin(phase(t) * 1.1 + seed);
        for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) {
            const k = r * cols + c, u = U(c), v = r / (rows - 1), wave = wide / folds * (1 + (flare - 1) * v), much = wave / Math.PI * Math.max(Math.sqrt(Math.max(0, 1 - room[k])), 0.5 * gathers) * deep * Math.min(1, 0.25 + v * 3);
            let d = much * Math.sin(2 * Math.PI * (folds * (u + uneven(u)) + drift * v * 0.6)) * (0.8 + 0.4 * Math.sin(u * R[3] + v * 2 + seed));
            // And from each hold some run out like rays, and are lost.
            for (const at of pins) { const x = u * wide - at, y = v * long, f = Math.hypot(x, y), a = Math.atan2(x, y + 1e-6); d += deep * 7 * rays * Math.min(1, f / (0.24 * long)) * 1.3 * Math.exp(-f / (0.32 * long * Math.sqrt(rays))) * Math.cos(a * 7 + 0.5 * Math.sin(a * 3 + drift * 3) + seed + at); }
            if (!r && !edge) d *= pins.some((at) => Math.abs(at - u * wide) < dU) ? 0 : 0.6;
            for (let e = 0; e < 3; e++) p[k * 3 + e] = was[k * 3 + e] + n[k * 3 + e] * d;
        }
        return { cols, rows, closed, p, wide, long };
    }
    return { at, wind, changes };
}

/** Which way each place of a cloth faces. */
export function normals({ cols, rows, closed, p }) {
    const n = new Float64Array(p.length);
    for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) {
        const at = (cc, rr) => (Math.min(rows - 1, Math.max(0, rr)) * cols + (closed ? (cc + cols) % cols : Math.min(cols - 1, Math.max(0, cc)))) * 3, a = at(c - 1, r), b = at(c + 1, r), d = at(c, r - 1), f = at(c, r + 1), x = [p[b] - p[a], p[b + 1] - p[a + 1], p[b + 2] - p[a + 2]], y = [p[f] - p[d], p[f + 1] - p[d + 1], p[f + 2] - p[d + 2]], m = unit(V.cross(x, y));
        n.set(m, (r * cols + c) * 3);
    }
    return n;
}
