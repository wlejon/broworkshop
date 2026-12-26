// lib/passage, lib/night.js and a shaken glance: a way home over a falling tide, the panel that shows it, and what it costs eyes used to the dark
import { check, done, near, test, throws } from '/lib/kit/test.js';
import { sea } from '/lib/foley/foley.js';
import { atAGlance } from '/lib/glance.js';
import { lightOf, nightEyes, seenFrom } from '/lib/night.js';
import { createHelm, red } from '/lib/passage/helm.js';
import { createPassage, hour } from '/lib/passage/plan.js';

// A bar across the way at y 2000, two metres deep at low water but for a deep place 800 m to the left.
const bed = (x, y) => (Math.abs(y - 2000) > 200 ? 9 : Math.abs(x + 800) < 200 ? 6 : 1), LAND = [-2000, -500, 2000, 5000], HOME = { x: 0, y: 4000 }, BOAT = { draws: 1.5, speed: 160, spare: 0.7 }, make = (o = {}, b = {}) => createPassage({ bed, home: HOME, land: LAND, ...o }, { ...BOAT, ...b }), start = { x: 0, y: 0, heading: 0, t: 100 };
/** Sails as it is told until home or aground. */
function sail(p, b = { ...start }, minutes = 90) { const said = new Set(); let least = 99; for (let i = 0; i < minutes * 5; i++) { const v = p.look(b); said.add(v.says[0]); least = Math.min(least, v.under); if (v.kind === 'home') return { home: b.t, said, least }; if (v.under < 0) return { aground: b, said, least }; if (v.kind === 'wind') p.reefed(); if (v.turning) b.heading += Math.sign(v.turn) * Math.min(Math.abs(v.turn), 5); const [a, c] = p.stream(b.t, b.x, b.y); b = { x: b.x + 0.2 * (160 * Math.sin(b.heading * Math.PI / 180) + a), y: b.y + 0.2 * (160 * Math.cos(b.heading * Math.PI / 180) + c), heading: b.heading, t: b.t + 0.2 }; } return { lost: b, said, least }; }

test('a way that is open now and shut when one gets there is shut', () => {
    const falling = (t) => Math.max(0, 1.6 - (t - 100) * 0.05), p = make({ tide: falling }), v = p.look(start); check(p.clear(0, 2000, 100) > 0.7, 'water enough there now'); check(v.hit && Math.abs(v.hit.m - 11.5) < 1, `no water after ${v.hit?.m} minutes`); check(v.says[0] === 'COME LEFT' && /Sand ahead in 1[12] minutes/.test(v.says[1]), v.says.join(' / '));
    const high = make({ tide: () => 3 }).look(start); check(high.says[0] === 'HOLD THIS', `at high water straight on: ${high.says}`);
});
test('who does what it says gets home, also across a stream', () => {
    for (const stream of [() => [0, 0], () => [45, 0], () => [-45, -30]]) { const r = sail(make({ stream })); check(r.home && r.least > 0.7, JSON.stringify({ ...r, said: [...r.said] })); }
});
test('where there is no way it says when there will be, and to stay when aground', () => {
    const shut = (x, y) => (Math.abs(y - 2000) > 200 ? 9 : 0.5), p = make({ bed: shut, tide: (t) => (t - 100) * 0.02 }), v = p.look(start); check(v.says[0] === 'WAIT HERE' && v.says[1].startsWith('Water enough at'), v.says.join(' / ')); const [h, m] = v.says[1].match(/\d+/g).map(Number), t = h * 60 + m; check(p.find(0, 0, t) && !p.find(0, 0, t - 15), `at ${h}.${m}`);
    const a = make({ bed: shut, tide: (t) => t * 0.001 }).look({ ...start, y: 2000 }); check(a.says[0] === 'AGROUND' && /rising/.test(a.says[1]), a.says.join(' / '));
});
test('wind is said while there is time, once for each reef', () => {
    const p = make({ bed: () => 9, wind: (t) => ({ kn: t < 120 ? 12 : t < 140 ? 20 : 27, from: 240 }) }), v = p.look(start); check(v.says[0] === 'REEF NOW' && v.says[1] === 'More wind in 20 minutes.', v.says.join(' / ')); p.reefed(); check(p.look(start).says[0] === 'HOLD THIS', 'done'); check(p.look({ ...start, t: 118 }).says[0] === 'REEF NOW', 'and again for the next');
});
test('if the lead finds less water than the chart has, there is less everywhere', () => {
    const p = make({ tide: () => 1.4 }); check(!p.look(start).hit, 'enough over the bar'); p.sounded(9, { ...start }); const v = p.look(start); check(v.hit && v.short > 1.3, `${v.short}`); const q = make({ tide: () => 1.4 }); q.sounded(14, start); check(q.look(start).short === 0, 'more is not believed');
});
test('it says hours as a boat does, and wants a chart', () => { check(hour(125) === '2.05' && hour(1441) === '0.01', hour(125)); throws(() => createPassage({ home: HOME, land: LAND }), /bed/); });

