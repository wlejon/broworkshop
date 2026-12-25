// lib/circuit/firmware/tiny85.js — an ATtiny85: 8 KB of flash, 512 bytes of RAM from 0x60, five pins beside RESET, two
// timers, USI, the converter, pin interrupts, the watchdog and the EEPROM.
//
//   const t = new Tiny85({ hertz: 8e6 });
//   t.load(readHex(text));  t.run(8e6);  t.ports.mode('PB1');
//
// It has no MUL, JMP and CALL, vectors of one word, and all of its registers within reach of IN and OUT. Not simulated,
// and noted when a program uses it: timers clocked from a pin or by the PLL, CLKPR, USI as a slave, the opposite outputs
// of timer 1, and the converter between two pins; nor the comparator. Register addresses are from memory of the data sheet.

import { Chip } from './chip.js';
import { Adc, Eeprom } from './serial328.js';
import { Usi } from './spi.js';
import { joint, Quick, Timer } from './timers.js';

/** Registers by name, as addresses in the data space. */
export const TINY = {
    ADCSRB: 0x23, ADCL: 0x24, ADCH: 0x25, ADCSRA: 0x26, ADMUX: 0x27, ACSR: 0x28, USICR: 0x2D, USISR: 0x2E, USIDR: 0x2F, USIBR: 0x30, GPIOR0: 0x31, GPIOR1: 0x32, GPIOR2: 0x33, DIDR0: 0x34, PCMSK: 0x35, PINB: 0x36, DDRB: 0x37, PORTB: 0x38, EECR: 0x3C, EEDR: 0x3D, EEARL: 0x3E, EEARH: 0x3F,
    PRR: 0x40, WDTCR: 0x41, DWDR: 0x42, DTPS1: 0x43, DT1B: 0x44, DT1A: 0x45, CLKPR: 0x46, PLLCSR: 0x47, OCR0B: 0x48, OCR0A: 0x49, TCCR0A: 0x4A, OCR1B: 0x4B, GTCCR: 0x4C, OCR1C: 0x4D, OCR1A: 0x4E, TCNT1: 0x4F, TCCR1: 0x50, OSCCAL: 0x51, TCNT0: 0x52, TCCR0B: 0x53, MCUSR: 0x54, MCUCR: 0x55, SPMCSR: 0x57,
    TIFR: 0x58, TIMSK: 0x59, GIFR: 0x5A, GIMSK: 0x5B, SPL: 0x5D, SPH: 0x5E, SREG: 0x5F,
};
/** The interrupts as the numbers of their vectors, each of one word. */
export const TINY_VECTOR = { INT0: 1, PCINT0: 2, TIMER1_COMPA: 3, TIMER1_OVF: 4, TIMER0_OVF: 5, EE_RDY: 6, ANA_COMP: 7, ADC: 8, TIMER1_COMPB: 9, TIMER0_COMPA: 10, TIMER0_COMPB: 11, WDT: 12, USI_START: 13, USI_OVF: 14 };

const R = TINY;
const SEES = {
    channel: (v, chip) => { const c = v & 15; if (c < 4) return ['PB5', 'PB2', 'PB4', 'PB3'][c]; if (c > 3 && c < 12) chip.note('The converter is to measure between two pins, which is not simulated: it gives 0'); return c === 15 ? 'warmth' : c === 12 ? 1.1 : 0; },
    full: (v) => (v & 0x80 ? (v & 0x10 ? 2.56 : 1.1) : v & 0x40 ? 'PB0' : 'VCC'), from: 'VCC, or feed AREF at PB0',
};

export class Tiny85 extends Chip {
    constructor({ hertz = 8e6, host = null } = {}) {
        super({
            hertz, host, flash: 8192, ram: 512, io: 0x60, small: true, why: R.MCUSR, dog: R.WDTCR,
            ports: { banks: [['B', R.PINB, 6]], reset: 'PB5', mcucr: R.MCUCR, pud: 0x40 },
            watch: { edges: [{ pin: 'PB2', mask: [R.GIMSK, 6], flag: [R.GIFR, 6], sense: [R.MCUCR, 0] }], banks: [{ port: 'B', count: 6, mask: [R.GIMSK, 5], flag: [R.GIFR, 5], pick: R.PCMSK }] },
        });
        const shared = { flags: R.TIFR, mask: R.TIMSK };
        this.timers = [
            new Timer(this, { ...shared, name: 't0', a: R.TCCR0A, b: R.TCCR0B, bits: [4, 3, 1], count: R.TCNT0, compare: [R.OCR0A, R.OCR0B], pins: ['PB0', 'PB1'] }),
            new Quick(this, { ...shared, name: 't1', a: R.TCCR1, b: R.GTCCR, bits: [6, 5, 2], count: R.TCNT1, compare: [R.OCR1A, R.OCR1B], limit: R.OCR1C, first: 255, pins: ['PB1', 'PB4'] }),
        ];
        joint(this, R.TIFR, R.TIMSK, this.timers);
        [this.usi, this.adc, this.eeprom] = this.has(new Usi(this, R), new Adc(this, R, SEES), new Eeprom(this, R, 512));
        this.has(...this.timers);
        const line = (vector, flag, bit, mask, on, keep = false) => ({ vector: TINY_VECTOR[vector], flag, bit, mask, on, keep }), timer = (name, bit) => line(name, R.TIFR, bit, R.TIMSK, bit);
        this.lines = [
            line('INT0', R.GIFR, 6, R.GIMSK, 6), line('PCINT0', R.GIFR, 5, R.GIMSK, 5), timer('TIMER1_COMPA', 6), timer('TIMER1_OVF', 2), timer('TIMER0_OVF', 1), line('ADC', R.ADCSRA, 4, R.ADCSRA, 3),
            timer('TIMER1_COMPB', 5), timer('TIMER0_COMPA', 4), timer('TIMER0_COMPB', 3), this.dog.line(TINY_VECTOR.WDT), line('USI_OVF', R.USISR, 6, R.USICR, 6, true),
        ];
        this.told(R.CLKPR, 0x0F, 'The program divides its clock by CLKPR, which is not simulated: it runs on at full speed');
        this.told(R.PLLCSR, 4, 'Timer 1 is to run from the PLL, which is not simulated: it takes the clock of the chip');
        this.reset();
    }
    get rests() { const v = this.data[R.MCUCR]; return v & 0x20 ? (v & 0x18 ? 2 : 1) : 0; }
}
