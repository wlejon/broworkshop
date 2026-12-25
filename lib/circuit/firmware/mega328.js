// lib/circuit/firmware/mega328.js — an ATmega328P: the core of avr.js with its ports, three timers, serial line, SPI,
// converter, two-wire bus, pin interrupts, watchdog and EEPROM.
//
//   const m = new Mega328({ hertz: 16e6 });
//   m.load(readHex(text));  m.run(16e6);        // a second
//   m.ports.mode('PB5');                        // 'hi', 'lo', 'up' (a weak pull-up) or 'z'
//
// Not simulated, and noted when a program uses it: timers clocked from a pin, CLKPR, SPI and the two-wire bus as a
// slave, and the synchronous modes of the serial line; nor input capture and the comparator. Register addresses and
// what the parts do are from memory of the data sheet.

import { Chip } from './chip.js';
import { Adc, Eeprom, Twi, Usart } from './serial328.js';
import { Spi } from './spi.js';
import { joint, SLOW, Timer } from './timers.js';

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
/** What the converter sees by ADMUX, and against what: a pin, or volts. */
const SEES = {
    channel: (v) => { const c = v & 15; return c < 6 ? `PC${c}` : c < 8 ? `ADC${c}` : c === 8 ? 'warmth' : c === 14 ? 1.1 : 0; },
    full: (v) => [ 'AREF', 'AVCC', 0, 1.1 ][v >> 6], from: 'AVCC by REFS0, or feed AREF',
};

export class Mega328 extends Chip {
    constructor({ hertz = 16e6, host = null } = {}) {
        super({
            hertz, host, flash: 32768, ram: 2048, why: R.MCUSR, dog: R.WDTCSR,
            ports: { banks: [['B', R.PINB, 8], ['C', R.PINC, 7], ['D', R.PIND, 8]], reset: 'PC6', mcucr: R.MCUCR, pud: 16 },
            watch: {
                edges: ['PD2', 'PD3'].map((pin, k) => ({ pin, mask: [R.EIMSK, k], flag: [R.EIFR, k], sense: [R.EICRA, 2 * k] })),
                banks: [['B', 8], ['C', 7], ['D', 8]].map(([port, count], k) => ({ port, count, mask: [R.PCICR, k], flag: [R.PCIFR, k], pick: R.PCMSK0 + k })),
            },
        });
        this.timers = [
            new Timer(this, { name: 't0', a: R.TCCR0A, b: R.TCCR0B, flags: R.TIFR0, mask: R.TIMSK0, count: R.TCNT0, compare: [R.OCR0A, R.OCR0B], pins: ['PD6', 'PD5'] }),
            new Timer(this, { name: 't1', a: R.TCCR1A, b: R.TCCR1B, flags: R.TIFR1, mask: R.TIMSK1, wide: true, count: R.TCNT1L, compare: [R.OCR1AL, R.OCR1BL], limit: R.ICR1L, pins: ['PB1', 'PB2'], divs: SLOW }),
            new Timer(this, { name: 't2', a: R.TCCR2A, b: R.TCCR2B, flags: R.TIFR2, mask: R.TIMSK2, count: R.TCNT2, compare: [R.OCR2A, R.OCR2B], pins: ['PB3', 'PD3'], divs: [0, 1, 8, 32, 64, 128, 256, 1024] }),
        ];
        for (const t of this.timers) joint(this, t.flags, t.mask, [t]);
        [this.usart, this.spi, this.adc, this.twi, this.eeprom] = this.has(new Usart(this, R), new Spi(this, R), new Adc(this, R, SEES), new Twi(this, R), new Eeprom(this, R, 1024));
        this.has(...this.timers);
        const line = (vector, flag, bit, mask, on, keep = false) => ({ vector: VECTOR[vector], flag, bit, mask, on, keep }), timer = (n, f, m) => [line(`TIMER${n}_COMPA`, f, 1, m, 1), line(`TIMER${n}_COMPB`, f, 2, m, 2), line(`TIMER${n}_OVF`, f, 0, m, 0)];
        this.lines = [
            line('INT0', R.EIFR, 0, R.EIMSK, 0), line('INT1', R.EIFR, 1, R.EIMSK, 1), ...[0, 1, 2].map((k) => line(`PCINT${k}`, R.PCIFR, k, R.PCICR, k)), this.dog.line(VECTOR.WDT), ...timer(2, R.TIFR2, R.TIMSK2), ...timer(1, R.TIFR1, R.TIMSK1), ...timer(0, R.TIFR0, R.TIMSK0),
            line('SPI_STC', R.SPSR, 7, R.SPCR, 7), line('USART_RX', R.UCSR0A, 7, R.UCSR0B, 7, true), line('USART_UDRE', R.UCSR0A, 5, R.UCSR0B, 5, true), line('USART_TX', R.UCSR0A, 6, R.UCSR0B, 6), line('ADC', R.ADCSRA, 4, R.ADCSRA, 3), line('TWI', R.TWCR, 7, R.TWCR, 0, true),
        ];
        this.told(R.CLKPR, 0x0F, 'The program divides its clock by CLKPR, which is not simulated: it runs on at full speed');
        this.reset();
    }
}
