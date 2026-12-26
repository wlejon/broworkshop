// lib/hand: a hand that writes, what haste does to it, what a pen leaves on paper, and the desk it is seen on.
import { hand, through } from '/lib/hand/hand.js';
import { JOINED, PRINT, SIGNS } from '/lib/hand/letters.js';
import { PENS, sheet } from '/lib/hand/sheet.js';
import { desk, LIGHTS } from '/lib/hand/desk.js';
import { scratch } from '/lib/hand/scratch.js';
import { check, done, eq, near, test, throws } from '/lib/kit/test.js';

const lifts = (w) => { let n = w.press[0] ? 1 : 0; for (let i = 1; i < w.press.length; i++) if (w.press[i] && !w.press[i - 1]) n++; return n; };
const tall = (w) => { let a = 1e9, b = -1e9; w.press.forEach((p, i) => { if (p) { a = Math.min(a, w.y[i]); b = Math.max(b, w.y[i]); } }); return b - a; };
const rms = (x, a = 0, b = x.length) => { let s = 0; for (let i = a; i < b; i++) s += x[i] * x[i]; return Math.sqrt(s / (b - a)); };

await test('every letter, figure and stop is known to both hands', () => {
    const all = 'abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789.,:;!?\'"-–()&/'; for (const [style, own] of [['joined', JOINED], ['print', PRINT]]) { const h = hand({ style }); for (const ch of all) { check(h.knows(ch), `${style} knows ${ch}`); const w = h.write(ch); check(w.x.every(Number.isFinite) && w.press.some((p) => p > 0.1), `${style} writes ${ch}`); } eq(Object.keys(own).length, 52); }
    check(Object.keys(SIGNS).length > 20); throws(() => hand().write('ñ'), /does not know how to write 'ñ'/); throws(() => hand({ style: 'runes' }), /no style 'runes'/); eq(hand().write('don’t “ask”').x.length, hand().write('don\'t "ask"').x.length, 'a printer\'s quotes are written as a hand writes them');
});

await test('a way goes through its points, and is sharp only at corners', () => {
    const p = through([[0, 0], [10, 0, 1], [10, 10]], 0.2); check(p.some(([x, y]) => Math.hypot(x - 10, y) < 1e-6)); check(p.every(([x]) => x < 10.05), 'a corner does not swing out');
});

await test('a joined word is one line, a printed one is many; the dot comes when the word is done', () => {
    const w = hand({ break: 0, seed: 2 }).write('minimum'); eq(lifts(w), 3, 'the word, then its two dots'); check(lifts(hand({ style: 'print' }).write('minimum')) >= 9);
    let last = 0; w.press.forEach((p, i) => { if (p) last = i; }); check(w.x[last] < w.words[0].x + w.words[0].wide * 0.75, 'the hand went back for it');
});

await test('the same letter is never the same twice, and the same letter again is the same', () => {
    const h = hand({ seed: 3 }), a = h.write('noon noon'), [p, q] = a.words, n = Math.round((p.to - p.from) / a.step), at = (o, i) => { const k = Math.round(o.from / a.step) + i; return [a.x[k] - o.x, a.y[k] - o.y]; }; let far = 0; for (let i = 0; i < n; i++) { const u = at(p, i), v = at(q, i); far = Math.max(far, Math.hypot(u[0] - v[0], u[1] - v[1])); } check(far > 0.15, `${far} mm apart at most`);
    const b = h.write('noon noon'); check(b.x.every((v, i) => v === a.x[i]), 'the same seed'); check(h.write('noon noon', { seed: 9 }).x.some((v, i) => Math.abs(v - a.x[i]) > 0.05), 'another day');
});

await test('haste: quicker, flatter, and the pen leaves hairs between the letters', () => {
    const h = hand({ seed: 5, break: 0 }), slow = h.write('all the little hills', { haste: 0.7 }), fast = h.write('all the little hills', { haste: 2.4 }); check(fast.seconds < slow.seconds * 0.45, `${slow.seconds} s, ${fast.seconds} s`); check(tall(fast) < tall(slow) * 0.97, 'what is tall gets shorter'); check(lifts(fast) < lifts(slow), `${lifts(slow)} and ${lifts(fast)} times down`);
    const more = h.write('one two three four five six', { haste: [0.8, 2] }).words; check((more[0].to - more[0].from) / 3 > (more[5].to - more[5].from) / 3, 'faster as it goes');
    let most = 0; for (let i = 1; i < slow.x.length; i++) if (slow.press[i]) most = Math.max(most, Math.hypot(slow.x[i] - slow.x[i - 1], slow.y[i] - slow.y[i - 1]) / slow.step); check(most < 200 && most > 15, `${most} mm a second at most: a hand's speed`);
});

await test('lines, steps in, striking out, and going to the pot', () => {
    const h = hand({ size: 2.5 }), w = h.write('one two three four five six seven eight nine ten\n\tnew ~~wrong~~ right', { wide: 60, dip: 50 }); check(w.lines >= 3); check(w.words.every((q) => q.x + q.wide < 66), 'inside the width'); const n = w.words.find((q) => q.text === 'new'); near(n.x, 12.5, 0.01, 'a step in'); check(w.words.find((q) => q.text === 'wrong').struck);
    check(w.dips.length >= 2, `${w.dips.length} times`); for (const d of w.dips.slice(1)) { const i = Math.round((d - 0.6) / w.step); check(!w.press[i], 'in the air on its way'); }
});

