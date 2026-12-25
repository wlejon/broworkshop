// lib/circuit/firmware/mega328.js — an ATmega328P: the core of avr.js with its ports, timers, serial line, converter,
// two-wire bus, pin interrupts and EEPROM.
//
//   const m = new Mega328({ hertz: 16e6 });
//   m.load(readHex(text));  m.run(16e6);        // a second
//   m.ports.mode('PB5');                        // 'hi', 'lo', 'up' (a weak pull-up) or 'z'
//
// What is round the chip is its `host`: drive(pin, mode, cycle) hears of every pin that changes, level(pin, cycle)
// says whether a pin reads high, volts(pin, cycle) what the converter sees ('AVCC' and 'AREF' as well). Without one
// the levels are those in `m.inputs` { PD2: false } and the voltages those in `m.analog` { PC0: 1.2 }.
//
// Not simulated, and noted when a program uses it: SPI, timers clocked from a pin, the watchdog, CLKPR, the two-wire
// bus as a slave, and the synchronous modes of the serial line; nor input capture and the comparator. Register addresses and what the
// parts do are from memory of the data sheet.

import { Avr } from './avr.js';
import { Adc, Eeprom, Twi, Usart } from './serial328.js';

/** Registers by name, as addresses in the data space. */
export const REG = {
    PINB: 0x23, DDRB: 0x24, PORTB: 0x25, PINC: 0x26, DDRC: 0x27, PORTC: 0x28, PIND: 0x29, DDRD: 0x2A, PORTD: 0x2B, TIFR0: 0x35, TIFR1: 0x36, TIFR2: 0x37, PCIFR: 0x3B, EIFR: 0x3C, EIMSK: 0x3D, GPIOR0: 0x3E, EECR: 0x3F, EEDR: 0x40, EEARL: 0x41, EEARH: 0x42,
    GTCCR: 0x43, TCCR0A: 0x44, TCCR0B: 0x45, TCNT0: 0x46, OCR0A: 0x47, OCR0B: 0x48, GPIOR1: 0x4A, GPIOR2: 0x4B, SPCR: 0x4C, SPSR: 0x4D, SPDR: 0x4E, ACSR: 0x50, SMCR: 0x53, MCUSR: 0x54, MCUCR: 0x55, SPMCSR: 0x57, SPL: 0x5D, SPH: 0x5E, SREG: 0x5F,
    WDTCSR: 0x60, CLKPR: 0x61, PRR: 0x64, OSCCAL: 0x66, PCICR: 0x68, EICRA: 0x69, PCMSK0: 0x6B, PCMSK1: 0x6C, PCMSK2: 0x6D, TIMSK0: 0x6E, TIMSK1: 0x6F, TIMSK2: 0x70, ADCL: 0x78, ADCH: 0x79, ADCSRA: 0x7A, ADCSRB: 0x7B, ADMUX: 0x7C, DIDR0: 0x7E, DIDR1: 0x7F,
    TCCR1A: 0x80, TCCR1B: 0x81, TCCR1C: 0x82, TCNT1L: 0x84, TCNT1H: 0x85, ICR1L: 0x86, ICR1H: 0x87, OCR1AL: 0x88, OCR1AH: 0x89, OCR1BL: 0x8A, OCR1BH: 0x8B, TCCR2A: 0xB0, TCCR2B: 0xB1, TCNT2: 0xB2, OCR2A: 0xB3, OCR2B: 0xB4, ASSR: 0xB6,
    TWBR: 0xB8, TWSR: 0xB9, TWAR: 0xBA, TWDR: 0xBB, TWCR: 0xBC, TWAMR: 0xBD, UCSR0A: 0xC0, UCSR0B: 0xC1, UCSR0C: 0xC2, UBRR0L: 0xC4, UBRR0H: 0xC5, UDR0: 0xC6,
};
/** The interrupts by the names avr-libc has for them, as the numbers of their vectors, each of two words. */
export const VECTOR = { INT0: 1, INT1: 2, PCINT0: 3, PCINT1: 4, PCINT2: 5, WDT: 6, TIMER2_COMPA: 7, TIMER2_COMPB: 8, TIMER2_OVF: 9, TIMER1_CAPT: 10, TIMER1_COMPA: 11, TIMER1_COMPB: 12, TIMER1_OVF: 13, TIMER0_COMPA: 14, TIMER0_COMPB: 15, TIMER0_OVF: 16, SPI_STC: 17, USART_RX: 18, USART_UDRE: 19, USART_TX: 20, ADC: 21, EE_READY: 22, ANALOG_COMP: 23, TWI: 24, SPM_READY: 25 };

