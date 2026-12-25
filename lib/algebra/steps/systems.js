// lib/algebra/steps/systems.js: systems of equations, Groebner bases and resultants worked line by line.

import { ONE, ZERO, add, ex, has, mul, neg, num, pow, sub, symbolsOf } from '../core.js';
import { asPolynomials, coefficientsIn, expand, factorList, fromPolynomial, normal } from '../normal.js';
import { isZero } from '../simplify.js';
import { grevlex, lex } from '../poly.js';
import { groebner, remainder, sPolynomial } from '../groebner.js';
import { solvePolynomial } from '../polysolve.js';
import { solveSystem } from '../solve.js';
import { Matrix } from '../matrix.js';
import { resultantOf } from '../resultant.js';
import { linearSteps } from './linear.js';
import { Lines, P, T, equals, guard, implies, or, proved, same } from './shared.js';

const asZero = (e) => { e = ex(e); return e.k === 'rel' ? sub(e.args[0], e.args[1]) : e; };
const cases = (list) => `\\begin{cases}${list.join(' \\\\ ')}\\end{cases}`;
const product = ({ c, factors }) => `${c === ONE ? '' : T(c)}${factors.map(([f, k]) => `\\left(${T(f)}\\right)${k > 1 ? `^{${k}}` : ''}`).join(' ')}`;
const MOST = 40;

/** The steps of solving equations in `vars`; `result` is what solveSystem answered. */
export function systemSteps(equations, vars, result = solveSystem(equations, vars)) {
    vars = vars.map(ex);
    const fs = equations.map(asZero), out = new Lines().line(cases(equations.map((e) => T(ex(e)))), 'The equations');
    if (!result.basis) {
        const rows = fs.map((f) => { let rest = expand(f); const r = vars.map((v) => { const c = coefficientsIn(rest, v) || [rest]; rest = c[0] || ZERO; return c[1] || ZERO; }); return [r, neg(rest)]; });
        if (rows.some(([r]) => r.some((c) => vars.some((v) => has(c, v))))) return out.line('\\text{?}', result.check.how, result.check).steps;
        return out.all(linearSteps(new Matrix(rows.map(([r]) => r)), rows.map(([, b]) => b), vars, result)).steps;
    }
    const { basis } = result;
    out.line(cases(basis.value.map((g) => `${T(g)} = 0`)), `The same solutions, but with fewer unknowns from line to line: a Groebner basis for the order ${basis.vars.join(' > ')}`, basis.check);
    const alone = basis.value.find((g) => !vars.some((v) => has(g, v)));
    if (alone) return out.line(`${T(alone)} = 0`, 'This has no unknown in it, so there is no solution', basis.check).steps;
    // From the last unknown up, as the solutions were found.
    const climb = (i, m) => {
        if (i < 0 || out.steps.length > MOST) return;
        const v = vars[i], put = [...m], ps = basis.value.map((g) => guard(() => normal(g.at(put)))).filter((g) => g && g !== ZERO && has(g, v) && !vars.slice(0, i).some((u) => has(g, u))).sort((a, b) => coefficientsIn(a, v).length - coefficientsIn(b, v).length), given = put.length ? `With ${put.map(([a, b]) => `${a} = ${b}`).join(', ')}` : `Only ${v} stands here`;
        if (!ps.length) { out.line(`${T(v)} \\in \\mathbb{C}`, `${given}, nothing is left that says what ${v} is`); climb(i - 1, new Map([...m, [v, v]])); return; }
        const p = ps[0], list = factorList(p), { roots } = solvePolynomial(p, v), good = roots.map((r) => r.root).filter((r) => ps.every((g) => g === p || isZero(g.at(v, r)).zero !== false));
        const dropped = roots.length - good.length;
        out.line(`${product(list)} = 0${implies}${good.map((r) => equals(v, r)).join(or) || '\\text{none}'}`, `${given}${dropped ? `; ${dropped > 1 ? `${dropped} roots do` : 'one root does'} not suit the other lines` : ''}`, good.length ? good.map((r) => same(p.at(v, r), ZERO, 'put into it')).reduce((a, b) => (b.status === 'proved' ? a : b)) : null);
        for (const r of good) climb(i - 1, new Map([...m, [v, r]]));
    };
    climb(vars.length - 1, new Map());
    return out.line(result.value.map((m) => `\\left(${vars.map((v) => T(m.get(v))).join(', \\; ')}\\right)`).join(', \\quad ') || '\\text{no solution}', `${result.value.length ? `The solutions (${vars.join(', ')}), put back into the equations` : 'Nothing that was found holds'}${result.complete ? '' : '; there may be others'}`, result.check).steps;
}

/**
 * The steps to a Groebner basis, as Buchberger's algorithm goes: each pair whose S-polynomial leaves something behind
 * adds that. The basis at the end is the reduced one.
 */
