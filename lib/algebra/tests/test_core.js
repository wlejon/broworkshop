// Numbers, expressions, polynomials, matrices, units and compiled functions.
import { check, done, eq, near, test, throws } from '/lib/kit/test.js';
import * as A from '/lib/algebra/index.js';

const { parse, normal, factor, simplify, num, PI } = A;
const text = (e) => String(e), same = (a, b) => A.isSame(a, b).zero === true;
const caught = (f) => { try { f(); } catch (error) { return error; } throw new Error('did not throw'); };
const [x, y, a] = A.symbols('x y a');

test('exact numbers', () => {
    eq(text(num('1/3').add('1/6')), '1/2');
    eq(A.Q.from(0.1).toString(), '1/10');
    eq(A.factorInt(600851475143n).map(([p, k]) => `${p}^${k}`), ['71^1', '839^1', '1471^1', '6857^1']);
    check(A.isPrime((1n << 89n) - 1n), 'a Mersenne prime');
    eq(A.modpow(3n, 200n, 1000007n) === (3n ** 200n) % 1000007n, true);
    eq(text(A.sqrt(72)), text(A.sqrt(2).mul(6)));
    eq(text(parse('sqrt(2)*sqrt(3) - sqrt(6)')), '0');
    eq(text(parse('(-8)^(1/3)').pow(3)), '-8');
});

test('numbers to many places', () => {
    eq(A.N(PI, 50).text, '3.1415926535897932384626433832795028841971693993751');
    eq(A.N('e', 30).text, '2.71828182845904523536028747135');
    eq(A.N('EulerGamma', 20).text, '0.57721566490153286061');
    eq(A.N('sqrt(2)', 30).text, '1.41421356237309504880168872421');
    near(A.N('gamma(1/3)').value, 2.678938534707747, 1e-13);
    near(A.N('zeta(3)').value, 1.2020569031595942, 1e-13);
    near(A.N('erf(1/2)').value, 0.5204998778130465, 1e-13);
    near(A.N('Li2(1/3)').value, 0.3662132299770635, 1e-13);
    near(A.N('lambertW(1)').value, 0.5671432904097838, 1e-13);
    near(A.N('digamma(1/3)').value, -3.1320337800208065, 1e-12);
    eq(A.N('exp(pi*sqrt(163))', 30).text, '262537412640768743.999999999999');
    eq(A.N('(1 + 2*i)^2', 5).text, '-3.0000 + 4.0000*i');
});

test('one form for one expression', () => {
    check(parse('x + y') === parse('y + x'), 'sums');
    check(parse('x*x^2') === parse('x^3'), 'powers');
    check(parse('2*(x + y) - 2*x') === parse('2*y'), 'multiples');
    eq(text(parse('sin(pi/6) + cos(pi/3)')), '1');
    eq(text(parse('exp(i*pi)')), '-1');
    eq(text(parse('log(8)/log(2)')), '3');
    const p = A.sym('p', { positive: true });
    check(A.sqrt(p.pow(2)) === p, 'the root of a square of a positive number');
    check(A.sqrt(x.pow(2)) !== x, 'not of any number');
});

test('text is read, and written so that it is read back', () => {
    for (const s of ['2x^2 + 3x*y - 1/2', 'sin(x)^2/(1 + cos(x))', '-x^(-2)', 'e^(-x^2/2)', '(-1)^(1/3)', 'a*sqrt(x)/(3*y)', 'abs(x - 1) <= 2', 'x^(y + 1)'])
        check(parse(text(parse(s))) === parse(s), `${s} -> ${text(parse(s))}`);
    const e = caught(() => parse('1 + * 2'));
    eq([e.name, e.at, e.column], ['ParseError', 4, 5]);
    throws(() => parse('(x + 1'));
    throws(() => parse('sin(x, y)'));
    check(parse('x^2').toTex() === 'x^{2}', 'TeX');
});

test('polynomials', () => {
    check(normal(parse('(x^2 - 1)/(x - 1)')) === parse('x + 1'), 'cancelled');
    const f = A.factorList(parse('x^8 - 1'));
    eq([f.complete, f.factors.length], [true, 4]);
    check(A.expand(factor(parse('x^4 + 4*y^4'))) === parse('x^4 + 4*y^4'), 'two variables');
    eq(A.factorList(parse('x^4 + 4*y^4')).factors.length, 2);
    eq(A.factorList(parse('x^5 - x - 1')).factors.length, 1);
    check(same(A.gcd(parse('x^3 - y^3'), parse('x^2 - y^2')), parse('x - y')) || same(A.gcd(parse('x^3 - y^3'), parse('x^2 - y^2')), parse('y - x')), 'gcd');
    check(same(A.resultant('x^2 + y^2 - 1', 'x - y', x), parse('2*y^2 - 1')), 'resultant');
    check(same(A.discriminant('a*x^2 + x + y', x), parse('1 - 4*a*y')), 'discriminant');
    check(normal(parse('1/(1 + sqrt(2)) + 1')) === A.sqrt(2), 'roots leave the denominator');
    const g = A.groebner(['x^2 + y^2 - 1', 'x - y'], [x, y]);
    eq([g.check.status, g.value.length], ['proved', 2]);
    eq(text(g.reduce('2*y^2 - 1')), '0');
    check(same(A.apart(parse('1/(x^2 - 1)'), x), parse('1/(2*(x - 1)) - 1/(2*(x + 1))')), 'partial fractions');
});