const R = REG;

// ---- Pins ----

/** The three ports: what each pin does, from its registers and from what else has taken it over. */
class Ports {
    constructor(chip) {
        this.chip = chip; this.names = []; this.was = new Map(); this.taken = new Map();
        for (const [p, pin] of [['B', R.PINB], ['C', R.PINC], ['D', R.PIND]]) {
            const own = Array.from({ length: p === 'C' ? 7 : 8 }, (_, i) => `P${p}${i}`), again = () => own.forEach((n) => this.settle(n));
            this.names.push(...own);
            chip.strobes.add(pin);
            chip.onRead[pin] = () => own.reduce((s, n, i) => s | (this.level(n) ? 1 << i : 0), 0);
            // A one written to a PIN register turns that bit of the port over.
            chip.onWrite[pin] = (v) => { chip.data[pin + 2] ^= v; again(); };
            for (const r of [pin + 1, pin + 2]) chip.onWrite[r] = (v) => { chip.data[r] = v; again(); };
        }
        this.names.forEach((n) => this.was.set(n, 'z'));
    }
    bit(name, offset) { const base = { B: R.PINB, C: R.PINC, D: R.PIND }[name[1]]; return (this.chip.data[base + offset] >> Number(name[2])) & 1; }
    /** What takes a pin over: { timer, tx, rx, twi }, each null where it does not. */
    take(name, who, value, at) { let t = this.taken.get(name); if (!t) this.taken.set(name, t = { timer: null, tx: null, rx: null, twi: null }); if (t[who] !== value) { t[who] = value; this.settle(name, at); } }
    mode(name) {
        const t = this.taken.get(name), port = this.bit(name, 2), up = port && !(this.chip.data[R.MCUCR] & 16) ? 'up' : 'z';
        if (t && t.twi !== null) return t.twi === 'lo' ? 'lo' : up;
        if (t && t.tx !== null) return t.tx ? 'hi' : 'lo';
        if (t && t.rx) return up;
        if (this.bit(name, 1)) return (t && t.timer !== null ? t.timer : port) ? 'hi' : 'lo';
        return up;
    }
    settle(name, at = this.chip.cycles) { const m = this.mode(name); if (m !== this.was.get(name)) { this.was.set(name, m); this.chip.host.drive(name, m, at); } }
    level(name, at = this.chip.cycles) { return this.chip.host.level(name, at); }
}

/** A chip by itself: a pin reads what it drives, else what `inputs` has, else what its pull-up makes of it. */
class Alone {
    constructor(chip) { this.chip = chip; }
    drive() {}
    level(pin) { const m = this.chip.ports.mode(pin); return m === 'hi' || (m !== 'lo' && (this.chip.inputs[pin] ?? m === 'up')); }
    volts(pin) { return this.chip.analog[pin] ?? (pin === 'AVCC' || pin === 'AREF' ? 5 : 0); }
}

// ---- Timers ----

const EIGHT = [['normal', 'max'], ['phase', 'max'], ['ctc', 'a'], ['fast', 'max'], ['normal', 'max'], ['phase', 'a'], ['normal', 'max'], ['fast', 'a']];
const SIXTEEN = [['normal', 'max'], ['phase', 0xFF], ['phase', 0x1FF], ['phase', 0x3FF], ['ctc', 'a'], ['fast', 0xFF], ['fast', 0x1FF], ['fast', 0x3FF], ['phase', 'i'], ['phase', 'a'], ['phase', 'i'], ['phase', 'a'], ['ctc', 'i'], ['normal', 'max'], ['fast', 'i'], ['fast', 'a']];

/**
 * A timer with two compare outputs. It is not stepped but brought to a time: run(cycle) goes from one count at which
 * something happens to the next, and what happens there takes effect as the count is left.
 */
