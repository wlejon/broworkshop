// lib/circuit/firmware/spi.js — what shifts bytes through three wires: SPI of the ATmega328P as its master, and USI of the
// ATtiny85, which is a shift register that the program clocks, for three wires or for the two-wire bus.

/** SPI: clock at PB5, out at PB3, in at PB4, and PB2 that makes a slave of it where it is an input and low. */
export class Spi {
    constructor(chip, R) {
        this.chip = chip; this.R = R;
        chip.units.push(this);
        this.clear();
        const { data, onRead, onWrite } = chip;
        onWrite[R.SPCR] = (v) => {
            data[R.SPCR] = v;
            const on = v & 0x40, master = on && v & 0x10;
            if (on && !master) chip.note('SPI is set to be a slave, which is not simulated');
            chip.ports.take('PB4', 'rx', master ? true : null);
            chip.ports.take('PB3', 'out', master ? this.last : null); chip.ports.take('PB5', 'out', master ? (v >> 3) & 1 : null);
            chip.look = true;
        };
        onRead[R.SPSR] = () => { if (data[R.SPSR] & 0xC0) this.seen = true; return data[R.SPSR]; };
        onWrite[R.SPSR] = (v) => { data[R.SPSR] = (data[R.SPSR] & 0xC0) | (v & 1); };
        // The flag goes when it was read and then the byte is fetched, or the next one written.
        const calm = () => { if (this.seen) { data[R.SPSR] &= 1; this.seen = false; } };
        onRead[R.SPDR] = () => { calm(); return this.got; };
        onWrite[R.SPDR] = (v) => {
            calm();
            if ((data[R.SPCR] & 0x50) !== 0x50) { if (!(data[R.SPCR] & 0x40)) chip.note('A byte is given to SPI while it is turned off'); return; }
            if (this.job) { data[R.SPSR] |= 0x40; chip.note('A byte was given to SPI before the one before it was out, and is lost'); return; }
            if (!chip.ports.bit('PB2', 1) && !chip.ports.level('PB2')) { data[R.SPCR] &= ~0x10; chip.note('PB2 is an input and low, which turns SPI from a master into a slave: make it an output, or turn on its pull-up'); chip.raise(R.SPSR, 7); return; }
            if (!chip.ports.bit('PB3', 1) || !chip.ports.bit('PB5', 1)) chip.note('SPI sends while PB3 or PB5 is not set as an output: nothing comes out there');
            this.job = this.work(v); this.due = chip.cycles; chip.plan(); chip.look = true;
        };
    }
    clear() { this.due = Infinity; this.job = null; this.got = 0; this.last = 1; this.seen = false; }
    fire(at) { this.now = at; const r = this.job.next(); if (r.done) { this.due = Infinity; this.job = null; } else this.due = at + r.value; }
    *work(v) {
        const { chip, R } = this, { ports, data } = chip, c = data[R.SPCR], rest = (c >> 3) & 1, late = c & 4, half = [4, 16, 64, 128][c & 3] / (data[R.SPSR] & 1 ? 4 : 2), low = c & 0x20;
        const clock = (on) => ports.take('PB5', 'out', on ? 1 - rest : rest, this.now), give = (i) => { this.last = (v >> i) & 1; ports.take('PB3', 'out', this.last, this.now); };
        let got = 0;
        for (let k = 0; k < 8; k++) {
            const i = low ? k : 7 - k;
            if (late) { clock(1); give(i); } else give(i);
            yield half;
            if (ports.level('PB4', this.now)) got |= 1 << i;
            clock(!late);
            yield half;
            if (!late) clock(0);
        }
        this.got = got; this.seen = false;
        chip.raise(R.SPSR, 7);
    }
}

/** USI, clocked by the program: its strobe turns the clock over, a counter of the edges says when a byte is through. */
export class Usi {
    constructor(chip, R) {
        this.chip = chip; this.R = R;
        this.clear();
        const { data, onRead, onWrite } = chip, { ports } = chip;
        onWrite[R.USICR] = (v) => {
            data[R.USICR] = v & 0xFC;
            const cs = (v >> 2) & 3, wire = (v >> 4) & 3;
            if (v & 0x80) chip.note('USI waits for the start of another master, which is not simulated: it is a master alone');
            if (cs === 1) chip.note('USI is clocked by timer 0, which is not simulated');
            if (cs >= 2 && !(v & 3) && wire && ports.bit('PB2', 1) === 0) chip.note('USI is clocked from outside, which is not simulated: it is a master alone');
            if (cs === 0 && v & 2) { this.shift(); this.count(); }
            if (v & 1) {
                data[R.PORTB] ^= 4;
                const up = ports.bit('PB2', 2);
                if (cs >= 2) { if (!!up === (cs === 2)) this.shift(); if (v & 2) this.count(); }
                ports.settle('PB2');
            }
            this.show();
            chip.look = true;
        };
        onRead[R.USISR] = () => (data[R.USISR] & 0xF0) | this.edges;
        onWrite[R.USISR] = (v) => { data[R.USISR] &= ~(v & 0xE0); this.edges = v & 15; };
        onWrite[R.USIDR] = (v) => { data[R.USIDR] = v; this.show(); };
    }
    clear() { this.edges = 0; this.bit = null; }
    shift() { const { data } = this.chip, { R } = this; data[R.USIDR] = (data[R.USIDR] << 1) | (this.chip.ports.level('PB0') ? 1 : 0); }
    count() { const { chip, R } = this; this.edges = (this.edges + 1) & 15; if (!this.edges) { chip.data[R.USIBR] = chip.data[R.USIDR]; chip.raise(R.USISR, 6); } }
    /** Its highest bit goes out while the clock rests, so that it stands still over the edge that takes it in. */
    show() {
        const { chip, R } = this, { data, ports } = chip, c = data[R.USICR], wire = (c >> 4) & 3, cs = (c >> 2) & 3, up = ports.bit('PB2', 2);
        if (this.bit === null || cs < 2 || !!up !== (cs === 2)) this.bit = data[R.USIDR] >> 7;
        ports.take('PB1', 'out', wire === 1 ? this.bit : null);
        ports.take('PB0', 'open', wire >= 2 ? this.bit : null); ports.take('PB2', 'open', wire >= 2 ? 1 : null);
    }
}
