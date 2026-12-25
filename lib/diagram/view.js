// lib/diagram/view.js — a diagram on the page: pan, zoom, choose, drag, and a
// new layout that moves there from the old one.
//
// The wheel zooms about the pointer (at its own size only once it has focus, or
// with Ctrl, so that the page still scrolls); dragging the ground pans, dragging a
// node or a group's title moves it and its edges find new ways. A click chooses, with
// Shift one more; Escape lets go, + and - zoom, 0 shows everything, arrows go to the next node.

import { alongPoly, clamp, flatten, inPolygon, inside, lengthOf, pathData, toSegment } from "./geometry.js";
import { attributes, partsOf } from "./render.js";
import { outlineOf, roundBox } from "./shapes.js";
import { FONT } from "./text.js";
import { middles } from "./layout.js";

/** Of a frame in which parts are put in slices so many ms are theirs; what the page then does with them comes on top. */
const SLICE_MS = 3;

const NS = 'http://www.w3.org/2000/svg';
const make = (tag, at = {}) => { const e = document.createElementNS(NS, tag); for (const k in at) if (at[k] != null) e.setAttribute(k, at[k]); return e; };
const median = (v) => { v.sort((a, b) => a - b); return v.length ? (v[(v.length - 1) >> 1] + v[v.length >> 1]) / 2 : 0; };

export class View {
    /**
     * `fill` takes the size of what it is put in and keeps everything in sight, a small diagram up to `largest` times its size; without it
     * the element is as large as the diagram. With `slice` no more than so many parts are put on the page in one frame; `drawn` is then a promise of all.
     */
    constructor(d, { fill = false, drag = true, animate = 260, largest = 1.5, slice = 0 } = {}) {
        this.d = d; this.fill = fill; this.largest = largest; this.canDrag = drag; this.animate = animate; this.slice = slice; this.parts = new Map(); this.job = null; this.drawn = Promise.resolve(); this.k = 1; this.tx = 0; this.ty = 0; this.w = 0; this.h = 0; this.free = false; this.hovered = null; this.moving = null; this.dimmed = null;
        const el = this.element = document.createElement('div');
        el.className = 'diagram'; el.tabIndex = 0; el.setAttribute('role', 'group');
        el.style.cssText = `position:relative;overflow:hidden;user-select:none;touch-action:none;${fill ? 'width:100%;height:100%;' : 'display:inline-block;'}`;
        this.svg = make('svg', { xmlns: NS, 'font-family': FONT }); this.svg.style.cssText = 'display:block;';
        this.root = make('g'); this.over = make('g'); this.svg.append(this.root, this.over);
        el.append(this.svg);
        el.addEventListener('pointerdown', (e) => this.down(e)); el.addEventListener('pointermove', (e) => this.move(e));
        el.addEventListener('pointerup', (e) => this.up(e)); el.addEventListener('pointercancel', () => this.drop());
        el.addEventListener('pointerleave', () => { if (!this.held) this.hover(null); });
        el.addEventListener('dblclick', (e) => { const h = this.at(...this.spot(e)); if (h) d.emit('open', h); else this.fit(); });
        el.addEventListener('wheel', (e) => this.wheel(e), { passive: false });
        el.addEventListener('keydown', (e) => this.key(e));
        if (fill) { this.seen = new ResizeObserver(() => this.resize()); this.seen.observe(el); }
        this.show(d.scene, null);
    }
    destroy() { if (this.seen) this.seen.disconnect(); cancelAnimationFrame(this.frame); const { job } = this; this.job = null; if (job) { cancelAnimationFrame(job.frame); job.tell(); } this.element.remove(); }

    // --- drawing ---------------------------------------------------------------------------------

