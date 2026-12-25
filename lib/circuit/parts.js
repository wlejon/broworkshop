// lib/circuit/parts.js — the table of parts: their pins, how they are drawn, the case they come in,
// what they stand, and the model they are simulated by.
//
// All of these numbers are from memory, not from the makers' sheets. Pin numbers and ratings are to be
// held against the sheet of the very part that is bought, before a board is ordered.
//
// A part: { name, kind, say, pins: [{ n, name, role }], units: [{ shape, pins }], fp, max, model, range }
//   pins     in the order a netlist names them; `n` is the pad's number, `name` what the sheet calls it
//   role     passive, in, out, io, oc (pulls down only), supply, ground, source (gives a supply), nc
//   units    what is drawn, one symbol each: see symbols.js
//   max      ratings: volts, amps, watts, by what `checks.js` asks for
//   range    the supply it works with, [least, most] volts
//   model    for bench.js

import { value } from './units.js';

const pin = (n, name, role = 'passive') => ({ n: String(n), name, role });
const pinned = (text) => text.trim().split(/\s+/).map((t) => { const [n, name, role = 'p'] = t.split(':'); if (!name || !ROLES[role]) throw new RangeError(`circuit: the pin '${t}' is written as number:name:role, the role one of ${Object.entries(ROLES).map(([k, v]) => `${k} ${v}`).join(', ')}`); return pin(n, name, ROLES[role]); });
const ROLES = { p: 'passive', i: 'in', o: 'out', b: 'io', c: 'oc', s: 'supply', g: 'ground', v: 'source', n: 'nc' };

const table = new Map();
const put = (def) => { table.set(def.name.toLowerCase(), def); return def; };

// ---- Two terminals ----

const two = (name, kind, shape, fp, say, more = {}) => put({ name, kind, say, fp, pins: [pin(1, '1'), pin(2, '2')], units: [{ shape, pins: { a: '1', b: '2' } }], max: {}, ...more });
two('R', 'R', 'resistor', '0805', 'resistor', { unit: '\u03a9' });
// Its value is what it has at `lux`; ten times the light makes it 10^gamma times less.
two('LDR', 'R', 'ldr', 'ldr-5mm', 'light-dependent resistor', { unit: '\u03a9', max: { volts: 150 }, light: { lux: 10, gamma: 0.7 } });
two('C', 'C', 'capacitor', '0805', 'capacitor', { unit: 'F' });
two('CP', 'C', 'polar', 'radial-6.3', 'electrolytic capacitor, its first pin plus', { unit: 'F', polar: true, max: { volts: 25 } });
two('L', 'L', 'inductor', '1210', 'inductor', { unit: 'H' });
two('fuse', 'F', 'fuse', '1206', 'resettable fuse', { model: { ohms: 0.15 }, unit: 'A' });
two('bead', 'FB', 'inductor', '0805', 'ferrite bead', { model: { ohms: 0.1 } });
two('crystal', 'Y', 'crystal', 'HC49', 'quartz crystal', { unit: 'Hz', model: { farads: 5e-12 } });
two('button', 'SW', 'switch', 'tact-6', 'push button', { model: { contact: true } });
two('V', 'V', 'source', null, 'source of voltage, for simulation only', { unit: 'V', virtual: true, pins: [pin(1, '+'), pin(2, '-')] });
two('I', 'I', 'current', null, 'source of current, for simulation only', { unit: 'A', virtual: true, pins: [pin(1, '+'), pin(2, '-')] });
two('testpoint', 'TP', 'point', 'testpoint', 'test point', { pins: [pin(1, '1')], units: [{ shape: 'point', pins: { a: '1' } }] });
// A small board with the socket and its two resistors on it, plugged in by a header.
put({ name: 'USB-5V', kind: 'J', say: 'USB-C socket on a small board of its own, 5 V', fp: 'header-2', max: { volts: 6, amps: 3 }, connector: true, pins: [pin(1, 'VBUS'), pin(2, 'GND')], units: [{ shape: 'connector', pins: { right: ['1', '2'] } }] });
put({ name: 'pot', kind: 'RV', say: 'potentiometer', fp: 'pot-9mm', unit: '\u03a9', max: { watts: 0.05 }, pins: [pin(1, '1'), pin(2, 'W'), pin(3, '3')], units: [{ shape: 'pot', pins: { a: '1', b: '3', wiper: '2' } }] });

