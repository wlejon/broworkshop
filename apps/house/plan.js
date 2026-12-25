// apps/house/plan.js: one floor drawn as on its sheet, in the pane's own size: walls, doors, windows and
// furniture are pulled where they stand, and what is wrong is marked where it is.

import { clear, h, trackDrag } from '/lib/kit/dom.js';
import { localPoint } from '/lib/kit/viewport3d.js';
import { alongWall, between, drawPlan, pullOpening, pullWall, Sheet, stands, thicknessOf, USES, View } from '/lib/building/index.js';
import { add, boxOf, dist, dot, inside, left, sub, within } from '/lib/building/plane.js';
import { placeOf } from '/lib/building/furnish.js';
import { footprint } from '/lib/building/walls.js';

const PX = 3.3;                 // pixels to a millimetre of paper: the smallest letters are then 11.5 px high
const ACCENT = '#1f6feb', BAD = '#c8372d', f2 = (v) => v.toFixed(2);
const KINDS = { 'door': 'Door', 'front door': 'Front door', 'sliding door': 'Sliding door', 'opening': 'Opening', 'garage door': 'Garage door', 'french': 'Garden door', 'window': 'Window' };
const PIECES = { kitchen: 'Kitchen units', tub: 'Bath tub', coats: 'Coats', drawers: 'Chest of drawers' };
const called = (kind) => PIECES[kind] || kind[0].toUpperCase() + kind.slice(1);

export class PlanView {
    /** `hooks`: commit(building, said), change(act, said), mend(fault), stand(room), note(text). */
    constructor(root, hooks) {
        Object.assign(this, { root, hooks, building: null, faults: [], floor: 0, options: { dims: true, furniture: true }, picked: null, over: null, pulling: null, open: null, eye: null });
        this.canvas = h('canvas.paper'); this.top = h('canvas.top'); this.marks = h('div.marks'); this.card = h('div.card', { hidden: true });
        root.append(this.canvas, this.top, this.marks, this.card);
        root.tabIndex = 0;
        this.top.addEventListener('mousedown', (e) => this.down(e));
        this.top.addEventListener('mousemove', (e) => { if (!this.pulling && !e.buttons) this.hover(this.pick(this.metres(...localPoint(this.top, e)))); });
        this.top.addEventListener('mouseleave', () => { if (!this.pulling) this.hover(null); });
        this.top.addEventListener('dblclick', (e) => { const r = this.roomAt(this.metres(...localPoint(this.top, e))); if (r) this.hooks.stand(r); });
        root.addEventListener('keydown', (e) => this.key(e));
        new ResizeObserver(() => { if (this.building && !this.pulling) this.draw(); }).observe(root);
    }

    /** Shows a building with its findings, on the floor it was on. */
    show(building, faults = []) {
        this.building = building;
        this.faults = faults;
        this.open = null;
        if (building) this.floor = Math.min(this.floor, building.storeys.length - 1);
        if (this.picked && !(building && building.find(this.picked.id))) this.picked = null;
        this.draw();
    }
    turnTo(floor) { this.floor = floor; this.picked = this.open = null; this.draw(); }

    // ---- Drawing ----

