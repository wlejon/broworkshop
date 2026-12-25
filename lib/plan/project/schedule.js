// lib/plan/project/schedule.js: a project's tasks laid out in time with no more people and machines
// than there are. Tasks are placed one after another at the first time that is free; which comes
// first is what is searched for: every order while there are few tasks, else by changing a good one.
// Beside it stands a bound: ends of the project that are proven to be too soon.

import { dice, shuffled, upTo } from '../common.js';

/** How much of one resource is taken, as steps in time. */
class Profile {
    constructor(capacity, off = []) { this.capacity = capacity; this.t = [-Infinity]; this.u = [0]; for (const [a, b] of off) this.add(a, b, capacity); }
    copy() { const p = Object.create(Profile.prototype); p.capacity = this.capacity; p.t = this.t.slice(); p.u = this.u.slice(); return p; }
    /** The step that t is in. */
    find(t) { let lo = 0, hi = this.t.length - 1; while (lo < hi) { const m = (lo + hi + 1) >> 1; if (this.t[m] <= t) lo = m; else hi = m - 1; } return lo; }
    cut(t) { const k = this.find(t); if (this.t[k] === t) return k; this.t.splice(k + 1, 0, t); this.u.splice(k + 1, 0, this.u[k]); return k + 1; }
    add(s, f, amount) {
        if (!(f > s)) return;
        const a = this.cut(s), b = this.cut(f);
        for (let k = a; k < b; k++) this.u[k] += amount;
        // Steps that are none are taken out again, so that undoing leaves nothing behind.
        for (const k of [b, a]) if (k > 0 && Math.abs(this.u[k] - this.u[k - 1]) < 1e-9) { this.t.splice(k, 1); this.u.splice(k, 1); }
    }
    /** When the last step within [s, f) with too little left ends; -Infinity when `amount` fits. */
    blocked(s, f, amount) {
        for (let k = this.find(f - 1); k >= 0; k--) {
            if (this.u[k] + amount > this.capacity + 1e-9) return k + 1 < this.t.length ? this.t[k + 1] : Infinity;
            if (this.t[k] <= s) break;
        }
        return -Infinity;
    }
    /** When the first step within [s, f) with too little left begins; Infinity when `amount` fits. */
    blockedFrom(s, f, amount) {
        for (let k = this.find(s); k < this.t.length && this.t[k] < f; k++) if (this.u[k] + amount > this.capacity + 1e-9) return this.t[k];
        return Infinity;
    }
}

/** Places tasks, with the people that are free. */
export class Placer {
    constructor(net, d = net.d) {
        this.net = net; this.d = d;
        this.base = net.resources.map((r) => new Profile(r.capacity, r.off));
        /** Who is taken first where several can: the one with the fewest other skills. */
        this.rank = net.resources.map((r) => r.skills.length * 1000 + r.k);
        this.keep = new Array(net.n).fill(null);
        this.clear();
    }
    clear() {
        const { net } = this;
        this.use = this.base.map((p) => p.copy());
        this.S = new Float64Array(net.n); this.F = new Float64Array(net.n); this.who = new Array(net.n).fill(null);
        for (let i = 0; i < net.n; i++) if (net.fixed[i]) this.put(i, net.fixed[i].s, net.fixed[i].f, net.fixed[i].who || this.anyone(i));
        return this;
    }
    anyone(i) { return this.net.wants[i].map((w) => w.people.slice(0, w.amount)); }

    put(j, s, f, who) {
        this.S[j] = s; this.F[j] = f; this.who[j] = who;
        for (const { k, amount } of this.net.uses[j]) this.use[k].add(s, f, amount);
        for (const l of who || []) for (const k of l) this.use[k].add(s, f, 1);
    }
    take(j) {
        const s = this.S[j], f = this.F[j];
        for (const { k, amount } of this.net.uses[j]) this.use[k].add(s, f, -amount);
        for (const l of this.who[j] || []) for (const k of l) this.use[k].add(s, f, -1);
        this.who[j] = null;
    }

