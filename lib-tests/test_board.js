// A blackboard: chalk, what rubbing leaves, shadows (lib/hand/board.js), and what they sound like (lib/foley/chalk.js).
//
// Run: bro-headless --grant files,declared lib-tests lib-tests/test_board.js
import { board, chalk, pointing, reaching, rubbing, shadow } from '/lib/hand/board.js';
import { chalking, rubbed, snap } from '/lib/foley/chalk.js';
import { hum, person } from '/lib/sing/folk.js';
import { check, done, near, test, throws } from '/lib/kit/test.js';

/** A way straight from a to b, mm, `fast` mm/s, pressed `p`. */
const line = ([ax, ay], [bx, by], { fast = 400, p = 0.65 } = {}) => { const step = 0.004, n = Math.ceil(Math.hypot(bx - ax, by - ay) / fast / step) + 1, f = (g) => Float32Array.from({ length: n + 4 }, (_, i) => g(Math.min(1, i / (n - 1)), i)); return { x: f((u) => ax + (bx - ax) * u), y: f((u) => ay + (by - ay) * u), press: f((u, i) => i < n ? p : 0), step, seconds: (n + 4) * step }; };
/** Mean chalk in a box of mm. */
const mean = (b, x0, y0, x1, y1, what = 'white') => { let s = 0, n = 0; for (let y = Math.round(y0 * b.per); y < y1 * b.per; y++) for (let x = Math.round(x0 * b.per); x < x1 * b.per; x++) { s += b[what][y * b.W + x]; n++; } return s / n; };
const small = () => board({ wide: 200, high: 120, per: 2.4, seed: 2 }), rms = (x, a = 0, b = x.length) => { let s = 0; for (let i = a | 0; i < (b | 0); i++) s += x[i] ** 2; return Math.sqrt(s / ((b | 0) - (a | 0))); };

