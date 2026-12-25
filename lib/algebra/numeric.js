// lib/algebra/numeric.js: values of expressions, to any precision and with their error.
//
// A complex value is [re, im], two balls (real.js); an imaginary part that is
// exactly nothing is the ball 0. `evaluate` answers null for what it cannot say.

import { Q, bernoulli, factorial } from './num.js';
import * as R from './real.js';
import { E, EULER, PI, UNDEF, ex, hooks, isInt, isReal, symbolsOf } from './core.js';
import { coefficientsIn } from './normal.js';

const { Ball, ZERO, ONE, HALF } = R;
const real = (x) => x && [x, ZERO];
const isRealValue = (z) => z[1].isExactZero();

// ---- Complex arithmetic ----

export const cadd = (a, b, p) => [R.add(a[0], b[0], p), R.add(a[1], b[1], p)];
export const cneg = (a) => [R.neg(a[0]), R.neg(a[1])];
export const csub = (a, b, p) => cadd(a, cneg(b), p);
export function cmul(a, b, p) {
    if (isRealValue(a)) return [R.mul(a[0], b[0], p), R.mul(a[0], b[1], p)];
    if (isRealValue(b)) return [R.mul(a[0], b[0], p), R.mul(a[1], b[0], p)];
    return [R.sub(R.mul(a[0], b[0], p + 4), R.mul(a[1], b[1], p + 4), p), R.add(R.mul(a[0], b[1], p + 4), R.mul(a[1], b[0], p + 4), p)];
}
const norm2 = (a, p) => (isRealValue(a) ? R.mul(a[0], a[0], p) : R.add(R.mul(a[0], a[0], p), R.mul(a[1], a[1], p), p));
export function cdiv(a, b, p) {
    if (isRealValue(b)) { const x = R.div(a[0], b[0], p), y = R.div(a[1], b[0], p); return x && y && [x, y]; }
    const n = norm2(b, p + 8), t = cmul(a, [b[0], R.neg(b[1])], p + 8), x = R.div(t[0], n, p), y = R.div(t[1], n, p);
    return x && y && [x, y];
}
export const cabs = (a, p) => (isRealValue(a) ? R.abs(a[0]) : R.sqrt(R.abs(norm2(a, p + 4)), p));
const hull = (h) => new Ball(0n, h.r + (h.m < 0n ? -h.m : h.m), h.e);   // everything from -|h| to |h|
export function csqrt(a, p) {
    if (isRealValue(a)) {
        const s = a[0].sign();
        if (s === 0) return a;
        if (s === 1) return [R.sqrt(a[0], p), ZERO];
        if (s === -1) return [ZERO, R.sqrt(R.neg(a[0]), p)];
        const h = R.sqrt(R.abs(a[0]), p);
        return [h, h];   // one of the two is zero, and it is not known which
    }
    const l = clog(a, p + 4);
    if (l) return cexp([R.mul(l[0], HALF, p + 4), R.mul(l[1], HALF, p + 4)], p);
    const h = hull(R.sqrt(cabs(a, p), p));
    return [h, h];
}
export function cexp(a, p) {
    const r = R.exp(a[0], p + 4);
    if (!r) return null;
    if (isRealValue(a)) return [r, ZERO];
    const t = R.sincos(a[1], p + 4);
    return t && [R.mul(r, t[1], p), R.mul(r, t[0], p)];
}
export function clog(a, p) {
    if (isRealValue(a)) {
        const s = a[0].sign();
        return s === 1 ? real(R.log(a[0], p)) : s === -1 ? [R.log(R.neg(a[0]), p), R.pi(p)] : null;
    }
    const l = R.log(norm2(a, p + 8), p + 4), t = R.atan2(a[1], a[0], p);
    return l && t && [R.mul(l, HALF, p), t];
}
function cpowInt(a, k, p) {
    if (isRealValue(a)) return real(R.powInt(a[0], k, p));
    if (k < 0) { const b = cpowInt(a, -k, p + 4); return b && cdiv([ONE, ZERO], b, p); }
    let r = [ONE, ZERO];
    for (; k > 0; k = Math.floor(k / 2)) { if (k & 1) r = cmul(r, a, p + 16); if (k > 1) a = cmul(a, a, p + 16); }
    return r;
}

// ---- Functions ----

