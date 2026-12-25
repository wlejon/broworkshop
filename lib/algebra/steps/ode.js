// lib/algebra/steps/ode.js: differential equations worked by the way of their class. The working is
// what `dsolve` found on the way (`work` of its result), so the steps lead to the answer it gave.

import { E, MINUS, ONE, ZERO, add, equation, ex, has, isReal, mul, neg, num, pow, sub, sym } from '../core.js';
import { diff } from '../functions.js';
import { coefficientsIn } from '../normal.js';
import { simplify } from '../simplify.js';
import { dsolve } from '../ode.js';
import { Lines, P, T, equals, implies, letter, proved, same } from './shared.js';

const C1 = sym('C1');
const integral = (f, x) => `\\int ${P(f)}\\,d${T(x)}`;

/** The steps of solving a differential equation; `result` is what `dsolve` answered for it. */
export function odeSteps(equation_, y, result = dsolve(equation_, y)) {
    const e = ex(equation_), out = new Lines().line(T(e.k === 'rel' ? e : equation(e, ZERO)), 'The equation'), { work, kind } = result;
    if (!work) return out.line('\\text{?}', result.check.how, result.check).steps;
    y = result.y;
    const x = y.args[0], Y = sym(y.name), ctx = { x, y, Y, X: T(x), out, result };
    for (const [name, way] of Object.entries(WAYS)) if (kind.startsWith(name)) { way(ctx, work); break; }
    if (result.conditions) {
        const general = result.general && result.general.k ? result.general : null;
        for (const [k, at, value] of result.conditions) if (general) out.line(`${T(simplify(diff(general, x, k).at(x, at)))} = ${T(value)}`, `The condition ${y.name}${"'".repeat(k)}(${at}) = ${value}, put into the general solution`);
        out.line(result.constantsAre.map(([c, v]) => equals(c, v)).join(', \\quad '), 'So these are the constants', result.check);
    }
    return out.line(result.value ? equals(y, result.value) : T(result.implicit), result.value ? 'Put back into the equation' : `${y.name} cannot be written by itself here: the solution is this relation`, result.check).steps;
}
/** G(x, y) = C and, where it could be, solved for y. */
function solved({ out, result, y, Y }, G, from) {
    const g = G.at(from, Y);
    out.line(`${T(g)} = ${T(C1)}`, `Everything on one side: this holds along every solution, with a constant of its own`, result.check);
    if (result.value && !result.conditions) out.line(equals(y, result.value), `Solved for ${y.name}; the constant may have been given another name`, result.check);
}
/** A line of an integral with its answer, checked by its derivative. */
const integrated = (out, f, F, x, why) => out.line(`${integral(f, x)} = ${T(F)}`, why, same(diff(F, x), f, 'the derivative is the integrand'));