test('algebraic numbers', () => {
    check(A.isAlgebraicZero(parse('sqrt(5 + 2*sqrt(6)) - sqrt(2) - sqrt(3)')) === true, 'nested roots');
    check(A.isAlgebraicZero(parse('sqrt(5 + 2*sqrt(6)) - sqrt(2) - sqrt(3) + 1/10^30')) === false, 'nearly');
    check(same(A.minimalPolynomial('sqrt(2) + sqrt(3)', x), parse('x^4 - 10*x^2 + 1')), 'minimal polynomial');
    const r = A.rootOf('x^5 - x - 1', x, 0);
    near(A.toNumber(r), 1.1673039782614187, 1e-14);
    check(same(r.pow(5).sub(r), num(1)), 'a root of its polynomial');
});

test('whether two things are the same', () => {
    eq(A.isSame('sin(x)^2 + cos(x)^2', 1).sure, true);
    eq(A.isSame('sin(2*x)', '2*sin(x)*cos(x)').sure, true);
    eq(A.isSame('(x + 1)^2', 'x^2 + 1').zero, false);
    check(simplify('sin(x)^2 + cos(x)^2 + 1') === num(2), 'simplified');
    check(simplify('(x^2 + 2*x + 1)/(x + 1)') === parse('x + 1'), 'simplified fraction');
});

test('matrices', () => {
    const m = A.matrix([[2, 1], [1, 'a']]);
    check(same(m.det(), parse('2*a - 1')), 'determinant');
    const inv = m.inverse();
    eq([inv.check.status, inv.conditions.map(text)], ['proved', ['2*a - 1']]);
    const e = A.matrix([[2, 0, 0], [0, 3, 4], [0, 4, 9]]).eigen();
    eq([e.check.status, e.diagonalizable, e.value.map((v) => text(v.value)).sort()], ['proved', true, ['1', '11', '2']]);
    eq(A.matrix([[1, 2], [2, 4]]).solve([1, 3]).value, null);
    const s = A.matrix([[1, 2, 3], [4, 5, 6]]).solve([6, 15]);
    eq([s.check.status, s.nullspace.length], ['proved', 1]);
    eq(A.matrix([[0, 1], [2, 3]]).lu().check.status, 'proved');
    eq(A.matrix([[1, 1], [0, 1], [1, 0]]).qr().check.status, 'proved');
    const t = A.sym('t'), r = A.matrix([[0, 1], [-1, 0]]).exp(t);
    check(r.check.status !== 'refuted' && same(r.value.at(0, 1), A.sin(t)), `a rotation: ${r.value}`);
});

test('units', () => {
    eq(text(A.quantity('36 km/h').to('m/s')), '10 m/s');
    near(A.quantity('1 mi').toNumber('km'), 1.609344, 1e-15);
    near(A.quantity('180 deg').toNumber('rad'), Math.PI, 1e-15);
    eq(text(A.quantity('2 N').mul('3 m').to('J')), '6 J');
    throws(() => A.quantity('1 m').add('1 s'));
    eq(text(A.temperature(20, 'degC', 'degF')), '68');
    eq(A.dimensionOf('v^2/(2*g)', { v: 'm/s', g: 'm/s^2' }), 'm');
    throws(() => A.dimensionOf('v + g', { v: 'm/s', g: 'm/s^2' }));
    eq(A.dimensionless({ T: 's', l: 'm', g: 'm/s^2' }).length, 1);
    throws(() => A.quantity('3 blorp'));
});

test('compiled', () => {
    const f = A.compile('exp(-(x - a)^2)*(x - a)^2 + sqrt(x^2 + 1)', [x, a]);
    near(f(1.5, 0.5), Math.exp(-1) + Math.sqrt(3.25), 1e-14);
    eq(f.check.status, 'sampled');
    const g = A.compile([parse('x*y'), parse('x/y')], [x, y]);
    eq([...g(6, 3)], [18, 2]);
    near(A.compile('piecewise(x, x > 0, -x) + gamma(x + 1)', [x])(4), 28, 1e-10);
    for (const s of ['x^2*y - 3*x/y + sqrt(2)', 'exp(-x)*sin(y) + abs(x - y)', '(x + y)^(1/2) + x^(-3/2)', 'atan2(y, x) + log(x*y)', 'piecewise(x, x > y, -y) + cbrt(x)']) near(A.closureOf(s, [x, y])(1.7, 2.3), A.compile(s, [x, y])(1.7, 2.3), 1e-12, s);
    const k = A.compileKernel('sin(x)*y + y^3', [x, y]);
    eq(k.check.status, 'sampled');
    near(k.run([1], [2])[0], Math.sin(1) * 2 + 8, 1e-5);
    throws(() => A.kernelSource('zeta(x)', [x]));
});
done('algebra: core');
