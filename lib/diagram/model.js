// lib/diagram/model.js — what an author wrote, made regular: a Model with nodes,
// edges, groups and lanes. What was odd about it is kept in `problems`, which
// check() tells, rather than thrown; what cannot mean anything is thrown.

import { shapeName } from "./shapes.js";

const DIRECTIONS = { down: 'down', right: 'right', up: 'up', left: 'left', TB: 'down', TD: 'down', LR: 'right', BT: 'up', RL: 'left' };
export function directionOf(d) {
    const v = DIRECTIONS[d] || DIRECTIONS[String(d).toUpperCase()];
    if (!v) throw new Error(`diagram: no direction "${d}"; there are down, right, up, left`);
    return v;
}

const ARROW = /\s+([<ox]?)(-{1,3}|={1,3}|\.{1,3}|-\.+-?)([>ox]?)\s+/;
const HEADS = { '': 'none', '>': 'arrow', '<': 'arrow', o: 'circle', x: 'cross' };

/**
 * `a -> b -> c: label` as edges. `->` has a head, `--` none, `<->` two,
 * `-->` is dashed, `..>` dotted, `==>` thick; a port is `node:right` or `table.row`.
 */
export function parseEdge(text) {
    let rest = String(text), label = '';
    const parts = [], arrows = [];
    for (;;) {
        const m = ARROW.exec(rest);
        if (!m) break;
        parts.push(rest.slice(0, m.index).trim()); arrows.push(m);
        rest = rest.slice(m.index + m[0].length);
    }
    if (!arrows.length) throw new Error(`diagram: "${text}" is no edge; write "a -> b" or "a -> b: label"`);
    const c = /:\s/.exec(rest);
    if (c) { label = rest.slice(c.index + 1).trim(); rest = rest.slice(0, c.index); }
    parts.push(rest.trim());
    return arrows.map(([, tail, stem, head], i) => ({
        from: parts[i], to: parts[i + 1], label, tail: HEADS[tail], head: HEADS[head],
        line: stem[0] === '=' ? 'thick' : stem.includes('.') ? 'dotted' : stem.length > 1 && (head || tail) ? 'dashed' : 'solid',
    }));
}

const SIDES = { top: 'top', bottom: 'bottom', left: 'left', right: 'right', n: 'top', s: 'bottom', w: 'left', e: 'right', north: 'top', south: 'bottom', west: 'left', east: 'right' };
export const sideOf = (s) => SIDES[String(s).toLowerCase()] || null;

/** Whether two names differ only in their case, or in one letter where they are long enough to tell. Digits number things and are no mistake. */
function mistyped(a, b) {
    if (a.toLowerCase() === b.toLowerCase()) return true;
    if (Math.min(a.length, b.length) < 5 || Math.abs(a.length - b.length) > 1) return false;
    let i = 0, j = 0;
    while (i < a.length && i < b.length && a[i] === b[i]) i++;
    while (j < a.length - i && j < b.length - i && a[a.length - 1 - j] === b[b.length - 1 - j]) j++;
    const x = a.slice(i, a.length - j), y = b.slice(i, b.length - j);
    return !/\d/.test(x + y) && ((x.length <= 1 && y.length <= 1) || (x.length === 2 && y === x[1] + x[0]));
}

const list = (v) => (v == null ? [] : Array.isArray(v) ? v : typeof v === 'object' ? Object.entries(v).map(([id, x]) => (typeof x === 'string' ? { id, label: x } : { id, ...x })) : [v]);

export class Model {
    constructor(type) { this.type = type; this.nodes = new Map(); this.edges = []; this.groups = new Map(); this.lanes = []; this.problems = []; this.direction = 'down'; }

    odd(what, remedy = '', severity = 'warning') { this.problems.push({ what, remedy, severity }); }
    /** Adds a node only an edge names: worth a word, and a warning when it looks like another's name written wrongly. */
    _named(id, known) {
        const like = known && [...this.nodes.values()].find((n) => n.said && mistyped(n.id, id));
        if (like) this.odd(`An edge names "${id}", which is not among the nodes; "${like.id}" is.`, 'Correct the name, or describe the node.');
        else if (known) this.odd(`An edge names "${id}", which is not among the nodes; it was added.`, '', 'note');
        this.addNode(id);
    }

