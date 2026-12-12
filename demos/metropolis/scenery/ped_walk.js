// Where each of the city's people is at a time (scenery/ped_paths.js has the
// ways they keep to): a pure function of the time, the person's place in its
// street or park, and the strikes so far. Nothing is carried from one frame
// to the next, so a street seen again after the eye has been away, or the same
// time rendered twice, holds the same people in the same strides.
//
// A walker goes round its loop for ever: its own speed (1.1 to 1.6 m/s, a few
// slower), its own start on it, its own half of the lane, its own wait at the
// kerb before a crossing. Its stride's phase is the distance it has walked
// over its stride's length, so its feet keep to the ground.
//
// A strike (pedestrians.js strike()): who stands within what it wrecks is gone
// when its front reaches them; who is within EMPTY of that runs from it, the
// way along their own sidewalk that goes away from it, and is gone round the
// corner some seconds later; the street holds none of them until a couple of
// minutes on, when they come back one by one. A loop that the wreck reaches
// is not walked again.

import { DS, hash3 } from "./ped_paths.js";

/** How far past what it wrecked a strike sends people running (a share of `wrecked`). */
const EMPTY = 2.5;
const LEG_L = 0.84;   // the figure's leg, hip to sole (ped_mesh.js JOINT)

// ── Looks: muted clothes (linear albedo), heavier and darker for the cold ───
const TOPS = [
    [[0.04, 0.04, 0.045], 5], [[0.025, 0.025, 0.028], 4], [[0.03, 0.04, 0.08], 5], [[0.13, 0.13, 0.13], 4],
    [[0.3, 0.2, 0.1], 3], [[0.1, 0.11, 0.065], 3], [[0.15, 0.04, 0.05], 2], [[0.08, 0.12, 0.2], 3],
    [[0.5, 0.48, 0.44], 2.5], [[0.06, 0.1, 0.07], 2], [[0.25, 0.1, 0.05], 1.5], [[0.4, 0.35, 0.25], 2.5],
    [[0.1, 0.12, 0.16], 3], [[0.35, 0.26, 0.08], 1], [[0.38, 0.22, 0.22], 1.2], [[0.23, 0.23, 0.22], 3],
];
const BOTTOMS = [
    [[0.04, 0.06, 0.11], 6], [[0.025, 0.025, 0.028], 5], [[0.07, 0.07, 0.075], 4], [[0.3, 0.25, 0.16], 2],
    [[0.16, 0.16, 0.16], 2], [[0.03, 0.04, 0.07], 3], [[0.11, 0.075, 0.045], 2], [[0.1, 0.14, 0.22], 2.5],
];
function pick(list, h) {
    let w = 0; for (const [, x] of list) w += x;
    let a = h * w;
    for (const [c, x] of list) { if (a < x) return c; a -= x; }
    return list[list.length - 1][0];
}

/** A person's looks from its key: { top, bottom (rgb), h (m), build, look (the shader's seed for skin, hair, shoes, a coat) }. */
export function looksOf(a, b) {
    const h1 = hash3(a, b, 101), h2 = hash3(a, b, 102), h3 = hash3(a, b, 103), h4 = hash3(a, b, 104);
    const tone = 0.85 + 0.3 * hash3(a, b, 105);
    const top = pick(TOPS, h1).map((c) => c * tone), bottom = pick(BOTTOMS, h2).map((c) => c * (0.85 + 0.3 * h4));
    // Heights: about half men (1.76 +- 0.07), half women (1.63 +- 0.065); a few teenagers.
    const g = (h3 + hash3(a, b, 106) + hash3(a, b, 107) - 1.5) * 2;   // ~ N(0, 1)
    const man = h4 < 0.5;
    let h = man ? 1.76 + 0.07 * g : 1.63 + 0.065 * g;
    if (hash3(a, b, 108) < 0.04) h = 1.45 + 0.15 * h3;
    const build = (man ? 1.04 : 0.93) * (0.9 + 0.22 * hash3(a, b, 109));
    return { top, bottom, h, build, look: hash3(a, b, 110) };
}

