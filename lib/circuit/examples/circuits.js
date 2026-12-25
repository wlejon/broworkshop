// lib/circuit/examples/circuits.js — four designs worked through: a supply with a light, a filter for speech, a
// board with a microcontroller, and an amplifier for headphones calculated with its board's own copper. Each has
// its text, what drives and loads it on the bench, and its board.
//
//   import { EXAMPLES, make } from '/lib/circuit/examples/circuits.js';
//   const { design, checked, schematic, board } = make('supply');
//   board.write('out/supply');

import { bench, board, design, distortion, examine, schematic, wave } from '../index.js';

export const EXAMPLES = {
    // 5 V in, 3.3 V out, and a light that says so.
    supply: {
        text: `
title 3.3 V supply
supply VIN 5V
J1 screw-2       VIN GND
C1 10u           VIN GND   fp=0805 V=16
U1 AMS1117-3.3   IN=VIN OUT=3V3 GND=GND
C2 22u           3V3 GND   fp=1206 V=10
C3 100n          3V3 GND
R1 330           3V3 led
D1 LED-green     led GND
J2 header-2      3V3 GND
`,
        bench: { loads: { '3V3': 0.2 } },
        board: { holes: true },
    },
    // Sallen and Key's low pass at 3 kHz: speech goes through and hiss stays out. The second amplifier rests.
    filter: {
        text: `
title Speech filter
supply VCC 9V
supply VEE -9V
J1 header-2      in GND
C1 1u            in a      fp=0805 V=25
R1 100k          a GND
R2 7k5           a x
R3 7k5           x b
C2 10n           x filt
C3 4n7           b GND
U1 TL072         +A=b -A=filt OUTA=filt +B=GND -B=rest OUTB=rest V+=VCC V-=VEE
R4 100           filt out
R5 100k          out GND
J2 header-2      out GND
C4 100n          VCC GND
C5 100n          VEE GND
J3 header-3      VCC GND VEE
`,
        bench: { sources: { in: 0 } },
        board: {},
    },
    // An ATmega328P with its crystal, a reset, a plug to program it, a light, a button, and plugs for I2C and serial.
    micro: {
        text: `
title AVR board
supply VCC 5V
J1 screw-2       VCC GND
C1 10u           VCC GND   fp=0805 V=16
U1 ATmega328P    VCC=VCC AVCC=VCC GND=GND AREF=aref RESET=reset PB6=x1 PB7=x2 PB3=mosi PB4=miso PB5=sck PB0=light PD2=button PD0=rx PD1=tx PC4=sda PC5=scl nc=*
C2 100n          VCC GND
C3 100n          VCC GND
C4 100n          VCC GND
C5 100n          aref GND
Y1 16M           x1 x2
C6 22p           x1 GND
C7 22p           x2 GND
R1 10k           VCC reset
SW1 button       reset GND
J2 header-2x3    miso VCC sck mosi reset GND
R2 1k            light led
D1 LED-red       led GND
SW2 button       button GND
R3 4k7           VCC sda
R4 4k7           VCC scl
J3 header-4      VCC sda scl GND
J4 header-3      rx tx GND
`,
        bench: {},
        board: { holes: true },
    },
    // Two channels for headphones of 32 ohms, 4.9 times each: an op-amp with a pair of transistors behind it, within
    // its feedback. Chip parts and parts with legs on one board. Both channels share the way of the ground.
    amplifier: {
        text: `
title Headphone amplifier
supply VCC 9V
supply VEE -9V
sub stage drive out
  R1 4k7           VCC up
  D1 1N4148        up drive
  D2 1N4148        drive down
  R2 4k7           down VEE
  Q1 2N3904        VCC up top
  Q2 2N3906        VEE down low
  R3 4R7           top out
  R4 4R7           out low
end
J1 header-3      inL GND inR
C1 1u            inL aL
R1 47k           aL GND
C2 1u            inR aR
R2 47k           aR GND
U1 TL072         +A=aL -A=fL OUTA=dL +B=aR -B=fR OUTB=dR V+=VCC V-=VEE
A stage          dL outL
B stage          dR outR
R3 3k9           outL fL
R4 1k            fL GND
C3 47p           outL fL
R5 3k9           outR fR
R6 1k            fR GND
C4 47p           outR fR
J2 header-3      outL GND outR
C5 100n          VCC GND
C6 100n          VEE GND
C7 100u          VCC GND   type=CP
C8 100u          GND VEE   type=CP
J3 screw-3       VCC GND VEE
`,
        bench: { sources: { inL: 0, inR: 0 }, loads: { outL: { ohms: 32 }, outR: { ohms: 32 } } },
        board: {},
    },
};

/**
 * The amplifier as it is measured on a table: a tone into the left channel, both loaded, every wire going back to
 * the pin of its own plug. `copper` is what resistances() found on its board, or null for the drawing alone.
 * { gain, crosstalk (dB), power (W into the left load), thd }.
 */
export function listen(d, copper = null, { hertz = 1000, volts = 0.3 } = {}) {
    const loads = { outL: { ohms: 32, to: 'J2.2' }, outR: { ohms: 32, to: 'J2.2' } }, back = { to: 'J1.2' }, small = bench(d, { copper, loads, sources: { inL: { dc: 0, ...back }, inR: { dc: 0, ...back } } });
    const r = small.ac({ input: 'inL', f: [hertz] }), ground = small.spot('J2.2'), left = r.v('outL', ground).mag[0], right = r.v('outR', ground).mag[0];
    const loud = bench(d, { copper, loads, sources: { inL: { sin: [0, volts, hertz], ...back }, inR: { dc: 0, ...back } } }), t = loud.tran({ end: 6 / hertz, rtol: 1e-5 }), from = 4 / hertz, out = t.v('outL', loud.spot('J2.2')), rms = wave(t, out, { from }).rms;
    return { gain: left, crosstalk: 20 * Math.log10(right / left), power: rms * rms / 32, thd: distortion(t, 'outL', { hertz, from, to: 6 / hertz }).thd };
}

/** An example worked out: { design, checked, schematic, board }, each made when it is first asked for. */
export function make(name, options = {}) {
    const e = EXAMPLES[name];
    if (!e) throw new RangeError(`circuit: there is no example '${name}': ${Object.keys(EXAMPLES).join(', ')}`);
    const d = design(e.text), kept = {}, once = (k, f) => { if (!(k in kept)) kept[k] = f(); return kept[k]; };
    return { design: d, get checked() { return once('checked', () => examine(d, e.bench)); }, get schematic() { return once('schematic', () => schematic(d)); }, get board() { return once('board', () => board(d, { ...e.board, ...options })); } };
}
