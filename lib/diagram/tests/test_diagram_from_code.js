// Diagrams of sources: what is read off them is what they say, and however much
// there is, what comes out can be read.
//
// Run: scripts/validate.sh lib-tests

import { check, done, eq, test, throws } from '/lib/kit/test.js';
import { diagram } from '/lib/diagram/index.js';
import { calls, classes, clip, modules, Sources, states, tables, targets } from '/lib/diagram/from-code/index.js';
import { circles } from '/lib/diagram/from-code/clip.js';
import { commandsOf } from '/lib/diagram/from-code/cmake.js';
import { importsOf, parseCode } from '/lib/diagram/from-code/js.js';

const joins = (s) => s.edges.map((e) => `${e.from} -> ${e.to}`).sort();
const labels = (s) => s.edges.map((e) => `${e.from} -> ${e.to}${e.label ? `: ${e.label}` : ''}`).sort();
const node = (s, id) => s.nodes.find((n) => n.id === id);
/** Drawn without anything on top of anything. */
const drawn = (s, name) => { const d = diagram(s), f = d.check().filter((q) => q.severity === 'error'); check(!f.length, `${name}: ${f.slice(0, 4).map((q) => q.fault + ' ' + q.what).join(' | ')}`); return d; };

// --- JavaScript and TypeScript -------------------------------------------------------------------

