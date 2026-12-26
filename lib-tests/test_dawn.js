// test_dawn.js — birds that are somebody, a wood that answers, and a morning in which they hear one another.
import { check, done, eq, near, test, throws } from '/lib/kit/test.js';
import { dawn, left, sound } from '/lib/foley/dawn.js';
import { KINDS, songster, throat } from '/lib/foley/songster.js';
import { leaves, response, trunks, wood } from '/lib/foley/space.js';
import { RATE } from '/lib/sing/voice.js';

const top = (x) => x.reduce((m, v) => Math.max(m, Math.abs(v)), 0), energy = (x, a = 0, b = x.length) => { let s = 0; for (let i = a; i < b; i++) s += x[i] * x[i]; return s; };
/** How often it goes up through zero in a second: a tone's pitch. */
const pitch = (x) => { let n = 0; for (let i = 1; i < x.length; i++) if (x[i - 1] < 0 && x[i] >= 0) n++; return n / (x.length / RATE); };

test('a throat gives the pitch and the loudness asked for', () => {
    const x = throat([{ at: 0, long: 0.5, hz: [3000] }], { dB: 90 }); near(pitch(x.slice(2400, 21600)), 3000, 60); near(20 * Math.log10(top(x) / Math.SQRT2 / 2e-5), 90, 0.1, 'dB at 1 m'); near(20 * Math.log10(top(throat([{ at: 0, long: 0.5, hz: [3000] }], { dB: 90, strong: 0 })) / top(x)), -14, 0.1, 'half asleep');
});
test('every kind sings, soundly, and says how long', () => {
    for (const kind of Object.keys(KINDS)) { const b = songster(kind, { seed: 2 }), s = b.sing(0); check(s.sound.every(Number.isFinite) && top(s.sound) > 0, `${kind} is heard`); near(s.seconds, b.lasts(0), 0.4, `${kind} lasts as long as it says`); eq(b.names.length, KINDS[kind].songs); }
    throws(() => songster('dodo'), /no such bird/); throws(() => songster('robin').call('moo'), /no call/);
});
test('a bird keeps its songs, and never sings one quite the same', () => {
    const a = songster('blackbird', { seed: 5 }), b = songster('blackbird', { seed: 5 }), c = songster('blackbird', { seed: 6 }); eq(JSON.stringify(a.notes(20)), JSON.stringify(b.notes(20)), 'the same bird'); check(JSON.stringify(a.notes(20)) !== JSON.stringify(c.notes(20)), 'another'); const p = a.sing(3).sound, q = a.sing(3).sound; check(p.length !== q.length || p.some((v, i) => v !== q[i]), 'twice, and not the same');
});
test('neighbours share songs, strangers do not', () => {
    const [a, b, c] = [[1, 1], [2, 1], [3, 2]].map(([seed, dialect]) => songster('tit', { seed, dialect })), same = a.names.filter((n) => b.names.includes(n)); check(same.length > 0, 'some'); eq(JSON.stringify(a.notes(a.names.indexOf(same[0]))), JSON.stringify(b.notes(b.names.indexOf(same[0]))), 'and they are the same song'); eq(a.names.filter((n) => c.names.includes(n)).length, 0);
});

const among = trunks({ about: 60 });
await test('a wood gives a sound back from all sides, more of it the further off', async () => {
    check(leaves(8000) > leaves(500), 'leaves take the treble'); eq(JSON.stringify(trunks({ about: 30, seed: 4 })), JSON.stringify(trunks({ about: 30, seed: 4 })), 'the same wood'); throws(() => wood({ from: [0, 5, -20] }), /which trunks/);
    const by = async (d) => { const w = wood({ from: [0, 6, -d], among }), at = w.taps[0].at; check(w.taps.every((t) => t.at >= at - 1e-6), 'nothing before the straight way'); const [l] = await response(w), a = Math.round((at + 0.01) * RATE); return energy(l, a) / energy(l, 0, a); }, [close, off] = [await by(8), await by(140)]; check(off > 3 * close, `more echo from afar: ${close}, ${off}`);
});
await test('its echo dies away', async () => { const [l] = await response(wood({ from: [12, 6, -16], among })), a = Math.round(0.07 * RATE); check(l.every(Number.isFinite), 'sound'); check(energy(l, a) > 0.05 * energy(l, 0, a), 'it goes on after the sound'); check(energy(l, Math.round(l.length * 0.8)) < 1e-2 * energy(l, a), 'and at last nothing'); });

const here = (n, kind, d = 12) => Array.from({ length: n }, (_, i) => ({ kind, at: [d * i, 5, -8], seed: i + 1 })), light = (t) => -10 + 0.05 * t;
test('nobody sings before it is light enough for him', () => {
    const m = dawn({ birds: [...here(2, 'finch'), ...here(2, 'robin')], sun: light, seconds: 260 }), first = (k) => m.events.find((e) => m.birds[e.bird].kind === k && e.what === 'song').at; check(light(first('robin')) > -9.6, 'the robin'); check(light(first('finch')) > -3.2, 'the finch'); check(first('robin') < first('finch'), 'in their order'); check(m.events.find((e) => e.what === 'song').strong < 0.4, 'softly at first');
});
test('rivals who hear one another take turns, and answer', () => {
    const songs = (d) => dawn({ birds: here(3, 'robin', d), sun: () => -4, seconds: 200 }).events.filter((e) => e.what === 'song'), over = (s) => s.filter((e, i) => s.some((o, j) => j < i && o.bird !== e.bird && o.at + o.seconds > e.at + 0.01)).length / s.length, near_ = songs(14), far_ = songs(900);
    check(near_.length > 20 && over(near_) < 0.03, `hardly ever at once: ${over(near_)}`); check(over(far_) > 0.1, 'out of hearing they do not care'); check(near_.filter((e) => e.answers !== null).length > 5, 'they answer'); eq(far_.filter((e) => e.answers !== null).length, 0, 'nobody to answer');
});
test('a hawk silences those who are told, and not those too far off to hear', () => {
    const m = dawn({ birds: [...here(5, 'tit', 10), { kind: 'tit', at: [1500, 8, 0], seed: 9 }], sun: () => 0, seconds: 120, hawk: { at: 60, from: [-40, -8], to: [40, -8] } }), sung = (f) => m.events.filter((e) => e.what === 'song' && f(e)); check(m.events.some((e) => e.name === 'alarm' && e.at >= 60), 'somebody says so'); eq(sung((e) => e.bird < 5 && e.at > 67 && e.at < 74).length, 0, 'silence'); check(sung((e) => e.bird === 5 && e.at > 58 && e.at < 80).length > 0, 'far off they go on'); check(sung((e) => e.bird < 5 && e.at > 80).length > 0, 'and it passes');
    for (const e of sung((e) => e.cut)) near(e.seconds, e.cut, 1e-9, 'broken off');
});
await test('shares of a morning add up to the whole', async () => {
    const m = dawn({ birds: here(2, 'finch'), sun: () => 2, seconds: 9 }), all = await sound(m, { among }), a = await sound(dawn({ birds: here(2, 'finch'), sun: () => 2, seconds: 9 }), { among, share: [0, 2] }), b = await sound(dawn({ birds: here(2, 'finch'), sun: () => 2, seconds: 9 }), { among, share: [1, 2] }); check(top(all[0]) > 0, 'heard'); let off = 0; for (let i = 0; i < all[0].length; i++) off = Math.max(off, Math.abs(all[0][i] - a[0][i] - b[0][i])); check(off < 1e-6 * 20 * top(all[0]) + 1e-9, `the same: ${off}`); near(left(90, 1), 90, 0.1);
});
done('test_dawn');
