// panels.js — what stands at the left of the picture: what is chosen and what is
// joined to it, the circles, and the versions to compare with. What it says comes from desk.js;
// each panel stays as it was until its answer is there, and only the newest question counts.

import { clear, h, ids } from '/lib/kit/index.js';
import { ago } from './history.js';
import { row } from './pane.js';
import { lasting } from './times.js';
import { round } from './walk.js';

const number = (n) => n.toLocaleString('en');
const count = (n, one, more = `${one}s`) => `${number(n)} ${n === 1 ? one : more}`;
const nameOf = (id) => id.replace(/\/\*?$/, '').split('/').pop();
/** An answer that takes longer than this says so. */
const SLOW = 200;

/** A heading with a number and its rows, or nothing when there are none. `items` is a list, or `{ of, rows }` of a longer one. */
function list(title, items, make) {
    const { of, rows } = Array.isArray(items) ? { of: items.length, rows: items.slice(0, 40) } : items;
    if (!of) return null;
    return [h('h3', null, title, h('span', null, number(of))), h('div.list', null, rows.map(make), of > rows.length ? h('div.facts', null, `and ${number(of - rows.length)} more`) : null)];
}

export class Panels {
    constructor(app) { this.app = app; this.el = ids('here', 'circles', 'versions'); this.asked = {}; }

    /** Asks for what a panel shows and shows it, unless something else was asked for it meanwhile. */
    async fill(name, ask, make) {
        const mine = this.asked[name] = {}, el = this.el[name], slow = setTimeout(() => { if (this.asked[name] === mine) clear(el).append(h('div.facts', null, 'Working…')); }, SLOW);
        try {
            const got = await ask();
            if (this.asked[name] === mine) this.put(name, make(got));
        } catch (e) { if (this.asked[name] === mine && !e.gone) { clear(el); this.app.status.error(e); } } finally { clearTimeout(slow); }
    }
    /** Shows something at once; an answer that was still to come is dropped. */
    put(name, parts) { this.asked[name] = null; clear(this.el[name]).append(...[parts].flat(4).filter(Boolean)); }

    /** What is chosen, or without that the whole picture. */
    here() {
        const { app } = this, { desk, picture, spec } = app;
        if (!desk) { this.put('here', []); return null; }
        const [id] = app.chosen, node = !!spec && spec.nodes.some((n) => n.id === id), edge = id && !node && app.d && app.d.model.edges.find((e) => e.id === id);
        if (app.word && !node) { this.put('here', this.word(app.word)); return null; }
        if (!spec) { this.put('here', []); return null; }
        return this.fill('here', () => desk.ask('beside', picture.at, node ? { node: id } : edge ? { edge: { from: edge.from, to: edge.to, label: edge.label || '' } } : {}), (b) => (b.node ? this.node(b.node, id) : b.edge ? this.edge(b.edge) : this.whole(b.whole)));
    }

    /** The button that tells of a folder or file in words. */
    explaining(id, label = 'Explain') { return h('button.small', { title: 'Where one comes in, what it gives, what it leans on', dataset: { explain: '1' }, onclick: () => this.app.act(() => this.app.explain(id)) }, label); }
    goes(view) { return () => this.app.act(() => this.app.go(view)); }
    opens(file, line = 1) { return () => this.app.act(() => this.app.code(file, line)); }

    /** What a change touches: the tests in the order to run them, what none of them covers, and the rest. */
    impact(i) {
        const test = (t) => row(t.name, { sub: `${t.sure}: ${t.why}`, side: lasting(t), tone: t.failed ? 'gone' : '', title: [t.why, ...t.also].join('\n'), data: { test: t.name }, onclick: this.opens(t.file) }), place = (r, sub) => row(r.name || r.id.split('/').slice(-1)[0], { sub, title: r.id || '', onclick: this.opens(r.file, r.line) });
        return [i.says ? h('div.facts', null, i.says) : null, i.gates.length ? list('Asked for by its rules', i.gates, (g) => h('div.facts', null, g.command)) : null,
            list('Run first', i.tests, test), i.tests.of ? null : list('Perhaps', i.unsure, test), i.tests.of && i.others ? h('div.facts', null, `${count(i.others, 'other test')} may have to do with it`) : null,
            i.run.filter((r) => r.command).map((r) => h('div.facts', { dataset: { run: '1' } }, `${r.repo ? `../${r.repo}: ` : ''}${r.command}`)),
            list('No test is known to reach', i.uncovered, (c) => place(c, `${c.file}:${c.line}`)), list('Comes there', i.near, (r) => place(r, `${r.sure}${r.distance > 1 ? `, ${r.distance} steps` : ''}, ${r.file}:${r.line}`)),
            i.repos.map((r) => list(`../${r.name}`, { of: r.of, rows: r.rows }, (q) => place(q, `${q.file}:${q.line}`))), list('Documents', i.docs, (d) => row(nameOf(d.path), { sub: `${d.sure}: ${d.why}`, title: d.path, onclick: this.opens(d.file) }))];
    }

