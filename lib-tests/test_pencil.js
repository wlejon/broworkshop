// What drawing with a pencil promises: the lead over the grain (brush.js, paper.js), shading that comes to the
// darkness asked for (pencil.js), creases in a solid (solid.js), and a head for a portrait (bust.js).
//
// Run: bro-headless --grant files,declared lib-tests lib-tests/test_pencil.js
import { createPaper } from '/lib/paint/paper.js';
import { ball, crease, limb, meeting, solid } from '/lib/paint/solid.js';
import { contour, hoops, lead, lit, locks, seenDark, shadeIn } from '/lib/paint/pencil.js';
import { bust } from '/lib/paint/bust.js';
import { headAt } from '/lib/paint/head.js';

let failed = 0;
const check = (ok, what, seen) => { if (!ok) failed++; console.log(`  ${ok ? 'ok  ' : 'FAIL'} ${what}${ok ? '' : ': ' + JSON.stringify(seen)}`); };
const mean = (f, x0, y0, x1, y1) => { let s = 0, n = 0; for (let y = y0; y < y1; y += 3) for (let x = x0; x < x1; x += 3) { s += f(x, y); n++; } return s / n; };
const sheet = async (o) => { const p = await createPaper({ width: 400, height: 300, surface: 'drawing', ...o }); p.load('graphite', 'black'); return p; };

// The lead.
{
    const p = await sheet(), rows = [];
    for (const [k, [press, grade]] of [[0.3, 0], [0.55, 0], [0.95, 0], [0.95, -1], [0.95, 1]].entries()) for (let i = 0; i < 12; i++) p.draw([[20, 20 + k * 55 + i * 3, press], [380, 20 + k * 55 + i * 3, press]], lead(grade), { medium: 'pencil', grade, seed: i + 1 });
    const d = seenDark(p); for (let k = 0; k < 5; k++) rows.push(mean(d, 60, 26 + k * 55, 340, 48 + k * 55));
    check(rows[0] > 0.01 && rows[1] > rows[0] * 1.6 && rows[2] > rows[1] * 1.4, 'a pencil gives by how hard it is pressed', rows);
    check(rows[3] < rows[2] * 0.75 && rows[4] > rows[2] * 1.25, 'a hard one is greyer and a soft one blacker', rows);
    p.destroy();
}

// Shading: what is asked for, at any scale, and lines all the same.
for (const scale of [1, 1.5]) {
    const p = await sheet({ scale }), asked = (x, y) => (x < 40 || x > 360 || y < 40 || y > 260 ? null : x < 145 ? 0.12 : x < 255 ? 0.3 : 0.5);
    const n = shadeIn(p, asked, { way: () => -0.8 }), d = seenDark(p, { soft: 9 }), got = [[60, 125], [165, 235], [275, 340]].map(([a, b]) => mean(d, a, 70, b, 230));
    check(Math.abs(got[0] - 0.12) < 0.04 && Math.abs(got[1] - 0.3) < 0.06 && Math.abs(got[2] - 0.5) < 0.08, `it comes to the darkness asked for, at ${scale}`, got);
    check(mean(d, 5, 5, 25, 290) < 0.02, 'and leaves the rest', mean(d, 5, 5, 25, 290));
    if (scale === 1) {
        const im = p.image(), v = (x, y) => im.data[(Math.round(y) * im.width + Math.round(x)) * 4]; let along = 0, across = 0;
        for (let y = 80; y < 220; y += 2) for (let x = 60; x < 125; x += 2) { along += Math.abs(v(x, y) - v(x + 3 * Math.cos(-0.8), y + 3 * Math.sin(-0.8))); across += Math.abs(v(x, y) - v(x - 3 * Math.sin(-0.8), y + 3 * Math.cos(-0.8))); }
        check(n > 100 && across > along * 1.25, 'by lines that go the way they were told', [n, along, across]);
    }
    p.destroy();
}

