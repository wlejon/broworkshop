// lib/assembly/order.js — in what order it goes together. It is taken apart: a part that comes
// out along a straight way past all that is still there, whose screws a tool can turn, was
// put in last. What only comes out along with others is a piece to be made beforehand.

import { across, add, between, dot, mul, place, turn } from '../mechanism/pose.js';
import { shared } from './touch.js';
import { fingers, toolsFor } from './tools.js';

const WORLD = [[0, 0, 1], [1, 0, 0], [-1, 0, 0], [0, -1, 0], [0, 1, 0], [0, 0, -1]];
const FROM = ['from above', 'from the right', 'from the left', 'from the front', 'from behind', 'from below'];
const HELD = new Set(['screw', 'nut', 'lock nut', 'washer', 'insert', 'knob']);

function boxOf(solid, pose) {
    const { min, max } = solid.bounds, lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
    for (let c = 0; c < 8; c++) place(pose, [c & 1 ? max[0] : min[0], c & 2 ? max[1] : min[1], c & 4 ? max[2] : min[2]]).forEach((v, i) => { lo[i] = Math.min(lo[i], v); hi[i] = Math.max(hi[i], v); });
    return { lo, hi };
}
const list = (names) => (names.length < 2 ? names.join('') : `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`);
const quoted = (names) => list(names.map((n) => `'${n}'`));
const plural = (word, n) => (n === 1 ? word : `${word}s`);
export const wayWords = (way) => { const i = WORLD.findIndex((w) => dot(w, way) > 0.999); return i < 0 ? `along the slant ${way.map((v) => +v.toFixed(2)).join(', ')}` : FROM[i]; };

class Plan {
    constructor(asm, { ways = {}, first, tools = true } = {}) {
        this.asm = asm;
        this.poses = asm.assemble().state.poses;
        this.parts = new Map([...asm.parts.values()].filter((p) => p.solid).map((p, i) => [p.name, { p, i, pose: this.poses[p.name], box: boxOf(p.solid, this.poses[p.name]) }]));
        this.names = [...this.parts.keys()];
        this.ways = ways;
        this.tools = tools;
        this.base = first || (this.names.find((n) => asm.get(n).fixed) || this.names[0]);
        if (!this.parts.has(this.base)) throw new RangeError(`assembly.order: there is no part '${this.base}' to begin with`);
        this.known = new Map();
        this.hints = [];
        this.faults = [];
        // What goes with what: mates and bolts.
        this.beside = new Map(this.names.map((n) => [n, new Set()]));
        const joined = (a, b) => { if (a !== b && this.parts.has(a) && this.parts.has(b)) { this.beside.get(a).add(b); this.beside.get(b).add(a); } };
        for (const m of asm.mates) if (m.a) joined(m.a.part, m.b.part);
        for (const [a, b] of asm.pressed) joined(a, b);
        // What has to be out before a part can go: what holds it, and what sits on it.
        this.after = new Map(this.names.map((n) => [n, new Set()]));
        for (const p of asm.parts.values()) if (p.rides && this.after.has(p.rides)) this.after.get(p.rides).add(p.name);
        this.set = new Map();
        for (const b of asm.bolts) for (const s of b.sets) {
            for (const n of b.parts) if (this.after.has(n)) this.after.get(n).add(s.screw);
            for (const n of [s.nut, s.under]) if (n) this.after.get(s.screw).add(n);
            if (s.washer) this.after.get(s.washer).add(s.screw);
            for (const n of Object.values(s)) this.set.set(n, s);
        }
    }

    // The ways a part may come out, the likeliest first.
    waysOf(name) {
        if (this.ways[name]) return [bro.cad.direction(this.ways[name])];
        const { p, pose } = this.parts.get(name), out = [], put = (d) => { if (!out.some((o) => dot(o, d) > 0.9999)) out.push(d); };
        if (HELD.has(p.what)) return [turn(pose.q, [0, 0, 1])];
        for (const m of this.asm.mates) if (m.a && m.a.dir && (m.a.part === name || m.b.part === name)) { const d = turn(this.poses[m.a.part].q, m.a.dir); put(m.b.part === name ? d : mul(d, -1)); put(m.b.part === name ? mul(d, -1) : d); }
        out.sort((a, b) => b[2] - a[2]);
        WORLD.forEach(put);
        return out;
    }

