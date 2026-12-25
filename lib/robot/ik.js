// lib/robot/ik.js — the joints that bring an arm's tool to a pose.
//
//   const r = arm.ik(down([0.5, 0.1, 0.2]), { near: q });
//   r.solutions[0].q;           // the nearest to `near`; the others are the arm's other ways of standing there
//   r.outside;                  // ways that a joint's limit forbids, each with which joint and by how much
//   r.text;                     // in words, also why there is none
//
// Six turning joints whose last three axes meet are solved in closed form,
// however the first three stand: the wrist's place gives an equation for the third joint
// alone (of the fourth degree at most), and the rest are angles read off. Every other arm is
// brought there by damped steps from many starts. Those find what they find: an arm of
// seven joints has endlessly many ways, of which some are given.

import { solveDense, zeros } from '/lib/model/num/dense.js';
import { Random } from '/lib/frame/random.js';
import { about, add, apply, between, clamp, cross, dot, fail, len, only, placeOf, plural, poseOf, say, sayAngle, square, sub, times, turn, turnBack, turnMul, unturn, wrap } from './common.js';

/**
 * Options: near (joints to stay close to, the arm's home), only ('place': any turn will do; 'spin': the tool may turn about
 * its z), tol (metres and radians), starts and seed (for damped steps), method ('closed' or 'steps', else as the arm allows).
 * Gives { solutions, outside, method, short, text }: solutions as { q, error, left, limit }, the nearest first, `left` being how far the joint
 * nearest its limit is from it; `short` how far off the nearest stand is, where nothing gets there.
 */
export function inverse(arm, target, options = {}) {
    only('ik', options, ['near', 'only', 'tol', 'starts', 'seed', 'method']);
    const { near = arm.home, only: part = null, tol = 1e-7, starts = 60, seed = 1 } = options, want = poseOf(target, 'the pose to reach');
    if (part && part !== 'place' && part !== 'spin') fail('input', `ik: only is 'place' or 'spin', not ${part}`);
    const may = !part && !!arm.wrist, form = may && options.method !== 'steps' ? inClosedForm(arm, want, near) : null, closed = !!form;
    if (options.method === 'closed' && !closed) fail('input', 'ik: the closed form is for a whole pose and six turning joints whose last three axes meet, the first three not all parallel');
    const found = form || bySteps(arm, want, { near, part, tol, starts, random: new Random(seed) });
    const solutions = [], outside = [];
    for (const raw of found.list) {
        // The turn nearest to `near` that the limits allow.
        const q = raw.map((v, i) => intoLimits(arm.joints[i], v, near[i])), over = arm.joints.map((j, i) => ({ joint: j.name, by: Math.max(j.low - q[i], q[i] - j.high) })).reduce((a, b) => (b.by > a.by ? b : a));
        const list = over.by > 1e-9 ? outside : solutions, error = errorOf(arm, q, want, part);
        if (list.some((s) => far(arm, s.q, q) < 1e-5)) continue;
        const { joint, left } = arm.toLimit(q);
        list.push({ q, error: len(error.slice(0, 3)) + len(error.slice(3)), left, limit: joint, ...(over.by > 1e-9 ? { over: over.joint, by: over.by } : {}) });
    }
    solutions.sort((a, b) => far(arm, a.q, near) - far(arm, b.q, near));
    outside.sort((a, b) => a.by - b.by);
    const method = closed ? 'closed form' : 'damped steps', short = solutions.length || outside.length ? 0 : found.short;
    return { solutions, outside, method, short, text: told(arm, solutions, outside, short, closed, found) };
}