    /** Shows a scene; `was` is the one before, to move there from. */
    show(scene, was, { still = false } = {}) {
        // What is still being put here or moving ends first, or it would put things where they no longer belong.
        this.settle();
        const job = this.job = { scene, was, parts: partsOf(scene, this.d.theme), next: new Map(), last: null, shift: this.animate && was && !still ? this.shiftOf(was, scene) : null, moves: [], fresh: [], frame: 0, tell: () => {} };
        // Nobody sees the frames of a hidden page, and there may be none.
        if (!this.slice || still || document.hidden) { this.finish(); return; }
        this.drawn = new Promise((r) => { job.tell = r; });
        const step = () => {
            if (this.job !== job) return;
            const end = Date.now() + SLICE_MS;
            // The last frame has the ending to itself.
            for (let i = 0; i < this.slice; i++) { if (!this.lay(job)) { if (i) break; this.finish(); return; } if (Date.now() >= end) break; }
            job.frame = requestAnimationFrame(step);
        };
        job.frame = requestAnimationFrame(step);
    }
    /** Puts the next part of a job into the drawing; false when there is none left. */
    lay(job) {
        const { value: p, done } = job.parts.next(), t = job.shift;
        if (done) return false;
        let q = this.parts.get(p.key);
        const fade = () => { if (this.job === job && job.frame) q.g.setAttribute('opacity', 0); job.fresh.push(q); };
        if (!q) { q = { g: make('g', attributes(p)), body: null, x: p.x, y: p.y }; if (t && p.kind !== 'mark') fade(); }
        if (q.body !== p.body) { q.g.innerHTML = p.body; if (t && q.body !== null && (p.kind === 'edge' || p.kind === 'label')) fade(); q.body = p.body; }
        if (q.x !== p.x || q.y !== p.y) {
            // From where it was on the page, seen from what stays.
            if (t && p.kind !== 'mark') job.moves.push({ q, x: q.x + t[0], y: q.y + t[1], to: p }); else this.put(q, p.x, p.y);
        }
        const after = job.last ? job.last.nextSibling : this.root.firstChild;
        if (after !== q.g) this.root.insertBefore(q.g, after);
        job.last = q.g; job.next.set(p.key, q);
        return true;
    }
    /** Puts what is left of a job at once and ends it. */
    finish() {
        const { job } = this;
        if (!job) return;
        cancelAnimationFrame(job.frame);
        while (this.lay(job));
        this.job = null;
        for (const [key, q] of this.parts) if (!job.next.has(key)) q.g.remove();
        this.parts = job.next;
        const ground = this.d.options.transparent ? '' : this.d.theme.bg;
        this.svg.style.background = ground;
        this.element.setAttribute('aria-label', this.d.said());
        this.place(job.scene, job.was);
        this.run(job.moves, job.fresh);
        this.mark();
        job.tell();
    }
    put(q, x, y) { q.x = x; q.y = y; q.g.setAttribute('transform', `translate(${x} ${y})`); }

    /** How far what is in both scenes moved, by the middle one. */
    shiftOf(a, b) { const at = new Map(a.nodes.map((n) => [n.id, n])), both = b.nodes.filter((n) => at.has(n.id)), of = (k, s) => median(both.map((n) => n[k] + n[s] / 2 - at.get(n.id)[k] - at.get(n.id)[s] / 2)); return both.length ? [of('x', 'w'), of('y', 'h')] : [0, 0]; }

