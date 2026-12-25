// lib/circuit/firmware/chips.js — the microcontrollers that programs are written for and simulated in: what each of
// their pins can do besides being a port, their timers, and what avr-gcc and avrdude call them.

import { Mega328, REG, VECTOR } from './mega328.js';
import { TINY, TINY_VECTOR, Tiny85 } from './tiny85.js';

const MANY = [1, 8, 64, 256, 1024];

/**
 * fixed: the pins of the buses; pwm: the pins with a compare output, as [timer, half]; adc: the pins with a converter
 * and their channels; reset: the port that RESET takes; timers: { divs, most } of each.
 */
export const CHIPS = {
    ATmega328P: {
        name: 'ATmega328P', gcc: 'atmega328p', dude: 'm328p', ram: 2048, names: REG, vectors: VECTOR, make: (o) => new Mega328(o), reset: 'PC6', banks: ['B', 'C', 'D'],
        fixed: { sda: 'PC4', scl: 'PC5', rx: 'PD0', tx: 'PD1', mosi: 'PB3', miso: 'PB4', sck: 'PB5' },
        pwm: { PD6: [0, 'A'], PD5: [0, 'B'], PB1: [1, 'A'], PB2: [1, 'B'], PB3: [2, 'A'], PD3: [2, 'B'] },
        adc: { PC0: 0, PC1: 1, PC2: 2, PC3: 3, PC4: 4, PC5: 5, ADC6: 6, ADC7: 7 }, measures: 'PC0 to PC5',
        timers: { 0: { divs: MANY, most: 256 }, 1: { divs: MANY, most: 65536 }, 2: { divs: [1, 8, 32, 64, 128, 256, 1024], most: 256 } },
        fuses: (hertz, crystal) => ({ lfuse: crystal ? (hertz >= 8e6 ? 0xFF : 0xFD) : 0xE2, hfuse: 0xD9, efuse: 0xFD }),
    },
    // For the programmer its MOSI is PB0 and its MISO PB1; USI as a master has them the other way round.
    ATtiny85: {
        name: 'ATtiny85', gcc: 'attiny85', dude: 't85', ram: 512, names: TINY, vectors: TINY_VECTOR, make: (o) => new Tiny85(o), reset: 'PB5', banks: ['B'],
        fixed: { sda: 'PB0', scl: 'PB2', mosi: 'PB0', miso: 'PB1', sck: 'PB2' },
        pwm: { PB0: [0, 'A'], PB1: [0, 'B'], PB4: [1, 'B'] },
        adc: { PB2: 1, PB4: 2, PB3: 3 }, measures: 'PB2, PB3 or PB4',
        timers: { 0: { divs: MANY, most: 256 }, 1: { divs: Array.from({ length: 15 }, (_, i) => 2 ** i), most: 256 } },
        fuses: (hertz, crystal) => ({ lfuse: crystal ? (hertz >= 8e6 ? 0xFF : 0xFD) : 0xE2, hfuse: 0xDD, efuse: 0xFF }),
    },
};

/** Which of them a part of a design is, or an error that names those there are. */
export function kindOf(part) {
    const k = Object.values(CHIPS).find((c) => part.def.name.startsWith(c.name));
    if (!k) throw new RangeError(`firmware: ${part.ref} is a ${part.def.name}; there are the ${Object.keys(CHIPS).join(' and the ')}`);
    return k;
}
