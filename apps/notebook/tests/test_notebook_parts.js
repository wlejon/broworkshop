// The parts without the page: the file format, names, the graph, mathematics, code, data.
import { check, eq, near, throws, test, done, waitFor } from '/lib/kit/test.js';
import { makeCell, onStep, readNotebook, readSliders, setSlider, titleOf, writeNotebook } from '/app/cells.js';
import { settled } from '/app/geometry.js';
import { Notebook } from '/app/graph.js';
import { fromIpynb, toIpynb } from '/app/ipynb.js';
import { forScript, runMath } from '/app/maths.js';
import { namesIn, withoutImports } from '/app/names.js';
import { numberText, valueText, wordsOf } from '/app/pieces.js';
import { makeRunners } from '/app/runners.js';
import { readProse } from '/app/script.js';
import { Sound, sound } from '/app/sound.js';
import { texToText, textToTex } from '/lib/algebra/index.js';

const settle = (promise, what) => { let state = 0, error = null, value; promise.then((v) => { value = v; state = 1; }, (e) => { error = e; state = 2; }); waitFor(() => state, what); if (error) throw error; return value; };
const book = (...cells) => { const nb = new Notebook(makeRunners(), { cells: cells.map(([kind, source, name]) => makeCell(kind, source, { name })) }); settle(nb.run(), 'the notebook'); return nb; };
const state = (nb, i) => nb.of(nb.cells[i]).state, why = (nb, i) => nb.of(nb.cells[i]).why, out = (nb, i) => nb.of(nb.cells[i]).outputs;
const words = (nb, i) => out(nb, i).map(wordsOf).join('\n');
const lines = (source, scope = []) => runMath(source, new Map(scope)).items;
const texts = (source, scope) => lines(source, scope).map((l) => l.text);

test('the file reads back as it was', () => {
    const text = '---\ntitle: A title\n---\n\n# One\n\nWords with `code`.\n\n```js\nnot a cell\n```\n\n```math {}\nx := 1\n```\n\n```data {#t}\na,b\n1,2\n```\n\n```js {.folded}\n1 + 1\n```\n';
    const nb = readNotebook(text);
    eq(nb.cells.map((c) => c.kind), ['prose', 'math', 'data', 'js']);
    eq([nb.cells[2].name, nb.cells[3].folded, nb.about.title, nb.problems.length], ['t', true, 'A title', 0]);
    eq(writeNotebook(nb), text);
    eq(titleOf({ about: {}, cells: nb.cells }), 'One');
    const odd = [makeCell('prose', 'one'), makeCell('prose', 'two'), makeCell('js', 'x = `\n```\n`'), makeCell('prose', '```js {}\nlooks like a cell\n```'), makeCell('prose', ''), makeCell('prose', '---\nx'), makeCell('math', '')];
    const back = readNotebook(writeNotebook({ about: {}, cells: odd }));
    eq(back.cells.map((c) => [c.kind, c.source]), odd.map((c) => [c.kind, c.source]));
    eq(readNotebook('```js {}\n1').problems.length, 1);
});

test('sliders', () => {
    const source = 'a = 60 from 5 to 175 step 5 unit ° -- how far\np = 0.01 from 0.0001 to 0.5 log\non = yes -- with air\nsky = calm of calm, storm';
    eq(readSliders(source).map((s) => [s.name, s.type, s.value]), [['a', 'range', 60], ['p', 'range', 0.01], ['on', 'switch', true], ['sky', 'choice', 'calm']]);
    const [a, p] = readSliders(source);
    eq([onStep(a, 62), onStep(a, 999), onStep(p, 0.0123456)], [60, 175, 0.0123]);
    eq(setSlider(source, 'a', 65), source.replace('60', '65'));
    eq(setSlider(setSlider(source, 'on', false), 'sky', 'storm').split('\n').slice(2), ['on = no -- with air', 'sky = storm of calm, storm']);
    throws(() => readSliders('a = 3'), /range/);
});

