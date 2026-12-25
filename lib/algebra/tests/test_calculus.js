// Derivatives, integrals, limits, series, sums, equations and differential equations.
import { check, done, eq, near, test, throws } from '/lib/kit/test.js';
import * as A from '/lib/algebra/index.js';

const { parse, num, INF } = A;
const same = (a, b) => A.isSame(a, b).zero === true, text = String;
const good = (r) => r.check.status === 'proved' || r.check.status === 'sampled';
const [x, k, n] = A.symbols('x k n'), p = A.sym('p', { positive: true });

test('derivatives', () => {
    check(same(A.diff('x^x', x), 'x^x*(log(x) + 1)'), 'x^x');
    check(same(A.diff('atan(x)', x), '1/(1 + x^2)'), 'atan');
    check(same(A.diff('integral(e^(-t^2), t, 0, x)', x), 'e^(-x^2)'), 'an integral by its end');
});

test('integrals of quotients of polynomials', () => {
    for (const f of ['1/(x^3 + 1)', '(x^3 + 2)/(x^2 - 1)^2', '1/(x^4 + 1)', 'x^2/(x^2 + x + 1)^2', '1/(x^5 - x - 1)', '1/(x^2 - 2)', '(2*x + 1)/(x^2 + x + 7)', '1/(x^2 + a^2)']) {
        const r = A.integrate(f, x);
        check(r.found && good(r), `${f}: ${r.value} (${r.check.status}: ${r.check.how})`);
    }
});

test('other integrals', () => {
    for (const f of ['x*e^x', 'x^2*sin(x)', 'log(x)', 'x*log(x)^2', 'e^x*cos(x)', '1/(1 + e^x)', 'tan(x)', '1/sin(x)', 'sin(x)^2*cos(x)^3', 'sqrt(1 - x^2)', '1/sqrt(x^2 + 1)', 'x/sqrt(x + 1)', 'atan(x)',
        'x*e^(-x^2)', 'e^(-x^2)', 'x^2*e^(-x^2)', 'e^x/x', 'sin(x)/x', '1/log(x)', 'log(x)/(x + 1)', '1/(2 + cos(x))', 'cos(log(x))', 'asin(x)', 'x^3*sqrt(x^2 + 1)', '1/(x*log(x))']) {
        const r = A.integrate(f, x);
        check(r.found && good(r), `${f}: ${r.value} (${r.check.status}: ${r.check.how})`);
    }
    const none = A.integrate('e^(x^3)*log(x + sin(x))', x);
    eq([none.found, none.check.status], [false, 'unchecked']);
});

test('definite integrals', () => {
    const is = (f, a, b, want) => { const r = A.integrate(f, x, a, b); check(r.found && good(r) && same(r.value, want), `${f}: ${r.value} (${r.check.status}: ${r.check.how})`); };
    is('x^2', 0, 1, '1/3');
    is('e^(-x^2)', num(0), INF, 'sqrt(pi)/2');
    is('1/(1 + x^2)', A.neg(INF), INF, 'pi');
    is('1/(2 + cos(x))', 0, '2*pi', '2*pi/sqrt(3)');
    is('log(x)', 0, 1, '-1');
    const hard = A.integrate('e^(sin(x))', x, 0, 1);
    eq(hard.found, false);
    near(hard.numeric, 1.6318696084180515, 1e-9);
    check(!good(A.integrate('1/x^2', x, -1, 1)), 'one through a pole is not said to hold');
});

test('limits', () => {
    const is = (e, a, want, side) => { const r = A.limit(e, x, a, side); check(r.value !== null && same(r.value, want), `${e} at ${a}: ${r.value} ${r.why || ''}`); };
    is('sin(x)/x', 0, 1);
    is('(1 + 1/x)^x', INF, 'e');
    is('(1 - cos(x))/x^2', 0, '1/2');
    is('x*log(x)', 0, 0, '+');
    is('sqrt(x^2 + x) - x', INF, '1/2');
    is('sin(x)/x', INF, 0);
    is('(e^(x + e^(-x)) - e^x)', INF, 1);
    is('x^(1/x)', INF, 1);
    is('atan(x)', INF, 'pi/2');
    check(A.limit('e^x/x^100', x, INF).value === INF, 'e^x wins');
    const s = A.limit('abs(x)/x', x, 0);
    eq([s.value, text(s.left), text(s.right)], [null, '-1', '1']);
    eq(A.limit('sin(x)', x, INF).value, null);
});

test('series', () => {
    const s = A.series('e^x*cos(x)', x, 0, 5);
    check(same(s.value, '1 + x - x^3/3 - x^4/6') && good(s), `${s.value} ${s.check.how}`);
    const g = A.series('gamma(x)', x, 0, 1);
    check(same(g.value, '1/x - EulerGamma'), text(g.value));
    check(same(A.series('tan(x)', x, 0, 6).value, 'x + x^3/3 + 2*x^5/15'), 'tan');
    check(same(A.series('1/sin(x)', x, 0, 4).value, '1/x + x/6 + 7*x^3/360'), '1/sin');
    check(good(A.series('sqrt(x + x^2)', x, 0, 4)), 'broken powers');
});

