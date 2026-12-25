// The parts of lib/code that need no page: text, lines, lexing, structure, diffs.
import { check, eq, test, done } from '/lib/kit/test.js';
import * as rope from '/lib/code/rope.js';
import { Doc, mapPos } from '/lib/code/document.js';
import { LineList } from '/lib/code/linelist.js';
import { Highlighter, language, languageOf, T, TYPES } from '/lib/code/lexer.js';
import '/lib/code/languages/index.js';
import { detectIndent, enclosing, foldEnd, matchBracket, newLineIndent, outline } from '/lib/code/structure.js';
import { diffLines, diffWords, merge3, mergeText } from '/lib/code/diff.js';
import { expand, findAll, pattern } from '/lib/code/find.js';
import { parseSnippet } from '/lib/code/snippets.js';
import { LiveMatches, scan } from '/lib/code/scan.js';
import { levels, reorder } from '/lib/code/bidi.js';
import { fit } from '/lib/code/complete.js';
import { findConflicts } from '/lib/code/diffview.js';

let seed = 7;
const random = (n) => { seed = (Math.imul(seed, 1103515245) + 12345) & 0x7fffffff; return (seed >>> 8) % n; };
const randomText = (n) => { let s = ''; for (let i = 0; i < n; i++) s += 'ab \nxyz{}'[random(9)]; return s; };

test('rope: random edits agree with a string', () => {
    let s = randomText(9000), t = rope.fromString(s);
    for (let i = 0; i < 600; i++) {
        const a = random(s.length + 1), b = Math.min(s.length, a + random(i % 20 ? 30 : 4000)), text = randomText(random(i % 15 ? 12 : 5000));
        s = s.slice(0, a) + text + s.slice(b);
        t = rope.replace(t, a, b, text);
        eq(t.len, s.length, 'length');
        const at = random(s.length + 1);
        eq(rope.lineAt(t, at), s.slice(0, at).split('\n').length - 1, 'line of an offset');
    }
    check(rope.toString(t) === s, 'text');
    const lines = s.split('\n');
    eq(t.breaks, lines.length - 1);
    let at = 0;
    lines.forEach((l, i) => { if (rope.lineStart(t, i) !== at) throw new Error('start of line ' + i); at += l.length + 1; });
    check(t.height < 30, 'balanced: ' + t.height);
});

test('document: edits, undo, line ends', () => {
    const d = new Doc('one\r\ntwo\r\nthree');
    eq(d.eol, '\r\n');
    eq(d.lines, 3);
    d.edit([{ from: 0, to: 3, text: 'ONE' }, { from: 4, to: 7, text: '2' }]);
    eq(d.toString(), 'ONE\n2\nthree');
    check(d.dirty, 'dirty');
    eq(d.fileText(), 'ONE\r\n2\r\nthree');
    d.undo();
    eq(d.toString(), 'one\ntwo\nthree');
    check(!d.dirty, 'clean again');
    d.redo();
    eq(d.line(1), '2');
    for (const c of 'abc') d.edit([{ from: d.length, text: c }], { kind: 'type' });
    d.undo();
    eq(d.line(2), 'three', 'typed letters are taken back together');
});

test('positions go along with edits', () => {
    const e = [{ from: 5, to: 8, text: 'xx' }];
    eq([mapPos(3, e), mapPos(5, e), mapPos(8, e), mapPos(10, e)], [3, 5, 7, 9]);
    eq([mapPos(5, [{ from: 5, to: 5, text: 'ab' }], -1), mapPos(5, [{ from: 5, to: 5, text: 'ab' }], 1)], [5, 7]);
});

test('line list: random splices agree with an array', () => {
    const list = new LineList({ zero: 0, of: (v) => v });
    let plain = new Array(5000).fill(1);
    list.reset(5000, 1);
    for (let i = 0; i < 400; i++) {
        const at = random(plain.length), cut = Math.min(plain.length - at, random(i % 10 ? 5 : 1800)), put = Array.from({ length: random(i % 10 ? 5 : 3000) }, () => random(4));
        plain.splice(at, cut, ...put);
        list.splice(at, cut, put);
        if (!plain.length) { plain = [1]; list.splice(0, 0, [1]); }
        const p = random(plain.length);
        eq(list.get(p), plain[p], 'value');
        eq(list.before(p), plain.slice(0, p).reduce((a, b) => a + b, 0), 'sum');
        eq(list.length, plain.length);
    }
});

