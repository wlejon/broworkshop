// The merge by structure: what is no conflict, what is one and how it is shown, git's side of it, and pairs of refactorings
// on files of this library, which have to come to the same as one after the other.
import { check, eq, test, done, waitRealtime } from '/lib/kit/test.js';
import { findConflicts } from '/lib/code/diffview.js';
import { mergeCode } from '/lib/code/merge/index.js';
import { drive } from '/lib/code/merge/driver.js';
import { rename } from '/lib/code/js/modules.js';
import { parse } from '/lib/code/js/parse.js';
import { projectOf } from '/lib/code/js/project.js';
import { extractFunction, extractVariable } from '/lib/code/js/refactor.js';
import { Names } from '/lib/code/names.js';

const settle = (promise, what = 'the plan') => { let state = 0, value, error; Promise.resolve(promise).then((v) => { value = v; state = 1; }, (e) => { error = e; state = 2; }); waitRealtime(() => state, what); if (state === 2) throw error; return value; };
const text = (...lines) => lines.join('\n') + '\n';
const merged = (file, base, ours, theirs) => { const r = mergeCode(base, ours, theirs, { file }); check(!r.conflicts && !r.broken.length && r.how === 'structure', `${r.how} ${r.why} ${JSON.stringify(r.broken)}\n${r.text}`); return r.text; };
const becomes = (file, base, ours, theirs, want) => eq(merged(file, base, ours, theirs), want);

const A = text("import { a } from './a.js';", '', '// One.', 'export function one(x) {', '    return a(x);', '}', '', 'export function two(x) {', '    const y = x + 1;', '    return y;', '}');

test('both add imports, names in one, and functions at one place', () => {
    becomes('a.js', A, A.replace("a.js';\n", "a.js';\nimport { b } from './b.js';\n") + text('', 'export function three() {', '    return b();', '}'), A.replace("{ a }", '{ a, z }').replace("a.js';\n", "a.js';\nimport { c } from './c.js';\n") + text('', 'export function four() {', '    return c(z);', '}'),
        A.replace("import { a } from './a.js';\n", "import { a, z } from './a.js';\nimport { b } from './b.js';\nimport { c } from './c.js';\n") + text('', 'export function three() {', '    return b();', '}', '', 'export function four() {', '    return c(z);', '}'));
    becomes('a.js', "import { a, b } from './a.js';\nuse(a, b);\n", "import { a, b, c } from './a.js';\nuse(a, b);\nuse(c);\n", "import { a, d, b } from './a.js';\nuse(d);\nuse(a, b);\n", "import { a, d, b, c } from './a.js';\nuse(d);\nuse(a, b);\nuse(c);\n");
    // Both the same: once.
    const same = A.replace("a.js';\n", "a.js';\nimport { b } from './b.js';\n");
    becomes('a.js', A, same + 'b();\n', same, same + 'b();\n');
});

test('moved by one and changed by the other', () => {
    const [head, one, two] = [A.slice(0, A.indexOf('// One')), A.slice(A.indexOf('// One'), A.indexOf('export function two')), A.slice(A.indexOf('export function two'))];
    const ours = `${head}${two}\n${one.trimEnd()}\n`, theirs = A.replace('a(x)', 'a(x, 2)');
    becomes('a.js', A, ours, theirs, ours.replace('a(x)', 'a(x, 2)'));
    becomes('a.js', A, theirs, ours, ours.replace('a(x)', 'a(x, 2)'));
    // Out of a class, with what the other did to it there.
    const K = text('class K {', '    run(x) {', '        const n = x * 2;', '        return n;', '    }', '', '    stop() { return 0; }', '}'), out = text('class K {', '    stop() { return 0; }', '}', '', 'function run(x) {', '    const n = x * 2;', '    return n;', '}');
    becomes('k.js', K, out, K.replace('x * 2', 'x * 3'), out.replace('x * 2', 'x * 3'));
});