class Timer {
    constructor(chip, { a, flags, mask, wide = false, count, compare, capture = null, pins, divs }) {
        Object.assign(this, { chip, a, flags, mask, wide, pins, divs, max: wide ? 0xFFFF : 0xFF });
        this.clear();
        const { data, onRead, onWrite } = chip, now = () => this.run(chip.cycles);
        const change = (r) => { onWrite[r] = (v) => { now(); data[r] = v; this.setup(); }; };
        change(a); change(a + 1);
        onRead[flags] = () => { now(); return data[flags]; };
        onWrite[flags] = (v) => { now(); data[flags] &= ~v; this.plan(); };
        onWrite[mask] = (v) => { now(); data[mask] = v; chip.look = true; this.plan(); };
        chip.strobes.add(flags);
        const setCount = (v) => { now(); this.count = v; this.plan(); }, setCompare = (k, v) => { now(); this.next[k] = v; if (this.kind === 'normal' || this.kind === 'ctc') this.ocr[k] = v; this.plan(); };
        if (!wide) {
            onRead[count] = () => { now(); return this.count; }; onWrite[count] = setCount;
            compare.forEach((r, k) => { onRead[r] = () => this.next[k]; onWrite[r] = (v) => setCompare(k, v); });
        } else {
            // Two bytes go through one that waits: the high one is written first and read last.
            const pair = (low, get, set) => { onRead[low] = () => { const v = get(); this.temp = v >> 8; return v & 255; }; onRead[low + 1] = () => this.temp; onWrite[low + 1] = (v) => { this.temp = v; }; onWrite[low] = (v) => set((this.temp << 8) | v); };
            pair(count, () => { now(); return this.count; }, setCount);
            compare.forEach((r, k) => { pair(r, () => this.next[k], (v) => setCompare(k, v)); onRead[r + 1] = () => this.next[k] >> 8; });
            pair(capture, () => this.icr, (v) => { now(); this.icr = v; this.plan(); });
        }
        chip.units.push(this);
    }
    clear() { this.count = 0; this.down = false; this.tick = 0; this.ocr = [0, 0]; this.next = [0, 0]; this.icr = 0; this.temp = 0; this.out = [0, 0]; this.div = 0; this.kind = 'normal'; this.goal = 'max'; this.com = [0, 0]; this.due = Infinity; }
    get top() { return this.goal === 'max' ? this.max : this.goal === 'a' ? this.ocr[0] : this.goal === 'i' ? this.icr : this.goal; }
    /** From its control registers. */
    setup() {
        const { data } = this.chip, a = data[this.a], b = data[this.a + 1], n = (a & 3) | ((b >> 1) & (this.wide ? 12 : 4)), div = this.divs[b & 7];
        [this.kind, this.goal] = (this.wide ? SIXTEEN : EIGHT)[n];
        if (div === null) this.chip.note('A timer is clocked from a pin, which is not simulated: it stands still');
        if (div !== this.div) { this.div = div || 0; this.tick = this.div ? Math.floor(this.chip.cycles / this.div) : 0; }
        if (this.kind === 'normal' || this.kind === 'ctc') this.ocr = [...this.next];
        if (this.kind !== 'phase') this.down = false;
        this.com = [a >> 6, (a >> 4) & 3].map((c, k) => (c === 1 && (this.kind === 'fast' || this.kind === 'phase') && (k || this.goal !== 'a') ? 0 : c));
        this.com.forEach((c, k) => this.chip.ports.take(this.pins[k], 'timer', c ? this.out[k] : null));
        this.plan();
    }
    /** How many ticks until it leaves the next count at which something happens, and that count. */
    ahead() {
        const { count, ocr, top, max, down } = this;
        let v = down ? 0 : count <= top ? top : this.kind === 'phase' ? count : max;
        for (const o of ocr) if (down ? o <= count && o > v : o >= count && o < v) v = o;
        return [Math.abs(v - count) + 1, v];
    }
    run(cycle) {
        if (!this.div) return;
        const target = Math.floor(cycle / this.div);
        while (this.tick < target) {
            const [n, v] = this.ahead();
            if (target - this.tick < n) { this.count += (this.down ? -1 : 1) * (target - this.tick); this.tick = target; return; }
            this.tick += n; this.count = v;
            this.leave(this.tick * this.div);
        }
    }
    leave(at) {
        const { kind, top, max } = this, v = this.count, { data } = this.chip, raise = (bit) => { data[this.flags] |= 1 << bit; if (data[this.mask] & (1 << bit)) this.chip.look = true; };
        // At the ends of a slope it already goes the other way.
        const falling = kind === 'phase' && (v === top || (this.down && v !== 0));
        for (const k of [0, 1]) if (this.ocr[k] === v) {
            raise(1 + k);
            const c = this.com[k];
            if (c === 1) this.out[k] ^= 1; else if (c) this.out[k] = kind === 'phase' ? (c === 2 ? (falling ? 1 : 0) : falling ? 0 : 1) : c === 2 ? 0 : 1;
        }
        if (kind === 'phase') {
            if (v >= top && !this.down) { this.down = true; this.ocr = [...this.next]; this.count = Math.max(0, v - 1); } else if (this.down && v === 0) { this.down = false; raise(0); this.count = Math.min(1, top); } else this.count = v + (this.down ? -1 : 1);
        } else if (v === top || v === max) {
            this.count = 0;
            if (kind !== 'ctc' || v === max) raise(0);
            if (kind === 'fast') { this.ocr = [...this.next]; this.com.forEach((c, k) => { if (c > 1) this.out[k] = c === 2 ? 1 : 0; }); }
        } else this.count = v + 1;
        this.com.forEach((c, k) => { if (c) this.chip.ports.take(this.pins[k], 'timer', this.out[k], at); });
    }
    /** It wakes the core only where an interrupt or a pin waits for it. */
    plan() {
        const wanted = this.div && ((this.chip.data[this.mask] & 7) || this.com[0] || this.com[1]);
        this.due = wanted ? (this.tick + this.ahead()[0]) * this.div : Infinity;
        this.chip.plan();
    }
    fire(at) { this.run(at); this.plan(); }
}

