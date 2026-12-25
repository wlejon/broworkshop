// lib/circuit/firmware/chip.js — what the AVRs have in common round their core: ports, interrupts of the pins, and the
// watchdog. mega328.js and tiny85.js make a chip of these with its own registers.
//
// What is round a chip is its `host`: drive(pin, mode, cycle) hears of every pin that changes, level(pin, cycle) says
// whether a pin reads high, volts(pin, cycle) what the converter sees ('VCC', 'AVCC' and 'AREF' as well). Without one
// the levels are those in `inputs` { PD2: false } and the voltages those in `analog` { PC0: 1.2 }.

import { Avr } from './avr.js';

/** The ports: what each pin does, from its registers and from what else has taken it over. */
class Ports {
    /** `banks` are [letter, address of PINx, pins]; DDRx and PORTx come after PINx. `pud` is the bit of MCUCR that turns off the pull-ups. */
    constructor(chip, { banks, reset, pud, mcucr }) {
        this.chip = chip; this.names = []; this.was = new Map(); this.taken = new Map(); this.base = {}; this.reset = reset; this.pud = pud; this.mcucr = mcucr;
        for (const [p, pin, count] of banks) {
            const own = Array.from({ length: count }, (_, i) => `P${p}${i}`), again = () => own.forEach((n) => this.settle(n));
            this.names.push(...own); this.base[p] = pin;
            chip.strobes.add(pin);
            chip.onRead[pin] = () => own.reduce((s, n, i) => s | (this.level(n) ? 1 << i : 0), 0);
            // A one written to a PIN register turns that bit of the port over.
            chip.onWrite[pin] = (v) => { chip.data[pin + 2] ^= v; again(); };
            for (const r of [pin + 1, pin + 2]) chip.onWrite[r] = (v) => { chip.data[r] = v; again(); };
        }
        this.names.forEach((n) => this.was.set(n, 'z'));
        chip.onWrite[mcucr] = (v) => { chip.data[mcucr] = v; this.names.forEach((n) => this.settle(n)); };
    }
    bit(name, offset) { return (this.chip.data[this.base[name[1]] + offset] >> Number(name[2])) & 1; }
    /**
     * What takes a pin over, null where it lets go: 'twi' ('z' or 'lo'), 'tx' (a level), 'rx' (true: an input whatever
     * DDR says), 'open' (a level, given with an open drain where DDR is set), 'out' and 't0', 't1', 't2' (a level in place of PORT).
     */
    take(name, who, value, at) { let t = this.taken.get(name); if (!t) this.taken.set(name, t = {}); if ((t[who] ?? null) !== value) { t[who] = value; this.settle(name, at); } }
    mode(name) {
        const t = this.taken.get(name) || {}, port = this.bit(name, 2), up = port && !(this.chip.data[this.mcucr] & this.pud) ? 'up' : 'z';
        if (t.twi) return t.twi === 'lo' ? 'lo' : up;
        if (t.tx != null) return t.tx ? 'hi' : 'lo';
        if (t.rx || !this.bit(name, 1)) return up;
        if (t.open != null) return port && t.open ? 'z' : 'lo';
        return (t.out ?? t.t0 ?? t.t1 ?? t.t2 ?? port) ? 'hi' : 'lo';
    }
    /** The pin RESET is that alone, as long as no fuse says otherwise. */
    settle(name, at = this.chip.cycles) { if (name === this.reset) return; const m = this.mode(name); if (m !== this.was.get(name)) { this.was.set(name, m); this.chip.host.drive(name, m, at); } }
    level(name, at = this.chip.cycles) { return this.chip.host.level(name, at); }
}

/** A chip by itself: a pin reads what it drives, else what `inputs` has, else what its pull-up makes of it. */
class Alone {
    constructor(chip) { this.chip = chip; }
    drive() {}
    level(pin) { const m = this.chip.ports.mode(pin); return m === 'hi' || (m !== 'lo' && (this.chip.inputs[pin] ?? m === 'up')); }
    volts(pin) { return this.chip.analog[pin] ?? (/^(A?VCC|AREF)$/.test(pin) ? 5 : 0); }
}

/**
 * Interrupts of the pins: while any is wanted the pins are looked at every few cycles. `edges` are
 * [{ pin, mask: [register, bit], flag: [register, bit], sense: [register, shift] }], `banks` [{ port, count, mask, flag, pick }].
 */