    whole({ touched: t, overview: o, impact }) {
        const { app } = this, { spec, picture: { view } } = app, out = o ? [] : [h('h2', null, spec.title || app.folder.name)], { facts } = spec, notes = (spec.problems || []).length ? h('div.facts', null, spec.problems.map((p) => h('p.k-note', null, p.what))) : null;
        if (view.kind === 'modules' && !view.focus && !view.among) out.push(h('div.acts', null, this.explaining(view.within || '', view.within ? 'Explain this folder' : 'Explain')));
        if (!o) out.push(notes);
        if (view.kind === 'states' && facts.found) out.push(list('State machines', facts.found, (f) => row(f.name, { sub: f.file, side: f.states, tone: f.name === facts.name && f.file === facts.file ? 'on' : '', onclick: this.goes({ kind: 'states', file: f.file, variable: f.name }) })));
        if (impact) out.push(...this.impact(impact));
        if (t) out.push(list('Tests that reach it', t.tests, (f) => row(nameOf(f), { sub: f, onclick: this.opens(f) })), list('Uses it', t.near, (r) => this.joined(r, t.picture)), list('Farther away', t.far, (r) => row(r.name, { sub: `by way of ${r.by}`, side: r.distance, onclick: this.opens(r.file, r.line) })));
        if (o) {
            out.push(h('div.facts', null, [count(o.files, 'source file'), count(o.lines, 'line'), o.functions && count(o.functions, 'function'), o.classes && count(o.classes, 'class', 'classes'), o.circles && count(o.circles, 'circle')].filter(Boolean).join(', ')));
            const file = (f, side) => row(nameOf(f), { sub: f, side, onclick: () => app.act(() => app.showId('modules', f)) });
            out.push(list('Imported by the most', o.used, (u) => file(u.file, u.by)), list('Largest', o.largest, (f) => file(f.file, number(f.lines))));
            out.push(list('Imported, but not in here', o.missing, (m) => row(m.to, { sub: `${m.from}:${m.line}`, onclick: this.opens(m.from, m.line) })), notes);
        }
        return out;
    }

    /** A thing that is joined to the chosen one. Its name leads to the picture of it, its place to the code. */
    joined(l, picture) {
        const { app } = this;
        return row(l.name, { sub: `${l.what ? `${l.what}, ` : ''}${l.file}${l.line ? `:${l.line}` : ''}`, side: l.count > 1 ? l.count : '', data: { id: l.id }, onclick: () => app.act(async () => { if (!app.seen(l.id)) await app.showId(picture, l.id); await app.code(l.file, l.line); }) });
    }