export function groebnerSteps(list, vars, { order = 'lex' } = {}) {
    vars = vars.map(ex);
    const by = order === 'lex' ? lex : grevlex, given = asPolynomials(list.map(asZero), vars), result = groebner(list, vars, { order }), out = new Lines();
    const E = (p) => T(fromPolynomial(p, vars)), name = (i) => `g_{${i + 1}}`;
    if (!given || !result) return out.line('\\text{?}', 'the basis takes too much work').steps;
    const basis = given.map(({ p }) => p.inOrder(by).primitive()).filter((p) => !p.isZero());
    basis.forEach((p, i) => out.line(`${name(i)} = ${E(p)}`, i ? 'And' : `What is given, terms in the order ${vars.join(' > ')}${order === 'lex' ? ', the first letter counting most' : ', by degree first'}`));
    const pairs = [];
    for (let j = 1; j < basis.length; j++) for (let i = 0; i < j; i++) pairs.push([i, j]);
    let nothing = 0;
    for (let tried = 0; pairs.length && tried < 200 && out.steps.length < MOST; tried++) {
        const [i, j] = pairs.shift(), s = sPolynomial(basis[i], basis[j]), [r] = remainder(s, basis);
        if (r.isZero()) { nothing++; continue; }
        const p = r.primitive();
        basis.push(p);
        out.line(`S\\left(${name(i)}, ${name(j)}\\right) = ${E(s)} \\;\\longrightarrow\\; ${name(basis.length - 1)} = ${E(p)}`, 'The leading terms made alike and taken from each other; what the basis so far leaves of it is new', result.reduce(fromPolynomial(p, vars)) === ZERO ? proved('it is in the ideal of the reduced basis') : null);
        if (p.isConstant()) break;
        for (let k = 0; k < basis.length - 1; k++) pairs.push([k, basis.length - 1]);
    }
    if (!pairs.length) out.line('S\\left(g_i, g_j\\right) \\;\\longrightarrow\\; 0', `Every pair leaves nothing now${nothing ? ` (${nothing} did so at once)` : ''}: this is a basis`, proved('each pair was reduced'));
    else if (!basis[basis.length - 1].isConstant()) out.line('\\ldots', 'And so on; the rest of the pairs is not written out');
    return out.line(`\\left\\{${result.value.map(T).join(', \\; ')}\\right\\}`, 'What others make superfluous is dropped, and each reduced by the rest', result.check).steps;
}

/** The steps to the resultant of f and g by x: Sylvester's determinant, and what its zeros say. */
export function resultantSteps(f, g, x) {
    f = normal(asZero(f)); g = normal(asZero(g)); x = ex(x);
    const value = resultantOf(f, g, x), a = coefficientsIn(f, x).slice().reverse(), b = coefficientsIn(g, x).slice().reverse(), m = a.length - 1, n = b.length - 1, out = new Lines();
    const written = (c, d) => c.map((k, i) => (k === ZERO ? '' : `${P(k)}${d - i ? ` ${T(pow(x, num(d - i)))}` : ''}`)).filter(Boolean).join(' + ');
    out.line(`f = ${written(a, m)}, \\qquad g = ${written(b, n)}`, `Both by powers of ${x}`, same(add(a.map((k, i) => mul(k, pow(x, num(m - i))))), f, 'multiplied out'));
    if (m + n > 0 && m + n <= 9) {
        const at = (list, k) => Array.from({ length: m + n }, (_, j) => (j >= k && j - k < list.length ? list[j - k] : ZERO)), S = new Matrix([...Array.from({ length: n }, (_, k) => at(a, k)), ...Array.from({ length: m }, (_, k) => at(b, k))]);
        out.line(`\\operatorname{Res}_{${T(x)}}\\left(f, g\\right) = \\begin{vmatrix}${S.rows.map((r) => r.map((e) => T(e)).join(' & ')).join(' \\\\ ')}\\end{vmatrix} = ${T(value)}`, `Sylvester's determinant: the coefficients of f in ${n} row${n === 1 ? '' : 's'}, those of g in ${m}, each moved on by one`, same(S.det(), value, 'against the determinant by elimination'));
    } else out.line(`\\operatorname{Res}_{${T(x)}}\\left(f, g\\right) = ${T(value)}`, "Sylvester's determinant, too great to be written here", proved('by exact elimination'));
    if (value === ZERO) return out.line(`\\gcd\\left(f, g\\right) \\ne 1`, `It is 0: f and g have a factor with ${x} in common`, proved('a property of the resultant')).steps;
    const list = factorList(value), left = [...symbolsOf(value)];
    if (list.factors.length > 1 || (list.factors[0] && list.factors[0][1] > 1)) out.line(`${product(list)}`, 'Factored', same(value, mul(list.c, ...list.factors.map(([p, k]) => pow(p, num(k)))), 'multiplied out again'));
    return out.line(left.length ? `${T(value)} = 0` : `${T(value)} \\ne 0`, left.length ? `Free of ${x}: f and g have a common root in ${x} only where this holds (or both leading coefficients are 0)` : `f and g have no root in common`, proved('a property of the resultant')).steps;
}
