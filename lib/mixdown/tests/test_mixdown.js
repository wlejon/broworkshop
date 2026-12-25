// lib/mixdown, by what can be measured: levels, masking, sides, rooms, loudness. No sound is made.
import { check, done, eq, near, test, throws } from '/lib/kit/test.js';
import { measureLoudness } from '/lib/film/loudness.js';
import { perform } from '/lib/perform/index.js';
import { biquad, compress, filter, responseAt, truePeak } from '../dsp.js';
import { HALLS, Reverb, criticalDistance, hallNamed, kindOf, mix, mixScore, reverberationTime, seats, stemsOf, told, wetAt } from '../index.js';

const RATE = 48000, S = bro.score;
const db = (p) => 10 * Math.log10(p), power = (x) => x.reduce((a, v) => a + v * v, 0) / x.length;
const make = (seconds, fn) => Float32Array.from({ length: Math.round(seconds * RATE) }, (_, i) => fn(i / RATE, i));
const sine = (seconds, f, amp) => make(seconds, (t) => amp * Math.sin(2 * Math.PI * f * t));
function noise(seconds, amp, low, high) { let a = 12345; const x = make(seconds, () => { a = (Math.imul(a, 1664525) + 1013904223) >>> 0; return amp * (a / 2147483648 - 1); }); return filter(filter(x, biquad('highpass', low, RATE)), biquad('lowpass', high, RATE)); }
/** A voice-like tone: eight partials, a little vibrato. */
const tone = (seconds, f, amp) => make(seconds, (t) => { let v = 0; for (let n = 1; n <= 8; n++) v += Math.sin(2 * Math.PI * f * n * t + 0.3 * n * Math.sin(2 * Math.PI * 5 * t)) / n; return amp * v; });
const stem = (name, instrument, x, more) => Object.assign({ name, instrument, channels: [x], sampleRate: RATE }, more);
const sides = (m) => { let l = 0, r = 0; for (let i = 0; i < m.samples.length; i += 2) { l += m.samples[i] ** 2; r += m.samples[i + 1] ** 2; } return db(l) - db(r); };

await test('filters do what they say', () => {
    for (const [type, f, gain, at, want] of [['peak', 1000, -4, 1000, -4], ['peak', 1000, -4, 8000, 0], ['highpass', 200, 0, 50, -24], ['highshelf', 5000, -6, 15000, -6], ['lowshelf', 200, 3, 40, 3]]) {
        const c = biquad(type, f, RATE, gain, type === 'peak' ? 1.3 : undefined), told0 = responseAt(c, at, RATE), x = filter(sine(1, at, 0.5), c).subarray(RATE / 2);
        near(told0, want, 0.6, `${type} at ${at} Hz`);
        near(db(power(x) / 0.125), told0, 0.1, 'and so it is measured');
    }
    throws(() => biquad('comb', 100, RATE), /comb/);
});

await test('the bus compressor', () => {
    const x = sine(2, 500, Math.SQRT2 * 10 ** (-10 / 20)), did = compress([x], RATE, { threshold: -20, ratio: 2, knee: 6, attack: 0.03, release: 0.3 });
    near(did.most, 5, 0.3, 'ten over at 2 to 1');
    near(db(power(x.subarray(RATE))), -15, 0.3, 'as it comes out');
    eq(compress([sine(1, 500, 0.01)], RATE, { threshold: -20, ratio: 2 }).most, 0, 'what is soft is left alone');
});

await test('the peak between samples', () => {
    // A quarter of the rate, sampled beside its peaks.
    const x = make(0.05, (t, i) => 0.5 * Math.sin(Math.PI / 2 * i + Math.PI / 4));
    near(Math.max(...x), 0.3536, 0.001);
    near(truePeak([x]), 0.5, 0.01);
});

await test('halls ring as long as they say, and more from afar', () => {
    for (const name of Object.keys(HALLS)) {
        const hall = hallNamed(name), [l, r] = new Reverb(hall, RATE).run([Float32Array.of(1), Float32Array.of(0)], Math.round(RATE * hall.time * 1.5));
        near(l.reduce((a, v) => a + v * v, 0) + r.reduce((a, v) => a + v * v, 0), 1, 0.05, `${name} gives back what it takes`);
        const low = filter(filter(l.slice(), biquad('lowpass', 500, RATE)), biquad('highpass', 60, RATE));
        near(reverberationTime(low, RATE), hall.time, hall.time * 0.25, name);
        // In the small dry rooms too little lies between them to be told apart.
        if (hall.time > 1) check(reverberationTime(filter(l.slice(), biquad('highpass', 10000, RATE)), RATE) < hall.time * 0.95, 'the treble dies sooner');
        const rc = criticalDistance(hall);
        near(wetAt(hall, rc * 1.6) - wetAt(hall, rc * 0.8), 6.02, 0.01, 'twice as far, six decibels more');
    }
    throws(() => hallNamed('cellar'), /cellar/);
});

await test('where players sit', () => {
    const quartet = [['Violin I', 'violin'], ['Violin II', 'violin'], ['Viola', 'viola'], ['Cello', 'cello']].map(([name, instrument]) => ({ name, instrument }));
    eq(kindOf(quartet), 'quartet');
    const pans = seats(quartet, 'quartet').map((s) => s.pan);
    check(pans.every((p, i) => !i || p > pans[i - 1]), `from left to right: ${pans}`);
    const band = [{ name: 'Singer', instrument: 'voice' }, { name: 'Bass', instrument: 'bass guitar' }, { name: 'Drums', instrument: 'drums' }, { name: 'Piano', instrument: 'piano' }];
    eq(kindOf(band), 'band');
    const b = seats(band, 'band');
    check(Math.abs(b[0].pan) < 0.05 && Math.abs(b[1].pan) < 0.05 && Math.abs(b[2].pan) < 0.05 && Math.abs(b[3].pan) > 0.2, 'voice, bass and drums in the middle');
});

