// lib/circuit/firmware/index.js — the program beside the board: C for a microcontroller as the design wires it, and
// a simulated ATmega328P that runs a compiled program in the calculated circuit. See the README of lib/circuit.
//
//   import { firmware, rig, serial } from '/lib/circuit/firmware/index.js';

import { assemble as assembled } from './asm.js';
import { REG } from './mega328.js';

export { AsmError } from './asm.js';
export { Avr, readHex, writeHex } from './avr.js';
export { Links, Live } from './live.js';
export { Mega328, REG, VECTOR } from './mega328.js';
export { i2c, probe, serial } from './peers.js';
export { Rig, rig } from './rig.js';
export { baudOf, firmware } from './source.js';
export { chipOf, clockOf, PWM, USES, wiring } from './wiring.js';

/** A program for the ATmega328P from assembly, its registers known by name: { bytes, hex, labels }. */
export const assemble = (text, { names = {} } = {}) => assembled(text, { names: { ...REG, ...names } });
