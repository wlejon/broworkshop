# circuit

Electronics as text or code: a circuit is checked, calculated, drawn as a schematic, laid out on a board of two layers and
written as files for its maker. Board lengths are mm; everything else is in SI units.

```js
import { board, design, examine, schematic } from '/lib/circuit/index.js';

const d = design(`
  title 3.3 V supply
  supply VIN 5V                               # fed from outside
  J1 screw-2       VIN GND                    # a name, a part, its nets in the order of its pins
  C1 10u           VIN GND   fp=0805 V=16     # a value alone: R, C and L say what it is
  U1 AMS1117-3.3   IN=VIN OUT=3V3 GND=GND     # or by the names or numbers of the pins
  C2 22u           3V3 GND   fp=1206 V=10
  R1 330           3V3 led
  D1 LED-green     led GND                    # anode first
`);
examine(d, { loads: { '3V3': 0.2 } }).problems;     // [] or sentences: "D1 has nothing that limits its current. Put a resistor ..."
schematic(d).picture.save('supply.svg');            // or .png, or .canvas(2)
const b = board(d, { holes: true });
b.check().problems;  b.describe();
b.write('out/supply');                              // Gerber, drills, places, parts list, pictures
```

**Pin numbers, ratings, models and land patterns are from memory**, not from the makers' sheets. Hold them against the
sheets of the very parts that are bought before a board is ordered; `Board.describe()` says so too.

## The circuit

| | |
|---|---|
| values | `4k7` `100n` `2R2` `3V3`; M is mega and m milli. `nearest(x, 'E24')`, `divider({ from, to, total })`, `isSold` |
| parts | `partNames()` lists them: R, C, CP (electrolytic), L, diodes, LEDs, transistors, regulators, op-amps, NE555, 74HC logic, four families of microcontrollers, a thermometer, a display, a servo and a USB socket (`USB-5V`) to plug in, and `LDR`, whose value is its resistance at 10 lux. Made as asked for: `header-6`, `header-2x3`, `screw-2`, `zener-5V1`. `addPart` and `addFootprint` add your own |
| options | `fp` `V` `W` `tol` `esr` `type` `at` `turn` `side` `closed` `wiper` `load` `note` `maker` |
| pins left open | `PB3=nc`, or `nc=*` for all that are not named |
| within it | `sub name ports ... end`, placed by `X1 name nets`; its parts become `X1_R1`, its nets `X1.mid`. The ground is one, and so are supplies said before it is placed |

By calls: `design().supply('VIN', 5).add('R1', '4k7', ['a', 'b'], { fp: '0603' })`, `join`, `sub`. `toText()` writes it back, `describe()` lists what is on each net.

`check(d)` looks at what is joined to what: open inputs and pins, nets with one end, shorts, supplies missing or out of range, outputs against
each other, missing decoupling and pull-ups, LEDs without a resistor, polarity, voltages, values that are not sold. `examine(d, { sources, loads })` also
calculates the circuit at rest and finds currents, voltages and heat over the ratings. Each fault has `says`, `remedy`, `level` (`wrong` or `doubt`), `refs`.

## On the bench

```js
const b = bench(d, { sources: { in: { sin: [0, 1, 1000] } }, loads: { '3V3': 0.1 } });
b.op().part('U1');                                  // { volts, amps, watts, ... };  .v(net), .feeds, .parts
band(b.ac({ input: 'in', from: 10, to: 1e5 }), 'out');         // { kind, db, low, high, q }
wave(b.tran({ end: 0.02, start: { cap: 0 } }), 'out', { from: 0.01 });   // { ripple, mean, rms, hertz, duty }
```

The solver is `lib/model`'s; results have its `trust`. Also `sweep`, `noise`, `watts(run)`, and `gainAt`, `slope`, `edge`, `distortion` to measure with.