test('renamed by one, changed and used by the other', () => {
    const ours = A.replace('function two', 'function second'), theirs = A.replace('return y;', 'return y * y;') + text('', 'export const five = () => two(5);');
    const r = mergeCode(A, ours, theirs, { file: 'a.js' });
    eq([r.conflicts, r.renamed, r.broken], [0, [{ from: 'two', to: 'second' }], []]);
    check(r.text.includes('function second(x) {\n    const y = x + 1;\n    return y * y;') && r.text.includes('five = () => second(5)'), r.text);
    // Taken out by one and used in something new by the other.
    const gone = mergeCode(A, A.slice(0, A.indexOf('\nexport function two')), A + 'two(1);\n', { file: 'a.js' });
    eq([gone.conflicts, gone.broken.map((b) => b.name)], [0, ['two']]);
    const twice = mergeCode(A, `${A}\nconst size = 1;\n`, A.replace("a.js';\n", "a.js';\nimport { size } from './b.js';\n"), { file: 'a.js' });
    eq([twice.conflicts, twice.broken.map((b) => b.name)], [0, ['size']]);
});

test('members, cases, keys and elements', () => {
    const K = text('export class K {', '    constructor() { this.n = 0; }', '', '    get size() { return this.n; }', '}');
    const add = (name) => K.replace('return this.n; }\n', `return this.n; }\n\n    ${name}() {\n        return '${name}';\n    }\n`);
    becomes('k.js', K, add('a'), add('b'), K.replace('return this.n; }\n', "return this.n; }\n\n    a() {\n        return 'a';\n    }\n\n    b() {\n        return 'b';\n    }\n"));
    const S = text('function go(k) {', '    switch (k) {', "        case 'a': return 1;", '        default: return 0;', '    }', '}'), at = "        case 'a': return 1;\n";
    becomes('s.js', S, S.replace(at, `${at}        case 'b': return 2;\n`), S.replace(at, `${at}        case 'c': return 3;\n`), S.replace(at, `${at}        case 'b': return 2;\n        case 'c': return 3;\n`));
    const O = text('export const all = {', '    a: 1,', '    b: [1, 2],', '};', "const names = ['x', 'y'];");
    becomes('o.js', O, O.replace('    a: 1,\n', '    a: 1,\n    c: 3, // three\n').replace("'y'", "'y', 'z'"), O.replace('    a: 1,\n', '    a: 2,\n    d: 4,\n').replace("'x', ", "'w', 'x', "),
        text('export const all = {', '    a: 2,', '    c: 3, // three', '    d: 4,', '    b: [1, 2],', '};', "const names = ['w', 'x', 'y', 'z'];"));
});

test('two changes side by side in a body', () => {
    becomes('a.js', A, A.replace('x + 1', 'x + 2'), A.replace('return y;', 'return y * 2;'), A.replace('x + 1', 'x + 2').replace('return y;', 'return y * 2;'));
    becomes('a.js', A, A.replace('two(x)', 'two(x, z)'), A.replace('function two', 'function second'), A.replace('two(x)', 'second(x, z)'));
    eq(mergeCode(A, A.replace('x + 1', 'x + 2'), A.replace('return y;', 'return y * 2;'), { file: 'a.js' }).near, ['function two']);
});

test('a conflict says what it is and shows all three', () => {
    const r = mergeCode(A, A.replace('x + 1', 'x + 2'), A.replace('x + 1', 'x + 3'), { file: 'a.js', oursName: 'HEAD', theirsName: 'topic' });
    eq([r.conflicts, r.places], [1, [{ line: 9, name: 'function two' }]]);
    eq(r.text, A.replace('    const y = x + 1;\n', text('<<<<<<< HEAD: function two', '    const y = x + 2;', '||||||| base', '    const y = x + 1;', '=======', '    const y = x + 3;', '>>>>>>> topic')));
    eq(findConflicts(r.text), [{ start: 8, base: 10, middle: 12, end: 14 }]);
    // Taken out by one, changed by the other.
    const gone = mergeCode(A, A.slice(0, A.indexOf('\nexport function two')), A.replace('x + 1', 'x + 3'), { file: 'a.js' });
    eq([gone.conflicts, gone.places.map((p) => p.name)], [1, ['function two']]);
    // In a list, with its comma; in one line, the whole line.
    const wide = mergeCode('const o = {\n    a: 1,\n    b: 2,\n};\n', 'const o = {\n    a: 3,\n    b: 2,\n};\n', 'const o = {\n    a: 4,\n    b: 2,\n};\n', { file: 'o.js' });
    eq(wide.text, text('const o = {', '<<<<<<< ours: const o, a', '    a: 3,', '||||||| base', '    a: 1,', '=======', '    a: 4,', '>>>>>>> theirs', '    b: 2,', '};'));
    const flat = mergeCode('const o = { a: 1 };\n', 'const o = { a: 3 };\n', 'const o = { a: 4 };\n', { file: 'o.js' });
    eq([flat.conflicts, flat.text.split('\n')[1]], [1, 'const o = { a: 3 };']);
    const both = mergeCode(A, A + 'export const n = 1;\n', A + 'export const n = 2;\n', { file: 'a.js' });
    eq([both.conflicts, both.places[0].name], [1, 'const n']);
});