// ---- Interrupts of the pins ----

/** INT0, INT1 and the pin changes: while any is wanted the pins are looked at every few cycles. */
class Watch {
    constructor(chip) {
        this.chip = chip; this.due = Infinity; this.last = new Map();
        const change = () => { const on = chip.data[R.EIMSK] & 3 || chip.data[R.PCICR] & 7; if (!on) this.due = Infinity; else if (this.due === Infinity) { for (const n of this.wanted()) this.last.set(n, chip.ports.level(n)); this.due = chip.cycles + 64; } chip.look = true; chip.plan(); };
        for (const r of [R.EIMSK, R.PCICR, R.PCMSK0, R.PCMSK1, R.PCMSK2, R.EICRA]) chip.onWrite[r] = (v) => { chip.data[r] = v; change(); };
        for (const r of [R.EIFR, R.PCIFR]) { chip.strobes.add(r); chip.onWrite[r] = (v) => { chip.data[r] &= ~v; }; }
        chip.units.push(this);
    }
    clear() { this.due = Infinity; this.last.clear(); }
    wanted() {
        const { data } = this.chip, out = [];
        if (data[R.EIMSK] & 1) out.push('PD2');
        if (data[R.EIMSK] & 2) out.push('PD3');
        for (const [k, p] of ['B', 'C', 'D'].entries()) if (data[R.PCICR] & (1 << k)) for (let i = 0; i < (p === 'C' ? 7 : 8); i++) if (data[R.PCMSK0 + k] & (1 << i)) out.push(`P${p}${i}`);
        return new Set(out);
    }
    fire(at) {
        const { chip } = this, { data } = chip;
        for (const n of this.wanted()) {
            const now = chip.ports.level(n, at), was = this.last.has(n) ? this.last.get(n) : now;
            this.last.set(n, now);
            const k = n === 'PD2' ? 0 : n === 'PD3' ? 1 : -1;
            if (k >= 0 && data[R.EIMSK] & (1 << k)) { const how = (data[R.EICRA] >> (2 * k)) & 3; if (how === 0 ? !now : now !== was && (how === 1 || (how === 3) === now)) chip.raise(R.EIFR, k); }
            const bank = 'BCD'.indexOf(n[1]);
            if (now !== was && data[R.PCICR] & (1 << bank) && data[R.PCMSK0 + bank] & (1 << Number(n[2]))) chip.raise(R.PCIFR, bank);
        }
        this.due = at + 64;
    }
}

