// lib/model/events/sim.js — discrete-event simulation: processes written as
// generators that wait for time, for each other, and for what they share.
//
//   const sim = new Sim({ seed: 1 });
//   const desk = sim.resource('desk', 2), r = sim.random('service');
//   sim.arrivals('customer', () => sim.random('arrivals').exponential(3), function* (sim) {
//       const claim = yield desk.request({ patience: 20 });
//       if (!claim) return;                        // gave up
//       yield sim.wait(r.exponential(5));
//       desk.release(claim);
//   });
//   sim.run({ until: 10000, warmup: 500 });
//   desk.waits.interval();  desk.queue.mean;  desk.utilization;  sim.trust;
//
//   replicate((sim) => { ...; return () => ({ wait: desk.waits.mean }); }, { runs: 20, until: 1e4 }).wait;   // { mean, half, ... }
//
// A process may yield: sim.wait(time), a request, store.get() or put(), tank.get()
// or put(), sim.signal(), another process (its return value comes back),
// sim.any([...]) or sim.all([...]). What happens at one time happens in the
// order it was asked for.

import { ModelError, fail, only, show } from "../errors.js";
import { Level, Random, Tally, confidence } from "./random.js";

/** Something that will happen once. fire(value) wakes who waits; fire it yourself for your own. */
export class Signal {
    constructor(sim, what = 'a signal') { this.sim = sim; this.what = what; this.fired = false; this.value = undefined; this.waiters = []; }
    fire(value) { if (this.fired) return this; this.fired = true; this.value = value; const w = this.waiters; this.waiters = []; for (const f of w) f(this); return this; }
    /** Calls f(signal) once it has fired; gives back how to be forgotten. */
    after(f) { if (this.fired) f(this); else this.waiters.push(f); return () => { const i = this.waiters.indexOf(f); if (i >= 0) this.waiters.splice(i, 1); }; }
    /** Nobody wants it any more. */
    cancel() {}
}

class Wait extends Signal {
    constructor(sim, dt, value) { super(sim, `a wait of ${show(dt)}`); this.event = sim.at(sim.now + dt, () => this.fire(value)); }
    cancel() { this.event.dead = true; }
}

/** A running generator; as a signal it fires when that returns. */
class Process extends Signal {
    constructor(sim, name, body, args) { super(sim, name); this.name = name; this.on = null; this.forget = null; this.started = sim.now; const g = typeof body === 'function' ? body(sim, ...args) : body; if (!g || typeof g.next !== 'function') fail('input', `${name}: a process is a generator: function* (sim) { ... }`, { component: name }); this.body = g; sim.alive.add(this); sim.at(sim.now, () => this.go('next')); }
    go(how, value) {
        if (this.fired) return;
        this.on = this.forget = null;
        let r;
        const before = this.sim.current;
        this.sim.current = this;
        try { r = this.body[how](value); } catch (e) {
            this.sim.alive.delete(this);
            if (e instanceof Interrupted) { this.fire(undefined); return; }
            if (!(e instanceof ModelError && e.detail.time !== undefined)) { e.message = `${this.name} at time ${show(this.sim.now)}: ${e.message}`; if (e instanceof ModelError) { e.detail.time = this.sim.now; e.component = e.component || this.name; } }
            throw e;
        } finally { this.sim.current = before; }
        if (r.done) { this.sim.alive.delete(this); this.fire(r.value); return; }
        const s = typeof r.value === 'number' ? this.sim.wait(r.value) : r.value;
        if (!(s instanceof Signal)) { this.go('throw', new ModelError('input', `yielded ${s === undefined ? 'nothing' : String(s)}, which cannot be waited for (yield sim.wait(...), a request, a process; yield* another generator)`)); return; }
        this.on = s;
        // Goes on by way of the event list, so that long chains of what is ready at once do not nest.
        this.forget = s.after(() => { this.forget = null; const e = this.sim.at(this.sim.now, () => this.go('next', s.value)); this.forget = () => { e.dead = true; }; });
    }
    /** Ends what it waits for: an Interrupted with the `reason` is thrown where it yielded. */
    interrupt(reason) { if (this.fired) return; if (this.forget) this.forget(); if (this.on) this.on.cancel(); this.sim.at(this.sim.now, () => this.go('throw', new Interrupted(reason))); }
}

export class Interrupted extends Error { constructor(reason) { super(`interrupted${reason === undefined ? '' : `: ${reason}`}`); this.name = 'Interrupted'; this.reason = reason; } }

