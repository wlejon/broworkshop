// apps/circuit/sheet.js: the schematic on a canvas, worked on by hand. A sign is dragged, a wire is drawn from pin to pin or
// to a wire, a click on a wire or a pin places a probe there and takes it off again. The wheel goes nearer, dragging the
// empty sheet shifts it. A button is pressed by pressing its sign while the circuit runs.

import { schematic, show } from '/lib/circuit/index.js';
import { netOf } from '/lib/circuit/signs.js';
import { fitCanvas } from '/lib/kit/gauges.js';
import { trackDrag } from '/lib/kit/dom.js';
import { localPoint } from '/lib/kit/viewport3d.js';

const G = 10, PAPER = '#f7f8f6', DOT = '#dfe3df';
/** A voltage to be read: what is left of a calculation below a tenth of a millivolt is nothing. */
export const volts = (v) => show(Math.abs(v) < 1e-4 ? 0 : v, 'V');
/** The colours of the probes, the same on the sheet and under it. */
export const INKS = ['#c2410c', '#1d4ed8', '#047857', '#a21caf', '#a16207', '#0e7490'];

export class Sheet {
    /** `on` has what is done: move(name, to), join(a, b), unjoin(end), probe(net), pick(ref), press(ref, down), attempt(fn), note(text), menu(e, under). */
    constructor(canvas, desk, on) {
        this.canvas = canvas; this.desk = desk; this.on = on; this.view = { x: 0, y: 0, k: 1 }; this.picked = null; this.hover = null; this.rope = null; this.fresh = true; this.trial = null; this.marked = []; this.whole = true;
        canvas.addEventListener('mousedown', (e) => this.down(e));
        canvas.addEventListener('mousemove', (e) => { if (!this.busy) this.point(e); });
        canvas.addEventListener('mouseleave', () => { if (!this.busy) { this.hover = null; this.draw(); on.note(''); } });
        canvas.addEventListener('contextmenu', (e) => e.preventDefault());
        canvas.addEventListener('wheel', (e) => { e.preventDefault(); this.whole = false; const [x, y] = localPoint(canvas, e), v = this.view, k = Math.max(0.25, Math.min(5, v.k * Math.exp(-e.deltaY * 0.0012))); v.x = x - (x - v.x) * k / v.k; v.y = y - (y - v.y) * k / v.k; v.k = k; this.draw(); }, { passive: false });
    }
    get drawing() { return this.trial || this.desk.drawing; }
    /** The place on the grid that is at a place of the canvas, and back. */
    grid([x, y]) { const { view: v } = this; return [(x - v.x) / v.k / G, (y - v.y) / v.k / G]; }
    spot([x, y]) { const { view: v } = this; return [x * G * v.k + v.x, y * G * v.k + v.y]; }

    /** All of it in the middle. */
    fit() {
        const { w, h } = fitCanvas(this.canvas), { picture: p, origin: o } = this.drawing, k = Math.min(2.2, (w - 12) / p.width, (h - 12) / p.height);
        this.whole = true; this.size = `${w} ${h}`;
        this.view = { k, x: (w - p.width * k) / 2 + o[0] * G * k, y: (h - p.height * k) / 2 + o[1] * G * k };
        this.draw();
    }

    /** Whole again where the room for it has changed, and nobody has looked nearer since. */
    refit() { const { w, h } = fitCanvas(this.canvas); if (this.whole && this.size !== `${w} ${h}`) this.fit(); else this.draw(); }

    // ---- What is under the pointer ----

