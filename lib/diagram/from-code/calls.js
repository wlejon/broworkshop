// lib/diagram/from-code/calls.js — which function calls which.
//
// A call is followed where the code says what is called: a function of the file or
// one that is imported, a method of `this` or of what it comes from, and a method
// of something that was made with `new`, has a type, or is a class. Where it does
// not say, the call is counted in `facts.unknown` and not guessed at. C++ is
// followed by program.js, which knows its headers and namespaces.

import { circles, clip, many, named, near, short, specOf } from './clip.js';
import { TOP } from './js.js';
import { CPP, isCode } from './languages.js';
import { Project } from './project.js';
import { isTest } from './sources.js';

/** What a call in a unit of a file means: an id `file/function` or `file/Class/method`, or null. */
function target(p, path, u, call) {
    if (CPP.test(path)) return p.program.target(u, call);
    const id = (at) => (at ? `${at.path}/${at.cls ? `${at.name}/${at.method}` : at.name}` : null);
    const thing = (at) => {
        // A function, or a class, which is its constructor.
        if (!at) return null;
        if (at.all) return thing(p.given(at.path, 'default'));
        const { classes, units } = p.parsed(at.path), cls = classes.get(at.name);
        if (cls) return id(p.methodOf({ ...at, cls }, 'constructor')) || `${at.path}/${at.name}`;
        return units.has(at.name) ? `${at.path}/${at.name}` : null;
    };
    const own = u.cls ? { path, name: u.cls.name, cls: u.cls } : null, { name, on } = call;
    if (!on) return u.own.has(name) ? null : thing(p.lookup(path, name)) || script(p, path, name);
    if (on === '?') return null;
    if (on === 'this') return own && id(p.methodOf(own, name));
    if (on === 'super') return own && id(p.methodOf(p.classOf(path, u.cls.base[0]), name));
    if (on.startsWith('this.')) return own && id(p.methodOf(p.fieldOf(own, on.slice(5)), name));
    const type = u.types.get(on) || (!u.own.has(on) && p.parsed(path).types.get(on));
    if (type) return id(p.methodOf(p.classOf(path, type), name));
    if (u.own.has(on)) return null;
    const at = p.lookup(path, on);
    if (!at) return null;
    if (at.all) return thing(p.given(at.path, name));
    const cls = p.parsed(at.path).classes.get(at.name);
    if (cls) return id(p.methodOf({ ...at, cls }, name));
    // A constant whose value has functions in it: the constant stands for them. Else what it was made as.
    const made = p.parsed(at.path);
    return made.units.has(at.name) ? `${at.path}/${at.name}` : null;
}

/** Files without imports or exports share their names, as scripts of a page do; what a test has is for tests alone. */
function script(p, path, name) {
    const alone = (f) => { const q = p.parsed(f); return !q.imports.length && !q.exports.size; };
    if (!alone(path)) return null;
    const shared = (test) => p.src.keep('scripts', test ? 'tests' : '', () => { const out = new Map(); for (const f of p.src.paths) if (isCode(f) && !CPP.test(f) && isTest(f) === test && alone(f)) for (const n of [...p.parsed(f).units.keys(), ...p.parsed(f).classes.keys()]) if (n !== TOP) out.set(n, out.has(n) ? null : `${f}/${n}`); return out; });
    if (isTest(path) && shared(true).has(name)) return shared(true).get(name);
    return shared(false).get(name) || null;
}

/** The file that something with an id is in: the first part of it that is one. */
export function fileOf(src, id) { for (let i = id.lastIndexOf('/'); i > 0; i = id.lastIndexOf('/', i - 1)) { const f = id.slice(0, i); if (src.has(f)) return f; } return src.has(id) ? id : ''; }

/**
 * The calls in a Project as facts: `items`, every function there is by its id, `links` { from, to, count, line, kind, file },
 * and `unknown`, how many calls lead nowhere that can be said. `files` are the only ones whose calls are followed, and
 * `wanted(name, on)` says of a call whether it is; with either of them there are no `items`.
 */
