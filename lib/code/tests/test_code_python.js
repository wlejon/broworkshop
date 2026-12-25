// Python and Go at the level of their text: what is declared where, another name for something, the imports, and code by its form.
import { check, eq, test, done, waitRealtime } from '/lib/kit/test.js';
import { importsOfGo, tidyGo } from '/lib/code/go/imports.js';
import { readGo } from '/lib/code/go/read.js';
import { renameGo } from '/lib/code/go/rename.js';
import { projectOf } from '/lib/code/js/project.js';
import { Names } from '/lib/code/names.js';
import { importsOfPython, tidyPython } from '/lib/code/python/imports.js';
import { readPython } from '/lib/code/python/read.js';
import { renamePython } from '/lib/code/python/rename.js';
import { replaceForm, searchForm } from '/lib/code/reader/form.js';
import { outlineOf } from '/lib/code/source.js';

const settle = (promise, what = 'the plan') => { let state = 0, value, error; Promise.resolve(promise).then((v) => { value = v; state = 1; }, (e) => { error = e; state = 2; }); waitRealtime(() => state, what); if (state === 2) throw error; return value; };
const folder = (files) => { const names = new Names({ read: (f) => files[f] ?? null }); names.setFiles(Object.keys(files)); settle(names.whole(), 'the index'); return projectOf(names, { root: '/p' }); };
const offset = (text, what, nth = 0) => { let i = text.indexOf(what); while (nth--) i = text.indexOf(what, i + 1); check(i >= 0, `${what} is in the test's text`); return i; };
const made = (plan) => { check(!plan.refused, plan.refused); return Object.fromEntries(plan.changes.map((c) => [c.file, c.after])); };
const refused = (plan, re) => check(re.test(plan.refused), `refused with ${re}, not ${JSON.stringify(plan.refused)}: ${JSON.stringify(plan.changes.map((c) => c.after))}`);
const text = (...lines) => lines.join('\n') + '\n';

// ── Python ──────────────────────────────────────────────────────────────────

const PY = '/p/a.py', python = (body, what, to, nth) => settle(renamePython(folder({ [PY]: body }), PY, { at: offset(body, what, nth), to }));

test('Python: what is declared, and in what', () => {
    const body = text('import os, a.b as c', 'from .x import (y, z as w)', '', 'LIMIT: int = 3', 'one, (two, *three) = f()', '', '@deco(1)', 'class Box(Base, meta=M):', '    size = 0', '    def __init__(self, n, *rest, key="a, b", **more) -> None:', '        self.n = n', '        self.items: list[int] = [i for i in rest]', '', '    @property', '    async def wide(self): return self.n', '', 'def run(a, b=lambda q: q):', '    def inner(): pass', '    if (m := a): use(m)', '    with open(a) as f, g() as (h, i): pass', '');
    const m = readPython(body), all = m.decls.map((d) => `${d.kind} ${m.ownerOf(d).concat(d.name).join('.')}`), has = (one) => check(all.includes(one), `${one} is not in ${all.join(', ')}`);
    for (const one of ['import os', 'import c', 'import y', 'import w', 'variable LIMIT', 'variable two', 'variable three', 'class Box', 'variable Box.size', 'method Box.__init__', 'field Box.n', 'field Box.items', 'method Box.wide', 'function run', 'function run.inner', 'variable run.m', 'variable run.f', 'variable run.i']) has(one);
    eq(m.decls.find((d) => d.name === '__init__').params.map((p) => [p.star, p.name, p.value ? m.textOf(...p.value) : '']), [['', 'self', ''], ['', 'n', ''], ['*', 'rest', ''], ['', 'key', '"a, b"'], ['**', 'more', '']]);
    check(!m.odd && readPython('def f(\n').odd, 'brackets');
    eq(outlineOf(body, PY).filter((d) => d.takes !== null || d.kind === 'class').map((d) => [d.within, d.name, d.line, d.end, d.takes]), [['', 'Box', 7, 15, null], ['Box', '__init__', 10, 12, 'self, n, *rest, key="a, b", **more'], ['Box', 'wide', 14, 15, 'self'], ['', 'run', 17, 20, 'a, b=lambda q: q']]);
});

