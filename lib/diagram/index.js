// lib/diagram/index.js — diagrams from what is joined to what, laid out by themselves.
//
//   import { diagram } from '/lib/diagram/index.js';
//   const d = diagram({ nodes: [{ id: 'db', label: 'Orders', shape: 'cylinder' }], edges: ['shop -> api: buy', 'api -> db'] });
//   d.mount(host);                      // or host.append(d.element)
//   if (!d.check().ok) print(d.check().text);
//   d.save('orders.svg');               // or .png
//
// A spec can be text too: lines of edges, Mermaid, or Graphviz DOT. See README.md.

import { check } from "./check.js";
import { dot, isDot } from "./dot.js";
import { KINDS, finish, kindOf, middles, solve } from "./layout.js";
import { isMermaid, mermaid } from "./mermaid.js";
import { Model, modelOf, outline, parseEdge, treeModel } from "./model.js";
import { toSVG } from "./render.js";
import { sequenceModel } from "./sequence.js";
import { themeOf } from "./theme.js";
import { timelineModel } from "./timeline.js";
import { View } from "./view.js";

export { dot, mermaid, outline, parseEdge };
export { SHAPES } from "./shapes.js";
export { HEADS } from "./render.js";
export { TONES } from "./theme.js";
export const TYPES = Object.keys(KINDS);

const GAPS = {
    flow: [40, 32, 14], state: [46, 36, 16], entity: [74, 40, 16], lanes: [46, 26, 14], tree: [40, 18, 12], mindmap: [46, 12, 10], radial: [56, 18, 12],
    network: [70, 24, 14], stress: [70, 24, 14], force: [70, 24, 14], circle: [60, 24, 14], pack: [30, 16, 12], sequence: [40, 30, 14], timeline: [40, 30, 14], gantt: [40, 30, 14],
};
const SCALELESS = new Set(['sequence', 'timeline', 'gantt']);
// A lone dash is a bullet or a dash, not an edge.
const JOINS = /\s(?:<?(?:-{1,3}|={1,3}|\.{1,3}|-\.+-?)>|[<ox]?(?:-{2,3}|={2,3})[ox]?|<-)\s/;
const CONTENT = ['nodes', 'edges', 'groups', 'lanes', 'same', 'root', 'steps', 'messages', 'participants', 'tasks', 'events', 'spans', 'periods', 'problems', 'legend'];

