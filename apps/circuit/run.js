// apps/circuit/run.js: a design that runs, with the program in its chip where it has one, carried on bit by bit so that
// a value can be turned, a button pressed and the light dimmed meanwhile.

import { bench, isGround } from '/lib/circuit/index.js';
import { assemble, kindOf, Live, rig } from '/lib/circuit/firmware/index.js';

/** The chip of a design that programs run in here, or null. */
export function chipIn(d) { for (const p of d.parts.values()) if (p.def.mcu) { try { return { ref: p.ref, kind: kindOf(p) }; } catch { /* one that is not simulated */ } } return null; }
/** The resistance of a light sensor in so many lux. */
export const inLight = (part, lux) => part.value * (Math.max(lux, 1e-3) / part.def.light.lux) ** -part.def.light.gamma;
export const ROOM = 100;                    // lux, where nothing else is said
const RISE = 1e-3;                          // the time a supply takes to come up when it is plugged in

export class Run {
    /** `program` is assembly or a HEX file (which begins with ':'); `lux`, `celsius` and `wiper` are what the parts were set to. */
    constructor(d, { program = null, lux = {}, celsius = {}, wiper = {}, keep = 30000 } = {}) {
        this.d = d; this.fault = null; this.lit = new Map(); this.down = new Set(); this.notes = [];
        const chip = chipIn(d);
        if (chip && program) {
            this.rig = rig(d, { ref: chip.ref, program: /^\s*:/.test(program) ? program : assemble(program, { chip: chip.kind.name }), keep });
            this.live = this.rig.live; this.bench = this.rig.bench;
        } else {
            // As when it is plugged in: the supplies come up from nothing, so that what swings by itself begins to.
            const sources = Object.fromEntries([...d.supplies].filter(([n]) => d.nets().has(n) && !isGround(n)).map(([n, v]) => [n, { pwl: [[0, 0], [RISE, v]] }]));
            this.bench = bench(d, { sources }); this.live = new Live(this.bench.circuit(), { keep }); this.rising = Object.keys(sources).length > 0;
            this.notes = [...this.bench.notes];
            if (chip) this.notes.unshift(`${chip.ref} has no program: its pins do nothing`);
        }
        this.meters();
        for (const p of d.parts.values()) {
            if (p.def.light) this.light(p.ref, lux[p.ref] ?? ROOM);
            if (p.kind === 'RV' && wiper[p.ref] !== undefined) this.turn(p.ref, wiper[p.ref]);
        }
        for (const [ref, c] of Object.entries(celsius)) this.warm(ref, c);
        this.shown = 0;
    }
    get engine() { return this.live.engine; }
    get t() { return this.rig ? this.rig.t : this.live.t; }

    /** Every LED's current is summed up over time, for how bright it seems. */
    meters() {
        const leds = [...this.d.parts.values()].filter((p) => p.def.led && this.engine.byName.has(p.ref)).map((p) => ({ ref: p.ref, device: this.engine.device(p.ref), sum: 0, last: 0 }));
        let was = this.live.t, since = was;
        this.live.watchers.push((t) => { const h = t - was; was = t; for (const l of leds) { const i = Math.max(0, l.device.info(this.engine).i); l.sum += h * (i + l.last) / 2; l.last = i; } });
        this.mean = () => { const span = this.live.t - since; if (span < 2e-3) return; since = this.live.t; for (const l of leds) { this.lit.set(l.ref, l.sum / span); l.sum = 0; } };
    }
    /** The mean current of an LED since it was asked for before, A. */
    glow(ref) { return this.lit.get(ref) || 0; }

    // ---- Time ----

    /** On by some seconds, all at once. */
    step(seconds) {
        if (this.fault) return this;
        const to = this.live.t + seconds;
        try {
            if (this.rig) { this.rig.run(seconds); if (this.rig.chip.fault) this.fault = `The program stopped. ${this.rig.chip.fault}`; } else {
                if (this.rising && this.live.t < RISE && to >= RISE) { this.live.advance(RISE); this.risen(); }
                this.live.advance(Math.max(to, this.live.t));
            }
        } catch (e) { this.fault = String(e.message || e).replace(/^\w+: /, ''); }
        return this;
    }
    risen() { this.rising = false; for (const n of this.d.supplies.keys()) { const s = this.engine.byName.get(`feed:${n}`); if (s) s.w = { ...s.w, dc: this.fed?.get(n) ?? this.d.supplies.get(n), of: null }; } }
    /** On by some seconds, but for no longer than `budget` ms of the clock: the seconds it came to. */
    go(seconds, budget = 12) {
        const from = this.t, end = from + seconds, until = performance.now() + budget, slice = Math.max(1e-9, Math.min(seconds / 8, this.rig ? 2.5e-4 : Infinity));
        // The chip goes by whole cycles.
        while (this.t < end - (this.rig ? 1.5e-6 : 1e-12) && !this.fault && performance.now() < until) this.step(Math.min(slice, end - this.t));
        this.mean();
        return this.t - from;
    }