const WAYS = {
    'linear, first order'({ out, x, y, X }, { p, q, P: A, m, G }) {
        out.line(`${y.name}' ${p === ZERO ? '' : `+ ${P(p)} ${T(y)}`} = ${T(q)}`, `Linear in ${y.name}: written as ${y.name}' + p(${x}) ${y.name} = q(${x})`);
        if (p !== ZERO) {
            out.line(`m = e^{\\int p\\,d${X}} = e^{${T(A)}} = ${T(m)}`, 'The factor that makes the left side a single derivative', same(diff(m, x), mul(p, m), "m' = p m"));
            out.line(`\\left(${P(m)} ${T(y)}\\right)' = ${T(simplify(mul(m, q)))}`, 'Both sides times m', same(sub(add(mul(m, sym('v')), mul(diff(m, x), sym('u'))), mul(m, add(sym('v'), mul(p, sym('u'))))), ZERO, 'the product rule'));
        }
        integrated(out, simplify(mul(m, q)), G, x, 'Both sides integrated');
        out.line(`${T(y)} = \\frac{${T(G)} + ${T(C1)}}{${T(m)}}`, m === ONE ? 'With a constant' : 'With a constant, and divided by m');
    },
    separable(ctx, { a, b, A, B, G, y: v }) {
        const { out, x, y, Y, X } = ctx, by = b.at(v, Y);
        out.line(`${y.name}' = ${P(a)} \\cdot ${P(by)}`, `A factor with ${x} only, and one with ${y.name} only`, proved('factored'));
        out.line(`\\int ${P(pow(by, MINUS))}\\,d${T(Y)} = \\int ${P(a)}\\,d${X}`, `Separated: ${y.name} on one side, ${x} on the other${has(by, Y) ? ` (where ${by} is 0, ${y.name} constant is a solution too)` : ''}`);
        integrated(out, pow(by, MINUS), B.at(v, Y), Y, 'The left side');
        integrated(out, a, A, x, 'The right side');
        solved(ctx, G, v);
    },
    Bernoulli({ out, x, y, X }, { p, q, n, m, G, u }) {
        const k = sub(ONE, n), U = sym(y.name === 'u' ? 'w' : 'u'), r = simplify(mul(k, q));
        out.line(`${y.name}' = ${P(p)} ${T(y)} + ${P(q)} ${T(y)}^{${T(n)}}`, `Linear but for one power of ${y.name}: Bernoulli's equation`);
        out.line(`${T(U)} = ${T(y)}^{${T(k)}}, \\qquad ${T(U)}' = ${T(mul(k, p))} ${T(U)} + ${P(r)}`, 'With this power as the unknown it is linear, by the chain rule');
        out.line(`m = ${T(m)}, \\qquad \\left(m ${T(U)}\\right)' = ${T(simplify(mul(r, m)))}`, 'The factor that makes the left side a single derivative', same(diff(m, x), mul(neg(mul(k, p)), m), "m' = -(1 - n) p m"));
        integrated(out, simplify(mul(r, m)), G, x, 'Both sides integrated');
        out.line(`${T(U)} = ${T(simplify(u))}${implies}${T(y)} = ${T(U)}^{${T(pow(k, MINUS))}}`, `And back to ${y.name}, by ${X}`);
    },
    exact(ctx, { M, N, factor, M2, N2, A, B, G, y: v }) {
        const { out, x, y, Y, X } = ctx, on = (e) => e.at(v, Y), dY = (e) => `\\frac{\\partial}{\\partial ${T(Y)}} ${P(e)} = ${T(diff(e, Y))}`, dX = (e) => `\\frac{\\partial}{\\partial ${X}} ${P(e)} = ${T(diff(e, x))}`;
        out.line(`M + N ${y.name}' = 0, \\qquad M = ${T(on(M))}, \\; N = ${T(on(N))}`, 'Sorted by the derivative');
        out.line(`${dY(on(M))}, \\qquad ${dX(on(N))}`, factor === ONE ? 'Both are the same: the left side is the derivative of some F along a solution' : 'They differ, so it is not yet a derivative', factor === ONE ? same(diff(on(M), Y), diff(on(N), x), 'the two') : proved('differentiated'));
        if (factor !== ONE) out.line(`\\mu = ${T(on(factor))}: \\qquad M = ${T(on(M2))}, \\; N = ${T(on(N2))}`, `A factor of ${has(on(factor), Y) ? y.name : x} alone sets that right`, same(diff(on(M2), Y), diff(on(N2), x), 'now the two derivatives'));
        integrated(out, on(M2), on(A), x, `F is the integral of M by ${x}, and something of ${y.name} alone`);
        integrated(out, simplify(sub(on(N2), diff(on(A), Y))), on(B), Y, `That something, from what N still lacks`);
        solved(ctx, G, v);
    },
    'homogeneous in x and y'(ctx, { h, B, v, G, y: w }) {
        const { out, x, y, X } = ctx, V = sym(y.name === 'v' ? 'w' : 'v'), H = h.at(v, V);
        out.line(`${T(V)} = \\frac{${T(y)}}{${X}}, \\qquad ${y.name}' = ${T(H)}`, `The slope only depends on ${y.name}/${x}`);
        out.line(`${y.name}' = ${T(V)} + ${X} ${T(V)}'${implies}${X} ${T(V)}' = ${T(simplify(sub(H, V)))}`, `${y.name} = ${V} ${x}, by the product rule`);
        out.line(`\\int ${P(simplify(pow(sub(H, V), MINUS)))}\\,d${T(V)} = \\int \\frac{1}{${X}}\\,d${X}`, 'Now it is separable');
        integrated(out, simplify(pow(sub(H, V), MINUS)), B.at(v, V), V, 'The left side; the right side is ln x');
        solved(ctx, G, w);
    },
    'by u = y + a x'(ctx, { h, a, B, u, G, y: w }) {
        const { out, x, y, Y, X } = ctx, U = sym(y.name === 'u' ? 'w' : 'u'), H = h.at(u, U);
        out.line(`${T(U)} = ${T(add(Y, mul(a, x)))}, \\qquad ${y.name}' = ${T(H)}`, 'The slope only depends on this');
        out.line(`${T(U)}' = ${T(simplify(add(a, H)))}${implies}\\int ${P(simplify(pow(add(a, H), MINUS)))}\\,d${T(U)} = \\int d${X}`, 'So the equation for it is separable');
        integrated(out, simplify(pow(add(a, H), MINUS)), B.at(u, U), U, 'The left side');
        solved(ctx, G, w);
    },
    Riccati({ out, x, y }, { q, a, u, inner }) {
        const U = sym(y.name === 'u' ? 'w' : 'u'), s = T(U);
        out.line(`${y.name}' = ${T(add(q[0] || ZERO, mul(q[1] || ZERO, sym(y.name)), mul(q[2], pow(sym(y.name), num(2)))))}`, `A square of ${y.name} beside the linear part: Riccati's equation`);
        out.line(`${T(y)} = -\\frac{${s}'}{${P(q[2])} ${s}}, \\qquad ${s}'' - ${P(simplify(a))} ${s}' + ${P(simplify(mul(q[2], q[0] || ZERO)))} ${s} = 0`, 'Written so, the square goes and a linear equation of second order stays');
        out.line(`${s} = ${T(simplify(u))}`, `Its solution (${inner.kind}); only the ratio of the two constants matters`, same(add(diff(u, x, 2), neg(mul(a, diff(u, x))), mul(q[2], q[0] || ZERO, u)), ZERO, 'put into it'));
    },
    'linear, constant coefficients': (ctx, work) => linear(ctx, work, false),
    'linear, of Cauchy and Euler': (ctx, work) => linear(ctx, work, true),
    'by u = y'({ out, x, y }, { low, inner }) {
        const U = sym('u');
        out.line(`${T(U)} = ${y.name}${"'".repeat(low)}`, `${y.name} itself does not stand in it, so this is an equation of lower order for ${U}`);
        out.line(`${T(U)} = ${T(inner.value)}`, `Its solution (${inner.kind})`, inner.check);
        out.line(`${T(y)} = ${'\\int '.repeat(low)}${P(inner.value)}\\,d${T(x)}${low > 1 ? `^{${low}}` : ''}`, `Integrated ${low > 1 ? `${low} times` : 'once'}, with a constant each time`);
    },
    'without x'({ out, x, y, Y, X }, { inner, s, B }) {
        const p = sym('p'), v = inner.value.at(s, Y);
        out.line(`p = ${y.name}', \\qquad ${y.name}'' = p \\frac{dp}{d${T(Y)}}`, `${x} does not stand in it, so ${y.name}' is taken as a function of ${y.name}`);
        out.line(equals(p, v), `The equation of first order for p, solved (${inner.kind})`, inner.check);
        out.line(`\\int ${P(pow(v, MINUS))}\\,d${T(Y)} = ${X} + C_{2}`, `${y.name}' = p is separable`);
        integrated(out, simplify(pow(v, MINUS)), B.at(s, Y), Y, 'The left side');
    },
    'linear: by one solution that was guessed'({ out, x, y }, { u, w, slope }) {
        const V = letter([u, w], ['v']);
        out.line(`${T(y)} = ${T(u)}`, 'One solution, found by trying powers and exponentials');
        out.line(`${T(y)} = ${P(u)} ${T(V)}, \\qquad ${T(V)}' = C_{2} ${P(slope)}`, `Any other is this times a function, for whose derivative the equation is of first order`);
        integrated(out, slope, w, x, 'Integrated');
    },
};