export class Mega328 extends Avr {
    constructor({ hertz = 16e6, host = null } = {}) {
        super({ flash: 32768, ram: 2048 });
        this.hertz = hertz; this.inputs = {}; this.analog = {};
        this.host = host || new Alone(this);
        this.ports = new Ports(this);
        const slow = [0, 1, 8, 64, 256, 1024, null, null];
        this.timers = [
            new Timer(this, { a: R.TCCR0A, flags: R.TIFR0, mask: R.TIMSK0, count: R.TCNT0, compare: [R.OCR0A, R.OCR0B], pins: ['PD6', 'PD5'], divs: slow }),
            new Timer(this, { a: R.TCCR1A, flags: R.TIFR1, mask: R.TIMSK1, wide: true, count: R.TCNT1L, compare: [R.OCR1AL, R.OCR1BL], capture: R.ICR1L, pins: ['PB1', 'PB2'], divs: slow }),
            new Timer(this, { a: R.TCCR2A, flags: R.TIFR2, mask: R.TIMSK2, count: R.TCNT2, compare: [R.OCR2A, R.OCR2B], pins: ['PB3', 'PD3'], divs: [0, 1, 8, 32, 64, 128, 256, 1024] }),
        ];
        this.watch = new Watch(this); this.usart = new Usart(this, R); this.adc = new Adc(this, R); this.twi = new Twi(this, R); this.eeprom = new Eeprom(this, R);
        const line = (vector, flag, bit, mask, on, keep = false) => ({ vector: VECTOR[vector], flag, bit, mask, on, keep }), timer = (n, f, m) => [line(`TIMER${n}_COMPA`, f, 1, m, 1), line(`TIMER${n}_COMPB`, f, 2, m, 2), line(`TIMER${n}_OVF`, f, 0, m, 0)];
        this.lines = [
            line('INT0', R.EIFR, 0, R.EIMSK, 0), line('INT1', R.EIFR, 1, R.EIMSK, 1), ...[0, 1, 2].map((k) => line(`PCINT${k}`, R.PCIFR, k, R.PCICR, k)), ...timer(2, R.TIFR2, R.TIMSK2), ...timer(1, R.TIFR1, R.TIMSK1), ...timer(0, R.TIFR0, R.TIMSK0),
            line('USART_RX', R.UCSR0A, 7, R.UCSR0B, 7, true), line('USART_UDRE', R.UCSR0A, 5, R.UCSR0B, 5, true), line('USART_TX', R.UCSR0A, 6, R.UCSR0B, 6), line('ADC', R.ADCSRA, 4, R.ADCSRA, 3), line('TWI', R.TWCR, 7, R.TWCR, 0, true),
        ];
        const told = (r, bits, text) => { this.onWrite[r] = (v) => { this.data[r] = v; if (v & bits) this.note(text); }; };
        told(R.SPCR, 0x40, 'The program uses SPI, which is not simulated: it will wait for ever for its flag');
        told(R.WDTCSR, 0x48, 'The program sets the watchdog, which is not simulated');
        told(R.CLKPR, 0x0F, 'The program divides its clock by CLKPR, which is not simulated: it runs on at full speed');
        this.onWrite[R.MCUCR] = (v) => { this.data[R.MCUCR] = v; this.ports.names.forEach((n) => this.ports.settle(n)); };
        this.reset();
    }
    /** As after the power comes on, or after the pin RESET was low. */
    reset() {
        super.reset();
        if (!this.eeprom) return;
        for (const t of this.timers) t.clear();
        for (const u of [this.watch, this.usart, this.adc, this.twi, this.eeprom]) u.clear();
        this.ports.taken.clear();
        this.ports.names.forEach((n) => this.ports.settle(n));
        this.plan();
    }
    get seconds() { return this.cycles / this.hertz; }
}
