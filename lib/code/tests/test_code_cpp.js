// C and C++ at the level of their text: what is declared where, another name for something, the #includes, and a
// function's two places.
import { check, eq, test, done, waitRealtime } from '/lib/kit/test.js';
import { counterpart, toDeclaration, toDefinition } from '/lib/code/cpp/declare.js';
import { includesOf, tidyIncludes } from '/lib/code/cpp/includes.js';
import { readCpp } from '/lib/code/cpp/read.js';
import { renameCpp } from '/lib/code/cpp/rename.js';
import { projectOf } from '/lib/code/js/project.js';
import { Names } from '/lib/code/names.js';

const settle = (promise, what = 'the plan') => { let state = 0, value, error; Promise.resolve(promise).then((v) => { value = v; state = 1; }, (e) => { error = e; state = 2; }); waitRealtime(() => state, what); if (state === 2) throw error; return value; };
const folder = (files) => { const names = new Names({ read: (f) => files[f] ?? null }); names.setFiles(Object.keys(files)); settle(names.whole(), 'the index'); return projectOf(names, { root: '/p' }); };
const offset = (text, what, nth = 0) => { let i = text.indexOf(what); while (nth--) i = text.indexOf(what, i + 1); check(i >= 0, `${what} is in the test's text`); return i; };
const made = (plan) => { check(!plan.refused, plan.refused); return Object.fromEntries(plan.changes.map((c) => [c.file, c.after])); };
const refused = (plan, re) => check(re.test(plan.refused), `refused with ${re}, not ${JSON.stringify(plan.refused)}: ${JSON.stringify(plan.changes.map((c) => c.after))}`);
const renamed = (text, what, to, nth = 0) => settle(renameCpp(folder({ '/p/a.cpp': text }), '/p/a.cpp', { at: offset(text, what, nth), to }));

test('what is declared, and in what', () => {
    const m = readCpp('#define MAX(a) (a)\nnamespace bro::gfx {\nenum class Mode : int { On, Off = 2 };\nenum Old { A, B };\nusing Row = std::vector<int>;\ntypedef unsigned (*Fn)(int);\ntemplate <typename T> class Box final : public Base<T>, Other {\npublic:\n    explicit Box(int n) : n_(n), v_{n} {}\n    ~Box();\n    bool operator<(const Box& o) const;\n    std::map<int, Row> rows() const { return {}; }\nprivate:\n    int n_ = 0, m_;\n    Row v_;\n};\nstatic int count(int a, const char* b = "x, y", ...);\nvoid Box2::run(int) { }\nstruct Fwd;\nextern int g;\n}\n');
    const all = m.decls.map((d) => `${d.kind} ${[...m.ownerOf(d), d.name].join('::')}`), has = (kind, path) => check(all.includes(`${kind} ${path}`), `${kind} ${path} is not in ${all.join(', ')}`);
    has('namespace', 'bro::gfx'); has('enumerator', 'bro::gfx::Mode::Off'); has('enumerator', 'bro::gfx::B'); has('type', 'bro::gfx::Row'); has('type', 'bro::gfx::Fn'); has('class', 'bro::gfx::Box');
    has('operator', 'bro::gfx::Box::operator'); has('method', 'bro::gfx::Box::rows'); has('field', 'bro::gfx::Box::m_'); has('function', 'bro::gfx::count'); has('method', 'bro::gfx::Box2::run'); has('variable', 'bro::gfx::g'); has('macro', 'MAX');
    eq(m.decls.find((d) => d.name === 'Box' && d.kind === 'class').bases, ['Base', 'Other']);
    eq(m.decls.find((d) => d.name === 'count').params.map((p) => [p.type, p.name]), [['int', 'a'], ['const char*', 'b'], ['...', '']]);
    eq([m.decls.find((d) => d.name === 'rows').type, m.decls.find((d) => d.name === 'rows').quals], ['std::map<int, Row>', 'const']);
    check(!m.odd && readCpp('void f() {').odd, 'brackets');
});

test('both sides of an #if', () => {
    const m = readCpp('#ifdef A\nvoid f(int a) {\n#else\nvoid f() {\n#endif\n    g();\n}\n#if B\nint x;\n#else\nint y;\n#endif\n');
    eq([m.odd, m.decls.filter((d) => d.scope === m.top).map((d) => d.name)], [false, ['f', 'x', 'y']]);
});

