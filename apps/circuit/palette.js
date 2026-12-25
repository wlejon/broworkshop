// apps/circuit/palette.js: the parts to be dragged onto the sheet, each with its sign as it is drawn there.

import { partNamed, partNames } from '/lib/circuit/index.js';
import { rail, symbol } from '/lib/circuit/symbols.js';
import { h, trackDrag } from '/lib/kit/dom.js';
import { menu } from '/lib/kit/float.js';
import { fitCanvas } from '/lib/kit/gauges.js';

/** Those that are wanted most; the ends of a supply have no part and are dropped on a pin or a wire. */
const COMMON = [['Plus', null], ['Ground', null], ['Resistor', 'R'], ['Capacitor', 'C'], ['LED', 'LED-red'], ['Button', 'button'], ['Knob', 'pot'], ['Light sensor', 'LDR'], ['Thermometer', 'DS18B20'], ['Diode', '1N4148'], ['Transistor', '2N3904'], ['MOSFET', 'AO3400'], ['Coil', 'L'], ['Timer', 'NE555'], ['Processor', 'ATtiny85'], ['Display', 'OLED-128x64'], ['Servo', 'servo'], ['USB plug', 'USB-5V'], ['Terminal', 'screw-2']];

/** Draws a sign into the middle of a canvas. */
function paint(canvas, name, what) {
    const { ctx: c, w, h: high } = fitCanvas(canvas), def = what && partNamed(what), unit = def && def.units[0];
    const s = def ? symbol(unit.shape, unit.pins, { def, label: '' }) : rail(name === 'Ground' ? 'GND' : '', name === 'Ground' ? 0 : 5), { lines, circles = [], solid, box } = s, [a, b, d, e] = solid || box;
    const k = Math.min((w - 6) / (d - a), (high - 6) / Math.max(e - b, 2.6), 8);
    c.clearRect(0, 0, w, high); c.save(); c.translate(w / 2 - (a + d) / 2 * k, high / 2 - (b + e) / 2 * k);
    c.strokeStyle = c.fillStyle = getComputedStyle(canvas).color; c.lineWidth = 1.4; c.lineCap = c.lineJoin = 'round';
    for (const l of lines) { c.beginPath(); l.d.forEach(([x, y], i) => (i ? c.lineTo(x * k, y * k) : c.moveTo(x * k, y * k))); if (l.close) c.closePath(); if (l.fill) c.fill(); c.stroke(); }
    for (const [x, y, r] of circles) { c.beginPath(); c.arc(x * k, y * k, r * k, 0, 7); c.stroke(); }
    c.restore();
}

/**
 * Fills `box`. `on` has sheet (the Sheet), drop(what, name, place) for a part that was let go over the sheet or clicked,
 * and note(text).
 */
export function palette(box, { sheet, drop, note }) {
    const tiles = [];
    for (const [name, what] of COMMON) {
        const picture = h('canvas'), b = h('button', { type: 'button', title: what ? `${partNamed(what).say}: drag it onto the sheet` : 'Drag it onto a pin or a wire' }, picture, h('span', null, name));
        b.addEventListener('mousedown', (e) => {
            const from = [e.clientX, e.clientY];
            let ghost = null;
            trackDrag((m) => {
                if (!ghost && Math.hypot(m.clientX - from[0], m.clientY - from[1]) > 4) { ghost = h('div.ghost', null, name); document.body.append(ghost); }
                if (!ghost) return;
                ghost.style.left = `${m.clientX + 10}px`; ghost.style.top = `${m.clientY + 10}px`;
                // Where a supply would be joined is shown before it is let go.
                if (!what) { const p = sheet.drop(m); sheet.hover = p ? p.end : null; sheet.draw(); }
            }, (m) => {
                if (ghost) ghost.remove();
                const place = ghost ? sheet.drop(m) : what ? { at: sheet.middle(), end: {} } : null;
                if (place) drop(what, name, place); else if (!ghost) note(`Drag it onto a pin or a wire`);
            });
        });
        tiles.push(() => paint(picture, name, what)); box.append(b);
    }
    const all = h('button.all', { type: 'button', 'aria-haspopup': 'menu' }, 'All parts…');
    all.onclick = () => menu(all, partNames().map((n) => partNamed(n)).filter((d) => !COMMON.some(([, w]) => w === d.name)).sort((a, b) => a.say.localeCompare(b.say)).map((d) => ({ title: d.say[0].toUpperCase() + d.say.slice(1), key: d.name, run: () => drop(d.name, d.name, { at: sheet.middle(), end: {} }) })));
    box.append(all);
    return { draw: () => { if (box.clientWidth) tiles.forEach((f) => f()); } };
}
