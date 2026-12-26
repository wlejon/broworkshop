// What lib/orchestra/guitar.js promises: six strings that ring until they are stopped, and hands that play them.
//
// Run: bro-headless --grant files,declared lib-tests lib-tests/test_guitar.js
import { guitar, pick } from '/lib/orchestra/guitar.js';
import { hz } from '/lib/sing/voice.js';
import { check, done, test, throws } from '/lib/kit/test.js';

const RATE = 48000, OPEN = [64, 59, 55, 50, 45, 40];
const rms = (x, a, b) => { let s = 0; const i = Math.round(a * RATE), j = Math.round(b * RATE); for (let k = i; k < j; k++) s += x[k] * x[k]; return Math.sqrt(s / (j - i)); };
/** How much of one tone there is about a time. */
const tone = (x, f, at, long = 0.2) => { let re = 0, im = 0; const n = Math.round(long * RATE), a = Math.round(at * RATE); for (let i = 0; i < n; i++) { const w = 0.5 - 0.5 * Math.cos(2 * Math.PI * i / n), p = 2 * Math.PI * f * i / RATE; re += x[a + i] * w * Math.cos(p); im += x[a + i] * w * Math.sin(p); } return 4 * Math.hypot(re, im) / n; };
const cents = (x, key, at) => { let best = 0, c = 0; for (let k = -40; k <= 40; k += 2) { const v = tone(x, hz(key) * 2 ** (k / 1200), at, 0.6); if (v > best) { best = v; c = k; } } return c; };
const one = (string, fret, more = {}) => ({ at: 0.1, string, fret, loud: 0.5, finger: string > 3 ? 'p' : 'm', ...more });