    draw(building = this.building) {
        const w = this.root.clientWidth, H = this.root.clientHeight, k = devicePixelRatio || 1;
        if (!w || !H) return;
        for (const c of [this.canvas, this.top]) if (c.width !== Math.round(w * k) || c.height !== Math.round(H * k)) { c.width = Math.round(w * k); c.height = Math.round(H * k); }
        const c = this.canvas.getContext('2d');
        c.setTransform(1, 0, 0, 1, 0, 0);
        c.fillStyle = '#ffffff';
        c.fillRect(0, 0, this.canvas.width, this.canvas.height);
        const plan = building && building.plan(this.floor);
        if (!plan || !plan.outline) { this.view = null; clear(this.marks); this.card.hidden = true; return; }
        const paper = [w / PX, H / PX], sheet = new Sheet({ paper }), { size, middle } = boxOf(plan.outline), m = this.options.dims ? 37 : 14;
        // While something is pulled the paper lies still.
        if (!this.pulling || !this.view) this.lie = { middle, scale: Math.max(20, 1000 * Math.max(size[0] / Math.max(20, paper[0] - 2 * m), size[1] / Math.max(20, paper[1] - 2 * m))) };
        sheet.scale = this.lie.scale;
        const s = 1000 / sheet.scale;
        this.view = new View(sheet, [paper[0] / 2 - this.lie.middle[0] * s, paper[1] / 2 + this.lie.middle[1] * s]);
        this.shown = building;
        drawPlan(this.view, building, this.floor, this.options);
        sheet.north([11, 14], building.site.north, 6);
        sheet.paint(c, PX * k);
        this.mark();
        this.drawTop();
    }
    metres(x, y) { const { view } = this; return view ? [(x / PX - view.origin[0]) / view.k, (view.origin[1] - y / PX) / view.k] : [NaN, NaN]; }
    pixels(p) { return this.view.at(p).map((v) => v * PX); }

    // What the hand is on, what is picked and where the eye of the other pane stands.
    drawTop() {
        const c = this.top.getContext('2d'), k = devicePixelRatio || 1;
        c.setTransform(k, 0, 0, k, 0, 0);
        c.clearRect(0, 0, this.top.width / k, this.top.height / k);
        if (!this.view) return;
        const ring = (points, fill, stroke, width) => { c.beginPath(); points.forEach((p, i) => { const q = this.pixels(p); if (i) c.lineTo(...q); else c.moveTo(...q); }); c.closePath(); if (fill) { c.fillStyle = fill; c.fill(); } if (stroke) { c.strokeStyle = stroke; c.lineWidth = width; c.stroke(); } };
        const show = (what, strong) => { for (const r of this.ringsOf(what)) ring(r, strong ? 'rgba(31,111,235,0.2)' : 'rgba(31,111,235,0.09)', ACCENT, strong ? 1.6 : 1); };
        if (this.over && (!this.picked || this.over.id !== this.picked.id)) show(this.over, false);
        if (this.picked) show(this.picked, true);
        if (this.open) for (const r of this.ringsOf(this.whereOf(this.open).what)) ring(r, 'rgba(200,55,45,0.12)', BAD, 1.4);
        const { eye } = this;
        if (eye && eye.floor === this.floor) {
            const p = this.pixels(eye.at), a = Math.atan2(-eye.way[1], eye.way[0]), half = eye.wide / 2 * Math.PI / 180;
            c.beginPath(); c.moveTo(...p); c.arc(p[0], p[1], 46, a - half, a + half); c.closePath(); c.fillStyle = 'rgba(214,137,16,0.28)'; c.fill();
            c.beginPath(); c.arc(p[0], p[1], 5, 0, 7); c.fillStyle = '#d68910'; c.fill(); c.strokeStyle = '#fff'; c.lineWidth = 1.5; c.stroke();
        }
        if (this.pulling && this.pulling.tag) {
            const { at, text, bad } = this.pulling.tag, [x, y] = this.pixels(at);
            c.font = '600 13px system-ui, "Segoe UI", sans-serif';
            const wide = c.measureText(text).width + 16, X = Math.max(4, Math.min(this.root.clientWidth - wide - 4, x + 14)), Y = Math.max(4, y - 34);
            c.fillStyle = bad ? BAD : ACCENT; c.fillRect(X, Y, wide, 24); c.fillStyle = '#fff'; c.textAlign = 'left'; c.textBaseline = 'middle'; c.fillText(text, X + 8, Y + 12.5);
        }
    }
    /** Where the eye in space stands: { at, way, wide, floor }, or null. */
    setEye(eye) { this.eye = eye; if (this.building && !this.pulling) this.drawTop(); }

