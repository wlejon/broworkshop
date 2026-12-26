// What lib/sing promises: in tune, on the beat, with the sounds asked for.
//
// Run: bro-headless --grant files,declared lib-tests lib-tests/test_sing.js
import { hz, layOut, RATE, sing } from '/lib/sing/voice.js';
import { addTo, blow, pluck, room, strike } from '/lib/sing/accompany.js';
import { asleep, person } from '/lib/sing/folk.js';
import { read } from '/lib/sing/say.js';
import { drip, footfall, splash, tap, water, wind } from '/lib/foley/foley.js';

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
const spread = Math.max(...held[1]) - Math.min(...held[1]), straight = sing(song, { vibrato: { depth: 0 }, drift: 0, flutter: 0 });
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

// Beside her: a reed and a bell, in tune.
const outBy = (x, at, note) => 1200 * Math.log2(pitch(x, at, hz(note)) / hz(note)), reed = blow('A4', { seconds: 1 }), bell = strike('A5', {});
check(Math.abs(outBy(reed, 0.25, 'A4')) < 12 && Math.abs(outBy(bell, 0.4, 'A5')) < 12, 'a reed and a bell are in tune (cents)', [outBy(reed, 0.25, 'A4'), outBy(bell, 0.4, 'A5')]);
check(Math.abs(rms(reed, 0.7, 0.8) / rms(reed, 0.2, 0.3) - 1) < 0.35 && rms(bell, 0.9, 1) < 0.5 * rms(bell, 0.05, 0.15), 'one is held, the other dies away');

const even = ['E2', 'A2', 'D3', 'E3', 'G3', 'B3', 'D4', 'E4', 'G4', 'B4', 'E5'].map((n) => 20 * Math.log10(rms(pluck(n, {}), 0.05, 0.55)));
check(Math.max(...even) - Math.min(...even) < 10, 'a guitar is about as loud on every note (dB)', even);

// Speech: written sounds, laid out to be spoken by the same voice.
const asked = read({ ipa: 'ɪz ɪt kˈOld?' }, { pitch: 220 }), told = read({ ipa: 'ɪt ɪz kˈOld.' }, { pitch: 220 });
check(asked.sounds.map((q) => q.phone).join(' ') === 'IH Z IH T K OW LL D', 'it says the sounds written', asked.sounds.map((q) => q.phone).join(' '));
check(asked.sounds.every((q, i) => q.to > q.from && (!i || q.from >= asked.sounds[i - 1].to - 1e-9)), 'one after another');
check(asked.pitch(asked.end) > asked.pitch(asked.sounds[0].from) && told.pitch(told.end) < told.pitch(told.sounds[0].from), 'a question goes up and an answer down', [asked.pitch(asked.end), told.pitch(told.end)]);
const quick = read({ ipa: 'ɪt ɪz kˈOld.' }, { pace: 1.6 });
check(quick.end - quick.sounds[0].from < 0.8 * (told.end - told.sounds[0].from), 'pace is quicker');
const voice = sing(told, { drift: 0 }), on = told.sounds.find((q) => q.phone === 'OW'), mid = (on.from + on.to) / 2, off = 1200 * Math.log2(pitch(voice, mid - 0.025, told.pitch(mid)) / told.pitch(mid));
check(Math.abs(off) < 150, 'sung to the tune it was given (cents)', off);
let why = ''; try { read({ ipa: 'x!' }); } catch (e) { why = e.message; }
check(why.includes("'x'"), 'a sound it has not is named', why);

const carried = sing({ bpm: 120, notes: [{ at: 0, for: 1, note: 'C4', sing: 'M UW' }, { at: 1, for: 1, note: 'E4', sing: '-' }, { at: 2, for: 2, note: 'D4', sing: '-' }] });
check(carried.every(Number.isFinite) && Math.abs(1200 * Math.log2(pitch(carried, 1.9, 293.66) / 293.66)) < 100, 'a phrase may end on a note that carries the vowel on');

