// lib/model/events/agents.js — models of many agents, each acting by its own
// rule on what is near it, in continuous space or on a grid.
//
//   const w = new World({ width: 100, height: 100, seed: 3, order: 'random' });
//   w.add(200, (r) => ({ x: r.uniform(0, 100), y: r.uniform(0, 100), sick: r.chance(0.02) }));
//   w.rule((a, w) => {
//       w.move(a, a.x + w.random.normal(), a.y + w.random.normal());
//       if (a.sick) for (const b of w.near(a, 2)) if (w.random.chance(0.1)) b.sick = true;
//   });
//   w.watch('sick', (w) => w.count((a) => a.sick));
//   w.run(500);  w.series.sick;                // one value a step, the first before any
//
// Orders: 'random' (a new one each step), 'fixed' (as added), and 'together':
// every rule sees the last step's world, and returns what it changes in itself.

import { fail, only } from "../errors.js";
import { Random } from "./random.js";

export class World {
    /** `wrap` joins the edges; without it agents stop at them. `reach` is the usual distance asked of near(). */
    constructor({ width = 100, height = 100, wrap = true, seed = 0, order = 'random', reach = Math.max(width, height) / 20 } = {}) {
        if (!['random', 'fixed', 'together'].includes(order)) fail('input', `World: no order "${order}"; there are random, fixed, together`);
        Object.assign(this, { width, height, wrap, order, reach, agents: [], byId: new Map(), rules: [], after: [], watches: {}, series: {}, time: 0, next: 0, fields: {} });
        this.random = new Random(seed); this.hash = new bro.math.SpatialHash3D(reach);
    }

    /** `count` agents, each made by make(random, k); gives them back. */
    add(count, make) {
        const out = [];
        for (let k = 0; k < count; k++) { const a = make(this.random, k); a.id = this.next++; a.gone = false; if (a.x === undefined) { a.x = this.random.uniform(0, this.width); a.y = this.random.uniform(0, this.height); } this.agents.push(a); this.byId.set(a.id, a); this.move(a, a.x, a.y); out.push(a); }
        return out;
    }
    /** Taken out at once from what others see; its own rule ends with the turn it is in. */
    remove(a) { if (a.gone) return; a.gone = true; this.byId.delete(a.id); this.hash.remove(a.id); }

    place(v, size) { return this.wrap ? ((v % size) + size) % size : Math.max(0, Math.min(size, v)); }
    move(a, x, y) {
        if (!(Number.isFinite(x) && Number.isFinite(y))) fail('input', `agent ${a.id} was moved to ${x}, ${y}`, { component: `agent ${a.id}`, time: this.time });
        a.x = this.place(x, this.width); a.y = this.place(y, this.height); this.hash.insert(a.x, a.y, 0, a.id);
    }
    /** The way from a to b, the short way round where the edges are joined. */
    toward(a, b) { let dx = b.x - a.x, dy = b.y - a.y; if (this.wrap) { dx -= this.width * Math.round(dx / this.width); dy -= this.height * Math.round(dy / this.height); } return { dx, dy, distance: Math.hypot(dx, dy) }; }

    /** Who is within r of an agent (without itself) or of a point { x, y }, in order of id. */
    near(at, r, only_ = null) {
        const ids = new Set(), ask = (x, y) => { for (const id of this.hash.queryRadius(x, y, 0, r * (1 + 1e-6) + 1e-6)) ids.add(id); }, xs = [at.x], ys = [at.y];
        if (this.wrap) { if (at.x - r < 0) xs.push(at.x + this.width); if (at.x + r > this.width) xs.push(at.x - this.width); if (at.y - r < 0) ys.push(at.y + this.height); if (at.y + r > this.height) ys.push(at.y - this.height); }
        for (const x of xs) for (const y of ys) ask(x, y);
        // The hash holds single precision: the edge is settled here.
        return [...ids].sort((p, q) => p - q).map((id) => this.byId.get(id)).filter((b) => b && b !== at && this.toward(at, b).distance <= r && (!only_ || only_(b)));
    }
    /** The nearest one, within r. */
    nearest(at, r, wanted = null) { let best = null, d = Infinity; for (const b of this.near(at, r, wanted)) { const e = this.toward(at, b).distance; if (e < d) { d = e; best = b; } } return best; }