    node(n, id) {
        const { git: g, place, thing: s } = n, out = [h('h2', null, n.title)];
        if (place) out.push(row(`${place.file}:${place.line}`, { onclick: this.opens(place.file, place.line), data: { place: '1' } }));
        out.push(h('div.facts', null, [n.what, n.lines ? count(n.lines, 'line') : '', n.files > 1 ? count(n.files, 'file') : ''].filter(Boolean).join(', ')));
        if (g) out.push(h('div.facts', { title: g.subject }, `${g.own ? 'The file: ' : ''}${count(g.count, 'commit')}, the last ${ago(g.last, g.now)} by ${g.author}`));
        if (!s) { if (n.folder) out.push(h('div.acts', null, this.explaining(n.folder, 'Explain this folder'))); return out; }
        const act = (label, title, view) => h('button.small', { title, onclick: this.goes(view) }, label);
        out.push(h('div.acts', null, act('Neighbours', 'What it uses and what uses it (double click)', round({ kind: s.picture }, s.id)), s.picture !== 'classes' && s.picture !== 'tables' ? act('All users', 'All that leads here, step by step', round({ kind: s.picture }, s.id, { depth: 3, way: 'in' })) : null, act('What a change affects', 'All that could notice a change to it', { kind: 'touch', of: s.id, picture: s.picture }), s.file ? act('Show its file', 'The file among the others', round({ kind: 'modules' }, s.file)) : null, s.built ? act('Its files', 'What it is built from (double click)', s.built) : null, s.explained ? this.explaining(s.id) : null));
        out.push(list('Used by', n.uses, (l) => this.joined(l, s.picture)), list('Uses', n.needs, (l) => this.joined(l, s.picture)), list('In it', n.holds, (q) => row(q.name, { sub: q.kind, side: `:${q.line}`, onclick: this.opens(q.file, q.line) })));
        out.push(list('Changed with it', n.together, (t) => row(nameOf(t.path), { sub: t.path, side: `${t.both} of ${t.of}`, title: `In ${t.both} of the ${t.of} commits that changed it`, onclick: t.here ? this.opens(t.path) : null })));
        return out;
    }

    edge(e) { return [h('h2', null, e.title), e.label ? h('div.facts', null, e.label) : null, list(e.kind === 'calls' ? 'Calls' : e.kind === 'modules' ? 'Imports' : 'Joined', e.links, (l) => row(`${l.from} -> ${l.to}`, { sub: `${l.file}:${l.line}`, onclick: this.opens(l.file, l.line) }))]; }

    /** What explain.js says of a folder or file. */
    page(e) {
        const file = (f, sub, side) => row(nameOf(f), { sub: sub || f, side, title: f, onclick: this.opens(f) });
        return [h('h2', null, e.path || e.name), e.says ? h('p.facts', { title: e.says.file }, e.says.text) : null, h('div.facts', null, [count(e.files, 'source file'), count(e.lines, 'line'), e.targets.length ? `built into ${e.targets.slice(0, 4).map((t) => t.name).join(', ')}` : ''].filter(Boolean).join(', ')),
            list('Its parts', e.parts, (p) => row(nameOf(p.folder), { sub: p.says || count(p.files, 'file'), side: number(p.lines), title: p.folder, onclick: this.goes(p.view) })), list('Where it begins', e.begin, (b) => row(nameOf(b.file), { sub: `${b.file}:${b.line}, ${b.what}`, onclick: this.opens(b.file, b.line) })),
            list('Where others come in', e.entries, (f) => file(f.file, f.names.join(', ') || f.says, f.by)), list('What it gives', e.gives, (g) => row(g.name, { sub: `${g.file}:${g.line}`, side: g.by, onclick: this.opens(g.file, g.line) })),
            list('What it leans on', e.leans, (l) => row(l.folder, { sub: l.files.map(nameOf).join(', '), side: l.by, onclick: this.goes(l.view) })), list('Packages', e.packages, (p) => row(p.name, { side: p.by })), list('Largest', e.largest, (f) => file(f.file, f.says, number(f.lines))), list('Tests that use it', e.tests, (f) => file(f)),
            e.changed ? list('Changed together with it', e.changed.together, (t) => file(t.path, t.path, `${t.both} of ${t.of}`)) : null];
    }

    /** A name found by its letters only, as in Go: where it is and where it is used. */
    word(w) {
        if (w.page) return this.page(w.page);
        const { places } = w, own = places.filter((p) => p.kind === 'definition'), other = places.filter((p) => p.kind !== 'definition'), one = (p) => row(p.in || nameOf(p.file), { sub: `${p.file}:${p.line}`, side: p.kind, title: p.text.trim(), onclick: this.opens(p.file, p.line) });
        return [h('h2', null, w.name), h('div.facts', null, `${w.kind}, found by its name`), list('Defined', own, one), list('Used', other, one)];
    }

