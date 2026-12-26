// lib/draw/mirror.js and lib/type/quay.js: water that shows a shore, and letters that are read in it.
import { createMirror, onItsHead } from '/lib/draw/mirror.js';
import { bulbs, build } from '/lib/type/quay.js';
import { createLettering } from '/lib/type/lettering.js';
import { check, done, near, test, throws } from '/lib/kit/test.js';

const W = 480, H = 270, WIDE = 60, TALL = 30, eye = { x: 1, up: 4, look: -16, lens: 32 };
// A shore whose colour says where one is: red to the right, green upwards.
const shore = document.createElement('canvas'); shore.width = 600; shore.height = 300;
{ const g = shore.getContext('2d'), d = g.createImageData(600, 300); for (let y = 0; y < 300; y++) for (let x = 0; x < 600; x++) { const i = (y * 600 + x) * 4; d.data[i] = x / 599 * 255; d.data[i + 1] = (1 - y / 299) * 255; d.data[i + 2] = 0; d.data[i + 3] = 255; } g.putImageData(d, 0, 0); }
const mirror = (more = {}) => createMirror({ width: W, height: H, shore: 40, wide: WIDE, tall: TALL, clear: [1, 1], veil: [0, 0, 0], ...more });
const read = (canvas) => { const c = document.createElement('canvas'); c.width = W; c.height = H; const g = c.getContext('2d'); g.drawImage(canvas, 0, 0); const d = g.getImageData(0, 0, W, H).data; return (x, y) => { const i = (Math.floor(y) * W + Math.floor(x)) * 4; return { x: d[i] / 255 * WIDE - WIDE / 2, y: d[i + 1] / 255 * TALL, blue: d[i + 2] }; }; };