    ringsOf(what) {
        const b = this.shown || this.building, f = what && b.find(what.id);
        if (!f || f.index !== this.floor) return [];
        const plan = b.plan(f.index);
        if (f.kind === 'wall') return plan.net.edges.filter((e) => e.wall.id === f.item.id).map((e) => footprint(e));
        if (f.kind === 'opening') { const o = plan.openings.find((p) => p.id === f.item.id); return o ? [this.around(o)] : []; }
        if (f.kind === 'furniture') return [placeOf(f.item)];
        if (f.kind === 'room') { const r = plan.rooms.find((p) => p.id === f.item.id); return r ? [r.ring] : []; }
        if (f.kind === 'stair') { const s = plan.stairs.find((p) => p.id === f.item.id); return s ? s.rings : []; }
        return [];
    }
    around(o) { const e = o.edge, at = (s, off) => add(add(e.wall.a, e.dir, s), e.normal, off), k = e.half + 0.04; return [at(o.s0, -k), at(o.s1, -k), at(o.s1, k), at(o.s0, k)]; }

    // ---- What is under the hand ----

    roomAt(p) { const plan = this.building && this.view && this.building.plan(this.floor); return plan ? plan.rooms.find((r) => within(p, r.ring, r.holes)) || null : null; }
    /** The nearest thing to a place: an opening, a wall, a piece of furniture, a room: { kind, id }, or null. */
    pick(p) {
        if (!this.building || !this.view) return null;
        const plan = this.building.plan(this.floor), reach = 5 / PX / this.view.k;
        const near = (e, more) => { const [s, off] = alongWall(e.wall, p); return { s, off: Math.max(0, Math.abs(off) - e.half), in: s > e.s0 - more && s < e.s1 + more }; };
        for (const o of plan.openings) { const n = near(o.edge, 0); if (n.off < reach && n.s > o.s0 && n.s < o.s1) return { kind: 'opening', id: o.id }; }
        let best = null;
        for (const e of plan.net.edges) { const n = near(e, 0); if (n.in && n.off < reach && (!best || n.off < best.off)) best = { off: n.off, kind: 'wall', id: e.wall.id, edge: e }; }
        if (best) return { kind: 'wall', id: best.id, normal: best.edge.normal };
        if (this.options.furniture) { const f = plan.storey.furniture.find((q) => inside(p, placeOf(q))); if (f) return { kind: 'furniture', id: f.id }; }
        const s = plan.stairs.find((q) => q.rings.some((r) => inside(p, r))), r = this.roomAt(p);
        return s ? { kind: 'stair', id: s.id } : r && r.id ? { kind: 'room', id: r.id } : null;
    }
    hover(what) {
        if ((what && what.id) === (this.over && this.over.id)) return;
        this.over = what;
        const n = what && what.normal;
        this.top.style.cursor = !what || what.kind === 'room' || what.kind === 'stair' ? 'default' : what.kind === 'wall' ? (Math.abs(n[0]) > Math.abs(n[1]) ? 'ew-resize' : 'ns-resize') : 'grab';
        this.hooks.note(what ? this.words(what) : '');
        this.drawTop();
    }
    words(what) {
        const f = this.building.find(what.id);
        if (!f) return '';
        if (f.kind === 'wall') return `${this.building.wallTypes[f.item.type].name}, ${Math.round(thicknessOf(this.building.wallTypes[f.item.type]) * 100)} cm: drag it, the rooms follow`;
        if (f.kind === 'opening') return `${KINDS[f.item.kind]}, ${f2(f.item.width)} × ${f2(f.item.height)} m: drag it along its wall`;
        if (f.kind === 'furniture') return `${called(f.item.kind)}: drag it, R turns it`;
        if (f.kind === 'room') return `${f.item.name}: double click stands in it`;
        return 'Stair';
    }

    // ---- Pulling ----

