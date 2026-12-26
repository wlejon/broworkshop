// What a drawn line promises (lib/paint/follow.js), and that a page can be watched as it was drawn, taken back and flowed over
// without becoming another (painting.js, paper.js).
//
// Run: bro-headless --grant files,declared lib-tests lib-tests/test_follow.js
import { check, done, near, test } from '/lib/kit/test.js';
import { follower } from '/lib/paint/follow.js';
import { createPainting } from '/lib/paint/painting.js';

/** A mouse along f(ms), whole px, 8 ms apart. */
const mouse = (f, ms) => Array.from({ length: Math.round(ms / 8) + 1 }, (_, i) => { const [x, y] = f(i * 8); return { x: Math.round(x), y: Math.round(y), timeStamp: 1000 + i * 8, pressure: 0.5, type: 'pointermove' }; });
const drawn = (events, o) => { const line = follower(o), out = []; for (const e of events) out.push(...line.add(e, e.x, e.y)); const l = events[events.length - 1]; out.push(...line.lift({ ...l, type: 'pointerup', timeStamp: l.timeStamp + 4 }, l.x, l.y)); return out; };
const bends = (p) => { let s = 0; for (let i = 2; i < p.length; i++) { const a = Math.atan2(p[i - 1][1] - p[i - 2][1], p[i - 1][0] - p[i - 2][0]), b = Math.atan2(p[i][1] - p[i - 1][1], p[i][0] - p[i - 1][0]); s += Math.abs(Math.atan2(Math.sin(b - a), Math.cos(b - a))); } return s; };
const most = (a, b) => { let m = 0; for (let i = 0; i < a.data.length; i++) m = Math.max(m, Math.abs(a.data[i] - b.data[i])); return m; };

