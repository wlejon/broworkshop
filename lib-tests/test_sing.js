// What lib/sing promises: in tune, on the beat, with the sounds asked for.
//
// Run: bro-headless --grant files,declared lib-tests lib-tests/test_sing.js
import { hz, layOut, RATE, sing } from '/lib/sing/voice.js';
import { addTo, pluck, room } from '/lib/sing/accompany.js';

let failed = 0;
const check = (ok, what, seen) => { if (!ok) failed++; console.log(`  ${ok ? 'ok  ' : 'FAIL'} ${what}${ok ? '' : ': ' + JSON.stringify(seen)}`); };
const rms = (x, a, b) => { let s = 0; const i = Math.round(a * RATE), j = Math.min(x.length, Math.round(b * RATE)); for (let k = i; k < j; k++) s += x[k] * x[k]; return Math.sqrt(s / (j - i)); };
/** The pitch about a time, by how the sound matches itself a period on; `near` an octave's guess. */
const pitch = (x, at, near) => {
    const i = Math.round(at * RATE), n = 2400, score = (lag) => { let ab = 0, a = 0, b = 0; for (let k = 0; k < n; k++) { const p = x[i + k], q = x[i + k + lag]; ab += p * q; a += p * p; b += q * q; } return ab / Math.sqrt(a * b + 1e-12); };
    let best = 0, lag = 0;
    for (let l = Math.floor(RATE / near / 1.3); l < RATE / near * 1.3; l++) { const s = score(l); if (s > best) { best = s; lag = l; } }
    const [p, q, r] = [score(lag - 1), best, score(lag + 1)];
    return RATE / (lag + 0.5 * (p - r) / (p - 2 * q + r));
};
const cents = (a, b) => 1200 * Math.log2(a / b);
const mean = (l) => l.reduce((s, v) => s + v, 0) / l.length;
/** Its share above a frequency, by a first difference's worth of filtering twice over. */
const top = (x, a, b, f) => { const k = 1 - Math.exp(-2 * Math.PI * f / RATE); let l = 0, m = 0, hi = 0, all = 0; for (let i = Math.round(a * RATE); i < b * RATE; i++) { l += (x[i] - l) * k; const h = x[i] - l; m += (h - m) * k; hi += (h - m) ** 2; all += x[i] ** 2; } return hi / all; };

check(Math.abs(hz('A4') - 440) < 1e-9 && Math.abs(hz('C4') - 261.626) < 0.001 && hz('Bb3') === hz('A#3') && hz(69) === 440, 'notes are named', [hz('C4'), hz('Bb3')]);

const song = { bpm: 60, notes: [{ at: 0, for: 2, note: 'E4', sing: 'L AA' }, { at: 2, for: 3, note: 'B4', sing: 'S OW' }, { at: 6, for: 2, note: 'G4', sing: 'T IY M' }] };
const x = sing(song), again = sing(song), other = sing(song, { seed: 9 }), { sounds, notes } = layOut(song);
check(x.every(Number.isFinite) && x.every((v, i) => v === again[i]), 'the same song is sung the same');
check(other.some((v, i) => Math.abs(v - x[i]) > 0.05), 'and by another seed is not');
const held = notes.map((q) => Array.from({ length: 24 }, (_, i) => cents(pitch(x, q.from + 0.4 + i * 0.045, q.hz), q.hz)));
check(held.every((h) => Math.abs(mean(h)) < 20), 'held notes are in tune (cents)', held.map(mean));
const spread = Math.max(...held[1]) - Math.min(...held[1]), straight = sing(song, { vibrato: { depth: 0 }, drift: 0 });
const still = Array.from({ length: 24 }, (_, i) => cents(pitch(straight, notes[1].from + 0.4 + i * 0.045, notes[1].hz), notes[1].hz));
check(spread > 40 && Math.max(...still) - Math.min(...still) < 25, 'with vibrato, or without', [spread, Math.max(...still) - Math.min(...still)]);
const vowels = sounds.filter((s) => ['AA', 'OW', 'IY'].includes(s.phone));
check(vowels.every((s, i) => Math.abs(s.from - notes[i].from) < 1e-6), 'the vowel falls on the beat', vowels);
const s = sounds.find((q) => q.phone === 'S'), aa = vowels[0];
check(top(x, s.from + 0.02, s.to - 0.02, 4000) > 50 * top(x, aa.from + 0.3, aa.to - 0.2, 4000), 'an S is hiss and an AA is not', [top(x, s.from + 0.02, s.to - 0.02, 4000), top(x, aa.from + 0.3, aa.to - 0.2, 4000)]);
const t = sounds.find((q) => q.phone === 'T');
check(rms(x, t.from + 0.012, t.from + 0.045) < 0.03 * rms(x, vowels[2].from + 0.1, vowels[2].from + 0.4), 'a T shuts the mouth first', rms(x, t.from + 0.012, t.from + 0.045));
check(rms(x, notes[2].from - 0.5, notes[2].from - 0.25) > 1e-4, 'she breathes before a phrase', rms(x, notes[2].from - 0.5, notes[2].from - 0.25));
let said = ''; try { sing({ notes: [{ at: 0, for: 1, note: 'C4', sing: 'QQ AA' }] }); } catch (e) { said = e.message; }
check(said.includes('QQ'), 'a sound there is none of is named', said);

for (const n of ['E2', 'A3', 'F#4']) { const p = pluck(n, { seconds: 1.5 }), c = cents(pitch(p, 0.3, hz(n)), hz(n)); check(Math.abs(c) < 8 && rms(p, 1, 1.4) < rms(p, 0.05, 0.4), `a plucked ${n} is in tune and dies away`, c); }
const clap = new Float32Array(4800); clap[0] = 1;
const [l, r] = room(clap, { seconds: 1 }), fall = 20 * Math.log10(rms(l, 0.7, 0.8) / rms(l, 0.2, 0.3));
check(fall < -20 && fall > -45 && l.some((v, i) => v !== r[i]), 'a room of one second falls 30 dB in half of it (dB)', fall);
const into = new Float32Array(8); addTo(into, new Float32Array([1, 1]), 2.5, 2);
check(into[2] === 1 && into[3] === 2 && into[1] === 0, 'addTo() places between samples', [...into]);

console.log(failed ? `RESULT FAIL ${failed}` : 'RESULT PASS');
if (failed) throw new Error(`${failed} failed`);
