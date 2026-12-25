// stage.js — the slide in the middle: what is picked, moved, made larger and
// turned with the mouse, and written in. The slide is drawn once at 1280 by 720
// and scaled; handles, guides and what is said of a fault are over it, at the
// size of the window.

import { $, asButton, clear, h, trackDrag } from '/lib/kit/dom.js';
import { codeEditor } from '/lib/code/index.js';
import { H, W, boundsOf, boxOf, color, drawItem, drawSlide, dropItems, isDark, isEmpty, isTable, placed, stepsOf, textOf, words, wordsOn } from '/lib/deck/index.js';
import { gridAt, listAt, proseEditor } from '/lib/prose/index.js';
import { faultMenu } from './faults.js';

const PAD = 26, NEAR = 6, LEAST = 12;
const GRIPS = [[-1, -1], [0, -1], [1, -1], [1, 0], [1, 1], [0, 1], [-1, 1], [-1, 0]];
const rad = (deg) => (deg || 0) * Math.PI / 180;
const turned = (x, y, a) => [x * Math.cos(a) - y * Math.sin(a), x * Math.sin(a) + y * Math.cos(a)];
/** An item moved by dx, dy; both ends of a line go. */
const moved = (i, dx, dy) => ({ x: Math.round(i.x + dx), y: Math.round(i.y + dy), ...(i.kind === 'line' ? { x2: Math.round(i.x2 + dx), y2: Math.round(i.y2 + dy) } : {}) });

export class Stage {
    constructor(app) {
        this.app = app;
        this.host = $('#stage');
        this.view = $('#view');
        this.over = $('#over');
        this.el = null;
        this.editing = null;
        this.edits = 0;
        this.fit();
        this.host.addEventListener('mousedown', (e) => this.down(e));
        this.host.addEventListener('dblclick', (e) => this.twice(e));
        this.host.addEventListener('contextmenu', (e) => {
            if (this.inEditor(e.target)) return;
            e.preventDefault();
            const at = this.hit(...this.point(e));
            if (at && !app.picked.includes(at.id)) app.pick([at.id]);
            app.context.arrangeMenu(e.clientX, e.clientY);
        });
    }

    focus() { this.host.focus({ preventScroll: true }); }

    /** As large as the window lets the slide be. */
    fit() {
        const w = this.host.clientWidth, high = this.host.clientHeight, k = Math.max(0.05, Math.min((w - 2 * PAD) / W, (high - 2 * PAD) / H));
        Object.assign(this, { k, left: Math.round((w - W * k) / 2), top: Math.round((high - H * k) / 2) });
        Object.assign(this.view.style, { left: `${this.left}px`, top: `${this.top}px`, width: `${W * k}px`, height: `${H * k}px` });
        if (this.el) this.el.style.transform = `scale(${k})`;
        if (this.editing?.box) this.placeCode();
        if (this.el) this.drawOver();
    }

    update() {
        const { app } = this;
        this.endEdit();
        this.fit();
        this.el = drawSlide(app.deck, app.slide, { number: app.layout ? null : app.index + 1, hints: true });
        this.el.style.transform = `scale(${this.k})`;
        clear(this.view).append(this.el);
        this.drawOver();
    }