/** The walkers of a loop (built once, with its area): their own speed, lane, waits and start. */
export function walkersOf(A, li) {
    const lp = A.loops[li], out = [];
    const nmax = Math.floor(lp.count) + (hash3(A.id, li, 1) < lp.count - Math.floor(lp.count) ? 1 : 0);
    for (let k = 0; k < Math.min(nmax, 400); k++) {
        const ka = A.id, kb = (li + 1) * 512 + k;
        const hv = hash3(ka, kb, 2);
        const v = hv < 0.08 ? 0.85 + 0.25 * hash3(ka, kb, 3) : 1.1 + 0.5 * hash3(ka, kb, 3);
        const rev = lp.kind === 'circuit' && hash3(ka, kb, 4) < 0.5;
        const legs = rev ? lp.legsR : lp.legs;
        const wc = 1.5 + 16 * hash3(ka, kb, 5) ** 1.6;
        const durs = new Float64Array(legs.length);
        let T = 0;
        legs.forEach((l, i) => { durs[i] = l.t === 'wait' ? (l.w === 'corner' ? wc : 0.9 + 0.5 * hash3(ka, kb, 6)) : l.len / v; T += durs[i]; });
        const L = looksOf(ka, kb);
        out.push({
            key: ka * 65536 + kb, A, lp, legs, durs, T, v, f: 0.12 + 0.76 * hash3(ka, kb, 7), rev,
            tau0: hash3(ka, kb, 8) * T, rank: hash3(ka, kb, 9), react: 0.4 + 1.4 * hash3(ka, kb, 10),
            flee: 8 + 18 * hash3(ka, kb, 11), back: 110 + 120 * hash3(ka, kb, 12), vrun: 3.2 + 1.4 * hash3(ka, kb, 13),
            stride: 1.42 * (L.h / 1.75) * Math.pow(v / 1.35, 0.45), ...L, strikes: [],
        });
    }
    return out;
}

/** The people standing in an area (built once). */
export function standersOf(A) {
    return A.stands.map((s) => {
        const [ka, kb] = s.key, L = looksOf(ka, kb);
        return { ...s, stand: true, key: ka * 65536 + kb, A, rank: hash3(ka, kb, 9), react: 0.3 + 1.2 * hash3(ka, kb, 10),
            flee: 8 + 15 * hash3(ka, kb, 11), back: 110 + 120 * hash3(ka, kb, 12), vrun: 3.2 + 1.4 * hash3(ka, kb, 13),
            sway: hash3(ka, kb, 14) * 100, ...L, strikes: [] };
    });
}

// ── The lanes ──────────────────────────────────────────────────────────────

const P = { x: 0, y: 0, z: 0, hx: 0, hz: 1, lux: 0, fac: 0, fx: 0, fz: 0 };
/** The point `fe` across side `sd`'s lane (0 its kerb edge, 1 its back) at s along run C, into `o`. */
function lane(C, sd, s, fe, o) {
    const L = C.side[sd], n = C.n;
    const fi = Math.max(0, Math.min(n - 1.0001, s / DS)), i = Math.floor(fi), t = fi - i;
    const mix = (a) => a[i] + (a[i + 1] - a[i]) * t;
    let tx = mix(C.tx), tz = mix(C.tz);
    const l = Math.hypot(tx, tz) || 1; tx /= l; tz /= l;
    const nx = -tz * L.sg, nz = tx * L.sg, u = mix(L.lo) + fe * (mix(L.hi) - mix(L.lo));
    o.x = mix(C.cx) + nx * u; o.z = mix(C.cz) + nz * u; o.y = mix(L.y);
    o.hx = tx; o.hz = tz; o.lux = mix(L.lux); o.fac = mix(L.fac); o.fx = nx; o.fz = nz;
    return o;
}
// The half of the lane a walker keeps to, going `dir` along side `sd`.
const band = (sd, dir, f) => ((sd ? -1 : 1) * dir > 0 ? 0.5 + 0.5 * f : 0.5 * f);
const Q0 = { ...P }, Q1 = { ...P }, X0 = { ...P }, X1 = { ...P };

