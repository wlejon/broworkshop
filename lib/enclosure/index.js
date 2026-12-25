// lib/enclosure/index.js — a printed case for given things: boards with their ports, batteries,
// displays, held in a base with a lid, checked, and written as plates for the printer. See README.md.

import { apart, explode, explodedView, machine } from '/lib/mechanism/index.js';
import { duration, print, put, setup } from '/lib/print3d/index.js';
import { build, LIDS, wants } from './case.js';
import { fits, goesTogether, prints, reaches, reads } from './checks.js';
import { layOut, solidOf, thingOf } from './layout.js';
import { words } from './letters.js';

export { BOARDS, boardNamed, PLUGS } from './boards.js';
export { SCREW } from './case.js';
export { words } from './letters.js';

const mm = (v) => String(+v.toFixed(1));
const SIDE = ['front', 'right', 'back', 'left', 'lid', 'floor'];
const side = (v, or = 'lid') => { if (v === undefined) return or; if (!SIDE.includes(v)) throw new RangeError(`enclosure: '${v}' is not a side: ${SIDE.join(', ')}`); return v; };
const COLORS = { base: [0.86, 0.87, 0.88], lid: [0.36, 0.55, 0.72], things: [[0.2, 0.52, 0.32], [0.75, 0.5, 0.25], [0.55, 0.38, 0.62], [0.3, 0.5, 0.6]] };

// Where words and vents go when nobody says: words along the front of the lid, vents behind them over the warmest part.
function dress(plan, o, post) {
    const { cavity: c, things, height } = plan, edge = Math.max(3, post + 1), lo = [c.lo[0] + edge, c.lo[1] + edge], hi = [c.hi[0] - edge, c.hi[1] - edge];
    plan.texts = [].concat(o.text === undefined ? [] : o.text).map((t) => {
        const v = { turn: 0, raised: false, ...(typeof t === 'string' ? { text: t } : t) }, on = side(v.side), wall = on !== 'lid' && on !== 'floor', long = (wall ? (on === 'left' || on === 'right' ? c.hi[1] - c.lo[1] : c.hi[0] - c.lo[0]) : hi[0] - lo[0]) - 2;
        const size = v.size || Math.max(3, Math.min(wall ? height * 0.4 : 9, wall ? Infinity : (hi[1] - lo[1]) / 2, long / words(v.text, { ...v, size: 1 }).width)), mid = on === 'left' || on === 'right' ? (c.lo[1] + c.hi[1]) / 2 : (c.lo[0] + c.hi[0]) / 2, flip = on === 'back' || on === 'left' ? -1 : 1;
        return { ...v, side: on, size, at: v.at || (wall ? [flip * mid, height / 2] : on === 'floor' ? [mid, -(c.lo[1] + c.hi[1]) / 2] : [mid, o.vents === true ? lo[1] + size / 2 : (c.lo[1] + c.hi[1]) / 2]) };
    });
    plan.vents = (o.vents === true ? [{}] : [].concat(o.vents || [])).map((v) => {
        const on = side(v.side), upper = Math.max(lo[1], ...plan.texts.filter((t) => t.side === 'lid' && o.vents === true).map((t) => t.at[1] + t.size / 2 + 3));
        if (v.at && v.size) return { ...v, side: on };
        if (on !== 'lid' && on !== 'floor') { const [a, b] = on === 'left' || on === 'right' ? [c.lo[1], c.hi[1]] : [c.lo[0], c.hi[0]], m = (a + b) / 2 * (on === 'back' || on === 'left' ? -1 : 1); return { ...v, side: on, at: v.at || [m, (o.floor + height) / 2], size: v.size || [(b - a) * 0.6, Math.max(6, (height - o.floor) * 0.4)] }; }
        const hot = things.reduce((a, b) => (b.watts > a.watts ? b : a)), b = hot.boxes[0], from = [Math.max(lo[0], b.lo[0] + 4), Math.max(on === 'lid' ? upper : lo[1], b.lo[1] + 4)], to = [Math.min(hi[0], b.hi[0] - 4), Math.min(hi[1], b.hi[1] - 4)], m = [(from[0] + to[0]) / 2, (from[1] + to[1]) / 2];
        return { ...v, side: on, at: v.at || [m[0], on === 'floor' ? -m[1] : m[1]], size: v.size || [Math.min(60, to[0] - from[0]), Math.min(45, to[1] - from[1])] };
    });
    // Vents that nobody placed are left out of a lid that is too small for them.
    if (o.vents === true) plan.vents = plan.vents.filter((v) => v.size[0] > 6 && v.size[1] > 6);
}

