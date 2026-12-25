// TeX mathematics to MathML: structures, macros, tables, space, errors, and that bro lays it out.
import { check, done, eq, test, throws } from '/lib/kit/test.js';
import { TexError, macrosFrom, parse, texToMathML, toMathML } from '/lib/algebra/index.js';

const ml = (s, o) => texToMathML(s, o).mathml.replace(/^<math[^>]*>|<\/math>$/g, '');
const caught = (f) => { try { f(); } catch (error) { return error; } throw new Error('did not throw'); };
const holds = (s, ...parts) => { const m = ml(s); for (const p of parts) check(m.includes(p), `${s}: ${p} in ${m}`); };

test('atoms', () => {
    eq(ml('x'), '<mi>x</mi>');
    eq(ml('3.14'), '<mn>3.14</mn>');
    eq(ml('\\Gamma'), '<mi mathvariant="normal">Γ</mi>');
    eq(ml('\\mathbb{R}'), '<mi>ℝ</mi>');
    eq(ml('\\mathbf{x}'), '<mi>𝐱</mi>');
    eq(ml('\\mathrm{kg}'), '<mi>kg</mi>');
    eq(ml('\\text{if } x'), '<mrow><mtext>if\u00a0</mtext><mi>x</mi></mrow>');
});

test('structures', () => {
    eq(ml('\\frac12'), '<mfrac><mn>1</mn><mn>2</mn></mfrac>');
    eq(ml('x^12'), '<mrow><msup><mi>x</mi><mn>1</mn></msup><mn>2</mn></mrow>');
    eq(ml('a_i^2'), '<msubsup><mi>a</mi><mi>i</mi><mn>2</mn></msubsup>');
    holds('\\sqrt[3]{x}', '<mroot><mi>x</mi><mn>3</mn></mroot>');
    holds("f''", '<msup><mi>f</mi>', '″');
    holds('{n \\choose k}', 'linethickness="0"');
    holds('\\overbrace{a+b}^{n}', '⏞', '<mover>');
    holds('\\xrightarrow[a]{b}', '<munderover>', '→');
    holds('\\left(\\frac{a}{b}\\middle|c\\right]', 'stretchy="true"', '<mo', ']</mo>');
    holds('\\bigl( x \\bigr)', 'minsize="1.2em"');
    holds('\\widehat{abc}', 'accent="true"');
    holds('\\not=', '≠');
    holds('\\textcolor{red}{x}', 'mathcolor="red"');
    holds('{\\color[HTML]{00FF7F} x}', 'mathcolor="#00FF7F"');
    check(texToMathML('\\sum_{i=1}^n i', { display: true }).mathml.includes('<munderover>'), 'limits below in display');
    check(texToMathML('\\sum_{i=1}^n i').mathml.includes('<msubsup>'), 'and beside in text');
    check(texToMathML('$$x$$').mathml.startsWith('<math display="block">'), 'display from $$');
});

test('space', () => {
    holds('a+b', '<mo lspace="0.2222em" rspace="0.2222em">+</mo>');
    holds('a=b', '<mo lspace="0.2778em" rspace="0.2778em">=</mo>');
    holds('-b', '<mo lspace="0" rspace="0">−</mo>');
    holds('x^{a+b}', '<mo lspace="0" rspace="0">+</mo>');
    holds('\\sin x', '<mspace width="0.1667em"></mspace>');
    holds('f(x)', '<mo lspace="0" rspace="0" stretchy="false">(</mo>');
});

