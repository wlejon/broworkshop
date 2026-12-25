// The schematic that draws itself, and the board: placed, laid, proved against the design, and read back from its files.
//
// Run: bash scripts/validate.sh --tests lib/circuit
import { check, done, eq, near, shot, test, throws } from '/lib/kit/test.js';
import { board, design, gap, proveFiles, prove, readGerber, schematic } from '/lib/circuit/index.js';
import { onBoard } from '/lib/circuit/place.js';
import { EXAMPLES, make } from '/lib/circuit/examples/circuits.js';

const made = {};
const example = (name) => made[name] || (made[name] = make(name));
const show = (picture, name) => { document.body.innerHTML = `<div style="background:#fff;padding:8px">${picture.svg()}</div>`; shot(name); };

// Whether the pins that are said to be on a wire hang together, from the lines of the drawing alone.
function joined(s, link) {
    const net = link, runs = s.wires.lines.get(link) || [], pieces = runs.map(([a, b]) => ({ layers: [0], net: null, a, b, r: 0.01 }));
    const pins = s.signs.flatMap((g) => g.sign.pins.filter((p) => g.link(p.n) === link).map((p) => ({ layers: [0], net, name: `${g.name}.${p.n}`, a: [g.x + p.x, g.y + p.y], b: [g.x + p.x, g.y + p.y], r: 0.01 })));
    return prove(pins, [...pins, ...pieces]).ok;
}

test('schematics: every net is joined or named, and no word lies on a wire', () => {
    for (const name of Object.keys(EXAMPLES)) {
        const s = example(name).schematic, f = s.faults(), links = new Set(s.signs.flatMap((g) => g.sign.pins.map((p) => g.link(p.n)).filter(Boolean)));
        show(s.picture, `circuit-schematic-${name}`);
        console.log(`    ${name}: ${JSON.stringify(f)}`);
        for (const link of links) check(joined(s, link), `${name}: ${link} is joined on the drawing`);
        eq(f.apart, [], `${name}: pieces of a net without its name`);
        eq(f.overlaps, [], `${name}: words and signs`);
        check(f.crossings <= { supply: 0, filter: 1, micro: 2, amplifier: 8 }[name], `${name}: ${f.crossings} wires cross`);
        eq(s.signs.every((g) => Number.isInteger(g.x) && Number.isInteger(g.y)), true, 'on the grid');
    }
});

test('schematics: signal to the right, supplies up, grounds down', () => {
    const s = example('filter').schematic, x = (ref) => s.signs.find((g) => g.part.ref === ref).x;
    check(x('J1') < x('R2') && x('R2') < x('R3') && x('R3') < x('U1') && x('U1') < x('R4') && x('R4') < x('J2'), 'in the order of the signal');
    for (const g of s.signs) for (const p of g.sign.pins) { const net = g.nets.get(p.n); if (g.flat && g.upright && net === 'GND' && ![...g.nets.values()].includes('VEE')) eq(p.way, [0, 1], `${g.name} stands on the ground`); }
    const svg = s.picture.svg();
    check(svg.startsWith('<svg') && /Speech filter/.test(svg) && !/NaN|undefined/.test(svg), 'the file');
});

test('schematics: the usual pictures', () => {
    const p = example('supply').schematic, at = (s, ref) => s.signs.find((g) => g.part.ref === ref), order = ['J1', 'C1', 'U1', 'C2', 'C3', 'R1', 'J2'].map((r) => at(p, r).x);
    eq(order, [...order].sort((a, b) => a - b), 'the supply from its input to its output');
    check(at(p, 'D1').x === at(p, 'R1').x && at(p, 'D1').y > at(p, 'R1').y, 'the light under its resistor');
    check(p.wires.lines.get('VIN @U1').length && p.wires.lines.get('3V3 @U1').length, 'joined by wires');
    const m = example('micro').schematic, [y, a, b] = ['Y1', 'C6', 'C7'].map((r) => at(m, r));
    check(a.x < y.x && y.x < b.x && a.y === b.y && a.y > y.y, 'a crystal between its capacitors');
    check(at(m, 'R1').y < at(m, 'SW1').y && Math.abs(at(m, 'R1').x - at(m, 'SW1').x) <= 1, 'the reset: its resistor above its button');
});

test('the gap between pieces of copper', () => {
    const dot = (x, y, r) => ({ layers: [0], a: [x, y], b: [x, y], r }), box = (...b) => ({ layers: [0], box: b });
    near(gap(dot(0, 0, 1), dot(3, 4, 1)), 3, 1e-12);
    near(gap(box(0, 0, 1, 1), box(4, 5, 6, 6)), 5, 1e-12);
    near(gap(box(0, 0, 2, 2), dot(5, 1, 1)), 2, 1e-12);
    check(gap({ layers: [0], a: [-1, 1], b: [3, 1], r: 0.1 }, box(0, 0, 2, 2)) < 0, 'a line through a box');
    near(gap({ layers: [0], a: [0, 0], b: [4, 4], r: 0.5 }, { layers: [0], a: [0, 4], b: [4, 0], r: 0.5 }), -1, 1e-12, 'lines that cross');
});

