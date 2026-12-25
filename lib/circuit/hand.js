// lib/circuit/hand.js — a schematic whose signs lie where somebody put them: the places are kept as plain data, the
// wires are found anew.
//
//   const p = schematic(d).places;
//   p.signs.R1.x += 4;  p.signs.R2.turn = 1;
//   schematic(d, { places: p });
//
// places: { signs: { R1: { x, y, turn, mirror, links, named } }, flags: [{ net, link, way, volts, x, y }] }. A sign is
// called by its part, and by the unit after it where there are several: U1A. x and y are steps of the grid, turn is in
// quarters. `links` has the wire that each pin is on, `named` the net of each pin that has its name written beside it.
// A flag with `free` was put there by somebody: it stays when no wire comes to it.
// A sign that is given only x and y is turned and joined as the design has it, and one that is not there is put below.

import { Flag, grown, moved, netOf, Sign } from './signs.js';
import { wire } from './wires.js';

const whole = (v) => Math.round(Number(v) || 0);

export function placesOf(schematic) {
    const signs = {}, flags = (schematic.flags || schematic.signs.filter((s) => s.unit.shape === 'flag')).map((s) => ({ net: s.net, link: s.wire, way: [...s.sign.pins[0].way], ...(s.volts === undefined ? {} : { volts: s.volts }), x: s.x, y: s.y, ...(s.free ? { free: true } : {}) }));
    for (const s of schematic.signs) {
        if (s.unit.shape === 'flag') continue;
        const links = {}, named = {};
        for (const [n, net] of s.nets) { const l = s.wish ? s.wish[n] : s.link(n); if (l) links[n] = l; else if (net !== null) named[n] = net; }
        signs[s.name] = { x: s.x, y: s.y, turn: s.sign.quarters || 0, mirror: !!s.mirror, links, named };
    }
    return { signs: Object.fromEntries(Object.entries(signs).sort(([a], [b]) => (a < b ? -1 : 1))), flags };
}

/** The signs of a design at their places, with the wires between them: what a Schematic has of its own. */
export function byHand(d, places, rails) {
    const signs = [], fresh = [], joins = [], on = new Map();
    for (const part of d.parts.values()) part.def.units.forEach((unit, i) => {
        const s = new Sign(part, unit, i === 0);
        if (i && ![...s.nets.values()].some((n) => n !== null)) return;
        const p = places.signs[s.name];
        if (p && p.turn !== undefined) s.turn(((whole(p.turn) % 4) + 4) % 4, !!p.mirror); else s.stand(rails);
        if (p) { s.x = whole(p.x); s.y = whole(p.y); } else fresh.push(s);
        for (const { n } of s.sign.pins) {
            const net = s.nets.get(n), link = p?.links?.[n];
            if (net === null) continue;
            if (link && netOf(link) === net) { s.links.set(n, link); if (!on.has(net)) on.set(net, link); } else if (!rails.has(net) && p?.named?.[n] !== net) joins.push([s, n, net]);
        }
        signs.push(s);
    });
    // What was joined since goes to the wire its net has, or gets one.
    for (const [s, n, net] of joins) { if (!on.has(net)) on.set(net, net); s.links.set(n, on.get(net)); }
    for (const s of signs) s.wish = Object.fromEntries(s.links);
    const linked = (link) => signs.some((s) => [...s.links.values()].includes(link)), flags = (places.flags || []).filter((f) => f.free || linked(f.link)).map((f) => { const s = new Flag(f.net, f.link, { way: f.way, volts: f.volts !== undefined && rails.has(f.net) ? rails.volts(f.net) : f.volts }); s.x = whole(f.x); s.y = whole(f.y); s.free = !!f.free; s.bare = !linked(f.link); return s; });
    let all = [...signs, ...flags];
    const cut = (link) => { for (const s of signs) for (const [n, l] of [...s.links]) if (l === link) s.links.delete(n); all = all.filter((s) => s.unit.shape !== 'flag' || s.wire !== link || (s.free && (s.loose = true))); };
    // A wire with one end is none: its net is named at the pin.
    const count = new Map();
    for (const s of all) for (const p of s.sign.pins) { const l = s.link(p.n); if (l) count.set(l, (count.get(l) || 0) + 1); }
    for (const [link, k] of count) if (k < 2) cut(link);
    for (const s of signs) s.dress(rails);
    shelve(fresh, signs.filter((s) => !fresh.includes(s)).concat(flags));
    const named = new Set();
    let wires;
    for (;;) {
        wires = wire(all);
        if (!wires.failed.length) break;
        for (const link of wires.failed) { named.add(netOf(link)); cut(link); }
        for (const s of signs) s.dress(rails);
    }
    return { signs: all, flags, wires, named: [...named] };
}

/** Those without a place in a row below the others. */
function shelve(fresh, there) {
    if (!fresh.length) return;
    const b = there.map((s) => moved(s.box, s.x, s.y)).reduce(grown, [0, 0, 0, 0]);
    let x = Math.floor(b[0]);
    for (const s of fresh) { s.x = Math.ceil(x - s.box[0]); s.y = Math.ceil(b[3] + 3 - s.box[1]); x = s.x + s.box[2] + 2; }
}
