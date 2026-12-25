// lib/joinery/index.js — furniture from boards: outer sizes to boards with real joints, checked,
// with a cut list laid on stock, a drawing for each board and the steps to build it. See README.md.

import { apart, explode, explodedView, machine } from '/lib/mechanism/index.js';
import * as makers from './makers.js';
import { cutList, nest, nestSvg } from './nest.js';
import { movement, sagOf } from './wood.js';
import { Work } from './work.js';

export { cutList, nest, nestSvg, USUAL } from './nest.js';
export { movement, sagOf, WOODS } from './wood.js';
export { Board, Work } from './work.js';

const mm = (v) => String(+v.toFixed(1)), LEAST = 1;    // mm3 that two boards may share before it counts
const COLORS = [[0.8, 0.62, 0.4], [0.72, 0.52, 0.32], [0.85, 0.7, 0.5], [0.66, 0.47, 0.3]];

/** A work, finished: what to look at, to buy, to saw and to do. */
export class Piece {
    constructor(work, options = {}) {
        this.work = work;
        this.name = work.name;
        this.options = options;
    }
    get boards() { return [...this.work.boards.values()]; }
    get solids() { return Object.fromEntries(this.boards.map((b) => [b.name, b.solid])); }
    get cutList() { return this._list || (this._list = cutList(this.work)); }
    /** The boards and sheets to buy, with the pieces on them. */
    get nest() { return this._nest || (this._nest = nest(this.cutList, this.options)); }
    get mass() { return this.boards.reduce((n, b) => n + b.mass, 0); }
    /** What carries something, and how far it sinks: [{ name, sag, limit, ok, words, ... }]. */
    get sagging() {
        return this.work.shelves.map(({ name, foot, ...s }) => {
            const r = sagOf({ wood: this.work.get(name).wood, ...s });
            // A bottom that is glued to a board on edge under it has that to hold it.
            return foot ? { name, ...r, ok: true, sag: 0, words: 'It lies on the plinth.' } : { name, ...r };
        });
    }
    /** Every kind of hardware once: [{ count, what }]. */
    get hardware() { const by = new Map(); for (const h of this.work.hardware) by.set(h.what, (by.get(h.what) || 0) + h.count); return [...by].map(([what, count]) => ({ count, what })); }

    /** What was looked at, each a list of faults in sentences: { fit, assembly, movement, sag, stock, words, ok, problems }. */
    get checks() {
        if (this._checks) return this._checks;
        const w = this.work, list = this.boards, c = { fit: [], assembly: [], movement: [], sag: [], stock: [], words: w.faults.slice() };
        const near = (a, b) => { const p = a.whole, q = b.whole; return [0, 1, 2].every((i) => p.lo[i] < q.hi[i] - 1e-6 && q.lo[i] < p.hi[i] - 1e-6); };
        list.forEach((a, i) => {
            const s = a.solid.check();
            if (!s.closed || s.lumps > 1) c.fit.push(`'${a.name}' ${s.lumps > 1 ? `is cut into ${s.lumps} pieces` : s.problems.join(', ')}`);
            for (const b of list.slice(0, i)) if (near(a, b)) { const v = a.solid.interference(b.solid).volume; if (v > LEAST) c.fit.push(`'${a.name}' and '${b.name}' are in one place (${mm(v)} mm3)`); }
        });
        for (const j of w.joints) {
            const a = w.get(j.a).solid, b = w.get(j.b).solid;
            // Drawn apart along the way it goes in, it must come free.
            if (j.depth > 0) for (const s of [0.3, 0.8]) { const v = a.interference(b.move(j.way.map((k) => k * j.depth * s))).volume; if (v > LEAST) { c.assembly.push(`'${j.b}' does not go into '${j.a}': ${mm(v)} mm3 are in its way`); break; } }
            const m = w.strainOf(j);
            if (j.glued && m > 2) c.movement.push(`'${j.a}' and '${j.b}' are glued across each other over ${mm(j.length)} mm, and one of them moves ${mm(m)} mm more in a year: it splits. Hold it so that it can move`);
        }
        for (const s of this.sagging) if (!s.ok) c.sag.push(`'${s.name}': ${s.words[0].toLowerCase()}${s.words.slice(1)}`);
        for (const n of this.nest.missing) c.stock.push(`'${n}' fits on none of the boards there are`);
        const problems = Object.values(c).flat();
        return (this._checks = { ...c, problems, ok: !problems.length });
    }
    get problems() { return this.checks.problems; }

    /** A sheet for one board, or for one of those that are alike: laid flat, its grain along the sheet, with sizes and where its joints are. */
    drawing(name, { sheet = 'A3', ...options } = {}) {
        const b = this.work.get(name), solid = b.flat, { length: L, width: W, thickness: T } = b.cut, d = bro.cad.drawing(solid, { sheet, title: { name: `${this.name}, ${name}`, material: b.wood.name }, ...options });
        const v = d.standard({ iso: true });
        d.dimension(v.top, [0, 0, T], [L, 0, T], { offset: -10, along: 'x' });
        d.dimension(v.top, [0, 0, T], [0, W, T], { offset: 10, along: 'y' });
        d.dimension(v.front, [0, 0, 0], [0, 0, T], { offset: 10, along: 'y' });
        const same = this.cutList.find((r) => r.names.includes(name)), marks = [...new Set(b.marks.map((m) => m()).filter(Boolean))];
        const lines = [`${mm(L)} × ${mm(W)} × ${mm(T)} mm, ${b.wood.name}, the grain along the length`, ...(same.count > 1 ? [`of one size with ${same.names.filter((n) => n !== name).join(', ')}`] : []), ...marks];
        // Up from the lower left corner.
        lines.forEach((s, i) => d.note(s, [15, d.size[1] - 15 - (lines.length - 1 - i) * 5]));
        return d;
    }

