// lib/enclosure/checks.js — whether a case does what it is for: everything fits, plugs reach,
// it can be put together, and it prints without supports. Each fault is a sentence.

import { examine } from '/lib/print3d/index.js';
import { plugsOf, solidOf } from './layout.js';

const mm = (v) => String(+v.toFixed(1)), LEAST = 0.5;    // mm3 that two solids may share before it counts
const shared = (a, b) => a.interference(b).volume;

/** Is there room for all, with the case open and shut? */
export function fits({ things, built, solids }) {
    const out = [];
    things.forEach((t, i) => {
        for (let j = 0; j < i; j++) { const v = shared(solids[i], solids[j]); if (v > LEAST) out.push(`'${t.name}' and '${things[j].name}' are in one place (${mm(v)} mm3)`); }
        const a = shared(solids[i], built.bare), b = shared(solids[i], built.bareLid);
        if (a > LEAST) out.push(`'${t.name}' does not fit into the base: ${mm(a)} mm3 of it are in a wall or a post`);
        if (b > LEAST) out.push(`'${t.name}' touches the lid (${mm(b)} mm3)`);
    });
    const v = shared(built.base, built.lid);
    if (v > LEAST) out.push(`The lid and the base are in one place (${mm(v)} mm3)`);
    return out;
}

/** Does each plug go in as far as it must, with the others in use? */
export function reaches({ things, built, solids }) {
    const out = [], all = things.flatMap((t, i) => plugsOf(t).map((p) => ({ ...p, of: t.name, i })));
    for (const p of all) {
        const v = shared(p.solid, built.bare) + shared(p.solid, built.bareLid);
        if (v > LEAST) out.push(`The plug for '${p.name}' of '${p.of}' does not reach: the case is in its way (${mm(v)} mm3), and its mouth is ${mm(p.port.buried)} mm behind the outer face`);
        things.forEach((t, j) => { if (j !== p.i && shared(p.solid, solids[j]) > LEAST) out.push(`'${t.name}' is in the way of the plug for '${p.name}' of '${p.of}'`); });
        for (const q of all) if (q !== p && all.indexOf(q) < all.indexOf(p) && q.port.wall === p.port.wall && shared(p.solid, q.solid) > LEAST) out.push(`The plugs for '${q.name}' and '${p.name}' are in each other's way`);
    }
    return out;
}

/**
 * Can it be put together? Each part goes straight down into the open base, the lowest first:
 * all that it passes through is one solid, so nothing is missed. The lid comes from above or
 * from the side, looked at in places along its way. Hooks and ridges spring back and are left out.
 */
export function goesTogether({ things, built, solids }) {
    const out = [], order = things.map((t, i) => i).sort((a, b) => things[a].zero - things[b].zero), there = [];
    for (const i of order) {
        const path = solidOf(things[i], built.all + 5), v = shared(path, built.bare);
        if (v > LEAST) out.push(`'${things[i].name}' cannot be put in from above: ${mm(v)} mm3 of the base are in its way`);
        for (const j of there) if (shared(path, solids[j]) > LEAST) out.push(`'${things[i].name}' cannot be put in: '${things[j].name}' is in its way`);
        there.push(i);
    }
    const slide = built.way[0] !== 0, { size } = built.bareLid.bounds, far = slide ? size[0] : size[2], steps = slide ? [0.02, 0.1, 0.25, 0.5, 0.75, 0.95] : [0.05, 0.15, 0.3, 0.5, 0.75, 0.95];
    for (const s of steps) {
        const lid = built.bareLid.move(built.way.map((v) => v * s * far)), v = shared(lid, built.bare), hit = solids.findIndex((k) => shared(lid, k) > LEAST);
        if (v > LEAST) out.push(`The lid does not go on: ${mm(s * far)} mm from its place it meets the base (${mm(v)} mm3)`);
        if (hit >= 0) out.push(`The lid does not go on: ${mm(s * far)} mm from its place it meets '${things[hit].name}'`);
        if (v > LEAST || hit >= 0) break;
    }
    return out;
}

/** Is each piece whole, and does it print as it is laid? `pieces` are { name, plain }, and get `notes` of what is no fault. */
export function prints(pieces, setup) {
    const out = [];
    for (const p of pieces) {
        const { problems, notes } = examine(p.plain, setup);
        p.notes = notes;
        for (const s of problems) out.push(`${p.name}: ${s[0].toLowerCase()}${s.slice(1)}`);
    }
    return out;
}

/** Words, vents and openings that run into each other, and strokes too thin for the nozzle. */
export function reads({ openings, vents, built, outer }, width) {
    const out = [], box = (o) => (o.text !== undefined ? { at: o.at, w: o.turn % 180 ? o.size : o.width, h: o.turn % 180 ? o.width : o.size } : o.size ? { at: o.at, w: o.size[0], h: o.size[1] } : { at: [o.u, o.z], w: o.w, h: o.h + 2 * (o.peak || 0) });
    const over = (a, b) => a.side === b.side && [0, 1].every((k) => Math.abs(box(a).at[k] - box(b).at[k]) < ([box(a).w, box(a).h][k] + [box(b).w, box(b).h][k]) / 2 + 0.6);
    for (const t of built.texts) {
        if (t.stroke < 2 * width) out.push(`The strokes of '${t.text}' are ${mm(t.stroke)} mm wide, less than two beads: make it larger than ${mm(t.size * 2 * width / t.stroke)} mm`);
        const long = t.turn % 180 ? t.size : t.width, [lo, hi] = t.side === 'left' || t.side === 'right' ? [outer.lo[1], outer.hi[1]] : [outer.lo[0], outer.hi[0]];
        if (long > hi - lo - 2) out.push(`'${t.text}' is ${mm(long)} mm long and the side ${mm(hi - lo)} mm`);
        for (const o of openings) if (over(t, o)) out.push(`'${t.text}' runs into the opening for ${o.name}`);
        for (const v of vents) if (over(t, v)) out.push(`'${t.text}' runs into the vents`);
    }
    for (const v of vents) for (const o of openings) if (over(v, o)) out.push(`The vents run into the opening for ${o.name}`);
    for (const p of built.posts) for (const v of vents) if (v.side === 'lid' && [0, 1].every((k) => Math.abs(p[k] - v.at[k]) < v.size[k] / 2 + 3)) out.push('The vents run into a screw of the lid');
    return out;
}
