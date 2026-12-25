// lib/circuit/board.js — a board of two layers from a design: parts placed, joined by tracks and vias, copper of the
// ground over the rest, and proof that the copper joins what the design joins.
//
//   const b = board(d, { size: [50, 40], holes: true, places: { J1: { at: [4, 20], turn: 0 } } });
//   b.check();                  // { ok, faults, problems, proof }
//   b.top.save('top.svg');  b.bottom;  b.picture;      // seen from above, from below, both beside each other
//   b.write('out/lamp');        // Gerber, drills, places, parts list, pictures
//
// Lengths are mm, x to the right and y up from the lower left corner, all seen from above.

import { footprint } from './footprints.js';
import { bounds, gap, padPiece, pairs, prove } from './copper.js';
import { isGround } from './design.js';
import { files } from './fab.js';
import { courtOf, onBoard, overlap, place } from './place.js';
import { legend } from './print.js';
import { pour, route } from './route.js';
import { beside, Picture } from './shapes.js';

/** What is laid and kept to unless said: most makers do this at no extra price. */
export const RULES = { track: 0.25, power: 0.5, clear: 0.2, pourClear: 0.25, via: 0.6, drill: 0.3, edge: 0.4, holes: 0.25, ring: 0.13, grid: 0.2, viaCost: 3, rounds: 40, mask: 0.05 };
const OPTIONS = ['size', 'places', 'rules', 'holes', 'pour', 'seed', 'effort', 'text', 'thick', 'wide'];
const mm = (v) => String(Number(v.toFixed(2))), and = (l) => (l.length > 1 ? `${l.slice(0, -1).join(', ')} and ${l[l.length - 1]}` : l[0] || '');

export class Board {
    constructor(d, options = {}) {
        for (const k in options) if (!OPTIONS.includes(k)) throw new RangeError(`circuit: a board has no option '${k}'; there are ${OPTIONS.join(', ')}`);
        const { places = {}, rules = {}, seed = 1, effort = 1, thick = 1.6, wide = [] } = options;
        for (const k in rules) if (!(k in RULES)) throw new RangeError(`circuit: there is no rule '${k}'; there are ${Object.keys(RULES).join(', ')}`);
        for (const k in places) d.part(k);
        this.design = d; this.rules = { ...RULES, ...rules }; this.thick = thick; this.title = options.text ?? d.title;
        const volts = d.volts();
        this.items = [...d.parts.values()].filter((p) => !p.virtual).map((part) => {
            if (!part.fp) throw new RangeError(`circuit: ${part.ref} (${part.def.name}) has no case: give it fp=`);
            const fp = footprint(part.fp), where = { ...part.options, ...places[part.ref] }, have = new Set(fp.pads.map((p) => p.n)), lost = part.pins.filter((p) => !have.has(p.n));
            if (lost.length) throw new RangeError(`circuit: the case ${fp.name} of ${part.ref} has no pad for its pin ${and(lost.map((p) => p.n))}`);
            return { ref: part.ref, part, fp, x: 0, y: 0, turn: where.turn || 0, side: where.side || 'top', edge: !!part.def.connector, fixed: !!where.at, turnFixed: where.turn !== undefined, at: where.at };
        });
        for (const i of this.items) if (i.fixed) { if (i.turn % 90) throw new RangeError(`circuit: ${i.ref} is turned by 0, 90, 180 or 270 degrees`); [i.x, i.y] = i.at; }
        const ground = [...d.nets().keys()].filter(isGround), power = (n) => volts.has(n) || wide.includes(n);
        const nets = [...d.nets().keys()].map((name) => ({ name, width: power(name) ? this.rules.power : this.rules.track }));
        this.arrange(options, { ground, power, seed, effort, lay: () => {
            // The pads where they came to lie, each with the net the design has there.
            this.pads = this.items.flatMap((i) => i.fp.pads.map((p) => {
                const [x, y] = onBoard(i, p.x, p.y), across = i.turn % 180 === 90, net = i.part.nets.get(p.n) ?? null;
                return { ref: i.ref, n: p.n, name: `${i.ref}.${p.n}`, net, x, y, w: across ? p.h : p.w, h: across ? p.w : p.h, shape: p.shape, drill: p.drill, layers: p.drill ? [0, 1] : [i.side === 'top' ? 0 : 1] };
            }));
            const laid = route({ size: this.size, pads: this.pads, holes: this.holes, rules: this.rules, nets });
            this.tracks = laid.tracks; this.vias = laid.vias; this.failed = laid.failed; this.rounds = laid.rounds;
        } });
        const given = { size: this.size, pads: this.pads, holes: this.holes, rules: this.rules }, cover = options.pour === undefined ? ground[0] : options.pour;
        if (cover && !d.nets().has(cover)) throw new RangeError(`circuit: there is no net ${cover} to pour`);
        this.pours = cover ? [0, 1].map((layer) => pour({ ...given, layer, net: cover, tracks: this.tracks, vias: this.vias })) : [];
    }

