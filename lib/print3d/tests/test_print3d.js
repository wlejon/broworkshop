// A part for the printer: what is hard about it, which way up, its time, and the G-code.
//
// Run: bash scripts/validate.sh --tests lib/print3d
import { check, done, eq, near, test, throws } from '/lib/kit/test.js';
import { duration, examine, orient, print, setup } from '/lib/print3d/index.js';
import { timeOf } from '/lib/print3d/beads.js';

const { cad } = bro;
const table = () => cad.box(10, 10, 20, { name: 'post' }).add(cad.box(40, 40, 5, { at: [0, 0, 20], name: 'slab' }));
const boxOf = (m) => { const lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9]; for (let i = 0; i < m.positions.length; i++) { lo[i % 3] = Math.min(lo[i % 3], m.positions[i]); hi[i % 3] = Math.max(hi[i % 3], m.positions[i]); } return { lo, hi }; };

test('names stand for numbers, and numbers go before them', () => {
    const a = setup(), b = setup({ plastic: 'TPU', printer: 'fast 250' }), c = setup({ quality: 'draft', layer: 0.25, infill: 0.4 });
    eq([a.slice.layer, a.slice.width, a.slice.speed, a.slice.hot, a.slice.bedX], [0.2, 0.45, 60, 210, 220]);
    eq(b.slice.speed, 33, 'no faster than it melts');
    eq([c.slice.layer, c.slice.infill], [0.25, 0.4]);
    throws(() => setup({ plastic: 'oak' }), /PLA, PETG/);
    eq([duration(50), duration(600), duration(3 * 3600 + 720)], ['50 s', '10 min', '3 h 12 min']);
});

test('what is hard about a part is said', () => {
    const t = examine(table());
    check(t.supports && t.problems.some((p) => /'slab:bottom' hangs over by 90°/.test(p)), t.problems.join('; '));
    near(t.contact, 100, 1e-3);
    const flat = examine(cad.box(30, 30, 10));
    check(flat.ok && !flat.supports, flat.problems.join('; '));
    const wall = examine(cad.box(30, 30, 3, { name: 'plate' }).add(cad.box(0.3, 20, 10, { at: [0, 0, 3], name: 'fin' })));
    check(wall.problems.some((p) => /0.3 mm thick, less than one bead/.test(p)), wall.problems.join('; '));
    check(examine(cad.cylinder(3, 80)).problems.some((p) => /may come loose/.test(p)), 'a thin rod');
    check(examine(cad.box(300, 20, 5)).problems.some((p) => /prints 220/.test(p)), 'larger than the bed');
});

test('which way up', () => {
    const s = table(), ways = orient(s), as = ways.find((w) => w.down[2] < -0.99);
    check(ways[0].down[2] > 0.99, `on its top, not ${ways[0].down}`);
    near(ways[0].support, 0, 1e-6);
    near(ways[0].contact, 1600, 1e-3);
    near(as.hanging, 1500, 1e-3);
    near(as.support, 30000, 900, 'the room under the slab');
    near(as.contact, 100, 1e-3);
    const { bounds } = ways[0].solid;
    near(bounds.min[2], 0, 1e-9);
    near(bounds.size[2], 25, 1e-9);
    // A bar that is pulled along its length is not to stand on its end; and a face is kept clean.
    const bar = cad.box(12, 12, 14, { name: 'bar' });
    check(Math.abs(orient(bar, { strong: 'x' })[0].down[0]) < 1e-9, 'the layers lie along the pull');
    const L = cad.box(30, 20, 5, { name: 'foot' }).add(cad.box(5, 20, 30, { at: [-12.5, 0, 0], name: 'back' }));
    const side = orient(L)[0];
    near(side.support, 0, 1e-6, 'an angle needs no supports');
});