export class Enclosure {
    constructor(things, options) {
        const { lid = 'screws', plastic = 'PETG', printer, quality, screw = 'M3', gap = 1, room = 1, play = 0.4, floor = 2, head = 'pan', thick = head === 'flat' && lid === 'screws' ? 2.6 : 2 } = options, wall = options.wall || (lid === 'slide' ? 2.4 : 2);
        if (!LIDS.includes(lid)) throw new RangeError(`enclosure: a lid is held by ${LIDS.join(', ')}, not '${lid}'`);
        if (lid !== 'screws' && wall < 1.8) throw new RangeError(`enclosure: a lid of the kind '${lid}' needs walls of 1.8 mm or more`);
        if (floor < 1 || thick < 1.2 || wall < 0.8) throw new RangeError('enclosure: walls of 0.8, a floor of 1 and a lid of 1.2 mm are the least');
        if (head !== 'pan' && head !== 'flat') throw new RangeError(`enclosure: a screw's head is pan or flat, not '${head}'`);
        this.setup = { plastic, printer, quality };
        const { plastic: p, slice: { bridge } } = setup(this.setup);
        // A corner no rounder than leaves the wall whole behind a post, or behind a sliding lid's corner.
        const most = lid === 'slide' ? Math.max(0, (Math.SQRT2 * (wall - 1) - 0.8) / 0.414) : 3 * wall;
        this.options = { ...options, lid, screw, head, gap, room, play, floor, thick, wall, plastic: p.name, radius: Math.min(options.radius === undefined ? 4 : options.radius, most) };
        this.things = [].concat(things).map(thingOf);
        if (!this.things.length) throw new RangeError('enclosure: there is nothing to make a case for');
        this.things.forEach((t, i) => { const same = this.things.slice(0, i).filter((k) => k.name === t.name || k.name.startsWith(`${t.name} `)).length; if (same) t.name += ` ${same + 1}`; });
        const o = this.options, ported = this.things.flatMap((t) => t.ports.map((q) => ['front', 'right', 'back', 'left', 'top', 'bottom'][['top', 'bottom'].includes(q.side) ? (q.side === 'top' ? 4 : 5) : (['front', 'right', 'back', 'left'].indexOf(q.side) + t.turn) % 4]));
        const wide = this.things.reduce((n, t) => n + (t.turn % 2 ? t.size[1] - t.size[0] : t.size[0] - t.size[1]), 0) >= 0, w = wants(lid, { plastic: o.plastic, screw, ported, wide });
        const plan = this.plan = layOut(this.things, { wall, floor, lid, gap, room, play, bridge, ...w });
        plan.wants = w;
        dress(plan, o, w.post);
        this.built = build(plan, o);
        this.openings = plan.openings;
        const { outer } = plan;
        /** Outside: [width, depth, height]. */
        this.size = [outer.hi[0] - outer.lo[0], outer.hi[1] - outer.lo[1], this.built.all];
    }

    get base() { return this.built.base; }
    get lid() { return this.built.lid; }
    /** The parts in their places. */
    get solids() { return this._solids || (this._solids = this.things.map((t) => solidOf(t))); }

    /** The pieces to print, each laid as it goes on the bed: [{ name, solid, laid }]. */
    get pieces() {
        if (this._pieces) return this._pieces;
        // A slid lid lies on its underside; the others on their outer face, with what reaches into the case up.
        // `plain` is without the small hooks, which end in an edge as they are meant to, and without words.
        const { bare, bareLid } = this.built, way = [0, 0, this.options.lid === 'slide' ? -1 : 1];
        return (this._pieces = [{ name: 'base', solid: this.base, laid: put(this.base, [0, 0, -1]), plain: put(bare, [0, 0, -1]) }, { name: 'lid', solid: this.lid, laid: put(this.lid, way), plain: put(bareLid, way) }]);
    }

