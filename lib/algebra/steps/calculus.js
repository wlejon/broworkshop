// lib/algebra/steps/calculus.js: limits, series and definite integrals worked line by line.

import { INF, ONE, UNDEF, ZERO, add, dummy, ex, exp, fraction, has, isInt, isNegInf, log, mul, neg, num, pow, signOf, sub } from '../core.js';
import { factorial } from '../num.js';
import { diff } from '../functions.js';
import { coefficientsIn, expand, normal, numeratorDenominator } from '../normal.js';
import { isSame, simplify } from '../simplify.js';
import { limit } from '../limits.js';
import { series } from '../series.js';
import { integrate } from '../integrate.js';
import { HOW, between, continuousAt, dangers, plainLimit } from '../proofs.js';
import { Lines, P, T, equals, guard, proved, same } from './shared.js';

const endless = (e) => e === INF || isNegInf(e);
const nought = (e) => !!e && isSame(e, ZERO).zero === true;

// ---- Limits ----

/**
 * The steps to a limit; `result` is what `limit` answered. The last step is checked as 'proved' where each line
 * before it follows by a rule whose conditions were shown to hold.
 */
export function limitSteps(e, x, a, side, result = limit(e, x, a, side)) {
    e = ex(e); x = ex(x); a = ex(a);
    const out = new Lines(), real = dummy(x.name, { real: true }), to = `${T(x)}\\to ${T(a)}${side && !endless(a) ? `^{${side}}` : ''}`, lim = (f) => `\\lim_{${to}} ${P(f)}`;
    if (result.value === null) {
        out.line(lim(e), 'The limit');
        if (result.left && result.right) {
            out.line(`\\lim_{${T(x)}\\to ${T(a)}^{-}} ${P(e)} = ${T(result.left)}`, 'From the left', limit(e, x, a, '-').check);
            out.line(`\\lim_{${T(x)}\\to ${T(a)}^{+}} ${P(e)} = ${T(result.right)}`, 'From the right', limit(e, x, a, '+').check);
        }
        return out.line('\\text{no limit}', result.left && result.right ? 'The two sides differ' : result.why || 'None was found', result.check).steps;
    }
    const steady = (f) => !endless(a) && continuousAt(f.at(x, real), real, a);
    /** The limit of a part, and whether that is shown: { v, sure }. */
    const part = (f) => {
        if (!has(f, x)) return { v: f, sure: true };
        if (steady(f)) return { v: simplify(f.at(x, a)), sure: true };
        const g = endless(a) ? guard(() => plainLimit(f.at(x, a === INF ? real : neg(real)), real)) : null;
        if (g && g !== UNDEF) return { v: g.at(real, x), sure: true };
        const r = guard(() => limit(f, x, a, side));
        return { v: r ? r.value : null, sure: false };
    };
    let sure = true;
    // A sign lost on the way would show here: a line that differs from what the algorithm found is not called proved.
    const says = (f, value, why, by) => {
        if (f === e && !endless(value) && !endless(result.value) && isSame(value, result.value).zero !== true) by = false; sure = sure && by; out.line(`${lim(f)} = ${T(value)}`, why, by ? proved('by the rule named') : result.check); return true; };

    const work = (f, depth) => {
        const value = f === e ? result.value : guard(() => limit(f, x, a, side).value);
        if (!value) return false;
        if (steady(f)) { const v = simplify(f.at(x, a)); return says(f, v, 'It is continuous there, so the place is put in', true); }
        // A sum of parts that each have a finite limit, or a quotient of polynomials far out.
        const far = endless(a) ? guard(() => plainLimit(f.at(x, a === INF ? real : neg(real)), real)) : null, [top, bottom] = guard(() => numeratorDenominator(f)) || [f, ONE];
        const p = coefficientsIn(top, x), q = coefficientsIn(bottom, x);
        if (endless(a) && p && q && q.length > 1) {
            const n = q.length - 1, by = pow(x, num(n)), up = expand(mul(top, pow(by, num(-1)))), down = expand(mul(bottom, pow(by, num(-1))));
            out.line(`${lim(f)} = \\lim_{${to}} \\frac{${T(up)}}{${T(down)}}`, `Above and below divided by ${by}`, same(f, mul(up, pow(down, num(-1))), 'the two sides'));
            return says(f, value, 'What still has a power below the line goes to 0', true);
        }
        if (depth > 5) return false;
        if (f.k === 'pow' && has(f.args[1], x) && !far) {
            const g = mul(f.args[1], log(f.args[0]));   // log e is 1
            out.line(`${lim(f)} = e^{\\lim_{${to}} ${P(g)}}`, 'Written as an exponential, which is continuous: the limit goes into the exponent', same(f, exp(g), 'the two sides'));
            if (!work(g, depth + 1)) return false;
            return says(f, value, 'And back into the exponential', sure);
        }
        let [u, v] = fraction(f);
        if (v === ONE && f.k === 'mul') {   // 0 times oo: the factor that is easier below goes there
            const limits = f.args.map((g) => part(g)), big = f.args.filter((_, i) => limits[i].v && endless(limits[i].v)), small = f.args.filter((g) => !big.includes(g));
            if (big.length && small.length && small.some((g) => nought(part(g).v))) {
                const under = big.some((g) => g.k === 'fn' && g.name === 'log') ? small : big;
                u = mul(f.args.filter((g) => !under.includes(g))); v = pow(mul(under), num(-1));
                out.line(`${lim(f)} = \\lim_{${to}} \\frac{${T(u)}}{${T(v)}}`, 'A product of what goes to 0 and what grows without end, written as a quotient', same(f, mul(u, pow(v, num(-1))), 'the two sides'));
            }
        }
        const U = part(u), V = part(v), both = U.v && V.v && ((nought(U.v) && nought(V.v)) || (endless(U.v) && endless(V.v)));
        if (both && has(v, x)) {
            const zeros = nought(U.v), du = guard(() => simplify(diff(u, x))), dv = guard(() => simplify(diff(v, x)));
            if (!du || !dv || dv === ZERO) return false;
            const next = guard(() => simplify(normal(mul(du, pow(dv, num(-1)))))) || mul(du, pow(dv, num(-1))), after = guard(() => limit(next, x, a, side));
            if (!after || !after.value || (after.value !== value && isSame(after.value, value).zero === false)) return false;
            sure = sure && U.sure && V.sure;
            out.line(`${lim(f)} = \\lim_{${to}} \\frac{${T(du)}}{${T(dv)}}`, `Above and below both ${zeros ? 'go to 0' : 'grow without end'}: by l'Hopital's rule the limit is that of the derivatives, if that has one`, U.sure && V.sure ? proved(`both parts were shown to ${zeros ? 'go to 0' : 'grow'}`) : after.check);
            if (work(next, depth + 1)) return true;
            sure = false;
            return says(next, after.value, 'Found by the fastest growing part', false);
        }
        if (V.v && U.v && !nought(V.v) && !endless(U.v) && has(v, x)) {
            out.line(`\\lim_{${to}} ${P(u)} = ${T(U.v)}, \\qquad \\lim_{${to}} ${P(v)} = ${T(V.v)}`, 'Above and below by themselves', U.sure && V.sure ? proved('by the rules for sums and products') : result.check);
            return says(f, endless(V.v) ? ZERO : simplify(mul(U.v, pow(V.v, num(-1)))), endless(V.v) ? 'What stays bounded over what grows without end' : 'The quotient of the limits', U.sure && V.sure);
        }
        if (far) return says(f, far.at(real, x), f.k === 'add' ? 'Term by term' : 'A falling exponential beats every power; what grows without end has 0 for its reciprocal', true);
        if (f.k === 'add') {
            const all = f.args.map(part);
            if (all.every((t) => t.v && !endless(t.v))) return says(f, simplify(add(all.map((t) => t.v))), 'Term by term', all.every((t) => t.sure));
        }
        // The first terms of the series say it.
        const s = endless(a) ? null : guard(() => series(f, x, a, 3));
        if (s && s.terms.length) { out.line(`${T(f)} = ${s.terms.map(([k, c]) => T(mul(c, pow(sub(x, a), k)))).join(' + ')} + \\ldots`, `The first terms of its series about ${a}`, s.check); return says(f, value, 'All that has a power goes to 0 there', false); }
        return false;
    };
    out.line(lim(e), 'The limit');
    const done = guard(() => work(e, 0));
    if (!done) sure = false;
    return out.line(`${lim(e)} = ${T(result.value)}`, done ? 'So this is the limit' : 'Found by comparing how fast its parts grow (Gruntz\'s algorithm), not by a rule of the schoolbook', done && sure ? proved('every line follows by a rule whose conditions hold') : result.check).steps;
}