/** Places that are taken and given back. Lower priority numbers are served first, then who came first. */
export class Resource {
    constructor(sim, name, capacity) { Object.assign(this, { sim, name, capacity, line: [], held: new Set(), taken: 0, count: 0, left: 0 }); const now = () => sim.now; this.queue = new Level(`${name} queue`, now); this.busy = new Level(`${name} in use`, now); this.room = new Level(`${name} places`, now, capacity); this.waits = new Tally(`${name} wait`); this.stays = new Tally(`${name} stay`); }
    /** A signal that fires with the claim to give back, or with null once `patience` has run out. */
    request({ priority = 0, amount = 1, patience = Infinity } = {}) {
        if (!(amount > 0 && amount <= this.capacity)) fail('input', `${this.name}: ${amount} asked for, of ${this.capacity} there are`, { component: this.name });
        return new Claim(this, priority, amount, patience);
    }
    release(claim) {
        if (!this.held.delete(claim)) fail('input', `${this.name}: released by one who does not hold it`, { component: this.name });
        this.taken -= claim.amount; this.busy.add(-claim.amount); this.stays.add(this.sim.now - claim.asked);
        this.serve();
    }
    /** yield* desk.use(5): waits for a place, keeps it that long, gives it back. False where patience ran out. */
    *use(time, options) { const c = yield this.request(options); if (!c) return false; try { yield this.sim.wait(time); } finally { this.release(c); } return true; }
    /** Changes how many places there are; those over the number are kept till they are given back. */
    resize(capacity) { this.capacity = capacity; this.room.set(capacity); this.serve(); }
    serve() {
        while (this.line.length && this.taken + this.line[0].amount <= this.capacity) {
            const c = this.line.shift();
            this.queue.add(-1); this.grant(c);
        }
    }
    grant(c) { this.held.add(c); this.taken += c.amount; this.busy.add(c.amount); this.count++; this.waits.add(this.sim.now - c.asked); if (c.timer) c.timer.dead = true; c.fire(c); }
    /** The share of the places in use, over time. */
    get utilization() { return this.busy.mean / this.room.mean; }
    clear() { for (const s of [this.queue, this.busy, this.room, this.waits, this.stays]) s.clear(); this.count = this.left = 0; }
}

class Claim extends Signal {
    constructor(res, priority, amount, patience) {
        super(res.sim, `a place at ${res.name}`);
        Object.assign(this, { res, priority, amount, asked: res.sim.now, timer: null });
        if (!res.line.length && res.taken + amount <= res.capacity) { res.grant(this); return; }
        let i = res.line.length;
        while (i && res.line[i - 1].priority > priority) i--;
        res.line.splice(i, 0, this); res.queue.add(1);
        if (patience < Infinity) this.timer = res.sim.at(res.sim.now + patience, () => { this.leave(); this.fire(null); });
        res.serve();
    }
    leave() { const i = this.res.line.indexOf(this); if (i >= 0) { this.res.line.splice(i, 1); this.res.queue.add(-1); this.res.left++; this.res.serve(); } if (this.timer) this.timer.dead = true; }
    cancel() { if (this.res.held.has(this)) this.res.release(this); else if (!this.fired) this.leave(); }
}

/** Things put in and taken out, one at a time, first in first out; get(wanted) takes the first for which wanted(thing) holds. */
export class Store {
    constructor(sim, name, capacity = Infinity) { Object.assign(this, { sim, name, capacity, items: [], givers: [], takers: [] }); this.level = new Level(name, () => sim.now); }
    put(item) { const s = new Pending(this.sim, `room in ${this.name}`, this.givers); s.item = item; this.givers.push(s); this.settle(); return s; }
    get(wanted = null) { const s = new Pending(this.sim, `something from ${this.name}`, this.takers); s.wanted = wanted; this.takers.push(s); this.settle(); return s; }
    settle() {
        for (let again = true; again;) {
            again = false;
            while (this.givers.length && this.items.length < this.capacity) { const g = this.givers.shift(); this.items.push(g.item); this.level.set(this.items.length); g.fire(g.item); again = true; }
            for (let k = 0; k < this.takers.length && this.items.length; k++) { const s = this.takers[k], i = s.wanted ? this.items.findIndex(s.wanted) : 0; if (i < 0) continue; const [item] = this.items.splice(i, 1); this.takers.splice(k--, 1); this.level.set(this.items.length); s.fire(item); again = true; }
        }
    }
    clear() { this.level.clear(); }
}