    place(scene, was) {
        if (!this.fill) {
            this.w = scene.width; this.h = scene.height;
            if (!this.moving) { this.element.style.width = this.w + 'px'; this.element.style.height = this.h + 'px'; this.svg.setAttribute('width', this.w); this.svg.setAttribute('height', this.h); }
            this.look();
            return;
        }
        if (!this.w) { this.resize(); return; }
        if (this.moving) { this.look(); return; }
        const [dx, dy] = was ? this.shiftOf(was, scene) : [0, 0], tx = this.tx - dx * this.k, ty = this.ty - dy * this.k;
        const sees = tx >= -1 && ty >= -1 && tx + scene.width * this.k <= this.w + 1 && ty + scene.height * this.k <= this.h + 1;
        if (was && (this.free || sees)) { this.tx = tx; this.ty = ty; this.look(); } else this.fit();
    }
    look() { this.root.setAttribute('transform', `translate(${this.tx} ${this.ty}) scale(${this.k})`); this.over.setAttribute('transform', `translate(${this.tx} ${this.ty}) scale(${this.k})`); }
    resize() {
        const w = this.element.clientWidth, h = this.element.clientHeight;
        if (!this.fill || w < 2 || h < 2 || (w === this.w && h === this.h)) return;
        this.w = w; this.h = h;
        this.svg.setAttribute('width', w); this.svg.setAttribute('height', h);
        if (!this.free) this.fit();
    }

    run(moves, fresh) {
        cancelAnimationFrame(this.frame);
        if (this.ending) this.ending();
        if (!moves.length && !fresh.length) return;
        const begin = performance.now(), set = (t) => { const s = 1 - (1 - t) ** 3; for (const { q, x, y, to } of moves) this.put(q, x + (to.x - x) * s, y + (to.y - y) * s); const o = t < 1 ? String(clamp(t * 1.6 - 0.6, 0, 1)) : null; for (const q of fresh) if (o === null) q.g.removeAttribute('opacity'); else q.g.setAttribute('opacity', o); };
        this.ending = () => { this.ending = null; set(1); if (this.dimmed) this.mark(); };
        const step = () => { const t = (performance.now() - begin) / this.animate; if (t >= 1) { if (this.ending) this.ending(); return; } set(t); this.frame = requestAnimationFrame(step); };
        set(0);
        this.frame = requestAnimationFrame(step);
    }
    /** Ends at once what is being put here in slices, and a movement. */
    settle() { this.finish(); cancelAnimationFrame(this.frame); if (this.ending) this.ending(); }

    /** What is chosen and pointed at, drawn over the rest; what `focus` leaves out is dimmed. */
    mark() {
        const { d } = this, s = d.scene, accent = d.theme.accent;
        let out = '';
        const ring = (b, r, w) => { out += `<path d="${roundBox(b.x - 3, b.y - 3, b.w + 6, b.h + 6, r)}" fill="none" stroke="${accent}" stroke-width="${w}"></path>`; }, trace = (e, w, o) => { out += `<path d="${pathData(e, e.round)}" fill="none" stroke="${accent}" stroke-width="${w}" opacity="${o}"></path>`; };
        const h = this.hovered;
        for (const n of s.nodes) if (d.chosen.has(n.id)) ring(n, 8, 2); else if (h && h.kind === 'node' && h.id === n.id) ring(n, 8, 1);
        for (const g of s.groups) if (d.chosen.has(g.id)) ring(g, 11, 2);
        for (const e of s.edges) if (e.pts.length > 1) { if (d.chosen.has(e.id)) trace(e, 4, 0.55); else if (h && h.kind === 'edge' && h.id === e.id) trace(e, 4, 0.3); }
        this.over.innerHTML = out;
        const f = d.focused;
        if (f || this.dimmed) for (const [key, q] of this.parts) {
            const lit = !f || key.startsWith('mark') || f.has(key.slice(key.indexOf(':') + 1));
            if (lit) q.g.removeAttribute('opacity'); else q.g.setAttribute('opacity', '0.18');
        }
        this.dimmed = f;
    }

    // --- where the pointer is ------------------------------------------------------------------------