    /**
     * Where on the slide there is room for something `w` by `high`: the box for it,
     * made smaller (to a half at most) where that keeps it off all else; null when the slide is too full.
     */
    room(w, high) {
        const { app, k } = this, from = this.el.getBoundingClientRect(), gap = 28;
        const taken = app.slide.items.map((i) => this.placedOf(i.id)).filter((i) => !isEmpty(i)).flatMap((i) => {
            const words = i.kind === 'text' && !i.look?.fill ? wordsOn(this.itemEl(i.id)) : null;
            if (!words) return [boxOf(i)];
            if (!words.length) return [];
            const x = Math.min(...words.map((r) => r.left)), y = Math.min(...words.map((r) => r.top));
            return [{ x: (x - from.left) / k, y: (y - from.top) / k, w: (Math.max(...words.map((r) => r.right)) - x) / k, h: (Math.max(...words.map((r) => r.bottom)) - y) / k }];
        });
        const edge = { l: 80, t: 60, r: W - 80, b: H - 60 }, inside = (v, a, b) => v >= a && v < b;
        const starts = (axis, size, a, b) => [a, ...taken.map((o) => o[axis] + o[size] + gap).filter((v) => inside(v, a, b))];
        const ends = (axis, a, b) => [b, ...taken.map((o) => o[axis] - gap).filter((v) => inside(v, a, b))];
        let best = null;
        for (const l of starts('x', 'w', edge.l, edge.r)) for (const r of ends('x', edge.l, edge.r)) {
            if (r <= l) continue;
            for (const t of starts('y', 'h', edge.t, edge.b)) for (const b of ends('y', edge.t, edge.b)) {
                const size = Math.min(1, (r - l) / w, (b - t) / high);
                if (size < 0.5 || taken.some((o) => o.x < r && o.x + o.w > l && o.y < b && o.y + o.h > t)) continue;
                const off = Math.hypot((l + r - W) / 2, (t + b - H) / 2), score = size - off / 5000;
                if (!best || score > best.score) best = { score, x: (l + r - w * size) / 2, y: (t + b - high * size) / 2, w: w * size, h: high * size };
            }
        }
        return best && { x: Math.round(best.x), y: Math.round(best.y), w: Math.round(best.w), h: Math.round(best.h) };
    }

    itemEl(id) { return [...this.el.children].find((c) => c.dataset.id === id) || null; }
    placedOf(id) { const { deck, slide } = this.app, i = slide.items.find((x) => x.id === id); return i ? placed(deck, slide, i) : null; }

    // ── Where things are ──

    /** A mouse event's place on the slide. */
    point(e) {
        const r = this.host.getBoundingClientRect();
        return [(e.clientX - r.left - this.left) / this.k, (e.clientY - r.top - this.top) / this.k];
    }

    /** The rectangle of a box of the slide in the window. */
    rectOf(b) {
        const r = this.host.getBoundingClientRect(), left = r.left + this.left + b.x * this.k, top = r.top + this.top + b.y * this.k;
        return { left, top, right: left + b.w * this.k, bottom: top + b.h * this.k, width: b.w * this.k, height: b.h * this.k };
    }

    /** The item at a point, the one in front first. */
    hit(x, y) {
        const { deck, slide } = this.app, reach = 5 / this.k;
        for (const given of [...slide.items].reverse()) {
            const i = placed(deck, slide, given);
            if (i.kind === 'line') {
                const dx = i.x2 - i.x, dy = i.y2 - i.y, t = Math.max(0, Math.min(1, ((x - i.x) * dx + (y - i.y) * dy) / (dx * dx + dy * dy || 1)));
                if (Math.hypot(i.x + t * dx - x, i.y + t * dy - y) <= reach + (i.width || 3) / 2) return i;
                continue;
            }
            const [u, v] = turned(x - i.x - i.w / 2, y - i.y - i.h / 2, -rad(i.rotate));
            if (Math.abs(u) <= i.w / 2 + 2 && Math.abs(v) <= i.h / 2 + 2) return i;
        }
        return null;
    }

    // ── The mouse ──

    inEditor(el) { return !!this.editing && (this.editing.el.contains(el) || !!this.editing.box?.contains(el)); }

    /** In the box of the text that is written in, but beside its words: the caret goes to the nearest of them. */
    beside(e) {
        const { ed } = this.editing;
        if (!ed || ed.host.contains(e.target)) return;
        e.preventDefault();
        const r = ed.host.getBoundingClientRect(), into = (v, a, b) => Math.min(Math.max(v, a + 1), b - 1);
        ed.caretAt(into(e.clientX, r.left, r.right), into(e.clientY, r.top, r.bottom));
    }