    // The axis along which two parts that share a place slide or screw apart, or null for any.
    axisOf(a, b) {
        for (const n of [a, b]) { const { p, pose } = this.parts.get(n); if (HELD.has(p.what) || p.what === 'pin' || p.what === 'bearing' || p.what === 'bush') return turn(pose.q, [0, 0, 1]); }
        const m = this.asm.mates.find((k) => k.a && k.a.dir && !k.a.flat && ((k.a.part === a && k.b.part === b) || (k.a.part === b && k.b.part === a)));
        return m ? turn(this.poses[m.a.part].q, m.a.dir) : null;
    }

    /** Whether one part is in another's way along a direction, as far as `most`; `off`, when it is `off` from its place to begin with. */
    blocks(name, way, other, most = Infinity, off = null) {
        const key = `${name}\n${way.map((v) => Math.round(v * 1e4)).join()}\n${other}${most < Infinity ? `\nto ${most.toFixed(2)}` : ''}${off ? `\noff ${off.map((v) => v.toFixed(2)).join()}` : ''}`;
        if (this.known.has(key)) return this.known.get(key);
        const { p, pose: home, box: own } = this.parts.get(name), b = this.parts.get(other), a = off ? { p, pose: { q: home.q, p: add(home.p, off) }, box: { lo: add(own.lo, off), hi: add(own.hi, off) } } : { p, pose: home, box: own };
        let hit = false;
        if (!off && this.asm.sharing(name, other)) { const axis = this.axisOf(name, other); hit = !!axis && Math.abs(dot(axis, way)) < 0.9999; } else {
            // From where to where their boxes meet on the way.
            let from = 0, to = most;
            for (let i = 0; i < 3; i++) {
                const near = b.box.lo[i] - a.box.hi[i], far = b.box.hi[i] - a.box.lo[i];
                if (Math.abs(way[i]) < 1e-9) { if (near > -1e-6 || far < 1e-6) to = -1; continue; }
                const s = near / way[i], t = far / way[i];
                from = Math.max(from, Math.min(s, t));
                to = Math.min(to, Math.max(s, t));
            }
            if (to > from) {
                const long = Math.abs(dot(a.box.hi.map((v, i) => v - a.box.lo[i]), way.map(Math.abs))), step = Math.max(Math.min(12, Math.max(1.2, long / 10)), (to - from) / 40), at = [0.4];
                for (let s = Math.max(1.5, from + step / 2); s < to; s += step) at.push(s);
                // What shares a place where they stand is said elsewhere, and is not in the way.
                let still;
                hit = at.some((s) => {
                    const c = s < from || s > to ? null : shared(a.p.solid, { q: a.pose.q, p: add(a.pose.p, way, s) }, b.p.solid, b.pose, { volume: 0.05 });
                    if (!c) return false;
                    if (still === undefined) still = shared(a.p.solid, a.pose, b.p.solid, b.pose);
                    return !still || c.volume > 1.5 * still.volume;
                });
            }
        }
        this.known.set(key, hit);
        return hit;
    }

    /** A tool with room on a fastener: its name, or null. */
    toolOn(name, there) {
        const { p, pose } = this.parts.get(name), others = there.filter((n) => n !== name);
        if (!p.drive) return '';
        // A tool goes round the end of what the fastener is on.
        const set = this.set.get(name), own = (n) => (set && Object.values(set).includes(n)) || (this.asm.sharing(name, n) && (p.drive.hand || this.parts.get(n).p.what === 'rod'));
        const near = others.filter((n) => this.parts.get(n).p.what !== 'washer' && !own(n));
        for (const [t, tool] of toolsFor(p.drive, p.top || 0).entries()) for (const [i, make] of tool.places.entries()) {
            const free = near.every((n) => {
                const key = `${name}\ntool ${t} ${i}\n${n}`;
                if (!this.known.has(key)) { const b = this.parts.get(n); this.known.set(key, make().some((s) => shared(s, pose, b.p.solid, b.pose))); }
                return !this.known.get(key);
            });
            if (free) return tool.name;
        }
        return null;
    }
    // Whether fingers can hold something small as it goes in.
    held(name, way, there) {
        const { p, box } = this.parts.get(name), size = box.hi.map((v, i) => v - box.lo[i]);
        if (Math.max(...size) > 40 || p.what === 'screw' || p.what === 'insert' || (p.what === 'washer' && this.set.get(name) && this.set.get(name).washer === name)) return true;
        const mid = box.lo.map((v, i) => (v + box.hi[i]) / 2), pose = { p: add(mid, way, dot(size, way.map(Math.abs)) / 2), q: between([0, 0, 1], way) };
        return there.every((n) => n === name || !shared(fingers(), pose, this.parts.get(n).p.solid, this.parts.get(n).pose));
    }