    pinAt([x, y], reach = 0.75) {
        let best = null, near = reach;
        for (const s of this.drawing.signs) if (s.unit.shape !== 'flag') for (const p of s.sign.pins) { const far = Math.hypot(s.x + p.x - x, s.y + p.y - y); if (far < near) { near = far; best = { ref: s.part.ref, pin: p.n, at: [s.x + p.x, s.y + p.y], net: s.nets.get(p.n), name: s.part.pins.find((q) => q.n === p.n).name }; } }
        return best;
    }
    wireAt([x, y], reach = 0.6) {
        let best = null, near = reach;
        for (const [link, runs] of this.drawing.wires.lines) for (const [a, b] of runs) {
            const u = Math.max(Math.min(a[0], b[0]), Math.min(Math.max(a[0], b[0]), x)), v = Math.max(Math.min(a[1], b[1]), Math.min(Math.max(a[1], b[1]), y)), far = Math.hypot(u - x, v - y);
            if (far < near) { near = far; best = { net: netOf(link), link, at: [u, v] }; }
        }
        return best;
    }
    signAt([x, y]) {
        const hit = (s) => { const b = s.sign.solid, m = 0.3; return x > s.x + b[0] - m && x < s.x + b[2] + m && y > s.y + b[1] - m && y < s.y + b[3] + m; };
        return [...this.drawing.signs].reverse().find(hit) || null;
    }
    /** The end of a sign that was put there by hand, where its wire begins. */
    tipAt([x, y]) { const s = this.drawing.signs.find((g) => g.free && Math.hypot(g.x - x, g.y - y) < 0.55); return s ? this.tipOf(s) : null; }
    tipOf(s) { return { net: s.net, link: s.wire, at: [s.x, s.y], bare: !!s.bare, tip: true }; }
    /** Where a wire can end: a pin, a wire, or anywhere on the sign of a net. */
    endOf({ pin, wire, sign }) { return pin || wire || (sign && sign.unit.shape === 'flag' ? this.tipOf(sign) : null); }
    under(at) { const pin = this.pinAt(at); if (pin) return { pin }; const tip = this.tipAt(at); if (tip) return { wire: tip }; const sign = this.signAt(at), wire = sign ? null : this.wireAt(at); return sign ? { sign } : wire ? { wire } : {}; }

    point(e) {
        const at = this.grid(localPoint(this.canvas, e)), u = this.under(at);
        this.hover = u;
        this.canvas.style.cursor = u.pin || u.wire ? 'crosshair' : u.sign ? 'grab' : 'default';
        this.on.note(this.say(u)); this.draw();
    }
    /** A few words about what is there. */
    say({ pin, sign, wire }) {
        const { run } = this.desk, has = (n) => { try { return run ? `, ${volts(run.v(n))}` : ''; } catch { return ''; } };
        if (pin) return `${pin.ref} ${pin.name}: ${pin.net ? `${pin.net}${has(pin.net)}. Drag to join it, click to see its voltage` : 'joined to nothing; drag to another pin or wire'}`;
        if (wire?.bare) return `${wire.net}: joined to nothing yet; drag from here to a pin`;
        if (wire) return `${wire.net}${has(wire.net)}. Click to see its voltage, or to hide it`;
        if (!sign || sign.unit.shape === 'flag') return sign ? `${sign.net}${sign.bare ? ', joined to nothing yet: drag a wire to it from a pin' : ''}` : '';
        const { part } = sign;
        let more = '';
        if (run && part.pins.length === 2) { const p = run.part(part.ref); more = `, ${volts(p.volts)}${p.amps === null ? '' : `, ${show(Math.abs(p.amps) < 1e-9 ? 0 : p.amps, 'A')}`}`; }
        return `${part.ref}: ${part.text}${more}`;
    }

    // ---- By hand ----

