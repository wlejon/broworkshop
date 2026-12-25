// What lib/draw/smoke.js and water.js promise. Everything is a function of the time: the same moment is the same shapes whatever was
// asked before. Nothing jumps from one drawing to the next. All of it is born from nothing and goes to nothing. A body's bites are its
// own. What falls falls by `g`, a wave's lip is at the water when it says it breaks, and what floats is given the water it floats on.
//
// Run: bro-headless --grant files,declared lib-tests lib-tests/test_effects.js
import { areaOf, createPuffs, createRibbon, drawShapes, massOf } from '/lib/draw/smoke.js';
import { createBreaker, createSplash, createWake, dropShape } from '/lib/draw/water.js';

let failed = 0;
const check = (ok, what, seen) => { if (!ok) failed++; console.log(`  ${ok ? 'ok  ' : 'FAIL'} ${what}${ok ? '' : ': ' + JSON.stringify(seen)}`); };
const total = (s) => Math.abs(s.areas.reduce((n, a) => n + areaOf(a), 0)), sheet = (w, h) => { const c = document.createElement('canvas'); c.width = w; c.height = h; return c.getContext('2d'); };
const marks = (g) => { const d = g.getImageData(0, 0, g.canvas.width, g.canvas.height).data; let n = 0; for (let i = 3; i < d.length; i += 4) if (d[i]) n++; return n; };