/** An amount of something, such as fuel: get(amount) and put(amount), each served in turn. */
export class Tank {
    constructor(sim, name, capacity = Infinity, amount = 0) { Object.assign(this, { sim, name, capacity, givers: [], takers: [] }); this.level = new Level(name, () => sim.now, amount); }
    get amount() { return this.level.value; }
    ask(list, amount, what) { if (!(amount >= 0 && amount <= this.capacity)) fail('input', `${this.name}: ${amount} is more than it can ever hold (${this.capacity})`, { component: this.name }); const s = new Pending(this.sim, what, list); s.amount = amount; list.push(s); this.settle(); return s; }
    put(amount) { return this.ask(this.givers, amount, `room for ${show(amount)} in ${this.name}`); }
    get(amount) { return this.ask(this.takers, amount, `${show(amount)} from ${this.name}`); }
    settle() {
        for (let again = true; again;) {
            again = false;
            if (this.givers.length && this.amount + this.givers[0].amount <= this.capacity) { const g = this.givers.shift(); this.level.add(g.amount); g.fire(g.amount); again = true; }
            if (this.takers.length && this.amount >= this.takers[0].amount) { const g = this.takers.shift(); this.level.add(-g.amount); g.fire(g.amount); again = true; }
        }
    }
    clear() { this.level.clear(); }
}
class Pending extends Signal { constructor(sim, what, list) { super(sim, what); this.list = list; } cancel() { const i = this.list.indexOf(this); if (i >= 0) this.list.splice(i, 1); } }

export class Sim {
    constructor({ seed = 0, start = 0 } = {}) { this.now = start; this.started = start; this.seed = seed; this.rng = new Random(seed); this.streams = new Map(); this.heap = []; this.order = 0; this.alive = new Set(); this.shared = []; this.tallies = []; this.current = null; this.events = 0; this.measured = start; this.halted = false; }

    /** Random numbers of their own by name; see random.js. */
    random(name = 'main') { let r = this.streams.get(name); if (!r) { r = this.rng.stream(name); this.streams.set(name, r); } return r; }

    resource(name, capacity = 1) { return this.share(new Resource(this, name, capacity)); }
    store(name, capacity) { return this.share(new Store(this, name, capacity)); }
    tank(name, capacity, amount) { return this.share(new Tank(this, name, capacity, amount)); }
    tally(name, options) { const t = new Tally(name, options); this.tallies.push(t); return t; }
    level(name, value) { const l = new Level(name, () => this.now, value); this.tallies.push(l); return l; }
    share(s) { this.shared.push(s); return s; }

    /** Starts a generator function: called with (sim, ...args). */
    process(name, body, ...args) { if (typeof name !== 'string') return this.process('process', name, ...(body === undefined ? args : [body, ...args])); return new Process(this, name, body, args); }
    /** Starts a process again and again, gap() apart, until `count` or the time `until`. The first comes after one gap. */
    arrivals(name, gap, body, { count = Infinity, until = Infinity } = {}) {
        const sim = this;
        return this.process(`${name} arrivals`, function* () { for (let k = 1; k <= count; k++) { yield sim.wait(typeof gap === 'function' ? gap(sim) : gap); if (sim.now > until) return; sim.process(`${name} ${k}`, body, k); } });
    }

    wait(dt, value) { if (!(dt >= 0)) fail('input', `a wait of ${dt}`); return new Wait(this, dt, value); }
    signal(what) { return new Signal(this, what); }
    /** Fires with { index, value } of the first; the others are called off. */
    any(list) {
        const s = new Signal(this, `any of ${list.map((x) => x.what).join(', ')}`), offs = [];
        s.cancel = () => { offs.forEach((f) => f()); list.forEach((x) => { if (!(x instanceof Process)) x.cancel(); }); };
        list.forEach((x, index) => { offs.push(x.after(() => { if (s.fired) return; offs.forEach((f) => f()); list.forEach((y) => { if (y !== x && !(y instanceof Process)) y.cancel(); }); s.fire({ index, value: x.value }); })); });
        return s;
    }
    /** Fires with every value once all have. */
    all(list) { const s = new Signal(this, `all of ${list.map((x) => x.what).join(', ')}`); let left = list.length; if (!left) return s.fire([]); s.cancel = () => list.forEach((x) => { if (!(x instanceof Process)) x.cancel(); }); for (const x of list) x.after(() => { if (!--left) s.fire(list.map((y) => y.value)); }); return s; }

