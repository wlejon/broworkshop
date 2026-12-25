// lib/signal/iir.js — recursive filters from their analogue forefathers:
// Butterworth, Chebyshev of both kinds, elliptic and Bessel, turned to the band
// asked for and carried over to samples by the bilinear map with its edges put
// right beforehand. A design is zeros, poles and gain all the way, and only at
// the end second-order sections, so high orders and narrow bands stay exact.
//
// filter.js is the way in: design({ method: 'elliptic', ... }).

import { C, poly } from '/lib/model/num/dense.js';
import { fail } from './common.js';

const { mul, div, add, sub, abs } = C;
const neg = (a) => [-a[0], -a[1]];
const root = (a) => { if (a[1] === 0) return a[0] >= 0 ? [Math.sqrt(a[0]), 0] : [0, Math.sqrt(-a[0])]; const r = Math.sqrt((abs(a) + Math.abs(a[0])) / 2), o = Math.abs(a[1]) / (2 * r); return a[0] >= 0 ? [r, Math.sign(a[1]) * o] : [o, Math.sign(a[1]) * r]; };
const product = (list) => list.reduce(mul, [1, 0]);
// Conjugates are made, not computed, so that they are such to the last bit.
const pairs = (list) => list.flatMap((p) => (p[1] === 0 ? [p] : [p, [p[0], -p[1]]]));
const ripple = (dB) => Math.sqrt(10 ** (dB / 10) - 1);

// --- prototypes: low pass, the edge of the band at 1 rad/s -------------------------------------------

/** Three decibels down at 1, and flat. */
export function butterworth(n) {
    const p = [];
    for (let k = 0; k < Math.floor(n / 2); k++) { const a = (Math.PI * (2 * k + 1)) / (2 * n); p.push([-Math.sin(a), Math.cos(a)]); }
    if (n % 2) p.push([-1, 0]);
    return { z: [], p: pairs(p), k: 1 };
}
/** `rp` dB of even ripple up to 1. */
export function chebyshev1(n, rp) {
    const e = ripple(rp), u = Math.asinh(1 / e) / n, p = [];
    for (let k = 0; k < Math.floor(n / 2); k++) { const a = (Math.PI * (2 * k + 1)) / (2 * n); p.push([-Math.sinh(u) * Math.sin(a), Math.cosh(u) * Math.cos(a)]); }
    if (n % 2) p.push([-Math.sinh(u), 0]);
    const all = pairs(p);
    return { z: [], p: all, k: product(all.map(neg))[0] / (n % 2 ? 1 : Math.sqrt(1 + e * e)) };
}
/** Flat in the band, and `rs` dB down from 1 on. */
export function chebyshev2(n, rs) {
    const u = Math.asinh(ripple(rs)) / n, z = [], p = [];
    for (let k = 0; k < Math.floor(n / 2); k++) { const a = (Math.PI * (2 * k + 1)) / (2 * n); z.push([0, 1 / Math.cos(a)]); p.push(div([1, 0], [-Math.sinh(u) * Math.sin(a), -Math.cosh(u) * Math.cos(a)])); }
    if (n % 2) p.push([-1 / Math.sinh(u), 0]);
    const Z = pairs(z), all = pairs(p);
    return { z: Z, p: all, k: div(product(all.map(neg)), product(Z.map(neg)))[0] };
}

