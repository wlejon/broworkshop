// What the page is given by its Worker, asked for without either: plain data that can be sent, of the
// picture it was asked of.
//
// Run: scripts/validate.sh --tests apps/codemap

import { diagram } from '/lib/diagram/index.js';
import { check, done, eq, test, throws } from '/lib/kit/test.js';
import { Desk } from '/app/desk.js';

const fs = require('fs'), path = require('path'), root = path.join(require('os').tmpdir(), `bro-codemap-desk-${Date.now()}`), dir = path.join(root, 'shop'), LOOK = { colour: 'kind', size: false, tests: false };
const write = (name, body) => { const f = path.join(dir, name); fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, body); };
/** What goes to the page and back is the same. */
const sent = (x) => { const y = structuredClone(x); eq(y, x); return y; };

write('src/main.js', "import { load } from './store/load.js';\nimport { gone } from './gone.js';\nexport function start() { return load(); }\nstart();\n");
write('src/store/load.js', "import { save } from './save.js';\nexport function load() { return save(1); }\n");
write('src/store/save.js', "import { load } from './load.js';\nexport function save(x) { return x || load(); }\nexport class Box { turn() { return save(2); } }\n");
write('src/fast.go', 'func quick() {}\n');
write('tests/test_main.js', "import { start } from '../src/main.js';\nstart();\n");