    down(e) {
        if (e.button !== 0 || e.target.closest('.chip')) return;
        if (this.inEditor(e.target)) return void this.beside(e);
        const { app } = this;
        // The editor of a text lets go of the focus by itself.
        e.preventDefault();
        const grip = e.target.closest('.grip'), [x, y] = this.point(e);
        this.endEdit();
        app.context.close();
        this.focus();
        if (grip) return void (grip.dataset.turn ? this.turn() : grip.dataset.end ? this.dragEnd(grip.dataset.end, x, y) : this.resize(Number(grip.dataset.x), Number(grip.dataset.y), x, y));
        const at = this.hit(x, y), more = e.shiftKey || e.ctrlKey || e.metaKey;
        if (!at) return void this.empty(e, x, y, more);
        if (more) return void app.pick(app.picked.includes(at.id) ? app.picked.filter((i) => i !== at.id) : [...app.picked, at.id]);
        const again = app.picked.length === 1 && app.picked[0] === at.id;
        if (!app.picked.includes(at.id)) app.pick([at.id]);
        this.drag(x, y, again || isEmpty(at) ? at : null);
    }

    /** A click beside all items: the layout's place for a picture asks what goes there, else a band is drawn. */
    empty(e, x, y, more) {
        const { app } = this, was = more ? app.picked : [];
        const spot = !app.layout && app.deck.layouts[app.slide.layout]?.items.find((s) => s.kind === 'object' && !app.slide.items.some((i) => i.role === s.role) && x >= s.x && x <= s.x + s.w && y >= s.y && y <= s.y + s.h);
        if (spot) {
            app.pick([]);
            return void app.context.objectMenu(e.clientX, e.clientY);
        }
        app.pick(was);
        const band = h('div.band'), { k, left, top } = this;
        trackDrag((m) => {
            const [u, v] = this.point(m), b = { x: Math.min(x, u), y: Math.min(y, v), w: Math.abs(u - x), h: Math.abs(v - y) };
            this.over.append(band);
            Object.assign(band.style, { left: `${left + b.x * k}px`, top: `${top + b.y * k}px`, width: `${b.w * k}px`, height: `${b.h * k}px` });
            this.band = b;
        }, () => {
            const { band: b } = this;
            this.band = null;
            band.remove();
            if (!b || b.w + b.h < 6) return;
            const inside = app.slide.items.filter((i) => { const o = boundsOf(this.placedOf(i.id)); return o.x >= b.x && o.y >= b.y && o.x + o.w <= b.x + b.w && o.y + o.h <= b.y + b.h; }).map((i) => i.id);
            app.pick([...new Set([...was, ...inside])]);
        });
    }

    /** Move what is picked. A click that moves nothing writes in `clicked`: what was picked already, or a text with nothing in it. */
    drag(x, y, clicked) {
        const { app } = this, items = app.items, all = this.around(items);
        let to = null;
        trackDrag((e) => {
            const [u, v] = this.point(e);
            let dx = u - x, dy = v - y;
            if (!to && Math.hypot(dx, dy) * this.k < 4) return;
            if (e.shiftKey) (Math.abs(dx) > Math.abs(dy) ? dy = 0 : dx = 0);
            const lines = e.altKey ? null : this.snap(items, all, dx, dy, [0, 0.5, 1], [0, 0.5, 1]);
            if (lines) [dx, dy] = [dx + lines.dx, dy + lines.dy];
            to = items.map((i) => ({ ...i, ...moved(i, dx, dy) }));
            this.preview(to, lines);
        }, () => {
            if (to) this.commit(to);
            else if (clicked) this.edit(clicked.id, false);
        });
    }

    /** The box around items. */
    around(items) {
        const boxes = items.map(boundsOf), x = Math.min(...boxes.map((b) => b.x)), y = Math.min(...boxes.map((b) => b.y));
        return { x, y, w: Math.max(...boxes.map((b) => b.x + b.w)) - x, h: Math.max(...boxes.map((b) => b.y + b.h)) - y };
    }