// Named as in SPICE, anode first; the cathode is pad 1, as the bar on the case is.
const diode = (name, say, fp, max, model, shape = 'diode') => put({ name, kind: 'D', say, fp, max, model, pins: [pin(2, 'A'), pin(1, 'K')], units: [{ shape, pins: { a: '2', b: '1' } }] });
diode('1N4148', 'switching diode', 'SOD-123', { volts: 75, amps: 0.15, watts: 0.35 }, { is: 4e-9, n: 1.9, rs: 0.6, cjo: 2e-12, tt: 5e-9 });
diode('1N4007', 'rectifier diode, 1 A', 'DO-41', { volts: 1000, amps: 1, watts: 1.5 }, { is: 7e-9, n: 1.8, rs: 0.03, cjo: 1e-11, tt: 4e-6 });
diode('M7', 'rectifier diode, 1 A', 'SMA', { volts: 1000, amps: 1, watts: 1.5 }, { is: 7e-9, n: 1.8, rs: 0.03, cjo: 1e-11, tt: 4e-6 });
diode('1N5819', 'Schottky diode, 1 A', 'DO-41', { volts: 40, amps: 1, watts: 1 }, { is: 4e-7, n: 1.03, rs: 0.1, cjo: 1.1e-10 }, 'schottky');
diode('SS14', 'Schottky diode, 1 A', 'SMA', { volts: 40, amps: 1, watts: 1 }, { is: 4e-7, n: 1.03, rs: 0.1, cjo: 1.1e-10 }, 'schottky');
diode('BAT54', 'small Schottky diode', 'SOD-123', { volts: 30, amps: 0.2, watts: 0.2 }, { is: 1e-7, n: 1, rs: 1.5, cjo: 1.2e-11 }, 'schottky');

/** An LED by its forward voltage at a current: the saturation current that gives them. */
function ledModel(volts, amps, n = 2, rs = 5) { return { is: amps / (Math.exp((volts - amps * rs) / (n * 0.025865)) - 1), n, rs, cjo: 2e-11 }; }
for (const [color, volts, paint] of [['red', 1.9, '#c0392b'], ['yellow', 2.0, '#c79a00'], ['green', 2.1, '#1e8449'], ['blue', 3.0, '#2060c0'], ['white', 3.0, '#8a8f98']]) Object.assign(diode(`LED-${color}`, `${color} LED`, '0805', { volts: 5, amps: 0.025, watts: 0.08 }, ledModel(volts, 0.02), 'led'), { led: true, drop: volts, paint });

// ---- Transistors ----

const bjt = (name, type, say, fp, c, b, e, max, model) => put({ name, kind: 'Q', say, fp, max, model: { type, ...model }, pins: [pin(c, 'C'), pin(b, 'B', 'in'), pin(e, 'E')], units: [{ shape: type, pins: { c: String(c), b: String(b), e: String(e) } }] });
const N3904 = { is: 6.7e-15, bf: 300, vaf: 74, ikf: 0.066, rb: 10, rc: 1, cje: 4.5e-12, cjc: 3.6e-12, tf: 3e-10, tr: 2.4e-7 }, N3906 = { is: 1.4e-15, bf: 180, vaf: 18.7, ikf: 0.08, rb: 10, rc: 2.5, cje: 8e-12, cjc: 9.7e-12, tf: 1.8e-10, tr: 3.4e-8 };
const BC547 = { is: 1.8e-14, bf: 330, vaf: 63, ikf: 0.14, rb: 10, rc: 0.6, cje: 1.3e-11, cjc: 4e-12, tf: 6.4e-10, tr: 5e-8 };
bjt('2N3904', 'npn', 'small npn transistor', 'TO-92', 3, 2, 1, { volts: 40, amps: 0.2, watts: 0.625 }, N3904);
bjt('2N3906', 'pnp', 'small pnp transistor', 'TO-92', 3, 2, 1, { volts: 40, amps: 0.2, watts: 0.625 }, N3906);
bjt('MMBT3904', 'npn', 'small npn transistor', 'SOT-23', 3, 1, 2, { volts: 40, amps: 0.2, watts: 0.3 }, N3904);
bjt('MMBT3906', 'pnp', 'small pnp transistor', 'SOT-23', 3, 1, 2, { volts: 40, amps: 0.2, watts: 0.3 }, N3906);
bjt('BC547', 'npn', 'small npn transistor', 'TO-92', 1, 2, 3, { volts: 45, amps: 0.1, watts: 0.5 }, BC547);
bjt('BC557', 'pnp', 'small pnp transistor', 'TO-92', 1, 2, 3, { volts: 45, amps: 0.1, watts: 0.5 }, { ...BC547, is: 2e-14, bf: 290, vaf: 40 });

