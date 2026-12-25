// lib/foley's places, storm, things and master: where things are heard, what distance does, what is handled, and that levels hold.
import { place, air } from '/lib/foley/place.js';
import { bolt, thunder, rain, drop } from '/lib/foley/storm.js';
import { press, ceiling } from '/lib/foley/master.js';
import * as things from '/lib/foley/things.js';
let failed = 0; const check = (ok, what, saw) => { if (!ok) failed++; console.log(`${ok ? 'ok  ' : 'FAIL'} ${what}`, saw === undefined ? '' : JSON.stringify(saw)); };
const RATE = 48000, both = ([l, r], a = 0, b = l.length / RATE) => { const i0 = Math.round(a * RATE), n = Math.round(b * RATE) - i0, samples = new Float32Array(2 * n); for (let i = 0; i < n; i++) { samples[2 * i] = l[i0 + i]; samples[2 * i + 1] = r[i0 + i]; } return { samples, sampleRate: RATE, channels: 2 }; }, side = (ears, a, b) => bro.ear.spatial(both(ears, a, b), { slices: 0 }).azimuthDeg;
const loudest = (...c) => c.reduce((m, x) => x.reduce((q, v) => Math.max(q, Math.abs(v)), m), 0), rms = (x, a, b) => { let e = 0; const i0 = Math.round(a * RATE), i1 = Math.round(b * RATE); for (let i = i0; i < i1; i++) e += x[i] ** 2; return Math.sqrt(e / (i1 - i0)); };
let s = 7; const hiss = Float32Array.from({ length: RATE }, () => (s = (s * 16807) % 2147483647) / 1073741824 - 1);

const seen = []; for (const turn of [-60, -30, 0, 30, 60]) seen.push(Math.round(side(await place([{ clip: hiss, turn }], { seconds: 1 }))));
check(seen.every((v, i) => Math.abs(v - (i * 30 - 60)) < 8), 'a sound is heard where it was put (degrees)', seen);
const round = await place([{ clip: hiss, turn: (t) => -70 + 140 * t }], { seconds: 1 }); check(side(round, 0.05, 0.25) < -30 && side(round, 0.75, 0.95) > 30, 'one that goes round is heard to', [side(round, 0.05, 0.25), side(round, 0.75, 0.95)]);
const two = await place([{ clip: hiss, at: 0.5, turn: -45 }, { clip: hiss, at: 12, turn: 45 }]); check(Math.abs(two[0].length / RATE - 13) < 0.05 && rms(two[0], 0, 0.45) === 0 && side(two, 0.6, 1.4) < -30 && side(two, 12.1, 12.9) > 30, 'each at its own time', two[0].length / RATE);

const c20 = { celsius: 20, humid: 50 }; check(Math.abs(air(1000, c20) * 1000 - 4.66) < 0.15 && Math.abs(air(8000, c20) * 1000 - 105) < 3, 'air takes what ISO 9613 says (dB a km at 1 and 8 kHz)', [air(1000, c20) * 1000, air(8000, c20) * 1000]);

const near = await thunder(bolt({ away: 300, turn: 40, seed: 2, reach: 1500 })), far = await thunder(bolt({ away: 8000, turn: -45, seed: 3, reach: 1500 }));
const bright = (t) => bro.ear.measure(both([t.left, t.right])).centroidHz;
check(Math.abs(near.after - 0.75) < 0.2 && far.after > 19 && far.after < 24, 'it comes as late as it is far (s)', [near.after, far.after]);
check(loudest(near.left) > 0.3 && loudest(near.left) < 3 && loudest(near.left) > 8 * loudest(far.left) && bright(near) > 1.4 * bright(far), 'near it is loud and sharp, far off low', [loudest(near.left), loudest(far.left), bright(near), bright(far)]);
check(Math.abs(side([far.left, far.right], 0, 4) + 45) < 15, 'a far one from where it struck', side([far.left, far.right], 0, 4));
const again = await thunder(bolt({ away: 300, turn: 40, seed: 2, reach: 1500 })); check(again.left.length === near.left.length && again.left.every((v, i) => v === near.left[i]), 'a seed gives the same thunder');

