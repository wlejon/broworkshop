// lib/sing/folk.js, whispering and breaking off, lib/foley/space.js's mouths, and lib/foley/crowd.js: people who are not each other, who
// take turns, speak up over the noise, and fall silent one after another.
import { check, done, eq, near, test, throws } from '/lib/kit/test.js';
import { RATE, sing } from '/lib/sing/voice.js';
import { brokenOff, read } from '/lib/sing/say.js';
import { cough, dice, hum, hush, laugh, person, tongue, WHO, word } from '/lib/sing/folk.js';
import { mouth, mouthAround, response, room } from '/lib/foley/space.js';
import { evening, gather, together, voices } from '/lib/foley/crowd.js';

const level = (x, a = 0, b = x.length / RATE) => { let s = 0; const i0 = Math.round(a * RATE), i1 = Math.min(x.length, Math.round(b * RATE)); for (let i = i0; i < i1; i++) s += x[i] ** 2; return Math.sqrt(s / Math.max(1, i1 - i0)); }, finite = (x) => x.every(Number.isFinite), same = (a, b) => a.length === b.length && a.every((v, i) => v === b[i]);
// How alike a stretch is to itself a turn later: near 1 for a voice, near 0 for breath.
const voiced = (x, at, hz) => { const i = Math.round(at * RATE), n = 2400; let best = 0; for (let lag = Math.floor(RATE / hz / 1.35); lag < RATE / hz * 1.35; lag++) { let ab = 0, a = 0, b = 0; for (let k = 0; k < n; k++) { ab += x[i + k] * x[i + k + lag]; a += x[i + k] ** 2; b += x[i + k + lag] ** 2; } best = Math.max(best, ab / Math.sqrt(a * b + 1e-20)); } return best; };