/** Where a walker is `d` m into moving leg `l`, into `o`. */
function legAt(W, l, d, o) {
    const C = W.A;
    if (l.t === 'side') {
        lane(C, l.side, l.s0 + l.dir * d, band(l.side, l.dir, W.f), o);
        o.hx *= l.dir; o.hz *= l.dir;
    } else if (l.t === 'cross') {
        // (Its half of the lane on the two sides: the side legs' either side of the crossing.)
        const fe = W.rev ? 0.5 * W.f : 0.5 + 0.5 * W.f;
        const A0 = lane(C, l.from, l.s, fe, X0), A1 = lane(C, l.to, l.s, fe, X1);
        const f = Math.min(1, d / l.len);
        const Y = C.crossY[l.end], cn = Y.length - 1;
        // (The road's camber and kerbs: the ground across, less its straight line, on the lanes' line.)
        const g = l.from === 0 ? f : 1 - f, gi = Math.min(cn - 1e-4, g * cn), k = Math.floor(gi), gt = gi - k;
        const prof = Y[k] + (Y[k + 1] - Y[k]) * gt - (Y[0] + (Y[cn] - Y[0]) * g);
        o.x = A0.x + (A1.x - A0.x) * f; o.z = A0.z + (A1.z - A0.z) * f; o.y = A0.y + (A1.y - A0.y) * f + prof;
        const hl = Math.hypot(A1.x - A0.x, A1.z - A0.z) || 1;
        o.hx = (A1.x - A0.x) / hl; o.hz = (A1.z - A0.z) / hl;
        o.lux = A0.lux + (A1.lux - A0.lux) * f; o.fac = 0; o.fx = 0; o.fz = 0;
    } else {
        // A park's stroll, keeping 0.35 m to the right of its line.
        const S = l.seg, a = l.dir > 0 ? d : S.len - d, hx = S.dx * l.dir, hz = S.dz * l.dir;
        o.x = S.ax + S.dx * a + hz * 0.35; o.z = S.az + S.dz * a - hx * 0.35;
        const fi = Math.min(S.ys.length - 1.0001, a / 2), i = Math.floor(fi);
        o.y = S.ys[i] + (S.ys[i + 1] - S.ys[i]) * (fi - i);
        o.hx = hx; o.hz = hz; o.lux = 0; o.fac = 0; o.fx = 0; o.fz = 0;
    }
    return o;
}
const yawOf = (hx, hz) => Math.atan2(hx, hz);
function turnTo(a, b, k) {
    let d = b - a;
    while (d > Math.PI) d -= 2 * Math.PI;
    while (d <= -Math.PI) d += 2 * Math.PI;
    if (Math.abs(Math.abs(d) - Math.PI) < 1e-3) d = Math.PI;   // (a turn about: one way always)
    return a + d * k;
}
// The previous / next moving leg of leg i.
const prevMoving = (legs, i) => { for (let k = 1; k <= legs.length; k++) { const j = (i - k + legs.length) % legs.length; if (legs[j].t !== 'wait') return j; } return i; };
const nextMoving = (legs, i) => { for (let k = 1; k <= legs.length; k++) { const j = (i + k) % legs.length; if (legs[j].t !== 'wait') return j; } return i; };

/**
 * A walker on its loop at time t, its strikes aside: into `o` its place (x, y, z), yaw,
 * dist (m walked since time 0: its stride's phase), gait (1 walking, 0 standing), lux,
 * fac and (fx, fz) the shop fronts' light and the way to them; and `ell` how far round the
 * loop it is (m, waits aside).
 */