test('the time, with starting and stopping', () => {
    const o = { firstSpeed: 20, wallSpeed: 40, speed: 50, travel: 150, retract: 0, retractSpeed: 35 }, a = 1000, line = (...points) => ({ kind: 'outer', points });
    near(timeOf([[line(0, 0, 100, 0)]], o, { acceleration: a }).seconds, 0.3 + 100 / 20 + 20 / a, 1e-9);
    near(timeOf([[line(0, 0, 50, 0, 100, 0)]], o, { acceleration: a }).seconds, 0.3 + 100 / 20 + 20 / a, 1e-9, 'straight on it does not slow down');
    const leg = (2 * 20 - 5) / a + (100 - (2 * 400 - 25) / (2 * a)) / 20;
    near(timeOf([[line(0, 0, 100, 0, 100, 100)]], o, { acceleration: a, corner: 5 }).seconds, 0.3 + 2 * leg, 1e-9, 'a corner at 5 mm/s');
    near(timeOf([[line(0, 0, 0.1, 0)]], o, { acceleration: a }).seconds, 0.3 + 2 * Math.sqrt(0.1 / a), 1e-9, 'too short to get up to speed');
});

test('a cube, sliced', () => {
    const p = print(cad.box(20, 20, 20)), all = 8 * 1.24;
    eq(p.layers, 100);
    check(p.grams > 0.2 * all && p.grams < 0.8 * all, `${p.grams} g`);
    check(p.seconds >= 0.98 * p.sliced.seconds && p.seconds < 2 * p.sliced.seconds, `${p.seconds} s, and ${p.sliced.seconds} without acceleration`);
    near(p.until(99), p.seconds, 1e-9);
    check(p.until(49) > 0.3 * p.seconds && p.until(49) < 0.7 * p.seconds, 'half way up is about half the time');
    check(!p.options.supports && p.share.support === 0, 'no supports');
    check(p.gcode.startsWith(`;TIME:${Math.round(p.seconds)}\n`) && /\nG28\n/.test(p.gcode), 'a file for the printer');
    check(/^\d+ min, [\d.]+ g of PLA/.test(p.describe()), p.describe());
    near(p.cost, p.grams * 0.02, 1e-9);
    const whole = boxOf(p.mesh()), half = boxOf(p.mesh(49));
    near(whole.hi[2], 20, 1e-4);
    near(half.hi[2], 10, 1e-4);
    // The line round the part is 4 mm off it.
    check(whole.hi[0] > 13 && whole.hi[0] < 16, `${whole.hi[0]}`);
    const quick = print(cad.box(20, 20, 20), { quality: 'draft' });
    check(quick.seconds < p.seconds, 'thicker layers are quicker');
});

test('supports where they are needed, and none the best way up', () => {
    const s = table(), as = print(s), best = print(s, { down: 'best' });
    check(as.options.supports && as.share.support > 0.02, `${as.share.support}`);
    check(/supports/.test(as.describe()), as.describe());
    check(!best.options.supports && best.seconds < as.seconds, best.describe());
    near(print(s, { down: 'slab:top' }).solid.bounds.size[2], 25, 1e-9);
    check(!print(s, { supports: false }).options.supports, 'unless told');
});

test('a brim under what may come loose, and bridges', () => {
    const rod = print(cad.cylinder(3, 40)), bare = print(cad.cylinder(3, 40), { brim: false });
    check(rod.options.brim === 5 && rod.share.by.brim > 0 && !rod.share.by.skirt, 'a brim in place of the skirt');
    check(/A brim of 5 mm/.test(rod.describe()) && !/come loose/.test(rod.describe()), rod.describe());
    check(!bare.share.by.brim && /come loose/.test(bare.describe()), bare.describe());
    near(print(cad.box(20, 20, 4), { brim: 3 }).options.brim, 3, 0);
    const gate = print(cad.box(24, 16, 12).subtract(cad.box(8, 20, 8)), { plastic: 'PETG' });
    check(!gate.options.supports && gate.share.by.bridge > 200, `${gate.share.by.bridge} mm of bridge`);
    check(/;TYPE:BRIDGE\nM106 S255\n/.test(gate.gcode) && /\nM106 S128\n/.test(gate.gcode), 'with all of the fan');
});

test('files', () => {
    const fs = require('fs'), path = require('path'), dir = fs.mkdtempSync(path.join(require('os').tmpdir(), 'bro-print-')), p = print(cad.box(10, 10, 5));
    try {
        for (const as of ['gcode', 'stl', '3mf']) { const file = path.join(dir, `part.${as}`); p.write(file); check(fs.statSync(file).size > 300, as); }
        eq(fs.readFileSync(path.join(dir, 'part.gcode'), 'utf8'), p.gcode);
    } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});

done('lib/print3d');