test('imports in all their forms, none out of comments and strings', () => {
    const text = `// import no from './no.js';
import a, { b as c, type D } from './a.js';
import * as all from "./all.js"; import './side.js';
import type { T } from './types';
export { x as y } from './x.js';
export * from './star.js';
const { q } = require('./q.cjs'), text = "import z from './z.js'";
const lazy = await import('./lazy.js');
new Worker(new URL('./work.js', import.meta.url));
import(\`./\${name}.js\`);`;
    const got = importsOf(text, 'm.ts');
    eq(got.map((i) => `${i.kind} ${i.from}`), ['static ./a.js', 'static ./all.js', 'static ./side.js', 'type ./types', 'export ./x.js', 'export ./star.js', 'static ./q.cjs', 'lazy ./lazy.js', 'worker ./work.js']);
    eq(got[0].names, [{ name: 'default', as: 'a' }, { name: 'b', as: 'c' }, { name: 'D', as: 'D' }]);
    eq(got[1].names, [{ name: '*', as: 'all' }]);
    eq(got[6].names, [{ name: 'q', as: 'q' }]);
    eq(got[0].line, 1);
});
test('a file without semicolons: functions, classes and what they call', () => {
    const p = parseCode(`import { help } from './help.js'
const limit = 10
export const run = async (list) => {
  for (const q of list) help(q)
}
const after = 3
export default function start() { run([1]) }
class Box extends Base {
  #n = 0
  size = 4
  onClick = () => { this.grow(2) }
  constructor(a) { super(a); this.view = new View() }
  get area() { return this.size * 2 }
  grow(by = 1) { this.view.show(by); return { list() { return 1 } } }
  static of(x) { return new Box(x) }
}
start()`, 'a.js');
    eq([...p.units.keys()].sort(), ['(top level)', 'run', 'start']);
    eq(p.units.get('run').calls.map((c) => c.name), ['help']);
    eq(p.units.get('(top level)').calls.map((c) => c.name), ['start']);
    eq([p.exports.get('default'), p.exports.get('run'), p.exports.has('after')], ['start', 'run', false]);
    const box = p.classes.get('Box');
    eq(box.base, ['Base']); eq([...box.units.keys()].sort(), ['area', 'constructor', 'grow', 'of', 'onClick']);
    eq(box.units.get('grow').calls.map((c) => `${c.on}.${c.name}`), ['this.view.show']);
    eq(box.fields.get('view'), 'View');
});
const APP = {
    'package.json': '{ "name": "app" }',
    'src/main.js': "import { View } from './view/view.js'; import { load } from './store/index.js'; import React from 'react';\nconst v = new View(); load(v); v.show();",
    'src/view/view.js': "import { Part } from './part.js'; import * as util from '../util.js';\nexport class View extends Part { constructor() { super(); this.store = null; } show() { this.draw(); util.log('x'); super.show(); } draw() {} }",
    'src/view/part.js': "import { log } from '../util.js';\nexport class Part { show() { log('part'); } }",
    'src/store/index.js': "export { load } from './load.js';",
    'src/store/load.js': "import { log } from '../util.js'; import { save } from './save.js';\nexport function load(x) { save(x); log(x); }",
    'src/store/save.js': "import { load } from './load.js';\nexport const save = (x) => load(x);",
    'src/util.js': 'export function log(x) { console.log(x); }',
    'tests/test_view.js': "import { View } from '../src/view/view.js'; import './gone.js';",
};
test('modules: files in their folders, circles red, tests and packages told of', () => {
    const s = modules(APP);
    eq(joins(s).length, 9);
    check(joins(s).includes('src/main.js -> src/store/index.js'), joins(s).join('; '));
    eq(s.edges.filter((e) => e.tone === 'red').length, 2, 'load and save'); eq(s.facts.circles.map((c) => c.slice().sort()), [['src/store/load.js', 'src/store/save.js']]);
    eq(s.groups.map((g) => g.id).sort(), ['src/store/', 'src/view/']); eq(node(s, 'src/view/part.js').group, 'src/view/');
    eq(s.facts.entries, ['src/main.js']); eq(node(s, 'src/main.js').tone, 'green');
    check(s.problems.some((p) => /1 test file/.test(p.what)) && s.problems.some((p) => /react/.test(p.what)), 'what is not shown is said');
    drawn(s, 'modules');
    const f = modules(APP, { focus: 'part.js' });
    eq(f.nodes.map((n) => n.id).sort(), ['src/util.js', 'src/view/part.js', 'src/view/view.js']); eq(node(f, 'src/view/part.js').tone, 'solid');
    eq(modules(APP, { tests: true }).facts.missing, [{ from: 'tests/test_view.js', to: './gone.js', line: 1 }]);
    check(modules(APP, { packages: true }).nodes.some((n) => /react$/.test(n.id)), 'packages on request');
    throws(() => modules(APP, { focus: 'nothere' }), /no file "nothere"/);
});
test('imports through aliases, roots, workspaces and compiled names', () => {
    const s = modules({
        'tsconfig.json': '{ // paths\n "compilerOptions": { "baseUrl": ".", "paths": { "@/*": ["src/*"], }, } }', 'packages/core/package.json': '{ "name": "@me/core", "main": "lib/core.js" }', 'packages/core/lib/core.js': 'export const a = 1;',
        'src/a.ts': "import '@/b'; import '@me/core'; import './c.js'; import '/lib/d.js';", 'src/b.tsx': '', 'src/c.ts': '', 'lib/d.js': '',
    });
    eq(joins(s), ['src/a.ts -> lib/d.js', 'src/a.ts -> packages/core/lib/core.js', 'src/a.ts -> src/b.tsx', 'src/a.ts -> src/c.ts']);
});
test('calls: through imports, given on names, this, super, fields and what new makes', () => {
    const s = calls(APP), to = joins(s);
    for (const e of ['src/main.js/(top level) -> src/store/load.js/load', 'src/main.js/(top level) -> src/view/view.js/View/show', 'src/view/view.js/View/show -> src/view/view.js/View/draw', 'src/view/view.js/View/show -> src/util.js/log', 'src/view/view.js/View/show -> src/view/part.js/Part/show', 'src/store/load.js/load -> src/store/save.js/save']) check(to.includes(e), `${e} in ${to.join('; ')}`);
    drawn(s, 'calls');
    const f = calls(APP, { focus: 'save', depth: 1, way: 'in' });
    eq(f.nodes.map((n) => n.id), ['src/store/load.js/load', 'src/store/save.js/save']);
});
test('classes: members, what they come from, what they have', () => {
    const s = classes({ 'shape.ts': `export interface Drawn { draw(g: Ctx): void; name?: string }
export abstract class Shape implements Drawn {
    protected id: number = 1;
    constructor(private layer: Layer, public name: string) {}
    abstract draw(g: Ctx): void;
    move(by: { x: number, y: number }): this { return this; }
}
class Circle extends Shape { r = 1; draw(g: Ctx) {} }
class Layer { shapes: Shape[] = []; add(s: Shape): void { this.shapes.push(s); } }
export enum Kind { Round = 'r', Square = 's' }` });
    eq(s.nodes.map((n) => n.label).sort(), ['Circle', 'Drawn', 'Kind', 'Layer', 'Shape']);
    eq(labels(s), ['shape.ts/Circle -> shape.ts/Shape', 'shape.ts/Layer -> shape.ts/Shape: shapes', 'shape.ts/Shape -> shape.ts/Drawn', 'shape.ts/Shape -> shape.ts/Layer: layer']);
    eq(s.edges.find((e) => e.from.endsWith('Circle')).head, 'triangle');
    const rows = (id) => node(s, id).rows.map((r) => r.cells[0]);
    eq(rows('shape.ts/Shape').slice(0, 2), ['name: string', 'draw(g: Ctx): void'], 'private ones stay out');
    check(/^move\(.*\): this$/.test(rows('shape.ts/Shape')[2]), rows('shape.ts/Shape')[2]); eq(rows('shape.ts/Kind'), ['Round', 'Square']);
    drawn(s, 'classes');
});