    /** The size, the holes, the places of the parts and the tracks: without a given size the smallest board of a few that all goes on. */
    arrange({ size, holes }, { ground, power, seed, effort, lay }) {
        const { items } = this, byRef = new Map(items.map((i) => [i.ref, i])), padOf = (i, n) => i.fp.pads.find((p) => p.n === n), nets = [], pulls = [];
        for (const [name, on] of this.design.nets()) {
            const pins = on.filter(({ part }) => byRef.has(part.ref)).map(({ part, pin }) => { const i = byRef.get(part.ref); return [i, padOf(i, pin.n)]; });
            // The ground is everywhere, and a supply is reached from anywhere.
            if (pins.length > 1 && !ground.includes(name)) nets.push({ name, weight: power(name) ? 0.35 : on.some((o) => o.part.def.name === 'crystal') ? 4 : 1, pins });
        }
        // Each capacitor of a supply serves one pin of one chip, the small ones first, since they are for the fast currents.
        const served = new Map();
        this.serves = [];
        for (const c of [...items].sort((a, b) => (a.part.value ?? 0) - (b.part.value ?? 0))) {
            if (c.part.kind !== 'C') continue;
            const ends = c.part.pins.map((p) => c.part.nets.get(p.n)), net = ends.find((n) => n && power(n) && !ground.includes(n));
            if (!net || !ends.some((n) => ground.includes(n))) continue;
            const pins = items.filter((i) => i.part.kind === 'U').flatMap((i) => i.part.pins.filter((p) => i.part.nets.get(p.n) === net && ['supply', 'source', 'ground'].includes(p.role)).map((p) => ({ i, p })));
            if (!pins.length) continue;
            const least = pins.reduce((a, b) => ((served.get(b.p) || 0) < (served.get(a.p) || 0) ? b : a));
            served.set(least.p, (served.get(least.p) || 0) + 1);
            // The current goes round from the pin through the capacitor to the chip's own ground beside it.
            const own = c.part.pins.map((p) => padOf(c, p.n)), hot = own[ends.indexOf(net)], cold = own[1 - ends.indexOf(net)], pin = padOf(least.i, least.p.n), far = (p) => Math.hypot(p.x - pin.x, p.y - pin.y), low = least.i.part.pins.filter((p) => p.role === 'ground' && ground.includes(least.i.part.nets.get(p.n))).map((p) => padOf(least.i, p.n)).sort((a, b) => far(a) - far(b))[0], first = served.get(least.p) === 1;
            c.mate = least.i; c.near = first && !!low;
            pulls.push({ from: [c, hot], to: [least.i, pin], weight: first ? 10 : 1.5 });
            if (low) { pulls.push({ from: [c, cold], to: [least.i, low], weight: first ? 7 : 0.5 }); if (first) this.serves.push({ cap: c, chip: least.i, pin: least.p, pads: [hot, pin, cold, low] }); }
        }
        const area = items.reduce((s, i) => s + (i.fp.court[2] - i.fp.court[0] + 1) * (i.fp.court[3] - i.fp.court[1] + 1), 0), long = Math.max(8, ...items.map((i) => Math.max(i.fp.court[2] - i.fp.court[0], i.fp.court[3] - i.fp.court[1]))), given = !!size;
        const reach = items.filter((i) => i.fixed).map((i) => courtOf(i, 1)), corners = holes === true, at = (w, h) => (corners ? [[3.5, 3.5], [w - 3.5, 3.5], [3.5, h - 3.5], [w - 3.5, h - 3.5]].map(([x, y]) => ({ x, y, d: 3.2 })) : (holes || []).map((o) => ({ d: 3.2, ...o })));
        let high = Math.sqrt((area * 1.5 + (corners ? 200 : 0)) / 1.35);
        for (let k = 0; ; k++) {
            this.size = given ? size : [Math.ceil(Math.max(high * 1.35, long + 3, ...reach.map((b) => b[2]))), Math.ceil(Math.max(high, long + 3, ...reach.map((b) => b[3])))];
            this.holes = at(...this.size);
            const keep = this.holes.map((o) => { const r = o.d / 2 + 1.5; return [o.x - r, o.y - r, o.x + r, o.y + r]; });
            this.crowded = place(items, { size: this.size, nets, pulls, keep, seed, effort });
            // On one that is too small nothing is laid, unless there will be no other.
            const last = given || k === 7;
            if (last || !this.crowded.length) { lay(); if (last || !this.failed.length) break; }
            high *= 1.07;
        }
    }
    /** How far the current of each decoupling capacitor goes round, from the chip's supply pin through it to the chip's ground pin, in mm straight from pad to pad. */
    get loops() {
        const at = (i, p) => onBoard(i, p.x, p.y), far = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
        return this.serves.map(({ cap, chip, pin, pads: [hot, p, cold, low] }) => { const [a, b, c, e] = [at(cap, hot), at(chip, p), at(cap, cold), at(chip, low)]; return { cap: cap.ref, chip: chip.ref, pin: `${pin.n} ${pin.name}`, supply: far(a, b), ground: far(c, e), loop: far(a, b) + far(c, e) + far(a, c) }; });
    }

