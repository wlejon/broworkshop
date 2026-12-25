// lib/circuit/firmware/serial328.js — the parts of an ATmega328P that work bit by bit at their pins: the serial line,
// the two-wire bus as its master, the converter and the EEPROM. mega328.js puts them together; tiny85.js has the
// last two as well.

const parity = (v) => { let p = 0; for (let x = v; x; x >>= 1) p ^= x & 1; return p; };

// ---- The serial line ----

/** USART0, asynchronous: frames go out at PD1 and are read at PD0, each bit in its time. */
export class Usart {
    constructor(chip, R) {
        this.chip = chip; this.R = R;
        const { data, onRead, onWrite } = chip;
        this.tx = { due: Infinity, fire: (at) => this.send(at) }; this.rx = { due: Infinity, fire: (at) => this.receive(at) };
        chip.units.push(this.tx, this.rx);
        this.clear();
        onWrite[R.UCSR0A] = (v) => { data[R.UCSR0A] = (data[R.UCSR0A] & 0xFC & ~(v & 0x40)) | (v & 3); };
        onWrite[R.UCSR0B] = (v) => {
            data[R.UCSR0B] = (data[R.UCSR0B] & 2) | (v & 0xFD);
            if (v & 4) chip.note('The serial line is set to nine bits, which is not simulated: eight are sent');
            if (v & 8) { if (!this.bits) chip.ports.take('PD1', 'tx', 1); } else if (!this.bits) chip.ports.take('PD1', 'tx', null);
            chip.ports.take('PD0', 'rx', v & 16 ? true : null);
            if (v & 16) { if (this.rx.due === Infinity) { this.frame = null; this.rx.due = chip.cycles + this.sample; } } else { this.rx.due = Infinity; this.got = []; data[R.UCSR0A] &= 0x63; }
            chip.look = true; chip.plan();
        };
        onWrite[R.UCSR0C] = (v) => { data[R.UCSR0C] = v; if (v & 0xC0) chip.note('The serial line is set to a synchronous mode, which is not simulated'); };
        onRead[R.UDR0] = () => {
            const g = this.got.shift();
            if (g) this.byte = g.byte;
            this.show();
            return this.byte;
        };
        onWrite[R.UDR0] = (v) => {
            if (!(data[R.UCSR0B] & 8) || !(data[R.UCSR0A] & 32)) return;
            if (this.bits) { this.waiting = v; data[R.UCSR0A] &= ~32; } else this.begin(v, chip.cycles);
        };
    }
    clear() { this.bits = null; this.waiting = null; this.frame = null; this.got = []; this.byte = 0; this.idle = false; this.tx.due = this.rx.due = Infinity; this.chip.data[this.R.UCSR0A] = 0x20; this.chip.data[this.R.UCSR0C] = 6; }
    /** Cycles of one bit. */
    get bit() { const { data } = this.chip, { R } = this; return (data[R.UCSR0A] & 2 ? 8 : 16) * ((((data[R.UBRR0H] & 15) << 8) | data[R.UBRR0L]) + 1); }
    get sample() { return Math.max(4, this.bit >> 3); }
    get size() { return 5 + ((this.chip.data[this.R.UCSR0C] >> 1) & 3); }
    begin(v, at) {
        const { data } = this.chip, c = data[this.R.UCSR0C], bits = [0];
        for (let i = 0; i < this.size; i++) bits.push((v >> i) & 1);
        if (c & 32) bits.push(parity(v & ((1 << this.size) - 1)) ^ ((c >> 4) & 1));
        bits.push(1);
        if (c & 8) bits.push(1);
        this.bits = bits; this.tx.due = at;
        this.chip.plan();
        this.chip.look = true;
    }
    send(at) {
        const { chip, R } = this;
        if (this.bits.length) { chip.ports.take('PD1', 'tx', this.bits.shift(), at); this.tx.due = at + this.bit; return; }
        this.bits = null; this.tx.due = Infinity;
        if (this.waiting !== null) { const v = this.waiting; this.waiting = null; chip.raise(R.UCSR0A, 5); this.begin(v, at); return; }
        chip.raise(R.UCSR0A, 6);
        if (!(chip.data[R.UCSR0B] & 8)) chip.ports.take('PD1', 'tx', null, at);
    }
    receive(at) {
        const { chip, R } = this, { data } = chip, high = chip.ports.level('PD0', at);
        if (!this.frame) {
            // The fall of the start bit lies within the last eighth of a bit.
            if (!high && this.idle) { this.frame = []; this.rx.due = at + (this.bit >> 1) - (this.sample >> 1); } else this.rx.due = at + this.sample;
            this.idle = high;
            return;
        }
        const f = this.frame, c = data[R.UCSR0C], count = 1 + this.size + (c & 32 ? 1 : 0);
        if (!f.length && high) { this.frame = null; this.idle = true; this.rx.due = at + this.sample; return; }
        f.push(high ? 1 : 0);
        if (f.length <= count) { this.rx.due = at + this.bit; return; }
        const byte = f.slice(1, 1 + this.size).reduce((s, b, i) => s | (b << i), 0), wrong = c & 32 && f[1 + this.size] !== (parity(byte) ^ ((c >> 4) & 1));
        const g = { byte, errors: (high ? 0 : 16) | (wrong ? 4 : 0) };
        if (this.got.length < 2) this.got.push(g); else { this.got[1].errors |= 8; chip.note('A byte of the serial line was lost: the program did not fetch the ones before it in time'); }
        this.frame = null; this.idle = high; this.rx.due = at + this.sample;
        this.show();
    }
    show() { const { chip, R } = this, [g] = this.got; chip.data[R.UCSR0A] = (chip.data[R.UCSR0A] & 0x63) | (g ? 128 | g.errors : 0); if (g) chip.look = true; }
}

