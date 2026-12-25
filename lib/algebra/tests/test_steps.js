// The working shown line by line, and what it rests on: no line may be refuted, and the last gives the answer.
import { check, done, eq, test, throws } from '/lib/kit/test.js';
import * as A from '/lib/algebra/index.js';

const { matrix, parse, sym } = A;
const x = sym('x'), y = sym('y'), z = sym('z');
const good = (steps, what) => {
    check(steps && steps.length > 1, `${what}: no steps`);
    for (const s of steps) {
        check(typeof s.tex === 'string' && s.tex && s.why, `${what}: a line without words`);
        check(!s.check || s.check.status !== 'refuted', `${what}: ${s.tex} is false: ${s.check && s.check.how}`);
        check(!A.texToMathML(s.tex, { recover: true }).errors.length, `${what}: ${s.tex} is no TeX`);
    }
    return steps;
};
const last = (steps) => steps[steps.length - 1];
const status = (steps) => last(steps).check && last(steps).check.status;

test('Jordan form', () => {
    for (const rows of [[[2, 1], [0, 2]], [[5, 4, 2, 1], [0, 1, -1, -1], [-1, -1, 3, 0], [1, 1, -1, 2]], [[0, -1], [1, 0]], [[3, 0], [0, 3]], [[1, 2], [3, 4]], [['a', 1], [0, 'a']]]) {
        const r = matrix(rows).jordan();
        eq(r.check.status, 'proved', `${JSON.stringify(rows)}: ${r.check.how}`);
        good(A.jordanSteps(rows), JSON.stringify(rows));
    }
    eq(matrix([[5, 4, 2, 1], [0, 1, -1, -1], [-1, -1, 3, 0], [1, 1, -1, 2]]).jordan().chains.map((c) => c.vectors.length).sort(), [1, 1, 2]);
    eq(matrix([[0, 1, 0], [0, 0, 1], [0, 0, 0]]).jordan().chains.map((c) => c.vectors.length), [3]);
});

test('singular values', () => {
    for (const rows of [[[3, 0], [4, 5]], [[1, 1], [0, 1], [1, 0]], [[1, 0, 1], [0, 1, 1]], [[1, 2], [2, 4]], [[0, 0], [0, 0]]]) {
        const r = matrix(rows).svd();
        check(['proved', 'sampled'].includes(r.check.status), `${JSON.stringify(rows)}: ${r.check.how}`);
        good(A.svdSteps(rows), JSON.stringify(rows));
    }
    const r = matrix([[3, 0], [4, 5]]).svd();
    eq([r.values.map(String), r.rank], [['3*sqrt(5)', 'sqrt(5)'], 2]);
    eq(matrix([[1, 2], [2, 4]]).svd().rank, 1);
    throws(() => matrix([['a', 1], [0, 1]]).svd(), /real/);
});

test('elimination', () => {
    const rows = [[2, 1, -1], [-3, -1, 2], [-2, 1, 2]];
    good(A.rrefSteps(rows), 'rref');
    check(/= -1$/.test(last(good(A.determinantSteps(rows), 'det')).tex), last(A.determinantSteps(rows)).tex);
    eq(status(good(A.inverseSteps(rows), 'inverse')), 'proved');
    check(/no inverse/.test(last(A.inverseSteps([[1, 2], [2, 4]])).why), 'none');
    good(A.eigenSteps([[2, 1], [1, 2]]), 'eigen');
    good(A.determinantSteps([['a', 'b', 0], [0, 'a', 'b'], ['b', 0, 'a']]), 'letters');
});

test('systems', () => {
    const s = (eqs, vars) => good(A.systemSteps(eqs, vars), eqs.join(', '));
    eq(status(s(['x + y = 3', 'x - y = 1'], [x, y])), 'proved');
    check(/false/.test(last(A.systemSteps(['x + y = 1', 'x + y = 2'], [x, y])).why), 'a contradiction is shown');
    s(['x + y + z = 1', 'x - y = 2'], [x, y, z]);
    s(['x^2 + y^2 = 5', 'x*y = 2'], [x, y]);
    s(['x^2 + y^2 = 1', 'x = 2*y', 'x + y = 7'], [x, y]);
    s(['x^2 + y + z = 1', 'x + y^2 + z = 1', 'x + y + z^2 = 1'], [x, y, z]);
    const g = good(A.groebnerSteps(['x^2 + y^2 - 1', 'x*y - 2'], [x, y]), 'groebner');
    eq(status(g), 'proved');
    check(/no root in common/.test(last(good(A.resultantSteps('x^2 - 1', 'x - 3', x), 'resultant')).why), 'numbers');
    good(A.resultantSteps('x^2 + y^2 - 5', 'x*y - 2', x), 'resultant');
    check(/in common/.test(last(A.resultantSteps('x^2 - y^2', 'x - y', x)).why), 'a common factor');
});