    // ---- The copper, the rules and the proof ----

    /** All copper as pieces: pads, tracks, vias and what is poured. */
    get copper() {
        if (this._copper) return this._copper;
        const pads = this.pads.map((p) => padPiece(p, { name: p.name })), stroke = (t) => ({ layers: [t.layer], net: t.net, a: t.a, b: t.b, r: t.width / 2 });
        return this._copper = { pads, tracks: this.tracks.map((t) => ({ ...stroke(t), kind: 'track' })), vias: this.vias.map((v) => ({ layers: [0, 1], net: v.net, a: [v.x, v.y], b: [v.x, v.y], r: this.rules.via / 2, kind: 'via' })), pours: this.pours.flatMap((p) => p.strokes.map((t) => ({ ...stroke(t), kind: 'pour' }))) };
    }
    get drills() { return [...this.pads.filter((p) => p.drill).map((p) => ({ x: p.x, y: p.y, d: p.drill, plated: true, name: p.name })), ...this.vias.map((v) => ({ x: v.x, y: v.y, d: this.rules.drill, plated: true, via: true, name: `a via of ${v.net}` })), ...this.holes.map((o) => ({ ...o, plated: false, name: `the hole at ${mm(o.x)}, ${mm(o.y)}` }))]; }

    /**
     * Whether copper joins what the design joins and nothing else, found from what touches what and not from the names
     * the router gave. Without the pour, to see that nothing leans on it alone: proof({ poured: false }).
     */
    proof({ poured = true } = {}) { const c = this.copper; return prove(c.pads, [...c.pads, ...c.tracks, ...c.vias, ...(poured ? c.pours : [])]); }

