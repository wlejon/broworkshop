// lib/algebra/steps/linear.js: linear algebra worked line by line: elimination, determinants, inverses,
// eigenvalues, Jordan's form and the singular values.

import { MINUS, ONE, ZERO, add, ex, isConstant, mul, num, pow, sub, sym, symbolsOf } from '../core.js';
import { EF, coefficientsIn, factorList, normal } from '../normal.js';
import { isZero } from '../simplify.js';
import { Matrix, matrix } from '../matrix.js';
import { Lines, P, T, guard, proved, same } from './shared.js';

const zero = (e) => e === ZERO || (e.k !== 'num' && isZero(e).zero === true);
const cost = (e) => (e === ONE || e === MINUS ? 0 : e.k === 'num' ? 1 : isConstant(e) ? 2 : 3);
/** A matrix as TeX, with a line before column `bar`. */
function tex(rows, bar) {
    const body = rows.map((r) => r.map((e) => T(e)).join(' & ')).join(' \\\\ '), n = rows[0].length;
    return bar === undefined || bar >= n ? `\\begin{pmatrix}${body}\\end{pmatrix}` : `\\left(\\begin{array}{${'r'.repeat(bar)}|${'r'.repeat(n - bar)}}${body}\\end{array}\\right)`;
}
const row = (i) => `R_{${i + 1}}`, times = (k) => (k === ONE ? '' : k === MINUS ? '-' : `${P(k)}\\,`);
const less = (i, k, j) => { const t = T(k); return `${row(i)} ${t[0] === '-' ? '+' : '-'} ${times(t[0] === '-' ? mul(MINUS, k) : k)}${row(j)}`; };

/**
 * Row reduction with every column's work written down: { steps, rows, pivots, conditions }. `bar` parts off the
 * columns that are carried along. `down` stops at the triangular form, without making the pivots 1.
 */
function eliminate(rows, bar, { down = false } = {}) {
    const out = new Lines(), pivots = [], conditions = [], n = bar ?? rows[0].length;
    rows = rows.map((r) => r.map((e) => normal(ex(e))));
    let r = 0, sign = 1;
    for (let c = 0; c < n && r < rows.length; c++) {
        let best = -1;
        for (let i = r; i < rows.length; i++) if (!zero(rows[i][c]) && (best < 0 || cost(rows[i][c]) < cost(rows[best][c]))) best = i;
        if (best < 0) continue;
        const said = [];
        if (best !== r) { [rows[r], rows[best]] = [rows[best], rows[r]]; sign = -sign; said.push(`${row(r)} \\leftrightarrow ${row(best)}`); }
        const p = rows[r][c];
        if (!isConstant(p)) conditions.push(p);
        if (!down && p !== ONE) { rows[r] = rows[r].map((e) => EF.div(e, p)); said.push(`${row(r)} : ${P(p)}`); }
        for (let i = down ? r + 1 : 0; i < rows.length; i++) {
            if (i === r || zero(rows[i][c])) continue;
            const k = down ? EF.div(rows[i][c], p) : rows[i][c];
            rows[i] = rows[i].map((e, j) => (j === c ? ZERO : EF.sub(e, EF.mul(k, rows[r][j]))));
            said.push(less(i, k, r));
        }
        pivots.push(c);
        r++;
        if (said.length) out.line(`\\longrightarrow ${tex(rows, bar)} \\qquad ${said.join(', \\; ')}`, `Column ${c + 1}: zeros ${down ? 'below' : 'above and below'} the pivot${isConstant(p) ? '' : `, where ${p} is not 0`}`, proved('row operations do not change the solutions'));
    }
    return { steps: out.steps, rows, pivots, conditions, sign };
}

/** The steps to the reduced row echelon form. */
export function rrefSteps(A) {
    A = matrix(A);
    const out = new Lines().line(tex(A.rows), 'The matrix'), e = eliminate(A.rows);
    out.all(e.steps);
    return out.line(`\\operatorname{rank} = ${e.pivots.length}`, e.pivots.length ? `As many as there are pivots: in column${e.pivots.length > 1 ? 's' : ''} ${e.pivots.map((c) => c + 1).join(', ')}` : 'There is no pivot', proved('counted')).steps;
}