class Watch {
    constructor(chip, { edges, banks }) {
        Object.assign(this, { chip, edges, banks, due: Infinity, last: new Map() });
        const { data } = chip, on = ([r, b]) => (data[r] >> b) & 1, all = [...edges, ...banks];
        this.on = on;
        const change = () => { if (!all.some((e) => on(e.mask))) this.due = Infinity; else if (this.due === Infinity) { for (const n of this.wanted()) this.last.set(n, chip.ports.level(n)); this.due = chip.cycles + 64; } chip.look = true; chip.plan(); };
        for (const r of new Set([...all.map((e) => e.mask[0]), ...banks.map((b) => b.pick)])) chip.onWrite[r] = (v) => { data[r] = v; change(); };
        for (const r of new Set(all.map((e) => e.flag[0]))) { chip.strobes.add(r); chip.onWrite[r] = (v) => { data[r] &= ~v; }; }
        chip.units.push(this);
    }
    clear() { this.due = Infinity; this.last.clear(); }
    picked(b) { const { data } = this.chip; return Array.from({ length: b.count }, (_, i) => i).filter((i) => data[b.pick] & (1 << i)).map((i) => `P${b.port}${i}`); }
    wanted() { return new Set([...this.edges.filter((e) => this.on(e.mask)).map((e) => e.pin), ...this.banks.filter((b) => this.on(b.mask)).flatMap((b) => this.picked(b))]); }
    fire(at) {
        const { chip } = this, moved = new Set();
        for (const n of this.wanted()) { const now = chip.ports.level(n, at); if (this.last.has(n) && this.last.get(n) !== now) moved.add(n); this.last.set(n, now); }
        for (const e of this.edges) if (this.on(e.mask)) { const now = this.last.get(e.pin), how = (chip.data[e.sense[0]] >> e.sense[1]) & 3; if (how === 0 ? !now : moved.has(e.pin) && (how === 1 || (how === 3) === now)) chip.raise(...e.flag); }
        for (const b of this.banks) if (this.on(b.mask) && this.picked(b).some((n) => moved.has(n))) chip.raise(...b.flag);
        this.due = at + 64;
    }
}

/** The watchdog on its own 128 kHz: it interrupts, or starts the chip anew, unless WDR comes in time. */
class Dog {
    constructor(chip, reg) {
        this.chip = chip; this.reg = reg; this.due = Infinity; this.open = -1;
        chip.units.push(this);
        chip.onWrite[reg] = (v) => {
            const { data } = chip, was = data[reg];
            // The prescaler, and turning it off, want a first write with WDCE and WDE, and the second within four cycles.
            let set = (was & 0x2F) | (v & 8);
            if (chip.cycles <= this.open && !(v & 0x10)) { set = v & 0x2F; this.open = -1; } else if ((v & 0x18) === 0x18) this.open = chip.cycles + 4; else if ((v & 0x2F) !== set) chip.note('The program sets the watchdog without writing WDCE and WDE just before, and its write does nothing');
            if (data[chip.why] & 8) set |= 8;
            const now = set | (v & 0x40) | (was & 0x80 & ~v), again = ((now ^ was) & 0x6F) !== 0;
            data[reg] = now;
            if (!(now & 0x48)) this.due = Infinity; else if (again || this.due === Infinity) this.due = chip.cycles + this.span;
            chip.look = true; chip.plan();
        };
    }
    /** Cycles until it bites: 16 ms, doubled by each step of the prescaler. */
    get span() { const v = this.chip.data[this.reg]; return Math.round(0.016 * 2 ** Math.min(9, ((v >> 2) & 8) | (v & 7)) * this.chip.hertz); }
    clear() { this.due = Infinity; this.open = -1; }
    calm() { if (this.due < Infinity) { this.due = this.chip.cycles + this.span; this.chip.plan(); } }
    fire(at) {
        const { chip, reg } = this;
        if (chip.data[reg] & 0x40) { chip.raise(reg, 7); this.due = at + this.span; return; }
        chip.bites++;
        chip.reset('watchdog');
    }
    /** Its line among the interrupts: where it also resets, one interrupt is the last warning. */
    line(vector) { const { chip, reg } = this; return { vector, flag: reg, bit: 7, mask: reg, on: 6, keep: false, enter: () => { if (chip.data[reg] & 8) chip.data[reg] &= ~0x40; } }; }
}

export class Chip extends Avr {
    /** `why` is the register MCUSR that says what the last reset came from, `dog` the watchdog's. */
    constructor({ hertz, host, ports, watch, dog, why, ...core }) {
        super(core);
        this.hertz = hertz; this.inputs = {}; this.analog = {}; this.why = why; this.bites = 0;
        this.host = host || new Alone(this);
        this.ports = new Ports(this, ports); this.watch = new Watch(this, watch); this.dog = new Dog(this, dog);
        this.onWrite[why] = (v) => { this.data[why] &= v; };
        this.around = [this.watch, this.dog];
    }
    /** Adds what is round the core: each has clear(). */
    has(...parts) { this.around.push(...parts); return parts; }
    wdr() { this.dog.calm(); }
    /** Has a register note that what it asks for is not simulated. */
    told(r, bits, text) { this.onWrite[r] = (v) => { this.data[r] = v; if (v & bits) this.note(text); }; }
    /** As after the power comes on, after its pin RESET was low ('pin'), or by the watchdog. */
    reset(from = 'power') {
        const before = this.data[this.why];
        super.reset();
        if (!this.around) return;
        for (const p of this.around) p.clear();
        this.ports.taken.clear();
        this.data[this.why] = from === 'power' ? 1 : before | (from === 'pin' ? 2 : 8);
        // It is on again, and at its shortest, until the program turns it off.
        if (from === 'watchdog') { this.data[this.dog.reg] = 8; this.dog.due = this.cycles + this.dog.span; }
        this.ports.names.forEach((n) => this.ports.settle(n));
        this.plan();
    }
    get seconds() { return this.cycles / this.hertz; }
}