- Regulators, the 555 and gates are modelled by what they do at their pins. Op-amps have gain, bandwidth, slew rate, noise and rails; what they give is not taken from their supply.
- A microcontroller, flip-flop or shift register takes its supply current and no more; `notes` names what was left out. A crystal is a capacitance.
- What swings by itself wants a `start`, since at rest it may stand in balance.
- `bench(d, { copper: resistances(board) })` calculates it with the board's own tracks and vias between the pads. A net is then measured at its plug, a pin is `'U1.3'`,
  and a source or a load goes back to a pin with `to: 'J2.2'`. A poured net is one plane with 0.3 mΩ to each pad, an estimate; `resistances(board, { poured: false })` leaves it out.
  `.between('GND', 'J2.2', 'J3.2')` is in ohms. `listen()` in `examples/circuits.js` measures an amplifier both ways.

## The schematic

Signals go from left to right, supplies up and the ground down, and supplies are signs, not wires, but for a regulator's: it stands between its input and its output,
with its capacitors and plugs on the wire. A crystal lies between its capacitors, and a pull-up, a button and a capacitor stand round the net they are on. A chip with many signals
has their names at its pins, and so has a net that finds no way or only a long one. `faults()` gives `{ crossings, overlaps, labelled, apart }`.

`schematic(d, { aspect: 1.8 })` is laid out for a sheet so much wider than high, to be shown as large as can be there. `schematic(d).places` has where each sign lies, as plain data; `schematic(d, { places })` draws it with those places after they were changed by hand (`hand.js`).

## The board

| | |
|---|---|
| `size` `holes` | `[w, h]`, else the smallest of a few on which all parts and tracks find room; `true` for one of 3.2 mm in each corner, or a list of `{ x, y, d }` |
| `places` | `{ J1: { at: [4, 20], turn: 90, side: 'bottom' } }`; the others are placed round them by annealing, the same for the same `seed` |
| `pour` | the net poured over both sides, the ground unless said; `null` for none |
| `wide` `rules` | nets with wide tracks besides the supplies; `RULES` has what is kept: 0.25 mm tracks, 0.2 mm apart |

Every net is laid as tracks, the ground too, so that nothing leans on the pour alone. `check()` measures the finished copper against the rules, and `proof()`
finds what hangs together from what touches, not from the router's names, and compares that with the design. `proveFiles(b, b.files())` does the same from the Gerber and drill files read back.
`write` refuses a board that is not right unless told `force`.

Each decoupling capacitor is drawn to the supply pin it serves; `loops` has how far its current goes round, and `check()` doubts one of more than 15 mm.
Names are printed clear of pads, holes, parts and each other; `words(0).missed` has those without room.

```js
bro.cad.write('supply.step', solid(b));             // the board and its parts as a bro.cad assembly, z up
stage(canvas.getContext('scene'), b, { from: [-60, 40] });       // shown, with lights and a camera
enclosure(b.thing());                               // a case for it, by lib/enclosure
```

In the round the parts are plain bodies of their cases' sizes, not the makers' models.

- Parts are turned by quarters. Pads finer than 0.65 mm apart want smaller rules: `{ grid: 0.1, clear: 0.15, track: 0.15 }`.
- The pour is written as strokes of a round brush side by side. Vias are covered by the mask.
- Not looked at: impedance and inductance, how warm a track gets, return paths, and how close a crystal came to its chip.

## The program beside the board

```js
import { assemble, firmware, i2c, probe, rig, serial, wiring } from '/lib/circuit/firmware/index.js';

wiring(d).describe();                               // PB0  light: led; lights D1 when high ...
const f = firmware(d, { baud: 9600, uses: { fan: 'pwm' } });
f.write('out/avr');                                 // board.h, board.c, main.c, Makefile
const { hex, says } = f.build('out/avr');           // by avr-gcc, where there is one

const pc = serial({ listen: 'tx', talk: 'rx' }), warm = i2c({ sda: 'sda', scl: 'scl', address: 0x48, registers: [0x19, 0x80] }), at = probe('light');
const r = rig(d, { program: hex, peers: [pc, warm, at] });
r.run(1.5);  r.press('SW2').run(0.05);
r.high('light');  r.part('D1').amps;  pc.text;  warm.log;  at.measure().hertz;
r.check().problems;                                 // pins that give too much, a program that ran away; .notes: what is not simulated
```