const onReals = (f) => (a, p) => (isRealValue(a) ? real(f(a[0], p)) : null);
const one = [ONE, ZERO], i = [ZERO, ONE];
const chain = (p, ...steps) => { let z = steps[0]; for (let k = 1; z && k < steps.length; k++) z = steps[k](z); return z; };

function csin(a, p) {
    const t = R.sincos(a[0], p + 4);
    if (!t) return null;
    if (isRealValue(a)) return real(t[0]);
    const u = R.exp(a[1], p + 8), v = u && R.div(ONE, u, p + 8);
    return v && [R.mul(R.mul(t[0], R.add(u, v, p + 4), p + 4), HALF, p), R.mul(R.mul(t[1], R.sub(u, v, p + 4), p + 4), HALF, p)];
}
const quarterTurn = (p) => [R.mul(R.pi(p), HALF, p), ZERO];
function ccos(a, p) {
    const t = R.sincos(a[0], p + 4);
    if (!t) return null;
    if (isRealValue(a)) return real(t[1]);
    const u = R.exp(a[1], p + 8), v = u && R.div(ONE, u, p + 8);
    return v && [R.mul(R.mul(t[1], R.add(u, v, p + 4), p + 4), HALF, p), R.mul(R.mul(t[0], R.sub(v, u, p + 4), p + 4), HALF, p)];
}
const csinh = (a, p) => { const s = csin([R.neg(a[1]), a[0]], p); return s && [s[1], R.neg(s[0])]; };   // -i sin(i a)
const ccosh = (a, p) => ccos([R.neg(a[1]), a[0]], p);
const quotient = (f, g) => (a, p) => { const x = f(a, p + 8), y = g(a, p + 8); return x && y && cdiv(x, y, p); };

function casin(a, p) {
    const w = p + 8, s = csub(one, cmul(a, a, w), w);
    if (isRealValue(a) && s[0].sign() !== -1 && R.low(R.abs(a[0])).cmp(new Q(1n, 1n)) <= 0) {
        const t = R.sqrt(s[0].hasZero() ? R.abs(s[0]) : s[0], w), x = a[0].sign();
        if (x === null) return t.sign() === 1 ? real(R.atan(R.div(a[0], t, w), p)) : null;
        return x === 0 ? a : real(R.atan2(a[0], t, p));
    }
    const z = clog(cadd(cmul(i, a, w), csqrt(s, w), w), w);
    return z && [z[1], R.neg(z[0])];
}
function catan(a, p) {
    if (isRealValue(a)) return real(R.atan(a[0], p));
    const w = p + 8, t = cmul(i, a, w), x = clog(csub(one, t, w), w), y = clog(cadd(one, t, w), w);
    return x && y && cmul([ZERO, HALF], csub(x, y, w), p);
}
function catanh(a, p) {
    const w = p + 8, x = clog(cadd(one, a, w), w), y = clog(csub(one, a, w), w);
    return x && y && cmul([HALF, ZERO], csub(x, y, w), p);
}
function casinh(a, p) {
    if (a[0].sizeExponent() > 5000) return null;
    const w = p + 8 + Math.max(0, Number.isFinite(a[0].sizeExponent()) ? 2 * a[0].sizeExponent() : 0);
    return chain(p, cadd(cmul(a, a, w), one, w), (z) => csqrt(z, w), (z) => clog(cadd(a, z, w), p));
}
function cacosh(a, p) {
    const w = p + 8, x = csqrt(csub(a, one, w), w), y = csqrt(cadd(a, one, w), w);
    return x && y && clog(cadd(a, cmul(x, y, w), w), p);
}
function digamma(x, p) {
    if (x.sign() !== 1) return null;
    const w = p + 24, n = Math.max(0, Math.ceil(w / 7 + 6 - x.toNumber()));
    let z = x, sum = ZERO;
    for (let k = 0; k < n; k++) { sum = R.sub(sum, R.div(ONE, z, w), w); z = R.add(z, ONE, w); }
    sum = R.sub(R.add(sum, R.log(z, w), w), R.div(HALF, z, w), w);
    const z2 = R.mul(z, z, w);
    for (let k = 1, power = z2; ; k++, power = R.mul(power, z2, w)) {
        const t = R.div(R.fromQ(bernoulli(2 * k).div(new Q(BigInt(2 * k), 1n)), w), power, w);
        if (t.sizeExponent() < -w + 4 || k > w) return R.add(sum, new Ball(0n, 1n, t.sizeExponent()), p);
        sum = R.sub(sum, t, w);
    }
}
function zeta(s, p) {   // Euler and Maclaurin, for s > 1
    if (R.low(s).cmp(new Q(1n, 1n)) <= 0) return null;
    const w = p + 24, n = Math.ceil(w / 6) + 4, power = (k) => R.exp(R.neg(R.mul(s, R.log(new Ball(BigInt(k), 0n, 0), w), w)), w);
    let sum = ZERO;
    for (let k = 1; k < n; k++) sum = R.add(sum, power(k), w);
    const N = new Ball(BigInt(n), 0n, 0), last = power(n), less = R.sub(s, ONE, w);
    sum = R.add(sum, R.div(R.mul(last, N, w), less, w), w);
    sum = R.add(sum, R.mul(last, HALF, w), w);
    let rising = s, scale = R.div(last, N, w);
    for (let k = 1; ; k++) {
        const t = R.mul(R.mul(R.fromQ(bernoulli(2 * k).div(new Q(factorial(2 * k), 1n)), w), rising, w), scale, w);
        if (t.sizeExponent() < -w + 4 || k > w) return R.add(sum, new Ball(0n, 1n, t.sizeExponent()), p);
        sum = R.add(sum, t, w);
        const at = (j) => R.add(s, new Ball(BigInt(j), 0n, 0), w);
        rising = R.mul(rising, R.mul(at(2 * k - 1), at(2 * k), w), w);
        scale = R.div(scale, R.mul(N, N, w), w);
    }
}
const extreme = (s) => (a, b, p) => {
    if (!isRealValue(a) || !isRealValue(b)) return null;
    const d = R.abs(R.sub(a[0], b[0], p + 2)), t = R.add(a[0], b[0], p + 2);
    return real(R.mul(R.add(t, s > 0 ? d : R.neg(d), p + 2), HALF, p));
};
const step = (f) => (a) => { const s = isRealValue(a) ? a[0].sign() : null; return s === null ? null : real(f(s)); };

