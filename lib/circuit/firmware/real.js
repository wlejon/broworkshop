// lib/circuit/firmware/real.js — parts that can be bought, as they behave at their pins while a program talks to them: the
// thermometer DS18B20, a display with an SSD1306, the shift register 74HC595, and a servo.
//
//   const warm = thermometer({ line: 'dq', celsius: 21.5 });        // celsius also as a function of the time
//   const oled = display({ sda: 'sda', scl: 'scl' });               // or { sck, mosi, dc, cs }
//   const r = rig(d, { program, peers: [warm, oled] }).run(1);
//   oled.screen.picture.save('screen.png');  oled.screen.text;  oled.screen.lit(3, 4);
//
// Where the design has such a part the rig puts it in by itself: r.peer('U2').celsius = 30. All of it is from memory of
// the data sheets.

import { Picture } from '../shapes.js';
import { show } from '../units.js';
import { i2c, Line, spi } from './peers.js';

const STRONG = 1 / 50, OPEN = 1 / 25;

// ---- The thermometer on one wire ----

/** The check byte of Dallas: x^8 + x^5 + x^4 + 1, the lowest bit first. */
export function crc8(bytes) { let c = 0; for (const b of bytes) { c ^= b; for (let i = 0; i < 8; i++) c = c & 1 ? (c >> 1) ^ 0x8C : c >> 1; } return c; }

class Thermometer {
    constructor({ line = 'dq', celsius = 21, serial: number = 0x0000A1B2C3 } = {}) {
        this.net = line; this.celsius = celsius; this.links = [[line, 'GND']]; this.log = []; this.problems = [];
        const id = [0x28, ...Array.from({ length: 6 }, (_, i) => Math.floor(number / 256 ** i) & 255)];
        this.rom = [...id, crc8(id)];
        // As it wakes up: 85 degrees, which is the sign of a reading without a conversion.
        this.pad = [0x50, 0x05, 0x4B, 0x46, 0x7F, 0xFF, 0x0C, 0x10]; this.saved = [0x4B, 0x46, 0x7F]; this.work = null;
        this.bell = { due: Infinity, fire: (t) => { const f = this.then; this.bell.due = Infinity; f(t); } }; this.bells = [this.bell];
    }
    get nets() { return [this.net]; }
    attach(rig, first) { this.rig = rig; this.first = first; this.line = new Line(rig, this.net); this.was = this.line.high; this.talk = null; this.fell = null; this.mine = false; }
    pull(low) { this.mine = low; this.rig.set(this.first, low ? OPEN : 0); }
    after(t, f) { this.then = f; this.bell.due = t; }
    doubt(text) { if (!this.problems.includes(text)) this.problems.push(text); }
    look(t) {
        const now = this.line.read();
        if (now === this.was) return;
        this.was = now;
        if (!now) { if (!this.mine) { this.fell = t; this.slot(t); } return; }
        if (this.fell === null) return;
        const low = t - this.fell;
        this.fell = null;
        if (low >= 480e-6) {
            // It says that it is there: after 30 us it holds the line low for 120.
            this.talk = this.session(); this.ask = this.talk.next().value;
            this.after(t + 30e-6, (u) => { this.pull(true); this.after(u + 120e-6, () => this.pull(false)); });
        } else if (this.talk && !this.gave && low > 15e-6 && low < 60e-6) this.doubt(`The line ${this.net} was held low for ${show(low, 's')}; 1 to 15 us are a one and 60 to 120 a zero, and this may be read as either`);
    }
    /** The master has pulled the line down: a bit to give, or one to take 30 us later. */
    slot(t) {
        this.gave = false; this.now = t;
        if (!this.talk || this.bell.due < Infinity) return;
        const ask = typeof this.ask === 'function' ? this.ask(t) : this.ask;
        if (ask === null) { this.after(t + 30e-6, (u) => { this.now = u; this.go(this.line.read() ? 1 : 0); }); return; }
        this.gave = true;
        if (!ask) { this.pull(true); this.after(t + 30e-6, () => this.pull(false)); }
        this.go();
    }
    go(bit) { const r = this.talk.next(bit); if (r.done) this.talk = null; else this.ask = r.value; }
    *byte() { let b = 0; for (let i = 0; i < 8; i++) b |= (yield null) << i; return b; }
    *send(bytes) { for (const b of bytes) for (let i = 0; i < 8; i++) yield (b >> i) & 1; }
    /** What is said after a reset: yields null for a bit from the master, a bit to give, or a function that makes one. */
    *session() {
        const how = yield* this.byte(), own = (i) => (this.rom[i >> 3] >> (i & 7)) & 1;
        if (how === 0x33) yield* this.send(this.rom);
        else if (how === 0x55) { for (let i = 0; i < 64; i++) if ((yield null) !== own(i)) return; } else if (how === 0xF0) { for (let i = 0; i < 64; i++) { yield own(i); yield 1 - own(i); if ((yield null) !== own(i)) return; } } else if (how !== 0xCC) { this.log.push({ rom: how, known: false }); return; }
        const what = yield* this.byte();
        this.log.push({ rom: how, command: what });
        if (what === 0x44) {
            const steps = (this.pad[4] >> 5) & 3, c = typeof this.celsius === 'function' ? this.celsius(this.now) : this.celsius, raw = Math.floor(Math.max(-55, Math.min(125, c)) * 16) & (0xFFFF << (3 - steps)) & 0xFFFF;
            this.work = { ready: this.now + 0.75 / 2 ** (3 - steps), raw };
            for (;;) yield (t) => (t >= this.work.ready ? 1 : 0);
        } else if (what === 0xBE) {
            if (this.work) { if (this.now >= this.work.ready) { this.pad[0] = this.work.raw & 255; this.pad[1] = this.work.raw >> 8; this.work = null; } else this.doubt(`The temperature was read ${show(this.work.ready - this.now, 's')} before its conversion was done: it is the one before`); }
            yield* this.send([...this.pad, crc8(this.pad)]);
        } else if (what === 0x4E) { for (const i of [2, 3, 4]) { const b = yield* this.byte(); this.pad[i] = i === 4 ? (b & 0x60) | 0x1F : b; } } else if (what === 0x48) this.saved = this.pad.slice(2, 5);
        else if (what === 0xB8) { this.pad.splice(2, 3, ...this.saved); for (;;) yield 1; } else if (what === 0xB4) for (;;) yield 1;
        // Read slots beyond the end give ones, as the line does by itself.
    }
}

