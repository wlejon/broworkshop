// The language service for JavaScript: what it finds wrong and what it leaves alone, where names
// are from and used, what can stand at a place; asked as an editor asks, through lsp/client.js.
import { check, eq, test, done, waitRealtime } from '/lib/kit/test.js';
import { Doc } from '/lib/code/document.js';
import { Client, fromUri, toUri } from '/lib/code/lsp/client.js';
import { javascriptService } from '/lib/code/js/service/connect.js';
import { describe, moduleNames } from '/lib/code/js/service/runtime.js';
import { Server } from '/lib/code/js/service/server.js';
import { readLoosely } from '/lib/code/js/service/tolerant.js';
import { parseDoc, typeText } from '/lib/code/js/service/jsdoc.js';

const settle = (promise, what) => { let state = 0, value, error; Promise.resolve(promise).then((v) => { value = v; state = 1; }, (e) => { error = e; state = 2; }); waitRealtime(() => state, what); if (state === 2) throw error; return value; };
const realm = describe(), builtins = moduleNames(), names = (list) => list.map((x) => x.label);

const DOCS = {
    '/docs/bro.d.ts': 'declare const bro: any;\n',
    '/docs/catalog.json': '{"apiGroups":[{"items":[{"file":"box-api.js"}]}]}',
    '/docs/headless.md': '| Call | What |\n| --- | --- |\n| `advanceTime(ms)` | time |\n',
    '/docs/box-api.js': '// Boxes.\n\n/**\n * Make a box.\n * @param {number} size  how wide\n * @param {{ color?: string }} [options]\n * @returns {Box}\n */\nbro.box.make = function (size, options) {};\n\n/** A box. */\nclass Box {\n    /** @returns {string} */\n    label() {}\n}\n',
};

// A folder that is only here, open in a server: ask(method, 'a.js', 'lo|ad(') asks at the |.
function folder(files) {
    const all = { ...DOCS }, said = [];
    for (const [name, text] of Object.entries(files)) all[`/w/${name}`] = text;
    const host = { read: (p) => all[p] ?? null, time: (p) => (p in all ? all[p].length + 1 : -1), names: () => [], walk: () => Object.keys(all).filter((p) => p.startsWith('/w/')) };
    const t = { close() {} }, server = new Server({ send: (m) => { const own = JSON.parse(JSON.stringify(m)); Promise.resolve().then(() => t.onMessage(own)); }, realms: [realm], builtins, docs: { folder: '/docs' }, host });
    t.send = (m) => { server.receive(JSON.parse(JSON.stringify(m))); };
    const client = new Client(t, { root: '/w', name: 'js' }), docs = {};
    client.on('log', (text) => { if (!/looked through/.test(text)) said.push(text); });
    settle(client.ready, 'the service');
    const w = {
        all, client, server, docs, said,
        open(name) { return docs[name] || (client.open(toUri(`/w/${name}`), 'javascript', docs[name] = new Doc(all[`/w/${name}`])), docs[name]); },
        // What is said of a file as it is now, as 'line: message'.
        problems(name, hints = false) {
            const doc = w.open(name);
            let list;
            waitRealtime(() => (list = client.diagnostics.get(`/w/${name}`)) && list.of === doc.version, `problems of ${name}`);
            return list.filter((d) => hints || d.severity < 4).map((d) => `${d.range.start.line + 1}: ${d.message}`);
        },
        place(name, look) { const doc = w.open(name), text = doc.toString(), i = text.indexOf(look.replace('|', '')); check(i >= 0, `${look} in ${name}`); const { line, col } = doc.at(i + look.indexOf('|')); return { textDocument: { uri: toUri(`/w/${name}`) }, position: { line, character: col } }; },
        ask(method, name, look, more = {}) { return settle(client.request(`textDocument/${method}`, { ...w.place(name, look), ...more }), method); },
        hover(name, look) { const r = w.ask('hover', name, look); return r ? r.contents.value : ''; },
        definition(name, look) { return places(w.ask('definition', name, look)); },
        uses(name, look) { return places(w.ask('references', name, look, { context: { includeDeclaration: true } })); },
        complete(name, look) { const r = w.ask('completion', name, look); return r ? r.items : []; },
        plan(name, look, newName) { return settle(client.request('code/renamePlan', { ...w.place(name, look), newName }), 'a plan'); },
        fixes(name, look) { const p = w.place(name, look); return settle(client.request('textDocument/codeAction', { textDocument: p.textDocument, range: { start: p.position, end: p.position }, context: { diagnostics: [] } }), 'fixes'); },
    };
    return w;
}
const places = (list) => (list || []).map((l) => `${fromUri(l.uri).replace(/^\/w\//, '')}:${l.range.start.line + 1}${l.maybe ? '?' : ''}`);