// `beta` is A/V2 of the square law, taken from the resistance when on.
const fet = (name, type, say, fp, d, g, s, max, { vto, beta, ciss, crss }) => put({ name, kind: 'M', say, fp, max, model: { type, vto, kp: beta, lambda: 0.01, cgso: ciss / 1e-4, cgdo: crss / 1e-4 }, pins: [pin(d, 'D'), pin(g, 'G', 'in'), pin(s, 'S')], units: [{ shape: type, pins: { d: String(d), g: String(g), s: String(s) } }] });
fet('2N7002', 'nmos', 'small n-channel MOSFET', 'SOT-23', 3, 1, 2, { volts: 60, gate: 20, amps: 0.2, watts: 0.3 }, { vto: 1.9, beta: 0.1, ciss: 3e-11, crss: 3e-12 });
fet('BSS138', 'nmos', 'small n-channel MOSFET, logic level', 'SOT-23', 3, 1, 2, { volts: 50, gate: 20, amps: 0.2, watts: 0.35 }, { vto: 1.2, beta: 0.3, ciss: 3e-11, crss: 6e-12 });
fet('AO3400', 'nmos', 'n-channel MOSFET, logic level', 'SOT-23', 3, 1, 2, { volts: 30, gate: 12, amps: 4, watts: 1 }, { vto: 1, beta: 10, ciss: 6e-10, crss: 5e-11 });
fet('AO3401', 'pmos', 'p-channel MOSFET, logic level', 'SOT-23', 3, 1, 2, { volts: 30, gate: 12, amps: 3.5, watts: 1 }, { vto: -1, beta: 6, ciss: 6.4e-10, crss: 6e-11 });
fet('IRLZ44N', 'nmos', 'n-channel power MOSFET, logic level', 'TO-220', 2, 1, 3, { volts: 55, gate: 16, amps: 30, watts: 2 }, { vto: 1.6, beta: 14, ciss: 1.7e-9, crss: 1.5e-10 });

// ---- Regulators: `drop` is what they need between in and out at full load ----

