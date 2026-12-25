// lib/algebra/steps/units.js: conversions between units, and simplifying by assumptions, worked line by line.

import { ONE, dummy, ex, fn, mapExpr, pow, sub, subs, symbolsOf } from '../core.js';
import { Quantity, quantity } from '../units.js';
import { evaluate } from '../numeric.js';
import { sampleOf, simplify } from '../simplify.js';
import { Lines, T, equals, proved, same } from './shared.js';

const unitTex = (u) => quantity(1, u).toTex().replace(/^1(\\,)?/, '');
/** The units in a text, each once: 'km/h' has km and h. */
const wordsIn = (u) => [...new Set(u.match(/[A-Za-zµμΩ°%'"]+/g) || [])];

/** The steps of telling a quantity in other units: conversionSteps('90 km/h', 'm/s'). */
export function conversionSteps(from, to) {
    const q = Quantity.of(from), r = q.to(to), out = new Lines(), base = new Quantity(q.value, q.dim), seen = [];
    for (const u of [...wordsIn(q.unit || ''), ...wordsIn(to)]) {
        const one = quantity(1, u), told = new Quantity(one.value, one.dim);
        if (seen.includes(u) || (one.value === ONE && told.toString() === `1 ${u}`)) continue;
        seen.push(u);
        out.line(`1\\,${unitTex(u)} = ${told.toTex()}`, seen.length > 1 ? 'And' : 'What the units are in the base units', proved('exact, by definition'));
    }
    if (q.unit && q.toTex() !== base.toTex()) out.line(`${q.toTex()} = ${base.toTex()}`, 'Each unit put in, and multiplied out', same(q.value, base.value, 'exactly'));
    const factor = quantity(1, to);
    if (base.toTex() !== r.toTex()) out.line(`${r.number.toTex()} = \\frac{${T(simplify(q.value))}}{${T(simplify(factor.value))}}`, `Divided by what 1 ${to} is`, same(r.number, q.value.div(factor.value), 'the two sides'));
    return out.line(`${q.toTex()} = ${r.toTex()}`, `Both are in ${q.dimension === '1' ? 'pure numbers' : q.dimension}`, proved('exact fractions all the way')).steps;
}

/**
 * The steps of simplifying e where more is known: assumingSteps(e, { x: 'positive' }). A step for each part that the assumption
 * turned into something else.
 */
export function assumingSteps(e, what) {
    e = ex(e);
    const out = new Lines(), pairs = [...symbolsOf(e)].filter((s) => what[s.name]).map((s) => [s, dummy(s.name, typeof what[s.name] === 'string' ? { [what[s.name]]: true } : what[s.name])]), back = pairs.map(([a, b]) => [b, a]);
    const known = pairs.map(([s]) => `${s} ${typeof what[s.name] === 'string' ? what[s.name] : Object.keys(what[s.name]).join(', ')}`).join('; ');
    const sampled = (a, b) => {   // both sides at values that suit what is assumed
        for (let round = 0; round < 6; round++) {
            const env = new Map([...symbolsOf(a)].map((s) => { const own = pairs.find(([p]) => p === s); return [s, evaluate(sampleOf(own ? own[1] : s, round), new Map(), 200)]; })), z = evaluate(sub(a, b), env, 160);
            if (z && (z[0].sign() || z[1].sign())) return { status: 'refuted', how: 'the two sides differ somewhere' };
        }
        return { status: 'sampled', how: `the same at values that are ${known}` };
    };
    const seen = new Set();
    mapExpr(e, (part) => {
        if (part.k !== 'pow' && part.k !== 'fn') return null;
        // Its own rule alone: the arguments as they are, the symbols as they are known to be.
        const args = part.args.map((a) => subs(a, pairs)), now = subs(part.k === 'pow' ? pow(args[0], args[1]) : fn(part.name, ...args), back);
        if (now !== part && !seen.has(part)) { seen.add(part); out.line(equals(part, now), `Since ${known}`, sampled(part, now)); }
        return null;
    });
    const all = simplify(subs(e, pairs)), value = subs(all, back);
    return out.line(equals(e, value), out.steps.length ? 'All put together, and shortened' : `Shortened, with ${known}`, sampled(e, value)).steps;
}
