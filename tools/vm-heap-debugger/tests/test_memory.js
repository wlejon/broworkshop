// Memory, used on a small app that leaks: it is started, looked at, used and
// looked at again; what grew is on top and the way to it is named; the map; a
// snapshot is saved and opened; and one as Chrome writes them.

// The app runs in real time, so this waits in it.
import { check, clickOn, done, eq, q, setValue, shot, test, text, waitRealtime as waitFor } from '/lib/kit/test.js';
import { analyze, kindOf } from '/app/lib/analyze.js';
import { squarify } from '/app/lib/map.js';
import { Heap } from '/app/lib/heap.js';
import { choose, openApp, openSnapshot, state } from '/app/main.js';

const fs = require('fs'), os = require('os'), path = require('path');
const settle = (p) => { let over = false, failed = null; p.then(() => { over = true; }, (e) => { over = true; failed = e; }); waitFor(() => over, 'it', 60000); if (failed) throw failed; flush(); };
const rows = () => [...document.querySelectorAll('#table tbody tr')].map((r) => [...r.children].map((c) => c.textContent));
const way = () => [...document.querySelectorAll('.way button')].map((b) => [...b.children].map((c) => c.textContent).filter(Boolean).join(' ')).join(' > ');

// ── No app: a snapshot in V8's form, by hand ────────────────────────────────

const META = { node_fields: ['type', 'name', 'id', 'self_size', 'edge_count', 'trace_node_id'], node_types: [['hidden', 'array', 'string', 'object', 'code', 'closure', 'regexp', 'number', 'native', 'synthetic'], 'string', 'number', 'number', 'number', 'number'], edge_fields: ['type', 'name_or_index', 'to_node'], edge_types: [['context', 'element', 'property', 'internal', 'hidden', 'shortcut', 'weak'], 'string_or_number', 'node'] };
function snapshot(nodes, edges) {
    const strings = [], s = (x) => { const i = strings.indexOf(x); return i < 0 ? strings.push(x) - 1 : i; };
    const N = [], E = [];
    nodes.forEach(([type, name, size], i) => {
        const mine = edges.filter((e) => e[0] === i);
        N.push(META.node_types[0].indexOf(type), s(name), i * 2 + 1, size, mine.length, 0);
        for (const [, to, t, v] of mine) E.push(META.edge_types[0].indexOf(t), typeof v === 'number' ? v : s(v), to * 6);
    });
    return JSON.stringify({ snapshot: { meta: META, node_count: nodes.length, edge_count: edges.length }, nodes: N, edges: E, strings });
}

test('sizes, what goes with what, storage folded in, weak references left out', () => {
    // root → window → a (elements → t1), b → t2 ← a; w is held weakly by a alone.
    const h1 = new Heap(analyze(snapshot([['synthetic', '', 0], ['object', 'Window', 10], ['object', 'Array', 20], ['array', '(object elements)', 100], ['object', 'Thing', 1000], ['object', 'Thing', 2000], ['closure', 'go', 5], ['object', 'Gone', 7]],
        [[0, 1, 'shortcut', 'window'], [1, 2, 'property', 'list'], [2, 3, 'internal', 'elements'], [3, 4, 'element', 0], [2, 5, 'property', 'a b'], [1, 6, 'property', 'go'], [6, 5, 'context', 'kept'], [2, 7, 'weak', 'x']])));
    const kind = (name) => h1.list().find((k) => k.name === name);
    eq([kind('Array').size, kind('Array').holds], [120, 1120], 'its elements are its own');
    eq([kind('Thing').count, kind('Thing').size, kind('go()').holds], [2, 3000, 5], 'one that two hold goes with neither');
    check(!kind('Gone') && h1.total === 3135);
    eq(h1.way(4).map((w) => w.via + ' ' + w.name), ['.window Window', '.list Array', '[0] Thing']);
    eq(h1.way(5).at(-1).via, '["a b"]');
});
test('what kinds are called', () => {
    eq(kindOf('object', 'Obj{a,b}'), '{a, b}');
    eq(kindOf('object', 'Track{samples,i}'), 'Track');
    eq(kindOf('closure', 'closure play'), 'play()');
    eq(kindOf('closure', 'closure <closure>'), '(unnamed)()');
    eq(kindOf('native', 'ArrayBuf[4096B]'), 'ArrayBuffer');
    eq(kindOf('array', 'Array[12]'), 'Array');
});
test('a map fills its box', () => {
    const boxes = squarify([6, 6, 4, 3, 2, 2, 1], 0, 0, 600, 400);
    eq(Math.round(boxes.reduce((a, [, , w, h]) => a + w * h, 0)), 240000);
    check(boxes.every(([x, y, w, h]) => x >= 0 && y >= 0 && x + w <= 600.01 && y + h <= 400.01 && Math.max(w / h, h / w) < 4));
});

