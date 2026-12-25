// project.js — the C and C++ files of a folder, for what goes over several of them: which
// file an #include means, which header and source belong together, and plans in the form of js/refactor.js.
// It is given what js/project.js makes of the index.

import { Files, nameOfFile, planned, refuse } from '../js/refactor.js';
import { folderOf, normal } from '../js/project.js';
import { readCpp } from './read.js';

export const CPP = /\.(?:c|cc|cpp|cxx|cu|mm|m|h|hh|hpp|hxx|inl|ipp)$/i, HEADER = /\.(?:h|hh|hpp|hxx|inl|ipp)$/i;
export const isCpp = (file) => CPP.test(file);

/** The files a plan is made from, read by read.js: { file, text, m, edits, add }. */
export class CppFiles extends Files {
    async open(file) {
        const k = this.key(file), had = this.all.get(k);
        if (had) return had;
        const got = await Promise.resolve(this.read(file)).catch(() => null);
        if (typeof got !== 'string') refuse(`${nameOfFile(file)} cannot be read`);
        const text = got.replace(/^\ufeff/, '').replace(/\r\n?/g, '\n');
        return this.all.get(k) || this.put(k, file, text, readCpp(text));
    }
    create(file) { return this.put(this.key(file), file, '', readCpp(''), true); }
}

/** planned() of js/refactor.js for C++: refused when brackets would no longer fit together. */
export const plannedCpp = (title, project, fn) => planned(title, project, fn, { files: new CppFiles(project), again: (text, d) => { if (readCpp(text).odd && !d.m.odd) refuse(`${nameOfFile(d.file)} would have a bracket too many or too few`); } });

const ends = new WeakMap();
// The C++ files by the last part of their paths.
function endsOf(project) {
    let map = ends.get(project);
    if (!map) {
        ends.set(project, map = new Map());
        for (const file of project.all()) if (isCpp(file)) { const n = nameOfFile(file).toLowerCase(); if (map.has(n)) map.get(n).push(file); else map.set(n, [file]); }
    }
    return map;
}

const slashes = (p) => p.replace(/\\/g, '/');
/** How many folders two paths have in common from the start. */
const shared = (a, b) => { const x = slashes(a).split('/'), y = slashes(b).split('/'); let n = 0; while (n < x.length && x[n] === y[n]) n++; return n; };
const nearest = (list, file) => list.slice().sort((a, b) => shared(b, file) - shared(a, file) || a.length - b.length)[0] || '';

/** The file that `#include "source"` in a file means: beside it, else one whose path ends so, the nearest; '' when it is not here. */
export function included(project, file, source) {
    const beside = normal(`${folderOf(file)}/${source}`), end = normal(source).replace(/^(?:\.\.\/)+/, ''), list = endsOf(project).get(end.split('/').pop().toLowerCase()) || [];
    const own = list.find((f) => project.key(normal(f)) === project.key(beside));
    return own || nearest(list.filter((f) => normal(f) === end || normal(f).endsWith(`/${end}`)), file);
}

/** The header of a source, or the source of a header, by their names; ''. */
export function partner(project, file) {
    const stem = nameOfFile(file).replace(/\.\w+$/, '').toLowerCase(), header = HEADER.test(file), out = [];
    for (const [name, list] of endsOf(project)) if (name.replace(/\.\w+$/, '') === stem && HEADER.test(name) !== header) out.push(...list);
    return nearest(out, file);
}

/** What an #include of `target` says in a file: as others here name it, else from the folder both are in. */
export function sourceOf(project, d, target, others = [d]) {
    const to = normal(target);
    // A folder that includes are named from, told by those that are there.
    const roots = new Map();
    for (const x of others) for (const i of x.m.includes) { const f = included(project, x.file, i.source), whole = f && normal(f), s = normal(i.source); if (whole && whole.endsWith(`/${s}`) && folderOf(whole) !== folderOf(normal(x.file))) { const root = whole.slice(0, whole.length - s.length); roots.set(root, (roots.get(root) || 0) + 1); } }
    const root = [...roots].filter(([r]) => to.startsWith(r)).sort((a, b) => b[1] - a[1])[0];
    if (root) return to.slice(root[0].length);
    if (folderOf(to) === folderOf(normal(d.file))) return nameOfFile(to);
    const at = /^.*\/(?:include|src)\//.exec(to);
    return at ? to.slice(at[0].length) : to.slice(to.split('/').slice(0, shared(to, normal(d.file))).join('/').length + 1);
}

/** Whether two paths of names can be of one thing: one may leave out the namespaces that the other says. */
export const samePath = (a, b) => (a.length && b.length ? a.slice(-Math.min(a.length, b.length)).join('::') === b.slice(-Math.min(a.length, b.length)).join('::') : a.length === b.length);
