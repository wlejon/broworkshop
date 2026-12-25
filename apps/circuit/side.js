// apps/circuit/side.js: the right side: the displays and servos of the circuit as they are seen, its buttons, knobs, sensors
// and supplies to be pressed and turned while it runs, and the part that is picked, with its value.

import { isGround, nearest, mark, partNamed, partNames, show } from '/lib/circuit/index.js';
import { clear, h, trackDrag } from '/lib/kit/dom.js';
import { fitCanvas } from '/lib/kit/gauges.js';

/** A slider with its name and what it stands at. */
function slider(name, { min, max, step, at, say, input, change = null }) {
    const b = h('b', null, say(at)), bar = h('input', { type: 'range', min: String(min), max: String(max), step: String(step), 'aria-label': name });
    bar.value = String(at);
    bar.oninput = () => { const v = Number(bar.value); b.textContent = say(v); input(v); };
    if (change) bar.onchange = () => change(Number(bar.value));
    return h('label.turn', { dataset: { of: name.split(' ')[0] } }, h('span', null, name), b, bar);
}

export class Side {
    /** `el` has screens, controls and part; `on` has attempt(fn), sheet(), press(ref, down). */
    constructor(el, desk, on) { this.el = el; this.desk = desk; this.on = on; this.of = ''; this.pushes = new Map(); this.looks = []; }

    /** Built anew where there are other parts, or other values of them. */
    show() {
        const { desk, el } = this, { d } = desk.now, parts = [...d.parts.values()], of = JSON.stringify([parts.filter((p) => ['SW', 'RV'].includes(p.kind) || p.def.light || ['DS18B20', 'OLED-128x64', 'servo'].includes(p.def.name)).map((p) => [p.ref, desk.stands(p.ref)]), [...d.supplies].map(([n]) => [n, desk.stands(n), d.nets().has(n)])]);
        if (of !== this.of) {
            this.of = of; clear(el.controls); clear(el.screens); this.pushes.clear(); this.looks = [];
            const add = (...list) => el.controls.append(...list), pushed = parts.filter((p) => p.kind === 'SW'), light = parts.filter((p) => p.def.light), knobs = parts.filter((p) => p.kind === 'RV'), warm = parts.filter((p) => p.def.name === 'DS18B20'), feeds = [...d.supplies.keys()].filter((n) => !isGround(n) && d.nets().has(n));
            for (const p of parts) if (p.def.name === 'OLED-128x64' || p.def.name === 'servo') this.look(p);
            if (pushed.length + light.length + knobs.length + warm.length + feeds.length) add(h('h2', null, 'Try it'));
            for (const { ref } of pushed) {
                const b = h('button.push', { type: 'button', dataset: { of: ref } }, `Press ${ref}`);
                b.addEventListener('mousedown', () => { this.on.press(ref, true); trackDrag(null, () => setTimeout(() => this.on.press(ref, false), 60)); });
                b.addEventListener('keydown', (e) => { if (e.key === ' ' && !e.repeat) { e.preventDefault(); this.on.press(ref, true); } });
                b.addEventListener('keyup', (e) => { if (e.key === ' ') this.on.press(ref, false); });
                this.pushes.set(ref, b); add(b);
            }
            for (const { ref } of knobs) add(slider(`${ref} knob`, { min: 0, max: 100, step: 1, at: Math.round(100 * desk.stands(ref)), say: (v) => `${v} %`, input: (v) => desk.turn(ref, v / 100) }));
            for (const { ref } of light) add(slider(`${ref} light`, { min: -1, max: 4, step: 0.02, at: Math.log10(desk.stands(ref)), say: (v) => `${Number((10 ** v).toPrecision(2))} lux, ${v < 0.3 ? 'dark' : v < 1.2 ? 'dusk' : v < 2.8 ? 'a lit room' : 'day'}`, input: (v) => desk.light(ref, 10 ** v) }));
            for (const { ref } of warm) add(slider(`${ref} temperature`, { min: -20, max: 100, step: 0.5, at: desk.stands(ref), say: (v) => `${v} \u00b0C`, input: (v) => desk.warm(ref, v) }));
            for (const net of feeds) { const full = d.supplies.get(net), most = 1.5 * Math.abs(full) || 5; add(slider(`${net} supply`, { min: Math.min(0, Math.sign(full) * most), max: Math.max(0, Math.sign(full) * most) || most, step: 0.05, at: desk.stands(net), say: (v) => show(v, 'V'), input: (v) => desk.feed(net, v) })); }
        }
        this.pressed(); this.part(this.picked);
    }
    pressed() { for (const [ref, b] of this.pushes) b.classList.toggle('down', !!this.desk.run?.down.has(ref)); }

    // ---- What is seen ----