// --- Python and Rust --------------------------------------------------------------------------------

const PY = {
    'shop/__init__.py': 'from .store import Store\n',
    'shop/store.py': `"""Keeps things.

import nothing
"""
from __future__ import annotations
from typing import TYPE_CHECKING
from . import paths, util as u
if TYPE_CHECKING:
    from .app import App

class Store(Base):
    limit: int = 3
    def __init__(self, app: App, name="x"):
        super().__init__()
        self.log = Log(name)
        self.app = app
    def save(self, thing) -> bool:
        self.log.write(u.clean(thing))
        return self._find(thing)
    def _find(self, thing):
        import json
        return paths.of(thing)

class Log:
    def write(self, text): print(text)
`,
    'shop/paths.py': 'def of(x):\n    return x\n',
    'shop/util.py': 'def clean(x):\n    def inner(y):\n        return y\n    return inner(x)\n',
    'shop/app.py': `from shop import Store
import shop.util
class App:
    def run(self):
        store = Store(self)
        store.save(1)
        shop.util.clean(2)
def main():
    App().run()
if __name__ == "__main__":
    main()
`,
};
test('Python: imports of names and of modules, methods, what is only for types', () => {
    const s = modules(PY), e = joins(s);
    eq(e, ['shop/__init__.py -> shop/store.py', 'shop/app.py -> shop/__init__.py', 'shop/app.py -> shop/util.py', 'shop/store.py -> shop/app.py', 'shop/store.py -> shop/paths.py', 'shop/store.py -> shop/util.py']);
    eq(s.edges.find((q) => q.to === 'shop/app.py').line, 'dashed', 'for types only'); eq(s.facts.circles.length, 0, 'so it closes no circle');
    const c = joins(calls(PY));
    for (const want of ['shop/app.py/(top level) -> shop/app.py/main', 'shop/app.py/App/run -> shop/store.py/Store/constructor', 'shop/app.py/App/run -> shop/store.py/Store/save', 'shop/app.py/App/run -> shop/util.py/clean', 'shop/store.py/Store/save -> shop/store.py/Log/write', 'shop/store.py/Store/save -> shop/store.py/Store/_find', 'shop/store.py/Store/_find -> shop/paths.py/of', 'shop/store.py/Store/save -> shop/util.py/clean']) check(c.includes(want), `${want} in ${c.join('; ')}`);
    const k = classes(PY, { hidden: true }), store = node(k, 'shop/store.py/Store');
    check(store.rows.some((r) => r.cells[0] === 'save(thing): bool'), store.rows.map((r) => r.cells[0]).join('; ')); check(joins(k).includes('shop/store.py/Store -> shop/store.py/Log'), 'the log it has');
});
const RS = {
    'Cargo.toml': '[package]\nname = "my-shop"\n[dependencies]\nname = "no"\n',
    'src/main.rs': 'mod store;\nmod util;\nuse store::{Store, disk::Disk as D};\nfn main() {\n    let mut s = Store::new(util::name());\n    s.save();\n    crate::store::disk::sync::<u8>();\n}\n',
    'src/store/mod.rs': `pub mod disk;
use crate::util::{self, clean};
use std::collections::HashMap;
/// use crate::nothing;
pub struct Store<'a> { pub disk: Option<Box<disk::Disk>>, map: HashMap<String, u8>, name: &'a str }
impl<'a> Store<'a> {
    pub fn new(name: &'a str) -> Self { Self { disk: None, map: HashMap::new(), name } }
    pub fn save(&mut self) -> Result<(), String> { self.check(1); self.disk.put(clean(2)); util::name(); Ok(()) }
    fn check(&self, n: u32) {}
}
impl Saves for Store<'_> { fn all(&self) { self.save(); } }
trait Saves { fn all(&self); }
#[cfg(test)]
mod tests { use super::*; #[test] fn t() { Store::new("x"); } }
`,
    'src/store/disk.rs': 'use super::Store;\npub struct Disk(u8);\nimpl Disk { pub fn put(&self, n: u8) {} }\npub fn sync<T>() {}\n',
    'src/util.rs': 'pub fn name() -> &\'static str { "n" }\npub fn clean(n: u8) -> u8 { n }\n',
};
test('Rust: modules, use trees, impl blocks, paths in the middle of code', () => {
    const s = modules(RS), e = joins(s);
    eq(e, ['src/main.rs -> src/store/disk.rs', 'src/main.rs -> src/store/mod.rs', 'src/main.rs -> src/util.rs', 'src/store/disk.rs -> src/store/mod.rs', 'src/store/mod.rs -> src/store/disk.rs', 'src/store/mod.rs -> src/util.rs']);
    eq(s.edges.filter((q) => q.line === 'dashed').map((q) => `${q.from} -> ${q.to}`).sort(), ['src/main.rs -> src/util.rs', 'src/store/mod.rs -> src/store/disk.rs'], 'only declared');
    const c = joins(calls(RS));
    for (const want of ['src/main.rs/main -> src/store/mod.rs/Store/new', 'src/main.rs/main -> src/util.rs/name', 'src/main.rs/main -> src/store/mod.rs/Store/save', 'src/main.rs/main -> src/store/disk.rs/sync', 'src/store/mod.rs/Store/save -> src/store/mod.rs/Store/check', 'src/store/mod.rs/Store/save -> src/store/disk.rs/Disk/put', 'src/store/mod.rs/Store/save -> src/util.rs/clean', 'src/store/mod.rs/Store/all -> src/store/mod.rs/Store/save']) check(c.includes(want), `${want} in ${c.join('; ')}`);
    const k = labels(classes(RS, { hidden: true }));
    check(k.includes('src/store/mod.rs/Store -> src/store/mod.rs/Saves') && k.includes('src/store/mod.rs/Store -> src/store/disk.rs/Disk: disk'), k.join('; '));
});
test('states in Python and in Rust', () => {
    const p = states({ 'door.py': `class Door:
    def __init__(self):
        self.state = "closed"
    def push(self, event):
        if self.state == "closed":
            self.state = "open"
        elif self.state == "open" and event == "wind":
            self.state = "closed"
    def lock(self):
        if self.state != "closed":
            return
        self.state = "locked"
    def turn(self):
        match self.state:
            case "locked": self.state = "closed"
            case "open" | "closed":
                pass
` });
    eq(labels(p), ['[*] -> closed', 'closed -> locked: lock', 'closed -> open: push', 'locked -> closed: turn', 'open -> closed: wind']);
    const r = states({ 'lamp.rs': `enum State { Off, On, Broken }
impl Lamp {
    fn new() -> Self { Lamp { state: State::Off } }
    fn on_event(&mut self, event: Event) {
        self.state = match (self.state, event) {
            (State::Off, Event::Press) => State::On,
            (State::On, Event::Press) => { log(); State::Off }
            (_, Event::Hit) => State::Broken,
        };
    }
    fn mend(&mut self) { match self.state { State::Broken => { self.state = State::Off; } _ => {} } }
}` });
    eq(labels(r), ['* -> Broken: Hit', 'Broken -> Off: mend', 'Off -> On: Press', 'On -> Off: Press', '[*] -> Off']);
});