test('every string is in tune, open and stopped', () => {
    for (let s = 1; s <= 6; s++) for (const fret of [0, 5]) { const c = cents(guitar([one(s, fret)], { seconds: 1.2 }).bridge, OPEN[s - 1] + fret, 0.3); check(Math.abs(c) <= 6, `string ${s} fret ${fret}: ${c} cents`); }
});
test('high tones die before low ones, and thick strings ring longer', () => {
    const { bridge: x } = guitar([one(1, 0)], { seconds: 3 }), f = hz(64), low = tone(x, f, 1.5) / tone(x, f, 0.2), high = tone(x, 6 * f, 1.5) / tone(x, 6 * f, 0.2); check(high < 0.3 * low, `${high} ${low}`);
    const thick = guitar([one(6, 0)], { seconds: 3 }).bridge; check(rms(thick, 2, 2.5) / rms(thick, 0.2, 0.7) > rms(x, 2, 2.5) / rms(x, 0.2, 0.7));
});
test('taken in the middle a string has no even tones', () => {
    const f = hz(55), at = (where) => { const x = guitar([one(3, 0, { where })], { seconds: 0.6 }).bridge; return tone(x, 2 * f, 0.15) / tone(x, f, 0.15); }; check(at(0.325) < 0.12 * at(0.12), `${at(0.325)} ${at(0.12)}`);
});
test('harder is brighter as well as louder', () => {
    const [soft, hard] = [0.2, 0.8].map((loud) => guitar([one(2, 0, { loud })], { seconds: 0.6 }).bridge), f = hz(59); check(rms(hard, 0.12, 0.4) > 2.5 * rms(soft, 0.12, 0.4)); check(tone(hard, 9 * f, 0.12, 0.1) / tone(hard, f, 0.12, 0.1) > 1.3 * tone(soft, 9 * f, 0.12, 0.1) / tone(soft, f, 0.12, 0.1));
});
test('a string has one note at a time, two strings have two', () => {
    const both = guitar([one(2, 1), one(3, 0, { at: 0.5 })], { seconds: 1.5, answers: 0 }).bridge, same = guitar([one(3, 5), one(3, 0, { at: 0.5 })], { seconds: 1.5, answers: 0 }).bridge;
    check(tone(both, hz(60), 0.8) > 0.02 && tone(same, hz(60), 0.8) < 0.05 * tone(both, hz(60), 0.8), `${tone(both, hz(60), 0.8)} ${tone(same, hz(60), 0.8)}`);
});
test('a touch stops it, a hammer, a pull and a slide change it', () => {
    const plain = guitar([one(2, 0)], { seconds: 1.5, answers: 0 }).bridge, stopped = guitar([one(2, 0), { at: 0.5, string: 2, how: 'stop' }], { seconds: 1.5, answers: 0 }).bridge; check(rms(stopped, 0.8, 1.2) < 0.02 * rms(plain, 0.8, 1.2), 'stopped');
    for (const how of ['hammer', 'pull', 'slide']) { const x = guitar([one(2, 2), { at: 0.5, string: 2, fret: 4, how }], { seconds: 1.5 }).bridge; check(tone(x, hz(63), 0.8) > 8 * tone(x, hz(61), 0.8), `${how} ${tone(x, hz(63), 0.8)} ${tone(x, hz(61), 0.8)}`); }
});
test('strings nobody touches answer', () => {
    const f = hz(52), silent = guitar([one(4, 2), { at: 0.6, string: 4, how: 'stop' }], { seconds: 1.6, answers: 0 }).bridge, answered = guitar([one(4, 2), { at: 0.6, string: 4, how: 'stop' }], { seconds: 1.6 }).bridge;   // E3 is in the low E string
    check(tone(answered, f, 1.1) > 5 * tone(silent, f, 1.1), `${tone(answered, f, 1.1)} ${tone(silent, f, 1.1)}`); check(tone(answered, f, 1.1) < 0.15 * tone(answered, f, 0.2), 'and quietly');
});
test('a winding squeaks and a smooth string does not', () => {
    const { bridge } = guitar([{ at: 0.1, string: 5, how: 'squeak', from: 3, to: 2, over: 0.12, loud: 1 }], { seconds: 0.5 }); check(rms(bridge, 0.12, 0.2) > 1e-4 && rms(bridge, 0.35, 0.45) < 0.01 * rms(bridge, 0.12, 0.2));
    throws(() => guitar([{ at: 0.1, string: 2, how: 'squeak', from: 3, to: 2 }], { seconds: 0.5 }), /smooth/);
});
test('the hands: thumb below, a chord rolls upward, a bar is spread over its time', () => {
    const ev = pick([{ at: 0, frets: '320003', play: 'pima . . i . .', for: 3 }], { time: (b) => 1 + b, uneven: 0 }), chord = ev.slice(0, 4);
    check(chord.map((e) => e.string).join('') === '6321' && chord.map((e) => e.fret).join('') === '3003', JSON.stringify(chord)); check(chord.every((e, i) => !i || e.at > chord[i - 1].at + 0.01) && chord[3].at - chord[0].at < 0.15);
    check(Math.abs(ev[4].at - 2.5) < 0.01 && ev[4].finger === 'i', `${ev[4].at}`);
});
test('fingers lift before a change, and what both chords have rings on', () => {
    const ev = pick([{ at: 0, frets: 'x32010', play: 'p i m a' }, { at: 3, frets: 'x20010', play: 'p i m a' }], { time: (b) => 0.5 + b }), off = ev.filter((e) => e.how === 'stop').map((e) => e.string).sort().join('');
    check(off === '45', off); check(ev.filter((e) => e.how === 'stop').every((e) => e.at > 3.1 && e.at < 3.5)); check(ev.some((e) => e.how === 'squeak' && e.string === 5 && e.from === 3 && e.to === 2), 'the finger that stays down squeaks');
});
test('the same hands play it the same, others do not; both sides are heard', () => {
    const play = (seed) => guitar(pick([{ at: 0, frets: 'x32010', play: 'pa . i m' }], { time: (b) => 0.2 + b * 0.4, seed }), { seconds: 1.5 }), a = play(1), b = play(1), c = play(2);
    check(a.left.every((v, i) => v === b.left[i] && Number.isFinite(v)) && a.left.some((v, i) => Math.abs(v - c.left[i]) > 1e-3)); let d = 0; for (let i = 0; i < a.left.length; i++) d += (a.left[i] - a.right[i]) ** 2; check(d > 0);
});
test('what cannot be played is named', () => {
    throws(() => guitar([{ at: 0, string: 7, fret: 0 }]), /no string 7/); throws(() => guitar([{ at: 0.1, string: 1, fret: 0, finger: 'q' }]), /'q'/); throws(() => pick([{ at: 0, frets: 'x3201', play: 'p' }]), /six strings/); throws(() => pick([{ at: 0, frets: 'x32010', play: 'p z' }]), /'z'/); throws(() => pick([{ at: 0, frets: 'x3201x', play: 'a' }]), /no string to pluck/);
});
done();
