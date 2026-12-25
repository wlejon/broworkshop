// lib/jazz: chords spelled right, time that is shared and swung, a bass that walks where the chords go,
// lines that land on them, hands that leave room, and sounds in tune that stop.
import { check, eq, near, throws, test, done } from '/lib/kit/test.js';
import { chart, chord, keyOf } from '/lib/jazz/changes.js';
import { feel, swingAt, swung } from '/lib/jazz/time.js';
import { best, figure, run, solo, walk } from '/lib/jazz/lines.js';
import { brushes, comp, voicing } from '/lib/jazz/hands.js';
import { bass, KIT, RATE } from '/lib/jazz/sounds.js';
import { hands, mix } from '/lib/jazz/trio.js';

const C = chart({ form: 'AB', chords: { A: 'Gm7 | C7 | Fmaj7 | D7b9', B: 'Gm7 C7 | F6 | Am7b5 | D7b9' }, tune: { A: [[0, 1, 'D5'], [3.5, 1.5, 'E5']] } }), pc = (k) => k % 12;

test('chords and forms', () => {
    eq(chord('D7b9').tones.join(), '2,6,9,0'); eq(chord('Bbm7').third, 1); check(chord('G7').pulls && !chord('Gmaj7').pulls, 'a dominant pulls'); eq(keyOf('Eb4'), 63);
    eq(C.beats, 32); eq(C.at(17.9).name, 'Gm7'); eq(C.at(18).name, 'C7'); eq(C.at(33).name, 'Gm7', 'round again'); eq(C.tune.length, 2); throws(() => chord('H7'), /no chord 'H7'/); throws(() => chart({ form: 'AX', chords: { A: 'C7' } }), /'X'/);
});
test('time: swung, shared, and each a little apart', () => {
    check(swingAt(120) > swingAt(240) && swingAt(300) >= 0.5, 'more even the faster'); near(swung(2.5, 0.66), 2.66, 1e-9); near(swung(2 + 1 / 3, 0.66), 2 + 1 / 3, 1e-9);
    const t = feel({ beats: 128, bpm: 160, seed: 5, players: { drums: {}, bass: { ahead: 0.008 }, piano: { late: 0.03 } } }), T = 60 / 160, gap = (p, b) => t.at(p, b) - t.at('drums', b), mean = (f) => { let s = 0; for (let b = 0; b < 128; b++) s += f(b); return s / 128; };
    near(t.at('drums', 128) - t.at('drums', 0), 128 * T, 1.2, 'the tempo is kept'); near(mean((b) => gap('bass', b)), -0.008, 0.004, 'the bass is before'); near(mean((b) => gap('piano', b)), 0.03, 0.005, 'the tune is after'); near(mean((b) => gap('piano', b + 0.5)), 0, 0.005, 'and with them off the beat');
    let far = 0; for (let b = 1; b < 128; b++) { check(t.at('bass', b) > t.at('bass', b - 1), 'in order'); far = Math.max(far, Math.abs(gap('bass', b))); } check(far > 0.009 && far < 0.04, `nobody is a clock, nobody is lost: ${far}`); throws(() => t.at('tuba', 0), /nobody here is 'tuba'/);
});
test('a bass walks', () => {
    for (const seed of [1, 2, 3]) {
        const w = walk(C, { from: 0, to: 64, seed }), on = w.filter((q) => !q.dead); eq(on.length, 64, 'a note to a beat'); let steps = 0, roots = 0, firsts = 0; for (let i = 0; i < on.length; i++) { const q = on[i]; check(q.key >= 28 && q.key <= 57, 'on the instrument'); if (i && Math.abs(q.key - on[i - 1].key) <= 2) steps++; if (i === 0 || C.at(q.at) !== C.at(q.at - 1)) { firsts++; if (pc(q.key) === C.at(q.at).root) roots++; } }
        check(roots / firsts > 0.8, `roots where chords begin: ${roots} of ${firsts}`); check(steps / 63 > 0.5, `mostly by step: ${steps}`);
    }
    eq(JSON.stringify(walk(C, { seed: 4 })), JSON.stringify(walk(C, { seed: 4 }))); check(walk(C, { two: () => true }).filter((q) => q.at % 2 === 0).length === 16, 'in two');
});
test('somebody says something', () => {
    const said = figure([{ at: 3.5, long: 1.5, key: 76 }, { at: 5.5, long: 0.5, key: 72 }, { at: 6, long: 0.5, key: 70 }]), plan = [{ at: 0.5, say: said, high: 74 }, { at: 4.5, say: said, high: 72 }, { at: 9, say: run(14, { seed: 3 }), high: [70, 82, 68], heat: 0.8 }], s = solo(C, { plan, seed: 2 }), L = s.slice(6), shape = (a) => Math.sign(a[1].key - a[0].key);
    eq(s.length, 6 + plan[2].say.length); eq(shape(s.slice(0, 3)), shape(s.slice(3, 6)), 'said again, it goes the same way'); let good = 0, strong = 0; for (const q of L) if (q.at % 1 === 0) { strong++; const a = C.at(q.at); if (a.tones.includes(pc(q.key)) || a.colors.includes(pc(q.key))) good++; } check(good / strong > 0.8, `on the beat it is of the chord: ${good} of ${strong}`);
    for (let i = 1; i < L.length - 1; i++) { const a = C.at(L[i].at); if (!a.scale.includes(pc(L[i].key)) && !a.tones.includes(pc(L[i].key))) eq(Math.abs(L[i + 1].key - L[i].key), 1, 'what is foreign leads on by a half step'); } check(L.every((q, i) => i < 5 || !(q.key === L[i - 4].key && L[i - 1].key === L[i - 5].key && L[i - 2].key === L[i - 4 - 2]?.key)), 'it does not go round in circles');
    eq(best(4, 60, 64, (i, k) => Math.abs(k - 60 - i), () => 0).join(), '60,61,62,63');
});
test('two hands under it', () => {
    const v = voicing(chord('C7')); check([4, 10].every((p) => v.some((k) => pc(k) === p)) && !v.some((k) => pc(k) === 0), 'third and seventh, no root'); const w = voicing(chord('Fmaj7'), v); check(v.reduce((s, k, i) => s + Math.abs(k - w[i]), 0) <= 10, 'the next is near');
    const lead = run(16, { seed: 1 }).map((q) => ({ ...q, at: q.at, key: 72, loud: 0.5 })), hit = comp(C, { from: 0, to: 32, lead, seed: 3 }); check(hit.length > 6 && hit.every((q, i) => !i || q.at >= hit[i - 1].at + hit[i - 1].long), 'one chord at a time');
    const d = brushes({ from: 0, to: 32, lead, seed: 1, breaks: [[16, 20]] }); check(!d.some((q) => q.at >= 16 && q.at < 20), 'a break is quiet'); check(d.filter((q) => q.what === 'hat').every((q) => q.at % 2 === 1), 'the foot is on two and four'); eq(d.filter((q) => q.what === 'sweep').length, 14);
});
test('sounds', () => {
    const at = (x, hz, a, b) => { let p = 0, q = 0; const i0 = a * RATE | 0, n = (b - a) * RATE | 0; for (let i = 0; i < n; i++) { const w = 2 * Math.PI * hz * i / RATE, h = 0.5 - 0.5 * Math.cos(2 * Math.PI * i / n); p += x[i0 + i] * h * Math.cos(w); q += x[i0 + i] * h * Math.sin(w); } return Math.hypot(p, q); }, level = (x, a, b) => { let t = 0; for (let i = a * RATE | 0; i < b * RATE; i++) t += (x[i] ?? 0) ** 2; return Math.sqrt(t / ((b - a) * RATE)); };
    for (const key of [31, 40, 52]) { const hz = 440 * 2 ** ((key - 69) / 12), x = bass({ key, loud: 0.6, long: 0.8 }); check(at(x, hz * 2, 0.1, 0.7) > at(x, hz * 2.12, 0.1, 0.7) * 2 && at(x, hz * 2, 0.1, 0.7) > at(x, hz * 1.88, 0.1, 0.7) * 2, `the bass is in tune at ${key}`); check(level(x, 0.95, 1.02) < level(x, 0.3, 0.5) / 5, 'and stops'); }
    for (const k in KIT) { const x = KIT[k]({ loud: 0.5, long: k === 'sweep' ? 0.75 : undefined }); check(x.every((v) => Number.isFinite(v) && Math.abs(v) < 1.5) && level(x, 0, 0.1) > 1e-3, k); }
    const s = KIT.sweep({ loud: 0.5, long: 0.8 }), parts = [0.15, 0.3, 0.45, 0.6].map((t) => level(s, t, t + 0.12)); check(Math.max(...parts) / Math.min(...parts) < 1.8, `a brush going round is steady: ${parts.map((v) => v.toFixed(3))}`);
});
test('all three', () => {
    const t = feel({ beats: 8, bpm: 160, players: { drums: {}, bass: {}, piano: { late: 0.03 } } }), right = [{ at: 0, long: 1, key: 74, loud: 0.5, crush: 73 }, { at: 1.5, long: 1, keys: [79, 74, 70], loud: 0.5 }], left = [{ at: 0, long: 1, keys: [53, 58], loud: 0.4 }], h = hands(t, { right, left }), top = h.filter((q) => q.key === 79)[0]; check(h.filter((q) => [74, 70].includes(q.key) && q.at > 0.4).every((q) => q.at > top.at), 'the top note leads'); eq(h.length, 7);
    const { ears, stems } = mix({ time: t, seconds: 3.4, piano: { right, left }, bass: walk(C, { to: 8 }), drums: brushes({ from: 0, to: 8, lead: right.map((q) => ({ key: 74, ...q })) }) }); eq(Object.keys(stems).join(), 'piano,bass,drums'); check(ears.every((x) => x.length === Math.round(3.4 * RATE) && x.every((v) => Number.isFinite(v) && Math.abs(v) < 2)), 'whole');
});
done('jazz');