test('another name in a function', () => {
    const text = 'int n = 1;\nint f(int n) {\n    int k = n + ::n;\n    for (int i = 0; i < n; ++i) { int n = i; k += n; }\n    auto g = [n](int x) { return n + x; };\n    p->n = o.n;\n    return n + k;\n}\nint h() { return n; }\n';
    eq(made(renamed(text, 'n) {', 'size'))['/p/a.cpp'], 'int n = 1;\nint f(int size) {\n    int k = size + ::n;\n    for (int i = 0; i < size; ++i) { int n = i; k += n; }\n    auto g = [size](int x) { return size + x; };\n    p->n = o.n;\n    return size + k;\n}\nint h() { return n; }\n');
    refused(renamed(text, 'n) {', 'k'), /k is there already/);
    refused(renamed(text, 'n) {', 'class'), /word of the language/);
    eq(made(renamed('struct A { int x; A(int x) : x(x) { use(x); } };\n', 'x)', 'v')), { '/p/a.cpp': 'struct A { int x; A(int v) : x(v) { use(v); } };\n' }, 'a field and a parameter');
    eq(made(renamed('void f() { if (auto* a = get()) a->go(); else a = 0; const auto& [x, y] = p; use(x, y); try { g(); } catch (const E& e) { log(e); } }\n', 'x, y', 'z'))['/p/a.cpp'], 'void f() { if (auto* a = get()) a->go(); else a = 0; const auto& [z, y] = p; use(z, y); try { g(); } catch (const E& e) { log(e); } }\n');
});

const HEAD = '#pragma once\n\n#include "base.h"\n#include <vector>\n\nnamespace app {\n\n// A list of things.\nclass List : public Base {\npublic:\n    List();\n    int size() const;\n    void add(int x, bool front = false);\n    std::vector<int> all() const { return items_; }\n    void draw() override;\n\nprivate:\n    std::vector<int> items_;\n};\n\nint total(const List& l);\n\n}\n';
const SOURCE = '#include "list.h"\n\nnamespace app {\n\nList::List() {}\n\nint List::size() const { return (int)items_.size(); }\n\nint total(const List& l) { return l.size(); }\n\n}\n';
const FILES = {
    '/p/src/list.h': HEAD, '/p/src/list.cpp': SOURCE, '/p/src/base.h': '#pragma once\nnamespace app {\nstruct Base { virtual void draw(); };\n}\n',
    '/p/src/main.cpp': '#include "list.h"\n\nint main() {\n    app::List list;\n    list.add(1);\n    app::Base* b = &list;\n    b->draw();\n    return app::total(list);\n}\n',
    '/p/src/other.cpp': '#include "list.h"\nstruct Pen { void add(int); };\nvoid go(Pen& pen, app::List* l) {\n    pen.add(2);\n    l->add(3);\n    make().add(4);\n}\n',
};
const rename = (file, what, to, nth) => settle(renameCpp(folder(FILES), file, { at: offset(FILES[file], what, nth), to }));

test('another name in every file', () => {
    const cls = made(rename('/p/src/list.h', 'List :', 'Things'));
    check(!/\bList\b/.test(cls['/p/src/list.h'].replace(/\/\/.*/g, '')) && cls['/p/src/list.h'].includes('    Things();'), cls['/p/src/list.h']);
    check(cls['/p/src/list.cpp'].includes('Things::Things() {}') && cls['/p/src/main.cpp'].includes('app::Things list;') && cls['/p/src/other.cpp'].includes('app::Things* l'), JSON.stringify(cls));
    const plan = rename('/p/src/main.cpp', 'add(', 'append'), after = made(plan);
    check(after['/p/src/list.h'].includes('void append(int x') && after['/p/src/main.cpp'].includes('list.append(1)') && after['/p/src/other.cpp'].includes('l->append(3)'), JSON.stringify(after));
    check(after['/p/src/other.cpp'].includes('void add(int)') && after['/p/src/other.cpp'].includes('pen.add(2)') && after['/p/src/other.cpp'].includes('make().add(4)'), 'those of others stay');
    check(plan.unsure.some((u) => u.line === 6 && u.file === '/p/src/other.cpp'), `what cannot be told is said: ${JSON.stringify(plan.unsure)}`);
    const both = made(rename('/p/src/list.h', 'draw', 'paint'));
    check(both['/p/src/base.h'].includes('void paint()') && both['/p/src/list.h'].includes('void paint() override') && both['/p/src/main.cpp'].includes('b->paint()'), JSON.stringify(both));
    const fn = made(rename('/p/src/main.cpp', 'total', 'sum'));
    eq(Object.keys(fn).sort(), ['/p/src/list.cpp', '/p/src/list.h', '/p/src/main.cpp']);
    refused(rename('/p/src/list.h', 'add', 'size'), /already/);
});