await test('people are themselves, and not each other', () => {
    eq(JSON.stringify(person(5, 'man')), JSON.stringify(person(5, 'man'))); for (const who of WHO) { const all = Array.from({ length: 40 }, (_, i) => person(i, who)); eq(new Set(all.map((p) => p.how.pitch.toFixed(3))).size, 40, who); eq(new Set(all.map((p) => p.singer.mouth.join())).size, 40, who); }
    const mean = (who) => { let s = 0; for (let i = 0; i < 60; i++) s += person(i, who).how.pitch / 60; return s; }; check(mean('man') < 135 && mean('woman') > 180 && mean('child') > 255, `${mean('man')} ${mean('woman')} ${mean('child')}`); throws(() => person(1, 'ghost'), /no such person as 'ghost'/);
});
await test('what is said is no word, can be said, and comes back', () => {
    const rnd = dice(3); for (let i = 0; i < 400; i++) read({ ipa: `${word(rnd)}.` }); const about = tongue(4), other = tongue(5), r = dice(1), talk = (t) => Array.from({ length: 30 }, () => t(r, 10, '.')).join(' ').replace(/[.,]/g, '').split(' ').filter((w) => w.includes('ˈ')), a = talk(about), b = new Set(talk(other)), own = a.filter((w) => !b.has(w)), count = own.filter((w) => w === own[0]).length;
    check(own.length > 60, `${own.length} of its own`); check(count > 2 || new Set(own).size < own.length / 3, 'said again and again'); eq(about(dice(9), 8, '?'), tongue(4)(dice(9), 8, '?')); check(about(dice(2), 5, '?').endsWith('?'));
});
await test('whispered, there is no voice in it; broken off, it ends there', () => {
    const p = person(3, 'woman'), l = read({ ipa: tongue(1)(dice(2), 9, '.') }, p.how), x = sing(l, p.singer), w = sing({ ...l, whisper: () => 1 }, p.singer), v = l.sounds.filter((s) => s.to - s.from > 0.09 && /^[AEIOU]/.test(s.phone)).map((s) => (s.from + s.to) / 2 - 0.02), mean = (y) => v.reduce((s, t) => s + voiced(y, t, p.how.pitch), 0) / v.length;
    check(mean(x) > mean(w) + 0.2, `spoken ${mean(x)}, whispered ${mean(w)}`); check(level(w) < 0.5 * level(x), 'and quieter');
    const cut = brokenOff(l, 1.4), y = sing(cut, p.singer); check(cut.end >= 1.4 && cut.end < 1.4 + 0.6 && cut.words.length < l.words.length, `${cut.end}`); check(level(y, cut.end + 0.15) < 0.01 * level(y, 0.6, 1.3), 'nothing after'); eq(brokenOff(l, 0.1), null);
});
await test('laughing, humming, hushing, coughing', () => {
    const p = person(8, 'man'), small = laugh(p, { big: 0.1 }), big = laugh(p, { big: 1 }); check(big.notes.length > small.notes.length + 3); const top = Math.max(...[0.5, 0.6, 0.7, 0.8].map(big.pitch)); check(top > 1.2 * big.pitch(big.end) && top > 1.2 * p.how.pitch, `it is high, and falls: ${top.toFixed(0)}, ${big.pitch(big.end).toFixed(0)}`); for (const l of [small, big, hum(p), hum(p, { says: 'go on' }), hum(p, { says: 'what' }), hush(p)]) { const x = sing(l, p.singer); check(finite(x) && level(x) > 0.002); }
    check(hum(p, { says: 'what' }).pitch(0.6) > hum(p, { says: 'what' }).pitch(0.3), 'a question goes up'); throws(() => hum(p, { says: 'perhaps' }), /nobody hums/); const c = cough(p, { times: 2 }); check(finite(c) && same(c, cough(p, { times: 2 }))); near(c.reduce((m, v) => Math.max(m, Math.abs(v)), 0), 0.8, 1e-3);
});
await test('a mouth faces somewhere', async () => {
    eq(mouth(4000, 1), 1); check(mouth(4000, -1) < 0.2 && mouth(125, -1) > 0.7, 'behind it the treble goes'); check(mouth(1000, 0) > mouth(1000, -1)); check(mouthAround(4000) < mouthAround(250) && mouthAround(4000) > mouth(4000, -1));
    const at = async (faces) => { const [l] = await response({ ...room({ size: [12, 6, 16], from: [0, 1.5, -3], ear: [0, 1.5, 2], seconds: 1, faces, mirrored: 1 }), tail: null }, { straight: true }); let hi = 0, all = 0; for (let i = 1; i < l.length; i++) { hi += (l[i] - l[i - 1]) ** 2; all += l[i] ** 2; } return hi / all; }; check(await at([0, 0, 1]) > 1.7 * await at([0, 0, -1]), 'duller when turned away');
    const taps = room({ size: [12, 6, 16], from: [0, 1.5, -3], ear: [0, 1.5, 2], faces: [0, 0, -1], mirrored: 1 }).taps, wall = taps.find((t) => Math.abs(t.at - 15 / 343) < 1e-4); eq(taps.length, 7); check(wall.left(4000) * 15 > 3 * taps[0].left(4000) * 5, 'the wall it speaks to gives back more of the treble than comes straight');
});
const hall = gather({ count: 80, rows: 10, wide: 10, seat: [4, 5], seed: 2 }), mood = (t) => ({ busy: 0.9, warm: 0.3, loud: t > 15 ? 1 : 0 }), night = evening(hall, { seconds: 44, lights: 24, mood, seed: 1 });
await test('a hall of people, each in a seat of their own', () => {
    eq(hall.people.length, 80); eq(new Set(hall.people.map((p) => p.at.join())).size, 80); check(hall.parties.every((q) => q.who.every((i) => hall.people[i].row === q.row)), 'a party sits in a row'); check(hall.people.every((p) => Math.hypot(p.at[0] - hall.ear[0], p.at[2] - hall.ear[2]) > 0.4), 'nobody on the listener\'s seat'); check(hall.parties.filter((q) => q.who.length > 1).length > 18); throws(() => gather({ count: 500 }), /500 people/);
});
await test('they take turns', () => {
    const say = night.events.filter((e) => e.kind === 'say'); let both = 0, all = 0; for (const q of hall.parties) { const mine = say.filter((e) => q.who.includes(e.who)).sort((a, b) => a.at - b.at); mine.forEach((e, i) => { all += e.to - e.at; if (i) both += Math.max(0, mine[i - 1].to - e.at); }); } check(both < 0.06 * all, `${(both / all).toFixed(3)} of it at once`);
    for (const p of hall.people) { const mine = say.filter((e) => e.who === p.i).sort((a, b) => a.at - b.at); check(mine.every((e, i) => !i || e.at >= mine[i - 1].to - 0.06), 'nobody says two things at once'); } check(hall.parties.filter((q) => q.who.length === 1).every((q) => !say.some((e) => e.who === q.who[0])), 'who is alone says nothing');
});
await test('they speak up over one another', () => {
    const mean = (n, a, b) => { const l = n.events.filter((e) => e.kind === 'say' && e.at > a && e.at < b); return l.reduce((s, e) => s + e.now, 0) / l.length; }, quiet = evening(hall, { seconds: 20, mood: () => ({ busy: 0 }) }); check(mean(night, 5, 14) > mean(quiet, 5, 14) + 0.03, 'more of them are louder'); check(mean(night, 17, 23) > mean(night, 5, 14) + 0.05, 'and the livelier the louder');
});
await test('the hush: slowly, then all at once, and from neighbour to neighbour', () => {
    const { knows, still, lights, events } = night, k = [...knows].sort((a, b) => a - b); check(k[0] > lights && k[79] < Infinity && still < 44, `${k[0]} to ${k[79]}, still ${still}`); check(k[39] - k[0] > 0.9 && k[79] - k[0] > 3, 'not all at the same moment'); check(!events.some((e) => e.kind === 'say' && e.to > still + 1e-6), 'then nobody speaks'); check(events.filter((e) => e.kind === 'say').every((e) => e.at <= knows[e.who] + 1e-6), 'nobody begins who knows');
    // Those who sit close, of other parties, hear of it nearer together than those who sit far apart: over several evenings.
    const near_ = [0, 0], far = [0, 0]; for (let s = 1; s < 13; s++) { const n = evening(hall, { seconds: 44, lights: 24, mood, seed: s }); for (const p of hall.people) for (const q of hall.people) if (p.i < q.i && p.party !== q.party) { const d = Math.hypot(p.at[0] - q.at[0], p.at[2] - q.at[2]), to = d < 1.5 ? near_ : d > 5 ? far : null; if (to) { to[0] += Math.abs(n.knows[p.i] - n.knows[q.i]); to[1]++; } } } check(near_[0] / near_[1] < 0.93 * far[0] / far[1], `close ${(near_[0] / near_[1]).toFixed(2)} s apart, far ${(far[0] / far[1]).toFixed(2)}`);
    check(events.some((e) => e.kind === 'cough' && e.at > still), 'then they cough');
});
await test('the same evening for the same seed, and in shares as in one', async () => {
    const few = gather({ count: 14, rows: 3, wide: 8, seat: [1, 4], seed: 5 }), a = evening(few, { seconds: 7, lights: 4, seed: 3 }), b = evening(few, { seconds: 7, lights: 4, seed: 3 }); eq(JSON.stringify(a.events), JSON.stringify(b.events)); check(JSON.stringify(evening(few, { seconds: 7, lights: 4, seed: 4 }).events) !== JSON.stringify(a.events), 'and another for another');
    const [l, r] = await together(a, [await voices(a)]), [m] = await together(a, [await voices(a, { share: [0, 2] }), await voices(a, { share: [1, 2] })]); let off = 0; for (let i = 0; i < l.length; i++) off = Math.max(off, Math.abs(l[i] - m[i])); check(off < 1e-4 * l.reduce((s, v) => Math.max(s, Math.abs(v)), 0), `${off}`); check(finite(l) && finite(r) && level(l, 1, 4) > 0.005 && !same(l, r));
});
done('crowd');