test('TypeScript', () => {
    const T = text("import type { A } from './a';", '', 'export interface Shape {', '    kind: string;', '    size?: number;', '}', '', 'export abstract class Box<T extends { id: string }> implements Shape {', "    kind = 'box';", '    private items: Map<string, T> = new Map<string, T>();', '', '    constructor(private readonly n: number) {}', '', '    @log()', '    add(item: T): { ok: boolean } {', '        return { ok: true };', '    }', '}', '', 'export type Kind = \'a\' | \'b\'', 'export const enum Way { In, Out }');
    const ours = T.replace('    size?: number;\n', '    size?: number;\n    name: string;\n').replace('{ In, Out }', '{ In, Out, Both }').replace('import type { A }', 'import type { A, B }').replace('    @log()', '    get first(): T | undefined { return undefined; }\n\n    @log()');
    const theirs = T.replace('    size?: number;\n', '    size?: number;\n    color(): Map<string, number>;\n').replace('ok: true', 'ok: false').replace('import type { A }', 'import type { A, C }');
    becomes('t.ts', T, ours, theirs, ours.replace('    name: string;\n', '    name: string;\n    color(): Map<string, number>;\n').replace('ok: true', 'ok: false').replace('{ A, B }', '{ A, B, C }'));
});

test('JSON and CSS', () => {
    const J = '{\n    "name": "x",\n    "list": [\n        { "id": "a", "n": 1 },\n        { "id": "b", "n": 1 }\n    ]\n}\n';
    becomes('p.json', J, J.replace('"n": 1 }\n', '"n": 1 },\n        { "id": "c", "n": 3 }\n').replace('"x",', '"x",\n    "a": 1,'), J.replace('"id": "a", "n": 1', '"id": "a", "n": 2').replace('"x",', '"x",\n    "b": 2,').replace('    ]\n', '    ],\n    "end": true\n'),
        '{\n    "name": "x",\n    "a": 1,\n    "b": 2,\n    "list": [\n        { "id": "a", "n": 2 },\n        { "id": "b", "n": 1 },\n        { "id": "c", "n": 3 }\n    ],\n    "end": true\n}\n');
    const C = text('.a { color: red; margin: 0; }', '', '@media (max-width: 100px) {', '    .a { margin: 1px; }', '}');
    becomes('c.css', C, C.replace('red;', 'blue;').replace('1px; }\n', '1px; }\n    .b { top: 0; }\n'), C.replace('margin: 0;', 'margin: 0; padding: 0;').replace('1px; }\n', '1px; }\n    .c { top: 0; }\n'),
        text('.a { color: blue; margin: 0; padding: 0; }', '', '@media (max-width: 100px) {', '    .a { margin: 1px; }', '    .b { top: 0; }', '    .c { top: 0; }', '}'));
});

test('C++', () => {
    const H = text('#pragma once', '#include <string>', '', 'namespace shop {', '', 'enum class Kind { Small, Large };', '', '// A box.', 'class Box : public Base {', 'public:', '    explicit Box(int n) : n_{n}, m_(2) {}', '    int size() const { return n_; }', '', 'private:', '    int n_ = 0;', '};', '', 'template <class T>', 'T twice(T x) {', '    return x + x;', '}', '', '}  // namespace shop');
    const ours = H.replace('#include <string>\n', '#include <string>\n#include <map>\n').replace('Large }', 'Large, Huge }').replace('return n_; }\n', 'return n_; }\n    void add();\n').replace('    int n_ = 0;\n', '    int n_ = 0;\n    int m_ = 0;\n');
    const theirs = H.replace('#include <string>\n', '#include <string>\n#include <vector>\n').replace('return n_; }\n', 'return n_; }\n    void drop();\n').replace('return x + x;', 'return 2 * x;');
    becomes('box.h', H, ours, theirs, ours.replace('#include <map>\n', '#include <map>\n#include <vector>\n').replace('    void add();\n', '    void add();\n    void drop();\n').replace('return x + x;', 'return 2 * x;'));
});