// --- clipping ---------------------------------------------------------------------------------------

/** A repository of n files in folders of folders, each importing a few near it, and many one file of helpers. */
function repository(n) {
    const files = {}, paths = Array.from({ length: n }, (_, i) => `${['engine', 'editor', 'net', 'tools', 'ui', 'game'][i % 6]}/${['core', 'view', 'io', 'model'][(i * 7) % 4]}/part${i % 12}/file${i}.js`);
    paths.forEach((p, i) => { const to = [i - 6, i - 12, i % 5 ? -1 : (i * 13) % n].filter((k) => k >= 0 && k !== i).map((k) => `import '/${paths[k]}';`); files[p] = `${to.join('\n')}\n${i % 3 ? "import '/util/help.js';" : ''}\nexport const v${i} = ${i};\n`; });
    files['util/help.js'] = 'export const help = 1;';
    return files;
}
test('two thousand files come out as a picture that can be read', () => {
    const t = Date.now(), s = modules(repository(2000)), ms = Date.now() - t;
    console.log(`    2000 files: ${ms} ms, ${s.nodes.length} nodes, ${s.edges.length} edges, ${s.groups.length} groups`);
    check(s.nodes.length <= 36 && s.nodes.length >= 12, `${s.nodes.length} nodes`); check(s.edges.length <= 61 + s.nodes.length, `${s.edges.length} edges`);
    eq(s.nodes.reduce((a, q) => a + q.holds, 0), 2001, 'every file is in one of them');
    check(s.nodes.some((q) => /used by/.test(q.detail || '')), 'what all use says so'); check(s.problems.some((p) => /links are left out/.test(p.what)) || s.edges.length < 61, 'and what is left out is told');
    drawn(s, '2000 files');
    const one = modules(repository(2000), { within: 'engine/core' });
    check(one.nodes.length <= 45 && one.nodes.some((q) => q.id.startsWith('engine/core/')) && one.nodes.some((q) => !q.id.startsWith('engine/')), 'one folder and what is round it');
    throws(() => modules(repository(20), { within: 'enginee' }), /nothing is in "enginee"/);
});
test('a flat folder shows its best connected and how many more there are', () => {
    const items = Array.from({ length: 90 }, (_, i) => `src/f${i}`), links = items.slice(1).map((from) => ({ from, to: 'src/f0' })), c = clip(items, links, { max: 20, hubs: false });
    eq(c.cells.length, 20); check(c.cells.some((q) => q.id === 'src/f0'), 'the middle of it all'); eq(c.cells.find((q) => q.rest).rest, 71);
    const k = clip(items, links, { max: 20, keep: ['src/f77'], hubs: false });
    check(k.cells.some((q) => q.id === 'src/f77'), 'what is asked for is seen');
    const s = modules(repository(300), { max: 14, within: 'engine/core' }), more = s.nodes.find((n) => n.rest);
    if (more) { check(more.detail && more.rest.length > 1, 'it names some'); const o = modules(repository(300), { among: more.rest }); check(o.nodes.filter((n) => more.rest.some((p) => n.id === p || n.id.startsWith(p + '/'))).length >= Math.min(more.rest.length, 12), 'and opens'); }
});
test('a circle of folders that is none of files is told of, and a trunk set', () => {
    const s = modules({ 'a/one.js': "import '../b/one.js';", 'a/two.js': '', 'b/one.js': '', 'b/two.js': "import '../a/two.js';", 'c/x.js': '', 'c/y.js': '', 'd/x.js': '', 'd/y.js': '' }, { max: 4 });
    eq(s.nodes.map((n) => n.id).sort(), ['a/', 'b/', 'c/', 'd/'], 'the folders stay closed');
    eq(s.edges.filter((e) => e.tone === 'red').length, 0, 'no line is red');
    check(s.problems.some((p) => /^(?:a, b|b, a) lead to one another, but through different files/.test(p.what)), `it is not told of; lines: ${joins(s).join('; ')}; notes: ${s.problems.map((p) => p.what).join(' ') || 'none'}`);
    const items = ['g/x', 'g/y', ...Array.from({ length: 9 }, (_, i) => `s${i}`)], c = clip(items, items.slice(2).map((from, i) => ({ from, to: i % 2 ? 'g/x' : 'g/y' })), { hubs: false });
    eq(c.links.filter((l) => l.trunk === 'g/').length, 9);
});
test('circles', () => { eq(circles(['a', 'b', 'c', 'd'], [{ from: 'a', to: 'b' }, { from: 'b', to: 'c' }, { from: 'c', to: 'a' }, { from: 'c', to: 'd' }]).map((c) => c.sort()), [['a', 'b', 'c']]); });