export function walkAt(W, t, o) {
    const legs = W.legs, durs = W.durs, tt = t + W.tau0;
    const cyc = Math.floor(tt / W.T);
    let tau = tt - cyc * W.T, ell = 0;
    for (let i = 0; i < legs.length; i++) {
        const l = legs[i];
        if (tau >= durs[i] && i < legs.length - 1) { tau -= durs[i]; if (l.t !== 'wait') ell += l.len; continue; }
        if (l.t !== 'wait') {
            const d = Math.min(l.len, tau * W.v);
            legAt(W, l, d, o);
            let yaw = yawOf(o.hx, o.hz);
            // (Turned onto it over its first metre and a bit.)
            if (d < 1.2) {
                const p = legs[prevMoving(legs, i)];
                const q = legAt(W, p, p.len, Q1);
                yaw = turnTo(yawOf(q.hx, q.hz), yaw, 0.5 + 0.5 * d / 1.2);
            } else if (d > l.len - 1.2) {
                const nx = legs[nextMoving(legs, i)];
                if (legs[(i + 1) % legs.length].t !== 'wait') {
                    const q = legAt(W, nx, 0, Q1);
                    yaw = turnTo(yaw, yawOf(q.hx, q.hz), 0.5 * (d - l.len + 1.2) / 1.2);
                }
            }
            o.yaw = yaw; o.gait = 1; o.ell = ell + d;
            o.dist = cyc * W.lp.D + ell + d;
            return o;
        }
        // Waiting (at the kerb, or turning about): where the last leg left it, turning to the next.
        const a = legs[prevMoving(legs, i)], b = legs[nextMoving(legs, i)];
        legAt(W, b, 0, Q0);
        legAt(W, a, a.len, o);
        const ya = yawOf(o.hx, o.hz);
        const turn = Math.min(1, tau / Math.min(1.2, durs[i]));
        o.yaw = turnTo(ya, yawOf(Q0.hx, Q0.hz), turn * turn * (3 - 2 * turn));
        // (Blending the next leg's start in: the lane's half may differ about a turn.)
        const k = Math.min(1, tau / durs[i]);
        o.x += (Q0.x - o.x) * k; o.z += (Q0.z - o.z) * k; o.y += (Q0.y - o.y) * k;
        const ramp = 0.6;
        o.gait = Math.max(0, Math.min(1, Math.max(1 - tau / ramp, (tau - durs[i] + ramp) / ramp)));
        o.ell = ell; o.dist = cyc * W.lp.D + ell;
        return o;
    }
    return o;
}

/** Where `ell` m round its loop (waits aside) puts a walker, into `o`. */
function along(W, ell, o) {
    const D = W.lp.D, legs = W.legs;
    let e = ((ell % D) + D) % D;
    for (let i = 0; i < legs.length; i++) {
        const l = legs[i];
        if (l.t === 'wait') continue;
        if (e <= l.len || i === legs.length - 1) return legAt(W, l, Math.min(e, l.len), o);
        e -= l.len;
    }
    return o;
}

// ── Strikes ────────────────────────────────────────────────────────────────

const R0 = { ...P };
// What strike k (S) means for person X: worked out once, from where X was when it struck.
function fateOf(X, S, k) {
    if (X.strikes[k]) return X.strikes[k];
    let x, z;
    if (X.stand) { x = X.x; z = X.z; } else { walkAt(X, S.t0, R0); x = R0.x; z = R0.z; }
    const d0 = Math.hypot(x - S.x, z - S.z), hit = S.t0 + d0 / S.front;
    const F = { d0, hit, mode: d0 < S.wrecked ? 'gone' : d0 < EMPTY * S.wrecked ? 'flee' : 'none', dead: deadLoop(X, S) };
    if (F.mode === 'flee') {
        const tr = hit + X.react;
        F.tr = tr;
        if (X.stand) {
            F.dx = (x - S.x) / (d0 || 1); F.dz = (z - S.z) / (d0 || 1);
            if (X.side != null) { lane(X.A, X.side, X.s, 0.5, R0); F.dir = (R0.hx * F.dx + R0.hz * F.dz) >= 0 ? 1 : -1; }
        } else {
            walkAt(X, tr, R0);
            F.ell = R0.ell; F.dist = R0.dist;
            const p = along(X, F.ell + 3, { ...P }), q = along(X, F.ell - 3, { ...P });
            F.dir = Math.hypot(p.x - S.x, p.z - S.z) >= Math.hypot(q.x - S.x, q.z - S.z) ? 1 : -1;
        }
    }
    X.strikes[k] = F;
    return F;
}
// Whether what strike S wrecked reaches X's loop (or where X stands): then none come back to it.
function deadLoop(X, S) {
    const key = `dead${S.id}`;
    const holder = X.stand ? X : X.lp;
    if (holder[key] != null) return holder[key];
    const r = S.wrecked + 4;
    let dead = false;
    if (X.stand) dead = Math.hypot(X.x - S.x, X.z - S.z) < r;
    else if (X.A.kind === 'chain') {
        const C = X.A;
        for (let i = 0; i < C.n && !dead; i++) dead = Math.hypot(C.cx[i] - S.x, C.cz[i] - S.z) < r + C.halfW + C.walkW;
    } else {
        const Sg = X.lp.legs[0].seg;
        for (let d = 0; d <= Sg.len && !dead; d += 4) dead = Math.hypot(Sg.ax + Sg.dx * d - S.x, Sg.az + Sg.dz * d - S.z) < r;
    }
    holder[key] = dead;
    return dead;
}