/** The steps of a determinant: by its formula for two rows, else by elimination. */
export function determinantSteps(A) {
    A = matrix(A);
    const n = A.square(), out = new Lines(), det = A.det(), bars = (rows) => `\\begin{vmatrix}${rows.map((r) => r.map((e) => T(e)).join(' & ')).join(' \\\\ ')}\\end{vmatrix}`;
    if (n < 2) return out.line(`${bars(A.rows)} = ${T(det)}`, 'A single entry', proved('by definition')).steps;
    if (n === 2) {
        const [[a, b], [c, d]] = A.rows;
        return out.line(`${bars(A.rows)} = ${P(a)} \\cdot ${P(d)} - ${P(b)} \\cdot ${P(c)} = ${T(det)}`, 'The product down the diagonal less the other', same(sub(mul(a, d), mul(b, c)), det, 'the two sides')).steps;
    }
    out.line(bars(A.rows), 'Taking a multiple of one row from another leaves a determinant as it is; changing two rows turns its sign');
    const e = eliminate(A.rows, undefined, { down: true }), diagonal = e.rows.map((r, i) => r[i]);
    out.all(e.steps);
    return out.line(`${e.sign < 0 ? '-' : ''}${diagonal.map(P).join(' \\cdot ')} = ${T(det)}`, `The product of the diagonal${e.sign < 0 ? ', its sign turned by the exchanges' : ''}`, same(mul(num(e.sign), ...diagonal), det, 'against the determinant by another elimination')).steps;
}

/** The steps to an inverse, by carrying the unit matrix along. */
export function inverseSteps(A) {
    A = matrix(A);
    const n = A.square(), rows = A.rows.map((r, i) => [...r, ...Matrix.identity(n).rows[i]]), out = new Lines().line(tex(rows, n), 'The matrix with the unit matrix beside it: what turns the left into the unit matrix turns the right into the inverse');
    const e = eliminate(rows, n);
    out.all(e.steps);
    if (e.pivots.length < n) return out.line('\\det A = 0', 'The left side has a row of zeros, so there is no inverse', same(A.det(), ZERO, 'the determinant')).steps;
    const inv = new Matrix(e.rows.map((r) => r.slice(n)));
    return out.line(`A^{-1} = ${inv.toTex()}`, 'What stands on the right', { ...A.times(inv).minus(Matrix.identity(n)).isZero(), how: 'A times it is the unit matrix' }).steps;
}

/** The steps of A x = b, the unknowns by name; `result` is what Matrix.solve answered. */
export function linearSteps(A, b, vars, result) {
    const rows = A.rows.map((r, i) => [...r, b[i]]), n = vars.length, out = new Lines().line(tex(rows, n), 'The coefficients, a row for each equation, and the right sides behind the line'), e = eliminate(rows, n);
    out.all(e.steps);
    const wrong = e.rows.slice(e.pivots.length).find((r) => !zero(r[n]));
    if (wrong) return out.line(`0 = ${T(wrong[n])}`, 'One row says this, which is false: there is no solution', proved('a row of the reduced system')).steps;
    const free = vars.filter((_, i) => !e.pivots.includes(i));
    if (free.length) out.line(`${free.map(T).join(', \\; ')} \\in \\mathbb{C}`, `No pivot stands in ${free.length > 1 ? 'these columns, so these' : 'this column, so this'} can be anything`);
    return out.line(e.pivots.map((c, i) => `${T(vars[c])} = ${T(normal(sub(e.rows[i][n], add(e.rows[i].slice(0, n).map((k, j) => (j === c ? ZERO : mul(k, vars[j])))))))}`).join(', \\quad '), 'Read off, row by row', result ? result.check : null).steps;
}

const LAMBDA = sym('lambda');
/** lambda, unless the matrix has it. */
const letterFor = (A) => (A.rows.flat().some((e) => [...symbolsOf(e)].some((s) => s.name === 'lambda')) ? sym('mu') : LAMBDA);
const vector = (v) => v.toTex();

function characteristic(out, A) {
    const n = A.square(), l = letterFor(A), p = A.charpoly(l), { c, factors } = factorList(p), L = T(l);
    out.line(`\\det\\left(${L} - A\\right) = ${`\\begin{vmatrix}${Matrix.identity(n).scale(l).minus(A).rows.map((r) => r.map((e) => T(e)).join(' & ')).join(' \\\\ ')}\\end{vmatrix}`} = ${T(p)}`, `A v = ${l} v has a solution besides 0 where this determinant is 0`, same(p, Matrix.identity(n).scale(l).minus(A).det(), 'against the determinant by elimination'));
    if (factors.length > 1 || (factors[0] && factors[0][1] > 1)) out.line(`${c === ONE ? '' : T(c)}${factors.map(([f, k]) => `\\left(${T(f)}\\right)${k > 1 ? `^{${k}}` : ''}`).join(' ')} = 0`, 'Factored', same(p, mul(c, ...factors.map(([f, k]) => pow(f, num(k)))), 'multiplied out again'));
    return L;
}

