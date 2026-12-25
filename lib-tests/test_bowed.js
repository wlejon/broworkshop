// lib/orchestra/bowed.js: strings that slip once a turn and in tune, brighter when louder, bows that turn without a hole and
// lift where they should, vibrato that comes late, hands that do not leap, slurs no longer than an arm.
import { check, eq, near, test, done } from '/lib/kit/test.js';
import { string, rub, weigh, fingering, bowed, BOWED, FAST } from '/lib/orchestra/bowed.js';
import { line, INSTRUMENTS, RATE } from '/lib/orchestra/player.js';
import { parse } from '/lib/score/score.js';
import { rehearse } from '/lib/orchestra/ensemble.js';
import { play, QUARTET, CHAMBER } from '/lib/orchestra/orchestra.js';

const hzOf = (key) => 440 * 2 ** ((key - 69) / 12), level = (x, a, b, rate = RATE) => { let t = 0; const n = Math.round((b - a) * rate), i0 = Math.round(a * rate); for (let i = 0; i < n; i++) t += x[i0 + i] ** 2; return 10 * Math.log10(t / n + 1e-12); };
const part = (x, hz, a, n, rate = RATE) => { let c = 0, s = 0; for (let i = 0; i < n; i++) { const h = 0.5 - 0.5 * Math.cos(2 * Math.PI * i / n), w = 2 * Math.PI * hz * i / rate; c += x[a + i] * h * Math.cos(w); s += x[a + i] * h * Math.sin(w); } return Math.hypot(c, s) / n; };
// Cents off `hz` where a sound is most like itself some turns on.
const cents = (x, hz, a, turns = 3) => { let best = -2, at = 0; const n = 6000; for (let c = -70; c <= 70; c += 2) { const lag = RATE / hz * 2 ** (-c / 1200) * turns; let u = 0, v = 0, w = 0; for (let i = 0; i < n; i++) { const j = a + i + lag, k = Math.floor(j), q = x[k] + (x[k + 1] - x[k]) * (j - k), p = x[a + i]; u += p * q; v += p * p; w += q * q; } const s = u / Math.sqrt(v * w + 1e-20); if (s > best) { best = s; at = c; } } return at; };

