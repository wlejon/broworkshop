// Things in the round, drawn by lines: dark away from the light, hidden where something stands before them, in the colours asked for, from any side.
import { check, done, near, test } from '/lib/kit/test.js';
import { blob, createForm, frameAt, framesOf, seenFrom, tube, turned } from '/lib/draw/form.js';

const c = document.createElement('canvas'); c.width = 400; c.height = 300; const x = c.getContext('2d'), form = createForm({ width: 400, height: 300 });
const draw = (things, options = {}) => { x.fillStyle = '#fff'; x.fillRect(0, 0, 400, 300); form.draw(x, things, { ink: '#000', ...options }); };
/** How much of a box is inked, and the colour in the middle of most of it. */
const inked = (l, t, w, h) => { const d = x.getImageData(l, t, w, h).data; let s = 0; for (let i = 0; i < d.length; i += 4) s += 1 - d[i + 1] / 255; return s / (w * h); };
const pixel = (l, t) => [...x.getImageData(l, t, 1, 1).data.slice(0, 3)];
const rod = (more = {}) => tube({ path: (v) => [v * 240 - 120, 0, 0], radius: (v) => 50 * Math.min(1, v * 20, (1 - v) * 20), up: [0, -1, 0], lines: 60, ...more });

test('it is darker away from the light, and white where the light falls', () => {
    draw([rod()], { light: [0, -1, 0.4] }); const top = inked(120, 108, 160, 14), low = inked(120, 178, 160, 14); check(low > 0.35 && low > top * 3, `${top} ${low}`); near(inked(10, 10, 380, 60), 0, 0.001);
    draw([rod({ tone: () => 0.5 })], { light: [0, -1, 0.4] }); check(inked(120, 108, 160, 14) > 0.35, 'what is dark by itself is dark in the light too');
});

test('what stands before something hides it, whichever is named first', () => {
    const ball = blob({ at: [0, 0, 90], size: [30, 30, 30], lines: 0, tint: () => 2 }), palette = [null, '#ff0000', '#0000ff'];
    for (const things of [[rod({ lines: 0 }), ball], [ball, rod({ lines: 0 })]]) { draw(things, { palette }); check(pixel(200, 150).join() === '0,0,255', pixel(200, 150)); check(pixel(110, 150).join() === '255,0,0', pixel(110, 150)); }
    draw([rod({ lines: 60, tone: () => 0.6 }), ball], { palette: [null, null, null] }); near(inked(190, 140, 20, 20), 0, 0.001);
    const behind = blob({ at: [0, 0, -90], size: [30, 30, 30], tone: () => 1 }); draw([rod({ lines: 0, line: 0 }), behind]); near(inked(80, 90, 240, 120), 0, 0.001);
});

test('an outline is where a surface turns away, also inside the shape, and can be left out along a part', () => {
    draw([rod({ lines: 0 })]); check(inked(150, 96, 100, 8) > 0.1 && inked(150, 196, 100, 8) > 0.1); near(inked(150, 120, 100, 60), 0, 0.001);
    draw([rod({ lines: 0 }), blob({ at: [0, 0, 90], size: [20, 20, 20], lines: 0 })]); check(inked(176, 126, 48, 48) > 0.05);
    draw([rod({ lines: 0, line: (v) => (v < 0.5 ? 0 : 2) })]); near(inked(100, 96, 80, 8), 0, 0.001); check(inked(220, 96, 60, 8) > 0.1);
});

test('seen from another side it is turned, not changed', () => {
    const end = seenFrom(Math.PI / 2)([100, 0, 0]); near(end[0], 0, 1e-9); near(end[2], 100, 1e-9);
    draw([rod()], { see: seenFrom(Math.PI / 2) }); near(inked(10, 90, 120, 120), 0, 0.001); check(inked(150, 100, 100, 100) > 0.05);
    const above = seenFrom(0, 0.5)([0, 0, 50]); check(above[1] > 0, 'from above, what is near stands lower');
});

test('frames along a path do not twist by themselves, and twist as they are told', () => {
    const bend = (v) => [Math.sin(v * 2) * 100, 0, Math.cos(v * 2) * 100], f = framesOf(bend, { n: 50 }); for (const q of f) near(q.up[1], -1, 1e-6);
    const t = framesOf((v) => [v * 100, 0, 0], { n: 50, twist: (v) => v * Math.PI }); near(t[50].up[1], 1, 1e-6); near(frameAt(t, 0.5).up[1], 0, 0.05); near(turned([0, 1, 0], [1, 0, 0], Math.PI)[1], -1, 1e-9);
});

test('the same things give the same picture', () => { draw([rod()]); const a = x.getImageData(0, 0, 400, 300).data.join(); draw([blob({ at: [0, 0, 0], size: [80, 80, 80] })]); draw([rod()]); check(a === x.getImageData(0, 0, 400, 300).data.join()); });
done();
