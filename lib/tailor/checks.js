// lib/tailor/checks.js — what is wrong with a pattern, in sentences: seams that do not match, corners,
// what does not go through an opening, too little room, the grain, and the order of the work.

import { angle, cm, sub } from './curve.js';

const lower = (s) => s[0].toLowerCase() + s.slice(1);

/** Seams walked against each other: [{ name, a, b, ease, how, ok }], lengths of both sides in cm. */
export function walked(p) {
    return p.seams.filter((s) => !s.mirror).map((s) => {
        const [a, b] = p.lengths(s), give = p.fabric.stretch / 100, how = s.gather ? 'gathered' : s.stretch ? 'stretched' : 'even';
        const ok = s.gather ? b / a > 1.1 && b / a < 4.2 : s.stretch ? b >= a - 0.1 && b / a < 1 + Math.max(0.05, give * 0.7) : b - a >= s.ease[0] - 0.01 && b - a <= s.ease[1] + 0.01;
        return { name: s.name, one: `${s.a.piece}.${s.a.edge}`, other: `${s.b.piece}.${s.b.edge}`, a, b, ease: b - a, share: b / a - 1, how, ok };
    });
}
export function seams(p) {
    return walked(p).filter((w) => !w.ok).map((w) => {
        const both = `'${w.one}' is ${cm(w.a)} cm and '${w.other}' ${cm(w.b)} cm`;
        if (w.how === 'gathered') return `${w.name}: ${both}: ${w.b < w.a * 1.1 ? 'there is nothing to gather' : 'that is more than can be gathered; take less fullness or a thinner cloth'}`;
        if (w.how === 'stretched') return `${w.name}: ${both}: ${w.b < w.a ? 'the band is too long and will stand off' : `${p.fabric.name} does not stretch that far`}`;
        if (/armhole/.test(w.name) && w.ease > 0) return `${w.name}: the cap of the sleeve is ${cm(w.ease)} cm (${Math.round(w.share * 100)} %) longer than the armhole; more than ${p.fabric.knit ? 'a little' : 'some 7 %'} makes folds. Make the cap lower or the armhole larger`;
        return `${w.name}: ${both}: ${w.ease > 0 ? 'the second' : 'the first'} is ${cm(Math.abs(w.ease))} cm too long to be sewn to the other`;
    });
}

// The ways out of a corner of a piece, at the start or end of an edge: along the edge, and along its neighbour.
function corner(piece, name, atEnd) {
    const list = [...piece.edges.values()], i = list.findIndex((e) => e.name === name), other = list[(i + (atEnd ? 1 : list.length - 1)) % list.length], line = list[i].line, next = other.line;
    const far = (l, end) => { const at = end ? l[l.length - 1] : l[0], k = end ? l.length - 2 : 1; return sub(l[k], at); };
    return { degrees: angle(far(line, atEnd), far(next, !atEnd)), next: other, ref: `${piece.name}.${other.name}` };
}
/** Right angles at the fold, and edges that run on across a seam without a corner. */
export function corners(p) {
    const out = [];
    for (const q of p.real) for (const e of q.edges.values()) {
        if (!e.fold) continue;
        for (const end of [false, true]) { const c = corner(q, e.name, end); if (Math.abs(c.degrees - 90) > 4 && !(p.options.neckline === 'v' && (c.next.name === 'neck' || (/facing/.test(q.name) && c.next.name === 'inner')))) out.push(`'${q.name}': the edge '${c.next.name}' meets the fold at ${Math.round(c.degrees)}° instead of 90°, and will have a point or a dip in the middle`); }
    }
    // Where the next edges are sewn to each other too, the seam only goes on, as over the crown of a hat.
    const sewn = (a, b) => p.seams.some((s) => { const l = [s.a, s.b].map((r) => `${r.piece}.${r.edge}`); return l.includes(a.ref) && l.includes(b.ref); });
    for (const s of p.seams) {
        if (s.gather || s.paper) continue;
        for (const end of [false, true]) {
            const a = corner(s.a.of, s.a.edge, end !== s.a.back), b = s.mirror ? a : corner(s.b.of, s.b.edge, end !== s.b.back), sum = a.degrees + b.degrees;
            if (a.next.name !== b.next.name || a.next.fold || (!s.mirror && sewn(a, b)) || /^corner/.test(a.next.name) || a.next.centre || (a.next.name === 'neck' && p.options.neckline === 'v')) continue;
            if (Math.abs(sum - 180) > 9) out.push(`Where '${s.name}' ends, the edge '${a.next.name}' has a corner of ${Math.round(sum)}° instead of running on: curve it so that it meets the seam at a right angle`);
        }
    }
    return [...new Set(out)];
}

export function openings(p) { return p.openings.filter((o) => o.size < o.need).map((o) => `${o.what[0].toUpperCase()}${o.what.slice(1)} (${cm(o.need)} cm) does not go through ${o.name}, which is ${cm(o.size)} cm round: it takes ${o.how}`); }