test('a string slips once a turn, if the bow is neither too light nor too heavy', () => {
    const go = (press) => { const hz = hzOf(62), n = 96, x = new Float32Array(FAST), s = string({ dull: 0.4 }), at = (i) => ({ turn: FAST / hz, beta: 0.08, speed: 0.15 * Math.min(1, i / 60), weight: weigh(press, 0.15, 0.08), keep: 0.99 }); let slips = 0; for (let i = 0; i < 1000; i++) { const t = rub(s, x, i * n, n, at(i), at(i + 1), 0); if (i >= 600) slips += t; } return { turns: slips / (400 * n / FAST * hz), x, hz }; };
    const good = go(0.5); near(good.turns, 1, 0.03, 'once a turn'); const h = [1, 2, 3, 4].map((k) => part(good.x, good.hz * k, FAST / 2, 24000, FAST)); for (const k of [2, 3, 4]) near(20 * Math.log10(h[k - 1] / h[0]), -20 * Math.log10(k), 1.5, `harmonic ${k} falls as a corner running round a string has it`);
    check(go(0.03).turns > 1.5, 'too light, it slips more than once'); check(Math.abs(go(4).turns - 1) > 0.05, 'too heavy, it is no note');
});
test('every one of them is in tune, all over, soft and loud', () => {
    for (const name in BOWED) { const I = INSTRUMENTS[name]; for (let key = I.low; key <= I.high; key += 7) for (const loud of [0.3, 0.75]) { const x = line(name, [{ at: 0.05, end: 1.5, key, loud, vib: 0 }], { seconds: 1.6, seed: key }), off = cents(x, hzOf(key), Math.round(0.7 * RATE)); check(x.every(Number.isFinite), `${name} ${key}: numbers`); check(Math.abs(off) <= 26, `${name} ${key} at ${loud}: ${off} cents off`); check(level(x, 0.7, 1.1) > -52, `${name} ${key} at ${loud} speaks`); } }
});
test('loud is bright as well, and nobody wrote that it should be', () => {
    const top = (loud) => { const x = line('cello', [{ at: 0.05, end: 1.5, key: 50, loud, vib: 0 }], { seconds: 1.6 }), hz = hzOf(50); let lo = 0, hi = 0; for (let k = 1; k <= 24; k++) { const e = part(x, hz * k, 33600, 14400) ** 2; if (k < 5) lo += e; else if (k > 9) hi += e; } return 10 * Math.log10(hi / lo); }; check(top(0.9) > top(0.2) + 0.5, `${top(0.2).toFixed(1)} dB soft, ${top(0.9).toFixed(1)} loud`);
});
test('a bow turns without a hole, and comes off where it is told', () => {
    const two = (more) => line('violin', [{ at: 0.1, end: 1.15, key: 67, loud: 0.6, ...more }, { at: 1.2, end: 2.2, key: 69, loud: 0.6 }], { seconds: 2.6, seed: 4 }), dip = (x) => { let low = 0; for (let t = 1.05; t < 1.3; t += 0.01) low = Math.min(low, level(x, t, t + 0.02)); return low - level(x, 0.5, 0.8); };
    const on = dip(two({})), off = dip(two({ end: 0.95, lift: true })); check(on > -30, `turned: ${on.toFixed(0)} dB at the turn`); check(off < on - 3, `lifted: ${off.toFixed(0)} dB`);
});
test('one stroke is one arc, and vibrato comes to a note that lasts', () => {
    const x = line('viola', [{ at: 0.1, end: 3.1, key: 60, loud: 0.6 }], { seconds: 3.6, seed: 2 }); check(level(x, 1.3, 1.7) > level(x, 0.2, 0.35) + 2 && level(x, 1.3, 1.7) > level(x, 2.9, 3.05) + 2, 'it swells and gives way');
    const sway = (a) => { const v = []; for (let t = a; t < a + 0.4; t += 0.02) { let c = 0, s = 0; const n = 2400, i0 = Math.round(t * RATE), hz = hzOf(60) * 3; const ph = [0, 1200].map((d) => { c = 0; s = 0; for (let i = 0; i < n; i++) { const w = 2 * Math.PI * hz * (i + d) / RATE, h = 0.5 - 0.5 * Math.cos(2 * Math.PI * i / n); c += x[i0 + d + i] * h * Math.cos(w); s -= x[i0 + d + i] * h * Math.sin(w); } return Math.atan2(s, c); }); let d = ph[1] - ph[0]; while (d > Math.PI) d -= 2 * Math.PI; while (d < -Math.PI) d += 2 * Math.PI; v.push(d); } return Math.max(...v) - Math.min(...v); };
    check(sway(2.0) > sway(0.15) * 1.3, `at first ${sway(0.15).toFixed(2)}, later ${sway(2.0).toFixed(2)}`);
});
test('a hand keeps its place', () => {
    const run = [67, 69, 71, 72, 74].map((key, i) => ({ at: i, end: i + 1, key, slur: i > 0 })), on = fingering('violin', run); check(new Set(on).size <= 2, `on strings ${on}`); on.forEach((s, i) => check(run[i].key >= BOWED.violin.strings[s], 'the string goes so low'));
    eq(fingering('cello', [{ at: 0, end: 1, key: 36 }]).join(), '0', 'there is but one string for a low C'); check(fingering('violin', [{ at: 0, end: 2, key: 69 }])[0] === 1, 'a long A is not played open'); eq(bowed('violin', [], { seconds: 0.1, I: INSTRUMENTS.violin }).length > 0, true);
});
test('a slur longer than an arm is taken in more bows, and a comma lifts them', () => {
    const s = parse('tempo: "Adagio" 1/4 = 54\nkey: 0\ntime: 4/4\nplayers: vn1 vn2 va vc\n\nvn1: c5/2("solo"\\p d5 | e5 f5 | g5 f5 | e5 d5), | c5/1 |\nvn2: g4/1\\pp | g4/1 | g4/1 | g4/1, | e4/1 |\nva: e4/1\\pp | e4/1 | e4/1 | f4/1, | g3/1 |\nvc: c3/1\\pp | c3/1 | c3/1 | b2/1, | c3/1 |');
    const r = rehearse(s, QUARTET, { seed: 2 }), v = r.players[0].notes; let from = 0; v.forEach((q, i) => { if (!q.slur) from = q.at; check(q.end - from < INSTRUMENTS.violin.bow * 1.8, `no bow lasts ${(q.end - from).toFixed(1)} s`); }); check(v.slice(1, 8).some((q) => !q.slur) && v.slice(1, 8).some((q) => q.slur), 'it turns, but not at every note'); check(r.players.every((p) => p.notes.some((q) => q.lift)), 'all four take breath');
    const { ears } = play(s, { seats: QUARTET, room: CHAMBER, seed: 2 }); check(ears.every((x) => x.every(Number.isFinite)) && level(ears[0], 2, 6) > -60, 'and are heard in their room');
});
done('bowed');
