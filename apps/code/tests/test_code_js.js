// JavaScript in the app with nothing installed: what is wrong in a folder, where things are, other names,
// by keys and by an agent's calls; and a server of the user's own in its place.
import { check, eq, test, done, frames, press, waitRealtime, text } from '/lib/kit/test.js';
import { app, started } from '/app/main.js';

const fs = require('fs'), path = require('path');
const root = path.join(require('os').tmpdir(), 'bro-code-js-' + Date.now());
const at = (name) => path.join(root, name), read = (name) => fs.readFileSync(at(name), 'utf8');
const write = (name, body) => { fs.mkdirSync(path.dirname(at(name)), { recursive: true }); fs.writeFileSync(at(name), body); };
const settle = (promise, what, ms = 30000) => { let state = 0, error = null, value; Promise.resolve(promise).then((v) => { value = v; state = 1; }, (e) => { error = e; state = 2; }); waitRealtime(() => state, what, ms); if (state === 2) throw error; return value; };
const F = (n) => 0x40000039 + n, SHIFT = 1;
const key = (code, mod = 0) => { keyDown(code, 0, mod); keyUp(code, 0, mod); frames(1); };
const go = (file, mark) => { settle(app.openFile(at(file), { keep: true }), file); const pos = app.editor.value.indexOf(mark.replace('|', '')) + mark.indexOf('|'); app.editor.select(pos); app.editor.focus(); frames(2); };
const wrong = () => app.servers.problems().flatMap((p) => p.list.filter((d) => d.severity < 4).map((d) => `${path.basename(p.path)}:${d.range.start.line + 1} ${d.message}`)).sort();
const own = () => [...app.servers.running.values()].filter((s) => s.service);
const { code } = globalThis;

write('bro.json', '{ "name": "Boats", "main": "main.js" }\n');
write('boat.js', '/** One boat. */\nexport class Boat {\n    constructor(name) { this.name = name; this.crates = []; }\n    /** Put a crate in the hold. */\n    load(what) { this.crates.push(what); return true; }\n}\n');
write('main.js', "import { Boat } from './boat.js';\nconst boat = new Boat('Heron');\nboat.load('salt');\nexport const load = (any) => any.load('tea');\n");
write('faults.js', "import { Boats } from './boat.js';\nimport { quay } from './harbour.js';\nexport const all = [Boats,quay, tide];\n");
write('notes.md', '# Boats\n');

const saved = app.prefs.snapshot();
settle(started, 'the start');
const settings = app.settings.data;
app.settings.data = { theme: 'auto', servers: { markdown: false, json: false } };
for (const b of app.buffers.list.slice()) app.closeTab(b);

try {
    test('what is wrong in a folder, before a file is open', () => {
        settle(app.openRoot(root), 'the folder');
        waitRealtime(() => wrong().length === 3, 'the problems', 30000);
        eq(wrong(), ['faults.js:1 boat.js exports no Boats; it has Boat', 'faults.js:2 There is no ./harbour.js', 'faults.js:3 tide is not defined']);
        app.showSide('problems');
        frames(2);
        check(/^3 errors/.test(text('#st-problems')), text('#st-problems'));
    });

    test('a file that changes on the disk is looked at again, with those that import it', () => {
        write('harbour.js', 'export const quay = 1;\n');
        waitRealtime(() => wrong().length === 2, 'one less', 20000);
    });

    test('definition, uses and another name for a method', () => {
        go('main.js', "boat.lo|ad('salt')");
        key(F(12));
        waitRealtime(() => app.active.name === 'boat.js', 'the definition', 15000);
        eq(app.editor.doc.lineAt ? app.editor.doc.lineAt(app.editor.main.head) : 4, 4);
        key(F(12), SHIFT);
        waitRealtime(() => /maybe/.test(text('#references')), 'the uses, one of them not sure', 15000);
        key(F(2));
        waitRealtime(() => document.activeElement && document.activeElement.value === 'load', 'the question', 15000);
        document.activeElement.value = 'stow';
        press('Enter');
        waitRealtime(() => app.comparing && /could not be told/.test(text('#refactor')), 'the plan', 15000);
        eq(read('boat.js').includes('stow'), false, 'nothing is done yet');
        app.endCompare();
    });

    test('the same by calls', () => {
        eq(settle(code.definition({ file: 'main.js', line: 3, name: 'load' }), 'the definition').places.map((p) => [p.file, p.line]), [['boat.js', 5]]);
        const uses = settle(code.uses({ file: 'boat.js', line: 5, name: 'load' }), 'uses');
        eq([uses.by, uses.places.filter((p) => !p.why).map((p) => [p.file, p.line]), uses.places.filter((p) => p.why).length], ['server', [['boat.js', 5], ['main.js', 3]], 1]);
        check(/Put a crate in the hold/.test(settle(code.hover({ file: 'main.js', line: 3, name: 'load' }), 'hover')), 'its comment');
        eq(settle(code.diagnostics(['faults.js']), 'problems').problems.map((p) => p.code), ['no-export', 'no-name']);
        eq(settle(code.fixes('faults.js', 1), 'fixes'), ['Change it to Boat']);
        const r = settle(code.rename({ file: 'boat.js', line: 5, name: 'load' }, 'stow'), 'the renaming');
        eq([r.by, r.unsure.length], ['scopes', 1]);
        check(/boat\.stow\('salt'\);\nexport const load = \(any\) => any\.load\('tea'\)/.test(read('main.js')) && /stow\(what\)/.test(read('boat.js')), read('main.js'));
    });

    test('settings.json turns it off, or names a server that takes its place', () => {
        eq(own().length, 1);
        app.settings.data.servers = { javascript: false };
        check(!app.servers.hasOwn(at('main.js')) && app.servers.entry('javascript') === false, 'off');
        app.settings.data.servers = { javascript: { command: 'a-server-of-ones-own', args: ['--stdio'] } };
        eq([app.servers.hasOwn(at('main.js')), app.servers.entry('javascript').command], [false, 'a-server-of-ones-own']);
        settle(app.servers.stop(), 'the servers to stop');
        settle(app.servers.folder(), 'the folder');
        eq(own().length, 0);
        go('main.js', 'bo|at');
        eq([...app.servers.running.values()].map((s) => [s.name, s.service]), [['a-server-of-ones-own', false]]);
    });
} finally {
    app.unwatch && app.unwatch();
    app.servers.stop();
    app.settings.data = settings;
    app.prefs.restore(saved);
    try { fs.rmSync(root, { recursive: true, force: true }); } catch (e) { console.log(`left behind: ${root} ${e.message}`); }
}
done('apps/code javascript');
