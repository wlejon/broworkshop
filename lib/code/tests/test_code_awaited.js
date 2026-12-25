// Callbacks and .then() made await, and a file split into several: what comes out, what is refused, and what is said.
import { check, eq, test, done, waitRealtime } from '/lib/kit/test.js';
import { toAsync } from '/lib/code/js/awaited.js';
import { groupsOf, splitFile } from '/lib/code/js/split.js';
import { projectOf } from '/lib/code/js/project.js';
import { Names } from '/lib/code/names.js';

const settle = (promise, what = 'the plan') => { let state = 0, value, error; Promise.resolve(promise).then((v) => { value = v; state = 1; }, (e) => { error = e; state = 2; }); waitRealtime(() => state, what); if (state === 2) throw error; return value; };
const folder = (files) => { const names = new Names({ read: (f) => files[f] ?? null }); names.setFiles(Object.keys(files)); settle(names.whole(), 'the index'); return projectOf(names, { root: '/p' }); };
const made = (plan) => { check(!plan.refused, plan.refused); return Object.fromEntries(plan.changes.map((c) => [c.file, c.after])); };
const waits = (text, name, options = {}) => { const at = text.indexOf(name); check(at >= 0, `${name} is there`); return settle(toAsync(folder({ '/p/a.js': text }), '/p/a.js', { at, ...options })); };
const becomes = (text, name, want, options) => eq(made(waits(text, name, options))['/p/a.js'], want);
const refused = (plan, re) => check(re.test(plan.refused), `refused with ${re}, not ${JSON.stringify(plan.refused)}: ${JSON.stringify(plan.changes.map((c) => c.after))}`);

test('a chain of then', () => {
    becomes('export function load(url) {\n    return fetch(url).then((res) => res.json()).then((data) => {\n        if (!data) return null;\n        return data.items;\n    });\n}\n', 'load',
        'export async function load(url) {\n    const res = await fetch(url);\n    const data = await res.json();\n    if (!data) return null;\n    return data.items;\n}\n');
    becomes('if (a) {\n    b();\n}\nconst f = (id) => get(id).then((id) => more(id)).then((res) => res.a);\n', 'f =',
        'if (a) {\n    b();\n}\nconst f = async (id) => {\n    const id2 = await get(id);\n    const res = await more(id2);\n    return res.a;\n};\n');
    becomes('function go(a) {\n    if (a) {\n        return p(a).then((x) => { use(x); });\n    }\n    other();\n}\n', 'go', 'async function go(a) {\n    if (a) {\n        const x = await p(a);\n        use(x);\n        return;\n    }\n    other();\n}\n');
    becomes('async function g() {\n    const n = await p().then((x) => x + 1);\n    return n;\n}\n', 'g()', 'async function g() {\n    const x = await p();\n    const n = x + 1;\n    return n;\n}\n');
    const method = made(waits('class A {\n    load() {\n        return this.p.then((x) => { this.x = x; });\n    }\n}\n', 'load'))['/p/a.js'];
    eq(method, 'class A {\n    async load() {\n        const x = await this.p;\n        this.x = x;\n    }\n}\n');
});

test('errors, and what is done in any case', () => {
    becomes('function save(x) {\n    busy(true);\n    return put(x).then(done).catch((e) => { warn(e); return null; }).finally(() => busy(false));\n}\n', 'save',
        'async function save(x) {\n    busy(true);\n    try {\n        const value = await put(x);\n        return await done(value);\n    } catch (e) {\n        warn(e); return null;\n    } finally {\n        await busy(false);\n    }\n}\n');
    becomes('async function f() {\n    const x = await p().catch(() => 0);\n    use(x);\n}\n', 'f()', 'async function f() {\n    let x;\n    try {\n        x = await p();\n    } catch {\n        x = 0;\n    }\n    use(x);\n}\n');
});

test('callbacks', () => {
    const text = "function read(name, done) {\n    fs.readFile(name, 'utf8', (err, text) => {\n        if (err) return done(err);\n        parse(text, (e, tree) => {\n            if (e) throw e;\n            done(null, tree);\n        });\n    });\n}\n";
    const plan = waits(text, 'read', { promises: { 'fs.readFile': 'fsp.readFile' } });
    eq(made(plan)['/p/a.js'], "async function read(name, done) {\n    let text;\n    try {\n        text = await fsp.readFile(name, 'utf8');\n    } catch (err) {\n        return done(err);\n    }\n    const tree = await new Promise((resolve, reject) => { parse(text, (e, tree) => (e ? reject(e) : resolve(tree))); });\n    done(null, tree);\n}\n");
    check(plan.unsure.some((u) => /called once/.test(u.why)) && plan.unsure.some((u) => /answers a promise/.test(u.why)), JSON.stringify(plan.unsure));
    becomes('function later() {\n    setTimeout(() => {\n        go();\n    }, 10);\n}\n', 'later', 'async function later() {\n    await new Promise((resolve) => { setTimeout(resolve, 10); });\n    go();\n}\n');
});

