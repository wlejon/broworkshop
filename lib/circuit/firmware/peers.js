// lib/circuit/firmware/peers.js — what is plugged in beside a board while its program runs: the other end of a serial
// line, a device on the two-wire bus, and a probe that writes down the edges of a net. They work at the voltages of
// the nets, so a line without a pull-up or a wrong wire is a fault for them as well.
//
//   const pc = serial({ listen: 'tx', talk: 'rx', baud: 9600 });
//   const warm = i2c({ sda: 'sda', scl: 'scl', address: 0x48, registers: [0x19, 0x80] });
//   const r = rig(d, { program, peers: [pc, warm] });
//   r.run(0.1);  pc.text;  pc.send('go\n');  warm.log;
//
// A peer has `links`, pairs of a net and the 'VCC' or 'GND' of the chip that it can join it to, and `bells` for its
// times; attach(rig, first) tells it the number of its first link, and look(t) comes after every step of the circuit.

const STRONG = 1 / 100, OPEN = 1 / 50;

/** Whether a net is high, with room between: above 0.6 of the supply, or below 0.4, else as it was. */
class Line {
    constructor(rig, net) { this.rig = rig; this.node = rig.node(net); this.high = rig.share(this.node) > 0.5; }
    read() { const u = this.rig.share(this.node); if (u > 0.6) this.high = true; else if (u < 0.4) this.high = false; return this.high; }
}

class Serial {
    constructor({ listen = null, talk = null, baud = 9600 }) {
        this.listens = listen; this.talks = talk; this.baud = baud; this.bytes = []; this.errors = 0; this.queue = []; this.frame = null;
        this.links = talk ? [[talk, 'VCC'], [talk, 'GND']] : [];
        this.ear = { due: Infinity, fire: (t) => this.hear(t) }; this.mouth = { due: Infinity, fire: (t) => this.say(t) }; this.bells = [this.ear, this.mouth];
    }
    get nets() { return [this.listens, this.talks].filter(Boolean); }
    attach(rig, first) { this.rig = rig; this.first = first; if (this.talks) this.put(1); if (this.listens) { this.line = new Line(rig, this.listens); this.was = this.line.high; } }
    put(high) { this.rig.set(this.first, high ? STRONG : 0); this.rig.set(this.first + 1, high ? 0 : STRONG); }
    /** What was heard, as text. */
    get text() { return String.fromCharCode(...this.bytes); }
    /** Sends a text or bytes, eight bits, no parity, one stop bit. */
    send(what) {
        if (!this.talks) throw new Error('firmware: this serial peer has no net to talk on');
        for (const b of typeof what === 'string' ? [...what].map((c) => c.charCodeAt(0) & 255) : what) this.queue.push(0, ...Array.from({ length: 8 }, (_, i) => (b >> i) & 1), 1);
        if (this.mouth.due === Infinity) this.mouth.due = this.rig.live.t;
    }
    say(t) { if (!this.queue.length) { this.mouth.due = Infinity; return; } this.put(this.queue.shift()); this.mouth.due = t + 1 / this.baud; }
    look(t) {
        if (!this.listens || this.frame) return;
        const now = this.line.read();
        if (this.was && !now) { this.frame = []; this.ear.due = t + 0.5 / this.baud; }
        this.was = now;
    }
    hear(t) {
        const f = this.frame, now = this.line.read();
        f.push(now ? 1 : 0);
        if (f.length < 10 && !(f.length === 1 && now)) { this.ear.due = t + 1 / this.baud; return; }
        // A frame ends high; what does not is another speed, or no serial line at all.
        if (f.length === 10) { if (now) this.bytes.push(f.slice(1, 9).reduce((s, b, i) => s | (b << i), 0)); else this.errors++; }
        this.frame = null; this.was = now; this.ear.due = Infinity;
    }
}

