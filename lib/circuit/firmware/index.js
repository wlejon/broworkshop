// lib/circuit/firmware/index.js — the program beside the board: C for a microcontroller as the design wires it, and
// a simulated ATmega328P or ATtiny85 that runs a compiled program in the calculated circuit, with the parts it talks
// to. See the README of lib/circuit.
//
//   import { firmware, rig, serial } from '/lib/circuit/firmware/index.js';

import { assemble as assembled } from './asm.js';
import { CHIPS } from './chips.js';

export { AsmError } from './asm.js';
export { Avr, readHex, writeHex } from './avr.js';
export { CHIPS, kindOf } from './chips.js';
export { Links, Live } from './live.js';
export { Mega328, REG, VECTOR } from './mega328.js';
export { i2c, probe, serial, spi } from './peers.js';
export { crc8, display, realParts, register, Screen, servo, thermometer } from './real.js';
export { Rig, rig } from './rig.js';
export { baudOf, firmware } from './source.js';
export { TINY, TINY_VECTOR, Tiny85 } from './tiny85.js';
export { chipOf, clockOf, USES, wiring } from './wiring.js';

/** A program from assembly, with the registers of the `chip` known by name: { bytes, hex, labels }. */
export function assemble(text, { names = {}, chip = 'ATmega328P' } = {}) {
    if (!CHIPS[chip]) throw new RangeError(`firmware: there is no chip '${chip}': ${Object.keys(CHIPS).join(', ')}`);
    return assembled(text, { names: { ...CHIPS[chip].names, ...names } });
}