// ---- Series ----

/** The steps to a series about a; `result` is what `series` answered. */
export function seriesSteps(e, x, a = ZERO, n = 6, result = series(e, x, a, n)) {
    e = ex(e); x = ex(x); a = ex(a);
    const out = new Lines(), h = sub(x, a), whole = result.terms.every(([k]) => isInt(k) && signOf(k) !== -1), at = (f) => { const v = endless(a) ? null : guard(() => f.at(x, a)); return v && v !== UNDEF && v !== INF && !isNegInf(v) ? guard(() => simplify(v)) : null; };
    const sum = `${result.terms.map(([k, c], i) => { const t = T(mul(c, endless(a) ? pow(x, neg(k)) : pow(h, k))); return i && t[0] !== '-' ? `+ ${t}` : t; }).join(' ') || '0'}`, tail = result.exact ? '' : ` + O\\left(${T(pow(endless(a) ? pow(x, num(-1)) : h, result.order))}\\right)`;
    const coefficient = (k) => { const t = result.terms.find(([p]) => p === num(k)); return t ? t[1] : ZERO; };
    if (whole && at(e)) {
        out.line(`${T(e)} = \\sum_{k=0}^{\\infty} \\frac{f^{(k)}\\left(${T(a)}\\right)}{k!} ${h === x ? `${T(x)}^{k}` : `\\left(${T(h)}\\right)^{k}`}`, "Taylor's formula: every coefficient is a derivative at the place, divided by k!");
        let f = e;
        for (let k = 0; k < Math.min(n, 8); k++) {
            const v = at(f), c = v && mul(v, num(1n), pow(num(factorial(k)), num(-1)));
            if (!v) break;
            const F = T(f), name = `f${k < 4 ? "'".repeat(k) : `^{(${k})}`}`;
            out.line(`${F.length < 160 ? `${name}\\left(${T(x)}\\right) = ${F}, \\quad ` : ''}${name}\\left(${T(a)}\\right) = ${T(v)}${k > 1 ? ` \\;\\Rightarrow\\; \\frac{${T(v)}}{${k}!} = ${T(simplify(c))}` : ''}`, k ? 'The next derivative' : 'The function itself', same(c, coefficient(k), 'against the series found by its own rules'));
            f = guard(() => simplify(diff(f, x)));
            if (!f) break;
        }
    } else if (!endless(a)) {
        const [u, v] = fraction(e), parts = v === ONE ? null : [u, v].map((f) => guard(() => series(f, x, a, n + 3)));
        if (parts && parts.every((s) => s && s.terms.length)) {
            const written = (s) => `${s.terms.slice(0, 6).map(([k, c], i) => { const t = T(mul(c, pow(h, k))); return i && t[0] !== '-' ? `+ ${t}` : t; }).join(' ')}${s.exact ? '' : ' + \\ldots'}`;
            out.line(`${T(u)} = ${written(parts[0])}`, `There is no value at ${a}, so above and below are taken by themselves. Above`, parts[0].check);
            out.line(`${T(v)} = ${written(parts[1])}`, 'Below', parts[1].check);
            const lead = parts[1].terms[0];
            out.line(`${T(v)} = ${T(mul(lead[1], pow(h, lead[0])))} \\left(1 + \\ldots\\right)`, 'The lowest power below goes in front, and the rest is divided term by term', proved('the first term'));
        } else out.line(T(e), `It has no value at ${a}: the series of its parts are put into each other`);
    } else {
        const t = dummy(x.name === 't' ? 's' : 't'), f = guard(() => simplify(e.at(x, a === INF ? pow(t, num(-1)) : neg(pow(t, num(-1))))));
        if (f) out.line(`t = ${a === INF ? '' : '-'}\\frac{1}{${T(x)}}, \\qquad ${T(f).replaceAll(T(t), 't')}`, `Far out, one over ${x} is small: the series is by its powers`);
    }
    return out.line(`${T(e)} = ${sum}${tail}`, result.exact ? 'Nothing is left out' : 'All put together', result.check).steps;
}