    /** What was looked at, each a list of faults: { fit, plugs, assembly, print, words, ok, problems }. */
    get checks() {
        if (this._checks) return this._checks;
        const it = { things: this.things, built: this.built, solids: this.solids }, { slice } = setup(this.setup);
        const c = { fit: fits(it), plugs: reaches(it), assembly: goesTogether(it), print: prints(this.pieces, this.setup), words: [...reads({ ...this.plan, built: this.built }, slice.width), ...this.built.notes] };
        for (const p of this.pieces) if (!p.solid.check().closed) c.print.push(`${p.name}: ${p.solid.check().problems.join(', ')}`);
        const problems = Object.values(c).flat();
        return (this._checks = { ...c, problems, ok: !problems.length });
    }
    get problems() { return this.checks.problems; }

    /** How much warmer than the room it gets inside, by the watts of its parts, still air and no vents: a rough number. */
    get warmer() {
        const [w, d, h] = this.size, watts = this.things.reduce((n, t) => n + t.watts, 0);
        return { watts, degrees: watts / (10 * (2 * (w * d + w * h + d * h)) * 1e-6), vents: this.built.vented };
    }

    /** What to buy: [{ count, what, for }]. */
    get hardware() { return this.built.hardware; }

    /** Each piece sliced: print3d's Print, by name. */
    prints(options = {}) { return Object.fromEntries(this.pieces.map((p) => [p.name, print(p.laid, { ...this.setup, supports: false, ...options })])); }

    /** The pieces side by side on as many beds as they need: [{ name: solid }]. */
    plates(gap = 6) {
        const { slice } = setup(this.setup), out = [];
        for (const p of this.pieces) {
            const [w, d] = p.laid.bounds.size;
            // Behind or beside what is on the last bed, or on a new one.
            const bed = out[out.length - 1], beside = bed && bed.w + gap + w <= slice.bedX, behind = bed && bed.d + gap + d <= slice.bedY;
            const at = beside ? [bed.w + gap, 0] : behind ? [0, bed.d + gap] : null;
            if (at) { bed.parts.push([p, at]); bed.w = Math.max(bed.w, at[0] + w); bed.d = Math.max(bed.d, at[1] + d); } else out.push({ parts: [[p, [0, 0]]], w, d });
        }
        return out.map((b) => Object.fromEntries(b.parts.map(([p, at]) => { const { min } = p.laid.bounds; return [p.name, p.laid.move(at[0] - min[0] - b.w / 2, at[1] - min[1] - b.d / 2, 0)]; })));
    }

    /** All of it as a lib/mechanism machine, for its views, its steps and its parts list. */
    machine() {
        const m = machine(this.options.name || 'case');
        m.part('base', this.base, { color: COLORS.base, density: 1270, note: 'base, printed' });
        this.things.forEach((t, i) => m.part(t.name, this.solids[i], { color: t.color || COLORS.things[i % COLORS.things.length], density: 1800 }).lock('base', t.name));
        return m.part('lid', this.lid, { color: COLORS.lid, density: 1270, note: 'lid, printed' }).lock('base', 'lid');
    }
    _shifts(m, gap) { return explode(m, { gap, ways: Object.fromEntries([...this.things.map((t) => [t.name, [0, 0, 1]]), ['lid', [0, 0, 1]]]) }); }
    /** Taken apart, `share` of the way (1), to show in a scene: [{ name, solid, color }]. */
    apart(share = 1, gap = 15) { const m = this.machine(); return apart(m, this._shifts(m, gap), { share }); }
    /** The same as a sheet with numbers and a parts list: a CadDrawing. */
    exploded({ gap = 15, ...options } = {}) { const m = this.machine(); return explodedView(m, { shifts: this._shifts(m, gap), ...options }); }