const regulator = (name, volts, say, fp, pins, max, model, range) => put({ name, kind: 'U', say, fp, max, range, gives: volts, model: { regulator: { volts, ...model } }, pins: pinned(pins), units: [{ shape: 'box', pins: boxOf(pinned(pins)) }], caps: true });
for (const [tail, volts] of [['3.3', 3.3], ['5.0', 5], ['1.8', 1.8]]) regulator(`AMS1117-${tail}`, volts, `${volts} V regulator, 1 A`, 'SOT-223', '3:IN:s 2:OUT:v 1:GND:g', { volts: 15, amps: 1, watts: 1.2 }, { drop: 1.1, amps: 1.1, ohms: 0.02, idle: 5e-3, psrr: 60 }, [volts + 1.2, 12]);
regulator('LM7805', 5, '5 V regulator, 1 A', 'TO-220', '1:IN:s 3:OUT:v 2:GND:g', { volts: 35, amps: 1, watts: 2 }, { drop: 2, amps: 1.5, ohms: 0.02, idle: 5e-3, psrr: 70 }, [7, 30]);
for (const [tail, volts] of [['3.3', 3.3], ['5.0', 5]]) regulator(`MCP1700-${tail}`, volts, `${volts} V regulator, 250 mA, 2 uA idle`, 'SOT-23', '3:IN:s 2:OUT:v 1:GND:g', { volts: 6.5, amps: 0.25, watts: 0.35 }, { drop: 0.2, amps: 0.4, ohms: 0.1, idle: 2e-6, psrr: 44 }, [volts + 0.25, 6]);
regulator('AP2112K-3.3', 3.3, '3.3 V regulator, 600 mA, with enable', 'SOT-23-5', '1:IN:s 5:OUT:v 2:GND:g 3:EN:i 4:NC:n', { volts: 6.5, amps: 0.6, watts: 0.6 }, { drop: 0.4, amps: 0.9, ohms: 0.05, idle: 5.5e-5, psrr: 65 }, [3.7, 6]);

// ---- Operational amplifiers: `up` and `down` are how near the output comes to the supplies ----

const AMP = { a0: 1e5, gbw: 1e6, sr: 5e5, rout: 50, up: 0.05, down: 0.05, idle: 1e-3, en: 2e-8 };
const TWO = '1:OUTA:o 2:-A:i 3:+A:i 4:V-:g 5:+B:i 6:-B:i 7:OUTB:o 8:V+:s', ONE = '1:OUT:o 2:V-:g 3:+:i 4:-:i 5:V+:s';
const amp = (name, twice, say, fp, model, range) => put({ name, kind: 'U', say, fp, range, max: { volts: range[1], amps: 0.03, watts: 0.4 }, pins: pinned(twice ? TWO : ONE), model: { amp: { ...AMP, ...model } }, units: twice ? [{ name: 'A', shape: 'opamp', pins: { plus: '3', minus: '2', out: '1', up: '8', down: '4' } }, { name: 'B', shape: 'opamp', pins: { plus: '5', minus: '6', out: '7' } }] : [{ name: 'A', shape: 'opamp', pins: { plus: '3', minus: '4', out: '1', up: '5', down: '2' } }] });
amp('LM358', true, 'two op-amps, to the lower supply', 'SOIC-8', { gbw: 7e5, sr: 3e5, up: 1.5, down: 0.02, en: 5.5e-8 }, [3, 32]);
amp('TL072', true, 'two op-amps with JFET inputs, for audio', 'SOIC-8', { a0: 2e5, gbw: 3e6, sr: 1.3e7, up: 1.5, down: 1.5, idle: 2.8e-3, en: 1.8e-8 }, [7, 36]);
amp('NE5532', true, 'two op-amps of low noise, for audio', 'SOIC-8', { gbw: 1e7, sr: 9e6, up: 1.5, down: 1.5, idle: 8e-3, en: 5e-9, in: 7e-13, rin: 3e5 }, [6, 40]);
amp('MCP6002', true, 'two op-amps, rail to rail', 'SOIC-8', { gbw: 1e6, sr: 6e5, idle: 2e-4, en: 2.8e-8 }, [1.8, 6]);
amp('MCP6001', false, 'op-amp, rail to rail', 'SOT-23-5', { gbw: 1e6, sr: 6e5, idle: 1e-4, en: 2.8e-8 }, [1.8, 6]);

// ---- The timer and logic ----

put({ name: 'NE555', kind: 'U', say: 'timer', fp: 'SOIC-8', range: [4.5, 16], max: { volts: 16, amps: 0.2, watts: 0.6 }, model: { timer: true }, pins: pinned('1:GND:g 2:TRIG:i 3:OUT:o 4:RESET:i 5:CTRL:p 6:THRES:i 7:DISCH:c 8:VCC:s'), units: [{ shape: 'box', pins: { left: ['7', '6', '2', '5'], right: ['3', '4'], top: ['8'], bottom: ['1'] } }] });