function linear({ out, x, y, X }, { given, right, characteristic, r, roots, basis, particular }, euler) {
    const R = letter([...given, right], ['r']), n = given.length - 1, prime = (k) => (k < 4 ? `${T(y).replace(y.name, `${y.name}${"'".repeat(k)}`)}` : `${y.name}^{(${k})}`), p = characteristic.at(r, R);
    out.line(`${given.map((c, k) => [c, k]).reverse().filter(([c]) => c !== ZERO).map(([c, k], i) => { const t = `${c === ONE ? '' : P(c)} ${prime(k)}`; return i ? `+ ${t}` : t; }).join(' ')} = ${T(right)}`, `Linear, of order ${n}${euler ? `, each derivative with its own power of ${x}` : ', with constant coefficients'}`);
    out.line(`${y.name} = ${euler ? `${X}^{${T(R)}}` : `e^{${T(R)} ${X}}`}: \\qquad ${T(p)} = 0`, `Without the right side, ${euler ? 'a power' : 'an exponential'} solves it when its exponent is a root of this`);
    out.line(roots.map(({ root, multiplicity }) => `${T(R)} = ${T(root)}${multiplicity > 1 ? `\\;(${multiplicity}\\times)` : ''}`).join(', \\quad '), 'Its roots', roots.map(({ root }) => same(p.at(R, root), ZERO, 'put into it')).reduce((a, b) => (b.status === 'proved' ? a : b)));
    const said = [roots.some((t) => t.multiplicity > 1) && `a root that comes again takes a factor ${euler ? `ln ${x}` : x}`, roots.some((t) => !isReal(t.root)) && 'a pair of complex ones gives a cosine and a sine'].filter(Boolean).join('; ');
    out.line(basis.map((b, i) => `${y.name}_{${i + 1}} = ${T(simplify(b))}`).join(', \\quad '), `The solutions without the right side${said ? `: ${said}` : ''}`, basis.map((b) => same(add(given.map((c, k) => mul(c, diff(b, x, k)))), ZERO, 'put into the equation without its right side')).reduce((a, b) => (b.status === 'proved' ? a : b)));
    if (right !== ZERO) {
        const guess = guessFor(right, x);
        out.line(`${y.name}_p = ${T(particular)}`, `One solution with the right side${guess ? `, which is of the same kind as it: ${guess}` : ''}, found root by root: each takes one integration`, same(add(given.map((c, k) => mul(c, diff(particular, x, k)))), right, 'put into the equation'));
        out.line(`${T(y)} = ${y.name}_p + ${basis.map((_, i) => `C_{${i + 1}} ${y.name}_{${i + 1}}`).join(' + ')}`, 'Every solution is this one and a solution without the right side');
    }
}
const guessFor = (f, x) => (coefficientsIn(f, x) ? 'a polynomial' : f.k === 'pow' && f.args[0] === E ? 'an exponential' : f.k === 'fn' && (f.name === 'sin' || f.name === 'cos') ? 'a sine and a cosine' : '');