// Elliptic functions by Landen's steps (Orfanidis, "Lecture notes on elliptic filter design").
const agm = (a, b) => { for (let i = 0; i < 60 && Math.abs(a - b) > 1e-16 * a; i++) [a, b] = [(a + b) / 2, Math.sqrt(a * b)]; return a; };
const complement = (k) => Math.sqrt((1 - k) * (1 + k));
/** The complete elliptic integral K of the modulus k. */
export const ellipticK = (k) => Math.PI / (2 * agm(1, complement(k)));
function landen(k) { const v = []; while (k > 1e-17 && v.length < 40) { k = (k / (1 + complement(k))) ** 2; v.push(k); } return v; }
/** The modulus k for which n K'(k) / K(k) is K'(k1) / K(k1), through the nome. */
export function degreeModulus(n, k1) {
    const q = Math.exp((-Math.PI * agm(1, complement(k1))) / agm(1, k1) / n);
    let a = 0, b = 1;
    for (let m = 0; m < 60; m++) { const s = q ** (m * (m + 1)); a += s; if (s < 1e-18) break; }
    for (let m = 1; m < 60; m++) { const s = 2 * q ** (m * m); b += s; if (s < 1e-18) break; }
    return Math.min(1 - 1e-15, 4 * Math.sqrt(q) * (a / b) ** 2);
}
/** `rp` dB of ripple up to 1, and `rs` dB down from 1/k on: the sharpest there is of its order. */
export function elliptic(n, rp, rs) {
    const e = ripple(rp), k1 = e / ripple(rs), k = degreeModulus(n, k1), v = landen(k), z = [], p = [];
    // sn(i u) is i times something real, so the shift of the poles is found without complex numbers.
    let y = 1 / e, was = k1;
    for (const next of landen(k1)) { y = ((2 * y) / (1 + Math.sqrt(1 + (y * was) ** 2))) / (1 + next); was = next; }
    const shift = Math.asinh(y) / n;
    for (let i = 1; i <= Math.floor(n / 2); i++) {
        const u = ((2 * i - 1) / n) * (Math.PI / 2);
        let c = Math.cos(u), w = [Math.cos(u) * Math.cosh(shift), Math.sin(u) * Math.sinh(shift)];
        for (let j = v.length - 1; j >= 0; j--) { c = ((1 + v[j]) * c) / (1 + v[j] * c * c); const d = mul(w, w); w = div([(1 + v[j]) * w[0], (1 + v[j]) * w[1]], [1 + v[j] * d[0], v[j] * d[1]]); }
        z.push([0, 1 / (k * c)]); p.push([-Math.abs(w[1]), Math.abs(w[0])]);
    }
    if (n % 2) { let w = Math.sinh(shift); for (let j = v.length - 1; j >= 0; j--) w = ((1 + v[j]) * w) / (1 - v[j] * w * w); p.push([-w, 0]); }
    const Z = pairs(z), all = pairs(p);
    return { z: Z, p: all, k: div(product(all.map(neg)), product(Z.map(neg)))[0] / (n % 2 ? 1 : Math.sqrt(1 + e * e)) };
}

/** The same delay for all it lets through, three decibels down at 1. */
export function bessel(n) {
    if (n > 16) fail('input', `a Bessel filter of order ${n}: past 16 its roots are not exact`);
    // The reverse Bessel polynomial, in a variable that makes its last coefficient 1.
    const fact = (m) => { let f = 1; for (let i = 2; i <= m; i++) f *= i; return f; }, a = Array.from({ length: n + 1 }, (_, k) => fact(2 * n - k) / (2 ** (n - k) * fact(k) * fact(n - k)));
    const s = a[0] ** (1 / n), even = a.map((c, k) => (c * s ** k) / a[0]), p = poly.roots(even.reverse()).filter((r) => r[1] >= -1e-9).map((r) => (Math.abs(r[1]) < 1e-9 ? [r[0], 0] : r)), all = pairs(p);
    const size = (w) => abs(product(all.map((q) => div(neg(q), sub([0, w], q)))));
    let lo = 0, hi = 100;
    for (let i = 0; i < 200; i++) { const m = (lo + hi) / 2; if (size(m) > Math.SQRT1_2) lo = m; else hi = m; }
    const out = all.map((q) => [q[0] / lo, q[1] / lo]);
    return { z: [], p: out, k: product(out.map(neg))[0] };
}

/** How many poles it takes to be `rp` dB down at most at 1 and `rs` at least at `edge` (above 1). */
export function orderFor(method, rp, rs, edge) {
    const d = ripple(rs) / ripple(rp);
    let n;
    if (method === 'butterworth') n = Math.log(d) / Math.log(edge);
    else if (method === 'elliptic') { const k = 1 / edge, k1 = 1 / d; n = (agm(1, complement(k1)) / agm(1, k1)) * (agm(1, k) / agm(1, complement(k))); }
    else n = Math.acosh(d) / Math.acosh(edge);
    return Math.max(1, Math.ceil(n - 1e-9));
}

// --- to the band asked for, and to samples --------------------------------------------------------------

/** The same with every frequency w times as high. */
export const scaled = ({ z, p, k }, w) => ({ z: z.map((a) => [a[0] * w, a[1] * w]), p: p.map((a) => [a[0] * w, a[1] * w]), k: k * w ** (p.length - z.length) });
const inverted = ({ z, p, k }, w) => ({ z: [...z.map((a) => div([w, 0], a)), ...new Array(p.length - z.length).fill([0, 0])], p: p.map((a) => div([w, 0], a)), k: k * div(product(z.map(neg)), product(p.map(neg)))[0] });
const parted = (list, f, w2) => list.flatMap((a) => { const h = f(a), r = root(sub(mul(h, h), [w2, 0])); return [add(h, r), sub(h, r)]; });

