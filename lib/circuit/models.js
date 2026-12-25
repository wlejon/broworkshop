// lib/circuit/models.js — models of regulators, timers and gates for lib/model's circuits, by what they do
// at their pins and not by the transistors in them.
//
// A Behaviour is a device for lib/model/circuit/analysis.js: a function from the voltages of its pins (and of
// states of its own, which follow a target in a time constant) to the current it takes at each. The slopes that
// Newton's method wants are found by differences, so the functions are kept smooth.

const STEP = 1e-6, G = 1e-3;

/** 0 to 1 as x passes nothing. */
const pass = (x) => (x > 40 ? 1 : x < -40 ? 0 : 1 / (1 + Math.exp(-x)));
/** ln(1 + e^x). */
const ramp = (x) => (x > 40 ? x : x < -40 ? 0 : Math.log1p(Math.exp(x)));

export class Behaviour {
    /**
     * `ends` are the nodes of its pins; `states` [{ name, tau }] are kept in nodes of its own. `flow(v)` takes the
     * voltages, pins first, and gives the currents into the pins, then the targets of the states.
     */
    constructor(name, ends, flow, states = []) {
        this.name = name; this.nodes = [...ends, ...states.map((s) => `${name}.${s.name}`)]; this.pins = ends.length;
        this.flow = flow; this.taus = states.map((s) => s.tau); this.branches = [];
    }
    setup(S) { this.h = this.n.map((i) => this.n.map((j) => S.at(i, j))); }
    reset() {}
    ac() {}
    noise() { return []; }
    corners() { return []; }
    accept() {}

    /** The currents into every node, at rest. */
    take(v) { const out = this.flow(v); for (let k = this.pins; k < v.length; k++) out[k] = G * (v[k] - out[k]); return out; }
    load(S) {
        const { n, h, pins } = this, v = n.map((i) => S.x[i]), i = this.take(v);
        n.forEach((at, k) => { S.f[at] += i[k]; S.size[at] = Math.max(S.size[at], Math.abs(i[k]), k < pins ? 0 : G); });
        for (let j = 0; j < n.length; j++) {
            const was = v[j];
            v[j] = was + STEP; const up = this.take(v);
            v[j] = was - STEP; const down = this.take(v);
            v[j] = was;
            for (let k = 0; k < n.length; k++) S.g[h[k][j]] += (up[k] - down[k]) / (2 * STEP);
        }
        this.taus.forEach((tau, k) => { const at = n[pins + k]; S.q[at] += G * tau * S.x[at]; S.c[h[pins + k][pins + k]] += G * tau; });
    }
    info(S) {
        const v = this.n.map((i) => S.x[i]), i = this.take(v);
        let p = 0;
        for (let k = 0; k < this.pins; k++) p += v[k] * i[k];
        return { v: v[0] - (v[1] || 0), i: i[0], p, volts: v.slice(0, this.pins), currents: i.slice(0, this.pins), states: v.slice(this.pins) };
    }
    book(S) { return { loss: this.info(S).p, supply: 0, held: 0 }; }
}

/** A constant current that needs some half a volt to flow. Each chip has one, so its slope is written out. */
class Drain extends Behaviour {
    constructor(name, ends, amps) { super(name, ends, ([a, b]) => { const i = amps * Math.tanh((a - b) / 0.5); return [i, -i]; }); this.amps = amps; }
    load(S) {
        const a = this.n[0], b = this.n[1], u = Math.tanh((S.x[a] - S.x[b]) / 0.5), i = this.amps * u, slope = this.amps * (1 - u * u) / 0.5, size = Math.abs(i), [[aa, ab], [ba, bb]] = this.h;
        S.f[a] += i; S.f[b] -= i;
        if (size > S.size[a]) S.size[a] = size;
        if (size > S.size[b]) S.size[b] = size;
        S.g[aa] += slope; S.g[ab] -= slope; S.g[ba] -= slope; S.g[bb] += slope;
    }
}
/** Such a current. Ends: plus, minus. */
export const drain = (name, ends, amps) => new Drain(name, ends, amps);

