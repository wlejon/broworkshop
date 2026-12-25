// impact.js — what a change touches, for one who is about to make it or has just made it: functions, tests,
// documents and other repositories, how surely each, which tests to run first, and what no test covers.
//
// Everything is found by what the code, git and a repository's own rules say; each find has a number from 0
// to 1 for how far that can be trusted, and the reason in words. The numbers are judgements and not
// measurements: they put things in order and into three words, certain, likely and maybe.
//
//   certain   the code says so: it calls it within two steps, or is itself changed
//   likely    a longer way of calls, or a name of a script's API that few tests use and that leads there
//   maybe     changed together with it before, called alike, or many steps away

import { CPP, isCode } from '/lib/diagram/from-code/languages.js';
import { folderOf, isTest } from '/lib/diagram/from-code/sources.js';
import { Bindings } from './bindings.js';
import { goneFrom, namedThing, placesOf, saying, thingsIn } from './change.js';
import { lasting, Times } from './times.js';

/** Steps that calls are followed back, and how many functions one changed one may lead to. */
const DEEP = 7, WIDE = 4000;
/** A name that more tests use than this says nothing of any one of them. */
const COMMON = 40, RARE = 12;
/** What starting a test takes, in seconds, and what one takes whose time nobody knows. */
const START = 1, GUESS = 4;
/** So many tests are in the command that runs the first of them. */
const AT_ONCE = 12;

export const sure = (p) => (p >= 0.75 ? 'certain' : p >= 0.4 ? 'likely' : 'maybe');
const LEVEL = { certain: 0, likely: 1, maybe: 2 };
const byPath = (p) => (/(?:^|\/)test[-_][^/]*\.(?:[cm]?[jt]s|py)$|[-_.](?:test|spec)\.(?:[cm]?[jt]sx?|py)$/.test(p));
const DOCS = /\.(?:md|rst|txt)$|(?:^|\/)docs?\/[^/]+\.(?:js|ts|html)$/i, NO_DOC = /(?:^|\/)(?:CMakeLists\.txt|LICENSE[^/]*|repos\.txt|requirements\.txt)$|(?:^|\/)(?:tests?|bench)\/|\.d\.ts$/i;
/** A name that is not also a word of plain English. */
const distinct = (n) => n.length > 4 && (/[a-z][A-Z]|_|\d/.test(n) || n.length > 12);
const nameOf = (s) => (s.of ? `${s.of}.${s.name}` : s.name);