    /** The rules of the maker, and the proof: { ok, faults: [{ kind, level, says, remedy, refs }], problems, proof }. */
    check() {
        if (this._check) return this._check;
        const faults = [], { rules: r, size: [w, h] } = this, c = this.copper, say = (kind, says, remedy, refs = [], level = 'wrong') => faults.push({ kind, level, says, remedy, refs });
        const all = [...c.pads, ...c.tracks, ...c.vias, ...c.pours], name = (p) => (p.pad ? `pad ${p.name}` : `a ${p.kind === 'pour' ? 'poured area' : p.kind} of ${p.net}`), place = (p) => { const b = bounds(p); return `${mm((b[0] + b[2]) / 2)}, ${mm((b[1] + b[3]) / 2)}`; };
        for (const o of this.crowded) say('place', o.what === 'edge' ? `${o.refs[0]} goes over the edge of the board` : o.what === 'hole' ? `${o.refs[0]} is in the way of a mounting hole` : `${o.refs[0]} and ${o.refs[1]} are in one place (${mm(o.area)} mm2)`, 'Give the board more room, or one of them another place', o.refs);
        for (const f of this.failed) say('open', `No way was found for ${f.net} to ${and(f.pads.map((p) => p.name))}`, 'Give the board more room, move those parts, or lay thinner tracks', f.pads.map((p) => p.ref));
        const near = new Set();
        pairs(all, r.clear, (i, j) => {
            const p = all[i], q = all[j], d = p.net !== null && p.net === q.net ? Infinity : p.pad && q.pad && p.pad.ref === q.pad.ref && p.pad.n === q.pad.n ? Infinity : gap(p, q);
            if (d >= r.clear - 1e-6) return;
            // Pads of one case are as far apart as its maker made them.
            const own = p.pad && q.pad && p.pad.ref === q.pad.ref, key = [name(p), name(q)].sort().join('|');
            if (near.has(key) || (own && d > 0.1)) return;
            near.add(key);
            say(d <= 0 ? 'short' : 'clearance', `${name(p)} and ${name(q)} ${d <= 0 ? 'touch' : `are ${mm(d)} mm apart`} near ${place(p)}; ${mm(r.clear)} mm is the least`, 'Move one of them', [p.pad?.ref, q.pad?.ref].filter(Boolean));
        });
        for (const p of all) { const b = bounds(p), d = Math.min(b[0], b[1], w - b[2], h - b[3]); if (d < Math.min(r.edge, 0.3) - 1e-6 && !near.has(`${name(p)} edge`)) { near.add(`${name(p)} edge`); say('edge', `${name(p)} is ${mm(d)} mm from the edge of the board`, 'Move it inwards by a little', p.pad ? [p.pad.ref] : []); } }
        const holes = this.drills;
        holes.forEach((a, i) => { for (const b of holes.slice(0, i)) { const d = Math.hypot(a.x - b.x, a.y - b.y) - (a.d + b.d) / 2; if (d < r.holes - 1e-6) say('drill', `${a.name} and ${b.name} are drilled ${mm(d)} mm apart; ${mm(r.holes)} mm is the least`, 'Move one of them'); } });
        for (const o of this.holes) for (const p of all) { const d = gap(p, { layers: [0, 1], a: [o.x, o.y], b: [o.x, o.y], r: o.d / 2 }); if (d < r.clear - 1e-6) { say('drill', `${name(p)} is ${mm(d)} mm from the mounting hole at ${mm(o.x)}, ${mm(o.y)}`, 'Move it away', p.pad ? [p.pad.ref] : []); break; } }
        if ((r.via - r.drill) / 2 < r.ring - 1e-9) say('ring', `A via of ${mm(r.via)} mm with a drill of ${mm(r.drill)} mm leaves a ring of ${mm((r.via - r.drill) / 2)} mm; ${mm(r.ring)} mm is the least`, 'Make the via larger or its drill smaller');
        for (const p of this.pads) if (p.drill && (Math.min(p.w, p.h) - p.drill) / 2 < r.ring - 1e-9) say('ring', `The pad ${p.name} has too thin a ring round its hole`, 'Take a larger pad', [p.ref]);
        for (const l of this.loops) if (l.loop > 15) say('decoupling', `${l.cap} is far from what it serves: ${mm(l.loop)} mm round from pin ${l.pin} of ${l.chip} and back to its ground`, 'Give it a place beside that pin', [l.cap, l.chip], 'doubt');
        const proof = this.proof();
        for (const o of proof.open) if (!this.failed.some((f) => f.net === o.net)) say('open', `${o.net} is in ${o.parts.length} pieces: ${o.parts.map((p) => p.slice(0, 4).join(', ')).join(' | ')}`, 'Lay a track between them');
        for (const s of proof.shorts) say('short', `The copper joins ${and(s.nets)}`, 'Look where they touch');
        return this._check = { ok: !faults.some((f) => f.level === 'wrong'), faults, problems: faults.map((f) => `${f.says[0].toUpperCase()}${f.says.slice(1)}. ${f.remedy}.`), proof };
    }