    /** What each agent does in a step: f(agent, world). */
    rule(f) { this.rules.push(f); return this; }
    /** What the world does after each step. */
    afterStep(f) { this.after.push(f); return this; }
    /** Records f(world) at every step under this name. */
    watch(name, f) { this.watches[name] = f; this.series[name] = [f(this)]; return this; }
    count(f) { let n = 0; for (const a of this.agents) if (!a.gone && f(a)) n++; return n; }
    field(name, options) { return (this.fields[name] = new Field(this, options)); }

    step() {
        const list = this.agents.slice();
        if (this.order === 'random') this.random.shuffle(list);
        if (this.order === 'together') {
            for (const f of this.rules) {
                const changes = list.map((a) => (a.gone ? null : f(a, this)));
                changes.forEach((c, k) => { if (!c || list[k].gone) return; const { x, y, ...rest } = c, a = list[k]; Object.assign(a, rest); if (x !== undefined || y !== undefined) this.move(a, x ?? a.x, y ?? a.y); });
            }
        } else for (const a of list) for (const f of this.rules) if (!a.gone) f(a, this);
        this.agents = this.agents.filter((a) => !a.gone);
        for (const f of this.after) f(this);
        this.time++;
        for (const k in this.watches) this.series[k].push(this.watches[k](this));
        return this;
    }
    /** Steps n times, or until until(world) holds. */
    run(n, until = null) { for (let k = 0; k < n; k++) { this.step(); if (until && until(this)) break; } return this; }
}

/** A number on each cell of a grid over the world, such as a scent: it spreads and fades. */
export class Field {
    constructor(world, options = {}) {
        only('field', options, ['columns', 'rows', 'value']);
        const { columns = Math.round(world.width), rows = Math.round(world.height), value = 0 } = options;
        Object.assign(this, { world, columns, rows, v: new Float64Array(columns * rows), w: new Float64Array(columns * rows) });
        if (typeof value === 'function') for (let r = 0; r < rows; r++) for (let c = 0; c < columns; c++) this.v[r * columns + c] = value(((c + 0.5) * world.width) / columns, ((r + 0.5) * world.height) / rows); else this.v.fill(value);
    }
    index(x, y) { const c = Math.min(this.columns - 1, Math.max(0, Math.floor((this.world.place(x, this.world.width) / this.world.width) * this.columns))), r = Math.min(this.rows - 1, Math.max(0, Math.floor((this.world.place(y, this.world.height) / this.world.height) * this.rows))); return r * this.columns + c; }
    get(x, y) { return this.v[this.index(x, y)]; }
    set(x, y, value) { this.v[this.index(x, y)] = value; }
    add(x, y, d) { return (this.v[this.index(x, y)] += d); }
    get total() { let s = 0; for (const x of this.v) s += x; return s; }
    /** Each cell gives the share `s` of what it holds to its eight neighbours in equal parts; nothing is lost at an edge. */
    spread(s) {
        const { columns: C, rows: R, v, w } = this, wrap = this.world.wrap;
        w.fill(0);
        for (let r = 0; r < R; r++) for (let c = 0; c < C; c++) {
            const part = (v[r * C + c] * s) / 8;
            let kept = v[r * C + c] * (1 - s);
            for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) {
                if (!i && !j) continue;
                let a = r + i, b = c + j;
                if (wrap) { a = (a + R) % R; b = (b + C) % C; } else if (a < 0 || b < 0 || a >= R || b >= C) { kept += part; continue; }
                w[a * C + b] += part;
            }
            w[r * C + c] += kept;
        }
        this.v = w; this.w = v;
    }
    fade(share) { for (let i = 0; i < this.v.length; i++) this.v[i] *= 1 - share; }
}