    // Whether what is left hangs together without a part.
    whole(there, without) {
        const left = there.filter((n) => n !== without);
        if (left.length < 2) return true;
        const seen = new Set([left[0]]), todo = [left[0]], can = new Set(left);
        while (todo.length) for (const n of this.beside.get(todo.pop())) if (can.has(n) && !seen.has(n)) { seen.add(n); todo.push(n); }
        // Parts that no mate says anything about do not count.
        return left.every((n) => seen.has(n) || !this.beside.get(n).size);
    }

    // The way out of a part past all the others, or null.
    out(name, there) {
        if ([...this.after.get(name)].some((n) => there.includes(n))) return null;
        const others = there.filter((n) => n !== name), ways = this.waysOf(name), straight = ways.find((way) => !others.some((n) => this.blocks(name, way, n)));
        if (straight || !HELD.has(this.parts.get(name).p.what)) return straight || null;
        // A screw or a nut comes off its place, and is then taken away to a side.
        const { box } = this.parts.get(name);
        return ways.find((way) => {
            const long = dot(box.hi.map((v, i) => v - box.lo[i]), way.map(Math.abs)), sides = across(way).flatMap((d) => [d, mul(d, -1)]);
            return [2, 12, 35].some((more) => { const go = long + more, off = mul(way, go); return !others.some((n) => this.blocks(name, way, n, go)) && sides.some((d) => !others.some((n) => this.blocks(name, d, n, Infinity, off))); });
        }) || null;
    }

    /** Takes a set of parts apart down to `base`: the entries, the first to come out first. */
    apart(there, base) {
        const out = [];
        let last = null;
        there = there.slice();
        while (there.length > 1) {
            // All of one bolt; then what is loose already, so that each part is screwed on before the next one comes; of those, what was thought of last.
            const rank = (n) => { const { p, i } = this.parts.get(n); return (p.bolt && p.bolt === last ? 1e6 : 0) + (HELD.has(p.what) ? 0 : 1e4) + i; };
            const waiting = there.filter((n) => n !== base).sort((a, b) => rank(b) - rank(a));
            let best = null;
            for (const name of waiting) {
                const way = this.out(name, there);
                if (!way) continue;
                const set = this.set.get(name), nut = set && set.nut === name;
                let tool = '';
                if (this.tools && this.parts.get(name).p.drive && !(set && set.screw === name && set.nut)) {
                    tool = this.toolOn(name, there);
                    // A nut and its screw are held at the same time.
                    if (tool && nut) { const other = this.toolOn(set.screw, there); tool = other ? `${other} and a ${tool}` : null; }
                }
                const joined = this.whole(there, name), cost = (tool === null ? 2 : 0) + (joined ? 0 : 1);
                if (!best || cost < best.cost) best = { name, way, tool, cost };
                if (!cost) break;
            }
            // Something that comes out along with others is better than a screw that no tool gets to.
            const piece = !best || best.tool === null ? this.piece(there, base) : null;
            if (piece) {
                const inner = piece.names.includes(base) ? base : piece.names[0];
                out.push({ parts: piece.names, way: piece.way, sub: this.apart(piece.names, inner), first: inner });
                there = there.filter((n) => !piece.names.includes(n));
                last = null;
                continue;
            }
            if (!best) {
                const name = waiting[0], why = this.waysOf(name).map((w) => there.filter((n) => n !== name && this.blocks(name, w, n))).sort((a, b) => a.length - b.length)[0] || [];
                const held = [...this.after.get(name)].filter((n) => there.includes(n));
                this.faults.push(`${quoted([name])} does not go in along any straight way${why.length || held.length ? `: ${quoted((why.length ? why : held).slice(0, 4))} ${(why.length ? why : held).length > 1 ? 'are' : 'is'} in its way` : ''}`);
                best = { name, way: this.waysOf(name)[0], tool: '' };
            }
            const { p } = this.parts.get(best.name);
            if (best.tool === null) this.faults.push(`no ${toolsFor(p.drive, p.top || 0).map((t) => t.name).filter((n, i, a) => a.indexOf(n) === i).join(' or ')} gets to '${best.name}'${this.set.get(best.name) && this.set.get(best.name).nut === best.name ? ' and its screw' : ''}`);
            else if (this.tools && !this.held(best.name, best.way, there)) this.hints.push(`'${best.name}' goes where fingers do not: hold it with a magnet or with tweezers`);
            out.push({ parts: [best.name], way: best.way, tool: best.tool || '' });
            there = there.filter((n) => n !== best.name);
            last = p.bolt;
        }
        return out;
    }