test('Python: another name in a function', () => {
    const body = text('n = 1', 'def f(n, g=n):', '    k = [n for n in range(n)]', '    def h():', '        nonlocal n', '        n += 1', '    print(f"{n} n {n + 1!r:>{n}} {{n}}", x.n, d(n=n))', '    return lambda n: n', 'f(n=2)', 'f(1).n');
    eq(made(python(body, 'n, g', 'size'))[PY], text('n = 1', 'def f(size, g=n):', '    k = [n for n in range(size)]', '    def h():', '        nonlocal size', '        size += 1', '    print(f"{size} n {size + 1!r:>{size}} {{n}}", x.n, d(n=size))', '    return lambda n: n', 'f(size=2)', 'f(1).n'));
    refused(python(body, 'n, g', 'k'), /k is there already/);
    refused(python(body, 'n, g', 'range'), /range is used at line 3/);
    refused(python(body, 'n, g', 'lambda'), /word of the language/);
    eq(made(python(text('def f():', '    global count', '    count += 1', 'count = 0'), 'count', 'total'))[PY], text('def f():', '    global total', '    total += 1', 'total = 0'));
});

const APP = {
    '/p/app/__init__.py': "from .shapes import Shape, area\n__all__ = ['Shape', 'area']\n",
    '/p/app/shapes.py': text('import math', '', 'class Shape:', '    """A Shape."""', '    def __init__(self, name):', '        self.name = name', '    def area(self): return 0', '', 'class Circle(Shape):', '    def __init__(self, r):', '        super().__init__("circle")', '        self.r = r', '    def area(self):', '        return math.pi * self.r ** 2', '', 'def area(shape: "Shape") -> float:', '    return shape.area()'),
    '/p/app/draw.py': text('from app.shapes import Circle, area as size', 'from . import shapes', '', 'def draw(c: Circle, other):', '    print(c.area(), size(c), shapes.area(c), other.area())', '    return shapes.Shape("x")'),
    '/p/main.py': text('import app.shapes', 'from app import *', '', 'class Field:', '    def area(self): return 1', '', 's = app.shapes.Circle(2)', 'print(s.area(), area(s), Field().area(), getattr(s, "area"))'),
};
const inApp = (file, what, to, nth) => settle(renamePython(folder(APP), file, { at: offset(APP[file], what, nth), to }));

test('Python: another name in every file', () => {
    const plan = inApp('/p/app/shapes.py', 'area(shape', 'surface'), fn = made(plan);
    eq([fn['/p/app/__init__.py'], fn['/p/app/shapes.py']], ["from .shapes import Shape, surface\n__all__ = ['Shape', 'surface']\n", APP['/p/app/shapes.py'].replace('def area(shape', 'def surface(shape')]);
    eq(fn['/p/app/draw.py'], APP['/p/app/draw.py'].replace('area as size', 'surface as size').replace('shapes.area', 'shapes.surface'));
    eq(fn['/p/main.py'], APP['/p/main.py'].replace(' area(s)', ' surface(s)'));
    const cls = made(inApp('/p/app/draw.py', 'Shape("x")', 'Form'));
    eq([cls['/p/app/draw.py'].includes('shapes.Form("x")'), cls['/p/app/shapes.py']], [true, APP['/p/app/shapes.py'].replace('class Shape', 'class Form').replace('(Shape)', '(Form)').replace('"Shape"', '"Form"')]);
    const own = inApp('/p/app/shapes.py', 'area(self', 'cover'), method = made(own);
    eq(method['/p/app/shapes.py'], APP['/p/app/shapes.py'].replaceAll('def area(self)', 'def cover(self)').replace('shape.area()', 'shape.cover()'));
    eq([method['/p/app/draw.py'], method['/p/main.py']], [APP['/p/app/draw.py'].replace('c.area()', 'c.cover()'), APP['/p/main.py'].replace('s.area()', 's.cover()')]);
    check(own.unsure.some((u) => u.file === '/p/app/draw.py' && /not said here/.test(u.why)), JSON.stringify(own.unsure));
    refused(inApp('/p/app/shapes.py', 'name = name', '__init__'), /already/);
    refused(inApp('/p/app/shapes.py', 'pi', 'tau'), /not declared in a file that is here/);
});