const sayBy = (arm, name, by) => (arm.joints.find((j) => j.name === name).type === 'revolute' ? sayAngle(by) : `${say(by)} m`);
function told(arm, solutions, outside, short, closed, found) {
    if (solutions.length) {
        const best = solutions[0];
        return `${closed ? `There ${solutions.length === 1 ? 'is one way' : `are ${solutions.length} ways`} of standing there` : `${plural(solutions.length, 'way')} of standing there ${solutions.length === 1 ? 'was' : 'were'} found`}${outside.length ? `, and ${outside.length} more past a joint's limit` : ''}.${best.left < Infinity ? ` In the nearest, ${best.limit} is the closest to its limit, with ${sayBy(arm, best.limit, best.left)} left.` : ''}`;
    }
    if (outside.length) return `The arm is long enough, but every way of standing there takes a joint past its limit; the least is ${outside[0].over}, by ${sayBy(arm, outside[0].over, outside[0].by)}.`;
    return closed ? `The pose is out of reach: ${found.why}.` : `No way of standing there was found; the nearest is ${say(short)} m off.`;
}
/** How different two sets of joints are, radians and metres alike, the angles by the shorter way where a joint turns without end. */
const far = (arm, a, b) => { let s = 0; for (let i = 0; i < a.length; i++) { const d = a[i] - b[i]; s += (arm.joints[i].high === Infinity ? wrap(d) : d) ** 2; } return Math.sqrt(s); };
function intoLimits(j, v, near) {
    if (j.type !== 'revolute') return v;
    const full = 2 * Math.PI, q = near + wrap(v - near);
    if (q >= j.low - 1e-9 && q <= j.high + 1e-9) return clamp(q, j.low, j.high);
    let best = q, over = Math.max(j.low - q, q - j.high);
    for (let k = -2; k <= 2; k++) { const u = v + k * full, o = Math.max(j.low - u, u - j.high); if (o < over - 1e-12 && (over > 1e-9)) { best = u; over = o; } }
    return over <= 1e-9 ? clamp(best, j.low, j.high) : best;
}

// --- closed form --------------------------------------------------------------------------------

/** The angle by which `from` turns about a unit axis to come over `to`; `free` where either lies on the axis. */
function angleAbout(axis, from, to, free, size) {
    const a = sub(from, times(axis, dot(axis, from))), b = sub(to, times(axis, dot(axis, to)));
    if (len(a) < 1e-9 * size || len(b) < 1e-9 * size) return free;
    return Math.atan2(dot(axis, cross(a, b)), dot(a, b));
}
/** Angles where A cos + B sin = C: two, one, or none, and by how much C is too large. */
function whereEqual(A, B, C, size) {
    const h = Math.hypot(A, B);
    if (h < 1e-12 * size) return { list: Math.abs(C) < 1e-9 * size ? [null] : [], over: Math.abs(C) };
    const r = C / h, mid = Math.atan2(B, A);
    if (Math.abs(r) > 1 + 1e-9) return { list: [], over: (Math.abs(r) - 1) * h };
    const s = Math.acos(clamp(r, -1, 1));
    return { list: s < 1e-7 || Math.PI - s < 1e-7 ? [mid + s] : [mid + s, mid - s], over: 0 };
}
/** Where a + b cos q + c sin q + d cos 2q + e sin 2q is zero: at most four places, each to rounding. */
function whereZero([a, b, c, d, e]) {
    const f = (q) => a + b * Math.cos(q) + c * Math.sin(q) + d * Math.cos(2 * q) + e * Math.sin(2 * q), g = (q) => -b * Math.sin(q) + c * Math.cos(q) - 2 * d * Math.sin(2 * q) + 2 * e * Math.cos(2 * q);
    const N = 180, h = (2 * Math.PI) / N, size = Math.abs(a) + Math.hypot(b, c) + Math.hypot(d, e) || 1, out = [];
    const root = (fn, lo, hi) => { let u = fn(lo); for (let i = 0; i < 60; i++) { const m = (lo + hi) / 2, v = fn(m); if (v === 0) return m; if ((v < 0) === (u < 0)) { lo = m; u = v; } else hi = m; } return (lo + hi) / 2; };
    const put = (q) => { if (!out.some((p) => Math.abs(wrap(p - q)) < 1e-6)) out.push(q); };
    for (let k = 0; k < N; k++) {
        const lo = k * h - 0.1234, hi = lo + h, u = f(lo), v = f(hi), du = g(lo), dv = g(hi);
        // A turning point between them can hide two roots, or one that only touches.
        if ((du < 0) !== (dv < 0)) {
            const m = root(g, lo, hi), w = f(m);
            if (Math.abs(w) < 1e-12 * size) { put(m); continue; }
            if ((u < 0) !== (w < 0)) put(root(f, lo, m));
            if ((w < 0) !== (v < 0)) put(root(f, m, hi));
        } else if ((u < 0) !== (v < 0)) put(root(f, lo, hi));
    }
    return out;
}