    /** What it is, what to buy, how it goes together and what is wrong with it, to be read by a person. */
    describe() {
        const o = this.options, [w, d, h] = this.size, { checks: c, warmer: t } = this, out = [];
        out.push(`${o.name ? `${o.name}: a` : 'A'} case of ${mm(w)} × ${mm(d)} × ${mm(h)} mm outside for ${this.things.map((k) => k.name).join(', ')}; walls ${mm(o.wall)} mm, floor ${mm(o.floor)} mm, lid ${mm(o.thick)} mm, ${{ screws: 'held by four screws', snaps: 'held by snaps', slide: 'slid in from the right' }[o.lid]}.`);
        const from = this.things.filter((k) => k.memory);
        if (from.length) out.push(`The sizes of ${from.map((k) => k.name).join(', ')} are from memory: hold a ruler to the board, its holes and its ports before printing.`);
        const open = this.openings.map((p) => `${p.name} (${p.side}, ${p.round ? `${mm(p.w)} mm round` : `${mm(p.w)} × ${mm(p.h)}`})`);
        if (open.length) out.push(`Openings: ${open.join('; ')}.`);
        if (this.hardware.length) out.push(`To buy: ${this.hardware.map((k) => `${k.count} ${k.what} for ${k.for}`).join('; ')}. They cut their own thread into the plastic: slowly, and not many times.`);
        if (t.watts > 0) out.push(`At ${mm(t.watts)} W it gets some ${Math.round(t.degrees)} °C warmer inside than the room when it is shut${t.vents ? `; ${mm(t.vents / 100)} cm2 of vents take some of that off` : t.degrees > 20 ? ': give it vents' : ''}. A rough number.`);
        const steps = [...this.things].sort((a, b) => a.zero - b.zero).map((k) => `Put '${k.name}' in from above${{ screws: ' and screw it to its standoffs', snaps: ' and press it over the pegs until they click', fence: ', between the corners on the floor', none: '' }[k.hold]}.`);
        steps.push({ screws: 'Lay the lid on and drive its four screws until they are just tight.', snaps: 'Press the lid on until all snaps click; to open it, press the walls in beside them and lift.', slide: 'Slide the lid in from the right until it clicks; to open it, pull at the notch.' }[o.lid]);
        out.push(...steps.map((s, i) => `${i + 1}. ${s}`));
        const said = (list, good) => (list.length ? list.map((s) => `  - ${s}`).join('\n') : `  ${good}`);
        out.push(c.ok ? 'Checked, and nothing was found wrong:' : 'Checked, and to be put right:');
        out.push(`Room for everything\n${said(c.fit, 'yes')}`, `Plugs reach\n${said(c.plugs, 'yes, with the others in use')}`, `Goes together\n${said(c.assembly, 'yes, from above, and the lid last')}`, `Prints as it is laid\n${said(c.print, 'yes, without supports')}`);
        const notes = this.pieces.flatMap((p) => p.notes || []);
        if (notes.length) out.push(`Good to know\n${said(notes, '')}`);
        if (c.words.length) out.push(`Also\n${said(c.words, '')}`);
        return out.join('\n');
    }

    /** What printing takes, in a line for each piece. */
    printing(options) { return Object.entries(this.prints(options)).map(([n, p]) => `${n}: ${duration(p.seconds)}, ${mm(p.grams)} g of ${p.plastic.name}`).join('\n'); }

    /** Into a folder: each plate as 3MF, the pieces as STEP, the picture and the report. The paths. */
    write(folder) {
        const fs = require('fs'), { cad } = bro, name = (this.options.name || 'case').replace(/[^\w-]+/g, '-').toLowerCase(), at = (s) => `${folder}/${name}${s}`, plates = this.plates(), out = [];
        fs.mkdirSync(folder, { recursive: true });
        plates.forEach((p, i) => out.push(cad.write(at(plates.length > 1 ? `-plate-${i + 1}.3mf` : '-plate.3mf'), p)));
        // STEP takes exact solids alone.
        if (this.pieces.every((p) => p.solid.exact)) out.push(cad.write(at('.step'), { base: this.base, lid: this.lid }));
        out.push(this.exploded().write(at('-parts.svg')));
        fs.writeFileSync(at('.txt'), this.describe());
        out.push(at('.txt'));
        return out;
    }
}

/**
 * A case for some things: a board by its name, or a list of names and of
 * { board | size | solid, at, turn, holes, blocks, ports, hold, lift, ... }.
 */
export const enclosure = (things, options = {}) => new Enclosure(things, options);