    addNode(v, group = null) {
        const s = typeof v === 'object' ? v : { id: String(v) };
        if (s.id == null) throw new Error(`diagram: a node without an id: ${JSON.stringify(v)}`);
        const id = String(s.id), had = this.nodes.get(id);
        if (had && had.said && typeof v === 'object') this.odd(`Node "${id}" is described twice; the later description is added to the first.`, 'Give each node its own id.');
        const n = had || { id, label: id, shape: null, group: null, lane: null };
        const { id: _, group: g, parent, rows, fields, shape, ...more } = s;
        Object.assign(n, more);
        if (typeof v === 'object') n.said = true;
        n.label = n.label == null ? '' : String(n.label);
        if (rows || fields) { n.rows = (n.rows || []).concat(rowsOf(rows || fields)); n.shape = 'table'; }
        if (shape) n.shape = shapeName(shape);
        if (n.shape === 'table' && !n.rows) n.rows = [];
        const at = g ?? parent ?? group;
        if (at != null) n.group = String(at);
        this.nodes.set(id, n);
        return n;
    }

    addGroup(v, parent = null) {
        const s = typeof v === 'object' ? v : { id: String(v) };
        const id = String(s.id ?? s.label ?? `group ${this.groups.size + 1}`), { nodes, groups, children, parent: p, edges, ...more } = s;
        const g = this.groups.get(id) || { id, label: id, parent: null };
        Object.assign(g, more, { id });
        if (s.direction) g.direction = directionOf(s.direction);
        if (p ?? parent) g.parent = String(p ?? parent);
        this.groups.set(id, g);
        for (const c of list(groups)) this.addGroup(c, id);
        for (const c of [...list(nodes), ...list(children)]) {
            if (typeof c === 'object' && (c.nodes || c.children || c.groups)) this.addGroup(c, id);
            else if (this.groups.has(String(c)) && !this.nodes.has(String(c))) this.groups.get(String(c)).parent = id;
            else this.addNode(c, id);
        }
        for (const e of list(edges)) this.addEdge(e);
        return g;
    }

    addEdge(v) {
        if (typeof v === 'string') { for (const e of parseEdge(v)) this.addEdge(e); return; }
        const s = Array.isArray(v) ? { from: v[0], to: v[1], ...(typeof v[2] === 'object' ? v[2] : { label: v[2] }) } : v;
        if (s.from == null || s.to == null) throw new Error(`diagram: an edge needs from and to: ${JSON.stringify(v)}`);
        const e = { ...s, from: String(s.from), to: String(s.to), label: s.label == null ? '' : String(s.label), line: s.line || (s.dashed ? 'dashed' : 'solid'), head: s.head || (s.directed === false ? 'none' : 'arrow'), tail: s.tail || 'none', weight: s.weight || 1 };
        if (s.both) e.tail = e.head;
        this.edges.push(e);
        return e;
    }

    /** Finds what an edge's end names, a node, a group, or either with a port. */
    _end(e, end, known) {
        const name = e[end], port = end + 'Port';
        if (this.nodes.has(name) || this.groups.has(name)) { if (e[port] != null) e[port] = String(e[port]); return; }
        for (const c of [':', '.']) {
            const i = name.lastIndexOf(c), a = name.slice(0, i), b = name.slice(i + 1);
            if (i > 0 && (this.nodes.has(a) || this.groups.has(a) || (c === ':' && sideOf(b)))) {
                if (!this.nodes.has(a) && !this.groups.has(a)) this._named(a, known);
                const n = this.nodes.get(a);
                if (sideOf(b) || (n && n.rows && n.rows.some((r) => r.id.toLowerCase() === b.toLowerCase()))) { e[end] = a; e[port] = b; return; }
                this.odd(`An edge ends at "${name}", but "${a}" has no row or side "${b}".`, 'Name a row of the table, or top, right, bottom or left.');
                e[end] = a;
                return;
            }
        }
        this._named(name, known);
    }