const heard = [], desk = new Desk((s) => heard.push(s));
try {
    const got = sent(await desk.open(dir)), first = sent(desk.picture({ kind: 'modules' }, LOOK));
    test('a folder and its picture, without what the page does not need', () => {
        eq([got.name, got.kinds.map((k) => k.kind), got.others], ['shop', ['modules', 'classes', 'calls', 'states'], ['src/fast.go']]); check(heard.length && heard[0].of >= 5, 'told how far it is');
        eq(Object.keys(first.laid.spec.facts).sort(), ['file', 'found', 'name', 'total']); eq([first.kind, first.places['src/main.js']], ['modules', { file: 'src/main.js', line: 1 }]);
    });
    test('it is laid out, and in other colours things stay where they are', () => {
        const d = diagram(first.laid), box = d.box('src/main.js'); eq([box.x, box.y, box.w, box.h], ['x', 'y', 'w', 'h'].map((k) => first.laid.scene.nodes.find((n) => n.id === 'src/main.js')[k]));
        d.move('src/main.js', 70, 30); const next = diagram(desk.picture({ kind: 'modules' }, LOOK, { near: sent(d.standing()) }).laid);
        check(next.pins.has('src/main.js'), 'what was moved by hand is known'); eq(next.describe(), d.set(first.laid.spec).describe(), 'as when the page lays it out');
        check(/No faults|:/.test(desk.faults(sent(first.laid))), 'looked through');
    });
    test('files: on white, or as it is', () => {
        const { next } = desk, svg = sent(desk.file('svg', { view: { kind: 'modules' }, look: LOOK })); check(/^<svg/.test(svg.data) && svg.width > 100 && svg.data.includes('fill="#ffffff"'), 'on white');
        const png = desk.file('png', { laid: first.laid, scale: 1 }); eq([...png.data.subarray(0, 4)], [0x89, 0x50, 0x4e, 0x47]); check(desk.file('svg', { laid: first.laid }).data.includes('fill="#15171c"'), 'dark as it is'); eq(desk.next, next, 'none of them is remembered');
    });
    test('beside it: the whole, a thing, a line', () => {
        const { whole } = sent(desk.beside(first.at)); eq([whole.overview.files, whole.overview.circles, whole.overview.missing.rows.map((m) => m.to)], [3, 1, ['./gone.js']]);
        const { node } = sent(desk.beside(first.at, { node: 'src/store/save.js' })); eq([node.title, node.what, node.thing.explained, node.uses.rows.map((u) => u.name), node.holds.rows.map((s) => s.name), node.git], ['save.js', 'file', true, ['load.js'], ['save', 'Box'], null]);
        const { edge } = sent(desk.beside(first.at, { edge: { from: 'src/main.js', to: 'src/store/load.js', label: '' } })); eq(edge.links.rows, [{ from: 'main.js', to: 'load.js', file: 'src/main.js', line: 1 }]);
    });
    test('each question is of the picture it names, and of an old one it is said', () => {
        const calls = desk.picture({ kind: 'calls' }, LOOK); eq(desk.beside(first.at, { node: 'src/main.js' }).node.what, 'file'); eq(desk.beside(calls.at, { node: 'src/main.js/start' }).node.what, 'function');
        eq(sent(desk.way(calls.at, 'src/main.js/start')), { view: { kind: 'calls', focus: 'src/main.js/start', depth: 1, way: 'both' }, chosen: ['src/main.js/start'] }); eq(desk.way(first.at, 'nothing'), null);
        throws(() => desk.picture({ kind: 'modules', within: 'nowhere' }, LOOK), /nothing is in "nowhere"/); check(/^# /.test(desk.words(calls.at)), 'the one before is still there');
        for (let i = 0; i < 8; i++) desk.picture({ kind: 'modules', max: 10 + i }, LOOK); throws(() => desk.beside(first.at), /no longer known/);
    });
    test('what a change reaches has tests in it, though the pictures have none', () => {
        const p = sent(desk.picture({ kind: 'touch', of: 'src/store/save.js', picture: 'modules' }, LOOK)), { whole } = sent(desk.beside(p.at)); eq([whole.touched.tests.rows, whole.touched.near.rows.map((r) => r.id), whole.touched.far.rows.map((r) => [r.name, r.by, r.distance])], [['tests/test_main.js'], ['src/store/load.js'], [['main.js', 'load.js', 2], ['test_main.js', 'main.js', 3]]]);
        check(/Tests that reach it/.test(desk.reach(p.at)), 'in words'); check(desk.picture({ kind: 'modules' }, { ...LOOK, tests: true }).places['tests/test_main.js'], 'and they are taken in when asked for'); desk.picture({ kind: 'modules' }, LOOK);
    });
    test('things, circles and pages of words can be sent', () => {
        eq(sent(desk.find('save', { limit: 2 }))[0].id, 'src/store/save.js/save'); eq(sent(desk.view({ kind: 'calls', focus: 'Box.turn' })).focus, 'src/store/save.js/Box/turn'); eq(sent(desk.uses('load')).by.map((u) => u.id).sort(), ['src/main.js/start', 'src/store/save.js/save']);
        eq(sent(desk.circles()).rows[0].files, ['src/store/load.js', 'src/store/save.js']); eq(sent(desk.explain('src/store')).page.path, 'src/store'); check(/circle/.test(desk.told('circles')) && /# shop/.test(desk.told('overview')), 'in words'); sent(desk.answer('what uses load', true));
        throws(() => desk.changes('src'), /no git history/); throws(() => desk.one('nobody'), /Nothing here is called/);
    });
    write('../old/src/main.js', "export function start() { return 1; }\nexport function stop() {}\n");
    const c = sent(await desk.compare(path.join(root, 'old'), { folder: true }));
    test('another version', () => {
        eq([c.page.files.added.of, c.page.files.changed.rows, c.page.names.gone.rows.map((s) => s.name)], [3, ['src/main.js'], ['stop']]); check(/Changed files \(1\)/.test(c.text), c.text);
        const p = sent(desk.picture({ kind: 'compare', with: c.page.with }, LOOK)); eq(p.laid.spec.nodes.find((n) => n.id === 'src/main.js').tone, 'amber');
        const d = desk.differs(c.page.with, 'src/main.js'); check(/stop/.test(d.original) && /load/.test(d.modified), 'both texts'); check(/stop/.test(desk.before(c.page.with, 'src/main.js').text) && desk.before(c.page.with, 'none') === null, 'the old one');
    });
} finally { try { fs.rmSync(root, { recursive: true, force: true }); } catch { /* the system clears it */ } }
done('codemap desk');
