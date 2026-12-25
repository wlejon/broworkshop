// apps/strength/tell.js: what was found, in sentences. Every number is one that lib/strength gave.

import { G, SHAPES } from './shapes.js';

/** A face without the name that bro.cad has for it: 'the top "beam:top"' is the top. */
export const named = (label) => label.replace(/ "[^"]*"/g, '');
/** And without the middle of the face, where the sentence gives a place of its own. */
const plainly = (label) => named(label).replace(/([^,]) at \([^)]*\) mm/g, '$1');

export const three = (v) => (v === null || v === undefined ? '' : Math.abs(v) >= 1000 ? Math.round(v).toLocaleString('en-US') : String(+v.toPrecision(3)));
export const cap = (s) => (s ? `${s[0].toUpperCase()}${s.slice(1)}` : s);
export const listed = (l) => (l.length > 1 ? `${l.slice(0, -1).join(', ')} and ${l[l.length - 1]}` : l[0] || '');
/** How many times over: two figures are as many as it is good for. */
export const times = (v) => (v === null || v === undefined ? 'unknown' : v >= 100 ? 'over 100' : v >= 10 ? String(Math.round(v)) : String(+v.toPrecision(2)));
export const sayMass = (kg) => (kg >= 1 ? `${three(kg)} kg` : `${three(1000 * kg)} g`);
/** "of steel S235", "of pine": a steel's number alone says little to most. */
export const madeOf = (material) => `of ${(typeof material === 'string' ? material : material.name).replace(/^(?=[SC]\d|\d+Cr)/, 'steel ')}`;
export const sayMove =(mm) => (mm < 0.001 ? 'less than a thousandth of a mm' : `${three(mm)} mm`);
export const sayHz = (f) => (f >= 1000 ? `${three(f / 1000)} kHz` : `${three(f)} Hz`);
export const sayWay = (v) => { const l = Math.hypot(...v), k = [0, 1, 2].find((i) => Math.abs(v[i]) > 0.999 * l); return k === undefined ? `along (${v.map((c) => +(c / l).toFixed(2) || 0).join(', ')})` : [['to the left', 'to the right'], ['to the front', 'to the back'], ['down', 'up']][k][v[k] > 0 ? 1 : 0]; };
export const facesOf = (e) => { const l = [...new Set(e.faces.map((g) => named(g.label)))]; return l.length > 3 ? `${e.faces.length} faces` : listed(l); };
/** The same without the middle of a face, which one sees. */
export const briefly = (e) => { const l = [...new Set(e.faces.map((g) => plainly(g.label)))]; return e.faces.length > 1 && l.length === 1 || l.length > 3 ? `${e.faces.length} faces` : listed(l); };
/** Newtons, with the weight that presses so. */
export const sayForce = (n) => (n >= 1e4 ? `${three(n / 1000)} kN` : `${three(n)} N`) + (n >= 5 ? `, the weight of ${n / G >= 1000 ? `${three(n / G / 1000)} t` : `${three(n / G)} kg`}` : '');
export function sayLoad(l) {
    if (l.gravity) return 'its own weight';
    if (l.pressure !== undefined) return `${three(Math.abs(l.pressure))} N/mm2 ${l.pressure < 0 ? 'pulling at' : 'pressing on'} ${facesOf(l)}`;
    if (l.torque !== undefined) return `${three(l.torque / 1000)} Nm turning ${facesOf(l)}`;
    return `${sayForce(Math.hypot(...l.force))}, ${sayWay(l.force)} on ${facesOf(l)}`;
}
export const sayHold = (h) => `${h.slide ? 'resting, free to slide, on' : h.along ? 'resting at' : 'held at'} ${facesOf(h)}`;