// --- CMake ---------------------------------------------------------------------------------------------

test('commands with comments, quotes and brackets', () => {
    eq(commandsOf('# no(a)\nset(A "x y" b;c) #[[ long\n(]] if((A) AND B)\n foo( [=[ raw ${X} ]=] )').map((c) => `${c.name}: ${c.args.map((a) => a.t).join('|')}`), ['set: A|x y|b;c', 'if: (|A|)|AND|B', 'foo:  raw ${X} ']);
});
test('targets: through variables, functions, loops, folders and aliases', () => {
    const s = targets({
        'CMakeLists.txt': `project(Shop)
include(cmake/helpers.cmake)
set(LIBS store net)
foreach(l IN LISTS LIBS)
  add_subdirectory(src/\${l})
endforeach()
shop_program(shop SOURCES main.cpp menu.cpp LIBS Shop::store net)
target_link_libraries(shop PRIVATE $<$<PLATFORM_ID:Windows>:ws2_32> Threads::Threads)
add_executable(store_test t.cpp)
target_link_libraries(store_test store)
add_custom_target(assets DEPENDS shop)`,
        'cmake/helpers.cmake': `function(shop_program name)
  cmake_parse_arguments(P "GUI" "ICON" "SOURCES;LIBS" \${ARGN})
  add_executable(\${name} \${P_SOURCES})
  target_link_libraries(\${name} PRIVATE \${P_LIBS})
endfunction()`,
        'src/store/CMakeLists.txt': 'add_library(store STATIC a.cpp b.cpp c.cpp)\nadd_library(Shop::store ALIAS store)\nif(WIN32)\ntarget_link_libraries(store PUBLIC net)\nendif()',
        'src/net/CMakeLists.txt': 'add_library(net SHARED n.cpp)',
    });
    eq(joins(s), ['assets -> shop', 'shop -> src/net/net', 'shop -> src/store/store', 'src/store/store -> src/net/net']);
    eq([node(s, 'shop').detail, node(s, 'src/store/store').detail, node(s, 'src/net/net').detail], ['2 sources', 'library, 3 sources', 'shared library, 1 source']);
    eq(s.edges.find((e) => e.from === 'assets').line, 'dashed'); eq(s.facts.outside.sort(), ['Threads::Threads', 'ws2_32']); check(s.problems.some((p) => /1 test program is/.test(p.what)), 'tests');
    drawn(s, 'targets');
});