    /** People for what is wanted of j during [s, f), or null, with `next` the soonest that this can change. */
    choose(j, s, f, back = false) {
        const wants = this.net.wants[j];
        if (!wants.length) return { who: null };
        const free = new Set(), taken = new Map(this.net.uses[j].map((u) => [u.k, true]));
        let next = back ? -Infinity : Infinity;
        for (const w of wants) for (const k of w.people) {
            if (free.has(k) || taken.has(k)) continue;
            const b = back ? this.use[k].blockedFrom(s, f, 1) : this.use[k].blocked(s, f, 1);
            if (b === (back ? Infinity : -Infinity)) free.add(k); else next = back ? Math.max(next, b) : Math.min(next, b);
        }
        // One place at a time; who holds one may be moved to another that they can fill.
        const holds = new Map(), places = wants.flatMap((w, i) => upTo(w.amount).map(() => ({ i, people: w.people }))), kept = this.keep[j];
        const order = (p) => p.people.filter((k) => free.has(k)).sort((a, b) => (kept ? (kept.has(b) ? 1 : 0) - (kept.has(a) ? 1 : 0) : 0) || this.rank[a] - this.rank[b]);
        const fill = (p, seen) => {
            for (const k of order(p)) {
                if (seen.has(k)) continue;
                seen.add(k);
                if (!holds.has(k) || fill(holds.get(k), seen)) { holds.set(k, p); return true; }
            }
            return false;
        };
        for (const p of places) if (!fill(p, new Set())) return { who: null, next };
        const who = wants.map(() => []);
        for (const [k, p] of holds) who[p.i].push(k);
        return { who };
    }

    /** The first start of j at x or later at which all it needs is free. */
    place(j, x) {
        const { net, d } = this;
        let s = net.startFrom(j, x, d[j]);
        for (;;) {
            const f = net.finishOf(j, s, d[j]);
            if (f === s) { this.put(j, s, f, this.anyone(j)); return s; }
            let to = -Infinity;
            for (const { k, amount } of net.uses[j]) to = Math.max(to, this.use[k].blocked(s, f, amount));
            if (to === -Infinity) {
                const { who, next } = this.choose(j, s, f);
                if (who || !net.wants[j].length) { this.put(j, s, f, who); return s; }
                to = next;
            }
            if (!(to < Infinity)) throw new Error(`plan: there is never enough free for '${net.names[j]}'`);
            s = net.startFrom(j, Math.max(to, s + 1), d[j]);
        }
    }
    /** The last start of j at x or earlier at which all it needs is free; null when that is before the project. */
    placeLate(j, x) {
        const { net, d } = this;
        let s = x;
        for (;;) {
            if (s < net.release[j]) return null;
            const f = net.finishOf(j, s, d[j]);
            if (f === s) { this.put(j, s, f, this.anyone(j)); return s; }
            let to = Infinity;
            for (const { k, amount } of net.uses[j]) to = Math.min(to, this.use[k].blockedFrom(s, f, amount));
            if (to === Infinity) {
                const { who, next } = this.choose(j, s, f, true);
                if (who || !net.wants[j].length) { this.put(j, s, f, who); return s; }
                to = next;
            }
            if (!(to > -Infinity)) return null;
            s = Math.min(s - 1, net.lastStart(j, to, d[j]));
        }
    }

    /** All tasks placed, those with the least `key` first among those that wait for nothing more. */
    build(key, lift = this.net.release) {
        const { net, d } = this, left = Int32Array.from(net.into, (l) => l.length), ready = [];
        this.clear();
        for (let i = 0; i < net.n; i++) if (!left[i]) ready.push(i);
        while (ready.length) {
            let b = 0;
            for (let k = 1; k < ready.length; k++) if (key[ready[k]] < key[ready[b]] || (key[ready[k]] === key[ready[b]] && ready[k] < ready[b])) b = k;
            const j = ready[b];
            ready[b] = ready[ready.length - 1]; ready.pop();
            if (!net.fixed[j]) this.place(j, net.earliest(j, this.S, this.F, d[j], lift[j]));
            for (const a of net.outOf[j]) if (--left[a.j] === 0) ready.push(a.j);
        }
        return this;
    }
    /** All tasks as late as they can be with the end where it is; false when that does not work out. */
    buildLate(key, end) {
        const { net } = this, left = Int32Array.from(net.outOf, (l) => l.length), ready = [];
        this.clear();
        for (let i = 0; i < net.n; i++) if (!left[i]) ready.push(i);
        while (ready.length) {
            let b = 0;
            for (let k = 1; k < ready.length; k++) if (key[ready[k]] > key[ready[b]]) b = k;
            const i = ready[b];
            ready[b] = ready[ready.length - 1]; ready.pop();
            if (!net.fixed[i] && this.placeLate(i, net.latest(i, this.S, this.F, end, this.d[i])) === null) return false;
            for (const a of net.into[i]) if (--left[a.i] === 0) ready.push(a.i);
        }
        return true;
    }
    get end() { let e = this.net.start; for (const f of this.F) if (f > e) e = f; return e; }
    copy() { return { S: this.S.slice(), F: this.F.slice(), who: this.who.map((w) => w && w.map((l) => l.slice())), end: this.end }; }
}