/** A spec from text: Mermaid, DOT, lines of `a -> b: label` and `a: its label`, or an indented outline. */
export function read(text) {
    if (isDot(text)) return dot(text);
    if (isMermaid(text)) return mermaid(text);
    const lines = String(text).split('\n').filter((l) => l.trim() && !/^\s*#/.test(l));
    if (!lines.length) throw new Error('diagram: the text is empty');
    if (!lines.some((l) => JOINS.test(l))) return { type: 'tree', root: lines.join('\n') };
    const spec = { type: 'flow', nodes: [], edges: [] };
    for (const l of lines) {
        const t = l.trim(), m = /^([^:]+):\s+(.+)$/.exec(t);
        if (JOINS.test(t.split(/:\s/)[0])) spec.edges.push(t);
        else if (m && ['title', 'type', 'direction', 'layout', 'routing'].includes(m[1])) spec[m[1]] = m[2];
        else spec.nodes.push(m ? { id: m[1].trim(), label: m[2] } : t);
    }
    return spec;
}

/** Makes a diagram from a spec or text, or from what `laid()` gave of another one, which is not laid out again. */
export function diagram(spec, options = {}) { return new Diagram(spec, options); }

const entries = (v) => (v == null ? [] : Array.isArray(v) ? v.slice() : typeof v === 'object' ? Object.entries(v).map(([id, x]) => (typeof x === 'string' ? { id, label: x } : { id, ...x })) : [v]);
const joins = (v) => (typeof v === 'string' ? v.split('\n').filter((l) => l.trim()) : v || []).flatMap((e) => (typeof e === 'string' ? parseEdge(e) : Array.isArray(e) ? [{ from: e[0], to: e[1], ...(typeof e[2] === 'object' ? e[2] : { label: e[2] }) }] : [{ ...e }]));
const idOf = (v) => String(typeof v === 'object' ? v.id : v);

/** A spec of its own whose nodes, edges and groups are lists that can be added to. */
function regular(given) {
    const spec = { type: 'flow', ...(typeof given === 'string' ? read(given) : given) };
    if (!KINDS[spec.type]) throw new Error(`diagram: no type "${spec.type}"; there are ${TYPES.join(', ')}`);
    if (SCALELESS.has(spec.type)) return spec;
    if (spec.root) {
        const m = treeModel(spec);
        delete spec.root;
        spec.nodes = [...m.nodes.values()].map(({ said, group, lane, ...n }) => n).concat(entries(spec.nodes));
        spec.edges = m.edges.map(({ id, ...e }) => e).concat(joins(spec.edges));
        return spec;
    }
    spec.nodes = entries(spec.nodes); spec.edges = joins(spec.edges); spec.groups = entries(spec.groups);
    if (spec.lanes) spec.lanes = entries(spec.lanes);
    return spec;
}

const median = (v) => { v.sort((a, b) => a - b); return v.length ? v[v.length >> 1] : 0; };
/** How far a layout moved as a whole from where things were, by the middle one of those that nobody put anywhere. */
const drift = (prev, boxes, pins) => { const both = boxes.filter((b) => !b.edge && !b.group && prev.has(b.id) && !pins.has(b.id)); return [median(both.map((b) => b.x + b.w / 2 - prev.get(b.id)[0])), median(both.map((b) => b.y + b.h / 2 - prev.get(b.id)[1]))]; };
const shifted = (pins, m, [dx, dy]) => [...pins].filter(([id]) => m.nodes.has(id)).map(([id, [x, y]]) => [id, [x + dx, y + dy]]);

export class Diagram {
    /** Options: theme, size, layout, routing, direction, gap, pad, margin, aspect, fold, transparent; fill, drag, animate for the page. What the spec says of these holds where the options do not. `near`, what `standing()` gave of another diagram, keeps things about where they are in that. */
    constructor(spec, { near = null, ...options } = {}) {
        this.options = options; this.listeners = new Map(); this.chosen = new Set(); this.focused = null; this.pins = new Map(near ? near.pins : []); this.view = null;
        this.from = new Map(this.pins);
        if (spec.laid === true) { this._take(spec); return; }
        this.spec = regular(spec);
        this._solve(near && near.at);
    }

    /** What the layout goes by. */
    _settings() {
        const s = this.spec, o = this.options, of = (k, d) => o[k] ?? s[k] ?? d, [layer, node, edge] = GAPS[s.type], g = of('gap', {}), routing = of('routing', KINDS[s.type][1]);
        if (!['ortho', 'spline', 'straight'].includes(routing)) throw new Error(`diagram: no routing "${routing}"; there are ortho, spline and straight`);
        // One number is the room between layers, the rest in proportion.
        const gap = typeof g === 'number' ? { layer: g, node: (node * g) / layer, edge } : { layer, node, edge, ...g };
        kindOf(s.type, of('layout'));
        return { theme: this.theme = themeOf(of('theme', 'light')), size: of('size', 13), layout: of('layout'), routing, gap, pad: of('pad', 16), margin: of('margin', 16), aspect: of('aspect', 1.6), fold: of('fold', 0), columns: of('columns', 0) };
    }
    _model() {
        const s = this.options.direction ? { ...this.spec, direction: this.options.direction } : this.spec;
        let m;
        if (s.type === 'sequence') m = sequenceModel(s); else if (SCALELESS.has(s.type)) m = timelineModel(s);
        else m = modelOf({ ...s, edges: s.edges.map((e) => ({ ...e, of: e })) });
        for (const p of s.problems || []) m.odd(p.what, p.remedy, p.severity);
        return m;
    }
    /** Lays everything out; `prev` is where things were, to stay near. */
    _solve(prev) {
        const o = this._settings(), m = this._model(), base = solve(m, { ...o, prev });
        // Pins are in the layout's own px, which may have moved as a whole.
        if (prev && this.pins.size && base.boxes) this.pins = new Map(shifted(this.pins, m, drift(prev, base.boxes, this.pins)));
        this._stand(o, m, base, finish(m, base, o, this.pins));
    }
    /** Stands as another diagram's `laid()` says; what was put somewhere here since that one was begun stays there. */
    _take(l) {
        const m = Object.assign(new Model(l.model.type), l.model), pins = new Map(l.pins), late = new Map([...this.pins].filter(([id, [x, y]]) => { const p = l.from.get(id); return !p || p[0] !== x || p[1] !== y; }));
        let { scene } = l;
        if (late.size && l.base.boxes) {
            for (const [id, at] of shifted(late, m, drift(middles(this.scene), l.base.boxes, new Map([...pins, ...late])))) pins.set(id, at);
            scene = finish(m, l.base, l.o, pins);
        }
        this.spec = l.spec; this.pins = pins; this.theme = l.o.theme; this.options = { ...this.options, ...l.options };
        this._stand(l.o, m, l.base, scene);
    }
    _stand(o, m, base, scene) {
        this.o = o; this.model = m; this.base = base; this.scene = scene;
        this.movable = !base.scene;
        this._flag();
        const has = (id) => scene.nodes.some((n) => n.id === id) || scene.edges.some((e) => e.id === id) || scene.groups.some((g) => g.id === id);
        this.chosen = new Set([...this.chosen].filter(has));
        this.focused = null;
    }
    _flag() { for (const n of this.scene.nodes) if (this.pins.has(n.id)) n.pinned = true; }
    /** Takes a changed spec, or goes back to the one before if it cannot be laid out. */
    _change(spec, { fresh = false, laid = null } = {}) {
        const was = this.scene, old = this.spec, pins = this.pins;
        this.spec = spec;
        if (fresh) this.pins = new Map();
        try { if (laid) this._take(laid); else this._solve(fresh || this.base.scene ? null : middles(was)); } catch (e) { this.spec = old; this.pins = pins; throw e; }
        if (this.view) this.view.show(this.scene, was);
        this.emit('change', { type: 'layout' });
        return this;
    }

    get width() { return this.scene.width; }
    get height() { return this.scene.height; }

    // --- on the page -----------------------------------------------------------------------------------

    /** The element to put in the page, made when first asked for. */
    get element() { this.view ||= new View(this, this.options); return this.view.element; }
    /** Puts it into an element; `fill` (unless said otherwise) takes the host's size and pans and zooms in it. */
    mount(host, options = {}) {
        if (!this.view) this.options = { fill: true, ...this.options, ...options };
        host.append(this.element);
        this.view.resize();
        return this;
    }
    /** A promise of all being on the page, which with the option `slice` takes several frames. */
    get drawn() { return this.view ? this.view.drawn : Promise.resolve(); }
    destroy() { if (this.view) this.view.destroy(); this.view = null; this.listeners.clear(); }
    /** Shows everything, or the nodes and groups with these ids. */
    fit(ids = null) { if (this.view) this.view.fit(ids && [ids].flat().map(String)); return this; }
    zoom(by) { if (this.view) this.view.zoom(by); return this; }

    on(name, fn) { if (!this.listeners.has(name)) this.listeners.set(name, new Set()); this.listeners.get(name).add(fn); return () => this.listeners.get(name)?.delete(fn); }
    emit(name, value) { for (const fn of [...(this.listeners.get(name) || [])]) fn(value, this); }

    /** Marks nodes, edges or groups as chosen. */
    select(ids) {
        const next = new Set([ids ?? []].flat().flatMap((i) => (i instanceof Set ? [...i] : [i])).map(String)), same = next.size === this.chosen.size && [...next].every((i) => this.chosen.has(i));
        this.chosen = next;
        if (this.view) this.view.mark();
        if (!same) this.emit('select', [...next]);
        return this;
    }
    /** Dims all but these nodes, their edges and what those lead to; null shows everything alike. */
    focus(ids) {
        if (ids == null) this.focused = null;
        else {
            const own = new Set([ids].flat().map(String)), all = new Set(own), { model: m } = this, round = (id) => { for (const g of this._chain(id)) all.add(g); };
            for (const e of m.edges) if (own.has(e.from) || own.has(e.to) || own.has(e.id)) { all.add(e.id); all.add(e.from); all.add(e.to); }
            for (const id of [...all]) round(id);
            this.focused = all;
        }
        if (this.view) this.view.mark();
        return this;
    }

    // --- changes -------------------------------------------------------------------------------------------

    /** Text or a spec with things in it draws those instead, what was there before staying near its place; other fields (theme, direction, title...) change alone. What `laid()` gave of another diagram takes the place of this one as it is. */
    set(spec) {
        if (spec.laid === true) return this._change(spec.spec, { laid: spec });
        const other = typeof spec === 'object' && spec.type && spec.type !== this.spec.type;
        if (typeof spec === 'string' || other || CONTENT.some((k) => spec[k])) {
            const keep = Object.fromEntries(Object.entries(this.spec).filter(([k]) => !CONTENT.includes(k))), next = regular(typeof spec === 'string' || other ? spec : { ...keep, ...spec });
            return this._change(next, { fresh: next.type !== this.spec.type });
        }
        // A look or a setting: an option given before gives way to it.
        for (const k of Object.keys(spec)) if (k in this.options) delete this.options[k];
        return this._change({ ...this.spec, ...spec }, { fresh: ['direction', 'layout'].some((k) => k in spec) });
    }
    /** Adds `{ nodes, edges, groups }`, or the steps, tasks, events or spans of a chart. */
    add(more) {
        const s = { ...this.spec };
        for (const k of ['steps', 'tasks', 'events', 'spans', 'periods', 'participants']) if (more[k]) s[k] = [...(typeof s[k] === 'string' ? s[k].split('\n').filter((l) => l.trim()) : s[k] || []), ...(typeof more[k] === 'string' ? more[k].split('\n').filter((l) => l.trim()) : more[k])];
        if (!SCALELESS.has(s.type)) {
            s.nodes = s.nodes.concat(entries(more.nodes)); s.edges = s.edges.concat(joins(more.edges)); s.groups = (s.groups || []).concat(entries(more.groups));
            if (more.lanes) s.lanes = (s.lanes || []).concat(entries(more.lanes));
        }
        return this._change(s);
    }
    /** Takes away nodes with their edges, edges by id, and groups (what is in them stays). */
    remove(ids) {
        if (SCALELESS.has(this.spec.type)) throw new Error(`diagram: take things out of a ${this.spec.type} with set()`);
        const m = this.model, gone = new Set([ids].flat().map(String)), s = { ...this.spec }, keep = (v) => !gone.has(idOf(v));
        const edges = new Set(m.edges.filter((e) => gone.has(e.id) || gone.has(e.from) || gone.has(e.to)).map((e) => e.of));
        // A node that only its edges named goes on standing when they are gone.
        const named = new Set(s.nodes.map(idOf)), left = [...m.nodes.values()].filter((n) => !named.has(n.id) && !gone.has(n.id) && !n.said && n.group == null && m.edges.some((e) => edges.has(e.of) && (e.from === n.id || e.to === n.id)) && !m.edges.some((e) => !edges.has(e.of) && (e.from === n.id || e.to === n.id)));
        s.edges = s.edges.filter((e) => !edges.has(e));
        s.nodes = s.nodes.filter(keep).map((n) => (typeof n === 'object' && gone.has(String(n.group)) ? { ...n, group: m.groups.get(String(n.group))?.parent ?? null } : n)).concat(left.map((n) => n.id));
        const loose = [], thin = (g) => { if (typeof g !== 'object') return g; const q = { ...g }; for (const k of ['nodes', 'children', 'groups']) if (q[k]) { const list = []; for (const v of entries(q[k])) if (keep(v)) list.push(v && (v.nodes || v.children || v.groups) ? thin(v) : v); else if (typeof v === 'object') list.push(...entries(v.nodes), ...entries(v.children), ...entries(v.groups)); q[k] = list; } if (q.parent != null && gone.has(String(q.parent))) q.parent = m.groups.get(String(q.parent))?.parent ?? null; return q; };
        s.groups = (s.groups || []).filter((g) => { if (keep(g)) return true; loose.push(...entries(g.nodes), ...entries(g.children).filter((c) => !(c.nodes || c.children))); return false; }).map(thin);
        s.nodes.push(...loose.filter(keep));
        if (s.lanes) s.lanes = s.lanes.map((l) => (l.nodes ? { ...l, nodes: entries(l.nodes).filter(keep) } : l));
        if (s.same) s.same = s.same.map((l) => l.filter((id) => !gone.has(String(id)))).filter((l) => l.length > 1);
        return this._change(s);
    }
    /** Changes what a node, group or edge has: `update('db', { tone: 'red' })`. */
    update(id, change) {
        id = String(id);
        if (SCALELESS.has(this.spec.type)) throw new Error(`diagram: change a ${this.spec.type} with set()`);
        const m = this.model, s = { ...this.spec }, edge = m.edges.find((e) => e.id === id), look = (v) => (typeof v === 'object' ? { ...v, ...change } : { id: v, ...change });
        if (!edge && !m.nodes.has(id) && !m.groups.has(id)) throw new Error(`diagram: nothing here is called "${id}"`);
        if (edge && !m.nodes.has(id)) { s.edges = s.edges.map((e) => (e === edge.of ? { ...e, ...change } : e)); return this._change(s); }
        let found = false;
        const inside = (v) => { if (idOf(v) === id) { found = true; return look(v); } if (typeof v !== 'object') return v; const q = { ...v }; for (const k of ['nodes', 'children', 'groups']) if (q[k]) q[k] = entries(q[k]).map(inside); return q; };
        s.nodes = s.nodes.map(inside); s.groups = (s.groups || []).map(inside);
        if (s.lanes) s.lanes = s.lanes.map((l) => (l.nodes ? { ...l, nodes: entries(l.nodes).map((v) => (idOf(v) === id ? ((found = true), look(v)) : v)) } : l));
        // Named by an edge only until now.
        if (!found) s.nodes.push({ id, ...change });
        return this._change(s);
    }
    /** Lays out from the beginning: what was moved by hand goes back. */
    relayout() { return this._change(this.spec, { fresh: true }); }

    /** Puts nodes at `[x, y]` of their middles in the layout's own px; what the view does when one is dragged. */
    pin(pins, before = null) {
        const was = this.scene;
        for (const [id, at] of pins) this.pins.set(id, at);
        this.scene = finish(this.model, this.base, this.o, this.pins);
        this._flag();
        if (before) before(this.scene);
        if (this.view) this.view.show(this.scene, was, { still: true });
        return this;
    }
    /** Moves nodes by px: `move('a', 40, 0)`; the edges find new ways. */
    move(ids, dx, dy) {
        if (!this.movable) throw new Error(`diagram: nothing can be moved in a ${this.spec.type}`);
        const at = middles(this.scene);
        return this.pin(new Map(this.within([ids].flat().map(String)).map((id) => { const [x, y] = at.get(id); return [id, [x + dx, y + dy]]; })));
    }
    /** The nodes among these ids and in the groups among them. */
    within(ids) { const all = new Set(ids); return this.scene.nodes.filter((n) => all.has(n.id) || this._chain(n.id).some((g) => all.has(g))).map((n) => n.id); }
    _chain(id) { const m = this.model; return m.nodes.has(id) || m.groups.has(id) ? m.chain(id) : []; }

    // --- from one thread to another --------------------------------------------------------------------------

    /** The whole diagram, laid out, as plain data for one `postMessage`: `diagram(it)` or `set(it)` on the other side has it without laying it out. */
    laid() { const { spec, options, o, model, base, scene, pins, from } = this; return { laid: true, spec, options, o, model: { ...model }, base, scene, pins, from }; }
    /** Where things are and what was put there by hand: the option `near` of a diagram that is to stay close to this one. */
    standing() { return { at: middles(this.scene), pins: this.pins }; }

    // --- out -------------------------------------------------------------------------------------------------

    /** Where a node or group is: `{ x, y, w, h }`, or null. */
    box(id) { const b = [...this.scene.nodes, ...this.scene.groups].find((n) => n.id === String(id)); return b ? { x: b.x, y: b.y, w: b.w, h: b.h } : null; }

    /** The faults a reader would find, worst first; see check.js. `width` is how wide it will be shown. */
    check({ width = 0 } = {}) { return check(this.scene, this.theme, { problems: this.model.problems, width, type: this.spec.type, chain: (id) => this._chain(id) }); }

    /** The whole as an SVG file's text. */
    svg({ transparent = this.options.transparent, scale = 1 } = {}) { return toSVG(this.scene, this.theme, { ground: transparent ? null : this.theme.bg, title: this.model.title || '', desc: this.said(), scale }); }
    /** As pixels: `{ width, height, pixels }`, RGBA. */
    pixels({ scale = 2, transparent } = {}) {
        const p = bro.image.decodeOriented(new TextEncoder().encode(this.svg({ scale, transparent })));
        if (!p.width) throw new Error(`diagram: the picture could not be drawn: ${p.error || 'no reason given'}`);
        return p;
    }
    /** The bytes of a PNG file, of no more than 8000 px either way: a larger diagram gets a smaller scale. */
    png({ scale = 2, ...options } = {}) { const p = this.pixels({ ...options, scale: Math.min(scale, 8000 / Math.max(this.width, this.height)) }); return bro.image.encodePng(p.pixels, p.width, p.height, 4); }
    /** Writes a .svg or .png file; `scale` is a PNG's px for each of the diagram's. */
    save(path, options = {}) {
        const kind = String(path).split('.').pop().toLowerCase();
        if (kind === 'svg') require('fs').writeFileSync(path, this.svg(options));
        else if (kind === 'png') require('fs').writeFileSync(path, this.png(options)); else throw new Error(`diagram: save as .svg or .png, not .${kind}`);
        return this;
    }

    /** The diagram in a sentence, for those who cannot see it. */
    said() {
        const s = this.scene, names = s.nodes.map((n) => n.n.label).filter(Boolean).map((l) => l.replace(/\s+/g, ' ')), what = { flow: 'Flow chart', state: 'State chart', entity: 'Entities', lanes: 'Lanes', sequence: 'Sequence', timeline: 'Timeline', gantt: 'Tasks', tree: 'Tree', mindmap: 'Mind map' }[this.spec.type] || 'Diagram';
        return `${what}${this.model.title ? ` "${this.model.title}"` : ''}: ${names.slice(0, 12).join(', ')}${names.length > 12 ? ` and ${names.length - 12} more` : ''}${s.edges.length ? `; ${s.edges.length} connection${s.edges.length > 1 ? 's' : ''}` : ''}.`;
    }
    /** Everything drawn and where it is, as text for an agent to read. */
    describe() {
        const s = this.scene, at = (b) => `${Math.round(b.x)},${Math.round(b.y)} ${Math.round(b.w)}x${Math.round(b.h)}`, flat = (t) => JSON.stringify(String(t));
        return [`${this.spec.type}, ${s.width} by ${s.height} px, ${s.nodes.length} nodes, ${s.edges.length} edges${s.groups.length ? `, ${s.groups.length} groups` : ''}`,
            ...s.groups.map((g) => `group ${g.id} ${flat(g.g.label)} at ${at(g)}`), ...s.nodes.map((n) => `node ${n.id} ${flat(n.n.label)} ${n.shape} at ${at(n)}${n.pinned ? ' moved by hand' : ''}`),
            ...s.edges.map((e) => `edge ${e.from} -> ${e.to}${e.e.label ? ` ${flat(e.e.label)}` : ''}${e.curve ? '' : ` through ${e.pts.map(([x, y]) => `${Math.round(x)},${Math.round(y)}`).join(' ')}`}`),
            ...(this.model.legend || []).map((l) => `legend ${l.fill ? `${l.fill} box` : [l.tone, l.line, l.width > 2 ? 'thick' : ''].filter(Boolean).join(' ') || 'line'}: ${l.label}`)].join('\n');
    }
}
