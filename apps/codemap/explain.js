// explain.js — a folder, or a file, as one who is new to it asks about it: what it is, where one
// comes in, what it gives to the rest, what it leans on, what tests it, all with places.

import { CPP } from '/lib/diagram/from-code/languages.js';
import { folderOf, isTest } from '/lib/diagram/from-code/sources.js';
import { ago } from './history.js';

const plural = (n, one, more = `${one}s`) => `${n.toLocaleString('en')} ${n === 1 ? one : more}`;
const CHANGED = 6;

/** What a file says of itself at its top: the first paragraph of its first comment, or '' (a licence says nothing of it). */
export function headOf(text, most = 260) {
    const m = /^\ufeff?(?:#!.*\n)?(?:\s*(?:#pragma once|['"]use strict['"];?))?\s*(\/\*[\s\S]*?\*\/|(?:[ \t]*\/\/.*(?:\r?\n|$))+|"""[\s\S]*?"""|(?:#(?![ \t]*(?:include|pragma|if|ifndef|ifdef|define|import)\b).*(?:\r?\n|$))+)/.exec(text.slice(0, 6000));
    if (!m) return '';
    const rows = m[1].replace(/^\/\*+!?|\*+\/$|^"""|"""$/g, '').split(/\r?\n/).map((r) => r.replace(/^\s*(?:\/\/[/!]?|\*(?!\*)|#+)?\s?/, '').trim()), from = rows.findIndex(Boolean);
    if (from < 0) return '';
    let end = rows.findIndex((r, i) => i > from && !r);
    if (end < 0) end = rows.length;
    const said = rows.slice(from, end).join(' ').replace(/\s+/g, ' ').trim();
    if (/copyright|licen[cs]e|SPDX|eslint|@ts-|clang-format/i.test(said)) return '';
    return cut(said.replace(/^[\w./-]+\.\w+\s*(?:—|--?|:)\s*/, ''), most);
}
/** The first paragraph of a README that is one, without marks. */
export function readmeOf(text, most = 400) {
    const parts = text.replace(/\r/g, '').replace(/```[\s\S]*?```/g, '').split(/\n\s*\n/).map((p) => p.replace(/^#.*$/gm, '').replace(/!?\[([^\]]*)\]\([^)]*\)/g, '$1').replace(/<[^>]+>/g, '').replace(/[*`]/g, '').replace(/\s+/g, ' ').trim());
    return cut(parts.find((p) => p.length > 25 && !/^[|>-]/.test(p)) || '', most);
}
/** At the end of a sentence where there is one. */
function cut(s, most) { if (s.length <= most) return s; const t = s.slice(0, most), i = Math.max(t.lastIndexOf('. '), t.lastIndexOf('; ')); return i > most / 3 ? t.slice(0, i + 1) : `${t.slice(0, t.lastIndexOf(' '))} ...`; }

const top = (map, by, most) => [...map.values()].sort((a, b) => by(b) - by(a) || ((a.id || a.file || a.folder || a.name) < (b.id || b.file || b.folder || b.name) ? -1 : 1)).slice(0, most);
const into = (map, key, make) => { if (!map.has(key)) map.set(key, make()); return map.get(key); };

/**
 * `what` is a folder or a file, '' for all; `history` a History or null. The lists: `parts` its folders, `begin` where
 * a program or a page begins, `entries` the files others come in by, `gives` functions and classes that are used
 * from outside, `leans` the folders it uses, `packages`, `tests`, `targets`, `largest`, `circles` it has a part in, `changed`.
 */
export function explain(atlas, what = '', history = null) {
    const path = what === '.' ? '' : what.replace(/\\/g, '/').replace(/^\.\/|\/+$/g, ''), file = atlas.src.has(path), at = path && !file ? atlas.folder(path) : null;
    if (path && !file && !at) throw new Error(`There is no folder or file "${what}", or several end so`);
    const dir = at ? at.id : path, own = (id) => !dir || id === dir || id.startsWith(`${dir}/`), files = file ? [dir] : atlas.among(dir), some = new Set(files), kept = (f) => atlas.src.text(f);
    const links = atlas.importing, coming = links.filter((l) => own(l.to) && !own(l.from)), going = links.filter((l) => own(l.from) && !own(l.to));

    const entries = new Map();
    for (const l of coming) { const e = into(entries, l.to, () => ({ file: l.to, by: new Set(), names: new Set() })); e.by.add(l.from); if (!CPP.test(l.from)) for (const n of atlas.namesOf(l)) if (n !== '*') e.names.add(n); }
    const gives = new Map(), users = (l, picture) => {
        if (!own(l.to) || own(l.from) || l.kind === 'override') return;
        const s = atlas.symbol(picture, l.to);
        if (s) into(gives, s.id, () => ({ id: s.id, name: s.of ? `${s.of}.${s.name}` : s.name, kind: s.kind, file: s.file, line: s.line, by: new Set() })).by.add(l.from);
    };
    const { calls, classes } = atlas.joining('to', files);
    for (const l of calls) users(l, 'calls');
    for (const l of classes) users(l, 'classes');

    const leans = new Map(), packages = new Map();
    for (const l of going) { const folder = folderOf(l.to) || l.to, e = into(leans, folder, () => ({ folder, files: new Map(), by: new Set() })); e.files.set(l.to, (e.files.get(l.to) || 0) + 1); e.by.add(l.from); }
    if (atlas.project) for (const f of files) if (atlas.own.has(f)) for (const i of atlas.project.imports(f)) { const to = atlas.project.resolve(i.from, f); if (to.package) into(packages, to.package, () => ({ name: to.package, by: new Set() })).by.add(f); }

    const parts = new Map();
    if (!file) for (const f of files) { const rest = dir ? f.slice(dir.length + 1) : f, i = rest.indexOf('/'); if (i > 0) into(parts, rest.slice(0, i), () => ({ folder: `${dir ? `${dir}/` : ''}${rest.slice(0, i)}`, files: [] })).files.push(f); }
    const lead = (d, within) => {
        const list = new Set(within);
        const readme = ['README.md', 'readme.md', 'Readme.md'].map((n) => (d ? `${d}/${n}` : n)).find((p) => atlas.src.has(p)), said = readme ? readmeOf(kept(readme)) : '';
        if (said) return { text: said, file: readme };
        // Else the file that stands for the folder: by its name, or the one most used.
        const name = (d.split('/').pop() || '').toLowerCase(), used = top(new Map([...entries].filter(([p]) => list.has(p))), (e) => e.by.size, 1)[0];
        for (const f of [...within.filter((p) => folderOf(p) === d && (/^(?:index|main|mod|lib|__init__|app)\.\w+$/.test(p.split('/').pop()) || p.split('/').pop().replace(/\.\w+$/, '').toLowerCase() === name)), ...(used ? [used.file] : [])]) { const s = headOf(kept(f)); if (s) return { text: s, file: f }; }
        return null;
    };
    const whole = atlas.whole.importing, tests = new Set(whole.filter((l) => isTest(l.from) && own(l.to) && !isTest(l.to)).map((l) => l.from)), begin = new Map();
    for (const f of atlas.graph.entries) if (some.has(f)) begin.set(f, { file: f, line: 1, what: 'nothing imports it' });
    for (const f of files) for (const s of atlas.symbolsOf(f)) if (s.name === 'main' && s.kind === 'function') begin.set(s.file, { file: s.file, line: s.line, what: 'main()' });
    // In C++ no source is included; only those that make a program begin one.
    for (const [f, b] of begin) if (CPP.test(f) && b.what !== 'main()') begin.delete(f);

    const about = lead(file ? folderOf(dir) : dir, files), own2 = file ? headOf(kept(dir)) : '';
    return {
        path: dir, name: dir.split('/').pop() || atlas.src.name, kind: file ? 'file' : 'folder', files: files.length, lines: atlas.lines(files),
        says: file ? (own2 ? { text: own2, file: dir } : null) : about,
        parts: top(new Map([...parts].map(([k, p]) => [k, { folder: p.folder, files: p.files.length, lines: atlas.lines(p.files), says: (lead(p.folder, p.files) || { text: '' }).text }])), (p) => p.lines, 14),
        begin: [...begin.values()].slice(0, 12),
        entries: top(entries, (e) => e.by.size, 12).map((e) => ({ file: e.file, by: e.by.size, names: [...e.names].slice(0, 12), says: headOf(kept(e.file), 160) })),
        gives: top(gives, (g) => g.by.size, 20).map((g) => ({ ...g, by: g.by.size })),
        leans: top(leans, (e) => e.by.size, 12).map((e) => ({ folder: e.folder, by: e.by.size, files: [...e.files].sort((a, b) => b[1] - a[1]).slice(0, 5).map(([f]) => f) })),
        packages: top(packages, (p) => p.by.size, 14).map((p) => ({ name: p.name, by: p.by.size })),
        tests: [...tests].sort(), targets: atlas.targetsOf(files).map((t) => ({ name: t.name, kind: t.kind, files: t.files.length })),
        largest: files.map((f) => ({ file: f, lines: atlas.lines([f]) })).sort((a, b) => b.lines - a.lines).slice(0, file ? 0 : 6).map((f) => ({ ...f, says: headOf(kept(f.file), 160) })),
        circles: atlas.graph.circles.filter((c) => c.some(own)).map((c) => ({ files: c.slice().sort(), outside: c.some((f) => !own(f)) })),
        changed: history ? { ...history.of(files), now: history.now, most: file ? [] : history.most((p) => some.has(p), CHANGED), together: history.together(files).filter((t) => atlas.src.has(t.path)).slice(0, CHANGED) } : null,
    };
}

/** The same as a page of words. */
export function explainText(e) {
    const out = [`# ${e.path || e.name}`, ''], part = (title, rows) => { if (rows.length) out.push('', title, ...rows.map((r) => `- ${r}`)); }, says = (s) => (s ? `. ${s}` : '');
    if (e.says) out.push(`${e.says.text} (${e.says.file})`, '');
    out.push(`${e.kind === 'file' ? 'One file' : plural(e.files, 'source file')}, ${plural(e.lines, 'line')}${e.targets.length ? `; built into ${e.targets.slice(0, 5).map((t) => t.name).join(', ')}${e.targets.length > 5 ? ` and ${e.targets.length - 5} more targets` : ''}` : ''}.`);
    part('Its parts:', e.parts.map((p) => `${p.folder}/: ${plural(p.files, 'file')}, ${plural(p.lines, 'line')}${says(p.says)}`));
    part('Where it begins:', e.begin.map((b) => `${b.file}:${b.line}, ${b.what}`));
    part(e.kind === 'file' ? 'Who comes in:' : 'Where others come in:', e.entries.map((f) => `${f.file}:1, imported by ${plural(f.by, 'file')} from outside${f.names.length ? ` for ${f.names.join(', ')}` : ''}${says(f.says)}`));
    part('What it gives, the most used first:', e.gives.map((g) => `${g.name}, ${g.file}:${g.line}, a ${g.kind} used in ${plural(g.by, 'place')} outside`));
    part('What it leans on:', e.leans.map((l) => `${l.folder}: ${l.files.map((f) => f.split('/').pop()).join(', ')}, for ${plural(l.by, 'file')} here`));
    part('From outside of the repository:', e.packages.length ? [e.packages.map((p) => p.name).join(', ')] : []);
    if (!e.entries.length && !e.gives.length) out.push('', 'Nothing outside of it uses it, as far as the code says.');
    part('Its largest files:', e.largest.map((f) => `${f.file}, ${plural(f.lines, 'line')}${says(f.says)}`));
    part('Tests that use it:', [...e.tests.slice(0, 15), ...(e.tests.length > 15 ? [`and ${e.tests.length - 15} more`] : [])]);
    part('Circles of imports it has a part in:', e.circles.slice(0, 5).map((c) => `${c.files.slice(0, 6).join(', ')}${c.files.length > 6 ? ` and ${c.files.length - 6} more` : ''}${c.outside ? ', which leads out of it and back' : ''}`));
    if (e.changed && e.changed.last !== null) {
        const c = e.changed;
        out.push('', `Changed by ${plural(c.count, 'commit')}, the last ${ago(c.last, c.now)} by ${c.author}: ${c.subject}`);
        part('Changed most:', c.most.map((m) => `${m.path}, ${plural(m.count, 'commit')}`));
        part('Changed together with it, from outside:', c.together.map((t) => `${t.path}, ${t.both} of ${t.of} commits`));
    }
    return `${out.join('\n')}\n`;
}
