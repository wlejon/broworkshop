// lib/geometry/construction.js: a figure as the way it is constructed.
//
//     A = point(0, 0)                 can be dragged
//     B = point(6, 0)
//     C = point(2, 4)
//     k = circle(A, B, C)             through three points; circle(O, A) about O through A; circle(O, 3)
//     P = on(k, 200)                  can be dragged along k
//     X, Y = meet(k, l)
//     claim collinear(X, Y, Z)        held against other placements, and proved
//
// The same by code: g.add('midpoint', ['A', 'B'], 'M'), or g.midpoint('A', 'B') for a name of its own.

import * as G from './plane.js';

export class GeometryError extends Error {
    constructor(message, line = 0) { super(line ? `${message} (line ${line})` : message); this.name = 'GeometryError'; this.reason = message; this.line = line; }
}

const isLine = (t) => t === 'line', P = 'point', L = 'line', K = 'circle', N = 'number', LK = 'line or circle';
const fits = (want, type) => want === type || (want === LK && (type === L || type === K));

/**
 * The kinds of construction: for the types of what they take, what they make (`gives`) and how, in doubles.
 * `on` names the lines and circles it is known to be on, `holds` the points it is known to hold.
 */
export const KINDS = {
    point: [{ takes: [N, N], gives: P, make: (x, y) => [x, y], free: true }],
    on: [{ takes: [LK, N], gives: P, make: (k, t) => G.pointOn(k, t), on: ([k]) => [k], free: true }],
    line: [{ takes: [P, P], gives: L, make: (a, b) => G.lineThrough(a, b), holds: ([a, b]) => [a, b] }],
    segment: [{ takes: [P, P], gives: L, make: (a, b) => G.lineThrough(a, b, { ends: [a, b] }), holds: ([a, b]) => [a, b] }],
    ray: [{ takes: [P, P], gives: L, make: (a, b) => G.lineThrough(a, b, { ray: true }), holds: ([a, b]) => [a, b] }],
    polygon: [{ takes: [P, P, P], more: P, gives: 'polygon', make: (...ps) => ps }],
    circle: [
        { takes: [P, P], gives: K, make: (o, a) => G.circleAt(o, G.dist(o, a)), holds: ([, a]) => [a] },
        { takes: [P, N], gives: K, make: (o, r) => G.circleAt(o, r), absolute: true },
        { takes: [P, P, P], gives: K, make: (a, b, c) => { const o = G.circumcenter(a, b, c); return o && G.circleAt(o, G.dist(o, a)); }, holds: (ps) => ps },
    ],
    compass: [{ takes: [P, P, P], gives: K, make: (o, a, b) => G.circleAt(o, G.dist(a, b)) }],
    midpoint: [{ takes: [P, P], gives: P, make: G.midpoint, between: true }],
    divide: [{ takes: [P, P, N], gives: P, make: (a, b, t) => G.plus(a, G.sub(b, a), t), between: true }],
    shift: [{ takes: [P, P, P], gives: P, make: (p, a, b) => G.plus(p, G.sub(b, a)) }],
    perpendicular: [{ takes: [P, L], gives: L, make: G.perpendicular, holds: ([p]) => [p] }],
    parallel: [{ takes: [P, L], gives: L, make: G.parallel, holds: ([p]) => [p] }],
    mediator: [{ takes: [P, P], gives: L, make: (a, b) => { const l = G.lineThrough(a, b); return l && G.perpendicular(G.midpoint(a, b), l); } }],
    bisector: [{ takes: [P, P, P], gives: L, make: G.bisector, holds: ([, b]) => [b] }],
    foot: [{ takes: [P, L], gives: P, make: G.foot, on: ([, l]) => [l] }],
    meet: [{ takes: [LK, LK], gives: P, on: (both) => both }],
    tangent: [{ takes: [P, K], gives: L, make: (p, k) => (Math.abs(G.dist(p, k.o) - k.r) < 1e-7 * k.r ? G.perpendicular(p, G.lineThrough(k.o, p)) : null), holds: ([p]) => [p] }],
    tangents: [{ takes: [P, K], gives: L, two: true, holds: ([p]) => [p] }],
    reflect: [{ takes: [P, L], gives: P, make: G.reflectIn }, { takes: [P, P], gives: P, make: G.reflectIn }],
    rotate: [{ takes: [P, P, N], gives: P, make: G.rotate }],
    invert: [{ takes: [P, K], gives: P, make: G.invert }],
    center: [{ takes: [K], gives: P, make: (k) => k.o }],
    centroid: [{ takes: [P, P, P], gives: P, make: G.centroid }],
    circumcenter: [{ takes: [P, P, P], gives: P, make: G.circumcenter }],
    orthocenter: [{ takes: [P, P, P], gives: P, make: G.orthocenter }],
    incenter: [{ takes: [P, P, P], gives: P, make: G.incenter }],
    locus: [{ takes: [P, P], gives: 'locus' }],
};
const NAME = /^[\p{L}][\p{L}\p{N}_']*$/u;
const said = (rule) => rule.takes.map((t) => (t === P ? 'a point' : `a ${t}`)).join(', ');

/** The arguments between brackets, cut at the commas that are in none. */
export function splitArguments(text) {
    const out = [];
    let depth = 0, from = 0;
    for (let i = 0; i <= text.length; i++) {
        const c = text[i];
        if (c === '(' || c === '[') depth++; else if (c === ')' || c === ']') depth--;
        else if (i === text.length || (c === ',' && !depth)) { const t = text.slice(from, i).trim(); if (t || out.length) out.push(t); from = i + 1; }
    }
    return out;
}

export class Construction {
    constructor() {
        this.items = []; this.by = new Map();
        this.holds = new Map();   // the points each line and circle is known to hold
        this.claims = []; this.given = []; this.shows = []; this.hidden = new Set(); this.plain = new Set();
        this.values = {};
    }
    /** One from its text; a GeometryError says on which line it cannot be read. `values` are numbers by name, which the text may use. */
    static read(text, values = {}) {
        const g = new Construction();
        g.values = values;
        text.split('\n').forEach((raw, i) => {
            const line = raw.replace(/\s*(#|\/\/).*$/, '').trim();
            if (!line) return;
            try { g.statement(line, i + 1); } catch (error) { if (error instanceof GeometryError && !error.line) throw new GeometryError(error.reason, i + 1); throw error; }
        });
        g.settle();
        return g;
    }
    statement(line, at) {
        const word = /^(claim|given|show|hide|plain)\s+(.*)$/.exec(line);
        if (word) {
            const [, what, rest] = word;
            if (what === 'claim') this.claims.push({ text: rest, line: at });
            else if (what === 'given') this.given.push({ text: rest, line: at });
            else if (what === 'show') this.shows.push(...splitArguments(rest).map((text) => ({ text, line: at })));
            else for (const n of rest.split(/[\s,]+/).filter(Boolean)) { this.get(n); (what === 'hide' ? this.hidden : this.plain).add(n); }
            return;
        }
        const m = /^([^=()]+)=\s*(\p{L}\w*)\s*\((.*)\)$/u.exec(line);
        if (!m) throw new GeometryError(`"${line}" is no step: write M = midpoint(A, B), or claim ..., given ..., show ..., hide ...`);
        this.add(m[2], splitArguments(m[3]).map((a) => this.argument(a)), m[1].split(',').map((s) => s.trim()), at);
    }
    /** An argument: a name, a number, or a construction put in directly, as in foot(A, line(B, C)). */
    argument(text) {
        if (/^-?(\d+\.?\d*|\.\d+)(\s*\/\s*\d+)?$/.test(text)) { const [a, b] = text.split('/').map(Number); return b === undefined ? a : a / b; }
        const m = /^(\p{L}\w*)\s*\((.*)\)$/u.exec(text);
        if (!m) return !this.by.has(text) && Object.hasOwn(this.values, text) && Number.isFinite(this.values[text]) ? { value: this.values[text] } : text;
        const name = this.add(m[1], splitArguments(m[2]).map((a) => this.argument(a)));
        this.hidden.add(name);
        return name;
    }
    get(name) {
        const item = this.by.get(name);
        if (!item) throw new GeometryError(`there is no ${name} before this`);
        return item;
    }
    fresh(type) { for (let i = 1; ; i++) { const n = `${type === P ? 'p' : type === L ? 'l' : 'k'}_${i}`; if (!this.by.has(n)) return n; } }

    /** Adds a step: its name, or its names where several were asked for. */
    add(kind, args, names = null, line = 0) {
        const rules = Object.hasOwn(KINDS, kind) ? KINDS[kind] : null;
        if (!rules) throw new GeometryError(`there is no construction "${kind}"`);
        // A number that comes from elsewhere holds the thing where it is: it is not dragged.
        const bound = args.some((a) => typeof a === 'object');
        args = args.map((a) => (typeof a === 'object' ? a.value : a));
        const types = args.map((a) => (typeof a === 'number' ? N : this.get(a).type)), rule = rules.find((r) => (r.more ? types.length >= r.takes.length : types.length === r.takes.length) && types.every((t, i) => fits(r.takes[i] || r.more, t)));
        if (!rule) throw new GeometryError(`${kind} takes ${rules.map(said).join('; or ')}`);
        const single = !Array.isArray(names), list = names === null ? [this.fresh(rule.gives)] : single ? [names] : names, many = kind === 'meet' || rule.two ? 2 : 1;
        if (list.length > many) throw new GeometryError(`${kind} gives ${many === 1 ? 'one thing' : 'two at most'}`);
        const shared = kind === 'meet' && !types.every(isLine) ? [...this.holding(args[0])].filter((p) => this.holding(args[1]).has(p)) : [];
        if (kind === 'meet' && types.every(isLine) && list.length > 1) throw new GeometryError('two lines meet in one point');
        list.forEach((name, pick) => {
            if (!NAME.test(name)) throw new GeometryError(`"${name}" is no name`);
            if (this.by.has(name)) throw new GeometryError(`${name} is there already`);
            const item = { name, kind, args: args.slice(), types, type: rule.gives, rule, pick, known: shared[0] || null, line, bound };
            this.items.push(item);
            this.by.set(name, item);
            if (item.type === L || item.type === K) this.holds.set(name, new Set(rule.holds ? rule.holds(args) : []));
            if (rule.on) for (const k of rule.on(args)) this.holds.get(k)?.add(name);
            // What divides A B is on every line through both.
            for (const other of this.items) if (other.rule.between && other.args.slice(0, 2).every((p) => typeof p === 'string')) for (const [k, held] of this.holds) if (isLine(this.by.get(k).type) && held.has(other.args[0]) && held.has(other.args[1])) held.add(other.name);
        });
        return names === null || single ? list[0] : list;
    }
    holding(name) { return this.holds.get(name) || new Set(); }

    // ---- Placement ----

    /** The items placed by numbers of their own. All but the `bound` ones can be dragged. */
    get free() { return this.items.filter((i) => i.rule.free); }
    /** The numbers that a placement is made of, in the order of the free items. */
    numbers() { return this.free.flatMap((i) => i.args.filter((a) => typeof a === 'number')); }
    /**
     * Everything in doubles: a Map from name to value, null for what does not exist. `numbers` puts others in the
     * place of those of the free items, without changing the construction.
     */
    place(numbers = null) {
        const at = new Map();
        let n = 0;
        for (const item of this.items) {
            const args = item.args.map((a) => (typeof a !== 'number' ? at.get(a) : item.rule.free && numbers ? numbers[n++] : a));
            at.set(item.name, args.includes(null) || args.includes(undefined) ? null : this.make(item, args, at));
        }
        return at;
    }
    make(item, args, at) {
        if (item.kind === 'locus') return { of: item.args };
        if (item.rule.make) return item.rule.make(...args) || null;
        const [a, b] = args;
        if (item.kind === 'tangents') {   // the circle over p and the centre cuts k where they touch
            const line = G.radicalLine(G.circleAt(G.midpoint(a, b.o), G.dist(a, b.o) / 2) || b, b), at2 = line && G.meetLineCircle(line, b)[item.pick];
            return at2 && G.dist(a, at2) > 1e-9 ? G.lineThrough(a, at2) : null;
        }
        if (!a.o && !b.o) return G.meetLines(a, b);
        const line = a.o && b.o ? G.radicalLine(a, b) : a.o ? b : a, k = a.o ? a : b;
        if (!line) return null;
        // Where one common point is known, the other one comes first and that one second.
        if (item.known && item.pick) return at.get(item.known);
        if (item.known) return at.get(item.known) && G.reflectIn(at.get(item.known), G.foot(k.o, line));
        return G.meetLineCircle(line, k)[item.pick];
    }

    /** Moves a free item: a point to [x, y], one on a line or circle to the nearest place. Others give way to what is `given`. */
    move(name, to) {
        const item = this.get(name), before = this.free.map((i) => i.args.slice());
        if (!item.rule.free) throw new GeometryError(`${name} follows from the others and cannot be moved`);
        if (item.bound) throw new GeometryError(`${name} has its place from a value elsewhere`);
        if (item.kind === 'point') item.args = [to[0], to[1]];
        else { const k = this.place().get(item.args[0]); if (!k) return false; item.args = [item.args[0], G.numberFor(k, to)]; }
        if (!this.settle(name)) { this.free.forEach((i, n) => { i.args = before[n]; }); return false; }
        return true;
    }
    setNumbers(numbers) { let n = 0; for (const item of this.free) item.args = item.args.map((a) => (typeof a === 'number' ? numbers[n++] : a)); }

    /** Moves the free items as little as will do for all that is given to hold; false where that was not reached. */
    settle(held = null) {
        if (!this.given.length || !this.residuals) return true;
        const fixed = (f) => this.free.flatMap((i) => i.args.filter((a) => typeof a === 'number').map(() => f(i))), start = this.numbers();
        const found = this.solve(start, fixed((i) => i.bound || i.name === held)) || (held && this.solve(start, fixed((i) => i.bound)));
        if (!found) return false;
        this.setNumbers(found);
        return true;
    }
    /** Numbers near `start` for which the residuals are 0, by Newton's steps of least length; null when they do not get there. */
    solve(start, fixed = []) {
        let x = start.slice(), f = this.residuals(x);
        for (let round = 0; f && round < 60; round++) {
            if (Math.max(...f.map(Math.abs)) < 1e-12) return x;
            const J = f.map(() => new Array(x.length).fill(0));
            for (let j = 0; j < x.length; j++) {
                if (fixed[j]) continue;
                const h = 1e-6 * (1 + Math.abs(x[j])), up = x.slice(), down = x.slice();
                up[j] += h; down[j] -= h;
                const a = this.residuals(up), b = this.residuals(down);
                if (a && b) f.forEach((_, i) => { J[i][j] = (a[i] - b[i]) / (2 * h); });
            }
            const step = leastStep(J, f);
            if (!step) return null;
            let k = 1, next = null;
            for (; k > 1e-3; k /= 2) { const y = x.map((v, j) => v - k * step[j]), g = this.residuals(y); if (g && Math.hypot(...g) < Math.hypot(...f)) { next = [y, g]; break; } }
            if (!next) return Math.max(...f.map(Math.abs)) < 1e-9 ? x : null;
            [x, f] = next;
        }
        return f && Math.max(...f.map(Math.abs)) < 1e-9 ? x : null;
    }

    // ---- Loci ----

    /** Where `X` goes as the free item `P` runs along what it is on: runs of points, cut where X does not exist. */
    trace(X, P_, steps = 360) {
        const item = this.get(P_);
        if (item.kind !== 'on') throw new GeometryError(`${P_} has to be a point on a line or circle, to run along it`);
        const k = this.place().get(item.args[0]);
        if (!k) return [];
        const all = this.numbers(), at = this.free.slice(0, this.free.indexOf(item)).reduce((n, i) => n + i.args.filter((a) => typeof a === 'number').length, 0);
        const value = (t) => { const n = all.slice(); n[at] = t; return this.place(n).get(X); };
        const t = (i) => { const s = i / steps; return k.o ? 360 * s : k.ends ? s : k.ray ? s / (1.0001 - s) : Math.tan((s - 0.5) * 0.997 * Math.PI) * 2 + 0.5; };
        const runs = [[]];
        let last = null;
        for (let i = 0; i <= steps; i++) {
            const p = value(t(i));
            if (!p) { if (runs[runs.length - 1].length) runs.push([]); last = null; continue; }
            // Where it bends or leaps, look closer.
            if (last && G.dist(p, last) > 0) for (let j = 1; j < 4; j++) { const q = value(t(i - 1 + j / 4)); if (q) runs[runs.length - 1].push(q); }
            runs[runs.length - 1].push(p);
            last = p;
        }
        return runs.filter((r) => r.length > 1);
    }

    /** The same for two figures that differ in the places of their free items only: what is proved of one is of the other. */
    signature() {
        const items = this.items.map((i) => `${i.name}=${i.kind}.${i.pick}(${i.args.map((a) => (typeof a === 'number' && i.rule.free ? '' : a))})`);
        return [...items, ...this.given.map((c) => `given ${c.text}`), ...this.claims.map((c) => `claim ${c.text}`)].join('\n');
    }

    /** The construction as text that reads back. */
    toString() {
        const lines = [], number = (x) => String(Number(x.toFixed(4)));
        for (const item of this.items) {
            if (item.pick) continue;
            const mates = this.items.filter((o) => o.pick && o.line === item.line && o.kind === item.kind && o.args.join() === item.args.join());
            lines.push(`${[item, ...mates].map((o) => o.name).join(', ')} = ${item.kind}(${item.args.map((a) => (typeof a === 'number' ? number(a) : a)).join(', ')})`);
        }
        for (const [word, list] of [['given', this.given], ['claim', this.claims], ['show', this.shows]]) for (const { text } of list) lines.push(`${word} ${text}`);
        if (this.hidden.size) lines.push(`hide ${[...this.hidden].join(', ')}`);
        if (this.plain.size) lines.push(`plain ${[...this.plain].join(', ')}`);
        return lines.join('\n');
    }
}
for (const kind of Object.keys(KINDS)) Construction.prototype[kind] = function step(...args) { return this.add(kind, args); };

/** The shortest s with J s = f, by the normal equations of the rows. */
function leastStep(J, f) {
    const n = f.length, A = J.map((r, i) => [...J.map((q, j) => r.reduce((s, v, k) => s + v * q[k], 0) + (i === j ? 1e-14 : 0)), f[i]]);
    for (let c = 0; c < n; c++) {
        let best = c;
        for (let i = c; i < n; i++) if (Math.abs(A[i][c]) > Math.abs(A[best][c])) best = i;
        if (!(Math.abs(A[best][c]) > 1e-18)) return null;
        [A[c], A[best]] = [A[best], A[c]];
        for (let i = 0; i < n; i++) { if (i === c) continue; const k = A[i][c] / A[c][c]; for (let j = c; j <= n; j++) A[i][j] -= k * A[c][j]; }
    }
    const y = A.map((r, i) => r[n] / r[i]);
    return J[0].map((_, k) => y.reduce((s, v, i) => s + v * J[i][k], 0));
}

/**
 * The text of a construction with the numbers of free items as they stand now in `g`: the other words, spaces and
 * remarks stay. For a point that was dragged; `places` is how many decimals its coordinates get.
 */
export function withNumbers(text, g, places = 2) {
    const round = (x, k) => String(Number(x.toFixed(k)));
    return text.split('\n').map((line) => {
        const m = /^(\s*)([\p{L}][\p{L}\p{N}_']*)(\s*=\s*)(point|on)(\s*\()((?:[^#/]|\/(?!\/))*)(\)\s*(?:(?:#|\/\/).*)?)$/u.exec(line), item = m && g.by.get(m[2]);
        if (!item || item.kind !== m[4] || item.bound) return line;
        const numbers = item.args.filter((a) => typeof a === 'number'), k = item.kind === 'on' && item.types[0] === K ? 1 : item.kind === 'on' ? 3 : places;
        const args = item.kind === 'point' ? numbers.map((v) => round(v, k)) : [item.args[0], round(numbers[0], k)];
        // An argument that was itself a construction stays as it was written.
        const old = splitArguments(m[6]);
        if (item.kind === 'on' && old.length === 2) args[0] = old[0];
        return `${m[1]}${m[2]}${m[3]}${m[4]}${m[5]}${args.join(', ')}${m[7]}`;
    }).join('\n');
}
