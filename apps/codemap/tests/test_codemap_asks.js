// Questions in plain words and their answers, and a folder explained.
//
// Run: scripts/validate.sh --tests apps/codemap

import { check, done, eq, test, throws } from '/lib/kit/test.js';
import { Sources } from '/lib/diagram/from-code/sources.js';
import { Index } from '/lib/diagram/from-code/store.js';
import { answer, meant, QUESTIONS } from '/app/asks.js';
import { Atlas } from '/app/atlas.js';
import { explain, explainText, headOf, readmeOf } from '/app/explain.js';
import { History } from '/app/history.js';

const FILES = {
    'CMakeLists.txt': 'project(Shop)\nadd_library(store src/store/save.cpp)\nadd_executable(shop src/main.cpp)\ntarget_link_libraries(shop store)\nadd_executable(store_test tests/test_save.cpp)\ntarget_link_libraries(store_test store)\nadd_test(NAME t COMMAND store_test)\n',
    'README.md': '# Shop\n\n![x](y.png)\n\nA [small](a) shop that keeps `things` and gives them back.\n',
    'src/main.cpp': '// main.cpp: the shop begins here. It opens the store.\n#include <vector>\n#include "store/save.h"\nint main() { store::Store s; return s.save(1); }\n',
    'src/store/save.h': '// save.h -- keeps things in files.\n//\n// More of it.\n#pragma once\nnamespace store {\nclass Store {\npublic:\n    int save(int a);\n};\n}\n',
    'src/store/save.cpp': '#include "save.h"\n#include "../util/log.h"\nnamespace store {\nint Store::save(int a) { util::log(a); return a; }\n}\n',
    'src/util/log.h': 'namespace util {\ninline void log(int a) {}\n}\n',
    'tests/test_save.cpp': '#include "../src/store/save.h"\nint main() { store::Store s; s.save(2); }\n',
};
const atlas = new Atlas(FILES), day = 86400000, now = 1000 * day;
const commit = (i, ...files) => ({ hash: `h${i}`, author: 'Ann', time: now - i * day, subject: `Change ${i}`, files: files.map((path) => ({ status: 'M', path, from: '' })) });
const history = new History([commit(1, 'src/store/save.cpp', 'src/util/log.h'), commit(2, 'src/store/save.cpp', 'src/util/log.h'), commit(3, 'src/store/save.cpp', 'src/util/log.h'), commit(4, 'src/store/save.cpp', 'src/util/log.h', 'src/main.cpp')], now);
const ask = (q) => answer(atlas, q, history);

