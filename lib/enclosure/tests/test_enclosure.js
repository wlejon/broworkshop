// Cases for boards: what they hold, their openings, their lids, and faults that are to be found.
//
// Run: bash scripts/validate.sh --tests lib/enclosure
import { check, done, eq, near, test, throws } from '/lib/kit/test.js';
import { BOARDS, boardNamed, enclosure, words } from '/lib/enclosure/index.js';
import { CASES } from '/lib/enclosure/examples/cases.js';

const { cad } = bro;
const plain = { name: 'board', size: [40, 30, 1.6], holes: { diameter: 3.2, screw: 'M3', at: [[3, 3], [37, 27]] } };
const whole = (s, what) => { const c = s.check(); check(c.closed && c.lumps === 1, `${what}: ${c.problems.join('; ')}`); };

test('boards by their names', () => {
    eq(boardNamed('pi 5').board, 'Raspberry Pi 5');
    eq(boardNamed('uno').board, 'Arduino Uno');
    throws(() => boardNamed('pi'), /may be Raspberry Pi 4 or/);
    throws(() => boardNamed('Beagle'), /or give its size/);
    check(Object.values(BOARDS).every((b) => b.memory), 'all say that they are from memory');
});

test('words are outlines of one width', () => {
    const w = words('Box 08', { size: 10 }), s = cad.extrude(w.outline, 1), { size } = s.bounds;
    near(size[1], 10, 0.05);
    near(size[0], w.width, 0.1);
    near(w.stroke, 1.5, 0.02);
    check(s.check().closed, 'closed');
    eq(s.lumps().length, 5, 'a letter each');
    const l = cad.extrude(words('L', { size: 10 }).outline, 1);
    check(l.volume > 10 && l.volume < 25, `an L of ${l.volume} mm3`);
    for (const c of 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789') check(cad.extrude(words(c).outline, 1).lumps().length === 1, `'${c}' is in one piece`);
    throws(() => words('π'), /no letter/);
});

test('a plain board between screws', () => {
    const e = enclosure(plain), { size } = e;
    // The gap of 1 and the wall of 2 at least; posts in the corners make it larger.
    check(size[0] >= 46 - 1e-9 && size[1] >= 36 - 1e-9, size.join(' × '));
    whole(e.base, 'base');
    whole(e.lid, 'lid');
    eq(e.problems, []);
    eq(e.hardware.map((h) => h.count), [2, 4]);
    // The board lies on its standoffs, touching them.
    near(e.solids[0].distance(e.base).distance, 0, 1e-3);
    near(e.solids[0].bounds.min[2], 5, 1e-9, 'the floor and 3 mm');
    check(e.lid.interference(e.base).volume < 1e-3, 'the lid lies on it');
});

test('an opening is as large as the plug needs', () => {
    const at = (wall) => enclosure({ ...plain, ports: [{ name: 'usb', plug: 'usb-c', side: 'front', at: 20, out: 1.3, deep: 7 }] }, { wall }).openings[0], thin = at(0.8), thick = at(3);
    near(thin.w, thin.ports[0].buried > 1 ? 13.3 : 9.8, 1e-9);
    near(thick.w, 13.3, 1e-9, "the plug's grip goes in");
    eq(thick.peak, 0, 'a bridge spans it');
    const wide = enclosure({ ...plain, ports: [{ name: 'slot', side: 'front', at: 20, size: [26, 5], z: 4 }] });
    near(wide.openings[0].peak, 3.4, 1e-9, 'a wider one has a roof');
    eq(wide.checks.print, []);
    const e = enclosure({ ...plain, ports: [{ name: 'usb', plug: 'usb-c', side: 'front', at: 20, out: 1.3, deep: 7 }] });
    eq(e.checks.plugs, []);
    // One can see the mouth from outside.
    const o = e.openings[0], y = e.plan.outer.lo[1] + 1;
    check(!e.base.contains([o.u, y, o.z]) && e.base.contains([o.u + o.w / 2 + 3, y, o.z]), 'open there, and closed beside it');
});

test('a turned board has its ports at another side', () => {
    const ports = [{ name: 'usb', plug: 'micro-usb', side: 'left', at: 15, out: 1, deep: 5 }];
    eq([0, 90, 180, 270].map((turn) => enclosure({ ...plain, ports, turn }).openings[0].side), ['left', 'front', 'right', 'back']);
    eq(enclosure({ ...plain, ports, turn: 90 }).problems, []);
});

test('faults are found and said', () => {
    const far = enclosure([{ ...plain, at: [0, 0], ports: [{ name: 'usb', plug: 'usb-c', side: 'right', at: 15, out: 1.3, deep: 7 }] }, { name: 'battery', size: [20, 30, 10], at: [46, 0] }]);
    check(far.checks.plugs.some((s) => /'battery' is in the way of the plug for 'usb'/.test(s)), far.problems.join('\n'));
    const twice = enclosure([{ ...plain, at: [0, 0] }, { name: 'battery', size: [20, 30, 10], at: [30, 0] }]);
    check(twice.checks.fit.some((s) => /are in one place/.test(s)), twice.problems.join('\n'));
    // Something that hangs over the board cannot be there before it.
    const under = { name: 'buzzer', size: [20, 10, 2], at: [10, 10], hold: 'none' };
    eq(enclosure([{ ...plain, at: [0, 0] }, under]).checks.assembly, [], 'below the board it goes in first');
    check(enclosure([{ ...plain, at: [0, 0], blocks: [['foot', 12, 12, 5, 5, 2]] }, { ...under, lift: 5 }]).checks.fit.length > 0, 'in the board it does not fit');
    check(enclosure(plain, { text: { text: 'tiny words', size: 3 } }).checks.words.some((s) => /less than two beads/.test(s)), 'thin strokes');
    throws(() => enclosure(plain, { lid: 'glue' }), /held by screws, snaps, slide/);
});

test('split pegs instead of screws', () => {
    const e = enclosure({ ...plain, hold: 'snaps', lift: 5 }, { plastic: 'PETG' });
    whole(e.base, 'base');
    eq(e.checks.fit.concat(e.checks.assembly), []);
    // Its heads are over the board.
    const b = e.solids[0].bounds, h = plain.holes.at[0], head = [b.min[0] + h[0] + 1.65, b.min[1] + h[1], b.max[2] + 0.6];
    check(e.base.contains(head), 'a head reaches past the hole');
});

test('snaps: the lid goes on and stays on', () => {
    const e = enclosure(plain, { lid: 'snaps' });
    whole(e.lid, 'lid');
    eq(e.checks.fit.concat(e.checks.assembly), []);
    // Lifted a little, its hooks are held by the wall.
    check(e.lid.move(0, 0, 0.8).interference(e.base).volume > 0.5, 'held');
});

test('a lid that slides', () => {
    const e = enclosure(plain, { lid: 'slide' });
    whole(e.base, 'base');
    whole(e.lid, 'lid');
    eq(e.checks.fit.concat(e.checks.assembly), []);
    check(e.lid.move(0, 0, 0.8).interference(e.base).volume > 1, 'it does not lift off');
    check(e.lid.move(-0.8, 0, 0).interference(e.base).volume > 1, 'and stops at the left');
});

test('the examples', () => {
    for (const [name, make] of Object.entries(CASES)) {
        const e = make();
        whole(e.base, `${name}: base`);
        whole(e.lid, `${name}: lid`);
        eq(e.checks.fit, [], name);
        eq(e.checks.plugs, [], name);
        eq(e.checks.assembly, [], name);
        eq(e.checks.print, [], name);
    }
});

test('plates, picture and report', () => {
    const e = CASES.pi(), plates = e.plates(), { size } = bro.cad.union(...Object.values(plates[0])).bounds;
    check(size[0] <= 220 && size[1] <= 220, 'on the bed');
    for (const p of plates) for (const s of Object.values(p)) near(s.bounds.min[2], 0, 1e-6, 'on z = 0');
    check(cad.encode(plates[0], '3mf').length > 1000, '3MF');
    const parts = e.apart(), z = (n) => parts.find((p) => p.name === n).solid.bounds;
    check(z('Raspberry Pi 4').min[2] >= z('base').max[2] && z('lid').min[2] >= z('Raspberry Pi 4').max[2], 'one over the other');
    check(/<svg/.test(e.exploded().svg()), 'the picture');
    const said = e.describe();
    for (const r of [/from memory/, /4 M3 × \d+ screw/, /network \(right/, /1\. Put 'Raspberry Pi 4'/, /warmer/]) check(r.test(said), `${r} in\n${said}`);
});

done('lib/enclosure');
