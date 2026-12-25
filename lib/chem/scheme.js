// lib/chem/scheme.js: reactions drawn as schemes.
//
//     scheme('salicylic acid + CC(=O)OC(C)=O ->[H2SO4][85 °C, 15 min] aspirin (82%) + acetic acid')
//
// Substances stand between ' + ' and arrows, each a name, a SMILES, a formula, or "a text in quotes", which is written as it is with the
// numbers of formulas set low. ' as ...' gives one a caption, '(82%)' behind it a yield, and a number before it stands for so many.
// Arrows are ->, <=>, <-> and => with [what is over them][and under them]. Any number of steps may follow one another.
//
// The result has the form of a molecule's drawing: { shapes, width, height } for moleculeCanvas, moleculeSVG and paintMolecule.

import { ChemError, formula } from './formula.js';
import { molecule } from './names.js';
import { INK, drawMolecule, widthOf } from './skeletal.js';
import { Molecule } from './smiles.js';

const SOFT = '#5b6270', ARROW = /^(->|<=>|<->|=>)/;

/** Takes a scheme's text apart: [{ parts: [{ what, times, label, yields, said }], arrow: null or { kind, over, under } }], the arrow before the parts, `said` the name as it was given. */
export function readScheme(text) {
    const s = String(text).trim(), steps = [{ arrow: null, parts: [] }];
    let from = 0, at = 0, quoted = false;
    const put = (end) => {
        const raw = s.slice(from, end).trim();
        if (!raw) throw new ChemError(steps.length > 1 && !steps[steps.length - 1].parts.length ? 'something belongs behind the arrow' : 'a substance is missing', s, from);
        steps[steps.length - 1].parts.push(readPart(raw));
    };
    const box = () => {   // [ ... ], with brackets inside it
        if (s[at] !== '[') return '';
        const start = ++at;
        for (let deep = 1; at < s.length; at++) { if (s[at] === '[') deep++; else if (s[at] === ']' && !--deep) return s.slice(start, at++).trim(); }
        throw new ChemError('"]" is missing', s, start - 1);
    };
    while (at < s.length) {
        if (s[at] === '"') quoted = !quoted;
        if (quoted || !/\s/.test(s[at])) { at++; continue; }
        const rest = s.slice(at + 1), arrow = ARROW.exec(rest);
        if (/^\+\s/.test(rest)) { put(at); at += 2; from = at; } else if (arrow) {
            put(at);
            at += 1 + arrow[0].length;
            const over = box(), under = box();
            steps.push({ arrow: { kind: arrow[0], over, under }, parts: [] });
            from = at;
        } else at++;
    }
    if (quoted) throw new ChemError('a quotation mark is missing', s, s.lastIndexOf('"'));
    put(s.length);
    if (steps.length < 2) throw new ChemError('a scheme has an arrow, as in CCO -> CC=O', s);
    return steps;
}
function readPart(raw) {
    let text = raw, label = '', yields = '', times = '';
    const y = /\s\(([^()]*%[^()]*)\)$/.exec(text);
    if (y) { yields = y[1]; text = text.slice(0, y.index).trim(); }
    const l = /\s+as\s+(.+)$/.exec(text);
    if (l) { label = l[1]; text = text.slice(0, l.index).trim(); }
    const n = /^(\d+)\s+(?=\S)/.exec(text);
    if (n) { times = n[1]; text = text.slice(n[0].length); }
    const q = /^"([^"]*)"$/.exec(text);
    let what = q && { text: q[1] };
    // H2SO4 and NaOH are neither names nor SMILES: a formula is written as it is.
    if (!what) try { what = molecule(text); } catch (e) { if (!(e instanceof ChemError)) throw e; try { what = { text: formula(text).toText() }; } catch { throw e; } }
    return { what, times, label, yields, said: q ? q[1] : text };
}