// ---- The converter ----

/** Ten bits by successive steps: what is at the pin a clock and a half after the start, against its reference. */
export class Adc {
    /** `sees` has channel(ADMUX, chip) and full(ADMUX), each a pin or volts, and what to do about a reference that is not there. */
    constructor(chip, R, sees) {
        this.chip = chip; this.R = R; this.sees = sees; this.due = Infinity;
        chip.units.push(this);
        this.clear();
        const { data, onWrite, onRead } = chip;
        onWrite[R.ADCSRA] = (v) => {
            const was = data[R.ADCSRA];
            data[R.ADCSRA] = (v & 0xAF) | (was & 0x10 & ~v) | (was & 0x40);
            if (!(v & 128)) { data[R.ADCSRA] &= ~0x40; this.due = Infinity; this.fresh = true; this.stage = 0; } else if (v & 0x40 && !(was & 0x40)) this.start(chip.cycles);
            chip.look = true; chip.plan();
        };
        onWrite[R.ADCSRB] = (v) => { data[R.ADCSRB] = v; if (v & 7) chip.note('The converter is started by something other than itself, which is not simulated'); };
        for (const r of [R.ADCL, R.ADCH]) onWrite[r] = () => {};
        onRead[R.ADCH] = () => data[R.ADCH];
    }
    clear() { this.due = Infinity; this.stage = 0; this.fresh = true; this.value = 0; }
    get clock() { return [2, 2, 4, 8, 16, 32, 64, 128][this.chip.data[this.R.ADCSRA] & 7]; }
    start(at) {
        const { chip, R } = this, hertz = chip.hertz / this.clock;
        if (hertz > 200e3 * 1.01) chip.note(`The converter is clocked with ${Math.round(hertz / 1000)} kHz; above 200 kHz it does not give all of its ten bits`);
        chip.data[R.ADCSRA] |= 0x40;
        this.stage = 1; this.long = this.fresh; this.fresh = false; this.mux = chip.data[R.ADMUX];
        this.due = at + (this.long ? 13.5 : 1.5) * this.clock;
    }
    fire(at) {
        const { chip, R } = this, { data } = chip;
        if (this.stage === 1) {
            const volts = (w) => (typeof w === 'string' ? chip.host.volts(w, at) : w), from = this.sees.channel(this.mux, chip), u = from === 'warmth' ? 0.314 : volts(from), full = volts(this.sees.full(this.mux));
            if (from === 'warmth') chip.note('The converter reads its own temperature, which is taken to be 25 degrees');
            if (!(full > 0.9)) chip.note(`The reference of the converter has less than 1 V: choose ${this.sees.from}`);
            this.value = full > 0 ? Math.max(0, Math.min(1023, Math.floor((u / full) * 1024))) : 1023;
            this.stage = 2; this.due = at + 11.5 * this.clock;
            return;
        }
        const v = this.mux & 32 ? this.value << 6 : this.value;
        data[R.ADCL] = v & 255; data[R.ADCH] = v >> 8;
        this.stage = 0; this.due = Infinity;
        chip.raise(R.ADCSRA, 4);
        if (data[R.ADCSRA] & 32 && !(data[R.ADCSRB] & 7)) this.start(at); else data[R.ADCSRA] &= ~0x40;
    }
}

// ---- The two-wire bus ----

/**
 * TWI as a master. It pulls the lines down or lets go of them, waits until the clock has really risen, and reads the
 * line of data as it is: without pull-ups nothing goes on, as on a board.
 */