test('names of code', () => {
    const of = (code) => { const n = namesIn(code); return [n.defines.sort(), n.uses.sort()]; };
    eq(of('const a = b + 1; let { c, d: [e], ...f } = g;'), [['a', 'c', 'e', 'f'], ['b', 'g']]);
    eq(of('function f(x, y = z) { const q = x; return q + w; }'), [['f'], ['w', 'z']]);
    eq(of('rows.map((r) => ({ x: r.a, y: k }))'), [[], ['k', 'rows']]);
    eq(of('for (const x of xs) { total += x; }'), [[], ['total', 'xs']]);
    eq(of('`${name} and ${`${deep}`}` + /not[/]one/.test(s)'), [[], ['deep', 'name', 's']]);
    eq(of('class A extends B { #p = q; m(x) { return x + r; } }'), [['A'], ['B', 'q', 'r']]);
    eq(of('const o = { get size() { return n; }, m(v) { return v; }, short };'), [['o'], ['n', 'short']]);
    eq(namesIn('x = 3; y++').sets.sort(), ['x', 'y']);
    const last = (code) => { const { last: l } = namesIn(code); return l && l.value ? code.slice(l.from, l.end) : null; };
    eq([last('const a = 1\na * 2'), last('a;\n  b\n  .c() // end'), last('const a = 1'), last('return a;'), last('if (a) { b }'), last('')], ['a * 2', 'b\n  .c()', null, 'a', null, null]);
    eq(withoutImports("import { a as b } from '/lib/x.js';\nb()"), "const { a: b } = await use('/lib/x.js');\nb()");
});

test('only what is stale runs again', () => {
    const nb = book(['slider', 'a = 2 from 0 to 10 step 1'], ['js', 'const b = a * 3;'], ['js', 'const big = b > 5;'], ['js', 'big ? "yes" : "no"'], ['js', '"apart"']);
    eq(words(nb, 3), 'yes');
    eq(nb.runs, 5);
    settle(nb.edit(nb.cells[0], { source: 'a = 3 from 0 to 10 step 1' }), 'a change');
    eq(nb.runs, 8, 'the slider and the two after it: big stayed true, so nothing goes on from it');
    settle(nb.edit(nb.cells[0], { source: 'a = 1 from 0 to 10 step 1' }), 'a change that goes through');
    eq([words(nb, 3), nb.runs], ['no', 12]);
});

test('order is by need, circles and doubles are refused', () => {
    const nb = book(['js', 'up + 1'], ['js', 'const up = 41;']);
    eq(words(nb, 0), '42');
    const ring = book(['js', 'const a = b;'], ['js', 'const b = c;'], ['js', 'const c = a;'], ['js', 'a'], ['js', '7']);
    eq([0, 1, 2, 3, 4].map((i) => state(ring, i)), ['error', 'error', 'error', 'waiting', 'done']);
    check(/circle/.test(why(ring, 0)) && /needs b, b needs c, c needs a|needs b/.test(why(ring, 0)), why(ring, 0));
    settle(ring.edit(ring.cells[2], { source: 'const c = 5;' }), 'the circle opened');
    eq([words(ring, 3), state(ring, 0)], ['a = 5', 'done']);
    const twice = book(['js', 'const x = 1;'], ['js', 'const x = 2;'], ['js', 'x']);
    eq([state(twice, 1), words(twice, 2)], ['error', 'x = 1']);
    settle(twice.remove(twice.cells[0]), 'the first gone');
    eq(words(twice, 1), 'x = 2');
    check(/belongs to another/.test(why(book(['js', 'let n = 1;'], ['js', 'n = 2;']), 1)), 'another cell\'s name is not changed');
});

test('an error stays in its cell', () => {
    const nb = book(['js', 'const a = 1;\nmissing();'], ['js', 'a'], ['js', 'print("before"); throw new Error("no")']);
    eq([state(nb, 0), state(nb, 1), why(nb, 1)], ['error', 'waiting', 'waits for a']);
    check(/missing/.test(why(nb, 0)), why(nb, 0));
    eq([why(nb, 2), words(nb, 2)], ['no', 'before']);
    settle(nb.edit(nb.cells[0], { source: 'const a = 1;' }), 'mended');
    eq(words(nb, 1), 'a = 1');
});