/** Tests as they are run: of a file the tests it is, is built into, or is read by. */
class Runs {
    constructor(atlas, runners, programs) { this.atlas = atlas; this.runners = runners; this.programs = programs; this.known = new Map(); this.targets = new Map(); for (const t of atlas.building.targets) for (const f of t.files) { if (!this.targets.has(f)) this.targets.set(f, []); this.targets.get(f).push(t); } }
    repo(path) { const i = path.indexOf('/'), r = i < 0 ? '' : path.slice(0, i); return this.runners.has(r) ? r : ''; }
    of(path) { if (!this.known.has(path)) this.known.set(path, this._of(path)); return this.known.get(path); }
    _of(path) {
        const repo = this.repo(path), pre = repo ? `${repo}/` : '', own = path.slice(pre.length), bro = this.runners.get(repo) === 'run_tests', m = /^tests\/windowed\/([^/]+)\//.exec(own);
        if (bro && m) return [{ name: `windowed/${m[1]}`, repo, file: path }];
        if (byPath(path) && !CPP.test(path)) return [{ name: bro ? own.replace(/^tests\//, '') : own, repo, file: path }];
        const built = (this.targets.get(path) || []).filter((t) => t.kind === 'executable');
        if (built.length) return built.map((t) => ({ name: (this.programs.get(repo) || ((n) => (bro ? `native/${n}` : n)))(t.name), repo, file: path, target: t.name }));
        // A part of tests: those that bring it in, whatever way that is.
        const seen = new Set([path]), out = new Map();
        for (let edge = [path], k = 0; edge.length && k < 4; k++) {
            const more = [];
            for (const f of edge) for (const l of this.users.get(f) || []) if (!seen.has(l) && isTest(l)) { seen.add(l); more.push(l); if ((byPath(l) && !CPP.test(l)) || this.targets.has(l)) for (const t of this.of(l)) out.set(t.name, t); }
            edge = more;
        }
        return [...out.values()];
    }
    get users() { return this._users ||= (() => { const out = new Map(); for (const l of this.atlas.graph.links) { if (!out.has(l.to)) out.set(l.to, []); out.get(l.to).push(l.from); } return out; })(); }
}

/** The command that runs tests of a repository. */
function commandOf(runner, names) {
    if (!names.length) return '';
    // A program the script does not know has no folder in its name; it is run by itself.
    if (runner === 'run_tests') { const own = names.filter((n) => n.includes('/')); return own.length ? `tests/run_tests.sh ${own.join(' ')}` : ''; }
    if (runner === 'validate') return `bash scripts/validate.sh --tests ${[...new Set(names.map((n) => (n.startsWith('lib/') ? 'lib-tests' : n.replace(/\/tests?\/[^/]+$/, ''))))].join(' ')}`;
    return runner === 'ctest' ? `ctest -R "^(${names.join('|')})$"` : '';
}

/**
 * What a change touches.
 *
 * `change` is `{ what, says, files }` with `files` of parseDiff(), each with `later` (runs since) and `old` (its text before)
 * where those are known; or `{ what, names }`. The rest is what it is looked for in: `atlas` an Atlas with tests, of one
 * repository or of several under one folder; `home` the first part of the paths of the one that changed, '' when there is
 * but one; `runners` Map of repository -> 'run_tests' | 'validate' | 'ctest' | '', `programs` Map of repository -> a function
 * from a test program's name to what it is called where tests are run; `history` the commits before the change;
 * `times` a Times; `rules` [{ paths, command }] of its own; `others` [{ name, src }], repositories that are only searched for names.
 */
export function impactOf(change, { atlas, home = '', runners = new Map([['', '']]), programs = new Map(), history = null, times = new Times(), rules = [], others = [] }) {
    const { src } = atlas, pre = home ? `${home}/` : '', here = (p) => (p.startsWith(pre) ? p.slice(pre.length) : `../${p}`), repoOf = (p) => (home && !p.startsWith(pre) ? p.slice(0, p.indexOf('/')) : ''), at = (s) => `${here(s.file)}:${s.line}`;
    const runs = new Runs(atlas, runners, programs), bindings = new Bindings(src), notes = [], tests = new Map(), docs = new Map(), repos = new Map(), reached = new Map(), api = new Map(), files = [], changed = new Map(), plain = [];

    // --- what is changed -----------------------------------------------------------------------------

    /** Adds something that changed; `seeds` are the ids of functions that calls are followed back from. */
    const add = (id, s, kind, lines, seeds = [id], weak = 1) => { if (!changed.has(id)) changed.set(id, { id, name: s.name, of: s.of || '', kind, file: s.file, line: lines[0] || s.line, lines, seeds, weak, tests: new Set() }); return changed.get(id); };
    const whole = (s, lines = []) => {
        const parts = s.picture === 'classes' ? (placesOf(atlas).get(s.file) || []).concat(atlas.symbolsOf(s.id.slice(0, s.id.lastIndexOf('/')))).filter((q) => q.id.startsWith(`${s.id}/`)).map((q) => q.id) : [];
        // Its lines are those of what it holds, and not of any one method.
        add(s.id, s, s.kind, lines, [s.id, ...parts, ...(s.name === 'constructor' ? [s.id.slice(0, s.id.lastIndexOf('/'))] : [])], parts.length && lines.length ? 0.6 : 1);
    };
    const loose = new Set();
    for (const f of change.files || []) {
        const path = pre + f.path, one = { path: f.path, from: f.from, status: f.status, things: 0, idle: false, test: isTest(f.path), code: isCode(f.path) && !DOCS.test(f.path) };
        files.push(one);
        if (f.status === 'D' || !src.has(path)) { if (f.status !== 'D') notes.push(f.status === 'A' && !f.later ? `${f.path} is new, and not there now: what it brings is not known.` : `${f.path} is not there any more.`); if (f.old && one.code) one.gone = goneFrom(atlas, path, f.from, f.old).slice(0, 20); continue; }
        if (!one.code || !atlas.own.has(path)) { if (!DOCS.test(f.path)) plain.push(f.path); continue; }
        const got = thingsIn(atlas, path, f.runs, f.later || []);
        one.idle = got.idle && f.runs.length > 0;
        if (f.old && f.status !== 'A') one.gone = goneFrom(atlas, path, f.from, f.old).slice(0, 20);
        if (one.test) continue;
        for (const { s, lines } of got.things.values()) { whole(s, lines); one.things++; }
        for (const [name, line] of got.given) { const by = saying(atlas, path, name); add(`${path}#${name}`, { name, file: path, line }, 'constant', [line], by.map((b) => b.s.id), 0.8); one.things++; }
        if (got.loose || got.given.size) loose.add(path);
        one.loose = got.loose;
    }
    for (const name of change.names || []) {
        const s = namedThing(atlas, name, pre);
        if (s.kind === 'file') { files.push({ path: here(s.file), from: here(s.file), status: 'M', things: 0, idle: false, test: isTest(s.file), code: true }); loose.add(s.file); if (!isTest(s.file)) for (const q of placesOf(atlas).get(s.file) || []) if (!q.of) whole(q); } else { whole(s); if (!files.some((f) => f.path === here(s.file))) files.push({ path: here(s.file), from: here(s.file), status: 'M', things: 1, idle: false, test: isTest(s.file), code: true }); }
    }
    const work = files.filter((f) => !f.idle), code = work.filter((f) => f.code && !f.test);

    // --- what leads there --------------------------------------------------------------------------------

    const back = atlas.keep('leading back', () => { const m = new Map(); for (const l of atlas.calling.concat(atlas.classy.links)) { if (!m.has(l.to)) m.set(l.to, []); m.get(l.to).push(l); } return m; });
    const place = (id) => atlas.placeOf('calls', id) || { file: '', line: 1 }, why = new Map();
    const evidence = (t, kind, p, says, of = '') => {
        const key = `${t.repo}\n${t.name}`;
        if (!tests.has(key)) tests.set(key, { ...t, ev: new Map() });
        const { ev } = tests.get(key), had = ev.get(kind);
        if (!had || had.p < p) ev.set(kind, { p, says });
        if (of && p >= 0.4) changed.get(of).tests.add(key);
    };
    const named = (c, name, d, from) => { if (!api.has(name)) api.set(name, new Map()); const list = api.get(name), had = list.get(c.id); if (!had || had.d > d) list.set(c.id, { of: c.id, d, weak: c.weak, from }); };
    for (const c of changed.values()) {
        const seen = new Map(c.seeds.map((id) => [id, { d: 0, soft: false }])), bound = (id, file, line, d) => { const names = bindings.at(file, line); for (const n of names) named(c, n, d, id); return names.length > 0; };
        // A changed line that is itself under a name goes no farther than that: who puts the name there does not run it.
        let edge = c.seeds.slice();
        if (CPP.test(c.file) && c.lines.length) { const under = c.lines.filter((l) => bound(c.id, c.file, l, 0)); if (under.length === c.lines.length) edge = []; }
        for (const id of c.seeds.slice(0, 40)) { const s = atlas.symbol('calls', id); if (s && isCppFunction(s)) for (const n of bindings.given(s)) named(c, n, 0, id); }
        for (let d = 1; edge.length && d <= DEEP && seen.size < WIDE; d++) {
            const more = [];
            for (const id of edge) for (const l of back.get(id) || []) {
                if (seen.has(l.from)) continue;
                const from = place(l.from), file = l.file || from.file, line = l.line || from.line, soft = seen.get(id).soft || l.kind === 'override';
                const p = c.weak * (soft ? 0.6 : 1) * (d <= 2 ? 0.9 : d <= 4 ? 0.6 : 0.3);
                if (isTest(file)) { seen.set(l.from, { d, soft }); more.push(l.from); for (const t of runs.of(file)) evidence(t, 'calls', p, `${d === 1 ? 'calls' : `reaches in ${d} steps`} ${nameOf(c)}`, c.id); continue; }
                const had = reached.get(l.from);
                if (!had || had.p < p) reached.set(l.from, { id: l.from, file, line, distance: d, via: id, p, of: c.id });
                if (CPP.test(file) && bound(l.from, file, line, d)) continue;
                seen.set(l.from, { d, soft }); more.push(l.from);
                const s = CPP.test(file) ? atlas.symbol('calls', l.from) : null;
                if (s) for (const n of bindings.given(s)) named(c, n, d, l.from);
            }
            edge = more;
        }
        if (seen.size >= WIDE) why.set(c.id, 'used nearly everywhere');
    }
    for (const id of changed.keys()) reached.delete(id);

    // What is in no function: for those that bring the file in.
    for (const path of loose) for (let edge = [path], d = 1, seen = new Set(edge); edge.length && d <= 3; d++) {
        const more = [];
        for (const f of edge) for (const u of runs.users.get(f) || []) {
            // From a header to the file of its name is no use of it.
            if (seen.has(u) || (d === 1 && !isTest(u) && !/\.(?:h|hh|hpp|hxx|inl|ipp)$/i.test(path) && CPP.test(path))) continue;
            seen.add(u); more.push(u);
            const p = d === 1 ? 0.45 : 0.2, r = repoOf(u);
            if (isTest(u)) for (const t of runs.of(u)) evidence(t, 'brings', p, `${d === 1 ? 'includes' : 'includes by way of others'} ${here(path)}`); else if (r) other(r, p, `includes ${here(path)}`, { id: u, at: `${here(u)}:1`, p });
        }
        edge = more;
    }

    // --- names a script calls ------------------------------------------------------------------------------

    const scripts = src.paths.filter((p) => p.startsWith(pre) && isTest(p) && isCode(p) && !CPP.test(p)), says = (s, p) => s.keep('members', p, () => membersOf(s.text(p)));
    const wanted = new Map();
    for (const [name, by] of api) { const list = [...by.values()], best = list.reduce((a, b) => (b.d < a.d || (b.d === a.d && b.weak > a.weak) ? b : a)); wanted.set(name, { ...best, users: [], list }); }
    if (wanted.size) for (const p of scripts) for (const n of says(src, p)) if (wanted.has(n)) wanted.get(n).users.push(p);
    for (const [name, w] of wanted) {
        const { users } = w, words = new Set(wordsOf(place(w.from).file.split('/').pop()));
        for (const f of users) {
            // Of a name that many use, those whose own names say it is about the same.
            const near = wordsOf(f.slice(pre.length)).some((q) => words.has(q));
            if (users.length > COMMON && !near) continue;
            for (const t of runs.of(f)) for (const { of, d, weak } of w.list) {
                const p = weak * (users.length <= RARE ? (d <= 1 && distinct(name) ? 0.85 : 0.6) : users.length <= COMMON ? 0.35 : 0.2) * (d > 5 ? 0.5 : d > 3 ? 0.75 : 1) + (near && users.length <= COMMON ? 0.08 : 0);
                evidence(t, 'api', Math.min(0.9, p), `uses ${name}, which leads to ${nameOf(changed.get(of))}`, of);
            }
        }
    }

    // --- what git and the names of files say -----------------------------------------------------------------

    const document = (path, p, says2) => { const had = docs.get(path); if (!had || had.p < p) docs.set(path, { path, p, why: says2 }); };
    for (const f of work.slice(0, 60)) {
        if (f.test && f.status !== 'D') for (const t of src.has(pre + f.path) ? runs.of(pre + f.path) : []) evidence(t, 'own', 0.95, f.status === 'A' ? 'is new' : 'is itself changed');
        if (!f.test && !f.code && DOCS.test(f.path) && !NO_DOC.test(f.path)) continue;
        if (history && !f.test) for (const t of history.together([f.path], { least: 3, most: 40 })) {
            if (!src.has(pre + t.path) || t.share < 0.12) continue;
            const p = t.share >= 0.3 ? 0.4 : 0.2, words = `was changed with ${f.path} in ${t.both} of ${t.of} commits`;
            if (isTest(t.path)) for (const r of runs.of(pre + t.path)) evidence(r, 'history', p, words); else if (DOCS.test(t.path) && !NO_DOC.test(t.path)) document(t.path, p * 0.9, words);
        }
        if (f.test || f.status === 'D') continue;
        const stem = f.path.split('/').pop().replace(/\.\w+$/, '').toLowerCase();
        if (stem.length > 4 && !/^(?:index|types|utils?|common|config|helpers?)$/.test(stem)) for (const p of testFiles()) { const n = p.split('/').pop().replace(/\.\w+$/, '').replace(/^test[-_]|[-_.]test$|[-_.]spec$/gi, '').toLowerCase(); if (n === stem || (n.length > 4 && (n.startsWith(`${stem}_`) || stem.startsWith(`${n}_`)))) for (const t of runs.of(p)) evidence(t, 'name', n === stem ? 0.35 : 0.2, `is called like ${f.path}`); }
    }
    // Where nothing better is known, the tests in a folder that is called like the changed file's own.
    function testFiles() { return atlas.keep('test files', () => src.paths.filter((p) => isTest(p) && isCode(p))).filter((p) => p.startsWith(pre)); }
    for (const dir of new Set(code.map((f) => folderOf(f.path).split('/').pop().toLowerCase()))) {
        if (dir.length < 3 || dir === 'src' || dir === 'lib') continue;
        for (const p of testFiles()) if (wordsOf(folderOf(p.slice(pre.length))).includes(dir)) for (const t of runs.of(p)) evidence(t, 'folder', 0.12, `is in the tests of ${dir}`);
    }

    // --- documents ----------------------------------------------------------------------------------------------

    const terms = new Map(), term = (w, p, says2) => { if (!terms.has(w) || terms.get(w).p < p) terms.set(w, { p, says: says2 }); };
    for (const f of work) if (!f.test) { term(f.path, 0.9, `names ${f.path}`); if (f.path.includes('/') && f.path.split('/').pop().length > 6) term(f.path.split('/').pop(), 0.6, `names ${f.path.split('/').pop()}`); }
    for (const c of changed.values()) if (distinct(c.name)) term(c.name, c.kind === 'constant' ? 0.45 : 0.6, `speaks of ${c.name}`);
    for (const [name, w] of wanted) if (w.d <= 2 && distinct(name)) term(name, w.d ? 0.45 : 0.55, `tells of ${name}, which leads to ${nameOf(changed.get(w.of))}`);
    for (const p of src.paths) {
        if (!p.startsWith(pre) || !DOCS.test(p) || NO_DOC.test(p.slice(pre.length))) continue;
        const own = p.slice(pre.length), mine = work.find((f) => f.path === own);
        if (mine) { document(own, 0.95, mine.status === 'A' ? 'is new' : 'is itself changed'); continue; }
        let best = null, many = 0;
        for (const w of src.keep('terms', p, () => termsOf(src.text(p)))) { const t = terms.get(w); if (t) { many++; if (!best || t.p > best.p) best = t; } }
        if (best) document(own, Math.min(0.95, best.p + 0.03 * Math.min(5, many - 1)), `${best.says}${many > 1 ? ` and ${many - 1} more` : ''}`);
    }
    for (const f of code) for (let d = folderOf(f.path), k = 0; d && k < 2; d = folderOf(d), k++) if (src.has(`${pre}${d}/README.md`)) { if (f.things) document(`${d}/README.md`, 0.3, `is of the folder ${d}`); break; }

    // --- other repositories ----------------------------------------------------------------------------------------

    function other(name, p, words, row = null) { const had = repos.get(name) || { name, p: 0, why: '', rows: [] }; if (p > had.p) { had.p = p; had.why = words; } if (row && !had.rows.some((r) => r.at === row.at)) had.rows.push(row); repos.set(name, had); }
    for (const r of reached.values()) { const n = repoOf(r.file); if (n) other(n, r.p, `${r.distance === 1 ? 'calls' : `reaches in ${r.distance} steps`} ${nameOf(changed.get(r.of))}`, { id: here(r.id), at: `${here(r.file)}:${r.line}`, p: r.p }); }
    const calls = new Map([...wanted].filter(([n, w]) => distinct(n) && w.d <= 3));
    if (calls.size) for (const o of others) {
        const found = [];
        for (const p of o.src.paths) {
            if (!/\.(?:[cm]?[jt]sx?|html)$/.test(p) || /\.(?:min|bundle)\./.test(p)) continue;
            const names = [...says(o.src, p)].filter((n) => calls.has(n));
            if (names.length) found.push([p, names]);
        }
        found.sort((a, b) => b[1].length - a[1].length || isTest(a[0]) - isTest(b[0]) || (a[0] < b[0] ? -1 : 1));
        const all = [...new Set(found.flatMap(([, n]) => n))];
        for (const [p, names] of found) other(o.name, calls.get(names[0]).d <= 1 ? 0.55 : 0.4, `${found.length} of its files use ${all.slice(0, 3).join(', ')}${all.length > 3 ? ` and ${all.length - 3} more` : ''}`, { id: `../${o.name}/${p}`, at: `../${o.name}/${p}:${lineOf(o.src.text(p), names[0])}`, p: 0.5 });
    }

    // --- the answer --------------------------------------------------------------------------------------------------

    const list = [...tests.values()].map((t) => {
        const ev = [...t.ev.values()].sort((a, b) => b.p - a.p), p = Math.min(0.97, 1 - ev.reduce((a, e) => a * (1 - e.p), 1)), time = times.of(t.name);
        return { name: t.name, repo: t.repo === home ? '' : t.repo, file: here(t.file), p: Number(p.toFixed(2)), sure: sure(p), why: ev[0].says, also: ev.slice(1, 3).map((e) => e.says), seconds: time.seconds, under: time.under, failed: time.failed };
    });
    // Within a word the one that is soonest to say something: how likely it is to, over how long it takes. One that failed the last time says less.
    const worth = (t) => (t.p * (t.failed ? 0.7 : 1)) / ((t.under ? t.seconds / 2 : t.seconds ?? GUESS) + START);
    list.sort((a, b) => LEVEL[a.sure] - LEVEL[b.sure] || worth(b) - worth(a) || (a.name < b.name ? -1 : 1));
    const things = [...changed.values()].map((c) => ({ id: here(c.id), name: nameOf(c), kind: c.kind, at: at(c), tests: [...c.tests].map((k) => tests.get(k).name), ...(why.has(c.id) ? { note: why.get(c.id) } : {}) })), first = list.filter((t) => t.sure !== 'maybe'), run = [];
    for (const r of new Set(first.map((t) => t.repo))) {
        const some = first.filter((t) => t.repo === r).slice(0, AT_ONCE), known = some.filter((t) => t.seconds !== null);
        run.push({ repo: r, command: commandOf(runners.get(r || home) || '', some.map((t) => t.name)), tests: some.length, seconds: known.reduce((a, t) => a + t.seconds, 0), unknown: some.length - known.length });
    }
    const gates = rules.filter((r) => work.some((f) => r.paths.some((p) => p.test(f.path)))).map((r) => ({ command: r.command, why: r.why }));
    return {
        what: change.what, says: change.says || '', home, files, plain,
        changed: things, gone: files.flatMap((f) => (f.gone || []).map((name) => ({ name, file: f.path }))),
        reached: [...reached.values()].sort((a, b) => b.p - a.p || a.distance - b.distance || (a.id < b.id ? -1 : 1)).map((r) => ({ id: here(r.id), at: `${here(r.file)}:${r.line}`, distance: r.distance, via: here(r.via), of: here(r.of), sure: sure(r.p) })),
        api: [...wanted].sort((a, b) => a[1].d - b[1].d || a[1].users.length - b[1].users.length).map(([name, w]) => ({ name, distance: w.d, tests: w.users.length, of: here(w.of) })),
        gates, tests: list, run,
        docs: [...docs.values()].sort((a, b) => b.p - a.p || (a.path < b.path ? -1 : 1)).map((d) => ({ path: d.path, sure: sure(d.p), why: d.why })),
        repos: [...repos.values()].sort((a, b) => b.p - a.p).map((r) => ({ name: r.name, sure: sure(r.p), why: r.why, of: r.rows.length, rows: r.rows.sort((a, b) => b.p - a.p).slice(0, 40).map(({ id, at: a }) => ({ id, at: a })) })),
        uncovered: things.filter((t) => !t.tests.length).map(({ id, name, at: a, kind }) => ({ id, name, at: a, kind })), notes,
    };
}

const isCppFunction = (s) => CPP.test(s.file) && s.picture === 'calls';
/** The names after a point, and those with a capital, in a script. */
function membersOf(text) { const out = new Set(); for (const m of text.matchAll(/\.([A-Za-z_$][\w$]*)|(?<![\w$.])([A-Z][\w$]*)/g)) out.add(m[1] || m[2]); return out; }
/** The words of a document that may be names, with paths and their last parts. */
function termsOf(text) { const out = new Set(); for (const [w] of text.matchAll(/[A-Za-z_$][\w$-]*(?:[./][\w$-]+)*/g)) { out.add(w); if (/[./]/.test(w)) { for (const p of w.split(/[./]/)) out.add(p); out.add(w.split('/').pop()); } } return out; }
/** The words in a file's path. */
function wordsOf(path) { return path.replace(/\.\w+$/, '').replace(/([a-z])([A-Z])/g, '$1_$2').toLowerCase().split(/[/_\-.]+/).filter((w) => w.length > 2 && !/^(?:tests?|host|src|native|bro)$/.test(w)); }
function lineOf(text, name) { const i = text.search(new RegExp(`(?:\\.|\\b)${name.replace(/\$/g, '\\$&')}(?![\\w$])`)); return i < 0 ? 1 : text.slice(0, i).split('\n').length; }

// --- in words -----------------------------------------------------------------------------------------------------

const plural = (n, one, more = `${one}s`) => `${n.toLocaleString('en')} ${n === 1 ? one : more}`;
const short = (s, most) => (s.length > most ? `${s.slice(0, most - 3)}...` : s);

/** The answer in at most a page, about 60 lines. */
export function impactText(i) {
    const out = [`# What ${i.what} touches`], part = (title, rows, most, more = (n) => `and ${n} more`) => { if (rows.length) out.push('', title, ...rows.slice(0, rows.length === most + 1 ? most + 1 : most).map((r) => `- ${short(r, 170)}`), ...(rows.length > most + 1 ? [`- ${more(rows.length - most)}`] : [])); };
    const idle = i.files.filter((f) => f.idle).length, first = i.tests.filter((t) => t.sure !== 'maybe'), maybe = i.tests.length - first.length;
    if (i.says) out.push(short(i.says, 170));
    out.push(`${plural(i.files.length, 'file')}${idle ? `, ${idle === 1 ? 'one' : idle} with comments only` : ''}; ${plural(i.changed.length, 'function, class or constant', 'functions, classes and constants')} changed, ${i.reached.length ? `${plural(i.reached.length, 'other')} can come there` : 'nothing else is known to come there'}.`);
    const by = new Map();
    for (const c of i.changed) { const f = c.at.replace(/:\d+$/, ''); if (!by.has(f)) by.set(f, []); by.get(f).push(c); }
    const code = [...by].sort((a, b) => b[1].length - a[1].length).map(([f, list]) => `${f}: ${list.slice(0, 6).map((c) => c.name).join(', ')}${list.length > 6 ? ` and ${list.length - 6} more` : ''}`);
    part('Changed:', [...code, ...(i.plain.length ? [`not followed, as no code that is read here: ${i.plain.slice(0, 5).join(', ')}${i.plain.length > 5 ? ` and ${i.plain.length - 5} more` : ''}`] : []), ...(i.gone.length ? [`gone: ${i.gone.slice(0, 6).map((g) => g.name).join(', ')}${i.gone.length > 6 ? ` and ${i.gone.length - 6} more` : ''}`] : [])], 5, (n) => `and ${plural(n, 'more row')}; --json has them all`);
    const row = (t) => `${t.repo ? `../${t.repo}: ` : ''}${t.name}, ${lasting(t)}, ${t.sure}: ${t.why}${t.failed ? ' (failed the last time)' : ''}`;
    part('Run first, in this order:', [...i.gates.map((g) => `${g.command} (${g.why})`), ...first.map(row)], AT_ONCE, (n) => `and ${n} more that are certain or likely`);
    if (!first.length && !i.gates.length) out.push('', i.tests.length ? 'No test is known to reach it; the nearest guesses:' : 'No test is known to reach it.', ...i.tests.slice(0, 6).map((t) => `- ${short(row(t), 170)}`));
    for (const r of i.run.slice(0, 2)) if (r.command) out.push(`${r.repo ? `In ../${r.repo}` : `The first ${r.tests} together`}: ${r.command}`, `  ${plural(r.tests, 'test')}, ${r.tests === r.unknown ? 'their times are not known' : `about ${lasting({ seconds: r.seconds })}${r.unknown ? ` and ${plural(r.unknown, 'test')} whose time is not known` : ''}`}.`);
    if (first.length && maybe) out.push(`${plural(maybe, 'other test')} may have to do with it; --json lists them.`);
    part('No test is known to reach:', i.uncovered.map((c) => `${c.name} (${c.at})`), 5);
    part('Comes there from elsewhere:', i.reached.filter((r) => !r.id.startsWith('../')).map((r) => `${r.id} (${r.at.slice(r.at.lastIndexOf(':') + 1)})${r.distance > 1 ? `, ${r.distance} steps` : ''}, ${r.sure}`), 4);
    part('Other repositories:', i.repos.map((r) => `${r.name}, ${r.sure}: ${r.why}; ${r.rows.slice(0, 2).map((q) => q.at).join(', ')}${r.of > 2 ? ` and ${r.of - 2} more places` : ''}`), 4);
    part('Documents to read again:', i.docs.filter((d) => d.sure !== 'maybe' && !/^is (?:new|itself)/.test(d.why)).map((d) => `${d.path}, ${d.sure}: ${d.why}`), 5);
    if (i.notes.length) out.push('', ...i.notes.slice(0, 3).map((n) => short(n, 170)));
    return `${out.join('\n')}\n`;
}