test('includes', () => {
    const files = {
        '/p/src/color.h': '#pragma once\n#include "math.h"\nstruct Color { float r; };\n', '/p/src/math.h': '#pragma once\nstruct Vec { float x; };\nfloat dot(Vec a, Vec b);\n', '/p/src/log.h': '#pragma once\nvoid note(const char* s);\n', '/p/src/a.h': '#pragma once\nvoid paint();\n',
        '/p/src/a.cpp': '#include "a.h"\n#include "color.h"\n#include <string>\n#include <vector>\n\nvoid paint() {\n    Vec v;\n    std::vector<int> n;\n    std::sort(n.begin(), n.end());\n    note("x");\n}\n',
    };
    const project = folder(files), plan = settle(tidyIncludes(project, '/p/src/a.cpp')), after = made(plan)['/p/src/a.cpp'];
    eq(after, '#include "a.h"\n#include "log.h"\n#include "math.h"\n#include <vector>\n#include <algorithm>\n\n' + files['/p/src/a.cpp'].split('\n\n')[1]);
    eq([plan.removed, plan.added.sort()], [['color.h', 'string'], ['"log.h"', '"math.h"', '<algorithm>']]);
    eq(settle(includesOf(project, '/p/src/a.cpp')).map((i) => [i.source, i.uses]), [['a.h', ['paint']], ['color.h', []], ['string', []], ['vector', ['vector']]]);
    const passed = settle(tidyIncludes(project, '/p/src/color.h'));
    eq([passed.removed, passed.unsure.filter((u) => u.file === '/p/src/a.cpp').map((u) => [u.line, u.why])], [['math.h'], [[7, 'Vec came here by way of color.h, from math.h']]], 'who lived on what a header passed on');
    check(settle(tidyIncludes(folder({ ...files, '/p/src/a.cpp': after }), '/p/src/a.cpp')).refused.includes('Every #include is used'), 'once is enough');
});

test('a function\'s two places', () => {
    const project = folder(FILES), at = (file, what, nth) => ({ at: offset(FILES[file], what, nth) });
    const o = settle(counterpart(project, '/p/src/list.h', at('/p/src/list.h', 'size()')));
    eq([o.name, o.defined, o.other.file, o.other.line, o.differs], ['app::List::size', false, '/p/src/list.cpp', 7, false]);
    eq(settle(counterpart(project, '/p/src/list.cpp', at('/p/src/list.cpp', 'total'))).other.line, 21);
    const add = made(settle(toDefinition(project, '/p/src/list.h', at('/p/src/list.h', 'add('))));
    eq(add, { '/p/src/list.cpp': SOURCE.replace('items_.size(); }\n', 'items_.size(); }\n\nvoid List::add(int x, bool front) {\n}\n') });
    const all = made(settle(toDefinition(project, '/p/src/list.h', at('/p/src/list.h', 'all()'))));
    check(all['/p/src/list.h'].includes('    std::vector<int> all() const;\n') && all['/p/src/list.cpp'].includes('\n\nstd::vector<int> List::all() const { return items_; }\n'), JSON.stringify(all));
    refused(settle(toDefinition(project, '/p/src/list.h', at('/p/src/list.h', 'size()'))), /defined already/);

    const more = { ...FILES, '/p/src/list.cpp': SOURCE.replace('int List::size() const {', 'void List::clear(int from) { items_.resize(from); }\n\nlong List::size() const {') }, p2 = folder(more), from = (what) => ({ at: offset(more['/p/src/list.cpp'], what) });
    const clear = made(settle(toDeclaration(p2, '/p/src/list.cpp', from('clear('))));
    check(clear['/p/src/list.h'].includes('    List();\n    void clear(int from);\n    int size() const;\n'), clear['/p/src/list.h']);
    const size = settle(toDeclaration(p2, '/p/src/list.cpp', from('size() const')));
    check(made(size)['/p/src/list.h'].includes('    long size() const;\n'), JSON.stringify(size));
    const free = folder({ '/p/a.h': '#ifndef A_H\n#define A_H\nint one();\n#endif\n', '/p/a.cpp': '#include "a.h"\nint one() { return 1; }\nint two(int x) { return x; }\nstatic int own() { return 0; }\n' });
    const text = '#include "a.h"\nint one() { return 1; }\nint two(int x) { return x; }\nstatic int own() { return 0; }\n';
    eq(made(settle(toDeclaration(free, '/p/a.cpp', { at: text.indexOf('two') }))), { '/p/a.h': '#ifndef A_H\n#define A_H\nint one();\nint two(int x);\n#endif\n' });
    refused(settle(toDeclaration(free, '/p/a.cpp', { at: text.indexOf('own') })), /only for this file/);
});

done('lib/code cpp');