test('a cell that is changed while it runs is left', () => {
    let stopped = 0;
    globalThis.notebookStops = () => { stopped++; };
    const nb = new Notebook(makeRunners(), { cells: [makeCell('js', 'onStop(notebookStops); await new Promise(() => {}); const v = 1;'), makeCell('js', 'v')] });
    const all = nb.run();
    waitFor(() => state(nb, 0) === 'running', 'it runs');
    nb.edit(nb.cells[0], { source: 'const v = 2;' });
    settle(all, 'the rest');
    eq([words(nb, 1), stopped], ['v = 2', 1]);
    delete globalThis.notebookStops;
});

test('TeX to text and text to TeX', () => {
    const same = [
        ['\\frac{1}{2} x^2', /^\(\(1\)\/\(2\)\)\*\(x\)\^\(2\)$/], ['\\sqrt{2 \\pi}', /^sqrt\(2\*pi\)$/], ['\\int_0^1 x^2 \\,dx', /^integral\(\(x\)\^\(2\), x, 0, 1\)$/],
        ['\\frac{d}{dx} \\sin x', /^D\(sin\(x\), x, 1\)$/], ['\\lim_{x \\to 0} \\frac{\\sin x}{x}', /^limit\(\(\(sin\(x\)\)\/\(x\)\), x, 0\)$/], ['\\sum_{k=1}^{n} k', /^sum\(k, k, 1, n\)$/],
        ['\\int \\frac{dx}{1 + x^2}', /^integral\(.*, x\)$/], ['m_{eff}', /^m_eff$/], ['\\sin^{-1} x', /^asin\(x\)$/], ['x^23', /^\(x\)\^\(2\)\*3$/],
    ];
    for (const [tex, want] of same) check(want.test(texToText(tex)), `${tex}: ${texToText(tex)}`);
    throws(() => texToText('\\frac{1}'), /missing/);
    throws(() => texToText('a \\pm b'), /pm/);
    eq([textToTex('1/2 + 1/3'), textToTex('theta_0'), textToTex('sin(x)^2'), textToTex('sqrt(l/g)')], ['\\frac{1}{2} + \\frac{1}{3}', '\\theta_{0}', '\\sin^{2}\\left(x\\right)', '\\sqrt{\\frac{l}{g}}']);
    eq([textToTex('2 (x + 1)'), textToTex('-(a + b)'), textToTex('f s/(s - f)')], ['2 \\left(x + 1\\right)', '-\\left(a + b\\right)', '\\frac{f s}{s - f}']);
    check(/\\text/.test(textToTex('1 + ')), 'what is half typed is shown as it is');
});

test('mathematics: values, functions, commands', () => {
    eq(texts('a := 1/2 + 1/3'), ['5/6']);
    eq(texts('f(x) := x^2 + 1\nf(3)\nf\'(3)'), ['x^2 + 1', '10', '6'].map((t, i) => (i ? t : texts('x^2 + 1')[0])));
    eq(texts('\\int_0^1 x^2 \\,dx'), ['1/3']);
    eq(texts('solve(x^2 = 4, x)')[0].split(', ').sort(), ['-2', '2']);
    eq(texts('r := solve(x^2 = 9, x)\nr[1] r[2]')[1], '-9');
    eq(texts('A := matrix([[1, 2], [3, 4]])\ndet(A)')[1], '-2');
    const [p] = lines('integrate(x e^x, x)');
    eq([p.check.status, / \+ C$/.test(p.tex)], ['proved', true]);
    const [yes] = lines('(a + b)^2 = a^2 + 2a b + b^2'), [no] = lines('1/2 = 1/3');
    eq([yes.check.status, no.check.status], ['proved', 'refuted']);
    // Letters of another cell, functions given to commands, and what is assumed.
    eq(texts('assume x > 0\nsqrt(x^2)')[0], 'x');
    const { values } = runMath('g(t) := 3 t^2\nk := 4', new Map());
    eq(texts('diff(g(t), t)\ng(k)', values), [texts('6 t')[0], '48']);
});

