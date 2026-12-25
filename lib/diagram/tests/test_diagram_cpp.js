// C++ as it is written: what a file says by itself, and what names mean across headers,
// namespaces and files for one system; CMake's files; and what is read once and kept.
//
// Run: scripts/validate.sh lib-tests

import { check, done, eq, test } from '/lib/kit/test.js';
import { diagram } from '/lib/diagram/index.js';
import { calls, classes, modules, Sources, targets } from '/lib/diagram/from-code/index.js';
import { cut, directives } from '/lib/diagram/from-code/cpp-tokens.js';
import { parseCode } from '/lib/diagram/from-code/cpp.js';
import { Index, linesOf, pack, unpack } from '/lib/diagram/from-code/store.js';

const joins = (s) => s.edges.map((e) => `${e.from} -> ${e.to}`).sort();
const drawn = (s, name) => { const f = diagram(s).check().filter((q) => q.severity === 'error'); check(!f.length, `${name}: ${f.slice(0, 4).map((q) => q.what).join(' | ')}`); };
const said = (u) => u.calls.map((c) => `${c.on}.${c.name}`);

// --- a file by itself --------------------------------------------------------------------------------

test('tokens: raw strings, comments, numbers, places', () => {
    eq(cut('a->b(R"x(no " )" )x", 1\'000u, .5f); // c\n  /* d\n */ e::f >> u8"g"').map((t) => t.t), ['a', '->', 'b', '(', 'R"x(no " )" )x"', ',', "1'000u", ',', '.5f', ')', ';', 'e', '::', 'f', '>', '>', 'u8"g"']);
    const [a, b] = cut('one\n   two'); eq([a.line, a.col, a.nl, b.line, b.col, b.nl], [0, 0, true, 1, 3, true]);
});
test('directives: includes, and only one side of an #if that is open in both', () => {
    const d = directives('#include <vector>\n  # include "a/b.h" // why\n#if 0\n#include "no.h"\n#endif\n#define X(a) \\\n  { a (\nint x;\n#ifdef A\nvoid one() {\n#else\nvoid two() {\n#endif\n}\n#if B\nint b;\n#else\nint c;\n#endif');
    eq(d.includes, [{ from: '<vector>', line: 0 }, { from: 'a/b.h', line: 1 }]); eq(d.text.split('\n').filter(Boolean), ['int x;', 'void one() {', '}', 'int b;', 'int c;']); eq(d.text.split('\n').length, 19, 'lines stay where they were');
});
test('classes, functions and tests in the many ways they are written', () => {
    const f = parseCode(`template <class T, int N = (3 > 2)> struct Pool final : Base<T>, private other::Thing { T items[N]; T* take(); };
bool operator==(const P& a, const P& b) { return same(a, b); }
auto f(int a) -> Pool<int>* { return nullptr; }
const char* text = R"x(void no() { gone(); })x";
typedef struct { int a; } Point;
enum class Mode : unsigned char { On = 1, Off };
BRO_API(void) exported(int x) { inner(x); }
namespace a::b { namespace { void hidden() {} } inline void seen() {} }
TEST(Store, Saves) { checks(); }
TEST_CASE("saves twice") { checks(); checks(); }
void run() { auto f = [&](Box& b) { b.turn(); }; f(); for (auto& [k, v] : table()) v.go(); int n = a < b; }
extern "C" { int plain(void) { return 1; } }
Late::Late(int n) : Base(n), size_{n}, name_("x") { start(); }
Late::~Late() = default;
int Late::count = 3;`, 'x.cpp');
    eq([...f.classes.keys()], ['Pool', 'Point', 'Mode']); eq(f.classes.get('Pool').base, ['Base', 'other::Thing']); eq(f.classes.get('Mode').members.map((m) => m.name), ['On', 'Off']);
    eq([...f.units.keys()], ['(top level)', 'operator==', 'f', 'exported', 'hidden', 'seen', 'Store.Saves', 'saves twice', 'run', 'plain']);
    eq([f.units.get('hidden').ns, f.units.get('hidden').local, f.units.get('seen').local], ['a::b', true, undefined]); eq(f.units.get('f').gives, 'Pool');
    eq(said(f.units.get('run')), ['b.turn', '.f', '.table', 'v.go']); eq(f.units.get('run').types.get('b'), 'Box'); eq(f.units.get('run').types.get('v'), '=table()'); eq(f.units.get('saves twice').calls.map((c) => c.n), [2]);
    eq(f.parts.map((p) => `${p.of} ${p.name}`), ['Late constructor']); eq(said(f.parts[0].unit), ['Base::.constructor', '.start']);
});
test('a broken file says less and stops nothing', () => { for (const t of ['class {', 'void f( {{{', '}}} int a;', 'template <', 'struct A : ', '#if\n#else', 'R"(', 'a::', 'operator', 'namespace']) parseCode(t, 'x.cpp'); });