export class Twi {
    constructor(chip, R) {
        this.chip = chip; this.R = R; this.due = Infinity;
        chip.units.push(this);
        this.clear();
        const { data, onWrite } = chip;
        onWrite[R.TWCR] = (v) => {
            const was = data[R.TWCR];
            if (!(v & 4)) { data[R.TWCR] = v & 0x7F & ~0x30; this.job = null; this.due = Infinity; this.state = 'idle'; for (const p of ['PC4', 'PC5']) chip.ports.take(p, 'twi', null); chip.plan(); return; }
            if (!(was & 4)) for (const p of ['PC4', 'PC5']) chip.ports.take(p, 'twi', 'z');
            data[R.TWCR] = (v & 0x75) | (v & 128 ? 0 : was & 128);
            if (v & 128) { this.job = this.work(v); this.due = chip.cycles; }
            chip.look = true; chip.plan();
        };
        onWrite[R.TWSR] = (v) => { data[R.TWSR] = (data[R.TWSR] & 0xF8) | (v & 3); };
    }
    clear() { this.due = Infinity; this.job = null; this.state = 'idle'; this.chip.data[this.R.TWSR] = 0xF8; this.chip.data[this.R.TWDR] = 0xFF; }
    get half() { const { data } = this.chip; return Math.max(4, (16 + 2 * data[this.R.TWBR] * 4 ** (data[this.R.TWSR] & 3)) >> 1); }
    fire(at) { this.now = at; const r = this.job.next(); this.due = r.done ? Infinity : at + r.value; }
    sda(up) { this.chip.ports.take('PC4', 'twi', up ? 'z' : 'lo', this.now); }
    scl(up) { this.chip.ports.take('PC5', 'twi', up ? 'z' : 'lo', this.now); }
    level(pin) { return this.chip.ports.level(pin, this.now); }
    *rise() {
        this.scl(1);
        const from = this.now;
        yield 2;
        while (!this.level('PC5')) { if (this.now - from > this.chip.hertz / 100) this.chip.note('The clock of the two-wire bus (PC5) does not rise: it has no pull-up, or something holds it down'); yield Math.max(8, this.half >> 3); }
    }
    *work(v) {
        const { chip, R, state } = this, done = (code, next) => { chip.data[R.TWSR] = (chip.data[R.TWSR] & 3) | code; this.state = next; chip.raise(R.TWCR, 7); };
        if (v & 16) {
            this.sda(0); yield this.half; yield* this.rise(); yield this.half; this.sda(1); yield this.half;
            chip.data[R.TWCR] &= ~16; chip.data[R.TWSR] = (chip.data[R.TWSR] & 3) | 0xF8; this.state = 'idle';
            if (!(v & 32)) return;
        }
        if (v & 32) {
            const again = this.state !== 'idle';
            this.sda(1); yield this.half; yield* this.rise();
            while (!this.level('PC4')) { chip.note('The data line of the two-wire bus (PC4) is low where a transfer should begin: it has no pull-up, or something holds it down'); yield this.half; }
            yield this.half; this.sda(0); yield this.half; this.scl(0);
            done(again ? 0x10 : 0x08, 'address');
            return;
        }
        if (state === 'idle') { chip.note('The two-wire bus is told to go on without a start; as a slave it is not simulated'); return; }
        const reads = state === 'read', byte = reads ? 0xFF : chip.data[R.TWDR];
        let got = 0;
        for (let i = 7; i >= 0; i--) {
            yield this.half >> 1; this.sda(reads ? 1 : (byte >> i) & 1); yield this.half - (this.half >> 1); yield* this.rise(); yield this.half;
            got = (got << 1) | (this.level('PC4') ? 1 : 0); this.scl(0);
        }
        const gives = v & 64 ? 1 : 0;
        yield this.half >> 1; this.sda(reads && gives ? 0 : 1); yield this.half - (this.half >> 1); yield* this.rise(); yield this.half;
        const yes = !this.level('PC4');
        this.scl(0);
        if (reads) { chip.data[R.TWDR] = got; done(gives ? 0x50 : 0x58, 'read'); } else if (state === 'address') done(byte & 1 ? (yes ? 0x40 : 0x48) : yes ? 0x18 : 0x20, byte & 1 ? 'read' : 'write'); else done(yes ? 0x28 : 0x30, 'write');
    }
}

// ---- The EEPROM ----

/** It outlives a reset; a byte takes 3.4 ms to write. */
export class Eeprom {
    constructor(chip, R, size) {
        this.chip = chip; this.R = R; this.due = Infinity; this.bytes = new Uint8Array(size).fill(255);
        chip.units.push(this);
        const { data, onWrite } = chip;
        onWrite[R.EECR] = (v) => {
            const at = ((data[R.EEARH] << 8) | data[R.EEARL]) & (size - 1), busy = data[R.EECR] & 2, armed = data[R.EECR] & 4;
            data[R.EECR] = (v & 0x3C) | busy;
            if (busy) return;
            if (v & 1) data[R.EEDR] = this.bytes[at];
            if (v & 2 && armed) { this.bytes[at] = data[R.EEDR]; data[R.EECR] = (v & 0x38) | 2; this.due = chip.cycles + Math.round(3.4e-3 * chip.hertz); chip.plan(); }
        };
    }
    clear() { this.due = Infinity; }
    fire() { this.chip.data[this.R.EECR] &= ~2; this.due = Infinity; }
}