const kinds = (name, text, line = 0) => {
    const doc = new Doc(text), hl = new Highlighter(doc, language(name));
    hl.work(5000);
    const tokens = hl.tokens(line), l = doc.line(line), out = [];
    for (let i = 0; i < tokens.length; i += 2) { const s = l.slice(tokens[i], tokens[i + 2] ?? l.length).trim(); if (s) out.push(s + ':' + TYPES[tokens[i + 1]]); }
    return out;
};
const has = (name, text, want, line) => { const got = kinds(name, text, line); for (const w of want) check(got.includes(w), `${name}: ${w} in ${JSON.stringify(got)}`); };

test('languages', () => {
    has('javascript', 'const re = /a[/]b/g, n = a / b / 2;', ['const:keyword', '/a[/]b/g:regexp', '2:number']);
    has('javascript', 'x = `a ${b + `c`} d`;', ['b:variable', '`c`:string', 'd`:string']);
    has('javascript', 'return <App name="x">hi {y}</App>;', ['App:type', 'name:attribute', '"x":string', 'y:variable']);
    has('typescript', 'interface A { b: string }', ['interface:keyword', 'string:type']);
    has('cpp', '#include <vector>', ['#include:meta', '<vector>:string']);
    has('cpp', 'auto s = R"x(a)"\n)y" b)x"; int z;', ['int:type'], 1);
    has('rust', "fn f<'a>(x: &'a str) -> char { 'b' }", ['fn:keyword', "'a:meta", "'b':string"]);
    has('python', 'def f(x):\n    """doc\n    more"""\n    return f"{x!r}"', ['return:control', 'x:variable'], 3);
    has('go', 'func main() { x := `a` }', ['func:keyword', '`a`:string']);
    has('java', '@Override public void run() {}', ['@Override:meta', 'void:type', 'run:function']);
    has('csharp', 'var s = $"a{b}c";', ['b:variable']);
    has('html', '<p class="x">a</p><script>let a = 1;</script><b>', ['class:attribute', 'let:keyword', '1:number', '</script><b>:tag']);
    has('css', 'a:hover { color: #fff; margin: 0 auto }', [':hover:keyword', 'color:property', '#fff:number']);
    has('json', '{ "a": [1, true, "b"] }', ['"a":property', 'true:constant', '"b":string']);
    has('yaml', 'key: value\ntext: |\n  a: b\nnext: 1', ['next:property', '1:number'], 3);
    has('toml', '[a.b]\nc = "d"', ['c:property', '"d":string'], 1);
    has('markdown', '# T\n```js\nlet a;\n```\n**b**', ['let:keyword'], 2);
    has('markdown', '# T\n```js\nlet a;\n```\n**b**', ['**b**:strong'], 4);
    has('shell', 'for f in *; do echo "$f"; done # c', ['for:control', '$f:variable', '# c:comment']);
    has('shell', 'cat <<EOF\nif $a\nEOF\nif x', ['if:control'], 3);
    has('sql', "SELECT a FROM t WHERE b = 'x'", ['SELECT:keyword', "'x':string"]);
    has('glsl', 'uniform vec3 a; void main() {}', ['uniform:keyword', 'vec3:type']);
    has('wgsl', '@vertex fn v() -> vec4<f32> {}', ['@vertex:meta', 'fn:keyword', 'f32:type']);
    has('brokernel', '@kernel pub fn f(g: grid<2>) { let x = 1.0 as f32; }', ['@kernel:meta', 'pub:keyword', 'grid:type', 'as:keyword']);
    eq([languageOf('a/b.tsx').name, languageOf('CMakeLists.txt').name, languageOf('run', '#!/bin/bash').name], ['tsx', 'cmake', 'shell']);
});

test('lexing again after an edit ends as lexing anew does', () => {
    const doc = new Doc(Array.from({ length: 300 }, (_, i) => (i % 7 ? `let a${i} = "x"; // c` : '/* b */ f(`${1}`);')).join('\n'));
    const hl = new Highlighter(doc, language('javascript'));
    hl.work(5000);
    for (let i = 0; i < 80; i++) {
        const at = random(doc.length);
        doc.edit([{ from: at, to: Math.min(doc.length, at + random(6)), text: ['/*', '*/', '`', '\n', '"', '${', '}', 'x\ny'][random(8)] }]);
        if (i % 3) hl.work(5000);
    }
    hl.work(5000);
    const fresh = new Highlighter(new Doc(doc.toString()), language('javascript'));
    fresh.work(5000);
    for (let l = 0; l < doc.lines; l++) eq(hl.tokens(l), fresh.tokens(l), 'line ' + l);
});