function inClosedForm(arm, want, near) {
    const zero = arm.frames(new Array(6).fill(0)), X = arm.axes(null, zero), wrist = arm.wrist.at, size = arm.span, list = [];
    // The wrist's place that is asked for: the tool keeps its place from the wrist in its own frame.
    const goal = apply(want, unturn(zero[6], sub(wrist, placeOf(zero[6])))), R = turnMul(want, turnBack(zero[6]));
    const [a, b, c] = X, [o1, o2] = [a.at, b.at], long = (len(cross(sub(wrist, c.at), c.along)));
    // The wrist turned about the third axis: mid + u cos q + v sin q.
    const foot = add(c.at, c.along, dot(c.along, sub(wrist, c.at))), u = sub(wrist, foot), v = cross(c.along, u);
    const W1 = sub(goal, o1), w1 = dot(a.along, W1), W = dot(W1, W1), F2 = sub(foot, o2);
    // Then a point x is wanted that lies on the wrist's circle about the second axis and on the goal's about the first.
    const hx = [dot(b.along, F2), dot(b.along, u), dot(b.along, v)], rr = [dot(F2, F2) + dot(u, u), 2 * dot(F2, u), 2 * dot(F2, v)];
    const n = cross(a.along, b.along), nn = dot(n, n), k = dot(a.along, b.along), thirds = [], shift = sub(o1, o2);
    let place, over = Infinity;
    if (nn < 1e-12) {
        // Parallel axes: both circles lie in planes of one kind, which must be the same.
        const s = Math.sign(k), lift = dot(a.along, shift), t = whereEqual(hx[1], hx[2], s * (w1 + lift) - hx[0], size);
        thirds.push(...t.list); over = t.over;
        place = (q) => {
            const r2 = rr[0] + rr[1] * Math.cos(q) + rr[2] * Math.sin(q), across = sub(shift, times(a.along, lift)), D = len(across), hz = w1 + lift, A = r2 - hz * hz, B = W - w1 * w1;
            if (D < 1e-12) return [];
            const e = times(across, 1 / D), t = (A - B + D * D) / (2 * D), y = A - t * t;
            if (y < -1e-9 * size * size) return [];
            const s = Math.sqrt(Math.max(0, y)), f = cross(a.along, e), base = add(add(o2, a.along, hz), e, t);
            return s < 1e-9 * size ? [base] : [add(base, f, s), add(base, f, -s)];
        };
        // All three parallel: the wrist's place does not say how they stand.
        if (thirds.length === 1 && thirds[0] === null) return null;
    } else {
        // Two planes meet in a line x = at + t n. In what follows [constant, cos, sin] of the third joint.
        const line = (p1, p2) => { const A = (p1 - k * p2) / nn, B = (p2 - k * p1) / nn; return [A, B]; };
        // From o1: a.x = w1, b.x = hx + b.(o2 - o1).
        const h = [hx[0] - dot(b.along, shift), hx[1], hx[2]], al = h.map((c0, i) => line(i ? 0 : w1, c0)), at = [0, 1, 2].map((i) => add(times(a.along, al[i][0]), b.along, al[i][1]));
        // |x - o2|^2 - |x - o1|^2 = rr - W, linear in x: 2 x.shift + |shift|^2.
        const m = dot(n, shift), rhs = rr.map((r, i) => r - (i ? 0 : W + dot(shift, shift)) - 2 * dot(at[i], shift));
        const q2 = (x, y) => [x[0] * y[0] + (x[1] * y[1] + x[2] * y[2]) / 2, x[0] * y[1] + x[1] * y[0], x[0] * y[2] + x[2] * y[0], (x[1] * y[1] - x[2] * y[2]) / 2, (x[1] * y[2] + x[2] * y[1]) / 2];
        const value = (p, q) => p[0] + p[1] * Math.cos(q) + p[2] * Math.sin(q), square2 = [0, 1, 2].map((i) => q2(at.map((p) => p[i]), at.map((p) => p[i]))).reduce((s, p) => s.map((c0, i) => c0 + p[i]));
        if (Math.abs(m) > 1e-9 * size) {
            const t = rhs.map((r) => r / (2 * m)), tt = q2(t, t), all = square2.map((s, i) => s + nn * tt[i] - (i ? 0 : W));
            thirds.push(...whereZero(all));
            place = (q) => [add([0, 1, 2].map((i) => o1[i] + value(at.map((p) => p[i]), q)), n, value(t, q))];
        } else {
            const t = whereEqual(rhs[1], rhs[2], -rhs[0], size * size);
            thirds.push(...t.list); over = t.over / (2 * size);
            place = (q) => {
                const p = [0, 1, 2].map((i) => value(at.map((e) => e[i]), q)), left = (W - dot(p, p)) / nn;
                if (left < -1e-9 * size * size) return [];
                const s = Math.sqrt(Math.max(0, left)), x = add(o1, p);
                return s < 1e-9 * size ? [x] : [add(x, n, s), add(x, n, -s)];
            };
        }
    }
    let wristFound = false;
    for (const t of thirds) {
        const q3 = t === null ? near[2] : t, at = add(add(foot, u, Math.cos(q3)), v, Math.sin(q3));
        for (const x of place(q3)) {
            wristFound = true;
            const q2 = angleAbout(b.along, sub(at, o2), sub(x, o2), near[1], size), q1 = angleAbout(a.along, sub(x, o1), sub(goal, o1), near[0], size);
            const R3 = turnMul(turnMul(about(a.along, q1), about(b.along, q2)), about(c.along, q3)), left = turnMul(turnBack(R3), R);
            for (const w of wristAngles(X[3].along, X[4].along, X[5].along, left, near)) list.push(polish(arm, want, [q1, q2, q3, ...w]));
        }
    }
    // The second joint goes round the first axis, so it is measured from where it comes nearest.
    const round = (p) => { const d = sub(p, o1), h = dot(a.along, d); return [Math.sqrt(Math.max(0, dot(d, d) - h * h)), h]; }, [r1, h1] = round(goal), [r2, h2] = round(o2);
    const reach = Math.hypot(r1 - r2, h1 - h2), most = len(cross(sub(c.at, o2), b.along)) + long;
    const why = wristFound ? 'the wrist gets there, but its axes cannot give the tool that turn' : reach > most ? `from its second joint the arm is ${Math.round(100 * most)} cm long, and here its wrist would have to be ${Math.round(100 * reach)} cm away` : `the wrist would have to be ${Math.round(100 * reach)} cm from the second joint, closer than the arm folds`;
    return { list: list.filter((q) => { const e = errorOf(arm, q, want, null); return len(e.slice(0, 3)) < 1e-6 * Math.max(1, size) && len(e.slice(3)) < 1e-6; }), short: Math.max(reach - most, over === Infinity ? 0 : over, 1e-6), why };
}
/** The three turns about axes a, b, c (as they stand at zero) that make up R. */
function wristAngles(a, b, c, R, near) {
    const to = turn(R, c), par = times(b, dot(b, c)), u = sub(c, par), v = cross(b, c), out = [];
    for (const q5 of whereEqual(dot(a, u), dot(a, v), dot(a, to) - dot(a, par), 1).list) {
        const five = q5 === null ? near[4] : q5, R5 = about(b, five), bent = turn(R5, c);
        // With the outer axes in one line only the sum of their angles counts; the first stays where it was.
        const inLine = len(cross(a, bent)) < 1e-7, four = inLine ? near[3] : angleAbout(a, bent, to, near[3], 1);
        const R6 = turnMul(turnBack(turnMul(about(a, four), R5)), R), s = square(c);
        out.push([four, five, Math.atan2(dot(c, cross(s, turn(R6, s))), dot(s, turn(R6, s)))]);
    }
    return out;
}
/** One or two steps of Newton's take off what rounding has left. */
function polish(arm, want, q) {
    for (let k = 0; k < 2; k++) {
        const e = errorOf(arm, q, want, null), size = len(e.slice(0, 3)) + len(e.slice(3));
        if (size < 1e-13 || size > 1e-3) break;
        const d = dampedStep(arm.jacobian(q), e, 1e-6), next = q.map((v, i) => v + d[i]), f = errorOf(arm, next, want, null);
        if (len(f.slice(0, 3)) + len(f.slice(3)) >= size) break;
        q = next;
    }
    return q;
}