// ── The app ─────────────────────────────────────────────────────────────────

test('it starts with a way in', () => check(!q('#start').hidden && q('#desk').hidden && /Open an app/.test(text('#start'))));
shot('start');

setPickedFiles(path.join(bro.appDir, 'tests', 'leaky'));
clickOn('#start button.main');
waitFor(() => state.looks.length === 1 && !state.busy, 'the first look', 60000);
flush();
test('an app is started and looked at', () => {
    eq(text('#title'), 'Leaky');
    check(rows().length > 10 && !/More/.test(text('#table thead')), text('#table thead'));
    clickOn('[data-kind="Track"]');
    check(/globalThis/.test(way()) && /\.player/.test(way()), way());
});
shot('one');

settle(state.program.run('for (let i = 1; i <= 50; i++) play(i)'));
clickOn('#look');
waitFor(() => state.looks.length === 2 && !state.busy, 'the second look', 60000);
flush();
test('what grew is on top', () => {
    eq(rows()[0].slice(0, 3), ['Track', '51', '+50'], rows().slice(0, 4).join(' / '));
    check(rows().slice(0, 4).some((r) => r[0] === 'Listener'));
    check(/more than before/.test(text('#status')), text('#status'));
});
test('the way to a new one is named', () => {
    clickOn('[data-kind="Track"]');
    check(/^The program globalThis > \.player .*> \.cache Map > \.get\("track \d+"\) Track$/.test(way()), way());
    eq(text('#so'), '49 of 50 like this');
    clickOn('#another');
    check(/> \.shown Track$/.test(way()), 'the one that is shown: ' + way());
    clickOn('#another');
    eq(q('#which').querySelectorAll('.new').length, 50);
    check(/Float32Array \(1024\)/.test(text('#detail')), 'and what it holds');
});
shot('grown');

test('compared with nothing', () => {
    setValue('#base', '-1');
    check(!/More/.test(text('#table thead')));
    setValue('#base', '0');
    check(/More held/.test(text('#table thead')));
});
test('the map', () => {
    clickOn('#views [data-value="map"]');
    check(!q('#map').hidden && q('#table').hidden);
    const cache = now().way(state.chosen).find((w) => /player/.test(w.via)).i;
    choose(cache);
    flush();
});
shot('map');
test('into a part of the map, and out', () => {
    clickOn('#inside');
    check(/player$/.test(text('#crumbs')), text('#crumbs'));
    clickOn('#crumbs button');
    eq(state.into, -1);
    const r = q('#map').getBoundingClientRect(), x = r.left + 60, y = r.top + 9;
    for (let i = 0; i < 2; i++) { mouseDown(x, y); mouseUp(x, y); }
    flush();
    check(state.into >= 0, 'or by a double click');
    clickOn('#crumbs button');
    clickOn('#views [data-value="kinds"]');
});

const file = path.join(os.tmpdir(), `bro-memory-${Date.now()}.heapsnapshot`);
test('saved', () => { setPickedFiles(file); clickOn('#save'); check(fs.statSync(file).size > 100000); });
clickOn('#stop');
waitFor(() => !state.program, 'it closed', 10000);
test('closed: its looks stay', () => { flush(); check(q('#look').hidden && rows().length > 10); });

settle(openSnapshot(file));
test('and opened', () => { check(state.looks.length === 3 && rows().length > 10 || rows().length === 0, text('#status')); });
fs.unlinkSync(file);

const bad = path.join(os.tmpdir(), `bro-memory-${Date.now()}.json`);
fs.writeFileSync(bad, '{"a": 1}');
settle(openSnapshot(bad));
test('a file that is none is said', () => check(/not a heap snapshot/.test(text('#status')) && state.looks.length === 3, text('#status')));
fs.unlinkSync(bad);
settle(openApp(os.tmpdir()));
test('and a folder with no app', () => check(/no app/.test(text('#status')), text('#status')));

function now() { return state.looks[state.at]; }
done();
