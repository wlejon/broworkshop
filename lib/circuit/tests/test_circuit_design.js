// Values, the text of a circuit, circuits within it, and the faults that are found in one.
//
// Run: bash scripts/validate.sh --tests lib/circuit
import { check as want, done, eq, near, test, throws } from '/lib/kit/test.js';
import { addPart, check, design, divider, examine, isSold, mark, nearest, partNamed, partNames, partsList, show, value, values } from '/lib/circuit/index.js';
import { footprint } from '/lib/circuit/footprints.js';
import { symbol } from '/lib/circuit/symbols.js';
import { EXAMPLES } from '/lib/circuit/examples/circuits.js';

const said = (d, options) => check(d, options).problems.join(' | ');
const kinds = (d) => check(d).faults.map((f) => f.kind);

test('values as they are written', () => {
    for (const [text, v] of [['4k7', 4700], ['4.7k', 4700], ['100n', 1e-7], ['100nF', 1e-7], ['2R2', 2.2], ['0R', 0], ['10', 10], ['1M', 1e6], ['1m', 1e-3], ['1u5', 1.5e-6], ['3V3', 3.3], ['5V', 5], ['-9V', -9], ['16 MHz', 16e6], ['1e-6', 1e-6], ['10 k\u03a9', 1e4]]) near(value(text), v, Math.abs(v) * 1e-12, text);
    for (const text of ['', 'k', '4k7k', 'abc', '4.7k5', '3V3V']) want(Number.isNaN(value(text)), `'${text}' is no value`);
    eq([mark(4700, '\u03a9'), mark(330, '\u03a9'), mark(2.2, '\u03a9'), mark(1e-7, 'F'), mark(4.7e-6, 'F'), mark(1e6, '\u03a9')], ['4k7', '330R', '2R2', '100n', '4u7', '1M']);
    eq(show(0.01234, 'A'), '12.3 mA');
});

test('values that are sold, and dividers', () => {
    eq([nearest(5000, 'E24'), nearest(5000, 'E12'), nearest(5000, 'E12', 'up'), nearest(0.98, 'E6')], [5100, 4700, 5600, 1]);
    eq(values('E6', 10, 100), [10, 15, 22, 33, 47, 68, 100]);
    want(isSold(4990, 'E96') && !isSold(4990, 'E24'), 'E96');
    const d = divider({ from: 5, to: 1.8, total: 20e3 });
    near(5 * d.lower / (d.upper + d.lower), d.gives, 1e-12);
    want(Math.abs(d.error) < 0.01, `1.8 V to a hundredth: ${d.gives}`);
});

test('every part of the table can be drawn and has a case with all its pins', () => {
    for (const name of [...partNames(), 'header-6', 'header-2x3', 'screw-3', 'zener-5V1']) {
        const def = partNamed(name), pins = def.pins.map((p) => p.n);
        eq(new Set(pins).size, pins.length, `${name} has each pin once`);
        if (def.fp) { const pads = new Set(footprint(def.fp).pads.map((p) => p.n)); for (const p of pins) want(pads.has(p), `${name}: ${def.fp} has a pad ${p}`); }
        const drawn = def.units.flatMap((u) => symbol(u.shape, u.pins, { def, label: name }).pins);
        eq(drawn.map((p) => p.n).sort(), [...pins].sort(), `${name}: all pins are drawn`);
        for (const p of drawn) want(Number.isInteger(p.x) && Number.isInteger(p.y), `${name}: pin ${p.n} is on the grid`);
    }
});

test('a circuit from text and by calls is the same', () => {
    const a = design(EXAMPLES.supply.text), b = design();
    b.title = '3.3 V supply';
    b.supply('VIN', '5V').add('J1', 'screw-2', ['VIN', 'GND']).add('C1', '10u', ['VIN', 'GND'], { fp: '0805', V: 16 }).add('U1', 'AMS1117-3.3', { IN: 'VIN', OUT: '3V3', GND: 'GND' });
    b.add('C2', 22e-6, ['3V3', 'GND'], { fp: '1206', V: 10 }).add('C3', '100n', ['3V3', 'GND']).add('R1', 330, ['3V3', 'led']).add('D1', 'LED-green', ['led', 'GND']).add('J2', 'header-2', ['3V3', 'GND']);
    eq(a.toText(), b.toText());
    eq(design(a.toText()).toText(), a.toText(), 'and read again');
    eq(a.part('D1').net('A'), 'led', 'anode first');
    eq(a.volts().get('3V3'), 3.3, 'what a regulator gives is known');
    const list = partsList(a);
    eq(list.length, 8);
    eq(list.reduce((n, r) => n + r.count, 0), 8);
});