    /** Settles groups, ends and shapes once everything is said. */
    finish() {
        // A name listed inside a group before the group of that name was described is that group.
        for (const g of this.groups.values()) { const n = this.nodes.get(g.id); if (n && !n.said) { if (g.parent == null && n.group !== g.id) g.parent = n.group; this.nodes.delete(g.id); } }
        const known = [...this.nodes.values()].some((n) => n.said);
        for (const n of this.nodes.values()) if (n.group != null && !this.groups.has(n.group)) this.addGroup(n.group);
        for (const g of [...this.groups.values()]) if (g.parent != null && !this.groups.has(g.parent)) this.addGroup(g.parent);
        for (const g of this.groups.values()) {
            const seen = new Set([g.id]);
            for (let p = g; p.parent != null; p = this.groups.get(p.parent)) { if (seen.has(p.parent)) throw new Error(`diagram: group "${g.id}" is inside itself`); seen.add(p.parent); }
        }
        for (const e of this.edges) { this._end(e, 'from', known); this._end(e, 'to', known); }
        this.edges = this.edges.filter((e) => {
            for (const [a, b] of [[e.from, e.to], [e.to, e.from]]) if (this.groups.has(a) && a !== b && this.chain(b).includes(a)) { this.odd(`The edge ${e.from} -> ${e.to} joins a group with what is in it; it is left out.`, 'End it at a node, or outside the group.'); return false; }
            if (e.from === e.to && this.groups.has(e.from)) { this.odd(`An edge joins group "${e.from}" with itself; it is left out.`); return false; }
            return true;
        });
        const used = new Set();
        this.edges.forEach((e) => {
            const base = e.id != null ? String(e.id) : `${e.from}->${e.to}`;
            let id = base;
            for (let k = 2; used.has(id); k++) id = `${base}#${k}`;
            used.add(id); e.id = id;
        });
        for (const n of this.nodes.values()) if (!n.shape) n.shape = 'box';
        // A group nothing is in has nothing to stand round; it is drawn as a node.
        for (let again = true; again;) {
            again = false;
            for (const g of [...this.groups.values()]) {
                if ([...this.nodes.values()].some((n) => n.group === g.id) || [...this.groups.values()].some((q) => q.parent === g.id)) continue;
                this.groups.delete(g.id); again = true;
                const { parent, direction, ...look } = g;
                this.addNode({ shape: 'rect', ...look }, parent);
                this.odd(`Group "${g.id}" has nothing in it; it is drawn as a node.`);
            }
        }
        return this;
    }

    /** The groups round a node or group, the nearest first. */
    chain(id) {
        const out = [], at = this.nodes.get(id) || this.groups.get(id);
        for (let g = at.rows || this.nodes.has(id) ? at.group : at.parent; g != null; g = this.groups.get(g).parent) out.push(g);
        return out;
    }
}