const VALUES = {
    log: clog, sin: csin, cos: ccos, tan: quotient(csin, ccos), sinh: csinh, cosh: ccosh, tanh: quotient(csinh, ccosh),
    asin: casin, acos: (a, p) => { const s = casin(a, p + 4); return s && csub(quarterTurn(p + 4), s, p); },
    atan: catan, asinh: casinh, acosh: cacosh, atanh: catanh,
    atan2: (y, x, p) => (isRealValue(x) && isRealValue(y) ? real(R.atan2(y[0], x[0], p)) : null),
    abs: (a, p) => real(cabs(a, p)), re: (a) => [a[0], ZERO], im: (a) => [a[1], ZERO], conj: (a) => [a[0], R.neg(a[1])],
    arg: (a, p) => real(R.atan2(a[1], a[0], p)),
    sign: step((s) => new Ball(BigInt(s), 0n, 0)), heaviside: step((s) => (s > 0 ? ONE : s < 0 ? ZERO : HALF)),
    floor: (a) => { if (!isRealValue(a)) return null; const x = R.low(a[0]).floor(); return x === R.high(a[0]).floor() ? real(new Ball(x, 0n, 0)) : null; },
    ceil: (a) => { if (!isRealValue(a)) return null; const x = R.low(a[0]).ceil(); return x === R.high(a[0]).ceil() ? real(new Ball(x, 0n, 0)) : null; },
    max: extreme(1), min: extreme(-1),
    erf: onReals(R.erf), erfi: onReals(R.erfi), Ei: onReals(R.Ei), Si: onReals(R.Si), Ci: onReals(R.Ci), Li2: onReals(R.Li2),
    gamma: onReals(R.gamma), lambertW: onReals(R.lambertW), digamma: onReals(digamma), zeta: onReals(zeta),
    binomial: (n, k, p) => {
        const w = p + 16, g = (z) => VALUES.gamma(cadd(z, one, w), w), a = g(n), b = g(k), c = g(csub(n, k, w));
        return a && b && c && cdiv(a, cmul(b, c, w), p);
    },
};

