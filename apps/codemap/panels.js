// panels.js — what stands at the left of the picture: what is chosen and what is
// joined to it, the circles, and the versions to compare with.

import { clear, h, ids } from '/lib/kit/index.js';
import { ago } from './history.js';
import { row } from './pane.js';
import { round } from './walk.js';

const number = (n) => n.toLocaleString('en');
const count = (n, one, more = `${one}s`) => `${number(n)} ${n === 1 ? one : more}`;
const nameOf = (id) => id.replace(/\/\*?$/, '').split('/').pop();
/** More rows than this are counted and not listed. */
const MOST = 40;

/** A heading with a number and its rows, or nothing when there are none. */
function list(title, items, make) {
    if (!items.length) return null;
    return [h('h3', null, title, h('span', null, number(items.length))), h('div.list', null, items.slice(0, MOST).map(make), items.length > MOST ? h('div.facts', null, `and ${items.length - MOST} more`) : null)];
}

export class Panels {
    constructor(app) { this.app = app; this.el = ids('here', 'circles', 'versions'); }

    /** What is chosen, or without that the whole picture. */
    here() {
        const { app } = this, el = clear(this.el.here);
        if (!app.atlas) return;
        if (!app.spec) { if (app.word) el.append(...this.word(app.word).flat(3).filter(Boolean)); return; }
        const [id] = app.chosen, node = id && app.spec.nodes.find((n) => n.id === id), edge = id && !node && app.d && app.d.model.edges.find((e) => e.id === id);
        el.append(...(app.word && !node ? this.word(app.word) : node ? this.node(node) : edge ? this.edge(edge) : this.whole()).flat(3).filter(Boolean));
    }

    /** The button that tells of a folder or file in words. */
    explaining(id, label = 'Explain') { return h('button.small', { title: 'Where one comes in, what it gives, what it leans on', dataset: { explain: '1' }, onclick: () => { try { this.app.explain(id); } catch (e) { this.app.status.error(e); } } }, label); }

    whole() {
        const { app } = this, { atlas, spec, view } = app, out = [h('h2', null, spec.title || atlas.src.name)], { facts = {} } = spec, notes = spec.problems || [];
        if (view.kind === 'modules' && !view.focus && !view.among) out.push(h('div.acts', null, this.explaining(view.within || '', view.within ? 'Explain this folder' : 'Explain')));
        if (notes.length) out.push(h('div.facts', null, notes.map((p) => h('p.k-note', null, p.what))));
        if (view.kind === 'states' && facts.found) out.push(list('State machines', facts.found, (f) => row(f.name, { sub: f.file, side: f.states, tone: f.name === facts.name && f.file === facts.file ? 'on' : '', onclick: () => app.go({ kind: 'states', file: f.file, variable: f.name }) })));
        if (view.kind === 'touch' && app.touched) {
            const t = app.touched;
            out.push(list('Tests that reach it', t.tests, (f) => row(nameOf(f), { sub: f, onclick: () => app.code(f, 1) })), list('Uses it', t.rows.filter((r) => r.distance === 1), (r) => this.joined({ ...r, what: '' }, t.picture)), list('Farther away', t.rows.filter((r) => r.distance > 1), (r) => row(app.short(r.id), { sub: `by way of ${app.short(r.via)}`, side: r.distance, onclick: () => app.code(r.file, r.line) })));
        } else if (view.kind !== 'states' && view.kind !== 'compare' && !view.within && !view.focus && !view.among) {
            const o = app.overview;
            out.push(h('div.facts', null, [count(o.files, 'source file'), count(o.lines, 'line'), o.functions && count(o.functions, 'function'), o.classes && count(o.classes, 'class', 'classes'), o.circles && count(o.circles, 'circle')].filter(Boolean).join(', ')));
            const file = (f, side) => row(nameOf(f), { sub: f, side, onclick: () => app.showId('modules', f) });
            out.push(list('Imported by the most', o.used, (u) => file(u.file, u.by)), list('Largest', o.largest, (f) => file(f.file, number(f.lines))));
            out.push(list('Imports that lead nowhere', o.missing, (m) => row(m.to, { sub: `${m.from}:${m.line}`, onclick: () => app.code(m.from, m.line) })));
        }
        return out;
    }

    /** A thing that is joined to the chosen one. Its name leads to the picture of it, its place to the code. */
    joined(l, picture) {
        const { app } = this;
        return row(app.short(l.id), { sub: `${l.what ? `${l.what}, ` : ''}${l.file}${l.line ? `:${l.line}` : ''}`, side: l.count > 1 ? l.count : '', data: { id: l.id }, onclick: () => { if (!app.seen(l.id)) app.showId(picture, l.id); app.code(l.file, l.line); } });
    }

