// A schematic with its signs put where somebody wants them, and the parts for light and for a USB plug.
//
// Run: bash scripts/validate.sh --tests lib/circuit
import { check, done, eq, test } from '/lib/kit/test.js';
import { bench, design, examine, schematic } from '/lib/circuit/index.js';
import { EXAMPLES } from '/lib/circuit/examples/circuits.js';

const ends = (s) => [...s.wires.lines].filter(([, l]) => l.length).map(([n]) => n).sort();
const sign = (s, name) => s.signs.find((o) => o.name === name);

test('the places of a drawing draw it again, wires, names and flags', () => {
    for (const name of Object.keys(EXAMPLES)) {
        const d = design(EXAMPLES[name].text), a = schematic(d), b = schematic(d, { places: JSON.parse(JSON.stringify(a.places)) });
        eq(b.signs.map((s) => [s.name, s.x, s.y]).sort(), a.signs.map((s) => [s.name, s.x, s.y]).sort(), name); eq(ends(b), ends(a), name); eq(b.places, a.places, name);
        check(b.picture.svg().length > 1000, name);
    }
});

test('a sign that is moved and turned takes its wires with it', () => {
    const d = design(EXAMPLES.filter.text), p = schematic(d).places, { x, y } = p.signs.R2;
    Object.assign(p.signs.R2, { x: x + 1, y: y - 12, turn: 2 });
    const s = schematic(d, { places: p }), r = sign(s, 'R2');
    eq([r.x, r.y, r.sign.quarters], [x + 1, y - 12, 2]); check(r.link('1') && s.wires.lines.get(r.link('1')).length, 'its wire'); eq(s.places.signs.R2.links, p.signs.R2.links);
});

test('a part that comes later is wired where it is put, and else stands below', () => {
    const d = design('supply VCC 5V\nR1 1k VCC a\nD1 LED-red a GND'), p = schematic(d).places;
    d.add('R2', '1k', ['a', 'b']).add('C1', '100n', ['b', 'GND']);
    p.signs.R2 = { x: p.signs.D1.x + 12, y: p.signs.D1.y };
    const s = schematic(d, { places: p }), c = sign(s, 'C1');
    check(s.wires.lines.get('b').length > 0, 'R2 and C1 have a wire'); check(c.y > sign(s, 'D1').y, 'C1 stands below'); check(sign(s, 'R1').link('2') === sign(s, 'R2').link('1') || s.named.includes('a'), 'R2 is on the wire of R1');
    // Two in one place have no way for wires, which is no error.
    p.signs.R2 = { ...p.signs.D1 };
    check(schematic(d, { places: p }).signs.length >= 4, 'drawn all the same');
});

test('laid out for a wide sheet it is shown no smaller, and nothing lies on another', () => {
    for (const name of Object.keys(EXAMPLES)) {
        const d = design(EXAMPLES[name].text), size = (s) => Math.max(s.picture.width / 2, s.picture.height), a = schematic(d), b = schematic(d, { aspect: 2 });
        check(size(b) <= size(a) * 1.05, `${name}: ${size(b)}, and ${size(a)} without`); check(b.faults().overlaps.length <= a.faults().overlaps.length, `${name}: ${JSON.stringify(b.faults().overlaps)}`); eq(b.signs.length >= d.parts.size, true, name);
    }
});

test('a supply from outside needs no second part on its net', () => { eq(examine(design('supply VCC 5V\nR1 1k VCC a\nD1 LED-red a GND')).problems, []); });

test('a resistor for light and a USB plug', () => {
    const d = design('supply VCC 5V\nJ1 USB-5V VCC GND\nLDR1 10k VCC light\nR1 10k light GND');
    eq(design(d.toText()).toText(), d.toText()); eq(d.part('LDR1').def.name, 'LDR'); eq(examine(d).problems, []);
    check(Math.abs(bench(d).op().v('light') - 2.5) < 1e-6, 'a divider'); check(schematic(d).picture.svg().length > 500, 'drawn');
});

done('lib/circuit by hand');