/** A line of text as runs [{ s, low, high }]: the numbers of formulas low, their charges high. */
function runs(text) {
    return text.split(/(\s+|,|;)/).flatMap((word) => {
        if (!/^\d*[A-Z([]/.test(word)) return [{ s: word }];
        let body = word, charge = '';
        const ion = /[+-]$/.test(word) && !word.endsWith(')-');
        if (ion) { try { const f = formula(word.replace(/^\d+/, '')), c = Math.abs(f.charge), t = f.toText().replace(/\^.*$/, ''); if (f.charge) { body = (/^\d+/.exec(word) || [''])[0] + t; charge = `${c > 1 ? c : ''}${f.charge > 0 ? '+' : '\u2212'}`; } } catch (e) { if (!(e instanceof ChemError)) throw e; } }
        const out = [];
        for (const m of body.matchAll(/([A-Za-z)\]])(\d+)|[^\d]|\d+/g)) { if (m[2]) out.push({ s: m[1] }, { s: m[2], low: true }); else out.push({ s: m[0] }); }
        if (charge) out.push({ s: charge, high: true });
        return out;
    }).reduce((l, r) => { const last = l[l.length - 1]; if (!r.s) return l; if (last && !last.low === !r.low && !last.high === !r.high) last.s += r.s; else l.push({ ...r }); return l; }, []);
}
const wide = (list, size) => list.reduce((w, r) => w + widthOf(r.s, r.low || r.high ? size * 0.72 : size), 0);
/** A line about the middle x, on the line y, as shapes. */
function written(text, x, y, size, fill) {
    const list = runs(text), out = [];
    let left = x - wide(list, size) / 2;
    for (const r of list) { const sz = r.low || r.high ? size * 0.72 : size, w = widthOf(r.s, sz), base = y + (r.low ? size * 0.2 : r.high ? -size * 0.4 : 0); out.push({ t: 'text', x: left, y: base, s: r.s, size: sz, fill, box: [left, base - sz * 0.74, left + w, base + sz * 0.04] }); left += w; }
    return out;
}
/** Text in lines no wider than `most` where it can be cut: after commas first, else between words. */
function lines(text, size, most) {
    const out = [];
    for (const piece of text.split(/\s*;\s*|\n/)) {
        let line = '';
        for (const w of piece.split(/\s+/)) { const next = line ? `${line} ${w}` : w; if (line && wide(runs(next), size) > most) { out.push(line); line = w; } else line = next; }
        if (line) out.push(line);
    }
    return out;
}
const moved = (shapes, dx, dy) => { const go = (p) => [p[0] + dx, p[1] + dy]; return shapes.map((s) => (s.a ? { ...s, a: go(s.a), b: go(s.b) } : s.points ? { ...s, points: s.points.map(go) } : { ...s, x: s.x + dx, y: s.y + dy, ...(s.box ? { box: [s.box[0] + dx, s.box[1] + dy, s.box[2] + dx, s.box[3] + dy] } : {}) })); };