// ---- the bound --------------------------------------------------------------------------

/** Groups of tasks that share something: each resource, and each skill with all who have it. */
function shared(net) {
    const out = [], free = (i) => !net.fixed[i] && net.d[i] > 0;
    for (const r of net.resources) {
        const list = [];
        for (let i = 0; i < net.n; i++) if (free(i)) for (const u of net.uses[i]) if (u.k === r.k) list.push([i, u.amount]);
        if (list.length > 1) out.push({ capacity: r.capacity, list, name: r.name });
    }
    const skills = [...new Set(net.resources.flatMap((r) => r.skills))];
    for (const skill of skills) {
        const list = [], people = net.resources.filter((r) => r.skills.includes(skill)).map((r) => r.k);
        for (let i = 0; i < net.n; i++) {
            if (!free(i)) continue;
            // Who is named for a task and has the skill is busy too.
            const n = net.wants[i].filter((w) => w.skill === skill).reduce((s, w) => s + w.amount, 0) + net.uses[i].filter((u) => people.includes(u.k)).length;
            if (n) list.push([i, n]);
        }
        if (list.length > 1) out.push({ capacity: people.length, list, name: skill });
    }
    return out;
}

/** Whether all cannot be done by `end`: it is proven when this is true, and open when it is not. */
export function refuted(net, end, groups = shared(net)) {
    const n = net.n, lift = net.release.slice(), cap = new Float64Array(n).fill(end);
    for (let round = 0; round < 25; round++) {
        const early = net.forward(net.d, lift), late = net.backward(end, cap), { S: ES, F: EF } = early, { S: LS, F: LF } = late;
        for (let i = 0; i < n; i++) if (!net.fixed[i] && ES[i] > LS[i]) return true;
        let moved = false;
        for (const g of groups) {
            // Work that has to be done between two times is no more than there are hands for.
            for (const c of new Set(g.list.map(([i]) => net.cal[i]))) {
                const list = g.list.filter(([i]) => net.cal[i] === c).sort((a, b) => LF[a[0]] - LF[b[0]]);
                for (const [r] of list) {
                    const from = c.work(ES[r]);
                    let load = 0;
                    for (const [i, amount] of list) {
                        if (ES[i] < ES[r]) continue;
                        load += net.d[i] * amount;
                        if (load > g.capacity * (c.work(LF[i]) - from) + 1e-6) return true;
                    }
                }
            }
            // Two that cannot go on together: one of them is first, and often it is known which.
            for (let x = 0; x < g.list.length; x++) for (let y = x + 1; y < g.list.length; y++) {
                const [i, a] = g.list[x], [j, b] = g.list[y];
                if (a + b <= g.capacity + 1e-9) continue;
                const ij = EF[i] <= LS[j], ji = EF[j] <= LS[i];
                if (!ij && !ji) return true;
                if (ij && ji) continue;
                const [p, q] = ij ? [i, j] : [j, i];
                if (EF[p] > ES[q]) { lift[q] = Math.max(lift[q], EF[p]); moved = true; }
                if (LS[q] < LF[p]) { cap[p] = Math.min(cap[p], LS[q]); moved = true; }
            }
        }
        if (!moved) return false;
    }
    return false;
}

/** The soonest end that is not proven to be too soon; nothing between it and the true best is told. */
export function boundOf(net, end, budget) {
    const groups = shared(net);
    let lo = net.forward().end, hi = end;
    if (lo >= hi || !refuted(net, lo, groups)) return Math.min(lo, hi);
    while (hi - lo > 1 && !(budget && budget.spend(net.n))) { const m = Math.floor((lo + hi) / 2); if (refuted(net, m, groups)) lo = m; else hi = m; }
    return Math.min(end, lo + 1);
}

// ---- the search -------------------------------------------------------------------------

/**
 * A layout with an early end. `cost(plan)` says what is made small, in minutes; it is the end where
 * nothing else is told. Gives { plan, value, bound, proven }.
 */
