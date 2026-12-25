// steps.js: how a derivative, an integral or an equation is worked by hand, line by line.
//
// A step is `{ tex, why, check }`. The rules here are the schoolbook's and work on
// their own; lib/algebra is asked afterwards whether each line holds. Where no such
// rule leads on, the last line says that the answer was found another way.

import { toTex, solve, integrate, simplify, isSame, isZero, diff, trigToSums } from '/lib/algebra/index.js';
import {
    E, FUNCTIONS, HALF, INF, MINUS, ONE, TWO, UNDEF, ZERO, add, div, factorsIn, fn, fraction, has, isInt, log, mul, neg, num, pow, powerOf, signOf, some, sub, subs, sym, symbolsOf, termsOf,
} from '/lib/algebra/core.js';
import { coefficientsIn, factorList, normal, numeratorDenominator, splitFree } from '/lib/algebra/normal.js';
import { apart } from '/lib/algebra/ratint.js';
import { verdict } from '/lib/algebra/simplify.js';

const MOST = 40;
const guard = (f) => { try { return f(); } catch (error) { if (error instanceof RangeError || error instanceof TypeError) return null; throw error; } };
const same = (a, b, what) => guard(() => verdict(isSame(a, b), what)) || { status: 'unchecked', how: 'it could not be decided' };
const T = toTex;
/** In brackets where it stands in a product. */
const P = (e) => (e.k === 'add' || T(e)[0] === '-' ? `\\left(${T(e)}\\right)` : T(e));

// ---- Derivatives ----

const POWER = 'The power rule: the exponent comes down and falls by one', CHAIN = 'the chain rule';

/** The steps of differentiating f by x: the last one is the derivative. */
export function derivativeSteps(f, x) {
    const out = [], seen = new Set(), dx = `\\frac{d}{d${T(x)}}`;
    const plain = (e) => !has(e, x) || e === x || (e.k === 'pow' && e.args[0] === x && !has(e.args[1], x)) || (e.k === 'fn' && e.args.length === 1 && e.args[0] === x) || (e.k === 'pow' && !has(e.args[0], x) && e.args[1] === x);
    const d = (e) => diff(e, x);
    /** A derivative inside a line: worked out when it is plain, else put. */
    const inner = (e) => (plain(e) ? P(d(e)) : `${dx}\\left(${T(e)}\\right)`);
    const line = (e, right, why, value) => out.push({ tex: `${dx}${`\\left(${T(e)}\\right)`} = ${right}`, why, check: same(value, d(e), 'against the derivative taken as a whole') });
    const go = (e) => {
        if (seen.has(e) || plain(e) || out.length > MOST) return;
        seen.add(e);
        if (e.k === 'add') {
            line(e, e.args.map((t, i) => { const s = inner(t); return i && s[0] !== '-' ? `+ ${s}` : s; }).join(' '), 'A sum is differentiated term by term', add(e.args.map(d)));
            e.args.forEach(go);
            return;
        }
        const [c, g] = splitFree(e, x);
        if (c !== ONE) {
            line(e, plain(g) ? T(mul(c, d(g))) : `${P(c)} ${inner(g)}`, 'A constant factor stays as it is', mul(c, d(g)));
            go(g);
            return;
        }
        const [top, bottom] = fraction(e);
        if (e.k === 'mul' && has(bottom, x)) {
            const plus = inner(top), minus = inner(bottom);
            line(e, `\\frac{${plus} ${P(bottom)} - ${P(top)} ${minus}}{${P(bottom)}^{2}}`, 'The quotient rule', div(sub(mul(d(top), bottom), mul(top, d(bottom))), pow(bottom, TWO)));
            go(top); go(bottom);
            return;
        }
        if (e.k === 'mul') {
            const [u, ...rest] = e.args, v = mul(rest);
            line(e, `${inner(u)} ${P(v)} + ${P(u)} ${inner(v)}`, 'The product rule', add(mul(d(u), v), mul(u, d(v))));
            go(u); go(v);
            return;
        }
        if (e.k === 'pow') {
            const [b, p] = e.args;
            if (!has(p, x)) {
                line(e, `${T(mul(p, pow(b, sub(p, ONE))))} \\cdot ${inner(b)}`, `${POWER}; then ${CHAIN}, for what is inside`, mul(p, pow(b, sub(p, ONE)), d(b)));
                go(b);
            } else if (!has(b, x)) {
                line(e, `${T(mul(e, log(b)))} \\cdot ${inner(p)}`, `An exponential is its own derivative${b === E ? '' : ', times the logarithm of its base'}; then ${CHAIN}, for the exponent`, mul(e, log(b), d(p)));
                go(p);
            } else {
                const u = mul(p, log(b));
                line(e, `${T(e)} \\cdot ${inner(u)}`, `Written as ${plainPower(b, p)}, since both base and exponent change`, mul(e, d(u)));
                go(u);
            }
            return;
        }
        const partial = e.k === 'fn' && e.args.length === 1 ? guard(() => FUNCTIONS.get(e.name)?.d?.(e.args[0])?.[0]) : null;
        if (partial) {
            line(e, `${P(partial)} \\cdot ${inner(e.args[0])}`, `The derivative of the outer function, then ${CHAIN}, for what is inside`, mul(partial, d(e.args[0])));
            go(e.args[0]);
        } else line(e, T(d(e)), 'By its own rule', d(e));
    };
    go(f);
    const whole = d(f), short = guard(() => simplify(whole)) || whole;
    if (!out.length) out.push({ tex: `${dx}\\left(${T(f)}\\right) = ${T(whole)}`, why: !has(f, x) ? 'It does not change' : f.k === 'pow' && f.args[0] === x ? POWER : 'By its own rule', check: { status: 'proved', how: 'a rule of the table' } });
    else out.push({ tex: `${dx}\\left(${T(f)}\\right) = ${T(short)}`, why: 'All put together, and shortened', check: same(short, whole, 'against the lines above') });
    return out;
}
const plainPower = (b, p) => `e^(${p} ln(${b}))`;

