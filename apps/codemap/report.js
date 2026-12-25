// report.js — a picture as words: every box with its place in the code, every line
// with where it is written, and what is odd. For an agent, which reads this sooner than a picture.

import { ago } from './history.js';
import { named } from './walk.js';

const plural = (n, one, more = `${one}s`) => `${n.toLocaleString('en')} ${n === 1 ? one : more}`;
const flat = (s) => String(s).replace(/\s+/g, ' ');

/** The nodes, lines and notes of a spec, with places. `history` adds when each was changed last. */
export function written(atlas, view, spec, { history = null, circles = null } = {}) {
    const out = [`# ${flat(spec.title || atlas.src.name)}`, ''], { facts = {} } = spec, name = new Map(spec.nodes.map((n) => [n.id, n])), kind = view.kind === 'touch' ? view.picture : view.kind === 'compare' ? 'modules' : view.kind;
    out.push(`Picture: ${view.kind}, ${named(view)}. ${plural(spec.nodes.length, 'box', 'boxes')}, ${plural(spec.edges.length, 'line')}${facts.total > spec.nodes.length ? `, out of ${plural(facts.total, 'thing')}` : ''}. Root: ${atlas.src.root || atlas.src.name}`, '');
    const ways = new Map(spec.nodes.map((n) => [n.id, { to: [], by: [] }])), say = (id) => (name.has(id) ? id : id === '[*]' ? 'begin or end' : id);
    for (const e of spec.edges) { ways.get(e.from)?.to.push(e); ways.get(e.to)?.by.push(e); }
    const line = (n) => {
        const place = n.id.endsWith('/') || n.rest ? null : atlas.placeOf(kind, n.id, facts), files = history ? atlas.filesOf(kind, n, facts) : [], h = files.length ? history.of(files) : null, { to, by } = ways.get(n.id), bits = [];
        const words = flat([n.label, n.detail].filter(Boolean).join(', '));
        if (h && h.last !== null) bits.push(`${plural(h.count, 'commit')}, last ${ago(h.last, history.now)}`);
        out.push(`- ${place ? `${place.file}:${place.line}` : n.id} ${words && words !== n.id ? `"${words}"` : ''}${bits.length ? ` (${bits.join('; ')})` : ''}`.trimEnd());
        if (n.rows && n.rows.length) out.push(`  has: ${n.rows.map((r) => flat(r.cells ? r.cells[0] : [r.name, r.type, r.key].filter(Boolean).join(' '))).join('; ')}`);
        if (n.rest) out.push(`  stands for: ${n.rest.slice(0, 12).join(', ')}${n.rest.length > 12 ? ` and ${n.rest.length - 12} more` : ''}`);
        if (to.length) out.push(`  -> ${to.map((e) => `${say(e.to)}${e.label ? ` "${flat(e.label)}"` : ''}${e.count > 1 ? ` x${e.count}` : ''}${e.tone === 'red' ? ' (red)' : ''}${e.line === 'dashed' ? ' (dashed)' : ''}`).join(', ')}`);
        if (by.length && !to.length) out.push(`  <- ${by.slice(0, 12).map((e) => say(e.from)).join(', ')}${by.length > 12 ? ` and ${by.length - 12} more` : ''}`);
    };
    const groups = new Map((spec.groups || []).map((g) => [g.id, g])), of = (g) => spec.nodes.filter((n) => (n.group || null) === g);
    for (const g of [null, ...groups.keys()]) {
        const list = of(g);
        if (!list.length) continue;
        if (g !== null) out.push('', `## ${g} (${plural(list.length, 'box', 'boxes')})`);
        list.forEach(line);
    }
    if ((spec.legend || []).length) out.push('', `Legend: ${spec.legend.map((l) => `${l.fill ? (/^#/.test(l.fill) ? 'colour' : l.fill) : [l.tone, l.line].filter(Boolean).join(' ') || 'line'} = ${l.label}`).join('; ')}.`);
    if ((spec.problems || []).length) out.push('', 'Notes:', ...spec.problems.map((p) => `- ${p.what}`));
    if (circles && circles.length) out.push('', ...circlesText(circles));
    return `${out.join('\n')}\n`;
}

/** Circles of imports with what would end each. */
export function circlesText(list) {
    if (!list.length) return ['No file imports itself by way of others.'];
    const out = [`${plural(list.length, 'circle')} of imports:`];
    for (const c of list) {
        out.push(`- ${plural(c.files.length, 'file')}: ${c.files.slice(0, 8).join(', ')}${c.files.length > 8 ? ` and ${c.files.length - 8} more` : ''}`);
        for (const k of c.cuts) out.push(`  ends without ${k.from}:${k.line}, which imports ${k.names.length ? `${k.names.map((n) => (n === '*' ? 'all' : n)).join(', ')} from ` : ''}${k.to}`);
        if (c.rest) out.push(`  and after those ${plural(c.rest, 'file')} are still in circles`);
    }
    return out;
}

/** What a change to a thing touches, nearest first. */
export function touchText(t, together = []) {
    const out = [`# What a change to ${t.of.id} would touch`, '', `${t.of.file}:${t.of.line}. ${t.rows.length ? `${plural(t.rows.length, 'thing')} in ${plural(t.files.length, 'file')}, and ${plural(t.tests.length, 'test file')}.` : 'Nothing here uses it.'}`];
    for (let d = 1, left = t.rows.length; left > 0; d++) {
        const rows = t.rows.filter((r) => r.distance === d);
        left -= rows.length;
        out.push('', d === 1 ? 'Uses it:' : `${d} steps away:`, ...rows.slice(0, 60).map((r) => `- ${r.id} (${r.file}:${r.line})${d > 1 ? ` by way of ${r.via}` : ''}`), ...(rows.length > 60 ? [`- and ${rows.length - 60} more`] : []));
    }
    if (t.tests.length) out.push('', 'Tests that reach it:', ...t.tests.map((f) => `- ${f}`));
    if (together.length) out.push('', 'Changed in the same commits, though the code need not say why:', ...together.map((k) => `- ${k.path}: ${k.both} of ${k.of}`));
    return `${out.join('\n')}\n`;
}

/** What differs between two versions. */
export function compareText(c, most = 80) {
    const out = [`# From ${c.before.src.name} to ${c.after.src.name}`], part = (title, list, say) => { if (list.length) out.push('', `${title} (${list.length}):`, ...list.slice(0, most).map((x) => `- ${say(x)}`), ...(list.length > most ? [`- and ${list.length - most} more`] : [])); };
    const thing = (s) => `${s.of ? `${s.of}.` : ''}${s.name}, ${s.file}:${s.line}`;
    part('New files', c.files.added, (p) => p); part('Files that are gone', c.files.gone, (p) => p);
    part('Moved files', c.files.moved, (m) => `${m.from} -> ${m.to}${m.same < 1 ? `, ${Math.round(m.same * 100)}% the same` : ''}`); part('Changed files', c.files.changed, (p) => p);
    part('New functions and classes', c.names.added, thing); part('Functions and classes that are gone', c.names.gone, thing); part('Moved functions and classes', c.names.moved, (m) => `${thing(m.from)} -> ${m.to.file}:${m.to.line}`);
    part('New imports', c.links.added, (l) => `${l.from}:${l.line} -> ${l.to}`); part('Imports that are gone', c.links.gone, (l) => `${l.from} -> ${l.to}`);
    part('New circles', c.circles.made, (r) => r.join(', ')); part('Circles that are gone', c.circles.ended, (r) => r.join(', '));
    if (out.length === 1) out.push('', 'Nothing differs.');
    return `${out.join('\n')}\n`;
}

/** The whole folder in numbers. */
export function overviewText(o) {
    const list = (title, rows) => (rows.length ? ['', title, ...rows.map((r) => `- ${r}`)] : []);
    return [`# ${o.name}`, '', `${plural(o.files, 'source file')}, ${plural(o.lines, 'line')}${o.functions ? `, ${plural(o.functions, 'function')}` : ''}${o.classes ? `, ${plural(o.classes, 'class', 'classes')}` : ''}${o.targets ? `, ${plural(o.targets, 'target')}` : ''}${o.tables ? `, ${plural(o.tables, 'table')}` : ''}, ${plural(o.circles, 'circle')} of imports.`, `Pictures: ${o.pictures.join(', ')}. Root: ${o.root}`, ...(o.left ? [o.left] : []),
        ...list('Imported by the most:', o.used.map((u) => `${u.file}, by ${u.by}`)), ...list('Largest:', o.largest.map((f) => `${f.file}, ${plural(f.lines, 'line')}`)), ...list('Nothing imports:', o.begin.slice(0, 20)), ...list('Imports that lead nowhere:', o.missing.slice(0, 20).map((m) => `${m.from}:${m.line} "${m.to}"`)), ''].join('\n');
}
