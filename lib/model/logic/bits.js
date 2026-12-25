// lib/model/logic/bits.js — numbers whose bits are 0, 1, z or x, as pairs of
// BigInts: a bit of a and b is 00 for 0, 10 for 1, 01 for z, 11 for x. Every
// operation here is Verilog's.

const MASKS = [];
export const mask = (w) => MASKS[w] || (MASKS[w] = (1n << BigInt(w)) - 1n);
export const unknown = (w) => ({ a: mask(w), b: mask(w) });
export const ZERO = { a: 0n, b: 0n }, ONE = { a: 1n, b: 0n }, X1 = { a: 1n, b: 1n };
const bit = (v) => (v ? ONE : ZERO);

/** To a greater width, by the top bit where signed. */
export function extend(v, w, signed, W) {
    if (W <= w) return W < w ? { a: v.a & mask(W), b: v.b & mask(W) } : v;
    if (!signed || !w) return v;
    const top = BigInt(w - 1), more = mask(W) & ~mask(w);
    return { a: (v.a >> top) & 1n ? v.a | more : v.a, b: (v.b >> top) & 1n ? v.b | more : v.b };
}

/** 1, 0, or 2 where it cannot be told. */
export const truth = (v) => ((v.a & ~v.b) !== 0n ? 1 : v.b === 0n ? 0 : 2);
const from3 = (t) => (t === 2 ? X1 : bit(t));

const power = (x, n, m) => { let r = 1n, p = x & m; for (; n > 0n; n >>= 1n) { if (n & 1n) r = (r * p) & m; p = (p * p) & m; } return r & m; };

/** The operators that work at one width: (x, y, w, signed) each to { a, b }. */
const known = (f) => (x, y, w, s) => { if (x.b | y.b) return unknown(w); const r = s ? f(BigInt.asIntN(w, x.a), BigInt.asIntN(w, y.a), w) : f(x.a, y.a, w); return r === null ? unknown(w) : { a: r & mask(w), b: 0n }; };
export const BINARY = {
    '+': known((x, y) => x + y), '-': known((x, y) => x - y), '*': known((x, y) => x * y),
    '/': known((x, y) => (y === 0n ? null : x / y)), '%': known((x, y) => (y === 0n ? null : x % y)),
    '&': (x, y, w) => { const m = mask(w), one = x.a & ~x.b & y.a & ~y.b, zero = (~x.a & ~x.b) | (~y.a & ~y.b), u = m & ~(one | zero); return { a: one | u, b: u }; },
    '|': (x, y, w) => { const m = mask(w), one = (x.a & ~x.b) | (y.a & ~y.b), zero = ~x.a & ~x.b & ~y.a & ~y.b, u = m & ~(one | zero); return { a: (one & m) | u, b: u }; },
    '^': (x, y, w) => { const u = x.b | y.b; return { a: ((x.a ^ y.a) | u) & mask(w), b: u }; },
    '~^': (x, y, w) => { const u = x.b | y.b; return { a: (~(x.a ^ y.a) | u) & mask(w), b: u }; },
};
export const pow = (x, y, w, xs, ys, yw) => { if (x.b | y.b) return unknown(w); const n = ys ? BigInt.asIntN(yw, y.a) : y.a, v = xs ? BigInt.asIntN(w, x.a) : x.a; return n < 0n ? (v === 0n ? unknown(w) : { a: v === 1n ? 1n : v === -1n ? power(v, -n, mask(w)) : 0n, b: 0n }) : { a: power(v, n, mask(w)), b: 0n }; };

export function shift(op, x, y, w, signed) {
    if (y.b) return unknown(w);
    const m = mask(w);
    if (y.a >= BigInt(w)) { if (op === '>>>' && signed) { const t = BigInt(w - 1); return { a: (x.a >> t) & 1n ? m : 0n, b: (x.b >> t) & 1n ? m : 0n }; } return ZERO; }
    if (op === '<<' || op === '<<<') return { a: (x.a << y.a) & m, b: (x.b << y.a) & m };
    if (op === '>>>' && signed) return { a: (BigInt.asIntN(w, x.a) >> y.a) & m, b: (BigInt.asIntN(w, x.b) >> y.a) & m };
    return { a: x.a >> y.a, b: x.b >> y.a };
}