    /** What to add to dx, dy so that an edge or the middle of the box `b` is in line with something, and the lines to show. */
    snap(items, b, dx, dy, atX, atY) {
        const { app } = this, mine = new Set(items.map((i) => i.id)), xs = [0, 80, W / 2, W - 80, W], ys = [0, H / 2, H];
        for (const i of app.slide.items) {
            const p = placed(app.deck, app.slide, i);
            if (mine.has(i.id) || isEmpty(p)) continue;
            const o = boundsOf(p);
            xs.push(o.x, o.x + o.w / 2, o.x + o.w);
            ys.push(o.y, o.y + o.h / 2, o.y + o.h);
        }
        const best = (list, from, size, by, parts) => {
            let found = null;
            for (const p of parts) {
                for (const line of list) {
                    const d = line - (from + p * size + by);
                    if (Math.abs(d) * this.k <= NEAR && (!found || Math.abs(d) < Math.abs(found.d))) found = { d, line };
                }
            }
            return found;
        };
        const x = best(xs, b.x, b.w, dx, atX), y = best(ys, b.y, b.h, dy, atY);
        return { dx: x?.d || 0, dy: y?.d || 0, x: x?.line ?? null, y: y?.line ?? null };
    }

    resize(hx, hy, x, y) {
        const { item } = this.app;
        if (!item) return;
        const a = rad(item.rotate), ratio = item.w / item.h, corner = hx && hy;
        let to = null;
        trackDrag((e) => {
            const [u, v] = this.point(e), lines = a || e.altKey ? null : this.snap([item], item, u - x, v - y, hx < 0 ? [0] : hx > 0 ? [1] : [], hy < 0 ? [0] : hy > 0 ? [1] : []);
            const [dx, dy] = turned(u - x + (lines?.dx || 0), v - y + (lines?.dy || 0), -a);
            let w = Math.max(LEAST, item.w + hx * dx), high = Math.max(LEAST, item.h + hy * dy);
            // A picture keeps its shape by its corners, other things with Shift.
            const keeps = corner && (item.kind === 'image') !== e.shiftKey;
            if (keeps) (w / high > ratio ? high = w / ratio : w = high * ratio);
            const [mx, my] = turned(hx * (w - item.w) / 2, hy * (high - item.h) / 2, a), cx = item.x + item.w / 2 + mx, cy = item.y + item.h / 2 + my;
            to = [{ ...item, x: Math.round(cx - w / 2), y: Math.round(cy - high / 2), w: Math.round(w), h: Math.round(high) }];
            this.preview(to, keeps ? null : lines);
        }, () => { if (to) this.commit(to); });
    }

    dragEnd(end, x, y) {
        const { item } = this.app, [kx, ky] = end === 'a' ? ['x', 'y'] : ['x2', 'y2'], other = end === 'a' ? [item.x2, item.y2] : [item.x, item.y];
        let to = null;
        trackDrag((e) => {
            const [u, v] = this.point(e);
            let px = item[kx] + u - x, py = item[ky] + v - y, lines = null;
            if (e.shiftKey) {
                const a = Math.round(Math.atan2(py - other[1], px - other[0]) / (Math.PI / 12)) * Math.PI / 12, d = Math.hypot(px - other[0], py - other[1]);
                [px, py] = [other[0] + d * Math.cos(a), other[1] + d * Math.sin(a)];
            } else if (!e.altKey) {
                lines = this.snap([item], { x: px, y: py, w: 0, h: 0 }, 0, 0, [0], [0]);
                [px, py] = [px + lines.dx, py + lines.dy];
            }
            to = [{ ...item, [kx]: Math.round(px), [ky]: Math.round(py) }];
            this.preview(to, lines);
        }, () => { if (to) this.commit(to); });
    }