/**
 * A person at time t, the strikes so far (`strikes`, oldest first) with it: into `o` as
 * walkAt has it, and `size` (1 drawn whole, 0 not drawn: shrunk away as one leaves), or
 * null when not there at all.
 */
export function personAt(X, t, strikes, o) {
    if (X.stand) standAt(X, t, o); else walkAt(X, t, o);
    o.size = 1; o.run = 0;
    for (let k = 0; k < strikes.length; k++) {
        const S = strikes[k];
        if (t < S.t0) break;
        const F = fateOf(X, S, k);
        if (F.mode === 'none') {
            // (Out past where it sent people running, on a loop it wrecked: gone once the street empties.)
            if (F.dead && t > S.t0 + 150) return null;
            continue;
        }
        if (t < (F.mode === 'gone' ? F.hit : F.tr)) continue;
        if (F.mode === 'gone') return null;
        const since = t - F.tr;
        if (since < X.flee) {
            // Running from it: along its own way (or straight off, from a park's lawn).
            const run = X.vrun * since;
            if (!X.stand) {
                along(X, F.ell + F.dir * run, o);
                o.hx *= F.dir; o.hz *= F.dir;
                o.dist = F.dist + run;
            } else if (X.side != null) {
                const C = X.A;
                lane(C, X.side, Math.max(1, Math.min(C.L - 1, X.s + F.dir * run)), 0.5, o);
                o.hx *= F.dir; o.hz *= F.dir;
                o.dist = run;
            } else {
                o.x = X.x + F.dx * run; o.z = X.z + F.dz * run; o.hx = F.dx; o.hz = F.dz; o.dist = run;
            }
            o.yaw = yawOf(o.hx, o.hz);
            // (From a stand into a run over half a second.)
            o.gait = 1 + Math.min(1, since / 0.5);
            o.run = 1;
            o.size = Math.min(1, (X.flee - since) / 0.6);
            continue;
        }
        if (F.dead || t < S.t0 + X.back) return null;
        // Back again, stepping out over half a second.
        o.size = Math.min(o.size, (t - S.t0 - X.back) / 0.5);
    }
    return o.size > 0.01 ? o : null;
}

/** Someone standing: where, facing which way, swaying a little. */
function standAt(X, t, o) {
    const C = X.A;
    if (X.side != null) {
        if (X.y0 == null) {
            lane(C, X.side, X.s, X.uAbs != null ? 0 : X.f, R0);
            if (X.uAbs != null) { const L = C.side[X.side], i = Math.min(C.n - 1, Math.round(X.s / DS)), du = X.uAbs - L.lo[i]; R0.x += R0.fx * du; R0.z += R0.fz * du; }
            X.x = R0.x; X.z = R0.z; X.y0 = R0.y; X.lux = R0.lux; X.fac = R0.fac; X.fx = R0.fx; X.fz = R0.fz;
            // Facing the shop, the road, or the one beside (along the lane, a little toward the shops).
            if (X.face === 'in') X.yaw = yawOf(R0.fx, R0.fz);
            else if (X.face === 'road') X.yaw = yawOf(-R0.fx, -R0.fz);
            else if (X.face === 'pairA') X.yaw = yawOf(R0.hx + 0.4 * R0.fx, R0.hz + 0.4 * R0.fz);
            else X.yaw = yawOf(-R0.hx + 0.4 * R0.fx, -R0.hz + 0.4 * R0.fz);
        }
        o.x = X.x; o.y = X.y0; o.z = X.z; o.lux = X.lux; o.fac = X.fac; o.fx = X.fx; o.fz = X.fz;
    } else {
        o.x = X.x; o.y = X.y; o.z = X.z; o.lux = 0; o.fac = 0; o.fx = 0; o.fz = 0;
        X.yaw ??= yawOf(X.hx, X.hz);
    }
    o.yaw = X.yaw; o.hx = Math.sin(X.yaw); o.hz = Math.cos(X.yaw);
    o.gait = 0; o.dist = 0; o.ell = 0;
    // (The idle sway's phase: slow, each its own.)
    o.idle = t * 0.45 + X.sway;
    return o;
}