test('turning and turning over', () => {
    for (const [turn, want] of [[0, [11, 22]], [90, [8, 21]], [180, [9, 18]], [270, [12, 19]]]) eq(onBoard({ x: 10, y: 20, turn }, 1, 2), want, `${turn} degrees`);
    eq(onBoard({ x: 10, y: 20, turn: 0, side: 'bottom' }, 1, 2), [9, 22]);
});

for (const name of Object.keys(EXAMPLES)) test(`the board of '${name}'`, () => {
    const b = example(name).board, c = b.check();
    show(b.picture, `circuit-board-${name}`);
    console.log(`    ${name}: ${JSON.stringify(b.facts)}; ${b.loops.map((l) => `${l.cap} ${l.loop.toFixed(1)} mm to ${l.chip} pin ${l.pin}`).join(', ')}`);
    eq(c.problems, []);
    const { words, missed } = b.words(0), meets = (p, q) => p[0] < q[2] && q[0] < p[2] && p[1] < q[3] && q[1] < p[3];
    eq([...missed, ...b.words(1).missed], [], 'every name is printed');
    check([...words, ...b.words(1).words].some((t) => t.text === b.title), 'and that of the board, on one side or the other');
    words.forEach((t, i) => {
        for (const o of words.slice(0, i)) check(!meets(t.box, o.box), `${t.text} is printed over ${o.text}`);
        for (const p of b.pads) if (p.layers.includes(0)) check(!meets(t.box, [p.x - p.w / 2, p.y - p.h / 2, p.x + p.w / 2, p.y + p.h / 2]), `${t.text} is printed over the pad ${p.name}`);
        for (const o of b.holes) check(!meets(t.box, [o.x - o.d / 2, o.y - o.d / 2, o.x + o.d / 2, o.y + o.d / 2]), `${t.text} is printed over a hole`);
    });
    check(c.proof.ok && c.proof.pads === b.pads.length, 'the copper joins what the design joins');
    check(b.proof({ poured: false }).ok, 'without the pour as well');
    const files = b.files('x'), back = proveFiles(b, files);
    eq([back.open, back.shorts], [[], []], 'and the files, read back');
});

test('the proof finds what is wrong', () => {
    const b = board(design(EXAMPLES.supply.text), { effort: 0.3 }), { pads, tracks, vias } = b.copper, cut = tracks.filter((t) => t.net !== 'led');
    eq(prove(pads, [...pads, ...cut, ...vias]).open.map((o) => o.net), ['led'], 'a net without its tracks');
    const [p, q] = [pads.find((k) => k.net === 'VIN'), pads.find((k) => k.net === 'led')], mid = (k) => (k.box ? [(k.box[0] + k.box[2]) / 2, (k.box[1] + k.box[3]) / 2] : k.a), bridge = { layers: [0], net: 'VIN', a: mid(p), b: mid(q), r: 0.1 };
    const short = prove(pads, [...pads, ...tracks, ...vias, bridge]).shorts;
    check(short.length && short.some((s) => s.nets.includes('VIN') && s.nets.includes('led')), 'a bridge, whatever net it is said to be');
});

test('places of the user stay, and rules that are broken are said', () => {
    const b = board(design('R1 1k a b\nR2 1k b a'), { size: [20, 12], places: { R1: { at: [5, 6] }, R2: { at: [5.5, 6], turn: 90 } } });
    eq([b.items[0].x, b.items[0].y, b.items[1].turn], [5, 6, 90]);
    check(/R1 and R2 are in one place/.test(b.check().problems.join(' ')), b.check().problems.join(' '));
    throws(() => b.write('tests/out/never'), /not right/);
    throws(() => board(design('R1 1k a b\nR2 1k a b'), { size: [20, 12], places: { R9: {} } }), /no part called R9/);
});

test('the same seed gives the same board', () => {
    const go = () => board(design(EXAMPLES.supply.text), { seed: 3, effort: 0.2 }).items.map((i) => [i.ref, i.x, i.y, i.turn]);
    eq(go(), go());
});

test('the files', () => {
    const b = example('supply').board, files = b.files('lamp'), top = files['lamp-F_Cu.gbr'];
    eq(Object.keys(files).length, 13);
    check(/^%TF.FileFunction,Copper,L1,Top\*%$/m.test(top) && /%TO.P,U1,2\*%/.test(top) && /%TO.N,3V3\*%/.test(top) && top.trim().endsWith('M02*'), 'Gerber X2');
    const flashes = readGerber(top, 0).filter((p) => p.pad), pads = b.pads.filter((p) => p.layers.includes(0));
    for (const p of pads) check(flashes.some((f) => Math.hypot(f.pad.x - p.x, f.pad.y - p.y) < 1e-5 && Math.abs(f.pad.w - p.w) < 1e-5), `the pad ${p.name}`);
    const drill = files['lamp-PTH.drl'];
    check(/^M48/.test(drill) && /^METRIC/m.test(drill) && /^T1C0\.300$/m.test(drill) === b.vias.length > 0, 'drills');
    eq((files['lamp-NPTH.drl'].match(/^X/mg) || []).length, 4, 'four holes to mount it');
    eq(files['lamp-places.csv'].trim().split('\n').length, 9);
    check(/C2,1,22u/.test(files['lamp-parts.csv']), files['lamp-parts.csv']);
    const t = b.thing();
    eq(t.size, [...b.size, 1.6]);
    eq(t.holes.at.length, 4);
});

done('lib/circuit board');