const QUAD = '1:1A:i 2:1B:i 3:1Y:o 4:2A:i 5:2B:i 6:2Y:o 9:3A:i 10:3B:i 8:3Y:o 12:4A:i 13:4B:i 11:4Y:o 7:GND:g 14:VCC:s', HEX = '1:1A:i 2:1Y:o 3:2A:i 4:2Y:o 5:3A:i 6:3Y:o 9:4A:i 8:4Y:o 11:5A:i 10:5Y:o 13:6A:i 12:6Y:o 7:GND:g 14:VCC:s';
const HC = { range: [2, 6], max: { volts: 7, amps: 0.025, watts: 0.5 } }, supply = { name: 'P', shape: 'power', pins: { up: '14', down: '7' } };
const gate = (name, shape, logic, say) => put({ name, kind: 'U', say, fp: 'SOIC-14', ...HC, model: { logic }, pins: pinned(QUAD), units: [[1, 2, 3], [4, 5, 6], [9, 10, 8], [12, 13, 11]].map(([a, b, y], i) => ({ name: 'ABCD'[i], shape, pins: { a: String(a), b: String(b), out: String(y) } })).concat(supply) });
gate('74HC00', 'nand', 'nand', 'four nand gates');
gate('74HC08', 'and', 'and', 'four and gates');
gate('74HC32', 'or', 'or', 'four or gates');
gate('74HC86', 'xor', 'xor', 'four exclusive-or gates');
for (const [name, logic, say] of [['74HC04', 'not', 'six inverters'], ['74HC14', 'schmitt', 'six inverters with Schmitt inputs']]) put({ name, kind: 'U', say, fp: 'SOIC-14', ...HC, model: { logic }, pins: pinned(HEX), units: [[1, 2], [3, 4], [5, 6], [9, 8], [11, 10], [13, 12]].map(([a, y], i) => ({ name: 'ABCDEF'[i], shape: logic, pins: { a: String(a), out: String(y) } })).concat(supply) });

// ---- What is drawn as a box ----

/** Which side of a box each pin goes to by its role: supplies up, grounds down, inputs left, outputs right. */
function boxOf(pins) {
    const of = (...roles) => pins.filter((p) => roles.includes(p.role)).map((p) => p.n), left = of('in'), right = of('out', 'oc', 'source'), rest = of('io', 'passive', 'nc');
    // A regulator's supply is its input.
    const flows = pins.some((p) => p.role === 'source'), half = Math.max(0, Math.min(rest.length, Math.ceil((rest.length + right.length - left.length) / 2)));
    return { left: [...(flows ? of('supply') : []), ...left, ...rest.slice(0, half)], right: [...right, ...rest.slice(half)], top: flows ? [] : of('supply'), bottom: of('ground') };
}
const chip = (name, say, fp, pins, more) => put({ name, kind: 'U', say, fp, pins: pinned(pins), units: [{ shape: 'box', pins: boxOf(pinned(pins)) }], max: { volts: 6 }, model: { load: 5e-3 }, ...more });
chip('74HC74', 'two D flip-flops', 'SOIC-14', '1:1CLR:i 2:1D:i 3:1CLK:i 4:1PRE:i 5:1Q:o 6:1Q\u0305:o 7:GND:g 8:2Q\u0305:o 9:2Q:o 10:2PRE:i 11:2CLK:i 12:2D:i 13:2CLR:i 14:VCC:s', { ...HC, model: { load: 1e-4 } });
chip('74HC595', 'shift register with eight outputs', 'SOIC-16', '14:SER:i 11:SRCLK:i 12:RCLK:i 13:OE:i 10:SRCLR:i 15:QA:o 1:QB:o 2:QC:o 3:QD:o 4:QE:o 5:QF:o 6:QG:o 7:QH:o 9:QH2:o 8:GND:g 16:VCC:s', { ...HC, model: { load: 1e-4 } });
chip('DS18B20', 'thermometer on one wire', 'TO-92', '1:GND:g 2:DQ:c 3:VDD:s', { range: [3, 5.5], model: { load: 1e-3 } });
// What is plugged in by a header: the module's own order of pins, which differs from maker to maker.
chip('OLED-128x64', 'display module with an SSD1306, two-wire bus', 'header-4', '1:GND:g 2:VCC:s 3:SCL:i 4:SDA:c', { range: [3, 5.5], model: { load: 0.015 } });
chip('servo', 'servo for models', 'header-3', '1:GND:g 2:V+:s 3:SIG:i', { range: [4.5, 6.5], max: { volts: 7 }, model: { load: 5e-3 } });