/**
 * A linear regulator. Ends: in, out, ground, and enable where it has one. It gives `volts`, less where the input is
 * not `drop` above that, through `ohms`, up to `amps`; a change of its input comes through by `psrr` dB less.
 */
export function regulator(name, ends, { volts, drop, amps, ohms, idle, psrr = 60 }) {
    const soft = 0.01, edge = 0.02, leak = 10 ** (-psrr / 20);
    return new Behaviour(name, ends, ([vin, vout, gnd, en]) => {
        const u = vin - gnd, on = en === undefined ? 1 : pass((en - gnd - 1) / 0.03);
        // The lesser of what it is set to and what the input leaves over, without a corner.
        const set = volts + (u - volts - drop - 1) * leak, left = u - drop, low = Math.min(set, left), target = low - soft * ramp(-Math.abs(set - left) / soft);
        const z = (target - (vout - gnd)) / ohms / amps, i = amps * edge * (ramp(z / edge) - ramp((z - 1) / edge)) * on, own = idle * Math.tanh(u / 0.5) * on;
        return [i + own, -i, -own, ...(en === undefined ? [] : [0])];
    });
}

/** The timer 555. Ends: ground, trigger, out, reset, control, threshold, discharge, supply. */
export function timer(name, ends) {
    // The latch flips where q passes 0.62 downwards and 0.36 upwards. The discharge has to turn between the two, and
    // steeply: were it to begin before the latch has flipped, the capacitor would stand still at the threshold.
    return new Behaviour(name, ends, ([g, trig, out, reset, ctrl, thres, dis, vcc, q]) => {
        const u = vcc - g, w = 0.002 * Math.max(u, 1), set = pass((g + (ctrl - g) / 2 - trig) / w), clear = pass((thres - ctrl) / w), held = pass((0.7 - (reset - g)) / 0.02);
        const target = (1 - held) * (set + (1 - set) * (1 - clear) * pass((q - 0.5) / 0.05));
        const io = (out - (g + 0.1 + q * (u - 1.3))) / 10, id = (dis - g) * (1e-9 + pass((0.5 - q) / 0.01) / 15), top = (ctrl - vcc) / 5e3, low = (ctrl - g) / 1e4, pull = (reset - vcc) / 1e5, own = 3e-3 * Math.tanh(u);
        // What it gives comes from the supply, and what it takes goes to the ground.
        return [-io * (1 - q) - id - low - own, 0, io, pull, top + low, 0, id, own - io * q - top - pull, target];
    }, [{ name: 'q', tau: 1e-7 }]);
}

const LOGIC = { nand: (a) => 1 - a[0] * a[1], and: (a) => a[0] * a[1], or: (a) => a[0] + a[1] - a[0] * a[1], xor: (a) => a[0] + a[1] - 2 * a[0] * a[1], not: (a) => 1 - a[0], schmitt: (a) => 1 - a[0] };

/** A gate of the 74HC family. Ends: its inputs, out, supply, ground. */
export function gate(name, ends, logic) {
    const count = ends.length - 3, f = LOGIC[logic];
    return new Behaviour(name, ends, (v) => {
        const out = v[count], vcc = v[count + 1], g = v[count + 2], q = v[count + 3], u = vcc - g, w = 0.01 * Math.max(u, 1);
        const turn = logic === 'schmitt' ? 0.36 + 0.22 * pass((q - 0.5) / 0.05) : 0.5, a = v.slice(0, count).map((x) => pass((x - g - turn * u) / w)), io = (out - g - q * u) / 50;
        return [...a.map(() => 0), io, -io * q, -io * (1 - q), f(a)];
    }, [{ name: 'q', tau: 1e-8 }]);
}
