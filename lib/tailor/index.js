// lib/tailor/index.js — clothes and sewn things to a person's measure: a pattern drafted, checked, laid
// on its cloth, printed on paper, explained step by step, and hung on a dummy. See README.md.

import { BLOCKS, changed, draft } from './blocks.js';
import { looked, walked } from './checks.js';
import { cm } from './curve.js';
import { Drape } from './drape.js';
import { booklet, hours, shopping, stepSvg, time } from './guide.js';
import { grips, moved, pulled, sound } from './hand.js';
import { layOut, tooLarge } from './lay.js';
import { body, sized } from './measures.js';
import { drawPiece, dxfOf, large, laySvg, nested, pdfOf, sheetOf, svgOf, tiled } from './paper.js';
import { beside, frame, render, show, writePng } from './picture.js';

export { BLOCKS } from './blocks.js';
export { Drape } from './drape.js';
export { Figure } from './figure.js';
export { Jumper, jumper, YARNS } from './knit.js';
export { BEDS, Quilt, quilt, QUILTS } from './quilt.js';
export { Body, body, EASE, FABRICS, fabricOf, LEAST, MEASURES, sized } from './measures.js';
export { Pattern, Piece } from './piece.js';
export { solid, VIEWS } from './picture.js';

export class Garment {
    constructor(plan) {
        /** What it was made from: { block, body, options, fit, fabric, allow, name, fold, alter, moves }. */
        this.plan = { fit: 'easy', allow: 1, ...plan };
        this.pattern = draft(this.plan);
        this.plan.options = this.pattern.options;
        if (plan.alter) plan.alter(this.pattern);
        /** Moves by hand that this draft has no place for any more. */
        this.lost = plan.moves ? moved(this.pattern, plan.moves) : [];
        this.name = this.pattern.name;
        this.body = this.pattern.body;
    }
    /** The same thing changed, by words ('5 cm longer, looser, in linen'), by options, or both. This one stays as it is. */
    change(words, options = {}) {
        if (typeof words === 'object') { options = words; words = ''; }
        const { fit, fabric, ...rest } = options, w = words ? changed(this.plan.block, this.body, this.plan, words) : this.plan;
        return new Garment({ ...this.plan, ...w, ...(fit ? { fit } : {}), ...(fabric ? { fabric } : {}), options: { ...w.options, ...rest } });
    }
    /** For another body. What followed from the measures (a length to the knee) follows from the new ones; what was chosen stays. */
    for(other, name) {
        const b = body(other), k = BLOCKS[this.plan.block], was = k.start(this.body || {}), now = k.start(b), options = Object.fromEntries(Object.entries(this.plan.options).map(([n, v]) => {
            if (v === was[n]) return [n, now[n]];
            // A length changed by so much is as much longer or shorter on the other.
            return [n, n === 'length' && typeof v === 'number' ? v * now[n] / was[n] : v];
        }));
        return new Garment({ ...this.plan, body: b, options, name: name || this.plan.name });
    }
    /** What can be taken hold of on the pattern: edges, corners, the points of darts, a pocket. */
    get grips() { return grips(this.pattern); }
    /**
     * One of its grips pulled by [x, y] cm: { garment, said }. What is sewn to it follows. A hem, sleeves, flare and a neckline change
     * their numbers; anything else is kept in `plan.moves` and made again on every draft. Throws what cannot be.
     */
    pull(grip, by) {
        const { options, moves, said } = pulled(this, grip, by), garment = new Garment({ ...this.plan, options: { ...this.plan.options, ...options }, moves });
        sound(garment.pattern);
        return { garment, said };
    }

    /** The pieces on each cloth there is: { main, lining, interfacing }; `lay` is the main one. */
    get lays() {
        if (this._lays) return this._lays;
        const has = (c) => this.pattern.real.some((q) => q.cuts[c]), out = { main: layOut(this.pattern, { fold: this.plan.fold || 'best' }) };
        for (const [c, fold] of [['lining', 'best'], ['interfacing', 'flat']]) if (has(c)) out[c] = layOut(this.pattern, { cloth: c, fold });
        return (this._lays = out);
    }
    get lay() { return this.lays.main; }
    /** Seams walked against each other: [{ name, one, other, a, b, ease, how, ok }]. */
    get walked() { return walked(this.pattern); }
    /** What was looked at, each a list of faults in sentences: { words, seams, corners, openings, room, grain, order, cloth, problems, ok }. */
    get checks() {
        if (this._checks) return this._checks;
        const c = { ...looked(this.pattern), cloth: Object.values(this.lays).flatMap((l) => tooLarge(this.pattern, l)) }, problems = Object.values(c).flat();
        return (this._checks = { ...c, problems, ok: !problems.length });
    }
    get problems() { return this.checks.problems; }
    get time() { return time(this.pattern, this.plan.practice); }
    get shopping() { return shopping(this); }
    get summary() {
        const p = this.pattern, b = p.body, o = Object.entries(p.options).filter(([, v]) => v !== false && v !== null && v !== 0).map(([n, v]) => `${n} ${v === true ? 'yes' : typeof v === 'number' ? cm(v) : v}`).join(', ');
        return `${p.name}${b ? ` for ${b.name || { woman: 'a woman', man: 'a man', child: 'a child' }[b.kind]}` : ''}${b ? `, ${p.fit}` : ''}, in ${p.fabric.name}: ${o}.`;
    }

