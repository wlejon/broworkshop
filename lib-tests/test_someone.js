// What a person handling things promises (lib/foley/someone.js) and what is heard of a scene (lib/foley/stage.js).
//
// Run: bro-headless --grant files,declared lib-tests lib-tests/test_someone.js
import { createFloor, someone } from '/lib/foley/someone.js';
import { attended, createStage, throughDoor } from '/lib/foley/stage.js';
import { cup, knock, panel } from '/lib/foley/touch.js';
import { check, done, test, throws } from '/lib/kit/test.js';

const RATE = 48000, peak = (x) => x.reduce((m, v) => Math.max(m, Math.abs(v)), 0), rms = (x, a = 0, b = x.length / RATE) => { let s = 0; const i0 = Math.round(a * RATE), i1 = Math.min(x.length, Math.round(b * RATE)); for (let i = i0; i < i1; i++) s += x[i] ** 2; return Math.sqrt(s / Math.max(1, i1 - i0)); };
const both = (x) => { const s = new Float32Array(x.length * 2); x.forEach((v, i) => { s[i * 2] = s[i * 2 + 1] = v; }); return { samples: s, sampleRate: RATE, channels: 2 }; }, height = (x) => bro.ear.measure(both(x)).centroidHz;
/** The share of a sound that is above 2 kHz. */
const high = (x) => { const k = 1 - Math.exp(-2 * Math.PI * 2000 / RATE); let a = 0, b = 0, s = 0, all = 0; for (const v of x) { a += (v - a) * k; b += (v - a - b) * k; s += (v - a - b) ** 2; all += v * v; } return Math.sqrt(s / all); };
const glass = cup(), table = panel({ long: 1, wide: 0.4 }), her = () => someone({ kg: 58, seed: 3 });