// --- many files together --------------------------------------------------------------------------------

const APP = {
    'ui/box.h': `#pragma once
#include <memory>
#include <vector>
namespace ui {
class Canvas;
class Shape {
public:
    virtual ~Shape() = default;
    virtual void draw(Canvas& c) const = 0;
};
class Box : public Shape {
public:
    explicit Box(int w);
    void draw(Canvas& c) const override;
    Box* parent() const { return parent_; }
    void add(std::unique_ptr<Shape> s);
private:
    int w_ = 0;
    Box* parent_ = nullptr;
    std::vector<std::unique_ptr<Shape>> kids_;
};
std::unique_ptr<Box> make_box(int w);
}
`,
    'ui/box.cpp': `#include "box.h"
#include "canvas.h"
namespace ui {
static int half(int a) { return a / 2; }
Box::Box(int w) : w_(half(w)) {}
void Box::draw(Canvas& c) const {
    c.fill(w_);
    for (const auto& k : kids_) k->draw(c);
    if (parent()) parent_->parent()->add(nullptr);
}
void Box::add(std::unique_ptr<Shape> s) { kids_.push_back(std::move(s)); }
std::unique_ptr<Box> make_box(int w) { auto b = std::make_unique<Box>(half(w)); b->draw(Canvas{}); return b; }
}
`,
    'ui/canvas.h': '#pragma once\nnamespace ui { struct Canvas { void fill(int a); int used = 0; }; }\n',
    'ui/canvas_win32.cpp': '#include "canvas.h"\nvoid ui::Canvas::fill(int a) { used += a; }\n',
    'ui/canvas_linux.cpp': '#include "canvas.h"\nvoid ui::Canvas::fill(int a) { used -= a; }\n',
    'sys/clock.h': 'namespace sys { double now(); }\n',
    'sys/clock_win32.cpp': '#include "clock.h"\nnamespace sys { double now() { return 0; } }\n',
    'sys/clock_linux.cpp': '#include "clock.h"\nnamespace sys { double now() { return 1; } }\n',
    'other/box.h': 'namespace other { struct Box { void add(int a) {} }; }\n',
    'main.cpp': `#include <ui/box.h>
#include "sys/clock.h"
using namespace ui;
int main() {
    auto b = make_box(3);
    b->add(nullptr);
    auto p = b->parent();
    p->draw(*static_cast<Canvas*>(nullptr));
    sys::now();
    unheard(); b->nothing();
}
`,
};
test('includes, by quotes and by angles; the file of a header; what begins', () => {
    const s = modules(APP);
    eq(joins(s), ['main.cpp -> sys/clock.h', 'main.cpp -> ui/box.h', 'sys/clock_linux.cpp -> sys/clock.h', 'sys/clock_win32.cpp -> sys/clock.h', 'ui/box.cpp -> ui/box.h', 'ui/box.cpp -> ui/canvas.h', 'ui/canvas_linux.cpp -> ui/canvas.h', 'ui/canvas_win32.cpp -> ui/canvas.h']);
    eq(s.facts.entries, ['main.cpp'], 'a source whose header is used is no beginning'); eq([...s.facts.packages.keys()], ['std']); eq(s.facts.links.filter((l) => l.kind === 'body').map((l) => l.to).sort(), ['sys/clock_linux.cpp', 'sys/clock_win32.cpp', 'ui/box.cpp', 'ui/canvas_linux.cpp', 'ui/canvas_win32.cpp']);
    drawn(s, 'includes');
});
test('calls: through headers, namespaces, fields, auto, pointers and what holds them', () => {
    const s = calls(APP), to = s.facts.calls.map((l) => `${l.from} -> ${l.to}`);
    for (const want of [
        'ui/box.h/Box/constructor -> ui/box.cpp/half', 'ui/box.h/Box/draw -> ui/canvas.h/Canvas/fill', 'ui/box.h/Box/draw -> ui/box.h/Shape/draw', 'ui/box.h/Box/draw -> ui/box.h/Box/parent', 'ui/box.h/Box/draw -> ui/box.h/Box/add', 'ui/box.h/Shape/draw -> ui/box.h/Box/draw',
        'ui/box.cpp/make_box -> ui/box.h/Box/constructor', 'ui/box.cpp/make_box -> ui/box.h/Box/draw', 'ui/box.cpp/make_box -> ui/canvas.h/Canvas', 'main.cpp/main -> ui/box.cpp/make_box', 'main.cpp/main -> ui/box.h/Box/add', 'main.cpp/main -> ui/box.h/Box/draw', 'main.cpp/main -> sys/clock_win32.cpp/now', 'main.cpp/main -> sys/clock_linux.cpp/now',
    ]) check(to.includes(want), `${want} in ${to.join('; ')}`);
    check(!to.some((l) => /other\//.test(l)), 'the Box of another namespace is not meant'); check(s.facts.unknown >= 2, `what is not known is counted: ${s.facts.unknown}`);
    eq(s.facts.calls.find((l) => l.to === 'ui/canvas.h/Canvas/fill').file, 'ui/box.cpp', 'where the call is written'); drawn(s, 'calls');
});
test('classes: an interface, what it is the base of', () => {
    const s = classes(APP), shape = s.nodes.find((n) => n.id === 'ui/box.h/Shape');
    eq(joins(s), ['ui/box.h/Box -> ui/box.h/Shape']); check(/interface/.test(shape.detail), shape.detail); eq(s.nodes.map((n) => n.label).sort(), ['Box', 'Box', 'Canvas', 'Shape']); drawn(s, 'classes');
});
test('targets know their files, through GLOB too', () => {
    const s = targets({ 'CMakeLists.txt': 'project(P)\nfile(GLOB_RECURSE SRC CONFIGURE_DEPENDS ${CMAKE_CURRENT_SOURCE_DIR}/src/*.cpp)\nadd_library(core ${SRC})\nadd_executable(app main.cpp gone.cpp)\ntarget_sources(app PRIVATE more.cpp)\ntarget_link_libraries(app core)\n', 'src/a.cpp': '', 'src/deep/b.cpp': '', 'src/b.h': '', 'main.cpp': '', 'more.cpp': '' }), of = (n) => s.facts.targets.find((t) => t.name === n).files.slice().sort();
    eq(of('core'), ['src/a.cpp', 'src/deep/b.cpp']); eq(of('app'), ['main.cpp', 'more.cpp']); eq(joins(s), ['app -> core']);
});

// --- kept ---------------------------------------------------------------------------------------------------

test('facts go to text and come back', () => {
    for (const [path, text] of Object.entries(APP)) { const once = JSON.stringify(pack(parseCode(text, path))); eq(JSON.stringify(pack(unpack(JSON.parse(once)))), once, path); }
    eq([linesOf(''), linesOf('a'), linesOf('a\n'), linesOf('a\nb')], [0, 1, 1, 2]);
});
test('a folder is read once, and then only what changed', () => {
    const fs = require('fs'), path = require('path'), root = path.join(require('os').tmpdir(), `bro-diagram-index-${Date.now()}`).replace(/\\/g, '/'), src = `${root}/src`, kept = `${root}/kept`;
    try {
        for (const [p, t] of Object.entries(APP)) { fs.mkdirSync(path.dirname(`${src}/${p}`), { recursive: true }); fs.writeFileSync(`${src}/${p}`, t); }
        const read = () => { const s = Sources.folder(src), i = new Index(s, kept, { least: 0 }).all(); return [i.fresh, i.known, calls(s).facts.calls.map((l) => `${l.from} -> ${l.to}:${l.line}`).sort()]; }, n = Object.keys(APP).length;
        const [f1, k1, c1] = read(), [f2, k2, c2] = read();
        eq([f1, k1, f2, k2], [n, 0, 0, n]); eq(c2, c1, 'the same calls'); check(c1.length > 10, `${c1.length} calls`);
        fs.writeFileSync(`${src}/main.cpp`, '#include "ui/box.h"\nint main() { ui::make_box(1); }\n'); fs.rmSync(`${src}/other/box.h`);
        const [f3, k3, c3] = read();
        eq([f3, k3], [1, n - 2]); check(c3.includes('main.cpp/main -> ui/box.cpp/make_box:2') && !c3.some((l) => /clock_win32.cpp\/now/.test(l)), c3.join('; '));
        eq(fs.readdirSync(kept).map((f) => f.replace(/-\w+\.txt$/, '')).sort(), ['index', 'list'], 'the index and its short list, and no half of one');
    } finally { try { fs.rmSync(root, { recursive: true, force: true }); } catch { /* a folder of the system's own for such */ } }
});

done('lib/diagram C++');