// ---- Definite integrals ----

/** The steps of the integral of f from a to b, each with what it rests on; `result` is what `integrate` answered. */
export function definiteSteps(f, x, a, b, result = integrate(f, x, a, b)) {
    f = ex(f); x = ex(x); a = ex(a); b = ex(b);
    const out = new Lines(), real = dummy(x.name, { real: true, ...(signOf(a) === 1 || a === ZERO ? { positive: true } : {}) }), whole = `\\int_{${T(a)}}^{${T(b)}} ${P(f)}\\,d${T(x)}`, plain = (e) => e.at(real, x);
    const F = guard(() => integrate(f.at(x, real), real));
    out.line(whole, 'The integral');
    if (!F || !F.found) return out.line(result.found ? `${whole} = ${T(result.value)}` : `${whole} \\approx ${Number(result.numeric).toPrecision(10)}`, result.found ? 'By a known formula, no antiderivative being found' : 'No antiderivative was found: only the number, by quadrature', result.check).steps;
    const G = plain(F.value);
    out.line(`F\\left(${T(x)}\\right) = ${T(G)}, \\qquad F'\\left(${T(x)}\\right) = ${T(f)}`, 'An antiderivative', F.check);
    const list = dangers(F.value, real), found = guard(() => between(F.value, real, a, b));
    if (!found) {
        out.line(`\\left[F\\right]_{${T(a)}}^{${T(b)}} = ${T(result.value)}`, 'Whether F is continuous all the way could not be told, so the value was held against quadrature', result.check);
        return out.steps;
    }
    const range = `${T(a)} < ${T(x)} < ${T(b)}`;
    if (!list.length) out.line(`F \\text{ is continuous for } ${range}`, 'It is made of functions that are continuous everywhere', proved('by the functions it is made of'));
    else out.line(`${list.map((g) => `${T(plain(g))} ${found.cuts.length ? '=' : '\\ne'} 0`).join(', \\quad ')} \\quad\\text{${found.cuts.length ? 'at' : 'for'}}\\quad ${found.cuts.length ? found.cuts.map((c) => equals(x, c)).join(', \\; ') : range}`, found.cuts.length ? 'F can only jump where this holds, so it is taken piece by piece' : 'F could only jump where one of these is 0, which none is between the ends', proved('all zeros of these were found'));
    for (const { from, to, low, high } of found.ends) for (const [p, r, s] of [[to, high, '-'], [from, low, '+']]) {
        out.line(r.plain ? `F\\left(${T(p)}\\right) = ${T(plain(r.value))}` : `\\lim_{${T(x)}\\to ${T(p)}${endless(p) ? '' : `^{${s}}`}} F = ${T(plain(r.value))}`, r.plain ? 'F is continuous there: put in' : 'Its limit at this end', r.sure ? proved(r.plain ? 'put in' : 'by the plain rules for limits') : { status: 'sampled', how: "by Gruntz's algorithm, held against values near by" });
    }
    if (!found.value) return out.line('\\text{no finite value}', 'F grows without end there, so the integral has no value', proved('by the limits above')).steps;
    const sums = found.ends.map(({ low, high }) => `${P(plain(high.value))} - ${P(plain(low.value))}`).join(' + '), good = found.sure && F.check.status === 'proved';
    return out.line(`${whole} = ${sums} = ${T(result.found ? result.value : plain(found.value))}`, 'The fundamental theorem: the value at the upper end less that at the lower', good ? { ...same(found.value, result.found ? result.value : found.value, 'the two forms'), how: HOW } : result.check).steps;
}