/** The value of e with p bits of care, [re, im], or null. `env`: a Map from symbols (or other parts of e) to values. */
export function evaluate(e, env = new Map(), p = 64) {
    const memo = new Map();
    const go = (x) => {
        if (memo.has(x)) return memo.get(x);
        const r = env.has(x) ? env.get(x) : value(x);
        memo.set(x, r);
        return r;
    };
    const value = (x) => {
        switch (x.k) {
        case 'num': return [R.fromQ(x.v, p), ZERO];
        case 'const': return x === PI ? real(R.pi(p)) : x === E ? real(R.exp(ONE, p)) : x === EULER ? real(R.eulerGamma(p)) : null;
        case 'add': case 'mul': {
            let r = null;
            for (const a of x.args) {
                const z = go(a);
                if (!z) return null;
                r = !r ? z : x.k === 'add' ? cadd(r, z, p) : cmul(r, z, p);
            }
            return r;
        }
        case 'pow': return power(x.args[0], x.args[1]);
        case 'fn': return apply(x);
        default: return null;
        }
    };
    const power = (b, y) => {
        if (b === E) { const z = go(y); return z && cexp(z, p); }
        const a = go(b);
        if (!a) return null;
        if (isInt(y) && y.v.abs().cmp(new Q(1000000n, 1n)) < 0) return cpowInt(a, Number(y.v.n), p);
        if (y.k === 'num' && y.v.d === 2n && y.v.abs().n < 100000n) { const s = csqrt(a, p + 4); return s && cpowInt(s, Number(y.v.n), p); }
        const z = go(y);
        if (!z) return null;
        if (isRealValue(a) && a[0].isExactZero()) return z[0].sign() === 1 ? a : null;
        const l = clog(a, p + 8), t = l && cmul(l, z, p + 8);
        return t && cexp(t, p);
    };
    const apply = (x) => {
        if (x.name === 'root') return rootValue(x, p);
        if (x.name === 'rootsum') {
            const c = coefficientsIn(x.args[0], x.args[2]), zs = c && c.map((k) => go(k)), roots = zs && zs.every(Boolean) && rootsOf(zs, p + 16);
            if (!roots) return null;
            let sum = [ZERO, ZERO];
            for (const z of roots) {
                const v = evaluate(x.args[1], new Map([...env, [x.args[2], z]]), p + 8);
                if (!v) return null;
                sum = cadd(sum, v, p);
            }
            return sum;
        }
        if (x.name === 'piecewise') {
            for (let k = 0; k < x.args.length; k += 2) {
                const c = k + 1 < x.args.length ? truth(x.args[k + 1], go) : true;
                if (c === null) return null;
                if (c) return go(x.args[k]);
            }
            return null;
        }
        const f = VALUES[x.name];
        if (!f) return null;
        const args = x.args.map(go);
        if (!args.every(Boolean)) return null;
        if (f.length !== args.length + 1 && args.length > 1) return args.reduce((a, b) => a && f(a, b, p));
        return f(...args, p);
    };
    return go(ex(e));
}
/** Whether a relation holds of the values `go` gives: true, false or null. */
function truth(c, go) {
    if (c.k === 'fn') {
        if (c.name === 'true') return true;
        if (c.name === 'false') return false;
        const t = c.args.map((a) => truth(a, go));
        if (c.name === 'not') return t[0] === null ? null : !t[0];
        if (c.name === 'and') return t.includes(false) ? false : t.includes(null) ? null : true;
        if (c.name === 'or') return t.includes(true) ? true : t.includes(null) ? null : false;
        return null;
    }
    if (c.k !== 'rel') return null;
    const a = go(c.args[0]), b = go(c.args[1]);
    if (!a || !b) return null;
    const d = csub(a, b, 256), s = isRealValue(d) ? d[0].sign() : d[1].sign() ? 2 : null;
    if (s === null) return null;
    return c.name === '=' ? s === 0 : c.name === '!=' ? s !== 0 : s === 2 ? null : c.name === '<' ? s < 0 : s <= 0;
}
export const holds = (c, env, p = 128) => truth(c, (x) => evaluate(x, env, p));

// ---- Roots of polynomials ----

/**
 * All the roots of a polynomial with no double root, from its coefficients (values,
 * constant first): each alone in its ball, which is proven; real ones with no
 * imaginary part, in rising order, then the others by real and imaginary part.
 * Null when p bits do not part them.
 */