test('circuits within a circuit', () => {
    const d = design(`
sub lowpass in out
  R1 1k in mid
  R2 1k mid out
  C1 100n out GND
end
X1 lowpass a b
X2 lowpass in=b out=c`);
    eq([...d.parts.keys()], ['X1_R1', 'X1_R2', 'X1_C1', 'X2_R1', 'X2_R2', 'X2_C1']);
    eq(d.part('X1_R1').net('1'), 'a');
    eq(d.part('X1_R1').net('2'), 'X1.mid', 'its own net');
    eq(d.part('X2_R2').net('2'), 'c');
    eq(d.part('X2_C1').net('2'), 'GND', 'the ground is one');
});

test('faults in the text name the line', () => {
    throws(() => design('R1 4k7 a b\nR1 1k b c'), /Line 2.*two parts called R1/);
    throws(() => design('U1 LM385 a b'), /LM358/);
    throws(() => design('R1 abc a b'), /neither a value nor a part/);
    throws(() => design('U1 NE555 FOO=a'), /no pin 'FOO'/);
    throws(() => design('R1 1k a b c'), /2 pins/);
    throws(() => design('sub f in out\nR1 1k in out\nR1 1k in out\nend'), /Line 3/);
    throws(() => design('sub f in\nR1 1k in GND'), /no end/);
});

test('the examples are sound', () => {
    for (const [name, e] of Object.entries(EXAMPLES)) { const c = examine(design(e.text), e.bench); eq(c.problems, [], name); want(c.rest, `${name}: ${c.notes.join('; ')}`); }
});

test('what is wrong is said, with what to do', () => {
    want(/D1 has nothing that limits its current.*resistor in series/.test(said(design('supply V 5V\nD1 LED-red V x\nSW1 button x GND'))), 'an LED without a resistor');
    want(!/limits/.test(said(design('supply V 5V\nR1 1k V x\nD1 LED-red x y\nD2 LED-red y GND'))), 'two in series share one');
    want(/conducts straight/.test(said(design('supply V 5V\nD1 LED-red V GND'))), 'an LED across the supply');
    want(/shorts 5 V/.test(said(design('supply V 5V\nR1 0R V GND'))), 'a short');
    want(/goes nowhere/.test(said(design('R1 1k GND a'))), 'a net with one end');
    want(/no ground/.test(said(design('R1 1k a b\nR2 1k a b'))), 'no ground');
    want(kinds(design('supply V 5V\nU1 74HC04 VCC=V GND=GND 1=a 2=b 3=a 4=b nc=*\nC1 100n V GND\nR1 1k a GND')).includes('driven'), 'two outputs on one net');
    want(/no capacitor/.test(said(design('supply V 5V\nU1 74HC04 VCC=V GND=GND 1=GND nc=*'))), 'no decoupling');
    want(/input/.test(said(design('supply V 5V\nU1 74HC04 VCC=V GND=GND 1=GND\nC1 100n V GND'))), 'open inputs');
    want(/works with 6 V at most/.test(said(design('supply V 12V\nU1 74HC04 VCC=V GND=GND 1=GND nc=*\nC1 100n V GND'))), 'too high a supply');
    want(/needs/.test(said(design('supply V 3.6V\nU1 AMS1117-3.3 IN=V OUT=o GND=GND\nC1 10u V GND\nC2 10u o GND'))), 'too little for the regulator');
    want(/wrong way round/.test(said(design('supply V 5V\nC1 100u GND V type=CP'))), 'polarity');
    want(/stands 10 V/.test(said(design('supply V 12V\nC1 10u V GND V=10'))), 'a capacitor over its voltage');
    want(/R1 .*turns .* to heat/.test(said(design('supply V 12V\nR1 100 V GND'))), 'a hot resistor');
    want(/differ in the size/.test(said(design('R1 1k Out GND\nR2 1k out GND\nR3 1k Out out'))), 'names');
    want(/fed by/.test(said(design('U1 74HC04 VCC=V GND=GND 1=GND nc=*\nC1 100n V GND'))), 'no supply');
});

test('ratings that only the calculation finds', () => {
    const c = examine(design('supply V 5V\nR1 47 V a\nD1 LED-red a GND'));
    want(/D1 .*through it and stands 25 mA/.test(c.problems.join(' | ')), c.problems.join(' | '));
    const hot = examine(design('supply V 12V\nC1 10u V GND\nU1 AMS1117-3.3 IN=V OUT=o GND=GND\nC2 10u o GND'), { loads: { o: 0.5 } });
    want(/U1 .*to turn to heat/.test(hot.problems.join(' | ')), hot.problems.join(' | '));
});

test('a part of your own', () => {
    addPart({ name: 'SENSOR-1', say: 'a sensor', pins: '1:VDD:s 2:SDA:b 3:SCL:i 4:GND:g', fp: 'SOIC-4', range: [1.8, 3.6], model: { load: 1e-3 } });
    const d = design('supply V 3.3V\nU1 SENSOR-1 VDD=V SDA=a SCL=b GND=GND');
    eq(d.part('U1').net('SDA'), 'a');
    throws(() => addPart({ name: 'BAD', pins: '1:VDD:z' }), /role/);
});

done('lib/circuit design');