test('mathematics and JavaScript', () => {
    const nb = book(['math', 'c := 3/2\nh(x) := c x^2\nleft := x + 1'], ['js', '[c, h(2), String(left)]'], ['js', 'const n = 0.1;'], ['math', 'n + 1/5']);
    eq(words(nb, 1), '[1.5, 6, "x + 1"]');
    check(/\\approx 0\.3/.test(out(nb, 3)[0].tex) && !/frac\{3\}/.test(out(nb, 3)[0].tex), out(nb, 3)[0].tex);
    eq(forScript(runMath('x := 2^3', new Map()).values.get('x')), 8);
});

test('mistakes in mathematics say where', () => {
    const wrong = (source, scope = []) => { try { runMath(source, new Map(scope)); } catch (e) { return [e.message, e.line, e.items.length]; } return null; };
    eq(wrong('a := 1\nb := (2').slice(1), [2, 1]);
    check(/further down/.test(wrong('a := b\nb := 1')[0]), 'used before it is there');
    check(/has a value/.test(wrong('diff(x^2, x)', [['x', 3]])[0]), 'a letter with a value');
    check(/by itself/.test(wrong('a := a + 1')[0]), 'itself');
    check(/takes 1/.test(wrong('f(x) := x\nf(1, 2)')[0]), 'too many values');
});

test('steps end in the answer, and none is refuted', () => {
    const source = ['diff(x^2 sin(x), x)', 'diff(e^(x^2)/x, x)', 'diff((x^2 + 1)^5, x)', 'integrate(x^2 + 3x, x)', 'integrate(x e^x, x)', 'integrate(2x cos(x^2), x)', 'integrate(1/(x^2 - 1), x)', 'integrate(sin(x)^2, x)', 'integrate(x^2, x, 0, 3)',
        'limit(sin(x)/x, x, 0)', 'series(e^x, x, 0, 4)', "dsolve(y' = 2 y, y(x), y(0) = 1)", 'solve([x + y = 3, x - y = 1], [x, y])', 'det(matrix([[1, 2, 3], [4, 5, 6], [7, 8, 10]]))', 'jordan(matrix([[2, 1], [0, 2]]))',
        'svd(matrix([[3, 0], [4, 5]]))', 'groebner([x^2 + y^2 - 1, x y - 2], [x, y])', 'resultant(x^2 - y, x - 2, x)', 'convert(90 km/h, m/s)', 'solve(3x + 5 = 11, x)', 'solve(x^2 - 5x + 6 = 0, x)', 'solve(x^2 + x - 1 = 0, x)', 'solve(1/x + 1/(x + 1) = 1, x)', 'solve(e^(2x) - 3 e^x + 2 = 0, x)', 'solve(sqrt(x + 2) = x, x)', 'solve(log(x) = 2, x)'];
    for (const s of source) {
        const [item] = lines(`steps ${s}`);
        check(item.steps && item.steps.length > 0, `${s}: no steps`);
        for (const line of item.steps) check(!line.check || line.check.status !== 'refuted', `${s}: ${line.tex} is false: ${line.check && line.check.how}`);
    }
    check(lines('steps integrate(x e^x, x)')[0].steps.some((l) => /By parts/.test(l.why)), 'by parts');
    check(lines('steps solve(sqrt(x + 2) = x, x)')[0].steps.some((l) => /not a solution/.test(l.tex)), 'the root that is none is said');
});

test('data', () => {
    const nb = book(['data', 'day,n\n1,3\n2,8\n3,26', 't'], ['data', 'from t\nwindow before = lag(n) order day\nderive factor = n / before\nfilter day > 1', 'u'], ['js', 'u.rowCount'], ['data', 'from t\nfiltre n > 3']);
    eq([out(nb, 0)[0].columns, out(nb, 0)[0].total, words(nb, 2)], [['day', 'n'], 3, '2']);
    near(Number(out(nb, 1)[0].rows[0][3]), 8 / 3, 1e-4);
    check(/no step/.test(why(nb, 3)) && nb.of(nb.cells[3]).error.line === 2, why(nb, 3));
});