test('with care a thing is quieter, duller, and set down in more touches over longer', () => {
    const a = her().put(glass, table, { care: 0, seed: 1 }), b = her().put(glass, table, { care: 0.95, seed: 1 }), span = (p) => p.touches.at(-1).at - p.touches[0].at;
    check(peak(b.sound) < peak(a.sound) * 0.2 && peak(b.sound) > 1e-5, `${peak(a.sound)} and ${peak(b.sound)}`); check(high(b.sound) < high(a.sound) * 0.85, `${high(a.sound)} and ${high(b.sound)} of it is high`);
    check(b.touches.length > a.touches.length && span(b) > 2 * span(a), `${a.touches.length} in ${span(a)}, ${b.touches.length} in ${span(b)}`);
    const levels = [0, 0.3, 0.6, 0.9].map((care) => peak(her().put(glass, table, { care, seed: 2 }).sound)); check(levels.every((v, i) => !i || v < levels[i - 1]), `each care quieter than the last: ${levels}`);
});
test('it is held until it is still: it rings less long', () => {
    const tail = (care) => { const p = her().put(glass, table, { care, seed: 4 }), k = Math.round(p.at * RATE); return rms(p.sound, k / RATE + 0.12, k / RATE + 0.2) / peak(p.sound.subarray(k, k + 2400)); };
    const x = knock(glass, table, { speed: 0.1, held: [0.01, 0.01] }), y = knock(glass, table, { speed: 0.1, held: [0.14, 0.05] }); check(rms(y, 0.1, 0.3) < rms(x, 0.1, 0.3) * 0.3, `${rms(x, 0.1, 0.3)} ${rms(y, 0.1, 0.3)}, ${tail(0)} ${tail(0.95)}`);
});
test('a loose board creaks under a slow foot in single slips, and only where it is loose', () => {
    const floor = createFloor({ loose: [{ x: 0.5, much: 1 }] }), h = her(), slow = h.foot(floor, { x: 0.5, care: 0.9, seed: 1 }), quick = h.foot(floor, { x: 0.5, care: 0, seed: 1 }), firm = h.foot(floor, { x: -1, care: 0.9, seed: 1 }), slips = (f) => f.touches.filter((t) => t.what === 'board'), last = (f) => slips(f).at(-1).at - slips(f)[0].at;
    check(slips(slow).length > 15 && slips(firm).length === 0, `${slips(slow).length}, firm ${slips(firm).length}`); check(last(slow) > 4 * last(quick), `${last(slow)} s against ${last(quick)}`);
    check(rms(slow.sound, 0.2, 0.7) > 4 * rms(firm.sound, 0.2, 0.7), `${rms(slow.sound, 0.2, 0.7)} against ${rms(firm.sound, 0.2, 0.7)}`); check(peak(firm.sound) < 0.3 * peak(h.foot(floor, { x: -1, care: 0, seed: 1 }).sound), 'on a firm one care is quiet');
});
test('a sleeve is heard while the arm goes and most when it is quickest', () => {
    const v = (t) => (t > 0.5 && t < 1.3 ? 1.2 * Math.sin(Math.PI * (t - 0.5) / 0.8) ** 2 : 0), s = her().sleeve(v, { seconds: 2, seed: 2 }).sound;
    check(rms(s, 0.75, 1.05) > 3 * rms(s, 0.5, 0.62) && rms(s, 1.5, 2) < 0.02 * rms(s, 0.75, 1.05), `${[rms(s, 0.5, 0.62), rms(s, 0.75, 1.05), rms(s, 1.5, 2)]}`);
    const thick = someone({ coat: 1 }).sleeve(v, { seconds: 2, seed: 2 }).sound, thin = someone({ coat: 0 }).sleeve(v, { seconds: 2, seed: 2 }).sound; check(height(thin) > 1.3 * height(thick), 'silk is higher than a duffel coat');
});
test('everything is whole, and the same for a seed', () => {
    const floor = createFloor(), make = () => { const h = her(); return [h.put(glass, table, { slide: 0.05 }), h.take(glass, table), h.letGo([glass, glass], floor.boards), h.foot(floor), h.breath(), h.breath({ inward: true }), h.sleeve(() => 0.5)]; }, a = make(), b = make();
    check(a.every((p) => p.sound.every(Number.isFinite) && peak(p.sound) > 1e-5), 'each sounds'); check(a.every((p, i) => p.sound.length === b[i].sound.length && p.sound.every((v, k) => v === b[i].sound[k])), 'the same');
});
test('what matters less gives way, what is repeated tires, and what is far off in time does neither', () => {
    const g = attended([{ at: 1, long: 0.1, matter: 0.2 }, { at: 1.1, long: 0.1, matter: 1 }, { at: 9, long: 0.1, matter: 0.2 }]); check(g[0] < 0.6 && g[1] === 1 && g[2] === 1, `${g}`);
    const s = attended(Array.from({ length: 6 }, (_, i) => ({ at: i * 0.5, long: 0.05, kind: 'step', matter: 0.3 }))); check(s[0] === 1 && s[3] < s[1] && s[1] < 1, `${s}`);
    const r = attended([0, 0.5, 1, 40].map((at) => ({ at, long: 0.05, kind: 'step', matter: 0.3 }))); check(r[3] > r[2], `after a rest it is heard again: ${r}`);
});
test('a sigh starts at once and dies away, with a voice in it that a breath has not', () => {
    const h = her(), sigh = h.breath({ seconds: 1, mouth: 0.8, strong: 1, seed: 4 }).sound, soft = h.breath({ seconds: 1, mouth: 0.8, strong: 0.5, seed: 4 }).sound;
    check(rms(sigh, 0.05, 0.25) > 3 * rms(sigh, 0.6, 0.8), `${rms(sigh, 0.05, 0.25)} then ${rms(sigh, 0.6, 0.8)}`);
    // Her voice is about 210 Hz: much there against what lies under it.
    const at = (x, hz) => { let a = 0, b = 0; for (let i = 2400; i < 9600; i++) { const w = 2 * Math.PI * hz * i / RATE; a += x[i] * Math.cos(w); b += x[i] * Math.sin(w); } return Math.hypot(a, b); }, best = (x) => Math.max(...Array.from({ length: 21 }, (_, i) => at(x, 180 + 4 * i))) / rms(x, 0.05, 0.2);
    check(best(sigh) > 2 * best(soft), `${best(sigh)} against ${best(soft)}`);
});
await test('a stage puts a sound where and when it is, and a shut door takes its height', async () => {
    // (Low tones go round a head: the side is told by a tick.)
    const x = knock(glass, table, { speed: 0.5 }), tick = Float32Array.from({ length: 480 }, (_, i) => Math.sin(i * 0.5) * Math.exp(-i / 90)), stage = createStage({ seconds: 3, size: [5, 2.6, 4], ear: [0, 1.5, 1], next: { size: [3, 2.6, 3], door: [0, 1.1, -1.8], open: (t) => (t > 1.5 ? 1 : 0) } });
    stage.put(tick, 0.2, [2, 1.5, 0.5]); stage.put(tick, 1, [0, 0.8, 0], { next: true }); stage.put(tick, 2, [0, 0.8, 0], { next: true });
    const { ears: [l, r], heard } = await stage.hear(), part = (a, b) => l.slice(a * RATE, b * RATE);
    check(rms(l, 0, 0.19) < 1e-7 && rms(r, 0.2, 0.3) > 1.2 * rms(l, 0.2, 0.3), `at its time, on its side: ${[rms(l, 0, 0.19), rms(l, 0.2, 0.3), rms(r, 0.2, 0.3)]}`); check(rms(l, 1, 1.4) < 0.5 * rms(l, 2, 2.4) && height(part(1, 1.4)) < 0.95 * height(part(2, 2.4)), `${rms(l, 1, 1.4)}, ${height(part(1, 1.4))} Hz shut, ${rms(l, 2, 2.4)}, ${height(part(2, 2.4))} open`); check(heard.length === 3, 'and says what was heard');
    check(peak(throughDoor(x, 1).map((v, i) => v - x[i])) < 1e-9, 'an open door is none'); throws(() => createStage({ seconds: 1, size: [3, 3, 3] }).put(x, 0, [0, 0, 0], { next: true }), /no next room/);
});
done('someone');