test('a slow line of whole px has no steps in it, and both ends are where the hand was', () => {
    const said = mouse((t) => [100 + t * 0.12, 100 + t * 0.02], 1600), p = drawn(said), raw = said.map((e) => [e.x, e.y]);
    check(bends(p) < bends(raw) / 5, `its bends come to ${bends(p).toFixed(2)}, the mouse's to ${bends(raw).toFixed(2)}`);
    const l = p[p.length - 1], e = said[said.length - 1];
    near(p[0][0], 100, 0.01, 'begins there'); near(l[0], e.x, 0.6, 'ends there'); near(l[1], e.y, 0.6, 'ends there');
});
test('a bend is not cut: a circle stays as large as it was drawn', () => {
    const p = drawn(mouse((t) => [300 + 80 * Math.cos(t / 220), 300 + 80 * Math.sin(t / 220)], 1400)), r = p.map(([x, y]) => Math.hypot(x - 300, y - 300));
    check(Math.min(...r.slice(4, -4)) > 77.5, `never nearer its middle than ${Math.min(...r).toFixed(1)} of 80`);
});
test('a mouse line is heavy where it is slow, and thins where the hand flew off; a stopped one does not', () => {
    const flown = drawn(mouse((t) => [100 + t * 1.2, 100], 300)), slow = drawn(mouse((t) => [100 + t * 0.1, 100], 900)), stopped = drawn(mouse((t) => [100 + 200 * Math.sin(Math.min(1, t / 500) * Math.PI / 2), 100], 800));
    const mid = (p) => p[Math.floor(p.length / 2)][2], last = (p) => p[p.length - 1][2];
    check(mid(slow) > mid(flown) * 1.4, `${mid(slow).toFixed(2)} slow, ${mid(flown).toFixed(2)} quick`);
    check(last(flown) < mid(flown) * 0.35, `leaves at ${last(flown).toFixed(2)} of ${mid(flown).toFixed(2)}`);
    check(last(stopped) > 0.5, `stopped, it leaves at ${last(stopped).toFixed(2)}`);
});
test("a pen's pressure is its own", () => {
    const p = drawn(mouse((t) => [100 + t * 0.4, 100], 600).map((e, i, a) => ({ ...e, pressure: 0.1 + 0.7 * i / a.length })));
    near(p[0][2], 0.1, 0.03, 'light at first'); check(p[p.length - 1][2] > 0.7, 'heavy at the end, without a point put on it');
});
test('however the reports are bundled the line is the same, the tip reaches the pointer, and a hand at rest is caught up with', () => {
    const said = mouse((t) => [100 + t * 0.5, 100 + 30 * Math.sin(t / 90)], 640), line = follower();
    let n = 0; for (const e of said) n += line.add(e, e.x, e.y).length;
    const tip = line.tip([{ x: 500, y: 90 }]), e = said[said.length - 1];
    check(tip.some(([x, y]) => x === e.x && y === e.y) && tip[tip.length - 1][0] === 500, 'to the pointer, and to where it will be');
    check(JSON.stringify(line.tip()) === JSON.stringify(line.tip()), 'and asking changes nothing');
    check(line.on(e.timeStamp + 200).length > 3 && line.tip().length <= 3, 'laid up to the pointer when it has stood still');
    check(line.on(e.timeStamp + 210).length === 0, 'and then no more');
    const dot = drawn([said[0]]); check(dot.length === 2 && dot[0][2] > 0.5, 'a touch is a dot');
});
await test('a page watched, taken back and drawn again is the same page to the last px', async () => {
    const p = await createPainting({ width: 420, height: 300, surface: 'velvet', color: '#a7b0ad', palette: ['black', 'indigo', 'white'], keeps: 1 });
    const draw = (paint, o, f) => { const l = p.live(paint, o); for (let i = 0; i <= 30; i += 3) l.add([0, 1, 2].map((k) => { const [x, y] = f((i + k) / 32); return [x, y, 0.7, 1, 0, 0]; })); l.end(); };
    draw({ indigo: 0.3 }, { medium: 'watercolour', size: 40 }, (t) => [60 + 300 * t, 120]); for (let i = 0; i < 12; i++) p.seep(5);
    check(p.ops.length === 2 && p.ops[1].much === 60, 'water that seeps is one thing in the list');
    draw({ white: 1 }, { medium: 'pastel', size: 6 }, (t) => [60 + 300 * t, 60 + 160 * t]); draw({ indigo: 0.3 }, { medium: 'watercolour', size: 40 }, (t) => [60 + 300 * t, 150]); p.seep(40);
    draw({ black: 1 }, { medium: 'pencil', size: 3 }, (t) => [360 - 300 * t, 60 + 160 * t]);
    const whole = p.image(), n = p.ops.length;
    p.seek(0); p.seek(n); check(most(whole, p.image()) === 0, 'painted again');
    const show = p.watch(); let frames = 0, between = null; while (show.on(25) !== false) if (++frames === 14) between = p.image();
    check(frames > 40 && most(whole, between) > 20, `watched over ${frames} frames`); check(most(whole, p.image()) === 0, 'and whole at the end of it');
    const half = p.watch(); for (let i = 0; i < 14; i++) half.on(25);
    draw({ black: 1 }, { medium: 'pencil', size: 3 }, (t) => [40, 40 + 200 * t]); p.undo(); check(most(whole, p.image()) === 0, 'a stroke drawn in the middle of watching goes on the end, and comes off again');
    p.destroy();
});
await test('deep water levels, and does not go up and down cell by cell', async () => {
    const p = await createPainting({ width: 300, height: 220, scale: 2, surface: 'drawing', palette: ['indigo'], keeps: 0 });
    for (let k = 0; k < 14; k++) p.trace([[60 + k * 9, 170, 0.9, 1], [100 + k * 9, 50, 0.9, 1]], { indigo: 0.15 }, { medium: 'watercolour', brush: 'mop', size: 40 });
    p.flow(40);
    // How much each px stands out from its four neighbours, where the wash is.
    const im = p.image(), at = (x, y) => im.data[(y * im.width + x) * 4]; let s = 0, n = 0;
    for (let y = 160; y < 280; y++) for (let x = 240; x < 380; x++) { s += Math.abs(4 * at(x, y) - at(x - 1, y) - at(x + 1, y) - at(x, y - 1) - at(x, y + 1)) / 4; n++; }
    check(s / n < 3, `a px stands ${(s / n).toFixed(2)} of 255 from its neighbours`);
    p.destroy();
});
done();