    circles() {
        const { app } = this, { desk } = app;
        if (!desk) { this.put('circles', []); return null; }
        return this.fill('circles', () => desk.ask('circles'), ({ code, of, rows }) => {
            if (!of) return h('div.facts', null, code ? 'No circle of imports.' : 'No imports are read here.');
            return [rows.map((c) => [
                h('h3', null, `${count(c.files.length, 'file')}`, h('span', null, count(c.links, 'import'))), h('div.list', null,
                    row(c.files.map(nameOf).join(', '), { title: c.files.join('\n'), data: { circle: '1' }, onclick: this.goes({ kind: 'modules', among: c.files }) }),
                    c.cuts.map((k) => row(`${nameOf(k.from)} -> ${nameOf(k.to)}`, { tone: 'cut', side: `:${k.line}`, sub: `ends without ${k.names.length ? k.names.map((n) => (n === '*' ? 'all of it' : n)).join(', ') : 'this import'}`, title: `The round: ${k.way.join(' -> ')}`, data: { cut: '1' }, onclick: () => { app.point(k.from, k.to); this.opens(k.from, k.line)(); } }))),
                c.rest ? h('div.facts', null, `After these ${count(c.rest, 'file is', 'files are')} still in circles.`) : null]), of > rows.length ? h('div.facts', null, `and ${of - rows.length} more`) : null];
        });
    }

    versions() {
        const { app } = this, { history, comparison: c } = app;
        if (!app.desk) { this.put('versions', []); return null; }
        if (!history) void app.learned;
        const refs = history ? history.refs : [], recent = history ? history.recent : [];
        const pick = h('select#version', { 'aria-label': 'A version' }, h('option', { value: '' }, history ? 'Compare with…' : 'No versions in git'), refs.map((r) => h('option', { value: r }, r)), recent.map((k) => h('option', { value: k.hash }, `${k.hash.slice(0, 7)} ${ago(k.time)}: ${k.subject.slice(0, 60)}`)));
        pick.value = c && (refs.includes(c.with) || recent.some((k) => k.hash === c.with)) ? c.with : '';
        pick.addEventListener('change', () => { if (pick.value) app.act(() => app.compareWith(pick.value)); });
        const out = [pick, h('div.acts', null, h('button.small#version-folder', { onclick: () => app.act(() => app.askCompare()) }, 'Another folder…'), history ? h('button.small#version-impact', { title: 'What is not committed yet, or the commit chosen above: what it touches, and which tests to run first', onclick: () => app.act(() => app.impactOf(pick.value)) }, pick.value ? 'What it affects' : 'What is not committed') : null, c ? h('button.small', { onclick: this.goes({ kind: 'compare', with: c.with }) }, 'Show both') : null)];
        if (!c) out.push(list('Commits', recent, (k) => row(k.subject, { sub: `${ago(k.time)}, ${k.hash.slice(0, 7)}`, onclick: () => app.act(() => app.compareWith(k.hash)) })));
        if (c) {
            const differs = (p) => () => app.act(() => app.differs(p)), file = (tone) => (p) => row(nameOf(p), { sub: p, tone, onclick: differs(p) }), thing = (tone, with2 = '') => (s) => row(s.name, { sub: `${s.file}:${s.line}`, tone, onclick: () => app.act(() => app.code(s.file, s.line, with2)) });
            const parts = [
                list('New files', c.files.added, file('added')), list('Gone', c.files.gone, file('gone')), list('Moved', c.files.moved, (m) => row(nameOf(m.to), { sub: `${m.from} -> ${m.to}`, side: m.same < 1 ? `${Math.round(m.same * 100)}%` : '', tone: 'moved', onclick: differs(m.to) })), list('Changed', c.files.changed, file('changed')),
                list('New circles', c.circles, (r) => row(r.map(nameOf).join(', '), { tone: 'gone', onclick: this.goes({ kind: 'modules', among: r }) })),
                list('New functions and classes', c.names.added, thing('added')), list('Functions and classes gone', c.names.gone, thing('gone', c.with)), list('Functions and classes moved', c.names.moved, (m) => row(m.to.name, { sub: `${m.from.file} -> ${m.to.file}:${m.to.line}`, tone: 'moved', onclick: this.opens(m.to.file, m.to.line) })),
            ].filter(Boolean);
            out.push(parts.length ? parts : h('div.facts', null, 'Nothing differs.'));
        }
        this.put('versions', out);
        return null;
    }
}
