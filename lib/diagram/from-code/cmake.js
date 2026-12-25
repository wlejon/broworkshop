// lib/diagram/from-code/cmake.js — the targets of a CMake project and what they link.
//
// The lists are run, not only read: variables, lists, foreach, include,
// add_subdirectory, functions and macros with their arguments, so that a target
// made by a project's own function is found under its real name. Nothing is asked
// of the machine: both sides of an if() are taken.

import { circles, clip, many, named, near, specOf } from './clip.js';
import { folderOf, isTest, join, Sources } from './sources.js';

/** A list file as `[{ name, args: [{ t, q }], line }]`; `q` says an argument was quoted. */
export function commandsOf(text) {
    const out = [], n = text.length;
    let i = 0;
    const space = () => {
        for (;;) {
            while (i < n && /\s/.test(text[i])) i++;
            if (text[i] !== '#') return;
            const long = /^#\[(=*)\[/.exec(text.slice(i, i + 20)), end = long ? text.indexOf(`]${long[1]}]`, i) : text.indexOf('\n', i);
            i = end < 0 ? n : end + (long ? long[1].length + 2 : 1);
        }
    };
    const word = /[A-Za-z_]\w*/y, bare = /(?:\\[\s\S]|\$\([^)]*\)|"[^"\s]*"|[^\s()#"\\])+/y;
    while (i < n) {
        space(); word.lastIndex = i;
        const m = word.exec(text);
        if (!m) { i++; continue; }
        const start = i;
        i += m[0].length; space();
        if (text[i] !== '(') continue;
        i++;
        const args = [];
        for (let deep = 0; i < n;) {
            space();
            const c = text[i];
            if (c === undefined) break;
            if (c === ')') { i++; if (!deep) break; deep--; args.push({ t: ')' }); continue; }
            if (c === '(') { i++; deep++; args.push({ t: '(' }); continue; }
            if (c === '"') { let s = ''; for (i++; i < n && text[i] !== '"'; i++) { if (text[i] === '\\' && i + 1 < n) { i++; if (text[i] !== '\n') s += text[i]; } else s += text[i]; } i++; args.push({ t: s, q: true }); continue; }
            const raw = /^\[(=*)\[/.exec(text.slice(i, i + 20));
            if (raw) { const end = text.indexOf(`]${raw[1]}]`, i), stop = end < 0 ? n : end; args.push({ t: text.slice(i + raw[0].length, stop), q: true, raw: true }); i = stop + raw[0].length; continue; }
            bare.lastIndex = i;
            const b = bare.exec(text);
            if (!b) { i++; continue; }
            i += b[0].length; args.push({ t: b[0] });
        }
        out.push({ name: m[0].toLowerCase(), args, at: start });
    }
    return out;
}

/** What a generator expression comes to: `$<BUILD_INTERFACE:x>` and `$<$<CONFIG:Debug>:x>` are x. */
function plain(s) {
    while (s.startsWith('$<') && s.endsWith('>')) {
        const inner = s.slice(2, -1);
        let deep = 0, at = -1;
        for (let i = 0; i < inner.length; i++) { const c = inner[i]; if (c === '<') deep++; else if (c === '>') deep--; else if (c === ':' && !deep) { at = i; break; } }
        if (at < 0) return '';
        s = inner.slice(at + 1);
    }
    return s;
}

const LINK_WORDS = /^(?:PUBLIC|PRIVATE|INTERFACE|LINK_PUBLIC|LINK_PRIVATE|LINK_INTERFACE_LIBRARIES|debug|optimized|general)$/;
const ENDS = { function: 'endfunction', macro: 'endmacro', foreach: 'endforeach' };
const TESTS = /(?:^|[-_])(?:tests?|bench(?:mark)?s?|fuzz(?:er)?)(?:$|[-_])/i;

class Run {
    constructor(src) { this.src = src; this.targets = new Map(); this.alias = new Map(); this.links = []; this.functions = new Map(); this.done = new Set(); this.tests = new Set(); this.name = ''; this.steps = 0; }

    expand(args, vars) {
        const out = [];
        for (const a of args) {
            let { t } = a;
            if (!a.raw) for (let k = 0; k < 10 && t.includes('${'); k++) t = t.replace(/\$\{([^${}]*)\}/g, (_, name) => vars[name] ?? '');
            t = t.replace(/\$ENV\{[^}]*\}/g, '');
            if (a.q) out.push(t); else for (const p of t.split(';')) if (p) out.push(p);
        }
        return out;
    }

    file(path, vars, dir = folderOf(path)) {
        if (this.done.has(path) || !this.src.has(path)) return false;
        this.done.add(path);
        // A folder's list has variables of its own; what is included shares those of the list that includes it.
        const folder = /(?:^|\/)CMakeLists\.txt$/i.test(path), scope = folder ? Object.create(vars) : vars, here = vars.CMAKE_CURRENT_LIST_DIR, list = commandsOf(this.src.text(path));
        if (folder) { scope.CMAKE_CURRENT_SOURCE_DIR = `./${dir}`; scope['(caller)'] = vars; }
        scope.CMAKE_CURRENT_LIST_DIR = `./${folderOf(path)}`;
        const { at } = this;
        this.at = { file: path, pos: 0 };
        this.run(list, 0, list.length, scope, dir, 0);
        this.at = at;
        if (!folder) vars.CMAKE_CURRENT_LIST_DIR = here;
        return true;
    }

    run(list, lo, hi, vars, dir, deep) {
        for (let i = lo; i < hi; i++) {
            const c = list[i], end = ENDS[c.name];
            if (++this.steps > 400000) return;
            // Where a target is said to be is where the list of its folder asks for it, not in the function that makes it.
            if (!deep && this.at) this.at.pos = c.at;
            if (end) {
                let j = i + 1;
                for (let open = 1; j < hi; j++) { if (list[j].name === c.name) open++; else if (list[j].name === end && !--open) break; }
                if (c.name === 'foreach') this.each(this.expand(c.args, vars), list, i + 1, j, vars, dir, deep);
                else if (c.args.length) { const [name, ...takes] = this.expand(c.args, vars); this.functions.set(name.toLowerCase(), { takes, list, lo: i + 1, hi: j, macro: c.name === 'macro' }); }
                i = j; continue;
            }
            this.command(c, this.expand(c.args, vars), vars, dir, deep);
        }
    }

    each(args, list, lo, hi, vars, dir, deep) {
        const [name, ...rest] = args;
        let items = rest;
        if (rest[0] === 'RANGE') { const v = rest.slice(1).map(Number), [a, b] = v.length > 1 ? v : [0, v[0]]; items = []; for (let k = a; k <= b && items.length < 64; k += v[2] || 1) items.push(String(k)); } else if (rest[0] === 'IN') {
            items = [];
            for (let k = 1, lists = false; k < rest.length; k++) { if (rest[k] === 'LISTS') lists = true; else if (rest[k] === 'ITEMS') lists = false; else if (lists) items.push(...(vars[rest[k]] || '').split(';').filter(Boolean)); else items.push(rest[k]); }
        }
        const had = vars[name];
        for (const v of items.slice(0, 500)) { vars[name] = v; this.run(list, lo, hi, vars, dir, deep); }
        vars[name] = had;
    }

    call(f, args, vars, dir, deep) {
        if (deep > 16) return;
        // A macro sets what its caller sees; a function has its own.
        const own = f.macro ? vars : Object.create(vars);
        f.takes.forEach((t, k) => { own[t] = args[k] ?? ''; });
        args.forEach((a, k) => { own[`ARGV${k}`] = a; });
        own.ARGC = String(args.length); own.ARGV = args.join(';'); own.ARGN = args.slice(f.takes.length).join(';');
        if (!f.macro) own['(caller)'] = vars;
        this.run(f.list, f.lo, f.hi, own, dir, deep + 1);
    }

    target(name, kind, dir, sources) {
        if (!name || /[$<>]/.test(name)) return null;
        const had = this.targets.get(name), n = sources.filter((s) => /\.\w+$/.test(s) && !s.startsWith('$<')).length;
        if (had) { had.sources = Math.max(had.sources, n); this.holds(had, dir, sources); return had; }
        const t = { name, kind, dir, sources: n, files: [], file: this.at.file, line: this.src.text(this.at.file).slice(0, this.at.pos).split('\n').length };
        this.targets.set(name, t); this.holds(t, dir, sources);
        for (const s of sources) if (s.startsWith('$<TARGET_OBJECTS:')) this.links.push({ from: name, to: s.slice(17, -1), kind: 'link' });
        return t;
    }

    /** The sources of a target that are files here; those that are made while it is built are not. */
    holds(t, dir, sources) {
        for (const s of sources) { const p = /^\$<|^[A-Z_]+$/.test(s) ? null : join(s.startsWith('./') ? '' : dir, s); if (p && this.src.has(p) && !t.files.includes(p)) t.files.push(p); }
    }
    /** file(GLOB ...): the files here that patterns fit, as a list says them. */
    glob(patterns, dir, deep) {
        const out = [];
        for (const g of patterns) {
            const p = join(g.startsWith('./') ? '' : dir, g);
            if (!p) continue;
            const cut = deep && p.includes('/') ? p.lastIndexOf('/') + 1 : 0, one = (s) => s.replace(/[.+^${}()|\\]/g, '\\$&').replace(/\*/g, '[^/]*').replace(/\?/g, '[^/]'), fits = new RegExp(`^${one(p.slice(0, cut))}${deep ? '(?:.*/)?' : ''}${one(p.slice(cut))}$`);
            for (const f of this.src.list(fits)) out.push(`./${f}`);
        }
        return [...new Set(out)];
    }

    command({ name }, a, vars, dir, deep) {
        const own = this.functions.get(name);
        if (own) { this.call(own, a, vars, dir, deep); return; }
        if (/(?:^|_)add_executable$/.test(name)) { if (a[1] === 'ALIAS') this.alias.set(a[0], a[2]); else if (a[1] !== 'IMPORTED') this.target(a[0], 'executable', dir, a.slice(1)); return; }
        if (/(?:^|_)add_library$/.test(name)) {
            if (a[1] === 'ALIAS') { this.alias.set(a[0], a[2]); return; }
            if (a.includes('IMPORTED')) return;
            const kind = /^(?:STATIC|SHARED|MODULE|OBJECT|INTERFACE)$/.test(a[1]) ? a[1].toLowerCase() : 'static';
            this.target(a[0], kind, dir, a.slice(1)); return;
        }
        switch (name) {
        case 'project': if (!this.name) this.name = a[0] || ''; vars.PROJECT_NAME = a[0]; vars.PROJECT_SOURCE_DIR = `./${dir}`; if (!vars.CMAKE_PROJECT_NAME) vars.CMAKE_PROJECT_NAME = a[0]; break;
        case 'set': {
            const cut = a.findIndex((v) => v === 'CACHE' || v === 'PARENT_SCOPE'), v = (cut < 0 ? a : a.slice(0, cut)).slice(1).join(';');
            if (a[cut] === 'PARENT_SCOPE') { if (vars['(caller)']) vars['(caller)'][a[0]] = v; } else if (a[0]) vars[a[0]] = v;
            break;
        }
        case 'option': if (a[0]) vars[a[0]] ??= a[2] || 'OFF'; break;
        case 'list': if (a[0] === 'APPEND' || a[0] === 'PREPEND') { const was = vars[a[1]], more = a.slice(2).join(';'); vars[a[1]] = (a[0] === 'APPEND' ? [was, more] : [more, was]).filter(Boolean).join(';'); } break;
        case 'add_subdirectory': { const d = a[0] && join(a[0].startsWith('./') ? '' : dir, a[0]), up = d === null || d === undefined ? null : `${d ? `${d}/` : ''}CMakeLists.txt`; if (up) this.file(up, vars); break; }
        case 'include': {
            if (!a[0]) break;
            const at = /\.cmake$/.test(a[0]) ? [join(a[0].startsWith('./') ? '' : dir, a[0]), join('', a[0])] : this.src.list(new RegExp(`(?:^|/)${a[0].replace(/[^\w-]/g, '\\$&')}\\.cmake$`)).slice(0, 1);
            // What is included runs in the folder of the list that includes it.
            for (const p of at) if (p && this.file(p, vars, dir)) break;
            break;
        }
        case 'cmake_parse_arguments': {
            const k = a[0] === 'PARSE_ARGV' ? 2 : 0, [prefix, flags, ones, lists] = a.slice(k), sets = [flags, ones, lists].map((s) => new Set((s || '').split(';').filter(Boolean))), given = k ? (vars.ARGV || '').split(';').slice(Number(a[1]) || 0) : a.slice(4), got = {};
            for (const f of sets[0]) got[f] = ['FALSE'];
            let at = 'UNPARSED_ARGUMENTS', one = false;
            for (const v of given) {
                if (sets[0].has(v)) { got[v] = ['TRUE']; at = 'UNPARSED_ARGUMENTS'; one = false; } else if (sets[1].has(v) || sets[2].has(v)) { at = v; one = sets[1].has(v); got[v] ||= []; } else { (got[at] ||= []).push(v); if (one) { at = 'UNPARSED_ARGUMENTS'; one = false; } }
            }
            for (const w of ['UNPARSED_ARGUMENTS', ...sets[1], ...sets[2]]) vars[`${prefix}_${w}`] = '';
            for (const [w, v] of Object.entries(got)) vars[`${prefix}_${w}`] = v.join(';');
            break;
        }
        case 'add_custom_target': this.target(a[0], 'custom', dir, []); for (let k = a.indexOf('DEPENDS') + 1; k > 0 && k < a.length && !/^[A-Z_]{4,}$/.test(a[k]); k++) this.links.push({ from: a[0], to: a[k], kind: 'depends' }); break;
        case 'target_sources': { const t = this.targets.get(this.alias.get(a[0]) || a[0]); if (t) { t.sources += a.slice(1).filter((s) => /\.\w+$/.test(s)).length; this.holds(t, dir, a.slice(1)); } break; }
        case 'file': if (/^GLOB(?:_RECURSE)?$/.test(a[0]) && a[1]) { const rest = a.slice(2).filter((v, k, l) => v !== 'CONFIGURE_DEPENDS' && v !== 'LIST_DIRECTORIES' && l[k - 1] !== 'LIST_DIRECTORIES' && v !== 'RELATIVE' && l[k - 1] !== 'RELATIVE'); vars[a[1]] = this.glob(rest, dir, a[0] === 'GLOB_RECURSE').join(';'); } break;
        case 'target_link_libraries': for (const x of a.slice(1)) if (!LINK_WORDS.test(x)) for (const to of plain(x).split(';')) if (to && !/^[-/$"]|[\\=]/.test(to)) this.links.push({ from: a[0], to, kind: 'link' }); break;
        case 'add_dependencies': for (const to of a.slice(1)) this.links.push({ from: a[0], to, kind: 'depends' }); break;
        case 'add_test': this.tests.add(a[0] === 'NAME' ? a[a.indexOf('COMMAND') + 1] : a[1]); break;
        default:
        }
    }
}

/**
 * The targets of a CMake project as a spec. Options: `tests` true shows test programs, `outside` true the
 * libraries that are not made here, `within` a folder, `focus` a target with those `depth` links from it
 * (`way`: 'in', 'out', 'both'), `max`, `vars` that are set beforehand, `ignore`. Each of `facts.targets` has the
 * `files` it is made from, as far as they are here.
 */
export function targets(from, { max = 36, edges, within = '', among = null, focus = null, depth = 1, way = 'both', tests = false, outside = false, vars = {}, title, direction = 'right', ignore } = {}) {
    const src = Sources.of(from, { ignore, as: 'CMakeLists.txt' }), lists = src.list(/(?:^|\/)CMakeLists\.txt$/i).sort((a, b) => a.split('/').length - b.split('/').length), r = new Run(src);
    if (!lists.length) throw new Error('diagram: there is no CMakeLists.txt here');
    // The outermost first; those it does not lead to are projects of their own.
    for (const path of lists) if (!r.done.has(path)) { const d = folderOf(path); r.file(path, { CMAKE_SOURCE_DIR: `./${d}`, PROJECT_SOURCE_DIR: `./${d}`, CMAKE_BINARY_DIR: './(build)', CMAKE_CURRENT_BINARY_DIR: './(build)', ...vars }); }
    const real = (name) => { for (let k = 0; k < 8 && r.alias.has(name); k++) name = r.alias.get(name); return name; }, testing = (t) => t.kind === 'executable' && (r.tests.has(t.name) || TESTS.test(t.name) || isTest(`${t.dir}/x.c`)), out = [...r.targets.values()].filter((t) => !tests && testing(t)), gone = new Set(out.map((t) => t.name));
    if (gone.size === r.targets.size) gone.clear();
    const at = new Map([...r.targets.values()].filter((t) => !gone.has(t.name)).map((t) => [t.name, t.dir ? `${t.dir}/${t.name}` : t.name])), by = new Map([...at].map(([name, id]) => [id, r.targets.get(name)])), foreign = new Map(), links = new Map(), notes = [...src.notes];
    if (!at.size) throw new Error('diagram: the CMake lists here make no targets');
    for (const l of r.links) {
        const a = at.get(real(l.from)), name = real(l.to), b = at.get(name);
        if (!a || a === b || gone.has(name)) continue;
        if (!b) { if (l.kind === 'link') { if (!foreign.has(name)) foreign.set(name, new Set()); foreign.get(name).add(a); } continue; }
        const key = `${a}\n${b}`, had = links.get(key);
        if (had) had.soft &&= l.kind === 'depends'; else links.set(key, { from: a, to: b, soft: l.kind === 'depends', kind: l.kind });
    }
    let items = [...by.keys()], use = [...links.values()], keep = [];
    const ring = new Map();
    circles(items, use.filter((l) => !l.soft)).forEach((r, k) => r.forEach((id) => ring.set(id, k)));
    for (const l of use) l.mark = !l.soft && ring.has(l.from) && ring.get(l.from) === ring.get(l.to);
    if (outside) for (const [name, users] of foreign) { const id = `not made here/${name.replace(/\//g, ' ')}`; items.push(id); for (const u of users) use.push({ from: u, to: id, kind: 'link' }); }
    if (focus) { keep = named(items, focus, 'target').slice(0, 1); const got = near(keep, use, depth, way); items = items.filter((i) => got.has(i)); use = use.filter((l) => got.has(l.from) && got.has(l.to)); }
    if (gone.size) notes.push(`${many(gone.size, ['test program is', 'test programs are'])} left out.`);
    if (foreign.size && !outside) notes.push(`${many(foreign.size, ['library', 'libraries'])} not made here ${foreign.size === 1 ? 'is' : 'are'} not shown: ${[...foreign.keys()].slice(0, 6).join(', ')}${foreign.size > 6 ? '...' : ''}.`);
    const LOOK = { executable: { shape: 'pill', tone: 'green' }, static: { tone: 'blue' }, shared: { shape: 'hexagon', tone: 'blue' }, module: { shape: 'hexagon', tone: 'teal' }, object: { tone: 'plain' }, interface: { tone: 'plain', dashed: true }, custom: { shape: 'rect', tone: 'amber' } }, SAYS = { static: 'library', shared: 'shared library', module: 'module', object: 'objects', interface: 'headers only', custom: 'step', executable: '' };
    const c = clip(items, use, { max, ...(edges ? { edges } : {}), within, among, keep, hubs: !focus, nest: 1 });
    return specOf(c, {
        says: { soft: 'has to be built before, and is not linked', mark: 'part of a circle of links', count: 'more links' },
        direction, focus: keep, notes, noun: ['target', 'targets'], title: title ?? `${r.name || src.name || 'CMake'}: ${focus ? `targets round ${focus}` : many(at.size, ['target', 'targets'])}${within ? ` in ${within}` : ''}`,
        node: (q) => { const t = by.get(q.path); return t ? { label: t.name, ...LOOK[t.kind], detail: [SAYS[t.kind], t.sources ? many(t.sources, ['source', 'sources']) : ''].filter(Boolean).join(', ') } : { shape: 'pill', tone: 'grey', dashed: true }; },
        facts: { targets: [...r.targets.values()].map((t) => ({ id: at.get(t.name) || null, ...t })), outside: [...foreign.keys()], links: use.map(({ from: a, to: b, kind }) => ({ from: a, to: b, kind })) },
    });
}