// Nobody holds a note still: from one hundredth of a second to the next the pitch moves by cents, as in people who sing alone, and a machine's does not.
const moves = (singer) => { const l = sing({ bpm: 60, notes: [{ at: 0, for: 3, note: 'A3', sing: 'AA' }] }, { vibrato: { depth: 0 }, ...singer }), c = Array.from({ length: 150 }, (_, i) => cents(pitch(l, 1.2 + i * 0.01, 220), 220)); return mean(c.slice(1).map((v, i) => Math.abs(v - c[i]))); };
const alive = moves({}), machine = moves({ flutter: 0 });
check(alive > 2 && alive < 9 && alive > 1.8 * machine, 'a held note trembles by some cents every 10 ms', [alive, machine]);

// Hummed in the middle of a song, and sung into breath.
const line = { bpm: 60, notes: [{ at: 0, for: 1, note: 'G3', sing: 'W AH N' }, { at: 1, for: 1, note: 'E3', sing: 'M' }, { at: 2, for: 1.5, note: 'G3', sing: 'HH M' }] }, hummed = sing(line, { flutter: 0 }), M = layOut(line).sounds.filter((q) => q.phone === 'M');
check(M.length === 2 && Math.abs(M[0].to - M[0].from - 0.925) < 0.08 && Math.abs(cents(pitch(hummed, 2.1, hz('E3')), hz('E3'))) < 25, 'a note without a vowel is hummed for as long as it is', M);
check(top(hummed, 1.9, 2.4, 1500) < 0.5 * top(hummed, 0.75, 1.2, 1500), 'with the mouth shut', [top(hummed, 1.9, 2.4, 1500), top(hummed, 0.75, 1.2, 1500)]);
said = ''; try { layOut({ notes: [{ at: 0, for: 1, note: 'C4', sing: 'S T' }] }); } catch (e) { said = e.message; } check(said.includes('S T'), 'what can be neither sung nor hummed is named', said);
const breathed = sing({ ...line, whisper: () => 0.95 }, { flutter: 0 }); check(rms(breathed, 1.9, 2.4) < 0.5 * rms(hummed, 1.9, 2.4), 'whisper() takes the tone out of the voice', [rms(breathed, 1.9, 2.4), rms(hummed, 1.9, 2.4)]);
const kid = asleep(person(3, 'child'), { seconds: 9 }), puffs = Array.from({ length: 90 }, (_, i) => rms(kid, i * 0.1, i * 0.1 + 0.1)), loudAt = puffs.map((v) => v > 0.35 * Math.max(...puffs)), starts = loudAt.filter((v, i) => v && !loudAt[i - 1]).length;
check(kid.every(Number.isFinite) && starts >= 4 && starts <= 8 && Math.min(...puffs) < 0.05 * Math.max(...puffs), 'a child asleep breathes in and out, and rests between', [starts, Math.min(...puffs), Math.max(...puffs)]);

// Small sounds: each about as loud as asked, the same again for a seed, and not for another.
const all = { footfall: footfall({ hard: 1 }), tap: tap(), drip: drip(), splash: splash(), water: water({ seconds: 3 }), wind: wind({ seconds: 3 }) }, loudest = (x) => x.reduce((q, v) => Math.max(q, Math.abs(v)), 0);
check(Object.values(all).every((x) => x.every(Number.isFinite) && loudest(x) > 0.3 && loudest(x) <= 1.3), 'foley is there and not too loud', Object.fromEntries(Object.entries(all).map(([n, x]) => [n, loudest(x)])));
const [s1, s2, s3] = [footfall({ seed: 1 }), footfall({ seed: 1 }), footfall({ seed: 2 })];
check(s1.every((v, i) => v === s2[i]) && s1.some((v, i) => Math.abs(v - s3[i]) > 0.05), 'no two steps are alike, and each can be had again');
check(rms(all.footfall, 0, 0.01) < 0.05 * rms(all.footfall, 0.014, 0.06), 'a foot lands where footfall.lands says');
const high = (x) => { let d = 0, e = 0; for (let i = 1; i < x.length; i++) { d += (x[i] - x[i - 1]) ** 2; e += x[i] ** 2; } return d / e; };
check(high(all.footfall) > 20 * high(all.wind), 'snow is bright and wind is dark', [high(all.footfall), high(all.wind)]);

console.log(failed ? `RESULT FAIL ${failed}` : 'RESULT PASS');
if (failed) throw new Error(`${failed} failed`);