// ---- Integrals ----

const linear = (e, x) => { const c = guard(() => coefficientsIn(e, x)); return c && c.length === 2 ? c : null; };
const WAVES = new Set(['sin', 'cos', 'sinh', 'cosh']);

/** The steps of integrating f by x, from a to b where they are given; null for the steps when there is no integral to show. */
export function integralSteps(f, x, a, b) {
    const out = [];
    const I = (g, y) => `\\int ${P(g)}\\,d${T(y)}`;
    /** A line, whose check waits for the antiderivative that the rest of the work gives. */
    const line = (tex, why) => { const s = { tex, why, check: null }; out.push(s); return s; };
    const held = (s, g, G, y) => { if (G) s.check = same(diff(G, y), g, 'the derivative of what comes of it is the integrand'); return G; };
    const table = (g, y) => {   // functions of something linear
        if (g === y) return [mul(HALF, pow(y, TWO)), 'The power rule: the exponent rises by one, and divides'];
        if (g.k === 'pow') {
            const [p, n] = g.args, lin = linear(p, y), up = linear(n, y);
            if (lin && !has(n, y)) return n === MINUS ? [div(log(p), lin[1]), 'One over something linear gives a logarithm'] : [div(pow(p, add(n, ONE)), mul(lin[1], add(n, ONE))), 'The power rule: the exponent rises by one, and divides'];
            if (up && !has(p, y)) return [div(g, mul(up[1], log(p))), 'An exponential stays; the factor of the exponent divides'];
            if (n === MINUS) {
                const c = guard(() => coefficientsIn(p, y));
                if (c && c.length === 3 && c[1] === ZERO && signOf(c[0]) === 1 && signOf(c[2]) === 1) { const r = pow(div(c[2], c[0]), HALF); return [mul(fn('atan', mul(r, y)), pow(mul(c[0], c[2]), num(HALF.v.neg()))), 'One over a square and a positive number gives an arctangent']; }
            }
        }
        if (g.k === 'fn' && WAVES.has(g.name)) {
            const lin = linear(g.args[0], y);
            if (lin) return [div({ sin: (u) => neg(fn('cos', u)), cos: (u) => fn('sin', u), sinh: (u) => fn('cosh', u), cosh: (u) => fn('sinh', u) }[g.name](g.args[0]), lin[1]), 'From the table of integrals'];
        }
        return null;
    };
    const go = (g, y, depth) => {
        if (depth > 7 || out.length > MOST) return null;
        if (!has(g, y)) { const G = mul(g, y); return held(line(`${I(g, y)} = ${T(G)}`, 'The integral of a constant'), g, G, y); }
        const known = table(g, y);
        if (known) return held(line(`${I(g, y)} = ${T(known[0])}`, known[1]), g, known[0], y);
        const [c, h] = splitFree(g, y);
        if (c !== ONE) { const s = line(`${I(g, y)} = ${P(c)} ${I(h, y)}`, 'A constant factor goes in front'), H = go(h, y, depth); return held(s, g, H && mul(c, H), y); }
        if (g.k === 'add') return terms(g, g.args, y, depth, 'A sum is integrated term by term');
        return substitution(g, y, depth) || parts(g, y, depth) || otherwise(g, y, depth);
    };
    const terms = (g, list, y, depth, why) => {
        const s = line(`${I(g, y)} = ${list.map((t) => I(t, y)).join(' + ')}`, why), G = list.map((t) => go(t, y, depth + 1));
        return G.every(Boolean) ? held(s, g, add(G), y) : null;
    };
    const substitution = (g, y, depth) => {
        const inside = new Set();
        some(g, (e) => {
            if (e.k === 'pow') { inside.add(e.args[0]); inside.add(e.args[1]); if (e.args[0] === E) inside.add(e); }
            if (e.k === 'fn') { for (const u of e.args) inside.add(u); inside.add(e); }
            return false;
        });
        for (const u of inside) {
            if (u === y || !has(u, y) || u === g || linear(u, y)) continue;
            const t = fresh([f, g, y], depth), slope = guard(() => diff(u, y)), h = slope && slope !== ZERO && guard(() => normal(div(g, slope)));
            if (!h) continue;
            const pairs = [[u, t]], rest = u.k === 'add' ? u.args.filter((p) => has(p, y)) : [];
            if (rest.length === 1) { const [c, w] = splitFree(rest[0], y); pairs.push([w, div(sub(t, sub(u, rest[0])), c)]); }
            let q = guard(() => subs(h, pairs));
            if (!q || has(q, y)) q = guard(() => subs(simplify(div(g, slope)), pairs));
            if (!q || has(q, y) || q === UNDEF) continue;
            const mark = out.length;
            line(`${T(t)} = ${T(u)}, \\quad d${T(t)} = ${P(slope)}\\,d${T(y)}`, 'A substitution: the derivative of this part stands beside it as a factor');
            const s = line(`${I(g, y)} = ${I(q, t)}`, `Everything in ${t}`), Q = go(normal(q), t, depth + 1);
            if (!Q) { out.length = mark; continue; }
            const G = Q.at(t, u);
            held(s, g, G, y);
            return held(line(`${I(g, y)} = ${T(G)}`, `${t} put back`), g, G, y);
        }
        return null;
    };
    const parts = (g, y, depth) => {
        const list = factorsIn(g), late = list.find((e) => e.k === 'fn' && ['log', 'atan', 'asin', 'acos'].includes(e.name)) || list.find((e) => e.k === 'pow' && e.args[0].k === 'fn' && e.args[0].name === 'log' && isInt(e.args[1]) && signOf(e.args[1]) === 1);
        const u = late || (list.length > 1 && list.find((e) => coefficientsIn(e, y))), v = u && mul(list.filter((e) => e !== u));
        if (!u || (!late && !table(v, y))) return null;
        const V = !has(v, y) ? mul(v, y) : (table(v, y) || [])[0], du = diff(u, y);
        if (!V) return null;
        const mark = out.length, left = normal(mul(V, du));
        line(`u = ${T(u)}, \\quad dv = ${T(v)}\\,d${T(y)}, \\quad du = ${P(du)}\\,d${T(y)}, \\quad v = ${T(V)}`, 'By parts: one factor grows simpler when differentiated, the other can be integrated');
        const s = line(`${I(g, y)} = ${T(mul(u, V))} - ${I(left, y)}`, 'u v less the integral of v du'), W = go(left, y, depth + 1);
        if (!W) { out.length = mark; return null; }
        return held(s, g, sub(mul(u, V), W), y);
    };
    const otherwise = (g, y, depth) => {
        const split = coefficientsIn(g, y) ? guard(() => add(termsOf(normal(g)))) : guard(() => apart(g, y));
        if (split && split !== g && split.k === 'add') { line(`${T(g)} = ${T(split)}`, coefficientsIn(g, y) ? 'Multiplied out' : 'Taken apart into partial fractions').check = same(g, split, 'the two sides'); return terms(split, split.args, y, depth, 'Term by term'); }
        const waves = some(g, (e) => e.k === 'fn' && (e.name === 'sin' || e.name === 'cos')) ? guard(() => trigToSums(g)) : null;
        if (waves && waves !== g && waves.k === 'add') { line(`${T(g)} = ${T(waves)}`, 'Products of sines and cosines as sums').check = same(g, waves, 'the two sides'); return terms(waves, waves.args, y, depth, 'Term by term'); }
        const r = guard(() => integrate(g, y));
        if (!r || !r.found) return null;
        const s = line(`${I(g, y)} = ${T(r.value)}`, 'Found by algorithm, not by a rule of the schoolbook: no steps to show');
        s.check = r.check;
        return r.value;
    };
    const F = go(f, x, 0);
    if (!F) return null;
    const short = guard(() => simplify(F)), G = short && same(diff(short, x), f).status !== 'refuted' ? short : F;
    if (a === undefined) {
        const s = line(`${I(f, x)} = ${T(G)} + C`, 'All put together, with a constant that may be anything');
        s.check = same(diff(G, x), f, 'its derivative is the integrand');
        return out;
    }
    const whole = integrate(f, x, a, b), at = (p) => (p === INF || p === neg(INF) ? null : guard(() => G.at(x, p))), top = at(b), low = at(a);
    const s = line(top && low && top !== UNDEF && low !== UNDEF ? `\\left[${T(G)}\\right]_{${T(a)}}^{${T(b)}} = ${P(top)} - ${P(low)} = ${T(whole.value)}` : `\\left[${T(G)}\\right]_{${T(a)}}^{${T(b)}} = ${T(whole.value)}`,
        top && low && top !== UNDEF && low !== UNDEF ? 'The value at the upper end less that at the lower' : 'Between the ends, where the limit is taken');
    s.check = whole.check;
    return out;
}
/** A letter that stands in none of these. */
function fresh(list, skip = 0) {
    const used = new Set(list.flatMap((e) => [...symbolsOf(e)].map((s) => s.name))), free = ['t', 's', 'r', 'q', 'p', 'w', 'z', 'k', 'm', 'n'].filter((n) => !used.has(n));
    return sym(free[skip % free.length]);
}