const PORTS = 'PD3 PD4 GND VCC GND VCC PB6 PB7 PD5 PD6 PD7 PB0 PB1 PB2 PB3 PB4 PB5 AVCC ADC6 AREF GND ADC7 PC0 PC1 PC2 PC3 PC4 PC5 RESET PD0 PD1 PD2'.split(' ');
const DIP28 = 'RESET PD0 PD1 PD2 PD3 PD4 VCC GND PB6 PB7 PD5 PD6 PD7 PB0 PB1 PB2 PB3 PB4 PB5 AVCC AREF GND PC0 PC1 PC2 PC3 PC4 PC5'.split(' ');
const role = (n) => (/^(A?VCC|VDDA?)$/.test(n) ? 's' : /^(GND|VSS)$/.test(n) ? 'g' : n === 'AREF' ? 'p' : /^(RESET|NRST|BOOT0|ADC\d)$/.test(n) ? 'i' : 'b'), listed = (names) => names.map((n, i) => `${i + 1}:${n}:${role(n)}`).join(' ');
// Each group of ports by its bit, so that a port's pins stand together on the drawing.
const ports = (names, left, right) => { const by = (list) => list.flatMap((g) => names.map((n, i) => [n, String(i + 1)]).filter(([n]) => n.startsWith(g)).sort((a, b) => (a[0] < b[0] ? -1 : 1)).map(([, n]) => n)), of = (r) => names.map((n, i) => [role(n), String(i + 1)]).filter(([k]) => k === r).map(([, n]) => n); return [{ shape: 'box', pins: { left: by(left), right: by(right), top: of('s'), bottom: of('g') } }]; };
const mcu = (name, say, fp, names, left, right, more) => chip(name, say, fp, listed(names), { units: ports(names, left, right), mcu: true, reset: names.find((n) => /^N?RE?SE?T$/.test(n)), model: { load: 1e-2 }, ...more });
mcu('ATmega328P', 'AVR microcontroller, 32 KB', 'TQFP-32', PORTS, ['RESET', 'AREF', 'PB6', 'PB7', 'ADC', 'PC'], ['PB0', 'PB1', 'PB2', 'PB3', 'PB4', 'PB5', 'PD'], { range: [1.8, 5.5], crystal: ['PB6', 'PB7'] });
mcu('ATmega328P-PU', 'AVR microcontroller, 32 KB, in DIP', 'DIP-28', DIP28, ['RESET', 'AREF', 'PB6', 'PB7', 'PC'], ['PB0', 'PB1', 'PB2', 'PB3', 'PB4', 'PB5', 'PD'], { range: [1.8, 5.5], crystal: ['PB6', 'PB7'] });
for (const [name, say, fp] of [['ATtiny85', 'AVR microcontroller, 8 KB', 'SOIC-8W'], ['ATtiny85-PU', 'AVR microcontroller, 8 KB, in DIP', 'DIP-8']]) mcu(name, say, fp, 'RESET PB3 PB4 GND PB0 PB1 PB2 VCC'.split(' '), ['RESET', 'PB3', 'PB4'], ['PB0', 'PB1', 'PB2'], { range: [2.7, 5.5], crystal: ['PB3', 'PB4'] });
mcu('CH32V003F4', 'RISC-V microcontroller, 16 KB', 'TSSOP-20', 'PD4 PD5 PD6 NRST PA1 PA2 VSS PD0 VDD PC0 PC1 PC2 PC3 PC4 PC5 PC6 PC7 PD1 PD2 PD3'.split(' '), ['NRST', 'PA', 'PD'], ['PC'], { range: [2.7, 5.5] });
mcu('STM32F030F4', 'ARM Cortex-M0 microcontroller, 16 KB', 'TSSOP-20', 'BOOT0 PF0 PF1 NRST VDDA PA0 PA1 PA2 PA3 PA4 PA5 PA6 PA7 PB1 VSS VDD PA9 PA10 PA13 PA14'.split(' '), ['NRST', 'BOOT0', 'PF', 'PB'], ['PA'], { range: [2.4, 3.6], max: { volts: 4 } });