const wet = await rain({ seconds: 3, hard: (t) => t / 3 }); check(wet[0].every(Number.isFinite) && rms(wet[0], 2, 2.8) > 3 * rms(wet[0], 0.2, 0.8), 'rain grows as it is told', [rms(wet[0], 0.2, 0.8), rms(wet[0], 2, 2.8)]);
check(bro.ear.spatial(both(wet, 1, 3), { slices: 0 }).iacc < 0.75, 'and is all round, not in a line', bro.ear.spatial(both(wet, 1, 3), { slices: 0 }).iacc);
check(['leaf', 'wood', 'puddle', 'stone'].every((on) => loudest(drop({ on })) > 0.05), 'a drop on each thing it can fall on');

const l = Float32Array.from({ length: RATE }, (_, i) => (i > 20000 && i < 20400 ? 3 : 0.1) * Math.sin(i * 0.05)), r = l.map((v) => v / 2); ceiling([l, r], 0.9);
check(loudest(l) <= 0.9 && Math.abs(l[5000] - 0.1 * Math.sin(250)) < 1e-6 && l.every((v, i) => Math.abs(v / 2 - r[i]) < 1e-6), 'the ceiling holds, leaves the rest, and favours no side', loudest(l));
const p = Float32Array.from({ length: 2 * RATE }, (_, i) => (i < RATE ? 0.8 : 0.02) * Math.sin(i * 0.05)), before = rms(p, 0.5, 0.9) / rms(p, 1.95, 2); press([p], { from: -30, by: 2, slow: 0.1 }); check(rms(p, 0.5, 0.9) / rms(p, 1.95, 2) < 0.5 * before && loudest(p.subarray(20000)) < 1.1, 'press brings loud and soft nearer', [before, rms(p, 0.5, 0.9) / rms(p, 1.95, 2)]);
// Things handled: each is a sound, whole, the same for a seed, begins and ends in silence, and lands when it says.
const all = { grass: things.step({ on: 'grass' }), path: things.step({ on: 'path' }), boards: things.step({ on: 'boards' }), rustle: things.rustle(), page: things.page(), chart: things.page({ big: 3 }), shut: things.shut(), match: things.match(), flare: things.flare(), dies: things.flare({ out: true }), puff: things.puff(), whoosh: things.whoosh(), wood: things.creak(), iron: things.creak({ of: 'iron' }), brass: things.clink(), glass: things.clink({ of: 'glass' }), shatter: things.shatter() };
const bad = Object.entries(all).filter(([, x]) => !x.every(Number.isFinite) || loudest(x) < 0.15 || loudest(x) > 1.5 || Math.abs(x[0]) > 0.02 || Math.abs(x.at(-1)) > 0.02); check(!bad.length, 'each thing sounds, and clicks at neither end', bad.map(([n, x]) => [n, loudest(x), x[0], x.at(-1)]));
const struck = things.match({ seed: 4 }), same = things.match({ seed: 4 }), other = things.match({ seed: 5 }); check(struck.every((v, i) => v === same[i]) && struck.some((v, i) => v !== other[i]), 'a seed gives the same match, another one another');
const tall = (x) => bro.ear.measure(both([x, x])).centroidHz; check(tall(all.iron) > 2 * tall(all.wood) && tall(all.glass) > tall(all.brass) && tall(all.shatter) > 1500, 'iron creaks above wood, glass rings above brass', ['iron', 'wood', 'glass', 'brass', 'shatter'].map((n) => tall(all[n])));
const m = all.match, at = things.match.lands / RATE; check(rms(m, at, at + 0.1) > 1.3 * rms(m, 0, at - 0.03) && rms(m, at, at + 0.1) > 4 * rms(m, at + 0.6, at + 1), 'a match is drawn, catches, and then burns', [rms(m, 0, at - 0.03), rms(m, at, at + 0.1), rms(m, at + 0.6, at + 1)]);
let why = ''; try { things.step({ on: 'lava' }); } catch (e) { why = e.message; } check(why.includes('lava') && why.includes('grass'), 'a ground there is not says which there are', why);

console.log(failed ? `RESULT FAIL ${failed}` : 'RESULT PASS'); if (failed) throw new Error(`${failed} failed`);