// A crease goes in along its line and stands up beside it.
{
    const parts = [ball([0, 0, 0], 1, { name: 'clay' }), crease([[-0.5, 0, 0.87, 0.06], [0, 0, 1, 0.06], [0.5, 0, 0.87, 0.06]], { name: 'clay', deep: 0.6, lip: 0.4 })], at = meeting(parts), plain = meeting(parts.slice(0, 1)), z = (y) => at([0, y, 3], [0, y, -3])[2] - plain([0, y, 3], [0, y, -3])[2];
    check(z(0) < -0.03 && z(0.105) > 0.005 && z(-0.105) > 0.005 && Math.abs(z(0.4)) < 0.004, 'a crease goes in and its sides stand up', [z(0), z(0.105), z(-0.105), z(0.4)]);
    check(at([0, 3, 3], [0, 3, -3]) === null, 'a line that misses meets nothing');
}

// A form in light: toward it the paper, away from it dark, and a line where one thing stands before another.
{
    const s = solid([ball([0, 0, 0], 1, { name: 'clay' }), limb([[-0.5, 0.35, 1.05, 0.12], [0.5, 0.35, 1.05, 0.12]], { name: 'clay stick' })], { at: [200, 150], scale: 110, cells: 240 }), d = lit(s, { light: [-0.7, -0.5, 0.5], own: { clay: 0.02 }, line: 0.8 }), without = lit(s, { light: [-0.7, -0.5, 0.5], own: { clay: 0.02 }, line: 0 });
    check(d(150, 105) < 0.1 && d(280, 200) > 0.4 && d(5, 5) === null, 'a form is light toward the light and dark away', [d(150, 105), d(280, 200), d(5, 5)]);
    let most = 0; for (let y = 160; y < 180; y++) most = Math.max(most, d(150, y) - without(150, y));
    check(most > 0.2, 'and there is a line behind an edge', most);
    const way = hoops(s, [0, 1, 0]), flat = (a) => Math.abs(Math.sin(a));
    check(flat(way(290, 150)) < 0.35, 'hoops go round it', way(290, 150));
    const p = await sheet(); check(contour(p, s.outlines('clay')[0], { light: [-0.7, -0.5, 0.5] }) > 0, 'an outline is drawn');
    const e = seenDark(p, { soft: 3 }); check(mean(e, 270, 215, 290, 230) > mean(e, 110, 70, 130, 85), 'harder away from the light', [mean(e, 270, 215, 290, 230), mean(e, 110, 70, 130, 85)]);
    p.destroy();
}

// The head: eyes in it, turned or not; years deepen it; every name is there; hair is drawn.
{
    const h = headAt(bust({ age: 75, beard: 0.5, gaze: [0.2, 0] }), [0, 0, 0], [0.5, 0, 0]), s = solid(h.parts, { at: [200, 150], scale: 240, cells: 260 });
    check(['skin', 'eye', 'beard', 'moustache'].every((n) => s.names.includes(n)) && s.outlines('eye').length > 0, 'its eyes are seen between their lids', s.names);
    const c = h.to(h.marks.eyes[0]), ahead = h.to(h.marks.eyes[0].map((v, i) => v + h.look[i] * 0.05)), side = h.to(h.marks.eyes[0].map((v, i) => v + [-0.04, 0, 0.03][i]));
    check(h.iris(ahead) < 0.01 && h.iris(side) > 1 && c.length === 3, 'it looks where it is told to, however it is turned', [h.iris(ahead), h.iris(side)]);
    const rough = (age) => { const f = solid(bust({ age }).parts, { at: [0, 0], scale: 300, cells: 300 }), n = f.facing(); let r = 0; for (let y = -70; y < -40; y += 2) for (let x = -40; x < 40; x += 4) { const a = n(x, y), b = n(x, y + 5); r += Math.hypot(a[0] - b[0], a[1] - b[1]); } return r; };
    const [young, old] = [rough(30), rough(78)]; check(old > young * 1.5, 'years are in the skin', [young, old]);
    const p = await sheet(); check(locks(p, s, 'beard', { way: () => 1.5, n: 40, long: 24, wide: 6 }) > 60, 'and hair is drawn by its locks'); p.destroy();
}

console.log(failed ? `RESULT FAIL ${failed}` : 'RESULT PASS');
if (failed) throw new Error(`${failed} failed`);