{   // Bodies grown together.
    const disc = massOf([{ circles: [[0, 0, 40]] }], { step: 2 }), ring = massOf([{ circles: [[0, 0, 40]], bites: [[0, 0, 20]] }], { step: 2, round: 2 }), two = massOf([{ circles: [[0, 0, 40]], bites: [[0, 0, 60]] }, { circles: [[0, 0, 30]] }], { step: 2, round: 2 });
    check(Math.abs(total(disc) / (Math.PI * 1600) - 1) < 0.02 && disc.areas.length === 1, 'a circle is a circle', [total(disc), disc.areas.length]);
    check(ring.areas.length === 2 && Math.sign(areaOf(ring.areas[0])) !== Math.sign(areaOf(ring.areas[1])), 'a bite in its middle is a hole, going round the other way', ring.areas.map(areaOf));
    check(Math.abs(total(two) / (Math.PI * 900) - 1) < 0.05, 'one body bitten away takes nothing from another', total(two));
    check(massOf([]).areas.length === 0 && massOf([{ circles: [[0, 0, 0]] }]).areas.length === 0, 'and of nothing comes nothing', 0);
    const flat = massOf([{ circles: [[0, 0, 40]] }], { step: 2, flat: 0.5 }).areas[0], ys = flat.map((p) => p[1]); check(Math.abs(Math.max(...ys) - Math.min(...ys) - 40) < 3, 'lying flat it is as wide and half as tall', Math.max(...ys));
}
{   // Smoke, steam and a wake through all their life.
    const kinds = {
        puffs: [createPuffs({ from: (t) => [60 * t, 0], births: [0, 0.4, [0.8, 1.4]], life: 1.6, size: 50, seed: 3 }), 0, 3.0], ribbon: [createRibbon({ from: () => [0, 0], push: [200, -60], width: 24, swing: 18, life: 1.4, since: 0, until: 1.5, seed: 2 }), 0, 3.0],
        wake: [createWake({ from: (t) => [90 * t, 0], since: 0, until: 1.5, life: 1.5, hop: 200, seed: 4 }), 0, 3.3],
    };
    for (const [name, [e, from, to]] of Object.entries(kinds)) {
        const one = JSON.stringify(e.at(1.1)); e.at(2.7); e.at(0.3); check(JSON.stringify(e.at(1.1)) === one, `${name}: a moment is the same in whatever order it is asked for`, 0);
        let was = null, jump = 0, most = 0, bad = 0; for (let t = from; t <= to; t += 1 / 48) { const s = e.at(t), a = total(s); if (s.areas.some((p) => p.some(([x, y]) => !Number.isFinite(x + y)))) bad++; most = Math.max(most, a); if (was !== null) jump = Math.max(jump, Math.abs(a - was)); was = a; }
        check(jump < most * 0.13 && !bad, `${name}: nothing jumps in a 48th of a second`, { jump, most, bad }); check(total(e.at(from - 0.01)) === 0 && total(e.at(to)) === 0 && most > 1000, `${name}: from nothing, to nothing`, [total(e.at(from - 0.01)), total(e.at(to)), most]);
    }
    const x = (t, from, drift) => { const p = createPuffs({ from: (b) => [from + 100 * b, 0], births: [0], drift: [drift, 0], life: 2, sway: 0 }).at(t).areas.flat().map((q) => q[0]); return (Math.min(...p) + Math.max(...p)) / 2; };
    check(Math.abs(x(0.8, 0, 0)) < 12 && x(0.8, 0, -100) < -25, 'a puff stays where it was let go, though its chimney moves on, and goes with the wind', [x(0.8, 0, 0), x(0.8, 0, -100)]);
    const at = { since: 0, until: 1, seed: 4, from: (t) => [90 * t, 0] }, mid = (s) => { const y = s.areas.flat().map((p) => p[1]); return (Math.min(...y) + Math.max(...y)) / 2; }; check(Math.abs(mid(createWake({ ...at, level: () => 100 }).at(1)) - mid(createWake(at).at(1)) - 100) < 2, 'a wake lies on the water, however that stands', 0);
}
{   // A splash.
    const g = sheet(500, 400), s = createSplash({ at: [250, 300], size: 40, time: 1, strong: 1 }), n = (t) => { g.clearRect(0, 0, 500, 400); s.draw(g, t); return marks(g); };
    check(n(0.99) === 0 && n(1.3) > 2000 && n(s.ends) === 0, 'nothing before, a splash, and nothing left', [n(0.99), n(1.3), n(s.ends)]);
    check(s.events[0].what === 'in' && s.events[0].at === 1 && s.events.slice(1).every((e, i, all) => e.at > 1 && e.at < s.ends && (!i || e.at >= all[i - 1].at)), 'it says when each drop lands, in order', s.events.map((e) => e.at));
    const big = createSplash({ at: [0, 0], size: 160 }), small = createSplash({ at: [0, 0], size: 40 }), last = (q) => q.events.at(-1).at; check(Math.abs(last(big) / last(small) - 2) < 0.1, 'four times as large it takes twice as long: that is its weight', last(big) / last(small));
    const fast = dropShape([0, 0], 5, [0, 600]), ys = fast.map((p) => p[1]); check(Math.min(...ys) < -9 && Math.max(...ys) < 5.1, 'a quick drop is drawn out behind it', [Math.min(...ys), Math.max(...ys)]);
}
for (const way of [-1, 1]) {   // A wave, either way.
    const H = 400, w = createBreaker({ height: H, way, x: (t) => way * 80 * t, rises: [0, 3], curls: 2.8, hang: 1.3, gone: 3 }), tip = w.outline(w.breaks).tip, name = way < 0 ? 'to the left' : 'to the right';
    check(w.now(0).H === 0 && Math.abs(w.now(3).H - H) < 1 && w.now(w.breaks + 4).H < H * 0.02, `${name}: it gets up to its height, and goes down to nothing`, [w.now(0).H, w.now(3).H, w.now(w.breaks + 4).H]);
    check(Math.abs(tip[1]) < H * 0.07 && (tip[0] - w.now(w.breaks).X) * way > H * 0.4, `${name}: its lip is at the water, ahead of it, when it breaks`, tip);
    const far = w.under(way * 5000, 3), crest = w.now(2.6).X, face = w.under(crest + way * H * 0.35, 2.6); check(far.y === 0 && far.slope === 0 && face.y < 0 && Math.sign(face.slope) === way, `${name}: what floats before it is on its face, and leans as that does`, { far, face });
    let jump = 0, was = null; for (let t = 0; t < w.breaks; t += 1 / 48) { const { y } = w.under(way * H * 1.4, t); if (was !== null) jump = Math.max(jump, Math.abs(y - was)); was = y; } check(jump < H * 0.06, `${name}: and is not thrown from one drawing to the next`, jump);
    const g = sheet(600, 300); g.scale(0.25, 0.25); g.translate(1200, 900); w.draw(g, w.breaks + 0.3, { floor: 100 }); check(marks(g) > 10000, `${name}: it is drawn`, marks(g));
}
{   // The pen round something small: on its edge, and not inside it.
    const g = sheet(60, 60), out = dropShape([30, 30], 6); drawShapes(g, { areas: [out] }, { fill: '#f00', ink: '#00f', width: 9, wander: 0 }); const d = g.getImageData(0, 0, 60, 60).data; let red = 0; for (let y = 0; y < 60; y++) for (let x = 0; x < 60; x++) { const i = (y * 60 + x) * 4; if (d[i + 3] > 128 && d[i] > 128 && Math.hypot(x + 0.5 - 30, y + 0.5 - 30) > 5.2) red++; }
    check(red === 0 && marks(g) > 100, 'a small drop has its line round it, and no rim of its colour outside that', red);
}
{ const g = sheet(100, 100); drawShapes(g, massOf([{ circles: [[50, 50, 3]] }], { step: 1 }), { least: 100 }); check(marks(g) === 0, 'what is smaller than `least` is not drawn', marks(g)); }
if (failed) throw new Error(`${failed} failed`); console.log('all passed');