const DOES = { chest: 'to breathe and reach', waist: 'to sit and eat', hip: 'to sit down', thigh: 'to bend the leg', knee: 'to bend the knee', upperArm: 'to bend the arm', wrist: 'to move the hand', neck: 'to swallow and turn', head: 'to pull it on' };
const NAME = { upperArm: 'upper arm' };
export function room(p) {
    return p.girths.filter((g) => g.garment - g.body < g.least - 0.05).map((g) => {
        const has = g.garment - g.body, n = NAME[g.where] || g.where;
        return `At the ${n} there ${has >= 0 ? `is ${cm(has)} cm of room` : `are ${cm(-has)} cm too little`} (${cm(g.garment)} round, the body ${cm(g.body)}): ${g.least > 0 ? `${cm(g.least)} cm are needed ${DOES[g.what] || 'to move'}` : `${p.fabric.name} gives ${cm(-g.least)} cm without pulling hard`}`;
    });
}

/** The way of the grain: what hangs hangs along it, or on the bias when that is meant. */
export function grain(p) {
    const out = [];
    for (const q of p.real) {
        const off = ((q.grain % 180) + 180) % 180, tilt = Math.min(off, 180 - off);
        if (q.bias ? Math.abs(tilt - 45) > 1 : tilt > 1 && Math.abs(tilt - 90) > 1) out.push(`'${q.name}' lies at ${Math.round(tilt)}° to the grain: it will twist and hang askew${Math.abs(tilt - 45) < 10 ? '; if it is meant to be on the bias, say so (bias)' : ''}`);
        else if (!q.bias && Math.abs(tilt - 90) <= 1 && q.drape && !q.stiff && q.layer === 0) out.push(`'${q.name}' lies across the cloth: it hangs along the weft, which is weaker and gives more, and a pattern on the cloth lies on its side`);
    }
    return out;
}

/** The order of the work: what is not there yet, what is forgotten, and what can no longer be laid flat. */
export function order(p) {
    const out = [], done = new Set(), sewn = new Map(), hemmed = new Set(), taken = new Set(), parent = new Map(), shut = new Set();
    const find = (k) => { if (!parent.has(k)) parent.set(k, k); let r = k; while (parent.get(r) !== r) r = parent.get(r); return r; };
    const sides = (q) => (q.folded || Object.values(q.cuts)[0] === 1 ? [q.name] : [`${q.name} left`, `${q.name} right`]);
    const join = (a, b, flat) => { const x = find(a), y = find(b); if (x === y) { if (!flat) shut.add(x); return; } parent.set(x, y); if (shut.has(x)) shut.add(y); };
    const ids = p.steps.map((s) => s.id);
    p.steps.forEach((s, i) => {
        const n = `Step ${i + 1} ('${s.id}')`;
        if (done.has(s.id)) out.push(`${n} is there twice`);
        for (const a of s.after) if (!done.has(a)) out.push(ids.includes(a) ? `${n} comes before '${a}', which it needs` : `${n} needs a step '${a}', and there is none`);
        for (const f of s.flat) if (sides(p.get(f)).some((k) => shut.has(find(k)))) out.push(`${n} cannot be reached: '${f}' has been closed to a tube by then. Do it before the seams that close it`);
        for (const t of s.takes) taken.add(t);
        for (const h of s.hems) { const [q, e] = [h.slice(0, h.lastIndexOf('.')), h.slice(h.lastIndexOf('.') + 1)]; p.get(q).edge(e); if (hemmed.has(h)) out.push(`${n} hems '${h}' a second time`); hemmed.add(h); }
        for (const name of s.sews) {
            const m = p.seams.find((k) => k.name === name);
            if (!m) { out.push(`${n} sews '${name}', and there is no such seam`); continue; }
            if (sewn.has(name)) out.push(`${n} sews '${name}', which step ${sewn.get(name)} has sewn`);
            sewn.set(name, i + 1);
            for (const r of m.mirror ? [m.a] : [m.a, m.b]) {
                if (r.of.takesOf(r.edge).length && !taken.has(r.piece)) out.push(`${n} sews '${name}' before the ${r.of.takesOf(r.edge)[0].kind}s of '${r.piece}' are sewn, and the edges do not match yet`);
                // A hem that was turned up lies in the way of a seam that crosses it.
                for (const h of hemmed) if (h.startsWith(`${r.piece}.`) && !m.paper && [false, true].some((end) => `${r.piece}.${corner(r.of, r.edge, end).next.name}` === h && r.of.edge(h.slice(r.piece.length + 1)).allow > 2 && !m.flat)) out.push(`${n} sews '${name}' across the hem '${h}', which is turned up already`);
            }
            const A = sides(m.a.of), B = sides(m.b.of);
            if (m.paper) continue;
            if (m.mirror) { if (A.length === 2) join(A[0], A[1], m.flat); else if (!m.flat) shut.add(find(A[0])); } else for (const k of [0, 1]) join(A[Math.min(k, A.length - 1)], B[Math.min(k, B.length - 1)], m.flat);
        }
        done.add(s.id);
    });
    for (const s of p.seams) if (!sewn.has(s.name)) out.push(`No step sews '${s.name}'`);
    for (const q of p.real) { if (q.takes.length && !taken.has(q.name)) out.push(`No step sews the ${q.takes[0].kind}s of '${q.name}'`); for (const e of q.edges.values()) if (e.hem && !hemmed.has(`${q.name}.${e.name}`)) out.push(`No step turns in '${q.name}.${e.name}'`); }
    return out;
}

/** All that can be said without cloth: { words, seams, corners, openings, room, grain, order }. */
export const looked = (p) => ({ words: [...p.faults, ...(p.body ? p.body.doubts.map((d) => `The measures: ${lower(d)}`) : [])], seams: seams(p), corners: corners(p), openings: openings(p), room: room(p), grain: grain(p), order: order(p) });