test('macros', () => {
    const r = texToMathML('\\newcommand{\\norm}[2][2]{\\lVert #2\\rVert_{#1}} \\norm{x} + \\norm[p]{y}');
    check(r.ok && r.mathml.includes('<mn>2</mn>') && r.mathml.includes('<mi>p</mi>'), r.mathml);
    holds('\\def\\pair(#1,#2){\\langle #1 \\mid #2\\rangle}\\pair(a,b)', '⟨', '∣', '<mi>b</mi>');
    holds('\\DeclareMathOperator{\\tr}{tr}\\tr A', '<mi>tr</mi>');
    holds('\\let\\old\\vec\\renewcommand{\\vec}[1]{\\old{\\mathbf{#1}}}\\vec{x}', '𝐱', '→');
    check(texToMathML('\\R', { macros: { R: '\\mathbb{R}' } }).mathml.includes('ℝ'), 'given');
    const kept = macrosFrom({});
    texToMathML('\\newcommand{\\half}{\\frac12}', { macros: kept });
    check(texToMathML('\\half', { macros: kept }).ok, 'kept from one text to the next');
    const e = caught(() => texToMathML('\\newcommand{\\a}{\\a}\\a'));
    check(e instanceof TexError && /for ever/.test(e.message), e.message);
});

test('tables', () => {
    const count = (s, tag) => ml(s).split(`<${tag}`).length - 1;
    eq([count('\\begin{pmatrix}1&2\\\\3&4\\end{pmatrix}', 'mtr'), count('\\begin{pmatrix}1&2\\\\3&4\\end{pmatrix}', 'mtd')], [2, 4]);
    holds('\\begin{cases}x & x>0\\\\ 0 & \\text{otherwise}\\end{cases}', '>{</mo>', 'text-align:left');
    holds('\\begin{aligned}a&=b+c\\\\&=d\\end{aligned}', 'text-align:right', 'text-align:left', '<mo lspace="0.2778em"');
    holds('\\begin{array}{c|r}1&2\\\\\\hline 3&4\\end{array}', 'border-left', 'border-top');
    holds('\\begin{align}a&=b\\tag{1}\\\\c&=d\\notag\\end{align}', '<mtext>1</mtext>');
    holds('\\sum_{\\substack{i<n\\\\j<m}}', '<mtable');
});

test('errors say where', () => {
    const at = (s) => { const e = caught(() => texToMathML(s)); return [e.name, e.from, e.to]; };
    eq(at('a + \\foo b'), ['TexError', 4, 8]);
    eq(at('\\frac{1}'), ['TexError', 7, 8]);
    eq(at('x^2^3'), ['TexError', 3, 4]);
    eq(at('{a'), ['TexError', 0, 1]);
    eq(at('a}'), ['TexError', 1, 2]);
    eq(at('\\left( x'), ['TexError', 0, 5]);
    eq(at('$\\foo$'), ['TexError', 1, 5]);
    throws(() => texToMathML('\\begin{matrix}1\\end{pmatrix}'));
    const e = caught(() => texToMathML('a\n+ \\foo'));
    eq([e.line, e.column], [2, 3]);
    const r = texToMathML('a + \\foo + b', { recover: true });
    check(!r.ok && r.errors.length === 1 && r.mathml.includes('<merror') && r.mathml.includes('<mi>b</mi>'), 'the rest is read');
});

test('expressions, laid out', () => {
    const m = toMathML(parse('sqrt(x^2 + 1)/(2*x) + integral(e^(-t^2), t, 0, x)'), { display: true });
    check(m.includes('<msqrt>') && m.includes('∫'), m);
    const box = document.createElement('div');
    box.style.cssText = 'position:absolute;font-size:20px';
    document.body.appendChild(box);
    const size = (s) => { box.innerHTML = texToMathML(s, { display: true }).mathml; return box.getBoundingClientRect(); };
    const one = size('x'), tall = size('\\begin{pmatrix}1&2\\\\3&4\\\\5&6\\end{pmatrix}'), wide = size('x \\qquad x');
    check(tall.height > 2 * one.height, `a matrix of three rows is tall: ${tall.height} beside ${one.height}`);
    check(wide.width > one.width * 2 + 35, `\\qquad is two em: ${wide.width}`);
    box.remove();
});
done('algebra: TeX');