await test('chalk takes to what stands out: pressed harder, or gone over, it covers more', () => {
    const cover = (p, times = 1) => { const b = small(), c = chalk({ turn: 1e9, edge: 7, worn: 7 }); for (let k = 0; k < times; k++) b.lay(line([20, 60], [180, 60], { p }), c, { clock: k * 5 }); return mean(b, 40, 59, 160, 61); };
    const soft = cover(0.3), hard = cover(0.9), twice = cover(0.6, 2), once = cover(0.6); check(soft > 0.1 && hard > soft + 0.2 && hard < 1, 'by pressing', [soft, hard]); check(twice > once + 0.05, 'gone over', [once, twice]);
    const b = small(); b.lay(line([20, 60], [180, 60]), chalk()); check(mean(b, 40, 20, 160, 40) === 0, 'and nowhere else'); throws(() => chalk({ colour: 'mauve' }), /no chalk is 'mauve'/);
});
await test('it wears wide, breaks sharp, and hops', () => {
    const c = chalk({ turn: 400 }), was = c.wide; c.wear(300, 0.7); check(c.wide > was * 1.2, 'worn', c.wide); c.snap(); check(c.wide < was, 'broken', c.wide);
    const b = small(); b.lay(line([10, 60], [190, 60]), chalk({ edge: 6, worn: 6 }), { hop: 30 }); let gaps = 0, on = false; for (let x = 10; x < 190; x++) { const v = mean(b, x, 58, x + 1, 62) > 0.12; if (on && !v) gaps++; on = v; } check(gaps >= 5 && gaps <= 7, 'a dot every 30 mm', gaps);
});
await test('rubbed out, a ghost stays, paler each time; drawn as time goes it is the same line', () => {
    const b = small(), rub = (k) => b.wipe(line([10, 60], [190, 60], { fast: 900, p: 0.9 }), { clock: 10 + k * 5, leaves: 0.2 }); b.lay(line([20, 60], [180, 60], { p: 0.8 }), chalk()); const full = mean(b, 50, 58, 150, 62); rub(0); const one = mean(b, 50, 58, 150, 62); rub(1); const two = mean(b, 50, 58, 150, 62);
    near(one / full, 0.2, 0.04, 'the ghost it was told to leave'); check(two < one * 0.75 && two > 0, 'paler');
    const d = small(); d.lay(line([60, 10], [60, 110], { p: 0.9 }), chalk({ edge: 8, worn: 8 })); d.wipe(line([20, 60], [180, 60], { fast: 900, p: 0.9 })); const after = mean(d, 90, 50, 120, 70), far = mean(d, 150, 50, 175, 70); check(after > 0.0007 && far < 0.8 * after && far > 0, `grey where it was dragged to, less the further: ${after}, ${far}`);
    const w = line([20, 60], [180, 60]), A = small(), B = small(), ca = chalk(), cb = chalk(); A.lay(w, ca); for (let t = 0; t < w.seconds; t += 1 / 24) B.lay(w, cb, { from: t, to: Math.min(w.seconds, t + 1 / 24) }); near(mean(A, 30, 56, 170, 64), mean(B, 30, 56, 170, 64), 0.004, 'the same');
    const fast = small(); fast.lay(line([100, 10], [100, 110], { p: 0.8 }), chalk()); fast.wipe(line([10, 60], [190, 60], { fast: 6000, p: 0.9 }), { leaves: 0.2 }); check(mean(fast, 98, 50, 102, 70) < 0.5 * mean(fast, 98, 12, 102, 28), 'a quick hand leaves no gaps');
});
await test('seen: chalk is light, slate dark, a shadow between, and a frame outside', () => {
    const b = small(); b.lay(line([20, 60], [180, 60], { p: 1 }), chalk({ edge: 9, worn: 9 })); const W = 480, H = 270, see = (how = {}) => b.see({ at: [100, 60], wide: 240, ...how }, { width: W, height: H }), px = (p, x, y) => p[(Math.round((y - 60 + 67.5) * 2) * W + Math.round((x + 20) * 2)) * 4 + 1], plain = see(); let on = 0, off = 0; for (let x = 40; x < 160; x++) { on += px(plain, x, 60) / 120; off += px(plain, x, 30) / 120; }
    check(on > 130 && off < 70, 'light on dark', [on, off]); check(px(plain, -10, 60) > off, 'wood'); const dark = see({ shadows: reaching(100, 20) }); check(px(dark, 104, 23.5) < px(plain, 104, 23.5), 'the shadow of the chalk'); check(see({ open: 0 }).every((v, i) => i % 4 === 3 || v === 0), 'the lamp out');
    const s = shadow([[0, 0, 10, 0, 50, 0, 10, 0]]); near(s(25, 0), 1, 1e-6, 'within'); check(s(25, 40) === 0, 'without'); for (const pose of [reaching, rubbing, pointing]) check(pose(500, 400)(560, 460) > 0.5, 'a hand');
});
await test('heard: a knock as it lands, grain while it goes, a rattle if it hops, a breath if it is rubbed', () => {
    const w = line([0, 0], [600, 0], { fast: 500 }), x = chalking(w), R = 48000; check(x.every(Number.isFinite) && rms(x, 0, 0.01 * R) > 4 * rms(x, 0.3 * R, 1.1 * R), 'the knock'); check(rms(x, 0.3 * R, 1.1 * R) > 20 * rms(x, 1.35 * R, 1.5 * R), 'and nothing when it is gone');
    check(rms(chalking(line([0, 0], [600, 0], { fast: 900 })), 0.2 * R, 0.6 * R) > 1.15 * rms(x, 0.3 * R, 1.1 * R), 'quicker is louder'); const dots = chalking(w, { hop: 60 }); let hits = 0, quiet = 0; for (let i = 0; i < 1.2 * R; i += 240) { const v = rms(dots, i, i + 240); if (v > 0.0015 && quiet > 3) { hits++; quiet = 0; } else if (v < 0.0008) quiet++; } check(hits >= 7 && hits <= 11, 'ten hops in 600 mm', hits);
    const r = rubbed(w); check(rms(r) > 0 && rms(r) < rms(x), 'soft'); const s = snap({ high: 1.3 }); near(s.lands, 0.515, 0.01, 'as long as it falls'); check(rms(s.sound, s.lands * R, (s.lands + 0.03) * R) > 5 * rms(s.sound, 0.4 * R, 0.5 * R), 'and lands');
});
await test("a no is hummed in two, a yes in one", () => { const p = person(9, 'man'), dips = (says) => { const s = hum(p, { says, lead: 0 }), v = Array.from({ length: 100 }, (_, i) => s.effort(i * s.end / 100)); return v.slice(8, 90).some((q) => q < 0.05); }; check(dips('no') && !dips('yes'), 'the throat shuts between'); throws(() => hum(p, { says: 'maybe' }), /yes, go on, what, no/); });
done();