    // ---- What is printed on it ----

    /** Lines of the print on a side, 0 top or 1 bottom, as { d: [[x, y], ...], width }, clear of the pads. */
    legend(layer) { return this.words(layer).lines; }
    /** The print with its words: { lines, words: [{ text, box }], missed }, missed being names there was no room for. */
    words(layer) { if (!this._legend) this._legend = [null, null]; return this._legend[layer] || (this._legend[layer] = legend(this, layer)); }

    // ---- Pictures ----

    side(layer, { scale = 12, copper = true, ground: poured = true } = {}) {
        const [w, h] = this.size, out = [], margin = 6, px = (x, y) => [margin + (layer ? w - x : x) * scale, margin + (h - y) * scale], INK = { board: '#0f5a3a', pour: '#1a7049', track: '#2f9a68', pad: '#d9b45b', print: '#f3f5ef', hole: '#20262b', miss: '#ff5b4a' };
        const line = (a, b, width, stroke, dash) => out.push({ t: 'path', d: [px(...a), px(...b)], stroke, width, dash });
        out.push({ t: 'path', d: [[0, 0], [w, 0], [w, h], [0, h]].map((p) => px(...p)), close: true, fill: INK.board, stroke: '#0a3d28', width: 1 });
        if (copper) {
            if (poured) for (const t of this.pours[layer]?.strokes || []) line(t.a, t.b, t.width * scale + 0.3, INK.pour);
            for (const t of this.tracks) if (t.layer === layer) line(t.a, t.b, t.width * scale, INK.track);
        }
        const dot = (x, y, r, fill) => { const [u, v] = px(x, y); out.push({ t: 'circle', x: u, y: v, r: r * scale, fill }); };
        for (const v of this.vias) { dot(v.x, v.y, this.rules.via / 2, INK.track); dot(v.x, v.y, this.rules.drill / 2, INK.hole); }
        for (const p of this.pads) if (p.layers.includes(layer)) { if (p.shape === 'round') dot(p.x, p.y, p.w / 2, INK.pad); else out.push({ t: 'path', d: [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([i, j]) => px(p.x + i * p.w / 2, p.y + j * p.h / 2)), close: true, fill: INK.pad }); if (p.drill) dot(p.x, p.y, p.drill / 2, INK.hole); }
        for (const o of this.holes) dot(o.x, o.y, o.d / 2, INK.hole);
        for (const l of this.legend(layer)) out.push({ t: 'path', d: l.d.map((p) => px(...p)), stroke: INK.print, width: l.width * scale });
        for (const f of this.failed) for (const p of f.pads) { const near = this.pads.filter((q) => q.net === f.net && q !== p).sort((a, b) => Math.hypot(a.x - p.x, a.y - p.y) - Math.hypot(b.x - p.x, b.y - p.y))[0]; if (near) line([p.x, p.y], [near.x, near.y], 1.5, INK.miss, [5, 3]); }
        return new Picture(w * scale + 2 * margin, h * scale + 2 * margin, out, { title: `${this.title || 'board'}, ${layer ? 'from below' : 'from above'}` });
    }
    get top() { return this.side(0); }
    /** As it is seen when the board is turned over. */
    get bottom() { return this.side(1); }
    get picture() { return beside([this.top, this.bottom]); }