    turn() {
        const { item } = this.app, cx = item.x + item.w / 2, cy = item.y + item.h / 2;
        let to = null;
        trackDrag((e) => {
            const [u, v] = this.point(e), deg = Math.atan2(v - cy, u - cx) * 180 / Math.PI - 90, steps = Math.round(deg / 15) * 15;
            const rotate = ((e.shiftKey || Math.abs(deg - steps) < 2.5 ? steps : Math.round(deg)) % 360 + 360) % 360;
            to = [{ ...item, rotate: rotate || undefined }];
            this.preview(to, null);
        }, () => { if (to) this.commit(to); });
    }

    /** Show items as they would be, while the mouse is down. The deck is changed when it is let go. */
    preview(items, lines) {
        const { deck } = this.app;
        this.app.context.hide();
        for (const i of items) {
            const el = this.itemEl(i.id), b = boxOf(i);
            if (!el) continue;
            // These take long to draw; they are when the mouse is let go.
            if (i.kind === 'figure' || i.kind === 'diagram') Object.assign(el.style, { left: `${b.x}px`, top: `${b.y}px`, width: `${b.w}px`, height: `${b.h}px`, transform: i.rotate ? `rotate(${i.rotate}deg)` : '' });
            else el.replaceWith(drawItem(deck, i, { hints: true }));
        }
        this.drawOver(items, lines);
    }

    commit(items) {
        const by = new Map(items.map((i) => [i.id, i]));
        this.app.set((i) => { const { x, y, w, h: high, x2, y2, rotate } = by.get(i.id); return i.kind === 'line' ? { x, y, x2, y2 } : { x, y, w, h: high, rotate }; }, null, false, [...by.keys()]);
    }

    /** Move what is picked by the arrow keys. */
    nudge(dx, dy) {
        const { app } = this, by = new Map(app.items.map((i) => [i.id, i]));
        if (by.size) app.set((i) => { const p = by.get(i.id); return { ...moved(p, dx, dy), ...(p.kind === 'line' ? {} : { w: p.w, h: p.h }) }; }, `nudge ${[...by.keys()]}`);
    }

    // ── What is over the slide ──

    /** Frames and handles of what is picked, clicks that bring something, faults. `items` are those being dragged. */
    drawOver(items = null, lines = null) {
        const { app, over, k, left, top } = this, code = this.editing?.box, shown = items || app.items, one = shown.length === 1 && !this.editing ? shown[0] : null;
        // Code that is written in stays where it is: taken off the page it would lose the focus.
        for (const el of [...over.children]) if (el !== code) el.remove();
        const at = (el, x, y) => { el.style.left = `${left + x * k}px`; el.style.top = `${top + y * k}px`; over.append(el); return el; };
        for (const i of shown) {
            if (i.kind === 'line') continue;
            const el = at(h('div.pick', { class: this.editing ? 'edit' : '' }), i.x, i.y);
            Object.assign(el.style, { width: `${i.w * k}px`, height: `${i.h * k}px`, transform: i.rotate ? `rotate(${i.rotate}deg)` : '' });
        }
        if (one?.kind === 'line') {
            at(h('i.grip', { dataset: { end: 'a' }, style: 'cursor: move' }), one.x, one.y);
            at(h('i.grip', { dataset: { end: 'b' }, style: 'cursor: move' }), one.x2, one.y2);
        } else if (one) {
            const a = rad(one.rotate), cx = one.x + one.w / 2, cy = one.y + one.h / 2, cursors = ['ns', 'nesw', 'ew', 'nwse'];
            for (const [gx, gy] of GRIPS) {
                const [u, v] = turned(gx * one.w / 2, gy * one.h / 2, a), way = Math.round((Math.atan2(gx * one.w, -gy * one.h) + a) / (Math.PI / 4));
                at(h('i.grip', { dataset: { x: gx, y: gy }, style: `cursor: ${cursors[((way % 4) + 4) % 4]}-resize` }), cx + u, cy + v);
            }
            const [u, v] = turned(0, one.h / 2 + 24 / k, a);
            at(h('i.grip.turn', { dataset: { turn: '1' }, title: 'Turn (Shift: by 15 degrees)' }), cx + u, cy + v);
        }
        if (lines?.x != null) Object.assign(at(h('div.guide'), lines.x, 0).style, { width: '1px', height: `${H * k}px` });
        if (lines?.y != null) Object.assign(at(h('div.guide'), 0, lines.y).style, { height: '1px', width: `${W * k}px` });
        if (!items) {
            this.drawSteps(at);
            this.drawFaults(at);
        }
    }