test('what does not come to the same is left', () => {
    refused(waits('function f() {\n    p.then(g);\n    after();\n}\n', 'f()'), /done after it/);
    refused(waits('function f() {\n    return p.then((x) => {\n        if (x) return 1;\n        return 2;\n    }).then(g);\n}\n', 'f()'), /returns from the middle/);
    refused(waits('class A {\n    constructor() {\n        p.then((x) => { this.x = x; });\n    }\n}\n', 'constructor'), /constructor cannot wait/);
    refused(waits('function f() {\n    try {\n        return p.then(g);\n    } catch (e) { return 0; }\n}\n', 'f()'), /inside a try/);
    refused(waits('function f() {\n    list.forEach((x) => { g(x); });\n}\n', 'f()'), /no function here/);
    refused(waits('function f() {\n    load(1, (err, x) => {\n        use(x);\n        if (err) return;\n        more();\n    });\n}\n', 'f()'), /does not begin with a look/);
});

const A = "// a.js \u2014 things.\n\nimport { deep, other } from './deep.js';\n\n// \u2500\u2500 Loading \u2500\u2500\n\nlet count = 0;\n\n// Loads.\nexport function load(x) { count++; return deep(x); }\nexport const loaded = () => count;\n\n// \u2500\u2500 Showing \u2500\u2500\n\nconst SIZE = 3;\n\nexport function show(x) { return other(x, SIZE, loaded()); }\n";
const FILES = { '/p/a.js': A, '/p/deep.js': 'export const deep = (x) => x;\nexport const other = (...x) => x;\n', '/p/user.js': "import { load, show } from './a.js';\nload(1);\nshow(2);\n" };

test('the groups of a file', () => {
    const { by, groups } = settle(groupsOf(folder(FILES), '/p/a.js'));
    eq([by, groups.map((g) => [g.title, g.to, g.names, g.uses])], ['headings', [['Loading', '/p/loading.js', ['count', 'load', 'loaded'], []], ['Showing', '/p/showing.js', ['SIZE', 'show'], ['Loading']]]]);
    const use = settle(groupsOf(folder({ '/p/a.js': 'export function a() { return b(); }\nfunction b() { return 1; }\nlet n = 0;\nexport function upAll() { n++; }\nexport function get() { return n; }\n' }), '/p/a.js'));
    eq([use.by, use.groups.map((g) => [g.to, g.names])], ['use', [['/p/a2.js', ['a', 'b']], ['/p/up-all.js', ['n', 'upAll']], ['/p/get.js', ['get']]]]);
});

test('a file split', () => {
    const parts = [{ to: '/p/loading.js', names: ['count', 'load', 'loaded'] }], after = made(settle(splitFile(folder(FILES), '/p/a.js', { parts })));
    eq(after['/p/loading.js'], "import { deep } from './deep.js';\n\nlet count = 0;\n\n// Loads.\nexport function load(x) { count++; return deep(x); }\nexport const loaded = () => count;\n");
    eq(after['/p/a.js'], "// a.js \u2014 things.\n\nimport { other } from './deep.js';\nimport { loaded } from './loading.js';\n\n// \u2500\u2500 Showing \u2500\u2500\n\nconst SIZE = 3;\n\nexport function show(x) { return other(x, SIZE, loaded()); }\n");
    eq(after['/p/user.js'], "import { show } from './a.js';\nimport { load } from './loading.js';\nload(1);\nshow(2);\n");
    const kept = made(settle(splitFile(folder(FILES), '/p/a.js', { parts, keep: true })));
    check(!kept['/p/user.js'] && kept['/p/a.js'].includes("export { load, loaded } from './loading.js';"), kept['/p/a.js']);
    const all = made(settle(splitFile(folder({ ...FILES, '/p/all.js': "import * as a from './a.js';\na.load();\n" }), '/p/a.js', { parts })));
    check(!all['/p/all.js'] && all['/p/a.js'].includes("export { load } from './loading.js';"), all['/p/a.js']);
    refused(settle(splitFile(folder(FILES), '/p/a.js', { parts: [{ to: '/p/loading.js', names: ['load', 'loaded'] }] })), /changes count.*go together/);
    refused(settle(splitFile(folder(FILES), '/p/a.js', { parts: [{ to: '/p/deep.js', names: ['show'] }] })), /is there already/);
    refused(settle(splitFile(folder({ '/p/a.js': 'export const a = 1;\nexport const b = a + 1;\nexport const c = b + 1;\n' }), '/p/a.js', { parts: [{ to: '/p/b.js', names: ['b'] }] })), /while they are loaded/);
});

done('lib/code awaited');