test('limits', () => {
    const of = (e, a, side) => good(A.limitSteps(e, x, a, side), `${e} at ${a}`);
    for (const [e, a, side] of [['(x^2 - 1)/(x + 2)', 1], ['sin(x)/x', 0], ['(1 - cos(x))/x^2', 0], ['(3*x^2 + x)/(2*x^2 - 5)', 'oo'], ['x*e^(-x)', 'oo']]) eq(status(of(e, a, side)), 'proved', e);
    of('(1 + 1/x)^x', 'oo'); of('x*log(x)', 0, '+'); of('x^x', 0, '+'); of('log(x)/x', 'oo'); of('sqrt(x^2 + x) - x', 'oo'); of('1/x^2', 0);
    check(/differ/.test(last(of('abs(x)/x', 0)).why), 'two sides');
    check(of('sin(x)/x', 0).some((s) => /Hopital/.test(s.why)), 'by the rule');
});

test('series', () => {
    for (const [e, a, n] of [['e^x', 0, 5], ['log(1 + x)', 0, 5], ['sin(x)', 'pi/2', 5], ['x/(e^x - 1)', 0, 4], ['sqrt(1 + 1/x)', 'oo', 3], ['cos(x)/x', 0, 4]]) good(A.seriesSteps(e, x, a, n), e);
});

test('definite integrals are proved where they can be', () => {
    const at = (f, a, b) => A.integrate(f, x, a, b);
    for (const [f, a, b, want] of [['x^2', 0, 3, '9'], ['1/(1 + x^2)', '-oo', 'oo', 'pi'], ['1/sqrt(x)', 0, 1, '2'], ['log(x)', 0, 1, '-1'], ['sin(x)', 0, 'pi', '2'], ['1/x', 1, 'e', '1'], ['tan(x)', 0, 'pi/4', 'log(2)/2']]) {
        const r = at(f, a, b);
        check(A.isSame(r.value, want).zero, `${f}: ${r.value}`);
        eq(r.check.status, 'proved', `${f}: ${r.check.how}`);
        eq(status(good(A.definiteSteps(f, x, a, b), f)), 'proved', f);
    }
    const cut = at('1/(2 + cos(x))', 0, '2*pi');   // its antiderivative jumps at pi
    check(A.isSame(cut.value, '2*pi/sqrt(3)').zero && cut.check.status !== 'refuted', String(cut.value));
    good(A.definiteSteps('1/(2 + cos(x))', x, 0, '2*pi'), 'a cut');
    good(A.definiteSteps('e^(-x^2)', x, 0, 'oo'), 'the bell curve');
});

test('differential equations by their class', () => {
    const list = [["y' + 2*y = x", 'linear, first'], ["y' = x*y^2", 'separable'], ["y' = y/x + 1", ''], ["y' = y + x*y^3", 'Bernoulli'], ["(2*x*y + 1) + (x^2 + 2*y)*y' = 0", 'exact'], ["y' = (x^2 + y^2)/(x*y)", ''],
        ["y'' + 3*y' + 2*y = x", 'linear, constant'], ["y'' + y = sin(x)", 'linear, constant'], ["y'' - 2*y' + y = 0", 'linear, constant'], ["x^2*y'' + x*y' - y = 0", 'linear, of Cauchy'], ["y'' = y'^2", ''], ["x*y'' + y' = x", '']];
    for (const [text, kind] of list) {
        const e = parse(text, { functions: { y: 'x' } }), r = A.dsolve(e);
        check(r.work && (r.kind || '').startsWith(kind), `${text}: ${r.kind}`);
        good(A.odeSteps(e, undefined, r), text);
    }
    const e = parse("y'' + y = 0", { functions: { y: 'x' } }), r = A.dsolve(e, undefined, { at: { 'y(0)': 1, "y'(0)": 2 } }), steps = good(A.odeSteps(e, undefined, r), 'conditions');
    check(steps.some((s) => /condition/.test(s.why)) && status(steps) === 'proved', 'the conditions are used');
});

test('units and assumptions', () => {
    const s = good(A.conversionSteps('90 km/h', 'm/s'), '90 km/h');
    check(/25/.test(last(s).tex), last(s).tex);
    good(A.conversionSteps('1 atm', 'psi'), 'atm');
    throws(() => A.conversionSteps('1 kg', 'm'), /convert/);
    const a = good(A.assumingSteps('sqrt(x^2)*log(e^x) + abs(x)', { x: 'positive' }), 'assuming');
    check(a.length > 2, 'each part');
    eq(String(A.assuming(parse('abs(x - 1)'), ['x > 2'])), String(parse('x - 1')));
    eq(String(A.assuming(parse('sqrt((x - y)^2)'), 'x < y')), String(parse('y - x')));
});
done('algebra: steps');