    down(e) {
        const { canvas, desk, on } = this, from = localPoint(canvas, e), at = this.grid(from), u = this.under(at), far = (p) => Math.hypot(p[0] - from[0], p[1] - from[1]);
        if (e.button === 2) { on.menu(e, u); return; }
        const held = (move, up) => { this.busy = true; trackDrag((m) => move(localPoint(canvas, m)), (m) => { this.busy = false; up(localPoint(canvas, m)); }); };
        if (e.button === 1 || (!u.pin && !u.sign && !u.wire)) {
            const v = { ...this.view };
            if (e.button !== 1) this.pick(null);
            held((p) => { this.whole = false; this.view.x = v.x + p[0] - from[0]; this.view.y = v.y + p[1] - from[1]; this.draw(); }, () => {});
            return;
        }
        if (u.pin || u.wire) {
            // A wire: from the pin, or from where the wire was taken hold of.
            const start = u.pin || u.wire;
            held((p) => { if (far(p) < 5 && !this.rope) return; const to = this.grid(p), end = this.under(to), t = this.endOf(end); this.rope = { from: start.at, to: t ? t.at : to, good: !!t }; this.hover = end; this.draw(); }, (p) => {
                const pulled = this.rope, t = this.endOf(this.under(this.grid(p)));
                this.rope = null;
                if (!pulled) { if (start.bare) this.pickSign(start.link); else if (start.net) on.attempt(() => on.probe(start.net)); } else if (t) on.attempt(() => on.join(start.pin ? start : { net: start.net, link: start.link }, t.pin ? t : { net: t.net, link: t.link }));
                this.draw();
            });
            return;
        }
        const { sign } = u, flag = sign.unit.shape === 'flag';
        if (!flag) this.pick(sign.part.ref); else if (sign.free) this.pickSign(sign.wire); else this.pick(null);
        if (!flag && sign.part.kind === 'SW' && desk.wish && desk.run) { on.attempt(() => on.press(sign.part.ref, true)); held(() => {}, () => on.attempt(() => on.press(sign.part.ref, false))); return; }
        const places = JSON.parse(JSON.stringify(desk.drawing.places)), flags = desk.drawing.flags || desk.drawing.signs.filter((s) => s.unit.shape === 'flag'), key = flag ? { flag: flags.indexOf(sign), link: sign.wire } : sign.name, one = flag ? places.flags[key.flag] : places.signs[key], was = [one.x, one.y];
        let moved = false;
        held((p) => {
            const to = this.grid(p), x = was[0] + Math.round(to[0] - at[0]), y = was[1] + Math.round(to[1] - at[1]);
            if (x === one.x && y === one.y) return;
            one.x = x; one.y = y; moved = true;
            this.trial = schematic(desk.now.d, { title: '', paper: '', places });
            this.canvas.style.cursor = 'grabbing'; this.draw();
        }, () => { this.trial = null; if (moved && (one.x !== was[0] || one.y !== was[1])) on.attempt(() => on.move(key, { x: one.x, y: one.y })); this.draw(); });
    }
    /** A sign of a supply or of the ground that was put there by hand, by its link. */
    pickSign(link) { this.pick(null); this.chosen = link; this.draw(); }
    pick(ref) { this.chosen = null; if (this.picked !== ref) { this.picked = ref; this.on.pick(ref); } this.draw(); }
    /** The sign of a part by its name, the first of several. */
    signOf(ref) { return this.drawing.signs.find((s) => s.unit.shape !== 'flag' && s.part.ref === ref) || null; }
    /** Turns the picked sign by a quarter, or mirrors it. */
    turn(mirror = false) { const s = this.picked && this.signOf(this.picked); if (!s) return; const q = s.sign.quarters || 0; this.on.attempt(() => this.on.move(s.name, mirror ? { mirror: !s.mirror, turn: q } : { turn: (q + 1) % 4, mirror: !!s.mirror })); }
    /** Whether a place of the page is on the sheet, and where on the grid. */
    drop(e) { const r = this.canvas.getBoundingClientRect(); if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom) return null; const at = this.grid(localPoint(this.canvas, e)); return { at: at.map(Math.round), end: this.endOf(this.under(at)) }; }
    /** The free place that is nearest to the middle. */
    middle() {
        const { w, h } = fitCanvas(this.canvas), from = this.grid([w / 2, h / 2]).map(Math.round), taken = ([x, y]) => this.drawing.signs.some((s) => x + 5 > s.x + s.box[0] && x - 5 < s.x + s.box[2] && y + 4 > s.y + s.box[1] && y - 4 < s.y + s.box[3]);
        for (let r = 0; r < 60; r += 2) for (let a = 0; a < 16; a++) { const at = [Math.round(from[0] + 1.6 * r * Math.cos(a * Math.PI / 8)), Math.round(from[1] + r * Math.sin(a * Math.PI / 8))]; if (!taken(at)) return at; }
        return from;
    }

    // ---- The drawing ----

    draw() {
        if (!this.canvas.clientWidth) return;
        const { ctx: c, w, h } = fitCanvas(this.canvas), { view: v, desk } = this, s = this.drawing, p = s.picture, o = s.origin, { run } = desk, { probes, faults } = desk.now;
        c.fillStyle = PAPER; c.fillRect(0, 0, w, h);
        if (v.k > 0.9) { const [x0, y0] = this.grid([0, 0]).map(Math.floor), [x1, y1] = this.grid([w, h]); c.fillStyle = DOT; for (let x = x0; x <= x1; x++) for (let y = y0; y <= y1; y++) if (!(x % 2) && !(y % 2)) { const [a, b] = this.spot([x, y]); c.fillRect(a - 0.75, b - 0.75, 1.5, 1.5); } }
        c.save(); c.translate(v.x, v.y); c.scale(v.k, v.k);
        // An LED glows by the current through it.
        if (run) for (const g of s.signs) if (g.part.def.led) { const i = run.glow(g.part.ref); if (i > 2e-5) { const r = 26, x = g.x * G, y = g.y * G, a = Math.min(0.85, Math.sqrt(i / 0.012) * 0.8), paint = g.part.def.name === 'LED-white' ? '#ffd84a' : g.part.def.paint, f = c.createRadialGradient(x, y, 2, x, y, r); f.addColorStop(0, tint(paint, a)); f.addColorStop(1, tint(paint, 0)); c.fillStyle = f; c.beginPath(); c.arc(x, y, r, 0, 7); c.fill(); } }
        // The wires that have a probe on them in its colour, under the lines of the drawing.
        c.lineCap = 'round';
        for (const [link, runs] of s.wires.lines) { const k = probes.indexOf(netOf(link)); if (k < 0) continue; c.strokeStyle = tint(INKS[k], 0.35); c.lineWidth = 6; for (const [a, b] of runs) { c.beginPath(); c.moveTo(a[0] * G, a[1] * G); c.lineTo(b[0] * G, b[1] * G); c.stroke(); } }
        for (const g of s.signs) {
            if (g.unit.shape === 'flag') { if (g.free && g.wire === this.chosen) { const [a, b, d, e] = g.box; c.fillStyle = 'rgba(29,78,216,0.10)'; c.fillRect((g.x + a) * G - 3, (g.y + b) * G - 3, (d - a) * G + 6, (e - b) * G + 6); } continue; }
            const [a, b, d, e] = g.box, wrong = this.marked.includes(g.part.ref) || (faults || []).some((f) => f.level === 'wrong' && f.refs.includes(g.part.ref));
            if (g.part.ref !== this.picked && !wrong && this.hover?.sign !== g) continue;
            c.fillStyle = g.part.ref === this.picked ? 'rgba(29,78,216,0.10)' : wrong ? 'rgba(220,38,38,0.10)' : 'rgba(0,0,0,0.05)';
            c.fillRect((g.x + a) * G - 3, (g.y + b) * G - 3, (d - a) * G + 6, (e - b) * G + 6);
        }
        c.translate(-o[0] * G, -o[1] * G); p.paint(c); c.translate(o[0] * G, o[1] * G);
        if (run) for (const g of s.signs) if (run.down.has(g.part.ref)) { c.fillStyle = 'rgba(29,78,216,0.35)'; c.beginPath(); c.arc(g.x * G, g.y * G, 9, 0, 7); c.fill(); }
        this.flags(c, s, probes);
        // Pins that are joined to nothing, and what the pointer is on.
        for (const g of s.signs) if (g.unit.shape !== 'flag') for (const q of g.sign.pins) if (g.nets.get(q.n) === null && !g.part.open.has(q.n)) ring(c, [g.x + q.x, g.y + q.y], 3.2, '#dc2626');
        for (const g of s.signs) if (g.bare) ring(c, [g.x, g.y], 3.2, '#dc2626');
        const at = this.hover && (this.rope || !this.hover.sign ? this.endOf(this.hover) : null);
        if (at) ring(c, at.at, 5, '#1d4ed8');
        if (this.rope) { const { from, to, good } = this.rope; c.strokeStyle = good ? '#1d4ed8' : '#8a939c'; c.lineWidth = 1.6; c.setLineDash(good ? [] : [5, 4]); c.beginPath(); c.moveTo(from[0] * G, from[1] * G); c.lineTo(to[0] * G, to[1] * G); c.stroke(); c.setLineDash([]); }
        c.restore();
        if (!s.signs.length) { c.fillStyle = '#5b6670'; c.font = '15px system-ui, sans-serif'; c.textAlign = 'center'; c.fillText('Drag parts here, then draw wires from pin to pin.', w / 2, h / 2); c.textAlign = 'start'; }
    }
    /**
     * Where a probe sits and its label hangs, { x, y, box }: on a piece of its wire, or at a pin that has the net's name
     * beside it, at whichever side the label covers least of the parts, of the wires and of the labels before it (`had`).
     */
    seat(s, net, wide, had) {
        const runs = [...s.wires.lines].flatMap(([l, r]) => r.map(([a, b]) => ({ a, b, mine: netOf(l) === net, long: Math.abs(a[0] - b[0]) + Math.abs(a[1] - b[1]) }))), mine = runs.filter((r) => r.mine), most = Math.max(...mine.map((r) => r.long));
        // The middle of the longest piece, unless something is in the way there.
        const seats = mine.flatMap((r) => [0.5, 0.25, 0.75].map((u) => ({ x: (r.a[0] + (r.b[0] - r.a[0]) * u) * G, y: (r.a[1] + (r.b[1] - r.a[1]) * u) * G, dislike: 20 * (1 - r.long / most) + (u === 0.5 ? 0 : 3) })));
        if (!seats.length) for (const g of s.signs) for (const p of g.sign.pins) if (g.nets.get(p.n) === net) seats.push({ x: (g.x + p.x) * G, y: (g.y + p.y) * G, dislike: 0 });
        const covers = ([a, b, d, e], [p, q, r, t]) => Math.max(0, Math.min(d, r) - Math.max(a, p)) * Math.max(0, Math.min(e, t) - Math.max(b, q));
        const signs = s.signs.map((g) => [(g.x + g.box[0]) * G, (g.y + g.box[1]) * G, (g.x + g.box[2]) * G, (g.y + g.box[3]) * G]), lines = runs.map(({ a, b }) => [Math.min(a[0], b[0]) * G - 1, Math.min(a[1], b[1]) * G - 1, Math.max(a[0], b[0]) * G + 1, Math.max(a[1], b[1]) * G + 1]);
        let best = null;
        for (const { x, y, dislike } of seats) [-26, 12, -42, 28, -58, 44].flatMap((dy) => [[9, dy], [-9 - wide, dy], [-wide / 2, dy]]).forEach(([dx, dy], i) => {
            const box = [x + dx, y + dy, x + dx + wide, y + dy + 14], over = (list) => list.reduce((n, r) => n + covers(box, r), 0), cost = dislike + i + over(signs) + 3 * over(had) + 0.5 * over(lines);
            if (!best || cost < best.cost) best = { x, y, box, cost };
        });
        return best;
    }
    flags(c, s, probes) {
        const { run } = this.desk, had = [];
        c.font = '600 9px system-ui, sans-serif'; c.textAlign = 'start';
        probes.forEach((net, k) => {
            // As wide as its voltage may become, so that it stays where it is while that changes.
            const at = this.seat(s, net, c.measureText(run ? `${net} -00.0 mV` : net).width + 10, had);
            if (!at) return;
            had.push(at.box);
            let text = net;
            try { if (run) text = `${net} ${volts(run.v(net))}`; } catch { /* a net that nothing is calculated on */ }
            const { x, y, box: [x0, y0, x1] } = at, wide = c.measureText(text).width + 10, left = x0 > x ? x0 : x1 < x ? x1 - wide : x - wide / 2;
            c.strokeStyle = c.fillStyle = INKS[k]; c.lineWidth = 1.4;
            c.beginPath(); c.arc(x, y, 3, 0, 7); c.fill();
            c.beginPath(); c.moveTo(x, y); c.lineTo(x0 > x ? x0 : x1 < x ? x1 : x, y0 > y ? y0 + 1 : y0 + 13); c.stroke();
            c.beginPath(); c.roundRect(left, y0, wide, 14, 3); c.fill();
            c.fillStyle = '#ffffff'; c.fillText(text, left + 5, y0 + 10);
        });
    }
}

function ring(c, at, r, ink) { c.strokeStyle = ink; c.lineWidth = 1.5; c.beginPath(); c.arc(at[0] * G, at[1] * G, r, 0, 7); c.stroke(); }
/** A colour as #rrggbb with a share of opacity. */
export const tint = (ink, a) => `rgba(${[1, 3, 5].map((i) => parseInt(ink.slice(i, i + 2), 16)).join(',')},${a})`;