test('brackets, folds, outline and indentation', () => {
    const src = 'function a() {\n    if (x) {\n        b("}");\n    }\n}\n\nclass C {\n    m(x) {\n        return [\n            1,\n        ];\n    }\n}\n';
    const doc = new Doc(src), hl = new Highlighter(doc, language('js'));
    hl.work(5000);
    eq(matchBracket(hl, src.indexOf('{')), { at: src.indexOf('{'), match: src.indexOf('}\n\n') });
    eq(matchBracket(hl, src.lastIndexOf('}')).match, src.indexOf('{', src.indexOf('class')));
    eq([foldEnd(hl, 0), foldEnd(hl, 1), foldEnd(hl, 2), foldEnd(hl, 6)], [3, 2, 0, 11]);
    eq(outline(hl).map((s) => `${s.depth}${s.kind} ${s.name}`), ['0function a', '0class C', '1method m']);
    eq(enclosing(hl, src.indexOf('1,')).open, src.indexOf('['));
    eq(newLineIndent(hl, doc.lineEnd(1), { size: 4 }).columns, 8);
    eq(detectIndent(new Doc('a\n  b\n    c\n  d')), { tabs: false, size: 2 });
    const py = new Doc('def f():\n    a\n\n    b\nc'), ph = new Highlighter(py, language('py'));
    ph.work(5000);
    eq(foldEnd(ph, 0), 3);
    eq(newLineIndent(ph, 8, { size: 4 }).columns, 4);
});

test('a bracket far away is found without reading every line', () => {
    const doc = new Doc('{\n' + 'a(b);\n'.repeat(200000) + '}'), hl = new Highlighter(doc, language('js'));
    while (!hl.work(200));
    const start = perf.now();
    for (let i = 0; i < 20; i++) eq(matchBracket(hl, 0).match, doc.length - 1);
    check(perf.now() - start < 400, 'took ' + (perf.now() - start));
});

test('diffs', () => {
    eq(diffLines(['a', 'b', 'c'], ['a', 'x', 'c', 'd']), [{ a0: 1, a1: 2, b0: 1, b1: 2 }, { a0: 3, a1: 3, b0: 3, b1: 4 }]);
    eq(diffLines([''], ['']), []);
    for (let i = 0; i < 60; i++) {
        const a = randomText(400).split('\n'), b = a.slice();
        for (let k = 0; k < 6; k++) b.splice(random(b.length + 1), random(3), ...randomText(8).split('\n'));
        const back = [];
        let at = 0;
        for (const h of diffLines(a, b)) { back.push(...b.slice(at, h.b0), ...a.slice(h.a0, h.a1)); at = h.b1; }
        eq(back.concat(b.slice(at)), a, 'going back');
    }
    const big = Array.from({ length: 20000 }, (_, i) => 'line ' + i), other = big.slice();
    other[50] = 'x'; other.splice(15000, 1);
    eq(diffLines(big, other).length, 2);
    eq(diffWords('let a = 1;', 'let b = 1;'), { a: [[4, 5]], b: [[4, 5]] });
});

test('merges', () => {
    eq(mergeText('a\nb\nc\nd\ne', 'a\nB\nc\nd\ne', 'a\nb\nc\nd\nE'), { text: 'a\nB\nc\nd\nE', conflicts: 0 });
    const parts = merge3('a\nb\nc', 'a\nx\nc', 'a\ny\nc');
    eq(parts.map((p) => p.kind), ['same', 'conflict', 'same']);
    eq([parts[1].ours, parts[1].base, parts[1].theirs], [['x'], ['b'], ['y']]);
    const m = mergeText('a\nb\nc', 'a\nx\nc', 'a\ny\nc');
    eq(findConflicts(m.text), [{ start: 1, base: -1, middle: 3, end: 5 }]);
    eq(mergeText('a', 'a\nb', 'a\nb'), { text: 'a\nb', conflicts: 0 });
});