/** Whether it holds, in a sentence. */
export function verdict(s) {
    const much = s.target === 1 ? '' : `, and ${three(s.target)} times over is wanted`, bends = !s.waits && s.buckling !== null && s.buckling < (s.safety === null ? Infinity : s.safety);
    if (s.safety === null && !bends) return `How much ${s.material.name} stands is not known, so neither is whether it holds.`;
    const v = bends ? s.buckling : s.safety, how = bends ? 'buckles' : s.material.brittle ? 'breaks' : 'bends for good';
    if (v < 1) return `It does not hold: it ${how} at ${times(v)} of its load.`;
    return v < s.target ? `It holds ${times(v)} times over before it ${how}${much}.` : `It holds: ${times(v)} times over before it ${how}${much}.`;
}
/** The weakest place with its safety. */
export function weakest(s) {
    const w = s.spots[0], m = s.material, bends = !s.waits && s.buckling !== null && s.buckling < (s.safety === null ? Infinity : s.safety);
    const spot = !w ? 'No place of it is strained.' : m.yield ? `Its weakest place is ${plainly(w.where)}: ${three(w.stress)} N/mm2 there, and ${m.name} stands ${m.yield}, ${times(m.yield / w.stress)} times that.` : `It is strained the most ${plainly(w.where)}: ${three(w.stress)} N/mm2.`;
    const why = w && w.sharp ? ` (${w.sharp === 'held' ? 'At the edge of what is held' : 'In a sharp inner corner'} the stress has no greatest value; this is the one straightened out through the wall.)` : '';
    return `${bends ? 'It buckles as a whole first. ' : ''}${spot}${why}`;
}
/** The same for who asks where it gives: the picture shows the point. */
export function givesFirst(s) {
    const w = s.spots[0], m = s.material, bends = !s.waits && s.buckling !== null && s.buckling < (s.safety === null ? Infinity : s.safety);
    if (bends) return 'It buckles as a whole before any place of it gives.';
    if (!w) return 'No place of it is strained.';
    const spot = spotOf(w);
    return `${spot}: ${three(w.stress)} N/mm² there${m.yield ? `, and ${m.name} stands ${m.yield}` : ''}.`;
}
/** A force as the weight that presses so, to two figures. */
export const weight = (n) => { const kg = n / G, two = (v) => (v >= 100 ? Math.round(Number(v.toPrecision(2))).toLocaleString('en-US') : String(+v.toPrecision(2))); return kg >= 1000 ? `${two(kg / 1000)} t` : `${two(kg)} kg`; };
/** How far wood has sagged when its load has stayed on it for years. */
export const inYears = (s) => s.displacement.max * (1 + s.material.creep);
export const movement = (s) => `It moves ${sayMove(s.displacement.max)} at most, ${sayWay(s.displacement.vector)}${s.material.creep ? `, and about ${sayMove(inYears(s))} once the load has stayed for years` : ''}.`;
export function buckling(s) {
    if (s.waits) return 'Whether it buckles is still being worked out.';
    if (s.note) return cap(`${s.note}.`);
    if (s.buckling === null) return 'Buckling was not looked at.';
    return s.buckling > 100 ? 'It does not buckle: that is more than a hundred times its load away.' : `It buckles at ${times(s.buckling)} times its load, if it is made perfectly; real parts do sooner.`;
}
/** Half a millimetre is as fine as a thickness is told. */
const from = (a, b) => `${three(a)} mm → ${three(Math.ceil(2 * b) / 2)} mm`;
/** What to make thicker and to how much: a part in words by its own measures, any other by the faces that the wall is between. */
function thicker(s, source) {
    const own = new Map(), rest = new Map(), more = (m, k, r) => m.set(k, Math.max(r, m.get(k) || 0)), shape = source && source.kind === 'shape' ? SHAPES[source.shape] : null, p = shape ? source.params : {};
    for (const t of s.thicken) {
        const k = ['thick', 'wall', 'rib', 'high', 'wide', 'across'].find((n) => p[n] && Math.abs(t.thickness / p[n] - 1) < 0.08);
        if (k) more(own, k, t.to / t.thickness); else { const wall = plainly(t.wall), known = rest.get(wall); if (!known || known.to < t.to) rest.set(wall, t); }
    }
    if (own.size) return [...own].slice(0, 2).map(([k, r]) => `make ${k === 'thick' ? shape.plate : k === 'wall' ? 'its wall' : k === 'rib' ? 'its rib' : 'it'} ${from(p[k], r * p[k])} ${k === 'wall' || k === 'rib' ? 'thick' : k}`);
    return [...rest].slice(0, 2).map(([wall, t]) => `make ${wall} ${from(t.thickness, t.to)} thick`);
}
/** What to change so that it holds; `source` is what the part was made from. */
export const mending = (s, source) => mendings(s, source).join(' ');
function mendings(s, source) {
    const out = thicker(s, source);
    return [out.length ? `To hold ${three(s.target)} times over, ${listed(out)}.` : '', s.round.length ? `Give a larger radius ${listed([...new Set(s.round.map(named))].slice(0, 2))}.` : ''].filter(Boolean);
}
/** The same as single steps, for a row: { text }. */
export const fixes = (s, source) => [...thicker(s, source).map((t) => ({ text: cap(t) })), ...[...new Set(s.round.map(named))].map((t) => ({ text: `Give a larger radius to ${t}` }))];
/** Where a weakest place is, in a few words; the picture shows the point. */
export const spotOf = (w) => cap(plainly(w.where).replace(/,? at \([^)]*\) mm/, '')) + (w.sharp ? ', a sharp corner' : '');
/** For the reply: whether it holds, and what to do where it does not. */
export const brief = (s, source) => [verdict(s), ...(s.ok ? [] : mendings(s, source).slice(0, 1))].join(' ');
/** How sure it is, from two sizes of element or from a whole row of them. */
export const certainty = (s, settle) => (settle ? settle.why : s.settled ? s.settled.why : 'It was worked out with one size of element, so how sure it is is not known.');