test('sums', () => {
    const is = (f, a, b, want) => { const r = A.sum(f, k, a, b); check(r.found && good(r) && same(r.value, want), `${f}: ${r.value} (${r.check.status}: ${r.check.how})`); };
    is('k^2', 1, n, 'n*(n + 1)*(2*n + 1)/6');
    is('k*2^k', 0, n, '(n - 1)*2^(n + 1) + 2');
    is('1/(k*(k + 1))', 1, n, 'n/(n + 1)');
    is('1/k^2', 1, INF, 'pi^2/6');
    is('1/factorial(k)', 0, INF, 'e');
    is('(-1)^k/(k + 1)', 0, INF, 'log(2)');
    is('p^k/factorial(k)', 0, INF, 'e^p');
    eq(A.sum('1/k', k, 1, n).found, false);
    check(same(A.product('k/(k + 1)', k, 1, n).value, '1/(n + 1)'), 'a product');
});

test('equations', () => {
    const roots = (e, o) => A.solve(e, x, o), has = (r, v) => r.value.some((s) => same(s, v));
    const q = roots('x^2 - 5*x + 6 = 0');
    check(q.complete && q.value.length === 2 && has(q, 2) && has(q, 3) && q.check.status === 'proved', 'a quadratic');
    check(roots('x^5 - x - 1 = 0').value.length === 5, 'five roots');
    check(has(roots('a*x + b = 0'), '-b/a'), 'symbols');
    const e = roots('sqrt(x + 1) = x - 1');
    check(e.value.length === 1 && has(e, 3), `an extra root is dropped: ${e.value}`);
    check(has(roots('e^(2*x) - 3*e^x + 2 = 0', { domain: 'real' }), 'log(2)'), 'in e^x');
    check(has(roots('x*e^x = 1'), 'lambertW(1)'), "Lambert's W");
    const s = roots('sin(x) = 1/2');
    check(s.integer && s.value.length === 2 && s.check.status !== 'refuted', `every whole number: ${s.value}`);
    check(has(roots('log(x) + log(x + 1) = log(2)', { domain: 'real' }), 1), 'logarithms');
    const r = roots('abs(x - 1) = 2', { domain: 'real' });
    check(r.value.length === 2 && has(r, 3) && has(r, -1), 'absolute value');
});

test('systems, inequalities, numbers', () => {
    const [y] = A.symbols('y'), s = A.solveSystem(['x^2 + y^2 = 25', 'x + y = 7'], [x, y]);
    eq([s.check.status, s.value.map((m) => `${m.get(x)},${m.get(y)}`).sort()], ['proved', ['3,4', '4,3']]);
    eq(A.solveSystem(['x + y = 1', 'x + y = 2'], [x, y]).value.length, 0);
    const l = A.solveSystem(['x + y = 3'], [x, y]);
    check(l.free.length === 1 && l.check.status === 'proved', 'a line of solutions');
    eq(A.solveInequality('x^2 < 4', x).text, '(-2, 2)');
    eq(A.solveInequality('(x - 1)/(x + 2) >= 0', x).text, '(-oo, -2) or [1, oo)');
    eq(A.solveInequality('abs(x) > 1', x).text, '(-oo, -1) or (1, oo)');
    const v = A.nsolve('cos(x) = x', x, -10, 10);
    eq([v.value.length, v.complete, v.check.status], [1, true, 'proved']);
    near(v.value[0].value, 0.7390851332151607, 1e-14);
    eq(A.nsolve('sin(x)', x, 1, 10).value.length, 3);
    const i = A.solveIntegers(['x^2 + y^2 = 25', 'x < y'], { x: [1, 10], y: [1, 10] });
    eq([i.check.status, i.value && `${i.value.x},${i.value.y}`], ['proved', '3,4']);
    eq(A.polyRoots('x^4 - 1', x, 5).length, 4);
});

test('differential equations', () => {
    const ode = (s, at) => A.dsolve(parse(s, { functions: { y: 'x' } }), undefined, { at });
    for (const s of ["y' = y", "y' + 2*y = x", "y' = x*y^2", "y' = (x + y)/x", "y'' + y = 0", "y'' - 3*y' + 2*y = e^x", "x^2*y'' + x*y' - y = 0", "y' + y = y^2", "y''' = y", "y'' + 2*y' + y = sin(x)", "2*x*y + (x^2 + 1)*y' = 0"]) {
        const r = ode(s);
        check((r.value || r.implicit) && good(r), `${s}: ${r.value || r.implicit} [${r.kind}] (${r.check.status}: ${r.check.how})`);
    }
    const r = ode("y'' + y = 0", { 'y(0)': 1, "y'(0)": 0 });
    check(r.value && same(r.value, 'cos(x)') && good(r), text(r.value));
    const d = ode("y' = -2*y", { 'y(0)': 'a' });
    check(same(d.value, 'a*e^(-2*x)'), text(d.value));
    const s = A.dsolveSystem([[0, 1], [-1, 0]], x, { start: [0, 1] });
    check(good(s) && same(s.value[0], 'sin(x)'), text(s.value));
    throws(() => A.dsolve(parse('x^2 = 1')));
});

test('assumptions', () => {
    check(A.log(p.pow(2)) === A.log(p).mul(2), 'the logarithm of a power');
    check(A.assuming(parse('sqrt(x^2)'), { x: 'positive' }) === x, 'assuming');
    throws(() => A.sym('q', { purple: true }));
});
done('algebra: calculus');