test('Python: what a class has', () => {
    const body = text('from dataclasses import dataclass', '@dataclass', 'class Point:', '    x: int = 0', '    def moved(self, by): return Point(x=self.x + by)', 'def go(p: "Point | None", q):', '    p.x = q.x', '    return [Point(x=1)][0].x');
    const plan = python(body, 'x: int', 'left'), after = made(plan)[PY];
    eq(after, body.replace('    x: int', '    left: int').replace('x=self.x', 'left=self.left').replace('p.x = q.x', 'p.left = q.left').replace('x=1', 'left=1').replace('[0].x', '[0].left'));
    const keyword = text('class A:', '    def put(self, item, at=0): return item', 'a = A()', 'a.put(item=1)', 'b.put(item=2)');
    const p2 = python(keyword, 'item, at', 'thing');
    eq([made(p2)[PY], p2.unsure.length], [keyword.replace('item, at', 'thing, at').replace('return item', 'return thing').replace('a.put(item=1)', 'a.put(thing=1)'), 0]);
});

test('Python: imports', () => {
    const files = {
        '/p/pkg/__init__.py': '', '/p/pkg/tools.py': text('LIMIT = 3', 'def clean(x): return x'), '/p/pkg/other.py': text('import numpy as np', 'print(np.zeros(3))'),
        '/p/pkg/work.py': text('"""Work."""', 'import os, sys', 'import json', 'from typing import (', '    Any,', '    List,', '    Dict,', ')', 'try:', '    import fast', 'except ImportError:', '    fast = None', '', '', 'def go(x: "List[int]") -> Dict:', '    p = Path(os.getcwd())', '    return np.array(clean(re.sub("a", "b", x)))'),
    };
    const project = folder(files), plan = settle(tidyPython(project, '/p/pkg/work.py'));
    eq(made(plan)['/p/pkg/work.py'], text('"""Work."""', 'import os', 'import re', 'from pathlib import Path', 'from typing import (', '    List,', '    Dict,', ')', '', 'import numpy as np', '', 'from pkg.tools import clean', 'try:', '    import fast', 'except ImportError:', '    fast = None', '', '', 'def go(x: "List[int]") -> Dict:', '    p = Path(os.getcwd())', '    return np.array(clean(re.sub("a", "b", x)))'));
    eq([plan.removed, plan.unsure.length], [['sys', 'json', 'typing.Any'], 1], 'and what may not be there is only told of');
    eq(settle(importsOfPython(project, '/p/pkg/work.py')).map((i) => [i.module, i.name, i.uses]).slice(0, 3), [['os', '', 1], ['sys', '', 0], ['json', '', 0]]);
    check(/Every import is used/.test(settle(tidyPython(project, '/p/pkg/other.py')).refused), 'nothing to do');
    const only = { '/p/a.py': text('from x import T', 'if TYPE:', '    import gone', '', '', 'def f(): return T') };
    eq(made(settle(tidyPython(folder(only), '/p/a.py')))['/p/a.py'], text('from x import T', 'if TYPE:', '    pass', '', '', 'def f(): return T'));
    const fresh = { '/p/a.py': text('#!/usr/bin/env python', 'print(json.dumps(1))') };
    eq(made(settle(tidyPython(folder(fresh), '/p/a.py')))['/p/a.py'], text('#!/usr/bin/env python', 'import json', '', '', 'print(json.dumps(1))'));
});

// ── Go ──────────────────────────────────────────────────────────────────────

const GO = '/p/a.go', go = (body, what, to, nth) => settle(renameGo(folder({ [GO]: body }), GO, { at: offset(body, what, nth), to }));