export function layOut(net, budget, { cost = (p) => p.end, first = null, seed = 1, lift = net.release, keep = null, plain = true } = {}) {
    const placer = new Placer(net), roll = dice(seed), n = net.n;
    if (keep) placer.keep = keep;
    const low = net.forward(), high = net.backward(low.end);
    let best = null, value = Infinity, key = null;
    const take = (k) => {
        const plan = placer.copy(), v = cost(plan);
        if (v > value) return false;
        const better = v < value;
        best = plan; value = v; key = k;
        return better;
    };
    // Known rules of thumb first: least late start, least float, most that waits behind, a given order.
    const behind = new Float64Array(n);
    for (let k = n - 1; k >= 0; k--) { const i = net.order[k]; behind[i] = net.d[i] + net.outOf[i].reduce((s, a) => Math.max(s, behind[a.j]), 0); }
    const starts = [first, high.S, Float64Array.from(high.S, (s, i) => s - low.S[i]), behind.map((v) => -v), low.S].filter(Boolean);
    for (const k of starts) { placer.build(k, lift); take(Float64Array.from(k)); }
    const bound = plain ? boundOf(net, best.end, budget.part(0.3)) : null, done = () => bound !== null && best.end <= bound && value <= best.end;
    budget.tell({ value, bound, stage: 'first plans' }, true);

    // Pushed to the end and back again: gaps close.
    const squeeze = () => {
        const late = placer.buildLate(best.F, best.end) ? placer.S.slice() : null;
        if (!late) return false;
        placer.build(late, lift);
        return take(late);
    };
    let proven = done();
    for (let i = 0; i < 4 && !proven && squeeze(); i++) proven = done();

    if (!proven && plain && n <= 40) {
        const r = everyOrder(net, placer, best, budget.part(n <= 14 ? 0.9 : 0.4), () => budget.tell({ value, bound, stage: 'every order' }));
        const better = r.plan && cost(r.plan) < value;
        if (better) { best = r.plan; value = cost(best); key = best.S; }
        // Where more than the end counts, a sooner end that costs more elsewhere proves nothing.
        proven = done() || (r.whole && !net.choice && value === best.end && (better || !r.plan));
    }
    while (!proven && !budget.spend(n)) {
        // Some that lie near each other in time are done in another order.
        const next = Float64Array.from(best.S), pick = Math.floor(roll() * n), wide = 2 + Math.floor(roll() * Math.min(10, n - 1));
        const near = upTo(n).filter((i) => !net.fixed[i]).sort((a, b) => Math.abs(best.S[a] - best.S[pick]) - Math.abs(best.S[b] - best.S[pick])).slice(0, wide);
        if (near.length < 2) break;
        const mixed = shuffled(near, roll);
        near.forEach((i, k) => { next[i] = best.S[mixed[k]] + roll() * 0.5; });
        placer.build(next, lift);
        if (take(next) && plain) squeeze();
        proven = done();
        budget.tell({ value, bound, stage: 'other orders' });
    }
    budget.tell({ value, bound, stage: 'done' }, true);
    return { plan: best, value, bound, proven, key: key || best.S };
}

/** Every order, but for those that cannot end sooner than what there is. `whole` when none was left out for want of time. */
function everyOrder(net, placer, start, budget, tell) {
    const n = net.n, left = Int32Array.from(net.into, (l) => l.length), groups = shared(net);
    let best = null, end = start.end, LS = net.backward(end - 1).S, whole = true;
    placer.clear();
    const { S, F } = placer, ready = new Set(upTo(n).filter((i) => !left[i]));
    const open = (j) => { ready.delete(j); for (const a of net.outOf[j]) if (--left[a.j] === 0 && !net.fixed[a.j]) ready.add(a.j); };
    const shut = (j) => { for (const a of net.outOf[j]) if (++left[a.j] === 1) ready.delete(a.j); ready.add(j); };
    for (const i of net.order) if (net.fixed[i]) open(i);
    if (refuted(net, end - 1, groups)) return { plan: null, whole: true };
    const go = (from, last, older) => {
        if (!ready.size) {
            best = placer.copy(); end = best.end; LS = net.backward(end - 1).S;
            return;
        }
        const list = [...ready].map((j) => [j, net.earliest(j, S, F)]);
        for (const [j, x] of list) if (x > LS[j]) return;
        list.sort((a, b) => LS[a[0]] - LS[b[0]] || a[0] - b[0]);
        const had = new Set(ready);
        for (const [j, x] of list) {
            if (!whole || budget.spend(1)) { whole = false; return; }
            tell();
            const s = placer.place(j, x);
            // From the first start to the last; of two that begin together only one order is looked at.
            const again = net.forwards && (s < from || (s === from && last >= 0 && j < last && older.has(j)));
            if (!again && s <= LS[j]) { open(j); go(Math.max(from, s), j, had); shut(j); }
            placer.take(j);
        }
    };
    go(-Infinity, -1, new Set());
    return { plan: best, whole };
}