    node(n) {
        const { app } = this, { book: atlas, history, view, kind } = app, s = atlas.symbol(kind, n.id.replace(/\/$/, '')), place = atlas.placeOf(kind, n.id, app.spec.facts), files = atlas.filesOf(kind, n, app.spec.facts), out = [h('h2', null, s && s.of ? `${s.of}.${s.name}` : s ? s.name : n.label)];
        const own = s && s.kind !== 'file' && (s.picture === 'calls' || s.picture === 'classes'), lines = own ? atlas.span(s) : atlas.lines(files), git = history ? history.of(files) : null;
        if (place) out.push(row(`${place.file}:${place.line}`, { onclick: () => app.code(place.file, place.line), data: { place: '1' } }));
        out.push(h('div.facts', null, [s ? s.kind : n.detail, lines ? count(lines, 'line') : '', files.length > 1 ? count(files.length, 'file') : ''].filter(Boolean).join(', ')));
        if (git && git.last !== null) out.push(h('div.facts', { title: git.subject }, `${own ? 'The file: ' : ''}${count(git.count, 'commit')}, the last ${ago(git.last, history.now)} by ${git.author}: ${git.subject}`));
        if (!s) { if (n.id.endsWith('/') && view.kind !== 'compare' && atlas.folder(n.id)) out.push(h('div.acts', null, this.explaining(n.id.slice(0, -1), 'Explain this folder'))); return out; }
        const uses = atlas.uses(s), needs = atlas.needs(s), act = (label, title, view2) => h('button.small', { title, onclick: () => app.go(view2) }, label);
        out.push(h('div.acts', null, act('Round it', 'What it uses and what uses it (double click)', round({ kind: s.picture }, s.id)), s.picture !== 'classes' && s.picture !== 'tables' ? act('What uses it', 'All that leads here, step by step', round({ kind: s.picture }, s.id, { depth: 3, way: 'in' })) : null, act('A change touches', 'All that could notice a change to it', { kind: 'touch', of: s.id, picture: s.picture }), s.picture !== 'modules' && s.file !== s.id && atlas.symbol('modules', s.file) ? act('Its file', 'The file among the others', round({ kind: 'modules' }, s.file)) : null, s.kind === 'target' && app.filesView(s.id) ? act('Its files', 'What it is built from (double click)', app.filesView(s.id)) : null, s.kind === 'file' && view.kind !== 'compare' ? this.explaining(s.id) : null));
        out.push(list('Used by', uses, (l) => this.joined(l, s.picture)), list('Uses', needs, (l) => this.joined(l, s.picture)));
        if (view.kind !== 'compare' && s.kind === 'file') out.push(list('In it', atlas.symbols.filter((q) => q.file === s.id && q.kind !== 'file' && !q.of), (q) => row(q.name, { sub: q.kind, side: `:${q.line}`, onclick: () => app.code(q.file, q.line) })));
        if (history) out.push(list('Changed with it', history.together(files).slice(0, 12), (t) => row(nameOf(t.path), { sub: t.path, side: `${t.both} of ${t.of}`, title: `In ${t.both} of the ${t.of} commits that changed it`, onclick: () => { if (atlas.src.has(t.path)) app.code(t.path, 1); } })));
        return out;
    }

    edge(e) {
        const { app } = this, at = (id) => app.spec.nodes.find((n) => n.id === id), a = at(e.from), b = at(e.to), links = a && b ? app.atlas.between(app.kind, a, b) : [];
        return [h('h2', null, `${a ? a.label : e.from} -> ${b ? b.label : e.to}`), e.label ? h('div.facts', null, e.label) : null, list(app.kind === 'calls' ? 'Calls' : app.kind === 'modules' ? 'Imports' : 'Joined', links, (l) => row(`${app.short(l.from)} -> ${app.short(l.to)}`, { sub: `${l.file}:${l.line}`, onclick: () => app.code(l.file, l.line) }))];
    }

    /** What explain.js says of a folder or file. */
    page(e) {
        const { app } = this, open = (file, line = 1) => () => app.code(file, line), into = (folder) => () => app.go(app.atlas.src.has(folder) ? round({ kind: 'modules' }, folder) : { kind: 'modules', within: folder }), file = (f, sub, side) => row(nameOf(f), { sub: sub || f, side, title: f, onclick: open(f) });
        return [h('h2', null, e.path || e.name), e.says ? h('p.facts', { title: e.says.file }, e.says.text) : null, h('div.facts', null, [count(e.files, 'source file'), count(e.lines, 'line'), e.targets.length ? `built into ${e.targets.slice(0, 4).map((t) => t.name).join(', ')}` : ''].filter(Boolean).join(', ')),
            list('Its parts', e.parts, (p) => row(nameOf(p.folder), { sub: p.says || count(p.files, 'file'), side: number(p.lines), title: p.folder, onclick: into(p.folder) })), list('Where it begins', e.begin, (b) => row(nameOf(b.file), { sub: `${b.file}:${b.line}, ${b.what}`, onclick: open(b.file, b.line) })),
            list('Where others come in', e.entries, (f) => file(f.file, f.names.join(', ') || f.says, f.by)), list('What it gives', e.gives, (g) => row(g.name, { sub: `${g.file}:${g.line}`, side: g.by, onclick: open(g.file, g.line) })),
            list('What it leans on', e.leans, (l) => row(l.folder, { sub: l.files.map(nameOf).join(', '), side: l.by, onclick: into(l.folder) })), list('Packages', e.packages, (p) => row(p.name, { side: p.by })), list('Largest', e.largest, (f) => file(f.file, f.says, number(f.lines))), list('Tests that use it', e.tests, (f) => file(f)),
            e.changed ? list('Changed together with it', e.changed.together, (t) => file(t.path, t.path, `${t.both} of ${t.of}`)) : null];
    }