    // The fewest parts that come out together: whatever is in their way, or holds them, comes along.
    piece(there, base) {
        let best = null;
        for (const start of there) {
            if (start === base || HELD.has(this.parts.get(start).p.what)) continue;
            for (const way of this.waysOf(start)) {
                const set = new Set([start]), todo = [start];
                let all = true;
                while (todo.length && all) {
                    const n = todo.pop();
                    for (const o of there) if (!set.has(o) && (this.after.get(n).has(o) || this.blocks(n, way, o))) {
                        if (o === base || (best && set.size + 1 >= best.names.length)) { all = false; break; }
                        set.add(o);
                        todo.push(o);
                    }
                }
                if (all && set.size > 1) best = { names: there.filter((n) => set.has(n)), way };
            }
        }
        return best;
    }

    // ── Said ────────────────────────────────────────────────────────────────

    // Entries from the last out to the first, those of one bolt as one, with their words.
    steps(entries, base, name) {
        const out = [], there = [base];
        for (const e of entries.slice().reverse()) {
            const { p } = this.parts.get(e.parts[0]), key = e.sub ? null : p.bolt ? `${p.bolt} ${p.what === 'insert'}` : null, last = out[out.length - 1];
            if (key && last && last.key === key) { last.parts.push(...e.parts); last.ways[e.parts[0]] = e.way; last.tool = last.tool || e.tool; } else {
                if (e.sub) { const inner = this.steps(e.sub, e.first, e.first); out.push(...inner); }
                out.push({ key, parts: e.parts.slice(), ways: Object.fromEntries(e.parts.map((n) => [n, e.way])), tool: e.tool || '', piece: e.sub ? e.first : null, there: there.slice(), of: name });
            }
            there.push(...e.parts);
        }
        for (const s of out) if (!s.text) s.text = this.words(s);
        return out;
    }
    words(s) {
        const { p } = this.parts.get(s.parts[0]), way = Object.values(s.ways)[0], by = [...new Set(s.parts.flatMap((n) => [...this.beside.get(n)]))].filter((n) => s.there.includes(n) && !HELD.has(this.parts.get(n).p.what)).slice(0, 3), on = by.length ? by : [s.there[0]];
        if (s.piece) return `Put the piece made on '${s.piece}' (${list(s.parts.filter((n) => !HELD.has(this.parts.get(n).p.what)).map((n) => `'${n}'`))}) on ${quoted(on)}, ${wayWords(way)}.`;
        if (!p.bolt) return `Put '${p.name}'${p.note && p.note !== p.name && p.bought ? ` (${p.note})` : ''} on ${quoted(on)}, ${wayWords(way)}.`;
        const b = this.asm.bolts.find((k) => k.name === p.bolt), of = (what) => s.parts.map((n) => this.parts.get(n).p).filter((q) => what.includes(q.what)), inserts = of(['insert']), screws = of(['screw']), nuts = of(['nut', 'lock nut']), washers = of(['washer']);
        if (inserts.length && !screws.length) return `Melt ${inserts.length} ${plural('insert', inserts.length)} ${b.size} into '${b.into}' until ${inserts.length > 1 ? 'they are' : 'it is'} level, ${wayWords(way)}: a soldering iron at the plastic's printing temperature.`;
        const n = screws.length || nuts.length, tapped = !['nut', 'lock nut'].includes(b.into), what = screws.length ? `${n} ${plural('screw', n)} ${screws[0].note}` : `${n} ${plural(b.into, n)} ${b.size}`;
        const through = b.parts.slice(0, tapped ? -1 : undefined), tight = !b.hold ? `turn until ${quoted(b.parts)} move without play and no further` : `tighten to ${b.torque < 1000 ? (b.torque / 1000).toFixed(2) : (b.torque / 1000).toFixed(1)} N m${n > 3 ? ', crosswise, in two goes' : ''}`;
        return `Put ${what} through ${quoted(through)}${tapped ? ` into '${b.into}'` : nuts.length && screws.length ? ` with a ${b.into}${n > 1 ? ' each' : ''}` : ''}, ${wayWords(turn(this.parts.get((screws[0] || nuts[0] || p).name).pose.q, [0, 0, 1]))}${washers.length ? `, ${washers.length} ${plural('washer', washers.length)}` : ''}; ${tight}${s.tool ? ` with a ${s.tool}` : ''}.`;
    }
}

/** See Assembly.order. */
export function order(asm, options) {
    const plan = new Plan(asm, options), steps = plan.steps(plan.apart(plan.names, plan.base), plan.base, plan.base);
    return { first: plan.base, steps: steps.map((s, i) => ({ number: i + 1, text: s.text, parts: s.parts, ways: s.ways, tool: s.tool, there: s.there, piece: s.piece })), faults: plan.faults, hints: plan.hints, ok: !plan.faults.length };
}