    drawSteps(at) {
        const seen = new Map();
        stepsOf(this.app.slide).forEach((list, n) => { for (const { id } of list) seen.set(id, [...(seen.get(id) || []), n + 1]); });
        for (const [id, list] of seen) {
            const b = boundsOf(this.placedOf(id)), [first] = list, last = list[list.length - 1];
            at(h('div.step', { title: `Comes with click ${first}${last > first ? ` to ${last}` : ''}` }, last > first ? `${first}-${last}` : first), b.x, b.y).style.transform = 'translate(-50%, -50%)';
        }
    }

    /** What is wrong, at the lower left of the thing it is about: a dot, and in words when that is picked or pointed at. */
    drawFaults(at) {
        const { app } = this, faults = app.layout ? [] : app.faults.get(app.slide) || [], rows = new Map();
        for (const f of faults) {
            const item = f.id && this.placedOf(f.id);
            if (!item) continue;
            const b = boundsOf(item), n = rows.get(f.id) || 0, open = app.picked.length === 1 && app.picked[0] === f.id;
            rows.set(f.id, n + 1);
            const x = Math.max(0, Math.min(W - 20, b.x)), y = Math.max(0, Math.min(H - 10, b.y + b.h));
            const el = at(asButton(h('div.chip', { class: open ? 'open' : '', dataset: { fault: f.fault, of: f.id }, title: open ? '' : f.what, onclick: () => faultMenu(app, f, el) }, h('i.dot', { class: f.severity }), h('span.what', null, f.what)), { name: f.what }), x, y);
            el.style.marginTop = `${3 + n * (open ? 21 : 0)}px`;
            if (!open) el.style.marginLeft = `${n * 13}px`;
        }
        $('#says').textContent = faults.filter((f) => !f.id).map((f) => f.what).join('. ');
    }

    // ── Writing ──

    twice(e) {
        if (this.inEditor(e.target) || e.target.closest('.grip, .chip')) return;
        const at = this.hit(...this.point(e));
        if (at) this.edit(at.id);
        else if (!this.app.layout) {
            const [x, y] = this.point(e);
            this.write(x, y);
        }
    }

    /** A new text at a place, to be written in at once. */
    write(x, y) {
        const id = this.app.insert('text', { doc: words(), look: { size: 20 }, ...(x === undefined ? {} : { x: Math.round(x), y: Math.round(y - 20) }) }, 420, 48);
        this.edit(id);
    }

    /** Writes in what is picked, which the words typed replace; with nothing picked in the first text that is empty. */
    type() {
        const { app } = this, item = app.picked.length ? app.item : app.slide.items.map((i) => this.placedOf(i.id)).find(isEmpty);
        if (item?.kind === 'text' || item?.kind === 'shape') this.edit(item.id);
    }

    /** From a text that is written in to the next one; not where Tab is for a list or a table. */
    nextText(by) {
        const { ed, id } = this.editing || {}, { items } = this.app.slide;
        if (!ed || !ed.host.contains(document.activeElement) || listAt(ed.doc, ed.selection.head) || gridAt(ed.doc, ed.selection.head)) return false;
        for (let i = items.findIndex((o) => o.id === id) + by; items[i]; i += by) {
            if (items[i].kind !== 'text') continue;
            this.edit(items[i].id);
            return true;
        }
        return false;
    }