// --- SQL ---------------------------------------------------------------------------------------------------

test('tables: keys, what is altered later, views, a table that means itself', () => {
    const s = tables({
        '001.sql': `CREATE TABLE IF NOT EXISTS public.customer (id SERIAL PRIMARY KEY, "full name" varchar(80) NOT NULL, boss int REFERENCES customer(id)); -- a; b
CREATE TABLE orders (id bigint, customer_id int NOT NULL, price numeric(10,2) DEFAULT 0, note text,
  CONSTRAINT pk PRIMARY KEY (id), FOREIGN KEY (customer_id) REFERENCES customer (id) ON DELETE CASCADE);
CREATE TABLE passport (customer_id int PRIMARY KEY REFERENCES customer, "number" text);
CREATE TABLE junk (id int);
CREATE FUNCTION f() RETURNS trigger AS $$ BEGIN CREATE TABLE no (id int); END; $$ LANGUAGE plpgsql;`,
        '002.sql': `ALTER TABLE orders ADD COLUMN seller int, DROP COLUMN note;
ALTER TABLE ONLY orders ADD CONSTRAINT s FOREIGN KEY (seller) REFERENCES staff(id);
DROP TABLE junk; ALTER TABLE passport RENAME TO papers;
CREATE VIEW spent AS WITH x AS (SELECT * FROM orders o) SELECT * FROM x JOIN customer c ON c.id = x.customer_id;`,
    });
    eq(s.nodes.map((n) => n.id).sort(), ['customer', 'orders', 'papers', 'spent']);
    eq(node(s, 'orders').rows.map((r) => `${r.name} ${r.type} ${r.key}`.trim()), ['id bigint pk', 'customer_id int fk', 'price numeric(10, 2)', 'seller int fk']);
    const e = (a, b) => s.edges.find((q) => q.from === a && q.to === b);
    eq([e('orders', 'customer').tail, e('orders', 'customer').head, e('orders', 'customer').fromPort, e('orders', 'customer').toPort], ['any', 'one', 'customer_id', 'id']);
    eq([e('papers', 'customer').tail, e('papers', 'customer').head], ['maybe', 'one']); check(e('customer', 'customer'), 'itself'); eq(e('spent', 'orders').line, 'dashed'); check(e('spent', 'customer') && !e('spent', 'x'), 'the view');
    check(s.problems.some((p) => /staff/.test(p.what)), 'what is not here is said');
    drawn(s, 'tables');
});
test('two hundred tables', () => {
    const sql = Array.from({ length: 200 }, (_, i) => { const w = ['user', 'order', 'stock', 'ship', 'bill'][i % 5]; return `create table ${w}_t${i} (id int primary key, a text, b text, up int references ${w}_t${Math.max(i % 5, i - 5)}(id), other int references user_t0(id));`; }).join('\n'), s = tables(sql);
    check(s.nodes.length <= 24 && s.nodes.length >= 5, `${s.nodes.length}`); eq(s.nodes.reduce((a, q) => a + q.holds, 0), 200); drawn(s, '200 tables');
    check(tables(sql, { focus: 'ship_t3' }).nodes.length < 6, 'one and its neighbours');
});