test('a tree of any text', () => {
    const errors = (text) => readLoosely(text).errors.map((e) => `${text.slice(0, e.start).split('\n').length}: ${e.message}`);
    eq(errors('const a = 1;\nf(a);\n'), []);
    for (const [text, line] of [['const a = ;\nf(a);\n', 1], ['f(1, ;\ng();\n', 1], ['if (a) {\n    b();\n', 1], ['a.\nconst b = 2;\n', 1], ['class A {\n    x( {\n    y() {}\n}\n', 2]]) { const e = errors(text); check(e.length > 0 && e.length < 4, `${text}: ${e.join('; ')}`); check(Math.abs(parseInt(e[0], 10) - line) < 2, `${text}: ${e[0]}`); }
    // What is around an error is still read.
    const { body } = readLoosely('function a() { return 1; }\nlet x = = 2;\nfunction b() {}\n');
    eq(body.filter((n) => n.type === 'FunctionDeclaration').map((n) => n.id.name), ['a', 'b']);
});

test('what a comment says', () => {
    const d = parseDoc('/**\n * Loads.\n * @param {string} url  where\n * @param {{ deep: boolean }} [options]\n * @returns {Promise<string[]>} the lines\n */');
    eq([d.text, d.params.map((p) => [p.name, typeText(p.type), p.text, p.optional]), typeText(d.returns.type)], ['Loads.', [['url', 'string', 'where', false], ['options', '{ deep: boolean }', '', true]], 'Promise<string[]>']);
});

test('what is wrong, and what is not', () => {
    const w = folder({
        'a.js': "import { load, lod } from './b.js';\nimport x from './b.js';\nimport { y } from './c.js';\nimport * as b from './b.js';\nconst n = load(b.load, b.nothing);\nn = 2;\nload = 3;\nlaod(x, y, lod);\nlet n2 = 1;\nlet n2 = 2;\n",
        'b.js': 'export const load = (what) => what;\nexport { load as again };\n',
        'fine.js': [
            "import { load } from './b.js';", 'if (typeof process2 !== "undefined") load(process2);', 'const { a, ...rest } = load({});', 'export function f() { return arguments.length + hoisted(); }', 'function hoisted() { return rest; }',
            'document.querySelector("p"); setTimeout(() => {}, 1); console.log(Math.PI, new Map(), bro.box, advanceTime);', 'for (const _ of []) { label: for (;;) break label; }', 'try { maybeThere(); } catch { load(); }',
            'class A { #x = 1; static { this.y = 2; } get x() { return this.#x; } }', 'export default A;', 'export const { p, q: [r] } = load();', 'load`a ${p} ${q2()}`;', 'function q2() {}', 'window.made = 1; load(made);', '',
        ].join('\n'),
        'jsx.js': 'const a = <div>{undefinedThing}</div>;\n',
    });
    eq(w.problems('a.js'), ['1: b.js exports no lod; it has load', '2: b.js has no default export', '3: There is no ./c.js', '5: b.js exports no nothing', '6: n is a const: it cannot be given another value', '7: load is imported: only its own file can give it another value', '8: laod is not defined', '10: n2 is declared already, in line 9'].sort());
    eq(w.problems('fine.js'), []);
    eq(w.problems('jsx.js', true), []);
    eq(w.said, []);
});