/** A prototype on the band from w1 to w2 (or up to or from w1), analogue. */
export function toBand(proto, type, w1, w2) {
    if (type === 'lowpass') return scaled(proto, w1);
    if (type === 'highpass') return inverted(proto, w1);
    const c = w1 * w2, h = (w2 - w1) / 2, more = proto.p.length - proto.z.length;
    if (type === 'bandpass') { const f = (a) => [a[0] * h, a[1] * h]; return { z: [...parted(proto.z, f, c), ...new Array(more).fill([0, 0])], p: parted(proto.p, f, c), k: proto.k * (2 * h) ** more }; }
    const f = (a) => div([h, 0], a), o = Math.sqrt(c);
    return { z: [...parted(proto.z, f, c), ...Array.from({ length: more }, () => [[0, o], [0, -o]]).flat()], p: parted(proto.p, f, c), k: proto.k * div(product(proto.z.map(neg)), product(proto.p.map(neg)))[0] };
}
/** Where a frequency goes before the bilinear map, so that it comes out right: f in Hz. */
export const warp = (f, rate) => Math.tan((Math.PI * f) / rate);
/** By s = (z - 1) / (z + 1). */
export function bilinear({ z, p, k }) {
    const map = (a) => div([1 + a[0], a[1]], [1 - a[0], -a[1]]), off = (a) => [1 - a[0], -a[1]];
    return { z: [...z.map(map), ...new Array(p.length - z.length).fill([-1, 0])], p: p.map(map), k: k * div(product(z.map(off)), product(p.map(off)))[0] };
}

/**
 * Zeros, poles and gain as second-order sections [b0, b1, b2, 1, a1, a2], each pole
 * with the zeros nearest it, the sharpest last, so that no section rises far above the rest.
 */
export function sections({ z, p, k }) {
    const zeros = [...z, ...new Array(Math.max(0, p.length - z.length)).fill([0, 0])];
    if (zeros.length > p.length) fail('input', `${zeros.length} zeros and ${p.length} poles: the filter would have to know what is to come`);
    const group = (list) => {
        const near = (a) => Math.abs(a[1]) <= 1e-10 * (1 + Math.abs(a[0])), real = list.filter(near).map((a) => a[0]).sort((a, b) => a - b), out = list.filter((a) => !near(a) && a[1] > 0).map((a) => ({ at: a, c: [1, -2 * a[0], a[0] ** 2 + a[1] ** 2] }));
        // The outermost two of the real ones go together: for a band, that is one zero at each end.
        while (real.length > 1) { const a = real.shift(), b = real.pop(); out.push({ at: [Math.abs(a) > Math.abs(b) ? a : b, 0], c: [1, -(a + b), a * b] }); }
        if (real.length) out.push({ at: [real[0], 0], c: [1, -real[0], 0], one: true });
        return out;
    };
    const P = group(p).sort((a, b) => Math.abs(1 - abs(a.at)) - Math.abs(1 - abs(b.at))), Z = group(zeros), out = [];
    if (P.length !== Z.length) fail('input', 'sections: complex zeros and poles come in conjugate pairs');
    // A single pole takes a single zero, or its section would have two delays for one.
    for (const q of [...P.filter((a) => a.one), ...P.filter((a) => !a.one)]) {
        const free = Z.filter((a) => !a.used && !!a.one === !!q.one), from = free.length ? free : Z.filter((a) => !a.used), best = from.reduce((a, b) => (abs(sub(b.at, q.at)) < abs(sub(a.at, q.at)) ? b : a));
        best.used = true;
        q.b = best.c;
    }
    for (const q of P) out.unshift(Float64Array.of(...q.b, ...q.c));
    if (!out.length) return [Float64Array.of(k, 0, 0, 1, 0, 0)];
    // Each section is given a peak of about 1 but the first, which has what is left of the gain.
    let left = k;
    for (let i = 1; i < out.length; i++) {
        const s = out[i];
        let top = 0;
        for (let q = 0; q <= 64; q++) { const w = (Math.PI * q) / 64, c = [Math.cos(w), -Math.sin(w)], at = (a, b, d) => abs(add([a, 0], mul(c, add([b, 0], [d * c[0], d * c[1]])))); const g = at(s[0], s[1], s[2]) / at(1, s[4], s[5]); if (g > top) top = g; }
        const g = top > 0 && Number.isFinite(top) ? 2 ** -Math.round(Math.log2(top)) : 1;
        for (let j = 0; j < 3; j++) s[j] *= g;
        left /= g;
    }
    for (let j = 0; j < 3; j++) out[0][j] *= left;
    return out;
}
/** The zeros and poles of sections. */
export function zerosOf(sos) {
    const two = (a, b, c) => (a === 0 ? (b === 0 ? [] : [[-c / b, 0]]) : c === 0 ? [[-b / a, 0]] : poly.roots([a, b, c]));
    return { zeros: sos.flatMap((s) => two(s[0], s[1], s[2])), poles: sos.flatMap((s) => (s[4] === 0 && s[5] === 0 ? [] : two(1, s[4], s[5]))) };
}