    // ---- What is handed over ----

    /** In numbers: { size, parts, pads, vias, length, layers, share }. */
    get facts() { return { size: this.size, parts: this.items.length, pads: this.pads.length, vias: this.vias.length, length: this.tracks.reduce((s, t) => s + Math.hypot(t.b[0] - t.a[0], t.b[1] - t.a[1]), 0), poured: this.pours.map((p) => p.share), rounds: this.rounds }; }
    describe() {
        const f = this.facts, c = this.check();
        return [`A board of ${mm(f.size[0])} x ${mm(f.size[1])} mm with two layers: ${f.parts} parts, ${f.pads} pads, ${f.vias} vias, ${mm(f.length)} mm of tracks${f.poured.length ? `, the ground poured over ${f.poured.map((s) => `${Math.round(100 * s)}%`).join(' and ')} of its sides` : ''}.`, c.proof.ok ? `The copper joins the ${c.proof.nets} nets of the design and nothing else.` : 'The copper does not join what the design joins.', ...(c.problems.length ? c.problems.map((p) => `- ${p}`) : ['No rule is broken.']), ...(this.loops.length ? [`Round the decoupling capacitors: ${this.loops.map((l) => `${l.cap} ${mm(l.loop)} mm to pin ${l.pin} of ${l.chip}`).join(', ')}.`] : []), ...[0, 1].filter((l) => this.words(l).missed.length).map((l) => `No room to print ${and(this.words(l).missed)} on the ${l ? 'lower' : 'upper'} side.`), 'Land patterns and pin numbers are from memory: hold them against the sheets of the parts before ordering.'].join('\n');
    }
    /** All files for the maker by name: { 'name-F_Cu.gbr': text, ... }. */
    files(name = 'board') { return files(this, name); }
    /** Writes them into a folder, with pictures; a board that is not right only with `force`. The paths. */
    write(folder, { name = (this.design.title || 'board').replace(/[^\w-]+/g, '-').toLowerCase(), force = false } = {}) {
        const c = this.check();
        if (!c.ok && !force) throw new Error(`circuit: the board is not right, so it is not written (force writes it all the same): ${c.problems.slice(0, 5).join(' ')}`);
        const fs = require('fs'), out = [];
        fs.mkdirSync(folder, { recursive: true });
        for (const [file, text] of Object.entries(this.files(name))) { fs.writeFileSync(`${folder}/${file}`, text); out.push(`${folder}/${file}`); }
        out.push(this.top.save(`${folder}/${name}-top.svg`), this.bottom.save(`${folder}/${name}-bottom.svg`));
        fs.writeFileSync(`${folder}/${name}.txt`, this.describe()); out.push(`${folder}/${name}.txt`);
        return out;
    }
    /** The board as a thing for lib/enclosure: its size, its holes and what stands on it. */
    thing(name = this.design.title || 'board') {
        const holes = this.holes.length ? { holes: { diameter: this.holes[0].d, screw: this.holes[0].d >= 3 ? 'M3' : this.holes[0].d >= 2.6 ? 'M2.5' : 'M2', at: this.holes.map((o) => [o.x, o.y]) } } : { flat: true }, block = (i) => { const b = courtOf(i, -0.25); return [i.ref, b[0], b[1], b[2] - b[0], b[3] - b[1], i.fp.high]; };
        const low = this.items.filter((i) => i.side === 'bottom').map((i) => i.fp.high);
        return { name, size: [...this.size, this.thick], under: Math.max(this.items.some((i) => i.fp.through) ? 2.5 : 0.5, ...low), blocks: this.items.filter((i) => i.side === 'top' && i.fp.high > 0).map(block), ...holes };
    }
    /** Which parts share room, as they are placed now. */
    get overlaps() { return overlap(this.items, this.size); }
}

/** A board for a design: { size, places: { ref: { at, turn, side } }, holes, rules, pour, wide, seed, effort, text, thick }. */
export const board = (d, options) => new Board(d, options);