test('Go: what is declared, and in what', () => {
    const body = text('package shapes', '', 'import (', '\t"fmt"', '\tm "math"', ')', '', 'type Shape interface {', '\tArea() float64', '\tfmt.Stringer', '}', '', 'type Box[T any] struct {', '\tw, h float64 `json:"w"`', '\t*Base', '\titems []T', '}', '', 'const (', '\tA = iota', '\tB', ')', '', 'var x, y = 1, 2', '', 'func (b *Box[T]) Area() float64 { return b.w * b.h }', '', 'func New[T any](w, h float64, rest ...T) (*Box[T], error) {', '\tif v, err := do(); err != nil {', '\t\treturn nil, err', '\t}', '\tfor i, r := range rest {', '\t\tgo func(n int) { use(n, i, r) }(1)', '\t}', '\tswitch t := x.(type) {', '\tcase int: k := t; _ = k', '\t}', '\treturn &Box[T]{w: w, h: h}, nil', '}');
    const m = readGo(body), all = m.decls.map((d) => `${d.kind} ${m.ownerOf(d).concat(d.name).join('.')}`), has = (one) => check(all.includes(one), `${one} is not in ${all.join(', ')}`);
    for (const one of ['import m', 'type Shape', 'method Shape.Area', 'type Box', 'field Box.h', 'field Box.Base', 'field Box.items', 'constant B', 'variable y', 'method Box.Area', 'function New', 'param h', 'param rest', 'variable err', 'variable r', 'param n', 'variable t', 'variable k']) has(one);
    eq([m.pkg, m.odd, m.imports.map((i) => [i.as, i.path])], ['shapes', false, [['', 'fmt'], ['m', 'math']]]);
    eq(m.decls.find((d) => d.name === 'New').params.map((p) => [p.name, m.textOf(...p.type)]), [['w', 'float64'], ['h', 'float64'], ['rest', '...T']]);
    eq(outlineOf(body, GO).filter((d) => d.takes !== null).map((d) => [d.within, d.name, d.line, d.end, d.takes]), [['Shape', 'Area', 9, 9, ''], ['Box', 'Area', 26, 26, ''], ['', 'New', 28, 39, 'w, h float64, rest ...T']]);
});

test('Go: another name in a function', () => {
    const body = text('package p', 'var n = 1', 'func f(n int) int {', '\tm := n', '\tif n := n + 1; n > 0 {', '\t\tm = n', '\t}', '\tfor _, x := range []int{n, 2} {', '\t\tm += x * n', '\t}', '\tt := T{n: n}', '\tk := map[string]int{"a": n}', '\tn, err := g(n)', '\treturn func(n int) int { return n + p.n }(n)', '}');
    eq(made(go(body, 'n int', 'size'))[GO], text('package p', 'var n = 1', 'func f(size int) int {', '\tm := size', '\tif n := size + 1; n > 0 {', '\t\tm = n', '\t}', '\tfor _, x := range []int{size, 2} {', '\t\tm += x * size', '\t}', '\tt := T{n: size}', '\tk := map[string]int{"a": size}', '\tsize, err := g(size)', '\treturn func(n int) int { return n + p.n }(size)', '}'));
    refused(go(body, 'n int', 'm'), /m is there already/);
    refused(go(body, 'n int', 'func'), /word of the language/);
});

const MOD = {
    '/p/go.mod': 'module example.com/app\n\ngo 1.22\n',
    '/p/shape/shape.go': text('package shape', '', '// Shape has an Area.', 'type Shape interface {', '\tArea() float64', '}', '', 'type Circle struct {', '\tR float64', '}', '', 'func (c *Circle) Area() float64 { return c.R * c.R * pi }', '', 'func NewCircle(r float64) (*Circle, error) { return &Circle{R: r}, nil }'),
    '/p/shape/more.go': text('package shape', '', 'const pi = 3', '', 'type Square struct{ Circle }', '', 'func Total(all []Shape) (sum float64) {', '\tfor _, s := range all {', '\t\tsum += s.Area()', '\t}', '\treturn', '}'),
    '/p/main.go': text('package main', '', 'import (', '\t"fmt"', '', '\t"example.com/app/shape"', ')', '', 'type field struct{ Area int }', '', 'func main() {', '\tc, err := shape.NewCircle(2)', '\tif err != nil {', '\t\tpanic(err)', '\t}', '\tf := field{Area: 1}', '\tfmt.Println(c.Area(), f.Area, c.R, shape.Total([]shape.Shape{c}))', '}'),
};
const inMod = (file, what, to, nth) => settle(renameGo(folder(MOD), file, { at: offset(MOD[file], what, nth), to }));