// --- damped steps ----------------------------------------------------------------------------------

/** What is still missing: the way and the turn, in the world's axes, without what `part` leaves free. */
export function errorOf(arm, q, want, part, T = arm.fk(q)) {
    const [d, r] = between(T, want);
    if (part === 'place') return [...d, 0, 0, 0];
    if (part === 'spin') {
        // Only the tool's z has to come over the wanted one.
        const z = [T[2], T[5], T[8]], w = [want[2], want[5], want[8]], n = cross(z, w), s = len(n), a = Math.atan2(s, dot(z, w));
        return [...d, ...(s > 1e-12 ? times(n, a / s) : dot(z, w) < 0 ? times(square(z), Math.PI) : [0, 0, 0])];
    }
    return [...d, ...r];
}
/** d = J' (J J' + damp^2)^-1 e. */
export function dampedStep(J, e, damp) {
    const m = J.length, n = J[0].length, A = zeros(m);
    for (let a = 0; a < m; a++) for (let b = a; b < m; b++) { let s = a === b ? damp * damp : 0; for (let k = 0; k < n; k++) s += J[a][k] * J[b][k]; A[a][b] = A[b][a] = s; }
    const y = solveDense(A, e, 'the damped step'), d = new Float64Array(n);
    for (let k = 0; k < n; k++) for (let a = 0; a < m; a++) d[k] += J[a][k] * y[a];
    return d;
}
/** From q to the pose by damped steps, within the limits: { q, error, off }. */
export function approach(arm, want, start, { part = null, tol = 1e-7, most = 200 } = {}) {
    const clip = (q) => q.map((v, i) => clamp(v, arm.joints[i].low, arm.joints[i].high)), L = arm.span / 2, size = (e) => len(e.slice(0, 3)) / L + len(e.slice(3));
    let q = clip(Array.from(start)), e = errorOf(arm, q, want, part), now = size(e), damp = 0.1;
    for (let k = 0; k < most && !(len(e.slice(0, 3)) < tol && len(e.slice(3)) < tol); k++) {
        const J = arm.jacobian(q), rows = part === 'place' ? 3 : 6;
        if (part === 'spin') {
            // Turning about the tool's own z costs nothing, so it is not counted.
            const T = arm.fk(q), z = [T[2], T[5], T[8]];
            for (let i = 0; i < arm.n; i++) { const s = z[0] * J[3][i] + z[1] * J[4][i] + z[2] * J[5][i]; for (let a = 0; a < 3; a++) J[3 + a][i] -= s * z[a]; }
        }
        // A joint that stands at its limit and is pushed on takes no part.
        let d = null;
        for (let round = 0; round < 3; round++) {
            d = dampedStep(J.slice(0, rows).map((r, a) => r.map((v) => (a < 3 ? v / L : v))), e.slice(0, rows).map((v, a) => (a < 3 ? v / L : v)), damp);
            let held = false;
            arm.joints.forEach((j, i) => { if ((q[i] <= j.low && d[i] < 0) || (q[i] >= j.high && d[i] > 0)) { d[i] = 0; for (const r of J) r[i] = 0; held = true; } });
            if (!held) break;
        }
        const longest = Math.max(...d.map(Math.abs)), cut = longest > 0.6 ? 0.6 / longest : 1, next = clip(q.map((v, i) => v + cut * d[i])), f = errorOf(arm, next, want, part), then = size(f);
        if (then < now) { q = next; e = f; now = then; damp = Math.max(1e-7, damp * 0.3); } else { damp *= 5; if (damp > 100) break; }
    }
    return { q, error: e, off: len(e.slice(0, 3)), done: len(e.slice(0, 3)) < tol && len(e.slice(3)) < tol };
}
function bySteps(arm, want, { near, part, tol, starts, random }) {
    const list = [];
    let short = Infinity;
    for (let k = 0; k <= starts; k++) {
        const r = approach(arm, want, k ? arm.random(random) : near, { part, tol });
        short = Math.min(short, r.off);
        if (r.done && !list.some((q) => q.every((v, i) => Math.abs(v - r.q[i]) < 1e-4))) list.push(r.q);
        // An arm with joints to spare has a new way for every start: some are enough.
        if (list.length >= 16) break;
    }
    return { list, short: Math.max(short, tol) };
}