await test('ink: darker where slow, thinner as the nib runs dry, dark again from the pot', () => {
    const line = (fast, long = 60) => { const n = Math.round(long / fast / 0.004); return { x: Float32Array.from({ length: n }, (_, i) => 5 + i * fast * 0.004), y: new Float32Array(n).fill(5), press: new Float32Array(n).fill(0.5), step: 0.004, seconds: n * 0.004, dips: [0] }; };
    const laid = (w, pen, o) => { const s = sheet({ wide: 70, high: 10, per: 10 }); const rows = s.lay(w, pen, o); return { s, rows, sum: s.deep.reduce((a, b) => a + b, 0) }; }; const slow = laid(line(10), PENS.fountain), fast = laid(line(120), PENS.fountain); check(slow.sum > fast.sum * 1.3, `${slow.sum} and ${fast.sum}`); check(slow.rows[0] >= 30 && slow.rows[1] <= 70 && slow.rows[1] > 50, slow.rows.join());
    const dry = laid(line(30), { ...PENS.dip, holds: 60 }), at = (s, x) => { let m = 0; for (let y = 0; y < s.H; y++) m += s.deep[y * s.W + x * 10]; return m; }; check(at(dry.s, 60) < at(dry.s, 8) * 0.75, 'less at the end'); const again = laid({ ...line(30), dips: [0, 1] }, { ...PENS.dip, holds: 60 }); check(at(again.s, 37) > at(dry.s, 37) * 1.1, 'filled at half way');
    const parts = sheet({ wide: 70, high: 10, per: 10 }), w = line(30); for (let t = 0; t < w.seconds; t += 1 / 24) parts.lay(w, PENS.fountain, { from: t, to: Math.min(w.seconds, t + 1 / 24) }); near(parts.deep.reduce((a, b) => a + b, 0) / laid(w, PENS.fountain).sum, 1, 0.002, 'frame by frame is the same line');
    const soft = laid({ ...line(30), press: new Float32Array(500).fill(0.25) }, PENS.pencil).s, hard = laid(line(30), PENS.pencil).s, holes = (s) => { let n = 0; for (let x = 100; x < 600; x++) if (s.deep[50 * s.W + x] < 0.05) n++; return n; }; check(holes(soft) > holes(hard) && holes(soft) > 50, `pencil leaves the hollows of the grain: ${holes(soft)}, ${holes(hard)}`);
});

await test('a broad nib is thick one way and thin the other', () => {
    const go = (dx, dy) => { const s = sheet({ wide: 20, high: 20, per: 10 }), n = 100; s.lay({ x: Float32Array.from({ length: n }, (_, i) => 10 + dx * (i / n - 0.5) * 10), y: Float32Array.from({ length: n }, (_, i) => 10 + dy * (i / n - 0.5) * 10), press: new Float32Array(n).fill(0.6), step: 0.004, seconds: n * 0.004 }, PENS.broad); return s.deep.filter((v) => v > 0.1).length; }, c = Math.cos(40 * Math.PI / 180), s = Math.sin(40 * Math.PI / 180); check(go(s, c) > go(c, -s) * 2.5, `${go(s, c)}, ${go(c, -s)}`);
});

await test('the desk: the pen is where the line ends, it shades the paper, wet ink shines and dries', () => {
    const s = sheet({ wide: 100, high: 60, per: 12 }), w = hand({ size: 4 }).write('moon', { at: [30, 30] }), t = w.words[0].to - 0.3; s.lay(w, PENS.dip, { to: t }); const d = desk([{ sheet: s, at: [0, 0], turn: 0 }]), p = d.held(w, t, 0), k = Math.round(t / w.step); near(p.tip[0], w.x[k] - 50, 0.01); near(p.tip[1], 30 - w.y[k], 0.01); near(p.tip[2], 0, 0.01); check(d.held(w, w.seconds + 1, 0).tip[2] > 2, 'lifted when it is done');
    const size = { width: 320, height: 180, samples: 8 }, view = { eye: [0, -110, 90], look: [0, 0, 0], ...LIGHTS.lamp }, mean = (o) => { const { pixels } = d.see({ ...view, ...o }, size); let m = 0; for (let i = 0; i < pixels.length; i += 4) m += pixels[i] + pixels[i + 1] + pixels[i + 2]; return m / pixels.length; }; const bare = mean({ now: 1e5 }); check(bare > 20 && bare < 180, `${bare}`); check(mean({ now: 1e5, pen: p }) < bare - 2, 'the pen and its shade');
    // Seen from where it mirrors the lamp.
    const on = (now) => { const q = [w.words[0].x + 6 - 50, 1, 0], l = LIGHTS.lamp.light.map((v, i) => v - q[i]), f = 0.32, { pixels } = d.see({ ...LIGHTS.lamp, eye: [q[0] - l[0] * f, q[1] - l[1] * f, l[2] * f], look: q, fov: 10, lens: 0, now }, size); let dark = 0; for (let i = 0; i < pixels.length; i += 4) if (pixels[i] < 70) dark++; return dark; }; const wet = on(t), dry = on(1e5); check(dry > 200 && wet < dry * 0.9, `dark dots wet ${wet}, dry ${dry}`);
    d.destroy(); throws(() => desk([], { table: 'glass' }), /no table 'glass'/);
});

await test('what it sounds like: only when it touches, louder in haste', () => {
    const h = hand({ seed: 2 }), a = h.write('listen', { haste: 0.8 }), b = h.write('listen', { haste: 2 }), x = scratch(a), y = scratch(b); check(x.every(Number.isFinite)); eq(x.length, Math.round(a.seconds * 48000)); const loud = (w, s) => rms(s, Math.round(w.words[0].from * 48000), Math.round(w.words[0].to * 48000)); check(loud(b, y) > loud(a, x) * 1.5, `${loud(a, x)}, ${loud(b, y)}`); check(rms(x, x.length - 1500) < loud(a, x) * 0.2, 'then it is quiet'); throws(() => scratch(a, { of: 'quill' }), /no pen of 'quill'/);
});

done();