// ---- The display ----

const ARGS = { 0x20: 1, 0x21: 2, 0x22: 2, 0x26: 6, 0x27: 6, 0x29: 5, 0x2A: 5, 0x81: 1, 0x8D: 1, 0xA3: 2, 0xA8: 1, 0xD3: 1, 0xD5: 1, 0xD9: 1, 0xDA: 1, 0xDB: 1 };

/** The SSD1306 behind its bus: 128 columns and pages of eight rows. It is seen as modules have the glass, upright with A1 and C8. */
export class Screen {
    constructor(height = 64) {
        if (![32, 64].includes(height)) throw new RangeError(`firmware: a display has 32 or 64 rows, not ${height}`);
        this.width = 128; this.height = height; this.ram = new Uint8Array(1024); this.fresh = new Uint8Array(height * 16).fill(1); this.unknown = new Set(); this.need = null; this.written = 0;
        Object.assign(this, { on: false, pump: false, all: false, inverse: false, turned: false, flipped: false, start: 0, offset: 0, contrast: 0x7F, mode: 2, column: 0, page: 0, columns: [0, 127], pages: [0, 7] });
    }
    take(byte, data) {
        if (data) { this.put(byte); return; }
        if (this.need) { this.need.args.push(byte); if (this.need.args.length === this.need.count) { const { code, args } = this.need; this.need = null; this.command(code, args); } return; }
        if (ARGS[byte]) this.need = { code: byte, count: ARGS[byte], args: [] }; else this.command(byte, []);
    }
    command(c, [a, b]) {
        if (c < 0x10) this.column = (this.column & 0x70) | c; else if (c < 0x20) this.column = (this.column & 15) | ((c & 7) << 4);
        else if (c === 0x20) this.mode = a & 3; else if (c === 0x21) { this.columns = [a & 127, b & 127]; this.column = a & 127; } else if (c === 0x22) { this.pages = [a & 7, b & 7]; this.page = a & 7; } else if (c >= 0x40 && c < 0x80) this.start = c & 63;
        else if (c === 0x81) this.contrast = a; else if (c === 0x8D) this.pump = !!(a & 4); else if (c === 0xA0 || c === 0xA1) this.turned = c === 0xA1; else if (c === 0xA4 || c === 0xA5) this.all = c === 0xA5; else if (c === 0xA6 || c === 0xA7) this.inverse = c === 0xA7;
        else if (c === 0xAE || c === 0xAF) this.on = c === 0xAF; else if (c >= 0xB0 && c < 0xB8) this.page = c & 7; else if (c >= 0xC0 && c < 0xD0) this.flipped = !!(c & 8); else if (c === 0xD3) this.offset = a & 63;
        else if (c === 0x2F) this.scrolls = true; else if (!(c in ARGS) && c !== 0x2E && c !== 0xE3) this.unknown.add(c);
    }
    put(byte) {
        // Turning the columns round has an effect on what is written afterwards, not on what is there.
        const at = this.page * 128 + (this.turned ? this.column : 127 - this.column);
        this.ram[at] = byte; this.fresh[at] = 0; this.written++;
        const [c0, c1] = this.mode === 2 ? [0, 127] : this.columns, [p0, p1] = this.pages, across = () => { if (this.column === c1) { this.column = c0; return true; } this.column = (this.column + 1) & 127; return false; }, down = () => { if (this.page === p1) { this.page = p0; return true; } this.page = (this.page + 1) & 7; return false; };
        if (this.mode === 1) { if (down()) across(); } else if (across() && this.mode === 0) down();
    }
    /** Whether the point x to the right and y down from the upper left is lit. */
    lit(x, y) {
        if (!this.on || !this.pump) return false;
        if (this.all) return true;
        const row = ((this.flipped ? y : this.height - 1 - y) + this.start + this.offset) & 63;
        return !!((this.ram[(row >> 3) * 128 + x] >> (row & 7)) & 1) !== this.inverse;
    }
    /** How many points are lit. */
    get count() { let n = 0; for (let y = 0; y < this.height; y++) for (let x = 0; x < 128; x++) if (this.lit(x, y)) n++; return n; }
    /** The rows as text, '#' and '.'. */
    get rows() { return Array.from({ length: this.height }, (_, y) => Array.from({ length: 128 }, (_, x) => (this.lit(x, y) ? '#' : '.')).join('')); }
    /** The picture as text, two rows to a line. */
    get text() { const r = this.rows, out = []; for (let y = 0; y < this.height; y += 2) out.push(Array.from({ length: 128 }, (_, x) => ' \u2580\u2584\u2588'[(r[y][x] === '#' ? 1 : 0) + (r[y + 1][x] === '#' ? 2 : 0)]).join('').trimEnd()); return out.join('\n'); }
    /** The picture as it glows, for .save('screen.png'), .svg() or .canvas(). */
    get picture() {
        const k = 4, m = 12, out = [], light = Math.round(120 + 135 * this.contrast / 255), ink = `rgb(${Math.round(light * 0.72)},${Math.round(light * 0.9)},${light})`;
        this.rows.forEach((row, y) => { for (const run of row.matchAll(/#+/g)) { const x0 = m + run.index * k, x1 = x0 + run[0].length * k, y0 = m + y * k; out.push({ t: 'path', d: [[x0, y0], [x1, y0], [x1, y0 + k - 0.5], [x0, y0 + k - 0.5]], close: true, fill: ink }); } });
        return new Picture(128 * k + 2 * m, this.height * k + 2 * m, out, { paper: '#07090c', title: 'display' });
    }
    get problems() {
        const left = this.fresh.reduce((s, v) => s + v, 0);
        return [
            ...(this.on && left ? [`The display is on and ${left} of its ${this.fresh.length} bytes were never written: they are dark here, and chance on a real one. Clear all of it first.`] : []),
            ...(this.on && !this.pump ? ['The display is turned on without its charge pump, and stays dark. Send 0x8D, 0x14 before 0xAF.'] : []), ...(this.written && !this.on ? ['The display was written to and never turned on. Send 0xAF.'] : []),
            ...(this.unknown.size ? [`The display was given what is no command: ${[...this.unknown].map((c) => `0x${c.toString(16)}`).join(', ')}. Look for an argument too many or too few, or data sent as commands.`] : []), ...(this.scrolls ? ['The display is set to scroll by itself, which is not simulated.'] : []),
        ];
    }
}

/** A display with an SSD1306, on the two-wire bus { sda, scl, address } or on SPI { sck, mosi, dc, cs }: its .screen. */
export function display({ height = 64, sda = 'sda', scl = 'scl', address = 0x3C, sck = null, mosi = 'mosi', dc = 'dc', cs = null } = {}) {
    const screen = new Screen(height);
    let peer;
    if (sck) peer = spi({ sck, mosi, cs, also: dc, answer: (b, k, data) => { screen.take(b, data); return 0xFF; } });
    else {
        // A byte that says what follows: bit 6 for data, bit 7 for one alone.
        let control = true, data = false, one = false;
        peer = i2c({ sda, scl, address, write: (b, k) => { if (!k) control = true; if (control) { one = !!(b & 128); data = !!(b & 64); control = false; } else { screen.take(b, data); control = one; } } });
    }
    peer.screen = screen;
    return peer;
}

// ---- The shift register ----

class Register {
    /** `outputs` are the nets of QA to QH, null where nothing is; `next` that of the output for another one behind it. */
    constructor({ data, clock, latch, enable = null, clear = null, outputs = [], next = null }) {
        if (!data || !clock || !latch) throw new TypeError('firmware: a shift register wants the nets of data, clock and latch');
        Object.assign(this, { data, clock, latch, enable, clear, outputs, next }); this.bits = 0; this.value = 0; this.bells = [];
        this.legs = [...outputs.map((net, i) => ({ net, high: () => (this.value >> i) & 1, held: true })), { net: next, high: () => this.bits >> 7, held: false }].filter((l) => l.net);
        this.links = this.legs.flatMap((l) => [[l.net, 'VCC'], [l.net, 'GND']]);
    }
    get nets() { return [this.data, this.clock, this.latch, this.enable, this.clear, ...this.legs.map((l) => l.net)].filter(Boolean); }
    attach(rig, first) {
        const line = (n) => (n ? new Line(rig, n) : null);
        this.rig = rig; this.first = first; this.d = line(this.data); this.c = line(this.clock); this.l = line(this.latch); this.e = line(this.enable); this.r = line(this.clear);
        this.was = [this.c.high, this.l.high]; this.off = this.e ? this.e.high : false; this.show();
    }
    look() {
        const c = this.c.read(), l = this.l.read(), d = this.d.read(), [c0, l0] = this.was;
        this.off = this.e ? this.e.read() : false; this.was = [c, l];
        // Where both clocks rise at once the outputs get what was there before.
        if (l && !l0) this.value = this.bits;
        if (this.r && !this.r.read()) this.bits = 0; else if (c && !c0) this.bits = ((this.bits << 1) | (d ? 1 : 0)) & 255;
        this.show();
    }
    show() { this.legs.forEach((l, k) => { const on = !(l.held && this.off), high = l.high(); this.rig.set(this.first + 2 * k, on && high ? STRONG : 0); this.rig.set(this.first + 2 * k + 1, on && !high ? STRONG : 0); }); }
}

// ---- The servo ----

class Servo {
    /** `pulses` are the widths for 0 and for 180 degrees, `speed` degrees a second, `amps` what it takes from `power` as it moves. */
    constructor({ signal, power = null, pulses = [0.5e-3, 2.4e-3], speed = 500, amps = 0.25, angle = 90 }) {
        if (!signal) throw new TypeError('firmware: a servo wants the net of its signal');
        Object.assign(this, { signal, power, pulses, speed, amps, target: angle, from: angle, since: 0, rose: null, width: null, period: null, last: null, problems: [] });
        this.links = power ? [[power, 'GND']] : []; this.bell = { due: Infinity, fire: () => this.rest() }; this.bells = [this.bell];
    }
    get nets() { return [this.signal]; }
    attach(rig, first) { this.rig = rig; this.first = first; this.line = new Line(rig, this.signal); this.was = this.line.high; }
    doubt(text) { if (!this.problems.includes(text)) this.problems.push(text); }
    at(t) { const way = this.target - this.from, done = this.speed * (t - this.since); return Math.abs(way) <= done ? this.target : this.from + Math.sign(way) * done; }
    /** Where its arm stands, in degrees. */
    get angle() { return this.at(this.rig ? this.rig.live.t : 0); }
    get moves() { return this.angle !== this.target; }
    rest() { this.bell.due = Infinity; if (this.power) this.rig.set(this.first, 0); }
    look(t) {
        const now = this.line.read();
        if (now === this.was) return;
        this.was = now;
        if (now) { if (this.last !== null) { this.period = t - this.last; if (this.period < 3e-3) this.doubt(`The servo on ${this.signal} gets a pulse every ${show(this.period, 's')}; it wants one every 20 ms.`); } this.last = this.rose = t; return; }
        if (this.rose === null) return;
        this.width = t - this.rose;
        const [a, b] = this.pulses, share = (this.width - a) / (b - a), to = 180 * Math.max(0, Math.min(1, share));
        if (share < -0.05 || share > 1.05) { this.doubt(`The servo on ${this.signal} got a pulse of ${show(this.width, 's')}; ${show(a, 's')} to ${show(b, 's')} are its whole way.`); if (share < -0.2 || share > 1.3) return; }
        // Less than half a degree it does not follow.
        if (Math.abs(to - this.target) < 0.5) return;
        this.from = this.at(t); this.since = t; this.target = to; this.bell.due = t + Math.abs(to - this.from) / this.speed;
        if (this.power) this.rig.set(this.first, this.amps / Math.max(1, this.rig.live.engine.x[this.rig.node(this.power)] - this.rig.live.engine.x[this.rig.ig]));
    }
}

/** A DS18B20 on the net `line`: .celsius may be set at any time, .log has its commands. */
export const thermometer = (options) => new Thermometer(options);
/** A 74HC595: { data, clock, latch, enable, clear, outputs, next } are nets; .value is what stands at its outputs. */
export const register = (options) => new Register(options);
/** A servo: { signal, power }; .angle in degrees. */
export const servo = (options) => new Servo(options);

/** For the parts of a design that behave like one of these: from the part to the peer, or null where it is not joined. */
const REAL = {
    DS18B20: (net) => net('DQ') && thermometer({ line: net('DQ') }),
    'OLED-128x64': (net) => net('SDA') && net('SCL') && display({ sda: net('SDA'), scl: net('SCL') }),
    '74HC595': (net) => net('SER') && net('SRCLK') && net('RCLK') && register({ data: net('SER'), clock: net('SRCLK'), latch: net('RCLK'), enable: net('OE'), clear: net('SRCLR'), outputs: [...'ABCDEFGH'].map((q) => net(`Q${q}`)), next: net('QH2') }),
    servo: (net) => net('SIG') && servo({ signal: net('SIG'), power: net('V+') }),
};
/** The peers for the parts of a design, by their names: Map of ref to peer. */
export function realParts(d) {
    const out = new Map();
    for (const p of d.parts.values()) { const make = REAL[p.def.name], peer = make && make((name) => p.net(name)); if (peer) { peer.ref = p.ref; out.set(p.ref, peer); } }
    return out;
}