test('questions as people put them', () => {
    const is = { 'what uses Store.save?': 'uses Store.save', 'who calls the function save()': 'uses save', 'where is log used': 'uses log', 'What does main.cpp use?': 'needs main.cpp', 'what does a change to src/store touch': 'touch src/store', 'what would changes to `save.h` break?': 'touch save.h', 'which tests reach save.h': 'tests save.h', 'path from main to log': 'path main|log', 'how does main.cpp reach log.h': 'path main.cpp|log.h', circles: 'circles ', 'what changes with save.cpp': 'together save.cpp', 'what changes together': 'pairs ', 'what changes most': 'most ', 'most changed in src/store': 'most src/store', 'explain src/store': 'explain src/store', 'explain the folder src/store': 'explain src/store', 'where is save': 'where save', overview: 'overview ', 'what is here?': 'overview ' };
    for (const [q, want] of Object.entries(is)) { const m = meant(q); eq(`${m.kind} ${m.names.join('|')}`, want, q); }
    throws(() => meant('make me a sandwich'), /is no question.*what uses X/); for (const q of QUESTIONS) meant(q);
});
test('uses and needs, of a method, a file and a folder', () => {
    eq(atlas.kinds[0], 'targets', 'of C++ the targets are first');
    eq(ask('what uses Store.save').links.map((l) => `${l.id} ${l.at}`), ['src/main.cpp/main src/main.cpp:4']); eq(ask('what uses store::Store::save').of.at, 'src/store/save.cpp:4');
    eq(ask('what does src/store use').links.map((l) => `${l.id} ${l.at}`), ['src/util/log.h src/store/save.cpp:2']); eq(ask('what uses src/store').links.map((l) => l.id), ['src/main.cpp']);
    throws(() => ask('what uses nothing_here'), /Nothing here is called/);
});
test('what a change touches, with the tests to run', () => {
    const t = ask('what does a change to log.h touch');
    eq(t.tests, ['tests/test_save.cpp'], 'by way of the header that save.cpp writes out'); eq(t.targets, [{ name: 'store_test', files: ['tests/test_save.cpp'] }]); check(t.reached.some((r) => r.id === 'src/main.cpp') && /Built into these targets of CMake:\n- store_test/.test(t.text), t.text);
    eq(t.together.map((k) => k.path), ['src/store/save.cpp']); eq(ask('which tests reach src/util').tests, ['tests/test_save.cpp']);
});
test('the way between two things, and that there is none', () => {
    const p = ask('path from main.cpp to log.h');
    eq(p.steps.map((s) => s.to), ['src/store/save.h', 'src/store/save.cpp', 'src/util/log.h']); eq(p.steps[2].at, 'src/store/save.cpp:2');
    const back = ask('path from log.h to main.cpp'); eq(back.steps, []); check(back.back.length === 3 && /No way leads/.test(back.text), back.text);
    eq(ask('path from src/main.cpp/main to log').steps.map((s) => s.to), ['src/store/save.h/Store/save', 'src/util/log.h/log']);
});
test('circles, history, places', () => {
    eq(ask('circles').circles, []); eq(ask('what changes with save.cpp').files[0].path, 'src/util/log.h'); eq(ask('what changes most').files[0], { path: 'src/store/save.cpp', count: 4, last: now - day });
    eq(ask('what changes together').pairs.map((p) => [p.a, p.b, p.both, p.joined]), [['src/store/save.cpp', 'src/util/log.h', 4, true]]);
    throws(() => answer(atlas, 'what changes most', null), /git/); check(ask('where is save').found.some((f) => f.name === 'Store.save'), 'where'); check(/# /.test(ask('overview').text), 'overview');
    for (const q of ['what uses save.h', 'circles', 'explain src/store', 'overview', 'what does a change to save.h touch']) { const { text, ...data } = ask(q); check(typeof text === 'string' && JSON.parse(JSON.stringify(data)).question === q, q); }
});
test('a folder in a page of words', () => {
    const e = explain(atlas, 'src/store', history), t = explainText(e);
    eq(e.says.text, 'keeps things in files.'); eq(e.entries.map((f) => [f.file, f.by]), [['src/store/save.h', 1]]); eq(e.gives.map((g) => `${g.name} ${g.file}:${g.line} ${g.by}`), ['Store src/store/save.h:6 1', 'Store.save src/store/save.cpp:4 1']);
    eq(e.leans.map((l) => [l.folder, l.files]), [['src/util', ['src/util/log.h']]]); eq(e.tests, ['tests/test_save.cpp']); eq(e.targets.map((q) => q.name), ['store']); eq(e.changed.count, 4);
    for (const want of [/# src\/store/, /Where others come in:\n- src\/store\/save\.h:1/, /What it leans on:\n- src\/util: log\.h/, /Tests that use it:\n- tests/]) check(want.test(t), `${want} in\n${t}`);
    const all = explain(atlas, '', history); eq(all.says.text, 'A small shop that keeps things and gives them back.'); eq(all.begin, [{ file: 'src/main.cpp', line: 4, what: 'main()' }]); eq(all.packages.map((p) => p.name), ['std']); check(all.parts.some((p) => p.folder === 'src'), 'its parts');
    throws(() => explain(atlas, 'nowhere'), /no folder or file "nowhere"/);
});
test('what a file says of itself', () => {
    eq(headOf('// a.js — does a thing. And\n// another.\n//\n// Not this.\ncode();'), 'does a thing. And another.'); eq(headOf('/**\n * Boxes.\n */\nclass A {}'), 'Boxes.'); eq(headOf('"""Keeps things.\n\nmore"""\n'), 'Keeps things.');
    eq(headOf('// Copyright 2020 X\ncode'), ''); eq(headOf('#include <a>\nint b;'), ''); eq(headOf('# Runs it.\nimport x\n'), 'Runs it.'); eq(readmeOf('# T\n\nshort\n\n> quoted text that is long enough here\n'), '');
});

test('answered from a part, from all, and from what was kept, it is the same', () => {
    const fs = require('fs'), path = require('path'), root = path.join(require('os').tmpdir(), `bro-codemap-part-${Date.now()}`).replace(/\\/g, '/'), src = `${root}/src`, kept = `${root}/kept`;
    const files = { ...FILES, 'web/box.js': 'export default class Box { turn() { return side(); } }\nexport function side() { return 1; }\nexport { side as edge };\n', 'web/main.js': "import Crate, { edge as rim } from './box.js';\nimport * as all from './box.js';\nexport function run() { const b = new Crate(); b.turn(); rim(); all.side(); }\n", 'web/more.js': "import Box from './box.js';\nexport class Big extends Box { turn() { return super.turn(); } }\n", 'web/a.js': '', 'web/b.js': '', 'web/c.js': '' };
    const questions = ['explain web/box.js', 'explain src/store', 'what uses Store.save', 'what does run use', 'what uses side', 'what uses web/box.js/Box', 'what does a change to web/box.js touch', 'explain web'];
    const open = (brief) => { const s = Sources.folder(src), index = new Index(s, kept, { least: 0 }).all(); return [new Atlas(s, { brief }), index]; }, all = (a) => questions.map((q) => answer(a, q).text);
    try {
        for (const [p, t] of Object.entries(files)) { fs.mkdirSync(path.dirname(`${src}/${p}`), { recursive: true }); fs.writeFileSync(`${src}/${p}`, t); }
        open(false); fs.writeFileSync(`${src}/web/a.js`, 'export const a = 1;\n');
        const s = Sources.folder(src), i = new Index(s, kept, { least: 0 }).all(), part = new Atlas(s, { brief: true }), full = new Atlas(s);
        eq(i.fresh, 1); check(part.partly && !full.partly, 'only the brief one takes a part');
        const a = all(part), b = all(full); questions.forEach((q, k) => eq(a[k], b[k], q)); check(!part.whole.made.has('calling'), 'and never asked for all calls');
        check(/main\.js\/run/.test(b[4]) && /main\.js\/run/.test(b[5]), `through other names:\n${b[4]}${b[5]}`);
        check(full.save() && !full.save(), 'kept once');
        const [again] = open(true); check(!again.partly && again.whole.saved.has('calls'), 'what was kept holds'); all(again).forEach((t, k) => eq(t, b[k], questions[k])); check(!again.src.kept.has('program\n'),'without reading C++ again');
        fs.writeFileSync(`${src}/web/b.js`, 'export const b = 1;\n'); check(!open(true)[0].whole.saved.has('calls'), 'and not after a change');
    } finally { try { fs.rmSync(root, { recursive: true, force: true }); } catch { /* the system clears it */ } }
});

done('codemap asks');