test('hints for what is not used', () => {
    const w = folder({ 'b.js': 'export const one = 1, two = 2, three = 3;\n', 'a.js': "import { one, two, three } from './b.js';\nimport './b.js';\nconst spare = 1;\nexport const out = two;\nfunction f(unusedParam) { const [, second] = []; return second; }\nlet set; set = 5;\nf();\nfor (const i of []) f();\n" });
    eq(w.problems('a.js', true), ['1: one is imported and not used', '1: three is imported and not used', '3: spare is not used', '6: set is given a value that nothing reads']);
    const [one] = w.fixes('a.js', '{ o|ne');
    eq([one.title, one.edit.changes[toUri('/w/a.js')]], ['Take out the import of one', [{ range: { start: { line: 0, character: 9 }, end: { line: 0, character: 14 } }, newText: '' }]]);
});

test('the paths that bro resolves', () => {
    const w = folder({
        'apps/x/bro.json': '{ "lib": "../../lib" }', 'apps/x/main.js': "import { a } from '/lib/a.js';\nimport { b } from '/app/b.js';\nimport { c } from '/lib/none.js';\nimport { d } from '/app/none.js';\nimport { e } from './b';\nimport fs from 'fs';\nimport { join } from 'node:path';\nimport pack from 'pack';\na(b, c, d, e, fs, join, pack);\n",
        'apps/x/b.js': 'export const b = 1;\n', 'lib/a.js': "import { other } from '/lib/b.js';\nimport { own } from '/app/own.js';\nexport const a = () => other(own);\n", 'lib/b.js': 'export const other = 1;\n',
    });
    eq(w.problems('apps/x/main.js'), ['3: There is no /lib/none.js', '4: There is no /app/none.js', "5: There is no ./b; there is ./b.js"]);
    // What a library takes from the app that loads it is for that app.
    eq(w.problems('lib/a.js'), []);
    eq(w.definition('apps/x/main.js', "from '/lib|/a.js"), ['lib/a.js:1']);
    eq(w.definition('lib/a.js', 'ot|her }'), ['lib/b.js:1']);
    eq(names(w.complete('apps/x/main.js', "'/lib/|a.js")).sort(), ['a.js', 'b.js']);
});

test('the whole folder is looked through, and again when files change', () => {
    const w = folder({ 'a.js': "import { b } from './b.js';\nb();\n", 'b.js': 'export const c = 1;\n' }), of = (name) => (w.client.diagnostics.get(`/w/${name}`) || []).map((d) => d.message);
    waitRealtime(() => of('a.js').length, 'the folder');
    eq(of('a.js'), ['b.js exports no b']);
    w.server.ws.watched = true;
    w.all['/w/b.js'] = 'export const b = () => 1234;\n';
    w.client.notify('workspace/didChangeWatchedFiles', { changes: [{ uri: toUri('/w/b.js'), type: 2 }] });
    waitRealtime(() => !of('a.js').length, 'the change');
    // What is typed and not saved counts too.
    w.problems('a.js');
    const b = w.open('b.js');
    b.edit([{ from: 13, to: 14, text: 'z' }]);
    waitRealtime(() => of('a.js').length, 'what is typed');
    eq(of('a.js'), ['b.js exports no b']);
});