export const kindOf = (w) => `${cap(w.name)}: ${w.say}`;
/** A cut in a few words, { what, detail }. */
export function sayCut(c) {
    const many = c.count > 1 ? `${c.count} ` : '', word = c.count > 1 ? `${c.kind}s` : cap(c.kind), { diameter, width, height } = c.size;
    return { what: `${many}${word} ${c.kind === 'hole' ? 'through' : 'in'} ${plainly(c.on)}`, detail: `${diameter ? `${three(diameter)} mm across` : `${three(width)} by ${three(height)} mm`}${c.kind === 'hole' ? '' : `, ${three(c.depth)} mm deep`}` };
}
/** What cutting away came to, by the study of the part as it is now. */
export function sayLighter(r, f) {
    if (!r.changes.length) return r.text.split('\n')[0];
    return `${sayMass(f.mass)} in place of ${sayMass(r.before.mass)}, ${Math.round(100 * r.saved)} % less. ${verdict(f)}`;
}
/** What was tried to make it hold, and what came of it. */
export function sayHeld(r, target) {
    if (r.now.ok) return `It holds that as it is, ${times(Math.min(r.now.safety ?? Infinity, r.now.buckling ?? Infinity))} times over.`;
    if (!r.ways.length) return 'It does not hold that, and no way was found to make it: it wants another shape, or more places that hold it.';
    const least = (w) => Math.min(w.safety ?? Infinity, w.buckling ?? Infinity);
    if (r.best < 0) { const near = r.ways.reduce((a, w) => (least(w) > least(a) ? w : a)); return `It does not hold that, and nothing that was tried makes it hold ${three(target)} times over. The nearest is ${near.say}: ${times(least(near))} times over. The part stays as it was.`; }
    const b = r.ways[r.best];
    return `${cap(b.say)}, it holds ${times(least(b))} times over. It weighs ${sayMass(b.mass)} now, ${sayMass(r.now.mass)} before.`;
}