// ---- What is made to measure: header-6, header-2x3, screw-2, zener-5V1 ----

function made(name) {
    let m = /^(header|screw)-(\d+)(?:x(\d+))?$/i.exec(name);
    if (m) {
        const screw = /screw/i.test(m[1]), count = Number(m[2]) * Number(m[3] || 1);
        if (!count || count > 80 || (screw && m[3])) return null;
        const pins = Array.from({ length: count }, (_, i) => pin(i + 1, String(i + 1)));
        return { name: name.toLowerCase(), kind: 'J', say: screw ? `screw terminal of ${count}` : `pin header of ${m[3] ? `${m[2]} x ${m[3]}` : count}`, fp: name.toLowerCase(), max: { volts: screw ? 250 : 50, amps: screw ? 10 : 2 }, connector: true, pins, units: [{ shape: 'connector', pins: { right: pins.map((p) => p.n) } }] };
    }
    m = /^zener-(.+)$/i.exec(name);
    const volts = m ? value(m[1]) : NaN;
    if (volts > 0) return { name: `zener-${m[1]}`, kind: 'D', say: `${volts} V Zener diode`, fp: 'SOD-123', max: { amps: 0.3 / volts, watts: 0.3 }, zener: volts, model: { is: 1e-13, n: 1.2, rs: 3, bv: volts, ibv: 5e-3, cjo: 1e-10 }, pins: [pin(2, 'A'), pin(1, 'K')], units: [{ shape: 'zener', pins: { a: '2', b: '1' } }] };
    return null;
}

/** A part by its name, in letters of any size, or null. */
export function partNamed(name) {
    const key = String(name).toLowerCase();
    if (!table.has(key)) { const m = made(String(name)); if (m) put(m); }
    return table.get(key) || null;
}
/** All parts of the table by name; headers, screw terminals and Zener diodes are made as asked for. */
export const partNames = () => [...table.values()].map((p) => p.name);

/** Adds a part of your own: { name, kind, pins: [{ n, name, role }] or '1:VCC:s 2:GND:g', fp, ... }; without `units` it is drawn as a box. */
export function addPart(def) {
    if (!def.name || !def.pins) throw new TypeError('circuit: a part needs a name and its pins');
    const pins = typeof def.pins === 'string' ? pinned(def.pins) : def.pins.map((p) => pin(p.n, p.name || String(p.n), p.role));
    const bad = pins.find((p) => !Object.values(ROLES).includes(p.role));
    if (bad) throw new RangeError(`circuit: pin ${bad.n} of ${def.name} has the role '${bad.role}': there are ${Object.values(ROLES).join(', ')}`);
    return put({ kind: 'U', say: def.name, max: {}, fp: null, units: [{ shape: 'box', pins: boxOf(pins) }], ...def, pins });
}

/** What the letters before a number stand for when only a value is given: R1, C3, L2. */
export const KIND = { R: 'R', LDR: 'LDR', C: 'C', L: 'L', Y: 'crystal', SW: 'button', F: 'fuse', FB: 'bead', RV: 'pot', V: 'V', I: 'I', TP: 'testpoint' };

/** What a chip resistor may turn to heat, in watts, by its case. */
export const WATTS = { '0402': 0.063, '0603': 0.1, '0805': 0.125, '1206': 0.25, '1210': 0.5, axial: 0.25, 'ldr-5mm': 0.1 };