// ---- Equations ----

const TURN = {   // what undoes a function: [its name in words, the value]
    log: ['e to the power of both sides', (y) => pow(E, y)], asin: ['The sine of both sides', (y) => fn('sin', y)], acos: ['The cosine of both sides', (y) => fn('cos', y)], atan: ['The tangent of both sides', (y) => fn('tan', y)],
    sinh: ['The inverse hyperbolic sine of both sides', (y) => fn('asinh', y)], tanh: ['The inverse hyperbolic tangent of both sides', (y) => fn('atanh', y)],
};

/** The steps of solving `equation` for x; `result` is what `solve` answered. */
export function equationSteps(equation, x, result = solve(equation, x)) {
    const out = [], found = [], X = T(x);
    const line = (tex, why, check = null) => { out.push({ tex, why, check }); };
    const [l0, r0] = equation.k === 'rel' ? equation.args : [equation, ZERO];
    const answers = (list) => { for (const v of list) if (!found.includes(v)) found.push(v); return true; };
    const root = (p, y) => guard(() => simplify(p)) || p;

    /** p = 0, a polynomial in y with coefficients c; its roots go to `then`. */
    const polynomial = (p, y, c, then) => {
        const n = c.length - 1, Y = T(y);
        if (n === 1) {
            if (c[0] !== ZERO && c[1] !== ONE) line(`${T(mul(c[1], y))} = ${T(neg(c[0]))}`, `What has no ${y} goes to the other side`);
            const v = root(neg(div(c[0] || ZERO, c[1])));
            line(`${Y} = ${T(v)}`, c[1] === ONE ? `What has no ${y} goes to the other side` : `Divided by ${c[1]}`);
            return then([v]);
        }
        const list = factorList(p).factors.filter(([g]) => has(g, y));
        if (list.length > 1 || list[0][1] > 1) {
            line(`${list.map(([g, k]) => (g === y ? Y : `\\left(${T(g)}\\right)`) + (k > 1 ? `^{${k}}` : '')).join(' ')} = 0`, 'Factored: a product is zero where one of its factors is', same(p, mul(...factorList(p).factors.map(([g, k]) => pow(g, num(k))), factorList(p).c), 'multiplied out again'));
            const all = [];
            for (const [g] of list) {
                const d = coefficientsIn(g, y);
                if (d.length === 2) { const v = root(neg(div(d[0] || ZERO, d[1]))); line(`${T(g)} = 0 \\quad\\Rightarrow\\quad ${Y} = ${T(v)}`, 'One factor'); all.push(v); } else if (!polynomial(g, y, d, (v) => { all.push(...v); return true; })) return false;
            }
            return then(all);
        }
        if (n === 2) {
            const [k, m, a] = c, D = normal(sub(pow(m, TWO), mul(num(4), a, k))), sign = signOf(D);
            if (m === ZERO) {
                const q = root(neg(div(k, a)));
                line(`${Y}^{2} = ${T(q)}`, 'The square alone');
                line(`${Y} = \\pm ${T(pow(q, HALF))}`, 'The root of both sides, with both signs');
                return then([neg(pow(q, HALF)), pow(q, HALF)].map(root));
            }
            line(`${Y} = \\frac{-b \\pm \\sqrt{b^2 - 4 a c}}{2 a}, \\qquad a = ${T(a)}, \\; b = ${T(m)}, \\; c = ${T(k)}`, 'The formula for a quadratic equation');
            line(`b^2 - 4 a c = ${T(D)}`, sign === 1 ? 'The discriminant is above 0: two real solutions' : sign === -1 ? 'The discriminant is below 0: no real solution, two complex ones' : 'The discriminant');
            line(`${Y} = \\frac{${T(neg(m))} \\pm ${T(pow(D, HALF))}}{${T(mul(TWO, a))}}`, 'Put in');
            return then([neg(pow(D, HALF)), pow(D, HALF)].map((s) => root(div(sub(s, m), mul(TWO, a)))));
        }
        const m = p.k === 'add' ? termsOf(p).filter((t) => has(t, y)) : [p];
        if (m.length === 1 && n % 2) { const v = root(pow(neg(div(c[0], c[n])), div(ONE, num(n)))); if (signOf(neg(div(c[0], c[n]))) === 1) { line(`${Y}^{${n}} = ${T(neg(div(c[0], c[n])))} \\quad\\Rightarrow\\quad ${Y} = ${T(v)}`, `The ${n}th root: one of the solutions is real`); return then([v]); } }
        const r = solve(p, y);
        if (!r.value.length) return false;
        line(`${Y} \\in \\left\\{${r.value.map(T).join(', \\; ')}\\right\\}`, `The roots of a polynomial of degree ${n}, found by algorithm`, r.check);
        return then(r.value);
    };

    /** g = y, unwound from the outside in. */
    const unwind = (g, y, depth) => {
        for (let i = 0; i < 12 && depth < 6; i++) {
            if (g === x) return answers([root(y)]);
            const c = guard(() => coefficientsIn(g, x));
            if (c) { const p = normal(sub(g, y)); if (y !== ZERO) line(`${T(p)} = 0`, 'All on one side'); return polynomial(p, x, coefficientsIn(p, x), answers); }
            if (g.k === 'add') {
                const moving = g.args.filter((t) => has(t, x)), still = sub(g, add(moving));
                if (still === ZERO) return false;
                g = add(moving); y = root(sub(y, still));
                line(`${T(g)} = ${T(y)}`, `What has no ${x} goes to the other side`);
                if (moving.length > 1) return false;
                continue;
            }
            const [k, h] = splitFree(g, x);
            if (k !== ONE) { g = h; y = root(div(y, k)); line(`${T(g)} = ${T(y)}`, `Divided by ${k}`); continue; }
            if (g.k === 'pow') {
                const [b, p] = g.args;
                if (!has(b, x)) {
                    if (signOf(y) !== null && signOf(y) < 1) { line(`${T(g)} = ${T(y)}`, 'An exponential is never zero or below: no real solution'); return true; }
                    g = p; y = root(div(log(y), log(b)));
                    line(`${T(g)} = ${T(y)}`, 'The logarithm of both sides');
                    continue;
                }
                if (p.k !== 'num') return false;
                const w = root(pow(y, div(ONE, p)));
                if (isInt(p) && p.v.n % 2n === 0n) { line(`${T(b)} = \\pm ${P(w)}`, 'The root of both sides, with both signs'); return [w, neg(w)].every((v) => unwind(b, v, depth + 1)); }
                g = b; y = w;
                line(`${T(g)} = ${T(y)}`, isInt(p) ? 'The root of both sides' : 'Both sides raised to a power, which may bring in solutions that are none');
                continue;
            }
            if (g.k !== 'fn' || g.args.length !== 1) return false;
            if (g.name === 'abs') { line(`${T(g.args[0])} = \\pm ${P(y)}`, 'What is inside has one sign or the other'); return [y, neg(y)].every((v) => unwind(g.args[0], v, depth + 1)); }
            const turn = TURN[g.name];
            if (!turn) return false;
            g = g.args[0]; y = root(turn[1](y));
            line(`${T(g)} = ${T(y)}`, turn[0]);
        }
        return false;
    };
    /** f = 0 as a polynomial in one part of it, such as e^x. */
    const kernel = (f) => {
        const parts_ = new Set();
        some(f, (e) => { if (e !== x && has(e, x) && (e.k === 'fn' || e.k === 'pow')) parts_.add(e); return false; });
        for (const g of [...parts_].sort((a, b) => a.id - b.id)) {
            const t = fresh([f]), [b, p] = powerOf(g), pairs = [[g, t]];
            for (const h of parts_) { if (h === g || h.k !== 'pow' || h.args[0] !== b) continue; const ratio = guard(() => normal(div(h.args[1], p))); if (ratio && isInt(ratio)) pairs.push([h, pow(t, ratio)]); }
            const q = guard(() => subs(f, pairs));
            if (!q || has(q, x)) continue;
            const top = numeratorDenominator(q)[0], c = coefficientsIn(top, t);
            if (!c || c.length < 3) continue;
            line(`${T(top)} = 0, \\qquad ${T(t)} = ${T(g)}`, `The equation holds ${x} only in this part, so that is put as ${t}`);
            return polynomial(top, t, c, (list) => list.every((v) => { line(`${T(g)} = ${T(v)}`, 'And back'); return unwind(g, v, 1); }));
        }
        return false;
    };

    /** f = 0 with one root in it: the root alone, and both sides raised to its power. */
    const radical = (f) => {
        const rootIn = (t) => factorsIn(t).find((e) => e.k === 'pow' && has(e.args[0], x) && e.args[1].k === 'num' && !isInt(e.args[1])), rooted = termsOf(f).filter(rootIn);
        if (rooted.length !== 1) return false;
        const r = rootIn(rooted[0]), k = div(rooted[0], r);
        if (has(k, x)) return false;
        const other = root(div(sub(rooted[0], f), k)), q = num(r.args[1].v.d), left = pow(r.args[0], mul(r.args[1], q)), right = pow(other, q), p = normal(sub(left, right)), c = coefficientsIn(p, x);
        if (!c || c.length < 2) return false;
        line(`${T(r)} = ${T(other)}`, 'The root alone on one side');
        line(`${T(left)} = ${T(right)}`, 'Both sides raised to a power, which may bring in solutions that are none');
        line(`${T(p)} = 0`, 'All on one side');
        return polynomial(p, x, c, answers);
    };

    line(`${T(l0)} = ${T(r0)}`, 'The equation');
    const f = sub(l0, r0), [top, bottom] = guard(() => numeratorDenominator(f)) || [f, ONE];
    let ok = false;
    const c = guard(() => coefficientsIn(top, x));
    if (has(f, x)) {
        if (c && c.length > 1) {
            if (has(bottom, x)) line(`${T(top)} = 0, \\qquad ${T(bottom)} \\ne 0`, 'All on one side, and multiplied by what is below the line, which must not be 0'); else if (r0 !== ZERO || top !== f) line(`${T(top)} = 0`, 'All on one side');
            ok = guard(() => polynomial(top, x, c, answers));
        } else {
            const mark = out.length;
            ok = guard(() => (has(r0, x) ? false : unwind(l0, r0, 0)));
            for (const way of [kernel, radical]) if (!ok) { out.length = mark; found.length = 0; ok = guard(() => way(f)); }
            if (!ok) { out.length = mark; found.length = 0; }
        }
    }
    const isAnswer = (v) => result.value.some((r) => r === v || guard(() => isSame(r, v).zero) === true);
    if (ok) for (const v of found) if (!isAnswer(v)) { const z = guard(() => isZero(f.at(x, v))); line(`${X} = ${T(v)} \\quad\\text{is not a solution}`, z && z.zero === false ? 'Put into the equation, the two sides differ' : 'It is outside what was asked for', z && z.zero === false ? { status: 'proved', how: 'the two sides differ there' } : null); }
    line(result.value.length ? result.value.map((v) => `${X} = ${T(v)}`).join(' \\quad\\text{or}\\quad ') : '\\text{no solution was found}', ok ? 'Put back into the equation' : 'Found by algorithm, not by a rule of the schoolbook; put back into the equation', result.check);
    return out;
}