    /** Calls f at a time to come. */
    at(t, f) {
        if (!(t >= this.now)) fail('input', `an event at ${t}, when it is already ${this.now}`);
        const e = { t, k: this.order++, f, dead: false }, H = this.heap;
        let i = H.push(e) - 1;
        while (i) { const p = (i - 1) >> 1; if (before(H[p], e)) break; H[i] = H[p]; i = p; }
        H[i] = e;
        return e;
    }
    pop() {
        const H = this.heap, top = H[0], e = H.pop(), n = H.length;
        if (n) { let i = 0; for (;;) { let c = 2 * i + 1; if (c >= n) break; if (c + 1 < n && before(H[c + 1], H[c])) c++; if (before(e, H[c])) break; H[i] = H[c]; i = c; } H[i] = e; }
        return top;
    }

    /** Forgets what was measured so far; what is under way goes on. */
    clear() { this.measured = this.now; for (const s of [...this.shared, ...this.tallies]) s.clear(); }
    /** Ends the run() under way after the event in hand. */
    halt() { this.halted = true; }

    /** Runs to a time, or till nothing is left to happen. Measuring starts after `warmup`. */
    run({ until = Infinity, warmup = 0, maxEvents = 1e8 } = {}) {
        this.halted = false;
        if (warmup > 0) this.at(this.now + warmup, () => this.clear());
        let still = 0, n = 0;
        while (this.heap.length && !this.halted) {
            if (this.heap[0].dead) { this.pop(); continue; }
            if (this.heap[0].t > until) break;
            const e = this.pop();
            if (e.t > this.now) { this.now = e.t; still = 0; } else if (++still > 1e6) fail('step', `time stands still at ${show(this.now)}: a million events have happened there${this.current ? '' : `; alive: ${[...this.alive].slice(0, 5).map((p) => p.name).join(', ')}`}`, { time: this.now });
            if (++n > maxEvents) fail('step', `more than ${maxEvents} events by ${show(this.now)}`, { time: this.now });
            this.events++;
            e.f();
        }
        if (until < Infinity && !this.halted) this.now = Math.max(this.now, until);
        for (const s of [...this.shared, ...this.tallies]) for (const l of [s, s.queue, s.busy, s.room, s.level]) if (l instanceof Level) l.turn();
        return this;
    }

    /**
     * stuck: who can never go on, once nothing is left to happen. little: for
     * each resource the mean queue L against arrivals times wait, which agree
     * where the run is long and steady. growing: queues at their end well above
     * their mean, which no mean describes.
     */
    get trust() {
        const span = this.now - this.measured, ended = !this.heap.some((e) => !e.dead), res = this.shared.filter((s) => s instanceof Resource);
        const little = res.map((r) => { const L = r.queue.mean, served = span > 0 ? r.waits.sum / span : 0; return { name: r.name, L, lambdaW: served, gap: Math.abs(L - served) / Math.max(L, served, 1e-12) }; });
        return { events: this.events, measured: span, stuck: ended ? [...this.alive].map((p) => `${p.name} waits for ${p.on ? p.on.what : 'nothing'}`) : [], little, growing: res.filter((r) => r.queue.value > 10 && r.queue.value > 3 * r.queue.mean || r.line.length > 0.1 * Math.max(100, r.count)).map((r) => r.name) };
    }
}
const before = (a, b) => a.t < b.t || (a.t === b.t && a.k < b.k);

/**
 * Runs a model many times over, each with a seed of its own. `build(sim)` sets
 * it up and returns measure(sim), which gives { name: number }. With `precision`
 * it goes on (to `most`) until each half interval is within that share of its mean.
 */
export function replicate(build, { runs = 10, until = Infinity, warmup = 0, seed = 1, level = 0.95, precision = 0, most = 1000 } = {}) {
    const all = {};
    let done = 0;
    const enough = () => done >= runs && (!precision || done >= most || Object.values(all).every((v) => { const c = confidence(v, level); return c.half <= precision * Math.abs(c.mean); }));
    while (!enough()) {
        const sim = new Sim({ seed: seed * 100003 + done }), measure = build(sim);
        if (typeof measure !== 'function') fail('input', 'replicate: build(sim) must return the function that measures');
        sim.run({ until, warmup });
        for (const [k, v] of Object.entries(measure(sim))) (all[k] = all[k] || []).push(v);
        done++;
    }
    const out = { trust: { runs: done, level, relative: 0 } };
    for (const k in all) { out[k] = { ...confidence(all[k], level), values: all[k] }; out.trust.relative = Math.max(out.trust.relative, out[k].half / Math.max(Math.abs(out[k].mean), 1e-300)); }
    return out;
}