test('Markdown', () => {
    const M = text('# Shop', '', 'What it is for, and who made it.', '', '## Use', '', '- one', '- two', '', '| Name | What |', '|---|---|', '| a | first |', '', '## End', '', 'Bye.');
    becomes('r.md', M, M.replace('- two\n', '- two\n- three\n').replace('What it is', 'What this is').replace('first |\n', 'first |\n| b | second |\n'), M.replace('- two\n', '- two\n- four\n').replace('made it', 'wrote it').replace('first |\n', 'first |\n| c | third |\n').replace('## End', '## More\n\nText.\n\n## End'),
        M.replace('- two\n', '- two\n- three\n- four\n').replace('What it is', 'What this is').replace('made it', 'wrote it').replace('first |\n', 'first |\n| b | second |\n| c | third |\n').replace('## End', '## More\n\nText.\n\n## End'));
    const [head, use, end] = [M.slice(0, M.indexOf('## Use')), M.slice(M.indexOf('## Use'), M.indexOf('## End')), M.slice(M.indexOf('## End'))], ours = `${head}${end}\n${use.trimEnd()}\n`;
    becomes('r.md', M, ours, M.replace('- one', '- uno'), ours.replace('- one', '- uno'));
});

test('what cannot be read goes by lines', () => {
    const r = mergeCode('a b c\nx\ny\n', 'a b c\nx\nz\n', 'q b c\nx\ny\n', { file: 'a.js' });
    eq([r.how, r.conflicts, r.text], ['lines', 0, 'q b c\nx\nz\n']);
    check(r.why, 'says why');
    eq(mergeCode('a\nb\n', 'c\nb\n', 'a\nb\n', { file: 'a.txt' }).text, 'c\nb\n');
});

test('as git asks for it', () => {
    const run = (files, args = ['b', 'o', 't', 'src/a.js']) => { const said = [], code = drive(args, { read: (f) => { if (!(f in files)) throw new Error(`no ${f}`); return files[f]; }, write: (f, s) => { files[f] = s; }, say: (l) => said.push(l) }); return { code, said, files }; };
    const crlf = (s) => s.replace(/\n/g, '\r\n'), clean = run({ b: A, o: crlf(A + 'x();\n'), t: A.replace('x + 1', 'x + 2') }, ['--', 'b', 'o', 't', 'src/a.js']);
    eq([clean.code, clean.said, clean.files.o], [0, [], crlf(A.replace('x + 1', 'x + 2') + 'x();\n')]);
    const clash = run({ b: A, o: A.replace('x + 1', 'x + 3'), t: A.replace('x + 1', 'x + 2') });
    eq([clash.code, clash.said], [1, ['src/a.js:9: conflict in function two']]);
    check(findConflicts(clash.files.o).length === 1, clash.files.o);
    eq(run({ b: A, o: A.slice(0, A.indexOf('\nexport function two')), t: A + 'two(1);\n' }).code, 1, 'a name without a meaning');
    eq([run({ b: A, o: A }).code, run({}, []).code, run({ b: '\0', o: 'x', t: '\0y' }).code], [129, 129, 1]);
});

// ── Two refactorings at once ────────────────────────────────────────────────

const fs = require('fs'), path = require('path'), lib = ['..', '../..'].map((up) => path.join(path.resolve(bro.app.dir, up), 'lib/code')).find((dir) => fs.existsSync(path.join(dir, 'diff.js')));
const folder = (files) => { const names = new Names({ read: (f) => files[f] ?? null }); names.setFiles(Object.keys(files)); settle(names.whole(), 'the index'); return projectOf(names, { root: '/p' }); };
const F = '/p/a.js';
const done1 = (source, step) => { const at = step.at(source); if (!at) return null; const plan = settle(step.make(folder({ [F]: source }), at)), c = plan.changes[0]; return plan.refused || !c ? null : c.after; };