    down(e) {
        if (e.button !== 0 || !this.building) return;
        e.preventDefault();
        this.root.focus();
        const from = this.metres(...localPoint(this.top, e)), what = this.pick(from), start = [e.clientX, e.clientY];
        this.picked = what;
        this.open = null;
        this.mark();
        this.drawTop();
        if (!what || what.kind === 'room' || what.kind === 'stair') return;
        const act = this.puller(what, from);
        let moved = false;
        const cancel = (k) => { if (k.key === 'Escape') { k.preventDefault(); k.stopPropagation(); stop(); done(null); } };
        const done = (result) => { window.removeEventListener('keydown', cancel, true); this.pulling = null; this.shown = this.building; if (result && result.building !== this.building) this.hooks.commit(result.building, result.said); else this.draw(); };
        window.addEventListener('keydown', cancel, true);
        const stop = trackDrag((m) => {
            if (!moved && Math.hypot(m.clientX - start[0], m.clientY - start[1]) < 3) return;
            if (!moved) { moved = true; this.pulling = { what }; this.card.hidden = true; }
            const to = this.metres(...localPoint(this.top, m)), r = act(to);
            this.last = r;
            this.pulling.tag = { at: to, text: r.text, bad: r.bad };
            this.draw(r.building);
        }, () => { const { last } = this; this.last = null; done(moved ? last : null); });
    }
    // What following the hand does to a thing: from a place to { building, text, bad, said }.
    puller(what, from) {
        const b = this.building, { item, wall } = b.need(what.id);
        if (what.kind === 'wall') {
            const pull = pullWall(b, item.id), n = left([(item.b[0] - item.a[0]) / dist(item.a, item.b), (item.b[1] - item.a[1]) / dist(item.a, item.b)]);
            return (to) => { const r = pull.to(dot(sub(to, from), n)), by = Math.abs(r.by); return { ...r, bad: !!r.stopped, text: r.stopped ? `${f2(by)} m: ${r.stopped}` : `${f2(by)} m${this.sizes(r.building)}`, said: `a wall is moved ${f2(by)} m` }; };
        }
        if (what.kind === 'opening') {
            const pull = pullOpening(b, item.id), [at] = alongWall(wall, from), l = dist(wall.a, wall.b);
            return (to) => { const r = pull.to(alongWall(wall, to)[0] - at), now = item.at + r.by; return { ...r, bad: !!r.stopped, text: r.stopped || `${f2(now - item.width / 2)} | ${f2(l - now - item.width / 2)} m`, said: `the ${KINDS[item.kind].toLowerCase()} is moved ${f2(Math.abs(r.by))} m` }; };
        }
        let last = { building: b, text: '' };
        return (to) => {
            const next = b.clone(), f = next.need(item.id).item, d = sub(to, from);
            f.at = [0, 1].map((k) => Math.round((item.at[k] + d[k]) * 20) / 20);
            this.settle(next, f);
            f.held = true;
            next.touch();
            const ok = stands(next, f.id);
            if (ok) last = { building: next, text: called(item.kind), said: `${called(item.kind).toLowerCase()} moved` };
            return ok ? last : { ...last, text: 'No room there', bad: true };
        };
    }
    // Close to a wall a piece stands against it.
    settle(b, f) {
        const room = b.plan(this.floor).rooms.find((r) => r.id === f.room);
        if (!room) return;
        const box = boxOf(placeOf(f));
        for (const { edge, left: on } of room.sides) {
            const n = on ? edge.normal : [-edge.normal[0], -edge.normal[1]], face = add(edge.wall.a, n, edge.half), corners = [box.lo, box.hi, [box.lo[0], box.hi[1]], [box.hi[0], box.lo[1]]], off = Math.min(...corners.map((p) => dot(sub(p, face), n))), s = dot(sub(f.at, edge.wall.a), edge.dir);
            if (Math.abs(off) < 0.22 && s > edge.s0 && s < edge.s1) f.at = add(f.at, n, 0.01 - off).map((v) => Math.round(v * 1000) / 1000);
        }
    }
    // The rooms whose size a pull changes, for the label by the hand.
    sizes(building) {
        const changed = building.plan(this.floor).rooms.map((r) => ({ r, old: this.building.plan(this.floor).rooms.find((o) => o.id === r.id) })).filter(({ r, old }) => old && Math.abs(old.area - r.area) > 0.02);
        return changed.length && changed.length < 4 ? `   ${changed.map(({ r }) => `${r.name} ${r.area.toFixed(1)}`).join(', ')} m²` : '';
    }