    /** As a lib/mechanism machine, for its views and lists. */
    machine() {
        const m = machine(this.name), [first, ...rest] = this.boards;
        m.part(first.name, first.solid, { color: first.color || COLORS[0], density: first.wood.density });
        rest.forEach((b, i) => m.part(b.name, b.solid, { color: b.color || COLORS[(i + 1) % COLORS.length], density: b.wood.density }).lock(first.name, b.name));
        return m;
    }
    // Every board goes away from the middle, by as much as it is away from it already.
    _shifts(share) {
        const all = this.boards, mid = (b) => b.lo.map((v, i) => (v + b.hi[i]) / 2), lo = [0, 1, 2].map((i) => Math.min(...all.map((b) => b.lo[i]))), hi = [0, 1, 2].map((i) => Math.max(...all.map((b) => b.hi[i])));
        return Object.fromEntries(all.map((b) => [b.name, mid(b).map((v, i) => (v - (lo[i] + hi[i]) / 2) * share)]));
    }
    /** Drawn apart, to show in a scene: [{ name, solid, color }]. */
    apart(share = 0.4) { return apart(this.machine(), this._shifts(share)); }
    /** The same on a sheet with numbers and a list: a CadDrawing. */
    exploded({ share = 0.4, ...options } = {}) { return explodedView(this.machine(), { shifts: this._shifts(share), ...options }); }

    /** All of it for a person: size, what to buy, the cut list, the joints, the steps, and what was found. */
    describe() {
        const w = this.work, all = this.boards, size = [0, 1, 2].map((i) => Math.max(...all.map((b) => b.hi[i])) - Math.min(...all.map((b) => b.lo[i]))), c = this.checks, n = this.nest, out = [];
        out.push(`${this.name}: ${size.map(mm).join(' × ')} mm, ${mm(this.mass)} kg, ${all.length} boards.`);
        const buy = new Map();
        for (const s of n.sheets) buy.set(s.stock, (buy.get(s.stock) || 0) + 1);
        out.push(`To buy: ${[...[...buy].map(([k, v]) => `${v} of ${k}`), ...this.hardware.map((h) => `${h.count} ${h.what}`)].join('; ')}. ${Math.round(n.used * 100)} % of the wood is used.`);
        out.push('Cut list (length along the grain × width × thickness, tenons counted in):', ...this.cutList.map((r) => `  ${r.count} × ${mm(r.length)} × ${mm(r.width)} × ${mm(r.thickness)}  ${r.wood}: ${r.names.join(', ')}`));
        for (const g of n.glued) out.push(`  ${g.names.join(', ')}: glue up from ${g.strips} strips of ${mm(g.width)} mm`);
        const kinds = new Map();
        for (const j of w.joints) { const k = `${j.kind}: ${j.words}`; if (!kinds.has(k)) kinds.set(k, []); kinds.get(k).push(`${j.b} in ${j.a}`); }
        out.push('Joints:', ...[...kinds].map(([k, v]) => `  ${k} (${v.length > 4 ? `${v.slice(0, 3).join(', ')} and ${v.length - 3} more` : v.join(', ')})`));
        const wide = all.filter((b) => !b.wood.sheet && b.width > 150).map((b) => `${b.name} ${mm(movement(b.wood, b.width, w.change))} mm`);
        if (wide.length) out.push(`Over a year these get wider and narrower by some: ${wide.join(', ')}.`);
        out.push(...this.sagging.map((s) => `${s.name}: ${s.words}`));
        out.push('Steps:', ...w.steps.map((s, i) => `  ${i + 1}. ${s}`));
        if (w.advice) out.push(w.advice);
        out.push(c.ok ? 'Checked: the boards fit, the joints go together, nothing is held that must move, and nothing sinks too far.' : `To be put right:\n${c.problems.map((s) => `  - ${s}`).join('\n')}`);
        return out.join('\n');
    }

    /** Into a folder: the report, the boards on their stock, a drawing for each kind of board, the whole drawn apart and as STEP. The paths. */
    write(folder, { as = 'pdf' } = {}) {
        const fs = require('fs'), safe = (s) => s.replace(/[^\w-]+/g, '-').toLowerCase(), at = (s) => `${folder}/${safe(this.name)}${s}`, out = [], text = (path, s) => { fs.writeFileSync(path, s); out.push(path); };
        fs.mkdirSync(folder, { recursive: true });
        text(at('.txt'), this.describe());
        text(at('-stock.svg'), nestSvg(this.nest));
        out.push(this.exploded().write(at(`-apart.${as}`)));
        const done = new Set();
        for (const b of this.boards) {
            // Boards with the same sizes and the same marks share a sheet.
            const key = JSON.stringify([b.cut, b.marks.map((m) => m())]);
            if (!done.has(key)) { done.add(key); out.push(this.drawing(b.name).write(at(`-${safe(b.name)}.${as}`))); }
        }
        if (this.boards.every((b) => b.solid.exact)) out.push(bro.cad.write(at('.step'), this.solids));
        return out;
    }
}

const of = (make) => (options = {}) => { const { stock, kerf, trim, spare, ...rest } = options; return new Piece(make(rest), { stock, kerf, trim, spare }); };
/** A shelf between two sides. */
export const shelf = of(makers.shelf);
/** A table with mortise and tenon, its top free to move. */
export const table = of(makers.table);
/** An open box with dovetails or straight fingers. */
export const box = of(makers.box);
/** A bench to work at, which comes apart. */
export const workbench = of(makers.workbench);
/** A thing of your own: `make(work)` lays its boards and joints, as makers.js does. */
export function piece(name, make, { wood, change, ...options } = {}) { const w = new Work(name, { wood, change }); make(w); return new Piece(w, options); }