const canvas = (w, h) => { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; }, light = (c, x, y, w, h) => { const d = c.getContext('2d').getImageData(x, y, w, h).data; let s = 0; for (let i = 0; i < d.length; i += 4) s += d[i]; return s / (d.length / 4); };
test('the panel is dark when there is nothing to do, and ground that will be too shallow stands up', () => {
    const c = canvas(700, 480), g = c.getContext('2d'), draw = (p) => { const v = p.look(start); createHelm(p, { width: 700, height: 480 }).draw(g, v, start, { seconds: 1 }); return { all: light(c, 0, 0, 700, 480), bar: light(c, 60, 236, 240, 60) }; };
    const well = draw(make({ bed: () => 9 })), sand = draw(make()); check(well.all < 20 && sand.all - 7 > 1.8 * (well.all - 7), `${well.all.toFixed(1)}, ${sand.all.toFixed(1)}`); check(sand.bar - well.bar > 3, `the bar ${sand.bar.toFixed(1)} against ${well.bar.toFixed(1)}`); const e = nightEyes(c, { nits: 5 }); check(e.miles > 9 && e.rods < e.eye, `a 10 mile light from ${e.miles.toFixed(1)}`);
});
test('red costs the night eye least, and a glow brings a light nearer', () => {
    const r = lightOf(255, 0, 0), g = lightOf(0, 255, 0), b = lightOf(0, 0, 255); check(r.rods / r.eye < 0.5 && g.rods / g.eye > 2 && b.rods / b.eye > 5, JSON.stringify([r, g, b])); near(lightOf(255, 255, 255).eye, 1, 0.001, 'white'); near(seenFrom(10, 0), 10, 0.01, 'in the dark'); check(seenFrom(10, 1) < 9 && seenFrom(10, 100) < seenFrom(10, 1), 'less by a glow'); check(red(1) === 'rgb(255,18,6)' && red(1, 0.5) === 'rgb(128,9,3)', red(1, 0.5));
});
test('what shakes up and down loses its level lines and keeps its uprights', () => {
    const c = canvas(200, 200), g = c.getContext('2d'), look = (up) => { g.fillStyle = '#000'; g.fillRect(0, 0, 200, 200); g.fillStyle = '#fff'; up ? g.fillRect(97, 0, 6, 200) : g.fillRect(0, 97, 200, 6); return light(atAGlance(c, { wide: 0.2, from: 0.5, shaken: [0, 0.03] }), 99, 99, 2, 2); }; const up = look(true), level = look(false); check(up > 230 && level < 70, `${up} ${level}`);
});
test('the sea is louder and brighter as a swell comes, and dull as it goes', () => {
    const x = sea({ seconds: 6, rough: 0.7, swells: (t) => (t > 2 && t < 4 ? 1 : 0), seed: 3 }), part = (a) => { let e = 0, d = 0; for (let i = a * 48000; i < (a + 1) * 48000; i++) { e += x[i] ** 2; d += (x[i] - x[i - 1]) ** 2; } return { loud: Math.sqrt(e / 48000), bright: Math.sqrt(d / e) }; }, high = part(2.5), low = part(4.5); check(high.loud > 5 * low.loud && high.bright > 1.8 * low.bright, JSON.stringify([high, low])); check(sea({ seconds: 2, seed: 3 }).every((v, i, a) => Number.isFinite(v) && Math.abs(v) <= 1), 'in bounds');
});
done('passage');