export function compare(op, x, y, w, signed) {
    if (op === '===') return bit(x.a === y.a && x.b === y.b);
    if (op === '!==') return bit(x.a !== y.a || x.b !== y.b);
    if (op === '==' || op === '!=') { const u = x.b | y.b; if ((x.a ^ y.a) & ~u) return bit(op === '!='); return u ? X1 : bit(op === '=='); }
    if (x.b | y.b) return X1;
    const p = signed ? BigInt.asIntN(w, x.a) : x.a, q = signed ? BigInt.asIntN(w, y.a) : y.a;
    return bit(op === '<' ? p < q : op === '<=' ? p <= q : op === '>' ? p > q : p >= q);
}

export const both = (x, y) => { const p = truth(x), q = truth(y); return from3(p === 0 || q === 0 ? 0 : p === 2 || q === 2 ? 2 : 1); };
export const either = (x, y) => { const p = truth(x), q = truth(y); return from3(p === 1 || q === 1 ? 1 : p === 2 || q === 2 ? 2 : 0); };
export const never = (x) => { const p = truth(x); return from3(p === 2 ? 2 : 1 - p); };
export const invert = (x, w) => ({ a: (~x.a | x.b) & mask(w), b: x.b });
export const negate = (x, w) => (x.b ? unknown(w) : { a: -x.a & mask(w), b: 0n });

/** All bits joined by one operator: & | ^ and their inverses. */
export function reduce(op, x, w) {
    const last = op[op.length - 1], one = x.a & ~x.b, zero = ~x.a & ~x.b & mask(w);
    let r;
    if (last === '&') r = zero ? 0 : x.b ? 2 : 1; else if (last === '|') r = one ? 1 : x.b ? 2 : 0; else if (x.b) r = 2; else { r = 0; for (let v = x.a; v; v &= v - 1n) r ^= 1; }
    return from3(op.length > 1 && r !== 2 ? 1 - r : r);
}

/** Of ? : with a condition that cannot be told: where both agree, that; else x. */
export function merge(x, y, w) { const same = ~(x.a ^ y.a) & ~(x.b | y.b) & mask(w), u = mask(w) & ~same; return { a: (x.a & same) | u, b: u }; }

/** Two drivers of one net. */
export function join(p, q, w) {
    const m = mask(w), z1 = p.b & ~p.a, z2 = q.b & ~q.a, same = ~(p.a ^ q.a) & ~(p.b ^ q.b), k = ~z1 & ~z2, u = k & ~same;
    return { a: ((z1 & q.a) | (~z1 & z2 & p.a) | (k & same & p.a) | u) & m, b: ((z1 & q.b) | (~z1 & z2 & p.b) | (k & same & p.b) | u) & m, fight: u & ~p.b & ~q.b & m };
}

/** For casez and casex: equal but for the bits that do not matter. */
export function matches(kind, x, y) { const off = kind === 'case' ? 0n : kind === 'casez' ? (x.b & ~x.a) | (y.b & ~y.a) : x.b | y.b; return (((x.a ^ y.a) | (x.b ^ y.b)) & ~off) === 0n; }

/** As '10xz', from the top bit. */
export function digits(v, w) { let s = ''; for (let k = w - 1; k >= 0; k--) { const i = BigInt(k), a = (v.a >> i) & 1n, b = (v.b >> i) & 1n; s += b ? (a ? 'x' : 'z') : a ? '1' : '0'; } return s; }

/** In base 16 or 8, x or z for a digit wholly so, X or Z for one partly so. */
export function grouped(v, w, n) {
    const s = digits(v, Math.ceil(w / n) * n);
    let out = '';
    for (let k = 0; k < s.length; k += n) { const g = s.slice(k, k + n).slice(k === 0 ? Math.ceil(w / n) * n - w : 0), all = (c) => [...g].every((d) => d === c); out += /[xz]/.test(g) ? (all('x') ? 'x' : all('z') ? 'z' : g.includes('x') ? 'X' : 'Z') : parseInt(g, 2).toString(16); }
    return out;
}