test('find, replace, snippets, suggestions', () => {
    eq(findAll('Foo foo food', pattern('foo', { word: true })).map((m) => m.from), [0, 4]);
    eq(findAll('a1 b22', pattern('[a-z](\\d+)', { regex: true })).map((m) => expand('<$1>\\n', m.match)), ['<1>\n', '<22>\n']);
    eq(findAll('a.b', pattern('.')).length, 1);
    eq(parseSnippet('f(${1:a}, $2)$0'), { text: 'f(a, )', stops: [{ n: 1, from: 2, to: 3 }, { n: 2, from: 5, to: 5 }, { n: 0, from: 6, to: 6 }] });
    check(fit('getElementById', 'geid').score > 0, 'by its humps');
    eq(fit('abc', 'x'), null);
    check(fit('forEach', 'for').score > fit('before', 'fo')?.score || !fit('before', 'fo'), 'a start is better');
});

test('snippet variables', () => {
    const vars = (name) => ({ NAME: 'my_file-name', EMPTY: '' }[name]);
    const made = (s) => parseSnippet(s, vars).text;
    eq(made('$NAME ${NAME} $NONE'), 'my_file-name my_file-name NONE');
    eq(made('${EMPTY:else} ${NAME:else} ${NONE:$NAME}'), 'else my_file-name my_file-name');
    eq(made('${NAME/(.*)/${1:/upcase}/}'), 'MY_FILE-NAME');
    eq(made('${NAME/(.*)/${1:/pascalcase}/}!'), 'MyFileName!');
    eq(made('${NAME/[_-]/./g}'), 'my.file.name');
    eq(made('${NAME/^(x)?.*$/${1:?yes:no}/}'), 'no');
    eq(parseSnippet('${1:$NAME}$0', vars).stops[0], { n: 1, from: 0, to: 12 });
});

test('matches kept right through edits are those of a new search', () => {
    for (const source of ['ab', 'a\\s+b', '^x', '\\}$', 'x[^y]*?y']) {
        const doc = new Doc(randomText(4000)), re = () => new RegExp(source, 'gm');
        const live = new LiveMatches(doc, re());
        doc.on('change', ({ edits }) => live.change(edits));
        const places = (list) => list.map((m) => [m.from, m.to]);
        // An expression of several lines may be read from another start than from the top: only that each is a match is sure.
        const exact = !/\\s|\[\^/.test(source);
        for (let i = 0; i < 120; i++) {
            const a = random(doc.length), b = Math.min(doc.length, a + random(9)), c = Math.min(doc.length, b + 50 + random(500));
            doc.edit([{ from: a, to: b, text: randomText(random(9)) }, ...(i % 3 && c > b ? [{ from: c, to: Math.min(doc.length, c + random(5)), text: randomText(random(5)) }] : [])]);
            if (exact) eq(places(live.list), places(scan(doc, re())), source + ' after ' + i);
            else for (const m of live.list) check(new RegExp(`^(?:${source})$`).test(doc.slice(m.from, m.to)), source + ': ' + JSON.stringify(doc.slice(m.from, m.to)));
        }
        eq(places(scan(doc, re())), findAll(doc.toString(), re()).map((m) => [m.from, m.to]), 'as in one string');
    }
});

test('an edit in a long text is searched in its own lines', () => {
    const doc = new Doc('some words on a line\n'.repeat(500000) + 'needle\n'), live = new LiveMatches(doc, /needle/g);
    doc.on('change', ({ edits }) => live.change(edits));
    eq(live.list.length, 1);
    const start = perf.now();
    for (let i = 0; i < 100; i++) doc.edit([{ from: 1000000 + i, to: 1000000 + i, text: 'x' }]);
    doc.edit([{ from: 0, to: 0, text: 'needle ' }]);
    check(perf.now() - start < 500, 'took ' + (perf.now() - start));
    eq(live.list.map((m) => m.from), [0, doc.length - 7]);
});

test('right-to-left text in the order it is seen', () => {
    const order = (text) => { const l = levels(text, 0, text.length, []); return reorder([...text].map((c, i) => ({ c, level: l[i] }))).map((r) => r.c).join(''); };
    eq(order('ab \u05d0\u05d1\u05d2 cd'), 'ab \u05d2\u05d1\u05d0 cd');
    eq(order('\u05d0\u05d1 \u05d2\u05d3'), '\u05d3\u05d2 \u05d1\u05d0', 'words too');
    eq(order('\u05d0\u05d1 12 \u05d2'), '\u05d2 12 \u05d1\u05d0', 'a number keeps its order');
    eq(order('"\u05d0" + "\u05d1"').length, 9);
    eq(order('plain'), 'plain');
});

check(T.text === 0, 'text is the first type');
done('lib/code text');