// Steps that a file offers: its functions renamed, and a call in each given a name or taken out into a function.
function stepsFor(source) {
    const steps = [];
    parse(source).body.forEach((s, i) => {
        const d = s.declaration || s;
        if (d.type !== 'FunctionDeclaration' || !d.id) return;
        const { name } = d.id, own = (text) => { for (const x of parse(text).body) { const y = x.declaration || x; if (y.type === 'FunctionDeclaration' && y.id && y.id.name === name) return y; } return null; };
        if (!s.declaration) steps.push({ about: `rename ${name}`, fn: name, at: (text) => { const y = own(text); return y && { at: y.id.start, to: `${name}Renamed` }; }, make: (p, o) => rename(p, F, o) });
        // The first `const x = value;` of its body.
        const first = (text) => { const y = own(text); return y && y.body.body.find((b) => b.type === 'VariableDeclaration' && b.declarations.length === 1 && b.declarations[0].init && /^(?:Call|Binary|Member)Expression$/.test(b.declarations[0].init.type)); };
        if (!first(source)) return;
        const range = (text) => { const b = first(text); return b && b.declarations[0].init; };
        steps.push({ about: `variable in ${name}`, fn: name, at: (text) => { const e = range(text); return e && { from: e.start, to: e.end, name: `value${i}` }; }, make: (p, o) => extractVariable(p, F, o) });
        steps.push({ about: `function out of ${name}`, fn: name, at: (text) => { const e = range(text); return e && { from: e.start, to: e.end, name: `made${i}` }; }, make: (p, o) => extractFunction(p, F, o) });
    });
    return steps;
}

// What a text says at its top, in any order: where two put something new after one thing, either may come first.
const said = (source) => { const { body } = parse(source); return body.map((s) => source.slice(s.start, s.end)).sort(); };

test('two refactorings merged are the two in turn', () => {
    let pairs = 0, clean = 0;
    const wrong = [];
    for (const name of ['diff.js', 'structure.js', 'review.js', 'js/modules.js', 'js/scope.js']) {
        const base = fs.readFileSync(path.join(lib, name), 'utf8').replace(/\r\n?/g, '\n'), all = stepsFor(base), chosen = all.filter((s, i) => i % Math.max(1, Math.floor(all.length / 7)) === 0).slice(0, 7);
        const each = chosen.map((s) => done1(base, s));
        for (let i = 0; i < chosen.length; i++) for (let j = i + 1; j < chosen.length; j++) {
            // Both in one function may well clash.
            if (each[i] === null || each[j] === null || chosen[i].fn === chosen[j].fn) continue;
            const turn = done1(each[i], chosen[j]);
            if (turn === null) continue;
            pairs++;
            const about = `${name}: ${chosen[i].about}, and ${chosen[j].about}`, r = mergeCode(base, each[i], each[j], { file: name });
            if (r.conflicts || r.broken.length || r.how !== 'structure') wrong.push(`${about}: ${r.conflicts} conflicts, by ${r.how} ${r.why} ${JSON.stringify(r.broken)}`);
            else if (JSON.stringify(said(r.text)) !== JSON.stringify(said(turn))) { const a = said(r.text), b = said(turn); wrong.push(`${about}: ${a.find((x) => !b.includes(x))} is not ${b.find((x) => !a.includes(x))}`); } else clean++;
        }
    }
    console.log(`  ${clean} of ${pairs} pairs`);
    check(pairs > 20 && !wrong.length, `${wrong.length} of ${pairs}: ${wrong.slice(0, 5).join('\n').slice(0, 4000)}`);
});

test('every file of the library read whole, and merged with itself changed at both ends', () => {
    const wrong = [];
    for (const dir of ['', 'js', 'cpp', 'merge', 'format', 'reader', 'python', 'go', 'changes', 'why', 'tests']) for (const f of fs.readdirSync(path.join(lib, dir))) {
        if (!/\.(?:js|md)$/.test(f)) continue;
        const base = fs.readFileSync(path.join(lib, dir, f), 'utf8').replace(/\r\n?/g, '\n'), js = f.endsWith('.js');
        const ours = js ? `// Ours.\n\n${base}` : `# Ours\n\n${base}`, theirs = js ? `${base}\nconst fromTheirs = 1;\n` : `${base}\n## From theirs\n\nText.\n`, want = js ? `${ours}\nconst fromTheirs = 1;\n` : `${ours}\n## From theirs\n\nText.\n`;
        const r = mergeCode(base, ours, theirs, { file: f });
        if (r.how !== 'structure' || r.text !== want) wrong.push(`${dir}/${f}: ${r.how} ${r.why}`);
    }
    check(!wrong.length, wrong.join('; '));
});

done('lib/code merge');