test('Go: another name in every file', () => {
    const type = made(inMod('/p/shape/shape.go', 'Circle struct', 'Disc'));
    eq([type['/p/shape/shape.go'], type['/p/shape/more.go'], type['/p/main.go']], [MOD['/p/shape/shape.go'].replace(/\bCircle\b/g, 'Disc'), MOD['/p/shape/more.go'].replace('Circle', 'Disc'), undefined]);
    const method = made(inMod('/p/main.go', 'Area()', 'Surface'));
    eq([method['/p/shape/shape.go'], method['/p/shape/more.go']], [MOD['/p/shape/shape.go'].replaceAll('Area()', 'Surface()'), MOD['/p/shape/more.go'].replace('s.Area', 's.Surface')]);
    eq(method['/p/main.go'], MOD['/p/main.go'].replace('c.Area()', 'c.Surface()'));
    const fn = made(inMod('/p/shape/more.go', 'Total', 'Sum'));
    eq([Object.keys(fn).sort(), fn['/p/main.go'].includes('shape.Sum([]')], [['/p/main.go', '/p/shape/more.go'], true]);
    refused(inMod('/p/shape/more.go', 'Total', 'total'), /another package/);
    refused(inMod('/p/shape/more.go', 'pi', 'Circle'), /already/);
    const field = made(inMod('/p/shape/shape.go', 'R float64', 'Radius'));
    eq([field['/p/shape/shape.go'], field['/p/main.go'].includes('c.Radius')], [MOD['/p/shape/shape.go'].replace(/\bR\b/g, 'Radius'), true]);
});

test('Go: imports', () => {
    const files = { ...MOD, '/p/use.go': text('package main', '', 'import (', '\t"errors"', '\t"os"', '\t_ "embed"', ')', '', 'func use() string {', '\tfmt.Println(shape.Total(nil), strings.ToUpper("a"))', '\treturn os.Args[0]', '}') };
    const project = folder(files), plan = settle(tidyGo(project, '/p/use.go'));
    eq(made(plan)['/p/use.go'], text('package main', '', 'import (', '\t"fmt"', '\t"os"', '\t"strings"', '\t_ "embed"', '', '\t"example.com/app/shape"', ')', '', 'func use() string {', '\tfmt.Println(shape.Total(nil), strings.ToUpper("a"))', '\treturn os.Args[0]', '}'));
    eq([plan.removed, plan.added], [['errors'], ['example.com/app/shape', 'fmt', 'strings']]);
    eq(settle(importsOfGo(project, '/p/main.go')).map((i) => [i.path, i.name, i.file, i.uses]), [['fmt', 'fmt', '', ['Println']], ['example.com/app/shape', 'shape', '/p/shape', ['NewCircle', 'Total', 'Shape']]]);
    const none = { '/p/b.go': text('package b', '', 'func f() { fmt.Println() }') };
    eq(made(settle(tidyGo(folder(none), '/p/b.go')))['/p/b.go'], text('package b', '', 'import "fmt"', '', 'func f() { fmt.Println() }'));
    const gone = { '/p/b.go': text('package b', '', 'import "fmt"', '', 'func f() {}') };
    eq(made(settle(tidyGo(folder(gone), '/p/b.go')))['/p/b.go'], text('package b', '', 'func f() {}'));
});

// ── By form ─────────────────────────────────────────────────────────────────

const found = (file, body, language, pattern, options = {}) => settle(searchForm(folder({ [file]: body }), pattern, { language, ...options }), 'the search').places;
const replaced = (file, body, language, pattern, to, options = {}) => made(settle(replaceForm(folder({ [file]: body }), pattern, to, { language, ...options })))[file];