/** The steps to eigenvalues and eigenvectors. */
export function eigenSteps(A) {
    A = matrix(A);
    const n = A.square(), out = new Lines(), r = A.eigen(), L = characteristic(out, A);
    r.value.forEach(({ value, multiplicity, vectors }, i) => {
        out.line(`${L}_{${i + 1}} = ${T(value)}${multiplicity > 1 ? ` \\quad (${multiplicity} \\text{ times})` : ''}, \\qquad A - ${P(value)} = ${A.minus(Matrix.identity(n).scale(value)).toTex()}`, 'An eigenvalue, and the matrix whose zeros are sought');
        out.line(`v = ${vectors.map(vector).join(', \\; ')}`, vectors.length > 1 ? 'What it sends to 0 is spanned by these' : 'What it sends to 0 are the multiples of this', vectors.map((v) => A.times(v).minus(v.scale(value)).isZero()).reduce((a, b) => (b.status === 'proved' ? a : b), proved('put into A v = the eigenvalue times v')));
    });
    if (r.diagonalizable !== null) out.line(`${r.value.reduce((s, v) => s + v.vectors.length, 0)} ${r.diagonalizable ? '=' : '<'} ${n}`, r.diagonalizable ? 'There are as many independent vectors as rows: the matrix can be made diagonal' : 'Fewer independent vectors than rows: the matrix cannot be made diagonal, only brought to Jordan\'s form', r.check);
    return out.steps;
}

/** The steps to Jordan's form; `result` is what Matrix.jordan answered. */
export function jordanSteps(A, result = matrix(A).jordan()) {
    A = matrix(A);
    const n = A.square(), out = new Lines();
    characteristic(out, A);
    for (const value of [...new Set(result.chains.map((c) => c.value))]) {
        const chains = result.chains.filter((c) => c.value === value), N = A.minus(Matrix.identity(n).scale(value)), longest = Math.max(...chains.map((c) => c.vectors.length));
        const kernel = [];
        for (let k = 1, M = N; k <= longest; k++, M = M.times(N)) kernel.push(`\\dim\\ker\\left(A - ${P(value)}\\right)${k > 1 ? `^{${k}}` : ''} = ${M.nullspace().length}`);
        out.line(kernel.join(', \\quad '), `For the eigenvalue ${value}: how much each power sends to 0 tells the sizes of its blocks: ${chains.map((c) => c.vectors.length).join(', ')}`, proved('counted by elimination'));
        for (const { vectors } of chains) {
            const check = vectors.map((v, i) => N.times(v).minus(i ? vectors[i - 1] : v.scale(ZERO)).isZero()).reduce((a, b) => (b.status === 'proved' ? a : b), proved('multiplied out'));
            out.line(vectors.length > 1 ? `${vectors.slice().reverse().map(vector).join(' \\;\\mapsto\\; ')} \\;\\mapsto\\; 0` : `${vector(vectors[0])} \\;\\mapsto\\; 0`, vectors.length > 1 ? `A chain: A - ${value} sends each to the next` : 'An eigenvector, a chain by itself', check);
        }
    }
    if (!result.P) return out.line('\\text{?}', result.check.how, result.check).steps;
    return out.line(`P = ${result.P.toTex()}, \\qquad P^{-1} A P = J = ${result.J.toTex()}`, 'The chains as columns, each from its eigenvector on', result.check).steps;
}

/** The steps to the singular values; `result` is what Matrix.svd answered. */
export function svdSteps(A, result = matrix(A).svd()) {
    A = matrix(A);
    const out = new Lines(), B = A.transpose().times(A), l = letterFor(A), p = B.charpoly(l);
    out.line(`A^{T} A = ${B.toTex()}`, 'Its eigenvalues are the squares of the singular values', proved('multiplied out'));
    const roots = guard(() => factorList(p)), c = coefficientsIn(p, l);
    if (c) out.line(`\\det\\left(${T(l)} - A^{T} A\\right) = ${roots ? roots.factors.map(([f, k]) => `\\left(${T(f)}\\right)${k > 1 ? `^{${k}}` : ''}`).join(' ') : T(p)}`, 'The characteristic polynomial', same(p, Matrix.identity(B.height).scale(l).minus(B).det(), 'against the determinant'));
    if (!result.U) return out.line('\\text{?}', result.check.how, result.check).steps;
    out.line(result.values.map((s, i) => `\\sigma_{${i + 1}} = ${T(s)}`).join(', \\quad '), 'The roots of the eigenvalues, falling');
    out.line(`V = ${result.V.toTex()}`, 'The eigenvectors, at right angles and of length one', { ...result.V.transpose().times(result.V).minus(Matrix.identity(A.width)).isZero(), how: 'V^T V is the unit matrix' });
    for (let i = 0; i < result.rank; i++) out.line(`u_{${i + 1}} = \\frac{1}{\\sigma_{${i + 1}}} A v_{${i + 1}} = ${new Matrix(result.U.column(i).map((e) => [e])).toTex()}`, i ? 'And the next' : 'The columns of U that belong to singular values above 0');
    if (result.rank < A.height) out.line(`A^{T} u = 0: \\quad ${Array.from({ length: A.height - result.rank }, (_, i) => new Matrix(result.U.column(result.rank + i).map((e) => [e])).toTex()).join(', \\; ')}`, 'Filled up with what is at right angles to these', proved('found by elimination'));
    return out.line(`A = ${result.U.toTex()} ${result.S.toTex()} ${result.V.transpose().toTex()}`, 'All together: A = U S V^T', result.check).steps;
}