    /** An event's place in the scene. */
    spot(e) { const r = this.svg.getBoundingClientRect(); return [(e.clientX - r.left - this.tx) / this.k, (e.clientY - r.top - this.ty) / this.k]; }
    /** What is at a place in the scene: `{ kind, id, data }` or null. */
    at(x, y) {
        const s = this.d.scene, near = 6 / this.k;
        for (let i = s.nodes.length - 1; i >= 0; i--) { const n = s.nodes[i]; if (inside(n, x, y) && inPolygon(outlineOf(n), x, y)) return { kind: 'node', id: n.id, data: n.n }; }
        for (const e of s.edges) if (e.labels.some((l) => inside(l, x, y))) return { kind: 'edge', id: e.id, data: e.e };
        let best = null, least = near;
        for (const e of s.edges) { const p = flatten(e); for (let i = 1; i < p.length; i++) { const d = toSegment([x, y], p[i - 1], p[i]); if (d < least) { least = d; best = e; } } }
        if (best) return { kind: 'edge', id: best.id, data: best.e };
        for (let i = s.groups.length - 1; i >= 0; i--) { const g = s.groups[i]; if (inside(g, x, y)) return { kind: 'group', id: g.id, data: g.g, title: !!g.title && y < g.title.y + g.title.h + 4 }; }
        return null;
    }
    hover(h) {
        const was = this.hovered;
        if ((was && was.id) === (h && h.id) && (was && was.kind) === (h && h.kind)) return;
        this.hovered = h;
        this.element.style.cursor = h && h.kind === 'node' && this.canDrag && this.d.movable ? 'grab' : h ? 'pointer' : 'default';
        this.mark();
        this.d.emit('hover', h);
    }

    down(e) {
        if (e.button > 1) return;
        this.element.focus({ preventScroll: true });
        this.settle();
        const [x, y] = this.spot(e), hit = e.button ? null : this.at(x, y), take = hit && this.canDrag && this.d.movable && (hit.kind === 'node' || (hit.kind === 'group' && hit.title));
        this.held = { x: e.clientX, y: e.clientY, tx: this.tx, ty: this.ty, hit, take, moved: false, shift: e.shiftKey };
        if (this.element.setPointerCapture && e.pointerId != null) this.element.setPointerCapture(e.pointerId);
    }
    move(e) {
        const p = this.held;
        if (!p) { this.hover(this.at(...this.spot(e))); return; }
        const dx = e.clientX - p.x, dy = e.clientY - p.y;
        if (!p.moved && Math.hypot(dx, dy) < 4) return;
        if (!p.moved) {
            p.moved = true;
            if (p.take) {
                // One of several chosen takes the others along.
                const { d } = this, s = d.scene, ids = d.chosen.has(p.hit.id) ? [...d.chosen] : [p.hit.id];
                p.ids = d.within(ids); p.from = middles(s); p.origin = s.moved; this.moving = p;
            }
        }
        this.element.style.cursor = 'grabbing';
        if (p.take) {
            p.at = [dx / this.k, dy / this.k];
            if (!this.due) this.due = requestAnimationFrame(() => { this.due = 0; this.carry(); });
        } else if (this.fill) { this.free = true; this.tx = p.tx + dx; this.ty = p.ty + dy; this.look(); this.d.emit('view', { k: this.k, x: this.tx, y: this.ty }); }
    }
    /** Puts what is dragged where the pointer has it. */
    carry() {
        const p = this.moving;
        if (!p || !p.at) return;
        const pins = new Map(p.ids.map((id) => { const [x, y] = p.from.get(id); return [id, [x + p.at[0], y + p.at[1]]]; }));
        // The page stays under the pointer though the diagram's own corner moves.
        this.d.pin(pins, (s) => { this.tx = p.tx - (s.moved[0] - p.origin[0]) * this.k; this.ty = p.ty - (s.moved[1] - p.origin[1]) * this.k; });
        p.at = null;
    }
    up(e) {
        const p = this.held;
        if (!p) return;
        if (p.moved && p.take) { this.carry(); this.drop(); this.d.emit('move', { ids: p.ids }); return; }
        this.held = null;
        this.element.style.cursor = 'default';
        if (p.moved) return;
        const id = p.hit && p.hit.id, now = new Set(p.shift ? this.d.chosen : []);
        if (id != null) { if (p.shift && now.has(id)) now.delete(id); else now.add(id); }
        this.d.select(now);
        this.d.emit('click', p.hit ? { ...p.hit, x: this.spot(e)[0], y: this.spot(e)[1] } : null);
    }
    drop() {
        const was = this.moving;
        this.held = null; this.moving = null;
        this.element.style.cursor = 'default';
        if (was && !this.fill) { this.tx = 0; this.ty = 0; this.place(this.d.scene, null); } else if (was) this.free = true;
    }