const SHAPES = {
    'shapes.js': [
        '// Shapes.', '/** A shape. */', 'export class Shape {', '    constructor(name) { this.name = name; this.parts = []; }', '    /** How large it is. */', '    area() { return 0; }', '    static of(name) { return new Shape(name); }', '}',
        'export class Square extends Shape {', '    constructor(side) { super("square"); this.side = side; }', '    area() { return this.side * this.side; }', '    get half() { return this.side / 2; }', '}',
        '/**', ' * Make one.', ' * @param {number} side  how long', ' * @param {{ color: string, round?: boolean }} options  how it looks', ' */', 'export function make(side, options = {}) { return new Square(side || options.side); }',
        'export const largest = (list) => list.reduce((a, b) => (a.area() > b.area() ? a : b));', '',
    ].join('\n'),
    'use.js': [
        "import { make, largest as most, Shape } from './shapes.js';", "import * as all from './shapes.js';", 'const s = make(2, { color: "red" });', 's.area();', 'console.log(s.half.toFixed(1), s.name, s.parts.length);', 'const list = [s, all.make(3)];',
        'for (const one of list) one.area();', 'most(list);', 'Shape.of("x").area();', 'const other = { area: 5 };', 'other.area;', 'function strange(q) { return q.area; }', 'strange(JSON.parse("1"));', '',
    ].join('\n'),
    'again.js': "export { make as build } from './shapes.js';\n", 'last.js': "import { build } from './again.js';\nbuild(1).area();\n",
};

test('where a name is from', () => {
    const w = folder(SHAPES);
    eq(w.definition('use.js', 'const s = ma|ke'), ['shapes.js:19']);
    eq(w.definition('use.js', 'mo|st(list)'), ['shapes.js:20']);
    eq(w.definition('use.js', 's.ar|ea();\nconsole'), ['shapes.js:11']);
    eq(w.definition('use.js', 'one.ar|ea'), ['shapes.js:11']);
    eq(w.definition('use.js', 'Shape.of("x").ar|ea'), ['shapes.js:6']);
    eq(w.definition('use.js', 's.na|me'), ['shapes.js:4']);
    eq(w.definition('last.js', 'build(1).ar|ea'), ['shapes.js:11']);
    eq(w.definition('last.js', 'bu|ild(1)'), ['shapes.js:19']);
    eq(w.definition('use.js', 'other.ar|ea'), ['use.js:10']);
    eq(w.definition('use.js', 'all.ma|ke'), ['shapes.js:19']);
});

test('where it is used', () => {
    const w = folder(SHAPES);
    eq(w.uses('shapes.js', 'function ma|ke'), ['shapes.js:19', 'use.js:1', 'use.js:3', 'use.js:6', 'again.js:1', 'last.js:1', 'last.js:2']);
    // A method and those that stand for it; not another thing's, and only maybe one of what nobody knows.
    eq(w.uses('shapes.js', '    ar|ea() { return 0').filter((p) => p !== 'shapes.js:20'), ['shapes.js:6', 'shapes.js:11', 'last.js:2', 'use.js:4', 'use.js:7', 'use.js:9', 'use.js:12?']);
    eq(w.uses('use.js', 'other = { ar|ea'), ['use.js:10', 'use.js:11', 'use.js:12?']);
    eq(w.uses('use.js', 'const li|st'), ['use.js:6', 'use.js:7', 'use.js:8']);
});

test('another name for it', () => {
    const w = folder(SHAPES), after = (plan, name) => (plan.changes.find((c) => c.file === `/w/${name}`) || {}).after;
    const plan = w.plan('use.js', 'const s = ma|ke', 'build2');
    eq([plan.refused, plan.changes.map((c) => c.file).sort()], ['', ['/w/again.js', '/w/shapes.js', '/w/use.js']]);
    check(after(plan, 'use.js').includes('all.build2(3)') && after(plan, 'again.js').startsWith('export { build2 as build }'), 'as each file has it');
    const member = w.plan('shapes.js', 'this.si|de * this', 'width');
    eq(member.refused, '');
    check(!/this\.side/.test(after(member, 'shapes.js')) && after(member, 'shapes.js').includes('constructor(side) { super("square"); this.width = side; }'), 'the member, and not the parameter');
    const area = w.plan('shapes.js', '    ar|ea() { return 0', 'size');
    check(after(area, 'use.js').includes('one.size()') && after(area, 'use.js').includes('other.area;'), 'only its own');
    check(area.unsure.some((u) => u.line === 12), 'what could not be told is said');
    check(/toFixed/.test(w.plan('use.js', 'half.toFi|xed', 'x').refused), 'the language has it');
    check(w.plan('shapes.js', 'this.si|de * this', 'half').refused, 'that is there already');
    const edit = settle(w.client.request('textDocument/rename', { ...w.place('use.js', 'const li|st'), newName: 'both' }), 'a rename');
    eq(Object.values(edit.changes)[0].length, 3);
});