test('Python by form', () => {
    const body = text('load(a, "x")', 'load(  # why', '    b.c[1], \'x\',', ')', 'other.load(a, "x")', 'load(a + 1)', 'x = y == None or not z == None');
    eq(found(PY, body, 'python', "load($a, 'x')").map((p) => [p.line, p.end, p.names.a]), [[1, 1, 'a'], [2, 4, 'b.c[1]']]);
    eq(found(PY, body, 'python', 'load($a, $...rest)').map((p) => [p.line, p.names.a, p.names.rest]), [[1, 'a', '"x"'], [2, 'b.c[1]', "'x'"], [6, 'a + 1', '']]);
    eq(found(PY, body, 'python', '$a == None').map((p) => p.names.a), ['y', 'z']);
    eq(found(PY, body, 'python', '$x = $v').map((p) => p.names.v), ['y == None or not z == None']);
    eq(replaced(PY, body, 'python', '$a == None', '$a is None').split('\n')[6], 'x = y is None or not z is None');
    eq(replaced(PY, text('f(a + b) * 2', 'g(f(f(c)))'), 'python', 'f($a)', '$a.up'), text('(a + b).up * 2', 'g(c.up.up)'));
    eq(replaced(PY, text('r = f(a) * 2', 'f(b)'), 'python', 'f($a)', '$a + 1'), text('r = (a + 1) * 2', 'b + 1'));
    const block = text('def f(x):', '    if x is None:', '        return 1', '    if x is None:', '        y = 2', '        return y', '    print(x)');
    eq(found(PY, block, 'python', 'if $x is None:\n    return $v').map((p) => [p.line, p.end]), [[2, 3]]);
    eq(replaced(PY, block, 'python', 'if $x is None:\n    $...body', 'with check($x):\n    try:\n        $...body\n    finally: end()'), text('def f(x):', '    with check(x):', '        try:', '            return 1', '        finally: end()', '    with check(x):', '        try:', '            y = 2', '            return y', '        finally: end()', '    print(x)'));
    eq(replaced(PY, block, 'python', 'print($x)', ''), block.replace('    print(x)\n', ''));
    eq(replaced(PY, text('if a:', '    print(a)', 'b()'), 'python', 'print($_)', ''), text('if a:', '    pass', 'b()'));
    eq(found(PY, body, 'python', 'load($a, $...rest)', { where: { a: 'name', rest: 1 } }).length, 1);
});

test('Go and C++ by form', () => {
    const body = text('package p', 'func f() error {', '\tif err := g(); err != nil {', '\t\treturn err', '\t}', '\tif err != nil {', '\t\treturn err', '\t}', '\ta, err := h(', '\t\t1,', '\t)', '\treturn nil', '}');
    eq(found(GO, body, 'go', 'if err != nil { return $e }').map((p) => [p.line, p.end, p.names.e]), [[6, 8, 'err']]);
    eq(replaced(GO, body, 'go', 'if err != nil {\n\treturn err\n}', 'if err != nil {\n\treturn fmt.Errorf("f: %w", err)\n}').split('\n').slice(5, 8), ['\tif err != nil {', '\t\treturn fmt.Errorf("f: %w", err)', '\t}']);
    eq(found(GO, body, 'go', '$x, err := h($a)').map((p) => [p.names.x, p.names.a]), [['a', '1']]);
    const native = text('int f(int n) {', '    if (p == NULL) return -1;', '    delete p; p = nullptr;', '    x = std::max(a, b) + max(a * 2, b);', '    return g(p, n);', '}');
    eq(found('/p/a.cpp', native, 'cpp', '$a == NULL').map((p) => p.names.a), ['p']);
    eq(found('/p/a.cpp', native, 'cpp', 'std::max($a, $b)').map((p) => [p.names.a, p.names.b]), [['a', 'b']]);
    eq(replaced('/p/a.cpp', native, 'cpp', 'delete $p; $p = nullptr;', '$p.reset();').split('\n')[2], '    p.reset();');
    eq(found('/p/a.cpp', native, 'cpp', 'return $v;').map((p) => p.names.v), ['-1', 'g(p, n)']);
});

done('lib/code python and go');