    look(p) {
        const canvas = h(p.def.name === 'servo' ? 'canvas.arm' : 'canvas.glass', { 'aria-label': `${p.ref}, ${p.def.say}` });
        this.el.screens.append(h('h2', null, `${p.ref}, ${p.def.name === 'servo' ? 'the servo' : 'the display'}`), canvas);
        let was = null;
        this.looks.push(p.def.name === 'servo' ? () => {
            const servo = this.desk.run?.peers.get(p.ref), angle = servo ? servo.angle : 90, { ctx: c, w, h: high } = fitCanvas(canvas), x = w / 2, y = high - 16, a = Math.PI * (1 + angle / 180), r = high - 34;
            c.fillStyle = '#0c0e12'; c.fillRect(0, 0, w, high);
            c.strokeStyle = '#2c3c57'; c.lineWidth = 2; c.beginPath(); c.arc(x, y, r, Math.PI, 2 * Math.PI); c.stroke();
            c.strokeStyle = '#d7dde6'; c.lineWidth = 9; c.lineCap = 'round'; c.beginPath(); c.moveTo(x, y); c.lineTo(x + r * Math.cos(a), y + r * Math.sin(a)); c.stroke();
            c.fillStyle = '#97a1b2'; c.font = '13px system-ui, sans-serif'; c.textAlign = 'left'; c.fillText(`${Math.round(angle)}\u00b0`, 6, 16);
        } : () => {
            const s = this.desk.run?.peers.get(p.ref)?.screen, now = s ? `${s.written} ${s.on} ${s.pump} ${s.inverse} ${s.all} ${s.start} ${s.contrast} ${canvas.clientWidth}` : 'off';
            if (now === was && this.shown === s) return;
            was = now; this.shown = s;
            const { ctx: c, w, h: high } = fitCanvas(canvas), k = Math.min((w - 8) / 128, (high - 8) / 64), x0 = (w - 128 * k) / 2, y0 = (high - 64 * k) / 2;
            c.fillStyle = '#05070a'; c.fillRect(0, 0, w, high);
            if (!s || !s.on) { c.fillStyle = '#818d9e'; c.font = '13px system-ui, sans-serif'; c.textAlign = 'center'; c.fillText(!this.desk.run ? 'It does not run' : s && s.written ? 'Starting\u2026' : 'Nothing shown yet', w / 2, high / 2 + 4); return; }
            c.fillStyle = '#a9dcff';
            for (let y = 0; y < s.height; y++) for (let x = 0; x < 128; x++) if (s.lit(x, y)) c.fillRect(x0 + x * k, y0 + y * k, k * 0.92, k * 0.92);
        });
    }
    /** Each frame. */
    draw() { for (const f of this.looks) f(); }

    // ---- The part that is picked ----

    part(ref) {
        const { desk, el: { part: box }, on } = this, p = ref && desk.now.d.parts.get(ref);
        this.picked = p ? ref : null; clear(box);
        if (!p) return;
        const { unit } = p.def, what = p.value !== null && unit ? mark(p.value, unit) : p.def.name, field = h('input', { type: 'text', value: what, 'aria-label': `What ${ref} is` });
        field.onkeydown = (e) => { if (e.key === 'Enter') field.blur(); };
        field.onchange = () => { if (field.value.trim() !== what) on.attempt(() => desk.value(ref, field.value.trim())); };
        // Those with the same pins can stand in its place.
        const pins = (d) => d.pins.map((q) => q.name).sort().join(), like = unit ? [] : partNames().map((n) => partNamed(n)).filter((d) => d.kind === p.def.kind && !!d.led === !!p.def.led && pins(d) === pins(p.def));
        const choice = like.length > 1 && h('select', { 'aria-label': `What ${ref} is`, onchange: () => on.attempt(() => desk.value(ref, choice.value)) }, like.map((d) => h('option', { value: d.name }, d.led ? d.say : `${d.name}, ${d.say}`)));
        if (choice) choice.value = p.def.name;
        box.append(h('h2', { title: p.def.say }, `${ref}, ${p.def.say}`), unit || choice ? h('div.edit', null, choice || field) : '');
        if (unit && p.value > 0 && ['R', 'C', 'L', 'RV'].includes(p.kind)) {
            const middle = Math.log10(p.value), fit = (v) => nearest(10 ** v, p.kind === 'R' ? 'E24' : 'E12');
            box.append(slider(`${ref} value`, { min: (middle - 1.5).toFixed(3), max: (middle + 1.5).toFixed(3), step: 0.01, at: middle.toFixed(3), say: (v) => show(Math.abs(v - middle) < 0.006 ? p.value : fit(v), unit), input: (v) => { const x = fit(v); field.value = mark(x, unit); on.attempt(() => desk.attempt(ref, x)); }, change: (v) => on.attempt(() => desk.value(ref, mark(fit(v), unit))) }));
        }
        box.append(h('div.row', null, h('button', { type: 'button', onclick: () => on.sheet().turn() }, 'Turn'), h('button', { type: 'button', onclick: () => on.sheet().turn(true) }, 'Mirror'), h('button', { type: 'button', onclick: () => on.attempt(() => desk.remove(ref, { byHand: true })) }, 'Remove')));
    }
}