export function callsAmong(p, { files = null, wanted = null } = {}) {
    const items = [], links = new Map(), all = !files && !wanted;
    let unknown = 0;
    const look = (path, u, id) => {
        if (all) items.push(id);
        for (const c of wanted ? u.some(wanted) : u.calls) {
            // In C++ one call may mean several: a function each system has its own of.
            const to = target(p, path, u, c), n = c.n || 1;
            if (!to || !to.length) { unknown += n; continue; }
            for (const t of typeof to === 'string' ? [to] : to) {
                if (t === id) continue;
                const key = `${id}\n${t}`, had = links.get(key);
                if (had) had.count += n; else links.set(key, { from: id, to: t, count: n, kind: c.kind || 'call', line: c.line + 1, ...(c.file || u.file ? { file: c.file || u.file } : {}) });
            }
        }
    };
    for (const path of files || p.files) {
        const { units, classes } = p.parsed(path);
        for (const [name, u] of units) if (name !== TOP || u.calls.length) look(path, u, `${path}/${name}`);
        for (const [name, c] of classes) {
            for (const [m, u] of c.units) look(path, u, `${path}/${name}/${m}`);
            // One without a constructor is made all the same.
            if (all && /^(?:class|struct|union)$/.test(c.kind) && !c.units.has('constructor')) items.push(`${path}/${name}`);
        }
    }
    // What is in a file that is not asked about, as a test, is not here.
    const known = new Set(all ? items : p.files);
    return { items, unknown, links: [...links.values()].filter((l) => known.has(all ? l.to : fileOf(p.src, l.to))) };
}
/** Calls as other pictures and pages take them. */
export const plainly = (links) => links.map((l) => ({ from: l.from, to: l.to, count: l.count, line: l.line, ...(l.file ? { file: l.file } : {}), ...(l.kind !== 'call' ? { kind: l.kind } : {}) }));

/** The look of a function's box: its own name, and small under it its file, where no group round it says which that is. */
export function called(q, src) {
    const parts = q.path.split('/');
    let n = parts.length;
    while (n > 0 && !src.has(parts.slice(0, n).join('/'))) n--;
    const own = parts.slice(n), shown = q.label.split('/'), over = shown.length - own.length, name = (over < 0 ? shown : own).join('.'), detail = over > 0 ? short(shown.slice(0, over).join('/')) : '';
    return name.endsWith(TOP) ? { shape: 'pill', tone: 'green', label: 'on loading', detail } : { label: `${name || q.label}()`, detail };
}

/**
 * The calls of a project as a spec. Options: `focus` a function (`name`, `Class/method`, `file.js/name`)
 * with those `depth` calls from it, `way` 'out' for what it calls, 'in' for what calls it, or 'both';
 * `within` a folder or file; `max`, `edges`; and Project's `ignore`, `alias`, `tests`.
 */
export function calls(from, { max = 36, edges, within = '', among = null, focus = null, depth = 2, way = 'both', title, direction = 'right', ...o } = {}) {
    const p = from instanceof Project ? from : new Project(from, o), { items, unknown, links } = p.called ||= callsAmong(p);
    let use = links;
    const busy = new Set(use.flatMap((l) => [l.from, l.to]));
    // Code of a file itself, and classes, only where a call leads from or to them.
    let some = items.filter((i) => busy.has(i) || !(i.endsWith(`/${TOP}`) || /\/[A-Z][\w$]*$/.test(i))), keep = [];
    const lone = some.filter((i) => !busy.has(i)).length;
    if (focus) { keep = named(some, focus, 'function').slice(0, 4); const got = near(keep, use, depth, way); some = some.filter((i) => got.has(i)); use = use.filter((l) => got.has(l.from) && got.has(l.to)); } else some = some.filter((i) => busy.has(i));
    if (!some.length) throw new Error('diagram: no function here calls another');
    const turns = circles(some, use), c = clip(some, use, { max, ...(edges ? { edges } : {}), within, among, keep, hubs: !focus, nest: 2 }), notes = [...p.notes];
    if (!focus && lone) notes.push(`${many(lone, ['function', 'functions'])} that nothing here calls and that call nothing are left out.`);
    return specOf(c, {
        direction, focus: keep, notes, noun: ['function', 'functions'], says: { count: 'more calls', fills: [{ fill: 'green', label: 'code that runs when its file is loaded' }] },
        title: title ?? `${p.src.name ? `${p.src.name}: ` : ''}${focus ? `${way === 'in' ? 'what calls' : way === 'out' ? 'what is called by' : 'calls round'} ${keep[0].split('/').pop()}` : `calls of ${many(some.length, ['function', 'functions'])}`}${within ? ` in ${within}` : ''}`,
        node: (q) => called(q, p.src),
        facts: { unknown, circles: turns, calls: plainly(use) },
    });
}