class Device {
    constructor({ sda = 'sda', scl = 'scl', address, registers = null, write = null, read = null }) {
        if (!(address >= 0 && address < 128)) throw new RangeError(`firmware: an address on the two-wire bus is 0 to 127, not ${address}`);
        Object.assign(this, { sda, scl, address }); this.log = []; this.pointer = 0; this.registers = registers;
        // With registers the first byte written says which, and what follows is written there or read from there on.
        this.onWrite = write || ((b, k) => { if (!registers) return; if (!k) this.pointer = b; else if (Array.isArray(registers) || ArrayBuffer.isView(registers)) registers[this.pointer++] = b; });
        this.onRead = read || (() => { const p = this.pointer++; return (typeof registers === 'function' ? registers(p) : registers?.[p]) ?? 255; });
        this.links = [[sda, 'GND']]; this.bells = [];
    }
    get nets() { return [this.sda, this.scl]; }
    attach(rig, first) { this.rig = rig; this.first = first; this.d = new Line(rig, this.sda); this.c = new Line(rig, this.scl); this.was = [this.c.high, this.d.high]; this.state = 'idle'; this.bits = 0; this.byte = 0; this.saysYes = false; }
    pull(low) { this.rig.set(this.first, low ? OPEN : 0); }
    look() {
        const c = this.c.read(), d = this.d.read(), [c0, d0] = this.was;
        this.was = [c, d];
        if (c && c0 && d !== d0) { this.pull(false); this.saysYes = false; this.bits = 0; this.byte = 0; this.state = d ? 'idle' : 'address'; return; }
        if (c === c0 || this.state === 'idle') return;
        if (c) this.rise(d); else this.fall();
    }
    rise(d) { if (this.state === 'read') { if (this.bits === 8) this.more = !d; } else if (this.bits < 8) { this.byte = ((this.byte << 1) | (d ? 1 : 0)) & 255; this.bits++; } }
    fall() {
        if (this.state === 'read') {
            this.bits++;
            if (this.bits === 9) { if (this.more) this.next(); else { this.pull(false); this.state = 'idle'; } } else this.pull(this.bits < 8 && !((this.byte >> (7 - this.bits)) & 1));
            return;
        }
        if (this.saysYes) {
            this.saysYes = false; this.pull(false);
            const reads = this.state === 'address' && this.byte & 1;
            if (this.state === 'address') this.log.push({ read: !!reads, bytes: [] });
            this.bits = 0; this.byte = 0;
            if (reads) { this.state = 'read'; this.next(); } else this.state = 'write';
            return;
        }
        if (this.bits < 8) return;
        if (this.state === 'address') { if (this.byte >> 1 !== this.address) { this.state = 'idle'; return; } } else { const { bytes } = this.log[this.log.length - 1]; this.onWrite(this.byte, bytes.length); bytes.push(this.byte); }
        this.saysYes = true; this.pull(true);
    }
    next() { this.byte = this.onRead() & 255; this.log[this.log.length - 1].bytes.push(this.byte); this.bits = 0; this.pull(!(this.byte >> 7)); }
}

class Probe {
    constructor(net) { this.net = net; this.links = []; this.bells = []; this.edges = []; }
    get nets() { return []; }
    attach(rig) { this.rig = rig; this.line = new Line(rig, this.net); this.start = this.line.high; this.was = this.line.high; }
    look(t) { const now = this.line.read(); if (now !== this.was) { this.edges.push([t, now]); this.was = now; } }
    /** From its edges: { period, hertz, duty } on the average, null where it does not repeat; `from` in seconds. */
    measure(from = 0) {
        const e = this.edges.filter(([t]) => t >= from), ups = e.filter(([, up]) => up).map(([t]) => t);
        if (ups.length < 2) return { period: null, hertz: null, duty: null };
        const end = ups[ups.length - 1], period = (end - ups[0]) / (ups.length - 1);
        let high = 0;
        e.forEach(([t, up], i) => { if (up && t < end && e[i + 1]) high += e[i + 1][0] - t; });
        return { period, hertz: 1 / period, duty: high / (end - ups[0]) };
    }
}

/** The other end of a serial line: it hears the net `listen` and talks on `talk`. .text, .bytes, .errors, .send(). */
export const serial = (options) => new Serial(options);
/** A device on the two-wire bus: its registers as a list or a function (number) => byte, or write(byte, which) and read(). .log has what was said. */
export const i2c = (options) => new Device(options);
/** Writes down when a net goes high and low: .edges [[t, high]], .measure(). */
export const probe = (net) => new Probe(net);