test('still water shows the shore upside down, where seen() says', () => {
    const m = mirror(), at = read(m.draw({ t: 0, shows: shore, eye }));
    for (const [x, y] of [[0, 6], [-8, 10], [9, 14]]) { const [px, py] = m.seen(x, y, { eye }), q = at(px, py); near(q.x, x, 0.5, `x of ${x},${y}`); near(q.y, y, 0.5, `y of ${x},${y}`); }
    check(m.seen(0, 6, { eye })[1] < m.seen(0, 14, { eye })[1], 'what is higher is lower in the water'); near(m.seen(0, 0, { eye })[1], m.seen(0, 0, { eye, over: true })[1], 1e-6, 'both meet at the shore line');
});
test('the picture and the sum agree when wind, a stone and a boat stir it', () => {
    const m = mirror(); m.drop({ at: [0, 13], t: 0, strong: 0.8 }); m.wake({ from: [-20, 17], to: [20, 18], t: -3, speed: 5, strong: 0.6 });
    const t = 2, wind = 0.4, at = read(m.draw({ t, shows: shore, eye, wind })), off = []; let moved = 0;
    for (let i = 0; i < 300; i++) { const px = 10 + (i * 37) % 460, py = 60 + (i * 53) % 200, q = m.shownAt(px + 0.5, py + 0.5, { t, eye, wind }), p = at(px, py), dry = m.shownAt(px + 0.5, py + 0.5, { t, eye }); if (!q.water || q.y > TALL || Math.abs(q.x) > WIDE / 2) continue; off.push(Math.abs(q.x - p.x) + Math.abs(q.y - p.y)); if (Math.abs(dry.y - q.y) > 0.1) moved++; }
    off.sort((a, b) => a - b); check(off.length > 150 && moved > 60, `${off.length} places, ${moved} moved by the wind`); check(off[Math.floor(off.length * 0.8)] < 0.6, `four of five within 0.6 m (${off[Math.floor(off.length * 0.8)].toFixed(2)})`);
});
test('a name is read, torn by what falls in, and read again', () => {
    const m = mirror(), box = [-5, 9, 5, 11], [px, py] = m.seen(0, 10, { eye }), [x, z] = m.shownAt(px, py, { eye }).water; m.drop({ at: [x, z], t: 1, strong: 1.5 });
    const calm = [0.5, 1.8, 14].map((t) => m.calm(box, { t, eye })); near(calm[0], 1, 1e-6, 'before'); check(calm[1] < 0.75, `during ${calm[1].toFixed(2)}`); check(calm[2] > 0.98, `after ${calm[2].toFixed(2)}`); m.still(); near(m.calm(box, { t: 1.8, eye }), 1, 1e-6, 'still() takes it all back');
    check(m.calm(box, { t: 3, eye, wind: 3 }) < m.calm(box, { t: 3, eye, wind: 0.2 }), 'more wind, less to read');
});
test('a ring brings another picture, and over the water there may be yet another', () => {
    const m = mirror(), blue = document.createElement('canvas'); blue.width = 60; blue.height = 30; const g = blue.getContext('2d'); g.fillStyle = '#0000ff'; g.fillRect(0, 0, 60, 30);
    const drop = m.drop({ at: [1, 13], t: 0, strong: 0, speed: 3 }), at = read(m.draw({ t: 1, shows: shore, eye, turns: { shows: blue, drop } })), here = m.where([1, 0, 13], { eye }), out = m.where([6.5, 0, 13], { eye }); check(at(here[0], here[1]).blue > 200, 'inside the ring it is new'); check(at(out[0], out[1]).blue < 40, 'outside it is not');
    const low = { ...eye, look: -2 }, up = m.seen(0, 3, { eye: low, over: true }), dn = m.seen(0, 3, { eye: low }), q = read(m.draw({ t: 0, shows: shore, above: blue, eye: low })); check(q(up[0], up[1]).blue > 200 && q(dn[0], dn[1]).blue < 40, 'the two need not agree');
});
test('where() has a metre smaller the farther it is', () => { const m = mirror(), a = m.where([0, 0, 10], { eye }), b = m.where([0, 0, 20], { eye }), c = m.where([1, 0, 10], { eye }); check(a[2] > b[2] && a[1] > b[1], 'nearer is larger and lower'); near(c[0] - a[0], a[2], 0.01, 'a metre across'); });
test('onItsHead turns about its line', () => { const c = document.createElement('canvas'); c.width = 20; c.height = 40; const g = c.getContext('2d'); onItsHead(g, 20, (k) => { k.fillStyle = '#fff'; k.fillRect(0, 10, 20, 10); }); const d = g.getImageData(0, 0, 20, 40).data, on = (y) => d[(y * 20 + 10) * 4 + 3] > 0; check(on(25) && !on(15), 'what stood above it hangs below'); });
test('the capitals are heavier along than up, and take lamps', () => {
    const made = build(), L = createLettering(made, { space: 260 }), want = "ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789&-.,'·"; check([...want].every((c) => made.glyphs.some((g) => g.codes[0] === c.codePointAt(0))), 'all there');
    const E = L.set('I', { size: 1000, x: 0, y: 0 }).letters[0], xs = (y) => { const out = []; for (const c of E.contours) c.forEach(([ax, ay], i) => { const [bx, by] = c[(i + 1) % c.length]; if ((ay > y) !== (by > y)) out.push(ax + (y - ay) / (by - ay) * (bx - ax)); }); return Math.max(...out) - Math.min(...out); }; check(xs(-350) < 90 && xs(-80) > 200, `an I is ${xs(-350).toFixed(0)} wide at its waist, ${xs(-80).toFixed(0)} at its foot`);
    for (const c of 'AHNOR') { const l = L.set(c, { size: 100, x: 0, y: 100 }).letters[0], lamps = bulbs(l.contours, 8), rows = new Set(lamps.map((p) => p[1].toFixed(2))); check(rows.size >= 8, `${c}: lamps in every row (${rows.size})`); if (c === 'H') check([...rows].every((y) => { const r = lamps.filter((p) => p[1].toFixed(2) === y).map((p) => p[0]); return Math.max(...r) - Math.min(...r) > 25; }), 'both uprights of an H'); }
    throws(() => L.set('é', { size: 10 }), /./);
});
done('mirror');