- `wiring` finds what each pin is for from what hangs on it: LEDs, transistors, buttons, voltages to measure, the serial line, the two-wire bus and SPI. `uses` says it where the design does not.
- The C has names from the nets: `light_on()`, `button_down()`, `level_millivolts()`, `fan_set(128)`, and `millis()`, `uart_text()`, `i2c_read()`. Pins that nothing holds get their pull-ups.
- C and simulation are for the ATmega328P and the ATtiny85; `CHIPS` has what their pins can do. The C for the ATtiny85 does the two-wire bus by the pins themselves. `assemble(text, { chip })` is a small assembler for where there is no compiler.
- `rig` runs a compiled program in the chip with the circuit calculated round it, brought to the very cycle at which a pin is switched, read or measured. Its pins are resistances: 30 Ω up, 25 Ω down, 35 kΩ for a pull-up.
  Simulated are the instructions with their cycles, ports, timers, pin interrupts, the converter, the watchdog, the EEPROM, and as masters the serial line, SPI, the two-wire bus and USI. The buses work by the voltages of their nets, so a missing pull-up shows.
  Where there are several microcontrollers on a board, `ref` says which one runs; the others stand still.
- Not simulated: SPI, USI and the two-wire bus as slaves, `CLKPR`, and timers clocked from a pin, which are noted when a program uses them; and input capture and the comparator, which are not. The chip takes a constant current, and a crystal always swings.
- A pin's current is averaged over 10 µs before it is held against 20 and 40 mA: loading a small capacitance is no fault.

These parts do what they do in the design, by the bits at their pins; `r.peer('U2')` is the one called U2. Elsewhere they are made as peers, with the nets they are on.

| part | peer | |
|---|---|---|
| `DS18B20` | `thermometer({ line })` | `.celsius` to set, also as a function of the time; `.log`. The conversion takes its 750 ms |
| `OLED-128x64` | `display({ sda, scl })`, or `{ sck, mosi, dc, cs }` | an SSD1306: `.screen.picture`, `.text`, `.rows`, `.lit(x, y)`. It stays dark without its charge pump, and says what was never cleared |
| `74HC595` | `register({ data, clock, latch, outputs })` | `.value`; its outputs drive their nets |
| `servo` | `servo({ signal, power })` | `.angle`, `.width`, `.period`; it takes 0.25 A from `power` while it moves |
| | `spi({ sck, mosi, miso, cs, answer })`, `i2c`, `serial`, `probe` | a device made to measure, a terminal, and the edges of a net |

A whole picture on the two-wire bus is some 20,000 edges, each of them calculated; draw a part of it to prove a program.

- Register addresses, fuses and what the peripherals do are from memory of the data sheet.

## Files

`units`, `parts`, `design`, `checks`: the circuit. `models`, `bench`, `measure`: the bench. `symbols`, `signs`, `cells`, `schematic`, `hand`, `wires`, `shapes`: the schematic and
pictures. `footprints`, `place`, `route`, `copper`, `print`, `board`, `fab`: the board. `extract`: its resistances. `solid`: the board in the round.
`firmware/`: `wiring` and `source` read the wires and write the C; `avr` is the core, `chip`, `timers`, `serial328` and `spi` what is round it,
`mega328` and `tiny85` the chips and `chips` the table of them; `asm` is the assembler, `live` the circuit carried on in time, `rig` the two together, `peers` and `real` what is plugged in.
`examples/circuits.js` has a supply, a speech filter, a board with an ATmega328P and a headphone amplifier.
Tests: `bash scripts/validate.sh --tests lib/circuit`.