    // ---- What is done to it ----

    /** The design with other values; what is joined has to be the same. */
    adjust(d) {
        const old = this.d;
        this.d = d;
        if (this.rig) this.rig.design = d;
        for (const p of d.parts.values()) {
            if (old.parts.get(p.ref).value === p.value) continue;
            const x = this.engine.byName.get(p.ref);
            if (p.kind === 'RV') this.turn(p.ref, this.wiperOf(p.ref)); else if (p.def.light) this.light(p.ref, this.lux?.[p.ref] ?? ROOM);
            else if (p.kind === 'R') x.r = x.R = Math.max(p.value, 1e-3); else if (p.kind === 'C') x.c = p.value; else if (p.kind === 'L') x.l = p.value; else return false;
            this.live.kick();
        }
        for (const [n, v] of d.supplies) if (old.supplies.get(n) !== v) this.feed(n, v);
        return true;
    }
    set(name, ohms) { const x = this.engine.device(name); x.r = x.R = ohms; this.live.kick(); }
    press(ref, down = true) { this.set(ref, down ? 0.05 : 1e9); if (down) this.down.add(ref); else this.down.delete(ref); return this; }
    wiperOf(ref) { return this.wiper?.[ref] ?? this.d.part(ref).options.wiper ?? 0.5; }
    turn(ref, share) { const { value } = this.d.part(ref); this.wiper = { ...this.wiper, [ref]: share }; this.set(`${ref}.a`, Math.max(1, value * share)); this.set(`${ref}.b`, Math.max(1, value * (1 - share))); return this; }
    light(ref, lux) { this.lux = { ...this.lux, [ref]: lux }; this.set(ref, inLight(this.d.part(ref), lux)); return this; }
    warm(ref, celsius) { this.rig?.real.get(ref) && (this.rig.peer(ref).celsius = celsius); return this; }
    feed(net, volts) { this.fed = (this.fed || new Map()).set(net, volts); const s = this.engine.byName.get(`feed:${net}`); if (s && !this.rising) { s.w = { ...s.w, dc: volts, of: null }; this.live.kick(); } return this; }

    // ---- What there is ----

    v(net) { return this.live.v(this.bench.spot(net)); }
    /** { volts, amps } of a part of two pins from its first to its second, amps null for what is not calculated. */
    part(ref) { const p = this.d.part(ref), E = this.engine, at = p.pins.map((q) => this.live.v(this.bench.at(p, q.n))); return { volts: at[0] - (at[1] ?? 0), amps: p.pins.length === 2 && E.byName.has(ref) ? E.device(ref).info(E).i : null }; }
    /** The peers that are seen or set: displays, thermometers, servos, by the names of their parts. */
    get peers() { return this.rig ? this.rig.real : new Map(); }
    check() { return this.rig ? this.rig.check() : { ok: !this.fault, problems: this.fault ? [this.fault] : [], notes: this.notes }; }
    /** The course of a net from one time to another, as [t, least, most] in `columns` parts of it. */
    course(net, from, to, columns) {
        const { T, X } = this.live, i = this.live.node(this.bench.spot(net)), out = [];
        let lo = 0, hi = T.length - 1;
        while (lo < hi) { const m = (lo + hi + 1) >> 1; if (T[m] <= from) lo = m; else hi = m - 1; }
        const width = (to - from) / columns;
        let k = lo, last = X[lo][i];
        for (let c = 0; c < columns; c++) {
            const a = from + c * width, b = a + width;
            if (b < T[0] || a > T[T.length - 1]) { out.push(null); continue; }
            // Between two steps it goes straight.
            const at = (t) => { let j = k; while (j < T.length - 1 && T[j + 1] < t) j++; if (j >= T.length - 1) return X[T.length - 1][i]; const s = (t - T[j]) / (T[j + 1] - T[j] || 1); return X[j][i] + (X[j + 1][i] - X[j][i]) * Math.max(0, Math.min(1, s)); };
            let least = Math.min(last, at(b)), most = Math.max(last, at(b));
            last = at(b);
            while (k < T.length - 1 && T[k + 1] <= b) { k++; const x = X[k][i]; if (x < least) least = x; if (x > most) most = x; }
            out.push([a, least, most]);
        }
        return out;
    }
}