    /** A name found by its letters only, as in Go: where it is and where it is used. */
    word(w) {
        if (w.page) return this.page(w.page);
        const { app } = this, { places } = w, own = places.filter((p) => p.kind === 'definition'), other = places.filter((p) => p.kind !== 'definition'), one = (p) => row(p.in || nameOf(p.file), { sub: `${p.file}:${p.line}`, side: p.kind, title: p.text.trim(), onclick: () => app.code(p.file, p.line) });
        return [h('h2', null, w.name), h('div.facts', null, `${w.kind}, found by its name`), list('Defined', own, one), list('Used', other, one)];
    }

    circles() {
        const { app } = this, el = clear(this.el.circles);
        if (!app.atlas) return;
        const all = app.breaks;
        if (!all.length) { el.append(h('div.facts', null, app.atlas.code ? 'No circle of imports.' : 'No imports are read here.')); return; }
        for (const c of all.slice(0, MOST)) {
            el.append(h('h3', null, `${count(c.files.length, 'file')}`, h('span', null, count(c.links, 'import'))), h('div.list', null,
                row(c.files.map(nameOf).join(', '), { title: c.files.join('\n'), data: { circle: '1' }, onclick: () => app.go({ kind: 'modules', among: c.files }) }),
                c.cuts.map((k) => row(`${nameOf(k.from)} -> ${nameOf(k.to)}`, { tone: 'cut', side: `:${k.line}`, sub: `ends without ${k.names.length ? k.names.map((n) => (n === '*' ? 'all of it' : n)).join(', ') : 'this import'}`, title: `The round: ${k.way.join(' -> ')}`, data: { cut: '1' }, onclick: () => { app.point(k.from, k.to); app.code(k.from, k.line); } }))));
            if (c.rest) el.append(h('div.facts', null, `After these ${count(c.rest, 'file is', 'files are')} still in circles.`));
        }
        if (all.length > MOST) el.append(h('div.facts', null, `and ${all.length - MOST} more`));
    }

    versions() {
        const { app } = this, el = clear(this.el.versions), { history, comparison: c } = app;
        if (!app.atlas) return;
        const pick = h('select#version', { 'aria-label': 'A version' }, h('option', { value: '' }, history || app.refs.length ? 'Compare with ...' : 'No versions in git'), app.refs.map((r) => h('option', { value: r }, r)), (history ? history.commits.slice(0, 200) : []).map((k) => h('option', { value: k.hash }, `${k.hash.slice(0, 7)} ${ago(k.time)}: ${k.subject.slice(0, 60)}`)));
        pick.value = c && (app.refs.includes(c.with) || (history && history.commits.slice(0, 200).some((k) => k.hash === c.with))) ? c.with : '';
        pick.addEventListener('change', () => { if (pick.value) app.compareWith(pick.value).catch((e) => app.status.error(e)); });
        el.append(pick, h('div.acts', null, h('button.small#version-folder', { onclick: () => app.askCompare() }, 'Another folder ...'), c ? h('button.small', { onclick: () => app.go({ kind: 'compare', with: c.with }) }, 'Show both') : null));
        if (!c) return;
        const file = (tone) => (p) => row(nameOf(p), { sub: p, tone, onclick: () => app.differs(p) }), thing = (tone, atlas) => (s) => row(s.of ? `${s.of}.${s.name}` : s.name, { sub: `${s.file}:${s.line}`, tone, onclick: () => app.code(s.file, s.line, atlas) });
        const parts = [
            list('New files', c.files.added, file('added')), list('Gone', c.files.gone, file('gone')), list('Moved', c.files.moved, (m) => row(nameOf(m.to), { sub: `${m.from} -> ${m.to}`, side: m.same < 1 ? `${Math.round(m.same * 100)}%` : '', tone: 'moved', onclick: () => app.differs(m.to) })), list('Changed', c.files.changed, file('changed')),
            list('New circles', c.circles.made, (r) => row(r.map(nameOf).join(', '), { tone: 'gone', onclick: () => app.go({ kind: 'modules', among: r }) })),
            list('New functions and classes', c.names.added, thing('added', c.after)), list('Functions and classes gone', c.names.gone, thing('gone', c.before)), list('Functions and classes moved', c.names.moved, (m) => row(m.to.name, { sub: `${m.from.file} -> ${m.to.file}:${m.to.line}`, tone: 'moved', onclick: () => app.code(m.to.file, m.to.line) })),
        ].flat(2).filter(Boolean);
        el.append(...(parts.length ? parts : [h('div.facts', null, 'Nothing differs.')]));
    }
}