await test('a mix: masking, sides and loudness', async () => {
    const stems = [stem('Voice', 'voice', tone(8, 330, 0.03)), stem('Guitar', 'electric guitar', noise(8, 0.5, 250, 5000)), stem('Bass', 'bass guitar', tone(8, 55, 0.1))], was = stems.map((s) => s.channels[0].slice(0, 100).join());
    const m = await mix(stems, { target: -16 });
    console.log(told(m));
    eq(m.stems.map((s) => s.role), ['lead', 'harmony', 'bass']);
    check(m.masking.after < m.masking.before - 0.005, `${(m.masking.before * 100).toFixed(1)}% lost before, ${(m.masking.after * 100).toFixed(1)}% after`);
    check(m.masking.each[0].after < m.masking.each[0].before, 'the voice comes through');
    check(m.stems[1].eq.some((e) => e.type === 'peak' && e.gain < 0) && !m.stems[0].eq.some((e) => e.type === 'peak'), 'the guitar makes room, not the voice');
    check(m.stems.every((s) => s.eq.filter((e) => e.type === 'peak').length <= 3 && s.eq.every((e) => !e.gain || e.gain >= -4)), 'and no more than that');
    near(m.loudness.integrated, -16, 0.6, 'LUFS');
    const again = measureLoudness([m.samples.filter((_, i) => !(i & 1)), m.samples.filter((_, i) => i & 1)], RATE);
    near(again.integrated, m.loudness.integrated, 0.1, 'measured again');
    check(m.loudness.peak <= -1 + 1e-6 && again.peak <= 10 ** (-1 / 20) + 1e-6, `a peak of ${m.loudness.peak.toFixed(2)} dB`);
    check(m.samples.every(isFinite), 'whole numbers of sound');
    eq(stems.map((s) => s.channels[0].slice(0, 100).join()), was, 'the stems are as they were');
    eq(['gain', 'place', 'eq', 'masking', 'reverb', 'hall', 'bus', 'loudness'].filter((s) => !m.report.some((r) => r.step === s)), [], 'every step is told');
    check(m.report.every((r) => r.what && r.why), 'with its reason');
});

await test('what is asked for has the last word', async () => {
    const make1 = (more) => mix([stem('Flute', 'flute', tone(3, 600, 0.05))], Object.assign({ glue: false }, more));
    check(sides(await make1({ parts: { Flute: { pan: -0.5, reverb: -60 } } })) > 3, 'left');
    check(sides(await make1({ parts: { Flute: { pan: 0.5, reverb: -60 } } })) < -3, 'right');
    check(Math.abs(sides(await make1())) < 0.7, 'one player is in the middle');
    const near0 = await make1({ parts: { Flute: { distance: 1.5 } } }), far = await make1({ parts: { Flute: { distance: 6 } } });
    near(far.stems[0].reverb - near0.stems[0].reverb, 12.04, 0.05, 'four times as far');
    const own = await make1({ parts: { Flute: { eq: [{ type: 'peak', freq: 600, gain: -6, q: 1 }] } } });
    eq(own.stems[0].eq.length, 1, 'its own filters and no others');
    let wrong = '';
    try { await mix([stem('A', 'flute', tone(1, 400, 0.1)), Object.assign(stem('B', 'oboe', tone(1, 500, 0.1)), { sampleRate: 44100 })]); } catch (e) { wrong = e.message; }
    check(/44100/.test(wrong), 'two rates are not mixed');
});

await test('peaks are not flattened for a target', async () => {
    const clicks = make(6, (t, i) => (i % 24000 < 60 ? 0.9 * Math.sin(i % 24000 * 0.4) : 0)), m = await mix([stem('Block', 'drums', clicks)], { target: -8 });
    check(m.loudness.integrated < -9, `${m.loudness.integrated.toFixed(1)} LUFS`);
    check(m.loudness.limited < 5 && m.loudness.peak <= -1 + 1e-6, `held by ${m.loudness.limited.toFixed(1)} dB`);
    check(/target; more/.test(told(m)), 'and it says so');
});

await test('a score', async () => {
    const score = S.parse('@title Test\n@tempo 100\n@part Violin\nC5:4 E5 G5 E5 | A5:2 G5 | F5:4 E5 D5 F5 | E5:1 |]\n@part Viola\nE4:2 G4 | F4 E4 | A4 G4 | G4:1 |]\n@part Cello\nC3:4 G3 C3 G3 | F3:2 C3 | D3 G2 | C3:1 |]\n@part Violin II\nr:1 | r:1 | r:1 | r:1 |]');
    const performance = perform(score), stems = stemsOf(score, { performance });
    eq(stems.map((s) => s.name), ['Violin', 'Viola', 'Cello'], 'who plays nothing is left out');
    check(stems.every((s) => s.load().channels.length === 1 && power(s.load().channels[0]) > 0), 'dry and in the middle');
    const m = await mixScore(score, { performance, mix: { Viola: { gain: -3 } } });
    eq(m.kind, 'quartet');
    near(m.loudness.integrated, m.target, 1);
    check(m.stems[0].pan < -0.2 && m.stems[2].pan > 0.1, 'violin left, cello right');
    check(m.duration > performance.duration, 'the hall rings on');
    check(m.report.some((r) => r.step === 'gain' && r.stem === 'Viola' && /as asked/.test(r.why)), 'the viola as asked');
    // The mixer's sliders are heeded.
    score.parts[1].volume = 0.5;
    near((await mixScore(score, { performance, mix: { Viola: { gain: -3 } } })).stems[1].gain - m.stems[1].gain, -6.02, 0.05);
});

done('lib/mixdown');