// Each block is { w, up, down, shapes }: drawn about the line y = 0 from x = 0, `up` and `down` the room it takes on either side.
function substance({ what, times, label, yields }, { bond, size, most }) {
    let shapes, w, up, down;
    // One atom with its hydrogens is written as it is spoken of: H2O, NH3.
    const [a, second] = what.atoms || [], many = a && a.h > 1 ? a.h : '';
    if (a && !second && a.h && !a.charge && !a.iso) what = { text: ['O', 'S', 'F', 'Cl', 'Br', 'I'].includes(a.el) ? `H${many}${a.el}` : `${a.el}H${many}` };
    if (what instanceof Molecule) { const d = drawMolecule(what, { bond, width: most, margin: 4 }); w = d.width; up = down = d.height / 2; shapes = moved(d.shapes, 0, -up); } else { const l = runs(what.text), big = size * 1.25; w = wide(l, big); up = down = big * 0.6; shapes = written(what.text, w / 2, big * 0.36, big, INK); }
    if (times) { const n = widthOf(times, size * 1.25) + size * 0.4; shapes = [...written(times, n / 2 - size * 0.2, size * 0.45, size * 1.25, INK), ...moved(shapes, n, 0)]; w += n; }
    const below = [...lines(label, size, Math.max(w, 150)).map((s) => [s, SOFT]), ...(yields ? [[yields, INK]] : [])], full = Math.max(w, ...below.map(([s]) => wide(runs(s), size)));
    shapes = moved(shapes, (full - w) / 2, 0);
    below.forEach(([s, fill], i) => shapes.push(...written(s, full / 2, down + size * (1.35 + 1.3 * i), size, fill)));
    return { w: full, up, down: down + (below.length ? size * (0.5 + 1.3 * below.length) : 0), shapes };
}
function plus(size) { const r = size * 0.42, w = size * 2.2, line = (a, b) => ({ t: 'line', a, b, width: 1.6, stroke: INK }); return { w, up: r, down: r, shapes: [line([w / 2 - r, 0], [w / 2 + r, 0]), line([w / 2, -r], [w / 2, r])] }; }
function arrow({ kind, over, under }, size) {
    const above = lines(over, size, 170), below = lines(under, size, 170), w = Math.max(64, ...[...above, ...below].map((s) => wide(runs(s), size) + 26)), shapes = [], x0 = 6, x1 = w - 6;
    const line = (a, b) => shapes.push({ t: 'line', a, b, width: 1.5, stroke: INK }), tip = (x, y, way, half = 0) => shapes.push({ t: 'wedge', fill: INK, points: [[x, y], [x - way * 9, half > 0 ? y : y - 4], [x - way * 7, y], [x - way * 9, half < 0 ? y : y + 4]] });
    let gap = 0;
    if (kind === '->') { line([x0, 0], [x1 - 6, 0]); tip(x1, 0, 1); } else if (kind === '<->') { line([x0 + 6, 0], [x1 - 6, 0]); tip(x0, 0, -1); tip(x1, 0, 1); } else if (kind === '<=>') { gap = 3; line([x0, -gap], [x1 - 6, -gap]); tip(x1, -gap, 1, -1); line([x0 + 6, gap], [x1, gap]); tip(x0, gap, -1, 1); } else { gap = 3; line([x0, -gap], [x1 - 5, -gap]); line([x0, gap], [x1 - 5, gap]); line([x1 - 10, -8], [x1, 0]); line([x1 - 10, 8], [x1, 0]); gap = 6; }
    above.forEach((s, i) => shapes.push(...written(s, w / 2, -gap - size * (0.55 + 1.3 * (above.length - 1 - i)), size, INK)));
    below.forEach((s, i) => shapes.push(...written(s, w / 2, gap + size * (1.2 + 1.3 * i), size, INK)));
    return { w, up: Math.max(8, gap + size * (above.length ? 0.4 + 1.3 * above.length : 0)), down: Math.max(8, gap + size * (below.length ? 0.4 + 1.3 * below.length : 0)), shapes };
}

/**
 * The drawing of a scheme, given as its text or as readScheme gives it: { shapes, width, height, steps }. `bond` is the length of a
 * bond in pixels, `size` that of the letters at the arrows; past `width` it goes on in a new row, which begins with an arrow or a plus.
 */
export function scheme(text, { width = 900, bond = 28, size = 13, margin = 14 } = {}) {
    const steps = typeof text === 'string' ? readScheme(text) : text, most = width - 2 * margin, groups = [];
    for (const { arrow: a, parts } of steps) parts.forEach((p, i) => {
        const blocks = [...(i ? [plus(size)] : a ? [arrow(a, size)] : []), substance(p, { bond, size, most: most * 0.8 })];
        // An arrow keeps the first of its products beside it, a plus what it adds, unless the row is too narrow for both.
        if (blocks.reduce((s, b) => s + b.w + 6, 0) > most) groups.push(...blocks.map((b) => [b])); else groups.push(blocks);
    });
    const rows = [[]];
    let x = 0;
    for (const g of groups) { const w = g.reduce((s, b) => s + b.w + 6, 0); if (x && x + w > most) { rows.push([]); x = 0; } rows[rows.length - 1].push(...g); x += w; }
    const shapes = [];
    let y = margin, right = 0;
    for (const row of rows) {
        const up = Math.max(...row.map((b) => b.up)), down = Math.max(...row.map((b) => b.down));
        let left = margin;
        for (const b of row) { shapes.push(...moved(b.shapes, left, y + up)); left += b.w + 6; }
        right = Math.max(right, left - 6); y += up + down + 18;
    }
    return { shapes, width: Math.ceil(right + margin), height: Math.ceil(y - 18 + margin), steps };
}
