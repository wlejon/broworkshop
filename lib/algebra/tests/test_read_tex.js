// TeX read as mathematics, and back: what toTex writes, parseTeX reads as the same expression.
import { check, done, eq, test, throws } from '/lib/kit/test.js';
import * as A from '/lib/algebra/index.js';

const { parse, parseTeX, texToText, textToTex } = A;

test('what is written is read back', () => {
    for (const s of ['x', '-x', '3/4', '-3/4*x', 'x^2 + 2*x + 1', '(x + 1)/(x - 1)', 'x/(2*y)', '2*3^x', '2^(-x)', 'e^(-x^2/2)', 'sqrt(x + 1)', 'x^(1/3)', 'x^(2/3)', 'x^(-1/2)', 'x^n*y', '(x + y)*(x - y)', '-(x + 1)^3',
        'sin(x)', 'sin(x)^2*cos(x)', 'sin(2*x + 1)', 'log(x)', 'log(x)^3', 'atan(x)/x', 'asin(x) + acos(x)', 'sinh(x)*tanh(x)', 'asinh(x)', 'abs(x - 1)', 'floor(x/2) + ceil(x)', 'erf(x)', 'gamma(x)', 'gamma(x)^2', 'gamma(n + 1)',
        'zeta(x)', 'digamma(x)', 'digamma(x)^2', 'lambertW(x)', 'Li2(x)', 'binomial(n, k)', 'pi*x/6', 'oo', '-oo', 'i*x + 1', '(1 + i)/2', 'alpha + beta_1*theta', 'x_1 + x_max', 'mass*c^2', 'conj(x)', 're(x) + im(x)',
        'x = y', 'x != 0', 'x < 1', 'x <= y + 1', 'max(x, y)', 'min(x, 2)', 'f(x) + g(x, y)', 'foo(x)',
        'integral(e^(-x^2)*log(x + sin(x)), x)', 'integral(1/(1 + sin(x)^5), x, 0, 1)', 'sum(1/k^3, k, 1, n)', 'product(k + 1/k^2, k, 1, n)', 'limit(f(x)/x, x, 0)', 'piecewise(x, x < 0, x^2)']) {
        const e = parse(s), tex = e.toTex();
        let back;
        try { back = parseTeX(tex); } catch (error) { check(false, `${s} as ${tex}: ${error.message}`); }
        check(back === e, `${s} as ${tex} came back as ${back}`);
    }
    const y = parse("y'' + 2*y' + y = x", { functions: { y: 'x' } });
    check(parseTeX(y.toTex(), { functions: { y: 'x' } }) === y, y.toTex());
});

test('TeX as people write it', () => {
    const is = (tex, want) => { const e = parseTeX(tex); check(A.isSame(e, want).zero === true || e === parse(want), `${tex}: ${e}`); };
    is('\\frac12 x^23', '3*x^2/2');
    is('2\\sin 2x \\cos x', '2*sin(2*x)*cos(x)');
    is('\\sin^{-1} x', 'asin(x)');
    is('\\log_2 8', '3');
    is('\\sqrt[3]{27}', '3');
    is('30^\\circ', 'pi/6');
    is('\\left[ (a+b)^{2} - a^2 \\right] / b', '2*a + b');
    is('|x - 1| \\cdot 2', '2*abs(x - 1)');
    is('\\frac{d}{dx} \\sin x', 'cos(x)');
    is('m_{\\mathrm{eff}} \\times 2', '2*m_eff');
    check(/^integral\(.*, x\)$/.test(texToText('\\int \\frac{dx}{1 + x^2}')), 'a differential above the line');
    check(/^integral\(.*, x, 0, oo\)$/.test(texToText('\\int_0^\\infty e^{-x}\\,\\mathrm{d}x')), texToText('\\int_0^\\infty e^{-x}\\,\\mathrm{d}x'));
    check(/, x, 0, -1\)$/.test(texToText('\\lim_{x \\to 0^-} \\frac{1}{x}')), 'a side');
});

test('what cannot be read says where', () => {
    const at = (tex) => { try { parseTeX(tex); } catch (error) { return [error instanceof A.ParseError, error.column]; } return null; };
    eq(at('x + \\pm y'), [true, 5]);
    eq(at('\\frac{1}'), [true, 9]);
    eq(at('\\int x'), [true, 1]);
    throws(() => parseTeX('a = b = c'), /one relation/);
});

test('text as it was typed', () => {
    eq([textToTex('1/2 + 1/3'), textToTex('theta_0'), textToTex('sin(x)^2'), textToTex('f s/(s - f)')], ['\\frac{1}{2} + \\frac{1}{3}', '\\theta_{0}', '\\sin^{2}\\left(x\\right)', '\\frac{f s}{s - f}']);
    for (const s of ['1/2 + 1/3', '2 (x + 1)^2 - x/y', 'sin(x)^2 + cos x', 'p/(1 - p) * s/(1 - c)', 'x^-2', '-(a + b) c', 'sqrt(2 l/g)', 'n!/k!', 'sum(k^2, k, 1, n)', 'a <= b']) check(parseTeX(textToTex(s)) === parse(s), `${s}: ${textToTex(s)}`);
    eq([textToTex('2^(-12 n)'), textToTex('-3 x y'), textToTex('a - -3 x'), textToTex('(-2)^n'), textToTex('a*-b')], ['2^{-12 n}', '-3 x y', 'a - \\left(-3 x\\right)', '\\left(-2\\right)^{n}', 'a \\left(-b\\right)'], 'a minus is bracketed only where it has to be');
    for (const s of ['(1 + r)^(-12 n)', '-3 x + -2 y z', 'a - -3 x', '-(a + b) c - 1', '(-2)^2 x', 'a*-b']) check(parseTeX(textToTex(s)) === parse(s), `${s}: ${textToTex(s)}`);
    check(/\\text/.test(textToTex('1 + ')), 'what is half typed is shown as it is');
});
done('algebra: TeX read');