    // --- zoom -----------------------------------------------------------------------------------------

    /** Zooms by `by` about a place in px of the element. */
    zoom(by, x = this.w / 2, y = this.h / 2) {
        const k = clamp(this.k * by, 0.05, 8), r = k / this.k;
        this.tx = x - (x - this.tx) * r; this.ty = y - (y - this.ty) * r; this.k = k; this.free = true;
        this.look();
        this.d.emit('view', { k, x: this.tx, y: this.ty });
    }
    /** Shows everything, or only what has these ids; what does not fill the height stands a little above its middle, where the eye has the middle. */
    fit(ids = null) {
        const s = this.d.scene, all = ids && [...s.nodes, ...s.groups].filter((b) => ids.includes(b.id));
        let x = 0, y = 0, w = s.width, h = s.height;
        if (all && all.length) { x = Math.min(...all.map((b) => b.x)) - 40; y = Math.min(...all.map((b) => b.y)) - 40; w = Math.max(...all.map((b) => b.x + b.w)) + 40 - x; h = Math.max(...all.map((b) => b.y + b.h)) + 40 - y; }
        if (!this.fill && !ids) { this.k = 1; this.tx = 0; this.ty = 0; } else if (this.w && w && h) { this.k = clamp(Math.min(this.w / w, this.h / h), 0.05, this.largest); this.tx = (this.w - w * this.k) / 2 - x * this.k; this.ty = (this.h - h * this.k) * 0.42 - y * this.k; }
        this.free = !!(all && all.length);
        this.look();
    }
    wheel(e) {
        if (!this.fill && !e.ctrlKey && document.activeElement !== this.element) return;
        const r = this.svg.getBoundingClientRect();
        this.zoom(Math.exp(-clamp(e.deltaY / 240, -1, 1) * 0.45), e.clientX - r.left, e.clientY - r.top);
        e.preventDefault();
    }

    key(e) {
        const { d } = this, dir = { ArrowRight: [1, 0], ArrowLeft: [-1, 0], ArrowDown: [0, 1], ArrowUp: [0, -1] }[e.key];
        if (e.key === 'Escape') { d.focus(null); d.select([]); }
        else if (e.key === '+' || e.key === '=') this.zoom(1.25);
        else if (e.key === '-') this.zoom(0.8);
        else if (e.key === '0') this.fit();
        else if (dir) {
            const s = d.scene, now = s.nodes.find((n) => d.chosen.has(n.id));
            let best = null, least = Infinity;
            for (const n of s.nodes) {
                if (n === now) continue;
                const dx = n.x + n.w / 2 - (now ? now.x + now.w / 2 : 0), dy = n.y + n.h / 2 - (now ? now.y + now.h / 2 : 0), on = dx * dir[0] + dy * dir[1], off = Math.abs(dx * dir[1]) + Math.abs(dy * dir[0]);
                if (now && on <= 1) continue;
                const c = now ? on + 2.2 * off : dx + dy;
                if (c < least) { least = c; best = n; }
            }
            if (best) d.select([best.id]);
        } else return;
        e.preventDefault();
    }

    /** Where along an edge a part of its length is, for what an app draws on it: [x, y] in px of the element. */
    onEdge(id, t = 0.5) {
        const e = this.d.scene.edges.find((q) => q.id === id);
        if (!e) return null;
        const p = flatten(e), [x, y] = alongPoly(p, lengthOf(p) * t);
        return [x * this.k + this.tx, y * this.k + this.ty];
    }
}