test('chemistry', () => {
    const nb = book(['slider', 'c = 0.1 from 0 to 1 step 0.1'], ['chem', 'steps Fe + O2 -> Fe2O3\nM := CuSO4.5H2O\nsour := pH {c} mol/L CH3COOH'], ['js', 'sour + M']);
    eq(out(nb, 1).map((p) => p.type), ['math', 'math', 'math'], why(nb, 1));
    check(out(nb, 1)[0].steps.length > 2 && out(nb, 1)[0].check.status === 'proved', 'balanced, with steps');
    near(nb.values.get('sour'), 2.88, 0.01); near(nb.values.get('M'), 249.68, 0.01);
    const more = book(['chem', 'rows := react Al + Fe2O3 -> Al2O3 + Fe with 10 g Al, 30 g Fe2O3\ncurve := titrate 25 mL of 0.1 mol/L CH3COOH with 0.1 mol/L NaOH\nbuffer acetic acid at pH 5, 0.1 mol/L\nm := molecule CC(=O)Oc1ccccc1C(=O)O mark ester -- aspirin\nanalysis C 40.0, H 6.7, O 53.3 at 180.16 g/mol\npH 0.01 mol/L C9H8O4 where C9H8O4 has pKa 3.49\nCr2O7^2- + SO3^2- -> Cr^3+ + SO4^2- in acid']);
    eq(out(more, 0).map((p) => p.type), ['math', 'table', 'figure', 'math', 'math', 'canvas', 'math', 'math', 'math', 'math'], why(more, 0));
    eq([more.values.get('rows')[0].formula, more.values.get('m').formula], ['Al', 'C9H8O4']);
    check(/runs out first/.test(words(more, 0)) && /aspirin/.test(words(more, 0)) && /C_\{6\}|\\mathrm\{C\}_\{6\}/.test(words(more, 0)), words(more, 0));
    const drawn = book(['chem', 'e := molecule ethyl acetate mark ester\nn := name CC(=O)Nc1ccc(O)cc1\nscheme ethanol ->[CrO3][H2SO4, acetone] acetic acid (92%) -- oxidation']);
    eq(out(drawn, 0).map((p) => p.type), ['canvas', 'math', 'math', 'canvas'], why(drawn, 0));
    eq([drawn.values.get('e').formula, drawn.values.get('e').name, drawn.values.get('n')], ['C4H8O2', 'ethyl acetate', 'N-(4-hydroxyphenyl)acetamide']);
    check(/^oxidation: /.test(out(drawn, 0)[3].alt), out(drawn, 0)[3].alt);
    const seen = book(['chem', 's := spectrum 1H ethyl acetate\nspectrum MS acetone\nw := which 1H 3.71 (s, 8H) of ethyl acetate; 1,4-dioxane']);
    eq(out(seen, 0).map((p) => p.type), ['canvas', 'canvas', 'table'], why(seen, 0));
    eq([seen.values.get('s').map((p) => p.name), seen.values.get('w')], [['q', 's', 't'], '1,4-dioxane']);
    const bad = book(['chem', 'H2O\nFe -> Cu']);
    eq([state(bad, 0), bad.of(bad.cells[0]).error.line], ['error', 2]);
    const [back] = fromIpynb(toIpynb(book(['chem', 'H2O']))).cells;
    eq([back.kind, back.source], ['chem', 'H2O']);
});