    /** Pulls something by [x, y] metres as the hand would, and commits it: for the keys and for agents. Gives how it went. */
    pull(id, by) {
        const f = this.building.need(id), at = [0, 0], r = this.puller({ kind: f.kind, id }, at)(by);
        if (r.building === this.building) return { moved: false, says: r.stopped || r.text };
        this.hooks.commit(r.building, r.said);
        return { moved: true, says: r.stopped ? `${r.said}; further it does not go: ${r.stopped}` : r.said };
    }
    key(e) {
        if (e.target !== this.root || !this.building) return;
        const step = e.shiftKey ? 0.25 : 0.05, way = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, step], ArrowDown: [0, -step] }[e.key], { picked } = this;
        if (e.key === 'Escape') { this.picked = this.open = null; this.mark(); this.drawTop(); return; }
        if (!picked || !this.building.find(picked.id)) return;
        if (way && ['wall', 'opening', 'furniture'].includes(picked.kind)) { e.preventDefault(); const r = this.pull(picked.id, way); if (!r.moved && r.says) this.hooks.note(r.says); } else if (e.key === 'Delete' && ['opening', 'furniture'].includes(picked.kind)) { e.preventDefault(); this.remove(picked); } else if (e.key.toLowerCase() === 'r' && !e.ctrlKey && picked.kind === 'furniture') { e.preventDefault(); this.turn(picked); }
    }
    remove(what) { const { item } = this.building.need(what.id); this.hooks.change((b) => { b.remove(what.id); }, what.kind === 'opening' ? `the ${KINDS[item.kind].toLowerCase()} is taken out` : `${called(item.kind).toLowerCase()} taken away`); }
    turn(what) {
        const b = this.building.clone(), f = b.need(what.id).item;
        f.angle = (f.angle + 90) % 360;
        f.held = true;
        this.settle(b, f);
        b.touch();
        if (stands(b, f.id)) this.hooks.commit(b, `${called(f.kind).toLowerCase()} turned`); else this.hooks.note('There is no room to turn it here');
    }

    // ---- Findings and what is picked, beside their places ----

    /** Where a finding is: { what, floor, at }, `at` null for one that is of the whole house. */
    whereOf(fault) {
        const b = this.building, f = fault.id && b.find(fault.id);
        if (!f) return { what: null, floor: null, at: null };
        const plan = b.plan(f.index), of = (list) => list.find((q) => q.id === f.item.id), what = { kind: f.kind, id: f.item.id };
        const at = f.kind === 'opening' ? of(plan.openings)?.middle : f.kind === 'room' ? (of(plan.rooms) ? [of(plan.rooms).box.lo[0] + 0.32, of(plan.rooms).box.hi[1] - 0.32] : f.item.at) : f.kind === 'stair' ? of(plan.stairs)?.foot : f.item.at;
        return { what, floor: f.index, at: at || null };
    }
    mark() {
        clear(this.marks);
        this.card.hidden = true;
        if (!this.building || !this.view || this.pulling) return;
        // One mark for a place, with all that is wrong there.
        const places = new Map();
        for (const f of this.faults) { const w = this.whereOf(f); if (!w.at || w.floor !== this.floor) continue; if (!places.has(f.id)) places.set(f.id, { at: w.at, list: [] }); places.get(f.id).list.push(f); }
        for (const { at, list } of places.values()) {
            const [x, y] = this.pixels(at), on = list.includes(this.open);
            this.marks.append(h('button.mark', { class: on ? 'on' : '', type: 'button', style: { left: `${x - 12}px`, top: `${y - 12}px` }, 'aria-label': list.map((f) => f.says).join(' '), title: list[0].says, onclick: () => this.tellFault(on ? null : list[0]) }, list.length > 1 ? String(list.length) : '!'));
            if (on) this.place(at, list.map((f) => this.faultCard(f)));
        }
        if (!this.open && this.picked) this.pickedCard();
    }
    /** Opens the card of a finding, on its floor. */
    tellFault(fault) {
        this.open = fault;
        this.picked = null;
        if (fault) { const w = this.whereOf(fault); if (w.floor !== null && w.floor !== this.floor) { this.floor = w.floor; this.hooks.floor(w.floor); this.draw(); return; } }
        this.mark();
        this.drawTop();
    }
    faultCard(f) { return h('div.fault', null, h('p', null, f.says), h('p.remedy', null, plainRemedy(f.remedy)), h('button.small', { type: 'button', onclick: () => this.hooks.mend(f) }, 'Mend it')); }
    place(at, children) {
        const { card, root } = this, [x, y] = this.pixels(at);
        clear(card).append(...children);
        card.hidden = false;
        const w = card.offsetWidth || 240, H = card.offsetHeight || 80, below = y + 20 + H < root.clientHeight;
        card.style.left = `${Math.max(6, Math.min(root.clientWidth - w - 6, x + 16))}px`;
        card.style.top = `${Math.max(6, below ? y + 16 : y - H - 16)}px`;
    }
    pickedCard() {
        const f = this.building.find(this.picked.id), plan = this.building.plan(this.floor);
        if (!f || f.index !== this.floor) return;
        const { change } = this.hooks, { item } = f, act = (text, fn, label) => h('button.small', { type: 'button', onclick: fn, 'aria-label': label || text }, text);
        const field = (name, value, take) => h('label.number', null, h('span', null, name), h('input', { type: 'number', step: '0.05', value: value.toFixed(2), onchange: (e) => { const v = Number(e.target.value); if (v > 0) take(v); }, onkeydown: (e) => e.stopPropagation() }));
        if (f.kind === 'opening') {
            const o = plan.openings.find((p) => p.id === item.id);
            if (!o) return;
            const name = KINDS[item.kind].toLowerCase(), row = [act('Delete', () => this.remove(this.picked))];
            if (item.hinge) row.unshift(act('Other side', () => change((b) => { b.set(item.id, { hinge: item.hinge === 'a' ? 'b' : 'a' }); }, `the ${name} hangs on its other side`)), ...(o.exterior ? [] : [act('Opens the other way', () => change((b) => { b.set(item.id, { side: item.side === 'left' ? 'right' : 'left' }); }, `the ${name} opens the other way`))]));
            this.place(o.middle, [h('b', null, KINDS[item.kind]), h('div.row', null, field('Width', item.width, (v) => change((b) => { b.set(item.id, { width: v }); }, `the ${name} is ${f2(v)} m wide`)), ...(o.glass && o.sill ? [field('Sill', item.sill, (v) => change((b) => { b.set(item.id, { sill: v }); }, `the sill is ${f2(v)} m high`))] : [])), h('div.row', null, ...row)]);
        } else if (f.kind === 'wall') {
            const e = plan.net.edges.filter((k) => k.wall === item).sort((p, q) => q.length - p.length)[0], types = Object.entries(this.building.wallTypes).filter(([, t]) => !!t.inner === !!this.building.wallTypes[item.type].inner);
            if (!e) return;
            this.place(add(item.a, e.dir, (e.s0 + e.s1) / 2), [h('select', { 'aria-label': 'What the wall is built of', onchange: (k) => { const type = k.target.value; change((b) => { b.set(item.id, { type }); }, `a wall is a ${this.building.wallTypes[type].name.toLowerCase()} now`); } }, ...types.map(([k, t]) => h('option', { value: k, selected: k === item.type }, `${t.name}, ${Math.round(thicknessOf(t) * 100)} cm`))), h('div.row', null, act('Window', () => this.put(item, e, 'window')), ...(e.exterior ? [act('Garden door', () => this.put(item, e, 'french'))] : [act('Door', () => this.put(item, e, 'door'))]))]);
        } else if (f.kind === 'room') {
            const r = plan.rooms.find((p) => p.id === item.id);
            if (!r) return;
            this.place([r.middle[0], r.middle[1] - 0.5], [
                h('div.row', null, h('input', { type: 'text', value: r.name, 'aria-label': 'Name of the room', onkeydown: (e) => e.stopPropagation(), onchange: (e) => { const name = e.target.value.trim(); if (name) change((b) => { b.set(item.id, { name }); }, `the ${r.name} is called ${name}`); } }),
                    h('select', { 'aria-label': 'What the room is used as', onchange: (e) => { const use = e.target.value; change((b) => { b.set(item.id, { use }); }, `the ${r.name} is used as ${USES[use].name.toLowerCase()}`); } }, ...Object.entries(USES).map(([k, u]) => h('option', { value: k, selected: k === r.use }, u.name)))),
                h('span.dim', null, `${r.area.toFixed(1)} m², ${f2(r.width)} × ${f2(r.length)} m`),
                h('div.row', null, act('Stand in it', () => this.hooks.stand(r)), act('Divide', () => this.hooks.say(`divide the ${r.name}`)), ...this.nextTo(r).map((o) => act(`Open to ${o.name}`, () => this.hooks.say(`open the ${r.name} to the ${o.name}`))))]);
        } else if (f.kind === 'furniture') this.place(add(item.at, [0, 1], -Math.max(...item.size) / 2), [h('b', null, called(item.kind)), h('div.row', null, act('Turn', () => this.turn(this.picked)), act('Take away', () => this.remove(this.picked)))]);
    }
    // The rooms where one lives that a room touches and is not open to yet: at most two.
    nextTo(r) {
        const day = ['living', 'kitchen', 'dining', 'hall', 'study'];
        return !day.includes(r.use) ? [] : this.building.plan(this.floor).rooms.filter((o) => o.id && o.id !== r.id && day.includes(o.use) && between(this.building, r, o).some((e) => e.length > 1.6) && !r.openings.some((k) => k.kind === 'opening' && (k.left?.id === o.id || k.right?.id === o.id))).slice(0, 2);
    }
    // Another opening in the middle of the longest free stretch of a wall's edge.
    put(wall, edge, kind) {
        const width = { window: 1.2, french: 1.8, door: 0.85 }[kind], taken = wall.openings.map((o) => [o.at - o.width / 2 - 0.1, o.at + o.width / 2 + 0.1]), middle = (edge.s0 + edge.s1) / 2;
        let at = null;
        for (let s = edge.s0 + edge.half + 0.12 + width / 2; s <= edge.s1 - edge.half - 0.12 - width / 2; s += 0.05) if (!taken.some(([p, q]) => s + width / 2 > p && s - width / 2 < q) && (at === null || Math.abs(s - middle) < Math.abs(at - middle))) at = s;
        if (at === null) this.hooks.note(`There is no room for a ${KINDS[kind].toLowerCase()} in this wall`); else this.hooks.change((b) => { b.open(wall.id, { kind, at }); }, `there is another ${KINDS[kind].toLowerCase()}`);
    }
}
/** A remedy without the calls that are for programs. */
export const plainRemedy = (text) => text.replace(/:\s*(?:set|room|remove|stair)\((?:[^()]|\([^()]*\))*\)(?=[ ,.]|$)/g, '');