export function rootsOf(coefficients, p) {
    const n = coefficients.length - 1;
    if (n < 1) return [];
    const w = p + 32, top = coefficients[n], c = coefficients.map((a) => cdiv(a, top, w));
    if (c.some((a) => !a)) return null;
    let k = -Infinity;
    for (let j = 0; j < n; j++) k = Math.max(k, Math.ceil(Math.max(c[j][0].sizeExponent(), c[j][1].sizeExponent()) / (n - j)));
    if (k === -Infinity) return n === 1 ? [[ZERO, ZERO]] : null;
    const moved = (b, s) => (b.isExactZero() ? b : new Ball(b.m, b.r, b.e + s));
    const small = c.map(([x, y], j) => [moved(x, k * (j - n)), moved(y, k * (j - n))]);   // the polynomial in z / 2^k
    // In doubles, by Aberth's method.
    const a = small.map(([x, y]) => [x.toNumber(), y.toNumber()]), z = [];
    for (let j = 0; j < n; j++) { const t = 2 * Math.PI * (j + 0.31) / n, r = 0.5 + 0.4 * ((j * 7) % n) / n; z.push([r * Math.cos(t), r * Math.sin(t)]); }
    const quotient_ = (x, y) => { const d = y[0] * y[0] + y[1] * y[1]; return [(x[0] * y[0] + x[1] * y[1]) / d, (x[1] * y[0] - x[0] * y[1]) / d]; };
    for (let round = 0; round < 500; round++) {
        let moving = 0;
        for (let j = 0; j < n; j++) {
            const [x, y] = z[j];
            let f = a[n], g = [0, 0];
            for (let m = n - 1; m >= 0; m--) {
                g = [g[0] * x - g[1] * y + f[0], g[0] * y + g[1] * x + f[1]];
                f = [f[0] * x - f[1] * y + a[m][0], f[0] * y + f[1] * x + a[m][1]];
            }
            if (f[0] === 0 && f[1] === 0) continue;
            const s = quotient_(g, f);   // p'/p
            for (let m = 0; m < n; m++) if (m !== j) { const u = quotient_([1, 0], [x - z[m][0], y - z[m][1]]); s[0] -= u[0]; s[1] -= u[1]; }
            const d = quotient_([1, 0], s);
            if (!Number.isFinite(d[0] + d[1])) { z[j] = [x * 1.01 + 1e-3, y + 1e-3]; moving = 1; continue; }
            z[j] = [x - d[0], y - d[1]];
            moving = Math.max(moving, Math.hypot(d[0], d[1]));
        }
        if (moving < 1e-15) break;
    }
    // Newton's steps, then the disc round each that must hold a root.
    const exact = (b) => new Ball(b.m, 0n, b.e), at = (x, bits) => {
        let f = small[n], g = [ZERO, ZERO];
        for (let m = n - 1; m >= 0; m--) { g = cadd(cmul(g, x, bits), f, bits); f = cadd(cmul(f, x, bits), small[m], bits); }
        return cdiv(f, g, bits);
    };
    const allReal = coefficients.every(isRealValue), out = [];
    for (const [x, y] of z) {
        if (!Number.isFinite(x + y)) return null;
        let v = [exact(R.fromQ(Q.from(x), 60)), exact(R.fromQ(Q.from(y), 60))];
        for (let bits = 50; bits < 2 * w; bits *= 2) {
            const d = at(v, w);
            if (!d) return null;
            const next = csub(v, d, w);
            v = [exact(next[0]), exact(next[1])];
        }
        const d = at(v, w), size = d && cabs(d, w);
        if (!size) return null;
        out.push({ v, r: R.mul(hull(size), new Ball(BigInt(n), 0n, 0), 32) });
    }
    const apart = (u, v) => {
        const d = cabs(csub(u.v, v.v, w), w), gap = R.sub(R.sub(d, R.abs(u.r), w), R.abs(v.r), w);
        return gap.sign() === 1;
    };
    for (let j = 0; j < n; j++) for (let m = 0; m < j; m++) if (!apart(out[j], out[m])) return null;
    const roots = out.map((u, j) => {
        const mirrored = { v: [u.v[0], R.neg(u.v[1])], r: u.r };
        const onAxis = allReal && out.every((o, m) => m === j || apart(mirrored, o));   // its conjugate is itself
        return [R.add(u.v[0], u.r, w), onAxis ? ZERO : R.add(u.v[1], u.r, w)];
    });
    const order = (x, y) => { const s = R.sub(x, y, w).sign(); return s === null ? 0 : s; };
    roots.sort((x, y) => (isRealValue(y) ? 1 : 0) - (isRealValue(x) ? 1 : 0) || order(x[0], y[0]) || order(x[1], y[1]));
    return roots.map(([x, y]) => [moved(x, k), moved(y, k)]);
}
const rootMemo = new Map();
function rootValue(x, p) {
    const [f, z, k] = x.args, c = coefficientsIn(f, z), key = `${f.id}:${p}`;
    let roots = rootMemo.get(key);
    if (!roots) {
        const values = c && c.map((a) => evaluate(a, new Map(), p + 16));
        for (let w = p + 16; !roots && w < 16 * p + 4000 && values; w *= 2) roots = rootsOf(c.map((a) => evaluate(a, new Map(), w + 16)), w);
        if (!roots) return null;
        if (rootMemo.size > 2000) rootMemo.clear();
        rootMemo.set(key, roots);
    }
    return roots[Number(k.v.n)] || null;
}