test('geometry', () => {
    const source = 'A = point(0, 0)\nB = point(4, 0)\nP = on(circle(A, B), turn)\nM = midpoint(B, P)\nshow d = |A M|\nclaim perpendicular(line(A, M), line(B, P))\nclaim |A M| = |M B|';
    const nb = book(['slider', 'turn = 90 from 0 to 360 step 1'], ['geometry', source], ['js', 'd * 2']);
    eq([state(nb, 1), why(nb, 1)], ['done', '']);
    settle(settled(nb), 'the verdicts');
    eq(out(nb, 1)[0].claims.map((c) => c.verdict), ['true', 'false']);
    near(nb.values.get('d'), Math.sqrt(8), 1e-9);
    settle(nb.edit(nb.cells[0], { source: 'turn = 180 from 0 to 360 step 1' }), 'the slider');
    near(nb.values.get('d'), 0, 1e-9, 'it follows');
    check(/M at \(/.test(words(nb, 1)) && /false, it fails where/.test(words(nb, 1)), words(nb, 1));
    const bad = book(['geometry', 'A = point(0, 0)\nl = line(A, B)']);
    eq([state(bad, 0), bad.of(bad.cells[0]).error.line], ['error', 2]);
    const back = fromIpynb(toIpynb(nb)).cells[1];
    eq([back.kind, back.source], ['geometry', source]);
});

test('values in prose', () => {
    eq(readProse('a {=x + `}${y}`} b `{=no}`\n\n```\n{=no}\n```').parts.map((p) => p.code), ['x + `}${y}`']);
    const nb = book(['prose', 'It is **{=n}** and {=(n * 2).toFixed(1)}, $a = {=n}$.'], ['js', 'const n = 1.23456;']);
    const { doc } = out(nb, 0)[0];
    check(/It is 1\.235 and 2\.5/.test(doc.textContent), doc.textContent);
    settle(nb.edit(nb.cells[1], { source: 'const n = 2;' }), 'n');
    check(/It is 2 and 4\.0/.test(out(nb, 0)[0].doc.textContent), 'it follows');
});

test('values as text, sounds', () => {
    eq([numberText(1 / 3), numberText(1e-9), numberText(123456789), numberText(NaN)], ['0.333333', '1e-9', '123456789', 'NaN']);
    eq(valueText({ a: [1, 'x'], b: null }), '{ a: [1, "x"], b: null }');
    const s = sound((t) => 2 * Math.sin(2 * Math.PI * 100 * t), { seconds: 0.5, rate: 8000 }), wav = s.wav();
    eq([s.samples.length, s.channels, wav.length, String.fromCharCode(...wav.slice(0, 4))], [4000, 1, 8044, 'RIFF']);
    check(s.peak > 1.9 && Math.max(...s.samples) <= 1, 'it is made to fit');
    eq(new Sound(new Float32Array(8), 8000, 2).seconds, 4 / 8000);
});

test('Jupyter, there and back', () => {
    const nb = book(['prose', '# T\n\nplain'], ['math', 'q := 1/3'], ['slider', 'a = 1 from 0 to 2 -- it'], ['js', 'print("p");\na + 1'], ['data', 'x\n1', 'd']);
    const text = toIpynb(nb), json = JSON.parse(text), back = fromIpynb(text);
    eq(json.cells.map((c) => c.cell_type), ['markdown', 'markdown', 'code', 'code', 'markdown']);
    eq(json.cells[3].outputs.map((o) => (o.text || o.data['text/plain']).join('')), ['p\n', '2\n']);
    eq(back.cells.map((c) => [c.kind, c.source, c.name]), nb.cells.map((c) => [c.kind, c.source, c.name]));
    json.cells[1].source = ['changed there'];
    eq(fromIpynb(JSON.stringify(json)).cells[1].kind, 'prose');
    const python = fromIpynb(JSON.stringify({ nbformat: 4, metadata: { kernelspec: { language: 'python' } }, cells: [{ cell_type: 'code', source: ['x = 1\n', 'x'], outputs: [{ output_type: 'execute_result', data: { 'text/plain': ['1'] } }] }] }));
    eq([python.cells[0].kind, python.cells[0].source, python.problems.length], ['prose', '```python\nx = 1\nx\n```\n\n```\n1\n```', 1]);
});

done('notebook parts');