    /** Change what an item says. `all` false is a click on a picked one, which only texts take. */
    edit(id, all = true) {
        const item = this.placedOf(id), { app } = this;
        if (!item || (app.layout && item.role)) return;
        if (!app.picked.includes(id) || app.picked.length > 1) app.pick([id]);
        if (item.kind === 'text' || (item.kind === 'shape' && (all || item.doc))) this.editText(item);
        else if (all && item.kind === 'code') this.editCode(item);
        else if (all && (item.kind === 'figure' || item.kind === 'diagram')) app.context.source(item);
        else if (all && item.kind === 'image') app.context.describe();
    }

    editText(item) {
        this.endEdit();
        const { app } = this, { id } = item, doc = item.doc || words();
        const el = drawItem(app.deck, { ...item, doc }, { hints: true }), hold = el.querySelector('.hold');
        this.itemEl(id).replaceWith(el);
        hold.querySelector('.still').remove();
        const group = `text ${id} ${++this.edits}`, ed = proseEditor(hold, { json: doc, hint: item.hint || 'Text', label: item.hint || 'Text on the slide', rules: true });
        this.editing = { id, el, ed, group };
        // A table's box goes with its rows.
        const tall = () => {
            const table = isTable({ doc: ed.session.json() }) && hold.querySelector('table'), now = this.placedOf(id);
            return table && table.offsetHeight + 2 > now.h ? { h: Math.min(table.offsetHeight + 2, H - now.y) } : {};
        };
        ed.on('change', () => app.set({ doc: ed.session.json(), ...tall() }, group, true, [id]));
        ed.on('select', () => app.context.update());
        ed.focus();
        if (isTable(item)) ed.session.select(ed.session.lines()[0].pos);
        else ed.run('selectAll');
        this.drawOver();
        app.context.update();
    }

    editCode(item) {
        this.endEdit();
        const { app } = this, { id } = item, soft = app.deck.master.colors.soft, box = h('div.code-edit'), group = `code ${id} ${++this.edits}`;
        this.editing = { id, el: this.itemEl(id), box, item, group };
        this.over.append(box);
        this.placeCode();
        const ed = this.editing.code = codeEditor(box, {
            value: item.text || '', language: item.language || 'text', theme: isDark(color(app.deck, soft)) ? 'dark' : 'light', fontSize: (item.look?.size || 16) * 4 / 3 * this.k, lineHeight: 1.45,
            minimap: false, lineNumbers: false, gutter: false, folding: false, highlightLine: false, scrollBeyond: false, indentGuides: false, label: 'Code on the slide',
        });
        ed.on('change', () => app.set({ text: ed.value }, group, true, [id]));
        ed.focus();
        this.drawOver();
        app.context.update();
    }

    placeCode() {
        const { box, item } = this.editing, { k, left, top } = this;
        Object.assign(box.style, { left: `${left + item.x * k}px`, top: `${top + item.y * k}px`, width: `${item.w * k}px`, height: `${item.h * k}px` });
        this.editing.code?.setOptions({ fontSize: (item.look?.size || 16) * 4 / 3 * k });
    }

    /** Done writing. A text with nothing in it goes, but for one the layout has a place for. */
    endEdit() {
        const { editing, app } = this;
        if (!editing) return;
        this.editing = null;
        editing.ed?.destroy();
        editing.code?.dispose();
        editing.box?.remove();
        const item = this.placedOf(editing.id);
        if (item && !textOf(item).trim() && item.kind === 'text' && isEmpty(item) && !item.role) app.changeSlide((s) => dropItems(s, [editing.id]), editing.group);
        else if (item?.kind === 'shape' && item.doc && !textOf(item).trim()) app.set({ doc: undefined }, editing.group, false, [editing.id]);
        else app.refresh();
    }
}