// ---- Numbers to be read ----

/** What `env` may be: { x: 2 } by the names of the symbols in e, or a Map; values anything `ex` takes. */
export function environment(env, p, e) {
    const pairs = env instanceof Map ? [...env] : [...symbolsOf(e)].filter((s) => s.name in env).map((s) => [s, env[s.name]]);
    return new Map(pairs.map(([k, v]) => [k, Array.isArray(v) ? v : evaluate(ex(v), new Map(), p)]));
}
/**
 * The value of e to `digits` places: { text, re, im, value, sure }. `value` is a
 * double (NaN when it is not real), `sure` false when the digits could not be
 * settled (a sum that may be exactly zero). Null when there is no value.
 */
export function N(e, digits = 15, env = new Map()) {
    e = ex(e);
    const want = Math.ceil(digits * 3.3220) + 4;
    let last = null, misses = 0;
    for (let p = want + 24; p < 40 * want + 4000; p *= 2) {
        const z = evaluate(e, environment(env, p, e), p);
        if (!z) { if (++misses > 2 && !last) return null; continue; }
        last = z;
        const size = Math.max(z[0].sizeExponent(), z[1].sizeExponent()), fine = (b) => b.errorExponent() <= size - want;
        if (size === -Infinity || (fine(z[0]) && fine(z[1]) && !(z[0].hasZero() && z[1].hasZero()))) return written(z, digits, true);
    }
    return last && written(last, digits, false);
}
function written(z, digits, sure) {
    const [x, y] = z, size = Math.max(x.sizeExponent(), y.sizeExponent());
    const text = (b) => (b.isExactZero() || (b.hasZero() && (!sure || b.errorExponent() < size - digits * 3.3)) ? '0' : R.decimal(R.middle(b), digits));
    const re = text(x), im = text(y);
    const say = im === '0' ? re : `${re === '0' ? '' : re + (im[0] === '-' ? ' - ' : ' + ')}${re === '0' ? im : im.replace('-', '')}*i`;
    return { text: say, re, im, value: im === '0' ? x.toNumber() : NaN, sure, toString() { return say; } };
}
/** A double as a value for `evaluate` and its like. */
export const valueOf = (t) => [R.fromQ(Q.from(t), 64), ZERO];
/** A double: the value of e, NaN where there is none or it is not real. */
export function toNumber(e, env = new Map()) {
    e = ex(e);
    const z = evaluate(e, environment(env, 80, e), 80);
    return !z || z[1].sign() ? NaN : z[0].toNumber();
}

// ---- Signs of constants ----

const signs = new Map(), busy = new Set();
hooks.sign = (e) => {
    if (e === UNDEF || busy.has(e)) return null;
    if (signs.has(e)) return signs.get(e);
    busy.add(e);
    let s = null;
    try {
        const trusted = isReal(e);
        for (const p of [64, 200, 800]) {
            const z = evaluate(e, new Map(), p);
            if (!z) continue;
            if (z[1].sign()) break;
            const t = z[0].sign();
            if (t !== null && (z[1].isExactZero() || trusted)) { s = t; break; }
        }
        if (s === null && hooks.isAlgebraicZero && hooks.isAlgebraicZero(e)) s = 0;
    } finally { busy.delete(e); }
    if (signs.size > 20000) signs.clear();
    signs.set(e, s);
    return s;
};
hooks.floor = (e) => {
    const z = evaluate(e, new Map(), 256);
    if (!z || !z[1].isExactZero()) return null;
    const f = R.low(z[0]).floor();
    return f === R.high(z[0]).floor() ? f : null;
};