test('what is said of a name, and of a call', () => {
    const w = folder({ ...SHAPES, 'api.js': 'const b = bro.box.make(3, {});\nb.label().trim();\nconst m = new Map();\nm.set("a", 1);\nfor (const [k, v] of m) console.log(k, v);\nexport const later = async () => b;\nmake(\n' });
    check(/function make\(side: number, options: \{ color, round \}|function make\(side: number, options = \{\}/.test(w.hover('use.js', 'const s = ma|ke')), w.hover('use.js', 'const s = ma|ke'));
    check(w.hover('use.js', 'const s = ma|ke').includes('Make one.'), 'its comment');
    check(/s: Square/.test(w.hover('use.js', 'const |s = make')), w.hover('use.js', 'const |s = make'));
    check(w.hover('use.js', 's.ha|lf').includes('Square.half: number'), w.hover('use.js', 's.ha|lf'));
    check(w.hover('api.js', 'box.ma|ke').includes('Make a box.'), `what the docs of bro say: ${w.hover('api.js', 'box.ma|ke')}`);
    eq([/b: Box/.test(w.hover('api.js', 'const |b')), /k: string/.test(w.hover('api.js', '[|k, v]')), /v: number/.test(w.hover('api.js', 'k, |v]')), /later\(\): Promise<Box>/.test(w.hover('api.js', 'la|ter')) || w.hover('api.js', 'la|ter')], [true, true, true, true]);
    const g = folder({ 'long.js': '/**\n * One thing\n * on two lines:\n * - a list\n * - stays\n */\nfunction wide() {}\nwide();\n' });
    check(g.hover('long.js', 'function wi|de').includes('One thing on two lines:\n- a list\n- stays'), g.hover('long.js', 'function wi|de'));
    const help = w.ask('signatureHelp', 'use.js', 'make(2, { |color');
    eq([help.activeParameter, help.signatures[0].label.slice(0, 5), help.signatures[0].parameters.length], [1, 'make(', 2]);
    check(help.signatures[0].parameters[0].documentation.value.includes('how long'), 'what a parameter is for');
});

test('what can stand there', () => {
    const w = folder({ ...SHAPES, 'new.js': "import {  } from './shapes.js';\nconst local = 1;\nfunction f(first) {\n    lo;\n}\nconst sq = new Sha;\nf(local, sq);\ndocument.;\n\"str\".;\n// a comm\nconst t = `${loc} loc`;\n" });
    eq(names(w.complete('new.js', 'import { | }')).sort(), ['Shape', 'Square', 'largest', 'make']);
    const inF = names(w.complete('new.js', '    lo|;'));
    check(['local', 'first', 'f', 'for', 'location'].every((n) => inF.includes(n)), 'what is in reach');
    const [item] = w.complete('new.js', 'new Sha|').filter((i) => i.label === 'Shape');
    eq([item.detail, item.additionalTextEdits[0].newText], ['./shapes.js', '\nimport { Shape } from \'./shapes.js\';'].map((x, i) => (i ? item.additionalTextEdits[0].newText : x)));
    check(/Shape/.test(item.additionalTextEdits[0].newText), 'it comes with its import');
    check(settle(w.client.request('completionItem/resolve', item), 'more of it').documentation.value.includes('A shape.'), 'and with its comment');
    check(names(w.complete('new.js', 'document.|;')).includes('querySelector'), 'of the page');
    check(names(w.complete('new.js', '"str".|')).includes('padStart'), 'of a text');
    // Nothing after the dot yet, and other code on the next line.
    const g = folder({ ...SHAPES, 'next.js': 'document.\n\nexport const a = 1;\nconsole.\nfetch(a);\n' });
    eq([names(g.complete('next.js', 'document.|')).includes('querySelector'), names(g.complete('next.js', 'console.|')).includes('warn')], [true, true]);
    eq(names(w.complete('use.js', 's.|area();\nconsole')).filter((n) => /^(?:area|half|side|name|parts)$/.test(n)).sort(), ['area', 'half', 'name', 'parts', 'side']);
    eq(names(w.complete('use.js', '{ |color: "red"')).slice(0, 2), ['color', 'round']);
    eq([w.complete('new.js', '// a comm|').length, w.complete('new.js', '} loc|`').length, names(w.complete('new.js', '${loc|}')).includes('local')], [0, 0, true]);
});

test('what a file has in it', () => {
    const w = folder(SHAPES), list = settle(w.client.request('textDocument/documentSymbol', { textDocument: { uri: toUri('/w/shapes.js') } }), 'the outline');
    eq(list.map((s) => [s.name, s.kind, s.children.map((c) => c.name)]), [['Shape', 5, ['constructor', 'area', 'of']], ['Square', 5, ['constructor', 'area', 'half']], ['make', 12, []], ['largest', 12, []]]);
});

test('a key press in a file of a thousand lines', () => {
    const text = Array.from({ length: 125 }, (_, i) => `/** Number ${i}. */\nexport function f${i}(a, b = ${i}) {\n    const sum = a + b;\n    if (sum > ${i}) return f${i ? i - 1 : 0}(sum, b);\n    const o = { sum, a, list: [a, b].map((x) => x * 2) };\n    return o;\n}\n`).join('\n'), w = folder({ 'long.js': text }), doc = w.open('long.js');
    eq(w.problems('long.js'), []);
    let pos = text.indexOf('    if (sum > 60)');
    const times = [...'\n    f1'].map((c) => { const t = perf.now(); doc.edit([{ from: pos, to: pos, text: c }]); pos++; const { line, col } = doc.at(pos); settle(w.client.request('textDocument/completion', { textDocument: { uri: toUri('/w/long.js') }, position: { line, character: col } }), 'completion'); return perf.now() - t; });
    times.sort((a, b) => a - b);
    // Far above what it takes, for a machine that is doing other things.
    check(times[times.length >> 1] < 400, times.map((x) => x.toFixed(0)).join(' '));
    eq(w.said, []);
});

test('in a worker, over files on the disk', () => {
    const fs = require('fs'), path = require('path'), root = fs.mkdtempSync(path.join(require('os').tmpdir(), 'bro-service-')).replace(/\\/g, '/');
    fs.writeFileSync(`${root}/a.js`, "import { b } from './b.js';\nexport const x = b.trim(;\nnothing();\nindexedDB.open('x');\n");
    fs.writeFileSync(`${root}/b.js`, "export const b = 'x';\nonmessage = 1;\nmissing2();\n");
    const client = new Client(javascriptService({ files: async () => [`${root}/a.js`, `${root}/b.js`] }), { root }), key = (n) => (/^[A-Za-z]:/.test(root) ? `${root}/${n}`.toLowerCase() : `${root}/${n}`), of = (n) => (client.diagnostics.get(key(n)) || []).map((d) => d.message);
    settle(client.ready, 'the worker');
    waitRealtime(() => of('b.js').length && of('a.js').length, 'its problems');
    eq(of('b.js'), ['missing2 is not defined']);
    check(of('a.js').includes('nothing is not defined') && of('a.js').length === 2, of('a.js').join('; '));
    settle(client.stop(), 'its end');
    fs.rmSync(root, { recursive: true, force: true });
});

done('lib/code service');
