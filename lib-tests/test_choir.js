// What lib/sing/choir.js promises: people who are not quite together, who breathe one after another and tune to each other.
//
// Run: bro-headless --grant files,declared lib-tests lib-tests/test_choir.js
import { choir, PARTS, rehearse, sound } from '/lib/sing/choir.js';
import { RATE, sing, tracks } from '/lib/sing/voice.js';

let failed = 0;
const check = (ok, what, seen) => { if (!ok) failed++; console.log(`  ${ok ? 'ok  ' : 'FAIL'} ${what}${ok ? '' : ': ' + JSON.stringify(seen)}`); };
const mean = (l) => l.reduce((s, v) => s + v, 0) / l.length;
const power = (x, a, b) => { let s = 0; for (let i = Math.round(a * RATE); i < b * RATE; i++) s += x[i] * x[i]; return s / ((b - a) * RATE); };

const people = choir({ S: 4, A: 4, T: 4, B: 4 }, { seed: 3 });
check(people.length === 16 && new Set(people.map((p) => p.singer.size)).size === 16, 'sixteen people, no two alike');
check(JSON.stringify(choir({ S: 2 }, { seed: 5 }).map((p) => p.singer)) === JSON.stringify(choir({ S: 2 }, { seed: 5 }).map((p) => p.singer)), 'the same seed is the same people');
let said = ''; try { choir({ X: 1 }); } catch (e) { said = e.message; }
check(said.includes('S, A, T, B'), 'a part there is none of is named', said);
said = ''; try { rehearse({ parts: { S: [] } }, people); } catch (e) { said = e.message; }
check(said.includes("'A'"), 'a part nothing is written for is named', said);

// A major chord held for twenty seconds.
const chord = { bpm: 60, lead: 1, parts: Object.fromEntries(Object.entries({ S: 'F#4', A: 'D4', T: 'A3', B: 'D3' }).map(([p, note]) => [p, [{ at: 0, for: 20, note, sing: 'AA', loud: [0.3, 0.5, 0.3] }]])) };
const heard = rehearse(chord, people), deaf = rehearse(chord, choir({ S: 4, A: 4, T: 4, B: 4 }, { seed: 3 }), { listen: false });
const starts = heard.songs.map((g) => g.notes[0].from);
check(Math.max(...starts) - Math.min(...starts) > 0.02 && starts.every((s) => Math.abs(s - 1) < 0.12), 'they begin not quite together (s)', starts);
const over = (sung, f) => mean(Array.from({ length: 80 }, (_, i) => f(sung, 6 + i * 0.15)));
const third = (sung, s) => mean([0, 1, 2, 3].map((i) => sung.off(i, s))) - mean([4, 5, 6, 7, 12, 13, 14, 15].map((i) => sung.off(i, s)));
check(over(heard, third) < -8 && over(heard, third) > -18, 'the third of the chord comes down to where it is pure (-13.7 cents)', over(heard, third));
check(over(heard, (q, s) => q.beating(s)) < 0.7 * over(deaf, (q, s) => q.beating(s)), 'listening, they are nearer to pure than not', [over(heard, (q, s) => q.beating(s)), over(deaf, (q, s) => q.beating(s))]);

const breaths = Object.keys(PARTS).map((p) => heard.songs.flatMap((g, i) => (people[i].part === p ? g.notes.filter((n) => n.again).map((n) => n.from) : [])).sort((a, b) => a - b));
check(breaths.every((l) => l.length >= 4), 'nobody holds a note for twenty seconds: they breathe', breaths);
check(breaths.every((l) => l.every((t, i) => !i || t - l[i - 1] > 0.42)), 'and no two of a part at once', breaths);
check(heard.songs.every((g, i) => g.notes.every((n) => n.to - n.from <= people[i].air + 1.5)), 'and sing no longer than their air');

// The voice's own part in it.
const one = { bpm: 60, notes: [{ at: 0, for: 4, note: 'A4', sing: 'AA', loud: [0.1, 0.9, 0.1] }] }, x = sing(one);
check(power(x, 2.4, 2.8) > 4 * power(x, 0.8, 1.1) && power(x, 2.4, 2.8) > 4 * power(x, 4.1, 4.4), 'a list for `loud` swells and dies', [power(x, 0.8, 1.1), power(x, 2.4, 2.8), power(x, 4.1, 4.4)]);
const plain = tracks(one, { vibrato: { depth: 0 }, drift: 0 }), bent = tracks({ ...one, bend: () => 40 }, { vibrato: { depth: 0 }, drift: 0 }), up = Array.from({ length: 300 }, (_, i) => 1200 * Math.log2(bent.f0[2000 + i] / plain.f0[2000 + i]));
check(up.every((v) => Math.abs(v - 40) < 0.5), '`bend` is cents off the written pitch', mean(up));
check(plain.voice[2500] > 0.9 && plain.voice[100] < 0.05, 'tracks() says when she sings', [plain.voice[2500], plain.voice[100]]);
const tone = (s, f) => { let re = 0, im = 0; for (let i = 0; i < 0.4 * RATE; i++) { const v = s[2.2 * RATE + i | 0] * (0.5 - 0.5 * Math.cos(2 * Math.PI * i / (0.4 * RATE))), a = 2 * Math.PI * f * i / RATE; re += v * Math.cos(a); im += v * Math.sin(a); } return re * re + im * im; };
const near3k = (s) => { let hi = 0, lo = 0; for (let f = -40; f <= 40; f += 2) { hi += tone(s, 2640 + f) + tone(s, 3080 + f); lo += tone(s, 440 + f); } return hi / lo; };
const ring = 10 * Math.log10(near3k(sing(one, { carry: 12 })) / near3k(x));
check(ring > 5, '`carry` rings near 3 kHz (dB more of it)', ring);

// Heard, in a room of stone.
const short = { bpm: 60, lead: 0.5, parts: { S: [{ at: 0, for: 1, note: 'A4', sing: 'AA' }] } }, few = choir({ S: 2 }, { seed: 1 });
let each = 0; const [l, r] = await sound(rehearse(short, few), { size: [12, 14, 30], seconds: 3, from: [0, 0, -7], ear: [0, 1.7, -3], each: () => each++ });
check(each === 2 && l.every(Number.isFinite) && l.some((v, i) => v !== r[i]), 'each is heard of alone, and both ears hear them');
const fall = 10 * Math.log10(power(l, 3, 3.2) / power(l, 2, 2.2));
check(fall < -13 && fall > -30, 'a room of three seconds falls about 20 dB in one', fall);

console.log(failed ? `RESULT FAIL ${failed}` : 'RESULT PASS');
if (failed) throw new Error(`${failed} failed`);
