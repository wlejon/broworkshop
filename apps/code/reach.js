// reach.js — which tests a change can reach: back from the functions it touches along who calls them,
// and where no call says so, along who imports the file. The links are those that lib/diagram draws.

import { hunksOf } from '/lib/code/agent.js';
import { calls, modules, Sources } from '/lib/diagram/from-code/index.js';
import { TOP } from '/lib/diagram/from-code/js.js';
import { isCode } from '/lib/diagram/from-code/languages.js';
import { Project } from '/lib/diagram/from-code/project.js';
import { isTest } from '/lib/diagram/from-code/sources.js';
import { isInside, keyOf, path, relative } from './disk.js';

// More files than this are not followed: then it goes by names.
const MOST = 4000, SHOWN = 40;
// What says how a folder's imports are to be read.
const CONFIG = /(?:^|\/)(?:package\.json|[jt]sconfig(?:\.base)?\.json|Cargo\.toml)$/;
const pause = () => new Promise((go) => { setTimeout(go, 0); });
const BRINGS = /^\s*(?:import\b|#\s*include\b|export\b[^;]*\bfrom\b|\}\s*from\b)/;

export class Reach {
    constructor(app) { Object.assign(this, { app, state: '', made: null }); }

    /** { src, starts, called, imported } of the folder as it is now, the links by where they lead; null when it is too large. Made again only after a change. */
    async graph() {
        const { app } = this, names = await app.project.whole(), { root } = app, files = [...names.files].filter(([, e]) => isCode(relative(root, e.file)));
        if (files.length > MOST) return null;
        const state = `${root}\n${files.map(([k, e]) => `${k} ${e.changes}`).join('\n')}`;
        if (state !== this.state) { this.state = state; this.made = this.make(root, files.map(([, e]) => e.file)); this.made.catch(() => { this.state = ''; }); }
        return this.made;
    }

    async make(root, files) {
        const { app } = this, texts = {}, config = (await app.allFiles()).filter((f) => CONFIG.test(f)).map((f) => path.join(root, f));
        for (const f of [...files, ...config]) { const text = await app.project.read(f).catch(() => null); if (typeof text === 'string') texts[relative(root, f)] = text.replace(/^\ufeff/, '').replace(/\r\n?/g, '\n'); }
        const src = Sources.of(texts), project = new Project(src, { tests: true });
        // Reading them is most of the work: a few at a time, so that the page goes on.
        let until = performance.now() + 15;
        for (const f of project.files) { project.raw(f); if (performance.now() > until) { await pause(); until = performance.now() + 15; } }
        const back = (links) => { const by = new Map(); for (const l of links) if (by.has(l.to)) by.get(l.to).push(l.from); else by.set(l.to, [l.from]); return by; };
        // Both throw where there is nothing to draw.
        const links = (make) => { try { return make(); } catch (e) { if (/^diagram:/.test(e.message)) return []; throw e; } };
        // Where each function begins, by file: a method of C++ is written in another one than its class.
        const starts = new Map(), begin = (file, line, id) => { if (starts.has(file)) starts.get(file).push([line, id]); else starts.set(file, [[line, id]]); };
        for (const f of project.files) {
            const { units, classes } = project.parsed(f);
            for (const [name, u] of units) if (name !== TOP) begin(u.file || f, u.line, `${f}/${name}`);
            for (const [name, k] of classes) { begin(f, k.line, `${f}/${name}`); for (const [m, u] of k.units) begin(u.file || f, u.line, `${f}/${name}/${m}`); }
        }
        for (const list of starts.values()) list.sort((a, b) => a[0] - b[0]);
        return { src, starts, called: back(links(() => calls(src, { tests: true, max: 4 }).facts.calls)), imported: back(links(() => modules(src, { tests: true, max: 4 }).facts.links)) };
    }

    /**
     * The tests that a plan (lib/code/js/refactor.js) can reach, the nearest first: { tests: [{ file, distance, by }], more, by }. `by` is
     * 'calls' or 'imports', or 'name' where the folder is too large to follow; `distance` how many steps away it is, 0 for one that is changed itself.
     * To be asked before the plan is done.
     */
    async of(plan) {
        const { app } = this, changes = plan.changes.filter((c) => c.before !== null && isInside(app.root, c.file));
        if (!app.project.on || !changes.length) return { tests: [], more: false, by: '' };
        const g = await this.graph(), found = new Map(), add = (file, distance, by) => { if (isTest(file) && !found.has(file)) found.set(file, { file, distance, by }); };
        for (const c of changes) add(relative(app.root, c.file), 0, 'calls');
        if (!g) { this.byName(changes, add); return told(found, 'name'); }
        const ids = new Set(), whole = new Set();
        for (const c of changes) {
            const file = relative(app.root, c.file);
            whole.add(file);
            if (!g.src.has(file) || !isCode(file)) continue;
            const starts = g.starts.get(file) || [], rows = c.before.split('\n');
            for (const { at } of hunksOf(c.before, c.after)) for (let line = at.a0; line < Math.max(at.a1, at.a0 + 1); line++) {
                if (BRINGS.test(rows[line] || '')) continue;
                let id = '';
                for (const [from, name] of starts) if (from <= line) id = name; else break;
                ids.add(id || `${file}/${TOP}`);
            }
        }
        const fileOf = (id) => { for (let p = id; p; p = p.slice(0, Math.max(0, p.lastIndexOf('/')))) if (g.src.has(p)) return p; return ''; };
        along(ids, g.called, (id, distance) => add(fileOf(id), distance, 'calls'));
        along(whole, g.imported, (file, distance) => add(file, distance, 'imports'));
        return told(found, 'calls');
    }

    // Tests that have the name of something that is changed.
    byName(changes, add) {
        const { names } = this.app.project;
        for (const c of changes) {
            const lines = hunksOf(c.before, c.after).map(({ at }) => [at.a0 + 1, Math.max(at.a1, at.a0 + 1)]);
            for (const d of names.outline(c.file)) if (lines.some(([a, b]) => a <= d.end && b >= d.line)) for (const f of names.having(d.name)) if (keyOf(f) !== keyOf(c.file)) add(relative(this.app.root, f), 1, 'name');
        }
    }
}

// Everything that leads to some things, a step at a time.
function along(first, back, visit) {
    const seen = new Set(first);
    for (let edge = [...first], distance = 1; edge.length; distance++) {
        const next = [];
        for (const id of edge) for (const from of back.get(id) || []) if (!seen.has(from)) { seen.add(from); next.push(from); visit(from, distance); }
        edge = next;
    }
}

const ORDER = { calls: 0, name: 1, imports: 2 };
function told(found, by) {
    const all = [...found.values()].sort((a, b) => ORDER[a.by] - ORDER[b.by] || a.distance - b.distance || (a.file < b.file ? -1 : 1));
    return { tests: all.slice(0, SHOWN), more: all.length > SHOWN, by };
}