    // ---- Paper ----
    /** One piece, or all of them beside each other, in its real size. */
    svg(piece) {
        const p = this.pattern;
        if (!piece) { const s = sheetOf(p, { width: 150 }); return svgOf(s.shapes, { from: [-1, -1], size: [152, s.size[1] + 2], title: p.name }); }
        const shapes = drawPiece(p.get(piece), { allow: p.allow, title: p.name, number: p.real.findIndex((q) => q.name === piece) + 1 }), xs = shapes.flatMap((s) => s.points || []), lo = [0, 1].map((k) => Math.min(...xs.map((v) => v[k])) - 1), hi = [0, 1].map((k) => Math.max(...xs.map((v) => v[k])) + 1);
        return svgOf(shapes, { from: lo, size: [hi[0] - lo[0], hi[1] - lo[1]], title: `${p.name}, ${piece}` });
    }
    /** All pieces for a cutter or a CAD program, in mm: layers CUT, SEW, FOLD, GRAIN, NOTCH, MARK, TEXT. */
    dxf({ width = 150 } = {}) { return dxfOf(sheetOf(this.pattern, { width }).shapes); }
    /** For a printer at home: { pages, size, across, down, tiles, missing }; `paper` A4, letter or A3. */
    tiles(options) { return tiled(this.pattern, options); }
    /** For a copy shop: { pages, size, missing } on A0. */
    sheets(options) { return large(this.pattern, options); }
    /** Either as a PDF: bytes, or with `path` the file. */
    pdf({ paper = 'A4', path, ...options } = {}) { const r = paper === 'A0' ? this.sheets(options) : this.tiles({ paper, ...options }); return pdfOf(r.pages, { size: r.size, title: this.name, path }); }
    /** The pieces on a cloth of `lays`. */
    laySvg(which = 'main') { const l = this.lays[which]; if (!l) throw new RangeError(`tailor: nothing is cut of '${which}'; there are ${Object.keys(this.lays).join(', ')}`); return laySvg(l, { title: which === 'main' ? this.name : `${this.name}, ${which}` }); }

    // ---- Words ----
    /** A drawing for a step, by its name or number from 1. */
    step(which) { const s = this.pattern.steps.find((k, i) => k.id === which || i + 1 === which); if (!s) throw new RangeError(`tailor: there is no step '${which}'; there are ${this.pattern.steps.map((k) => k.id).join(', ')}`); return stepSvg(this.pattern, s); }
    /** Everything for the one who sews it, as HTML. */
    booklet() { return booklet(this, { lays: Object.keys(this.lays).map((n) => this.laySvg(n)) }); }
    /** All of it in plain text: measures, what to buy, pieces, seams, steps, what was found. */
    describe() {
        const p = this.pattern, c = this.checks, t = this.time, out = [this.summary];
        if (p.body) {
            const used = ['height', 'chest', 'waist', 'hip', ...new Set(p.girths.map((g) => g.what))].filter((n, i, l) => l.indexOf(n) === i);
            out.push('Measures in cm (~ is worked out by proportion, not measured):', p.body.describe(used));
            if (p.girths.length) out.push(`Room: ${p.girths.map((g) => `${g.where} ${cm(g.garment - g.body)} cm (${cm(g.garment)} round)`).join(', ')}.`);
        }
        out.push('To buy:', ...this.shopping.map((s) => `  ${s}`));
        out.push(`Pieces, laid ${this.lay.folded ? 'on the cloth folded along its length' : 'on the cloth flat'}, ${Math.round(this.lay.used * 100)} % of it used:`, ...p.real.map((q, i) => `  ${i + 1}. ${q.name}: ${Object.entries(q.cuts).map(([n, k]) => `${k}${n === 'main' ? '' : ` of ${n}`}`).join(', ')}${q.folded ? ', on the fold' : ''}`));
        out.push('Seams (lengths of both edges):', ...this.walked.map((w) => `  ${w.name}: ${cm(w.a)} and ${cm(w.b)}${w.how === 'even' ? (Math.abs(w.ease) > 0.2 ? `, ${cm(Math.abs(w.ease))} eased in` : '') : `, ${w.how}`}`));
        out.push(`Steps (cutting out ${hours(t.cutting)}, sewing ${hours(t.sewing)}):`, ...p.steps.map((s, i) => `  ${i + 1}. ${s.text}`));
        if (p.notes.length) out.push('Good to know:', ...p.notes.map((s) => `  - ${s}`));
        out.push(c.ok ? 'Checked: the seams match, there is room to move, it goes on, the pieces fit on the cloth, and every step can be reached.' : `To be put right:\n${c.problems.map((s) => `  - ${s}`).join('\n')}`);
        return out.join('\n');
    }