// --- states --------------------------------------------------------------------------------------------------

test('states from a variable: guards, switches, timers, the function as the reason', () => {
    const s = states(`class Door {
    constructor() { this.state = 'closed'; }
    open() {
        if (this.state !== 'closed') return;
        this.state = 'opening';
        this.timer = setTimeout(() => { this.state = 'open'; }, 500);
    }
    close() { if (this.state === 'open') this.state = 'closed'; }
    on(event) {
        switch (this.state) {
        case 'open': if (event.type === 'wind') this.state = 'closed'; break;
        case 'opening':
        case 'closed': if (event.type === 'lock') this.state = 'locked'; break;
        }
    }
    smash() { this.state = 'broken'; }
}`);
    eq(labels(s), ['* -> broken: smash', '[*] -> closed', 'closed -> locked: lock', 'closed -> opening: open', 'open -> closed: close, wind', 'opening -> locked: lock', 'opening -> open: time passes']);
    eq(node(s, '*').label, 'any state'); drawn(s, 'door');
});
test('states in C++, through a setter', () => {
    const s = states({ 'player.cpp': `enum class State { Idle, Walk, Jump };
Player::Player() : state_(State::Idle), hp_(3) {}
void Player::set(State next) { state_ = next; }
void Player::update(float dt) {
    switch (state_) {
    case State::Idle: if (moving()) set(State::Walk); break;
    case State::Walk: { if (!moving()) set(State::Idle); break; }
    case State::Jump: if (ground) { state_ = State::Idle; } break;
    }
}
void Player::jump() { if (state_ == State::Jump) return; state_ = State::Jump; }` });
    eq(labels(s), ['Idle -> Jump: jump', 'Idle -> Walk: moving()', 'Jump -> Idle: ground', 'Walk -> Idle: !moving()', 'Walk -> Jump: jump', '[*] -> Idle']);
});
test('states from tables: plain ones and charts within charts', () => {
    const s = states("const next = { idle: { start: 'running' }, running: { pause: 'idle', stop: 'done' }, done: {} };");
    eq(labels(s), ['idle -> running: start', 'running -> done: stop', 'running -> idle: pause']); eq(s.facts.name, 'next');
    const x = states(`export const m = createMachine({ id: 'call', initial: 'idle', states: {
        idle: { on: { DIAL: 'live' } },
        live: { initial: 'ringing', on: { HANG_UP: { target: 'over', cond: 'polite' } }, states: { ringing: { on: { ANSWER: 'talking' }, after: { 9000: '#call.over' } }, talking: {} } },
        over: { type: 'final' } } });`);
    eq(x.groups.map((g) => g.id), ['live']);
    check(labels(x).includes('live -> over: HANG_UP [polite]') && labels(x).includes('idle -> live: DIAL') && labels(x).includes('live.ringing -> live.talking: ANSWER') && labels(x).includes('over -> [*]'), labels(x).join('; '));
    drawn(x, 'chart');
    throws(() => states('let a = 1;'), /no state machine/);
});

// --- from a disk -------------------------------------------------------------------------------------------------

test('this library, read from its own folder', () => {
    const fs = require('fs'), root = ['lib/diagram', '../lib/diagram', 'D:/projects/broworkshop/lib/diagram'].find((p) => fs.existsSync(p + '/layered.js'));
    if (!root) { console.log('    the folder is not where it was looked for; skipped'); return; }
    const src = Sources.of(root), s = modules(src);
    check(joins(modules(src, { focus: 'layout.js' })).includes('index.js -> layout.js'), 'index.js imports layout.js'); check(!s.nodes.some((n) => /test_/.test(n.id)), 'tests stay out'); drawn(s, 'itself');
    check(calls(src, { focus: 'layered', depth: 1 }).nodes.length > 2, 'calls round one function');
});

done('lib/diagram from code');
