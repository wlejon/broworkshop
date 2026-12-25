// The resistance of a board's own copper, an amplifier calculated with it, and the board in the round.
//
// Run: bash scripts/validate.sh --tests lib/circuit
import { check, done, eq, near, shot, test } from '/lib/kit/test.js';
import { bench, board, design, resistances, solid, stage } from '/lib/circuit/index.js';
import { enclosure } from '/lib/enclosure/index.js';
import { EXAMPLES, listen, make } from '/lib/circuit/examples/circuits.js';

const SHEET = 1.72e-8 / 35e-6, part = (a, b, share, what) => near(a, b, Math.abs(b) * share, what);
const pad = (name, x, y, layers = [0]) => ({ name, net: 'a', x, y, w: 1, h: 1, shape: 'round', drill: 0, layers });
const track = (a, b, width, layer = 0) => ({ net: 'a', layer, a, b, width });
const laid = (pads, tracks, vias = []) => ({ pads, tracks, vias, pours: [], thick: 1.6, rules: { drill: 0.3, via: 0.6 } });

let amp;
const amplifier = () => amp || (amp = make('amplifier'));

test('a track is its length by its width', () => {
    const cu = resistances(laid([pad('J1.1', 0, 0), pad('J2.1', 20, 0)], [track([0, 0], [20, 0], 0.25)]));
    part(cu.between('a', 'J1.1', 'J2.1'), SHEET * 80, 1e-6);
});

test('tracks that part, that go round, and a via', () => {
    // A branch in the middle of a straight track.
    const tee = resistances(laid([pad('A.1', 0, 0), pad('B.1', 20, 0), pad('C.1', 10, 10)], [track([0, 0], [20, 0], 0.5), track([10, 0], [10, 10], 0.25)]));
    part(tee.between('a', 'A.1', 'C.1'), SHEET * (20 + 40), 1e-6);
    part(tee.between('a', 'A.1', 'B.1'), SHEET * 40, 1e-6, 'the branch takes nothing');
    // Two ways of 40 and of 120 squares side by side.
    const ring = resistances(laid([pad('A.1', 0, 0), pad('B.1', 10, 0)], [track([0, 0], [10, 0], 0.25), track([0, 0], [0, 10], 0.25), track([0, 10], [10, 10], 0.25), track([10, 10], [10, 0], 0.25)]));
    part(ring.between('a', 'A.1', 'B.1'), SHEET * 30, 1e-6);
    const down = resistances(laid([pad('A.1', 0, 0), pad('B.1', 10, 0, [1])], [track([0, 0], [5, 0], 0.25), track([5, 0], [10, 0], 0.25, 1)], [{ net: 'a', x: 5, y: 0 }]));
    part(down.between('a', 'A.1', 'B.1'), SHEET * 40 + 1.72e-8 * 1.6e-3 / (Math.PI * 0.3e-3 * 25e-6), 1e-6);
    eq(resistances(laid([pad('A.1', 0, 0), pad('B.1', 10, 0)], [])).between('a', 'A.1', 'B.1'), Infinity, 'without a way');
});

test('the drop along a supply track is that of its copper', () => {
    const d = design('supply V 5V\nJ1 header-2 V GND\nR1 10 V GND fp=1206 W=5'), b = board(d, { size: [40, 15], pour: null, places: { J1: { at: [5, 7], turn: 0 }, R1: { at: [33, 7], turn: 0 } } }), cu = resistances(b);
    const r = bench(d, { copper: cu }).op(), out = cu.between('V', 'J1.1', 'R1.1'), back = cu.between('GND', 'J1.2', 'R1.2');
    check(out > 0.01 && out < 0.1, `${out} ohms`);
    part(r.part('R1').volts, 5 * 10 / (10 + out + back), 1e-5);
    near(r.v('V'), 5, 1e-9, 'the net is measured at its plug');
});

test('the amplifier as drawn', () => {
    const a = listen(amplifier().design);
    console.log(`    drawn: ${JSON.stringify(a)}`);
    part(a.gain, 4.9, 0.01, 'gain');
    part(a.power, (0.3 * 4.9) ** 2 / 2 / 32, 0.03, 'power');
    check(a.thd < 0.01, `distortion ${a.thd}`);
});

test('the amplifier as laid out', () => {
    const { design: d, board: b } = amplifier(), drawn = listen(d), poured = listen(d, resistances(b)), bare = listen(d, resistances(b, { poured: false }));
    console.log(`    poured: ${JSON.stringify(poured)}\n    ground by tracks alone: ${JSON.stringify(bare)}`);
    for (const a of [poured, bare]) { part(a.gain, drawn.gain, 0.03, 'gain'); check(a.thd < 0.02, `distortion ${a.thd}`); }
    // What one channel draws through the ground they share is heard in the other, and less where that is a plane.
    check(drawn.crosstalk < -90 && poured.crosstalk > drawn.crosstalk, `drawn ${drawn.crosstalk} dB, laid out ${poured.crosstalk} dB`);
    check(poured.crosstalk < bare.crosstalk && poured.crosstalk < -50, `poured ${poured.crosstalk} dB, tracks ${bare.crosstalk} dB`);
});

test('the board in the round', () => {
    const { board: b } = amplifier(), a = solid(b), plate = a.solid('board'), { size } = plate.bounds;
    near(size[0], b.size[0], 1e-6); near(size[1], b.size[1], 1e-6); near(size[2], b.thick, 1e-6);
    const drilled = b.pads.filter((p) => p.drill).reduce((s, p) => s + Math.PI * p.drill ** 2 / 4, 0) + b.holes.reduce((s, o) => s + Math.PI * o.d ** 2 / 4, 0);
    part(plate.volume, (b.size[0] * b.size[1] - drilled) * b.thick, 1e-3, 'without its holes');
    for (const i of b.items) check(a.parts.includes(i.ref), `${i.ref} stands on it`);
    // Each part is over its own pads.
    for (const i of b.items) { const s = a.solid(i.ref).bounds, mine = b.pads.filter((p) => p.ref === i.ref), x = mine.reduce((n, p) => n + p.x, 0) / mine.length, y = mine.reduce((n, p) => n + p.y, 0) / mine.length; check(x > s.min[0] - 0.6 && x < s.max[0] + 0.6 && y > s.min[1] - 0.6 && y < s.max[1] + 0.6, `${i.ref} is over its pads`); }
    check(String(bro.cad.encode(a, 'step')).startsWith('ISO-10303-21'), 'as STEP');
});

for (const name of ['amplifier', 'micro']) test(`a view of '${name}'`, () => {
    const b = name === 'amplifier' ? amplifier().board : make(name).board;
    document.body.innerHTML = '<canvas id="view" width="1200" height="800" style="width:1200px;height:800px"></canvas>';
    stage(document.getElementById('view').getContext('scene'), b);
    perf.settle();
    shot(`circuit-solid-${name}`);
});

test('a case for a board', () => {
    eq(enclosure(make('supply').board.thing()).problems, []);
});

done('lib/circuit copper');