function rowsOf(rows) {
    return (Array.isArray(rows) ? rows : Object.entries(rows).map(([name, type]) => ({ name, type }))).map((r) => {
        if (typeof r === 'string') {
            // "id int pk" is a name, its type and its key; "+save()" and the like stay whole.
            const m = /^([\w$]+)\s+([^\s]+(?:\s[^\s]+)*?)(?:\s+(pk|fk|uk|pk,\s?fk))?$/i.exec(r.trim());
            return m ? row(m[1], m[2], m[3]) : { id: r.replace(/^[+\-#~]/, '').replace(/[\s:(].*$/, '') || r, cells: [r] };
        }
        if (r.cells) return { id: String(r.cells[0]), ...r };
        return { ...row(r.name ?? r.id ?? '', r.type, r.key), rule: r.rule, id: String(r.id ?? r.name ?? '') };
    });
}
const row = (name, type, key) => ({ id: String(name), cells: [String(name), ...(type || key ? [type ? String(type) : ''] : []), ...(key ? [String(key).toUpperCase()] : [])], key: /pk/i.test(key || '') });

/** A Model from an author's spec: nodes, edges, groups, lanes. */
export function modelOf(spec) {
    const m = new Model(spec.type || 'flow');
    m.direction = directionOf(spec.direction || (['entity', 'lanes', 'mindmap'].includes(m.type) ? 'right' : 'down'));
    m.title = spec.title || ''; m.legend = spec.legend || null;
    for (const g of list(spec.groups)) m.addGroup(g);
    for (const n of list(spec.nodes)) m.addNode(n);
    for (const e of Array.isArray(spec.edges) ? spec.edges : spec.edges ? String(spec.edges).split('\n').filter((l) => l.trim()) : []) m.addEdge(e);
    if (spec.lanes) {
        m.lanes = list(spec.lanes).map((l) => (typeof l === 'object' ? { ...l, id: String(l.id ?? l.label) } : { id: String(l) })).map((l) => ({ label: l.id, ...l }));
        for (const l of m.lanes) for (const c of list(l.nodes)) m.addNode(c).lane = l.id;
    }
    if (spec.same) m.same = spec.same.map((s) => s.map(String));
    if (m.type === 'state') states(m);
    m.finish();
    if (m.lanes.length) {
        for (const n of m.nodes.values()) {
            if (n.lane != null && !m.lanes.some((l) => l.id === String(n.lane))) { m.lanes.push({ id: String(n.lane), label: String(n.lane) }); m.odd(`Node "${n.id}" is in lane "${n.lane}", which is not among the lanes; it was added.`); }
            if (n.lane == null) { n.lane = m.lanes[0].id; m.odd(`Node "${n.id}" has no lane; it is in "${n.lane}".`, 'Give it `lane`.'); }
        }
        if (m.groups.size) { m.odd('Groups are not drawn together with lanes.', 'Leave out the groups or the lanes.'); m.groups.clear(); for (const n of m.nodes.values()) n.group = null; }
    }
    return m;
}

/** `[*]` in a state chart is where it begins as a source, where it ends as a target; one of each to a group. */
function states(m) {
    for (const n of m.nodes.values()) if (!n.shape && !n.rows) { n.shape = 'box'; }
    for (const e of m.edges) for (const [end, kind] of [['from', 'start'], ['to', 'end']]) {
        if (e[end] !== '[*]') continue;
        const other = m.nodes.get(e[end === 'from' ? 'to' : 'from']) || m.groups.get(e[end === 'from' ? 'to' : 'from']), group = e.group ?? (other ? other.group ?? other.parent ?? null : null), id = `[${kind}]${group ?? ''}`;
        if (!m.nodes.has(id)) m.addNode({ id, label: '', shape: kind }, group);
        e[end] = id;
    }
}

// --- trees --------------------------------------------------------------------------------------

/** Lines indented under one another, or `{ label, children }`, as a Model whose edges go from parent to child. */
export function treeModel(spec) {
    const m = new Model(spec.type), used = new Set();
    m.direction = directionOf(spec.direction || (spec.type === 'mindmap' ? 'right' : 'down'));
    m.title = spec.title || '';
    const add = (v, parent, depth) => {
        const s = typeof v === 'object' ? v : { label: String(v) }, { children, edge, ...own } = s, base = String(own.id ?? own.label ?? 'node');
        let id = base;
        for (let k = 2; used.has(id); k++) id = `${base}#${k}`;
        used.add(id);
        m.addNode({ label: base, ...own, id, depth });
        if (parent != null) m.addEdge({ from: parent, to: id, label: edge || '', head: spec.heads ? 'arrow' : 'none' });
        for (const c of children || []) add(c, id, depth + 1);
    };
    const root = typeof spec.root === 'string' && /\n/.test(spec.root) ? outline(spec.root) : spec.root;
    for (const r of Array.isArray(root) ? root : [root]) add(r, null, 0);
    return m.finish();
}

/** Indented lines as nested `{ label, children }`. */
export function outline(text) {
    const top = [], stack = [];
    for (const raw of text.split('\n')) {
        if (!raw.trim()) continue;
        const at = raw.replace(/\t/g, '    ').search(/\S/), it = { label: raw.trim().replace(/^[-*]\s+/, ''), children: [] };
        while (stack.length && stack[stack.length - 1].at >= at) stack.pop();
        (stack.length ? stack[stack.length - 1].it.children : top).push(it);
        stack.push({ at, it });
    }
    return top;
}