    // ---- In the round ----
    /** Sewn and hung: a Drape. It is worked out once, and kept. */
    hang(options) { return options ? new Drape(this.pattern, options) : this._hang || (this._hang = new Drape(this.pattern)); }
    /** From the front, the side and the back beside each other: { width, height, data }. `strain: true` colours it by how it pulls. */
    picture({ views = ['front', 'side', 'back'], ...options } = {}) { const d = this.hang(), pixels = Math.min(...views.map((view) => frame(d, { view, ...options }).scale)); return beside(views.map((view) => render(d, { view, pixels, ...options }))); }
    show(scene, options) { return show(this.hang(), scene, options); }

    /** Into a folder: the text, the booklet, the pattern on A4 (or `paper`) and on A0, as DXF, the pieces on the cloth, and pictures. The paths. */
    write(folder, { paper = 'A4', pictures = true } = {}) {
        const fs = require('fs'), at = (s) => `${folder}/${this.name.replace(/[^\w-]+/g, '-').toLowerCase()}${s}`, out = [], text = (path, s) => { fs.writeFileSync(path, s); out.push(path); };
        fs.mkdirSync(folder, { recursive: true });
        text(at('.txt'), pictures ? `${this.describe()}\n${this.hanging}` : this.describe());
        text(at('-cloth.svg'), this.laySvg());
        text(at('.dxf'), this.dxf());
        out.push(this.pdf({ paper, path: at(`-${paper}.pdf`) }), this.pdf({ paper: 'A0', path: at('-A0.pdf') }));
        const host = document.createElement('div');
        host.style.cssText = 'position:absolute;left:-20000px;top:0;width:178mm;background:#fff;';
        host.innerHTML = this.booklet();
        document.body.append(host);
        try { out.push(bro.pdf.print(host, { path: at('-booklet.pdf'), size: 'A4', margins: '16mm', title: this.name })); } finally { host.remove(); }
        if (pictures) out.push(writePng(at('.png'), this.picture()), writePng(at('-strain.png'), this.picture({ strain: true })));
        return out;
    }
    /** What was seen of it in the round, in words. */
    get hanging() { const r = this.hang().report; return r.words.length ? `Hung on the dummy:\n${r.words.map((s) => `  - ${s}`).join('\n')}` : 'Hung on the dummy, it neither pulls nor sags.'; }
}

/**
 * A garment or another sewn thing: `tailor('skirt', { kind: 'woman', height: 170, waist: 74, hip: 98 }, 'knee length, in linen')`.
 * The last may be options instead: { fit, fabric, allow, fold, name, practice, words, alter, ... } and those of the block.
 * Things that are made for no body take null: `tailor('tote bag', null, { width: 40 })`.
 */
export function tailor(block, of = null, how = {}) {
    if (!BLOCKS[block]) throw new RangeError(`tailor: there is no pattern '${block}'; there are ${Object.keys(BLOCKS).join(', ')}`);
    const { fit, fabric, allow, fold, name, practice, alter, moves, words = '', ...options } = typeof how === 'string' ? { words: how } : how, plan = { block, body: of ? body(of) : null, options };
    for (const [k, v] of Object.entries({ fit, fabric, allow, fold, name, practice, alter, moves })) if (v !== undefined) plan[k] = v;
    const g = new Garment(plan);
    return words ? g.change(words) : g;
}

/**
 * One design in several sizes: { sizes: [[name, Garment]], svg, problems }. `sizes` are bodies, or for a
 * kind the numbers of `sized()`: `grade(shirt, [38, 40, 42])`.
 */
export function grade(garment, sizes) {
    if (!garment.body) throw new TypeError(`tailor: a ${garment.plan.block} has no sizes of a body; give its own numbers`);
    const list = sizes.map((s) => { const b = typeof s === 'number' ? sized(garment.body.kind, s) : body(s), name = b.name || cm(b.chest); return [name, garment.for(b, garment.plan.name ? `${garment.name}, ${name}` : undefined)]; });
    return { sizes: list, get svg() { return nested(list.map(([n, g]) => [n, g.pattern])); }, get problems() { return list.flatMap(([n, g]) => g.problems.map((s) => `${n}: ${s}`)); } };
}
