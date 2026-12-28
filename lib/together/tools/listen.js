// listen.js — the sounds of a game that has a sound.js, without playing any: each one measured, all of them in a row as
// sounds.wav, and some time of a night played by two computers as night.wav, both in the folder given.
//   bro-headless --no-gpu --grant declared,files games/<name> lib/together/tools/listen.js -- <folder> [seconds] [from second] [seconds of quiet before each bell] [least seconds between two deeds of the one who hears]
import { RATE } from '/lib/together/sound.js';
const [own, rules, partner] = await Promise.all([import('/app/sound.js'), import('/app/rules.js'), import('/app/partner.js')]);
const args = bro.app.argv.slice(bro.app.argv.indexOf('--') + 1), folder = args[0], SECONDS = Number(args[1]) || 60, FROM = Number(args[2]) || 0, THINK = Number(args[3]) || 0, PACE = Number(args[4]) || 0;
const all = [...Object.entries(own.SOUNDS), ...Object.entries(own.VOICES || {}).flatMap(([k, f]) => [1, 5, 9].map((n) => [`${k} ${n}`, () => f(n)]))].map(([name, f]) => [name, f()]);
for (const [name, d] of all) {
    let e = 0, end = 0; d.forEach((v, i) => { e += v * v; if (Math.abs(v) > 0.02) end = i; });
    const q = bro.ear.quality(d, { sampleRate: RATE });
    console.log(name.padEnd(10), `${(end / RATE).toFixed(2)} s`, `rms ${Math.sqrt(e / d.length).toFixed(3)}`, 'low/mid/presence/air', Object.values(q.bands).map((v) => v.toFixed(0)).join(' '), q.text);
}
const save = (name, l, r) => { const both = new Float32Array(l.length * 2); for (let i = 0; i < l.length; i++) { both[2 * i] = l[i]; both[2 * i + 1] = r[i]; } console.log(new AudioContext().saveWav(`${folder}/${name}.wav`, both, 2, RATE) ? `${folder}/${name}.wav` : `${name} not written`); };
const gap = Math.round(RATE * 0.3), row = new Float32Array(all.reduce((a, [, d]) => a + d.length + gap, 0)); let at = 0;
for (const [, d] of all) { row.set(d, at); at += d.length + gap; }
save('sounds', row, row);

const s = rules.createState(21, [{ name: 'A', computer: true }, { name: 'B', computer: true }]), mix = new OfflineAudioContext(2, SECONDS * RATE, RATE), sound = own.createSound(0.7), told = {}, when = []; let now = 0, seen = 0;
sound.begin(mix, () => now);
// (Which sound comes when, so that what somebody hears at a second can be found.)
sound.watch((name, g, at) => when.push(`${at.toFixed(1)} ${name} ${g.toFixed(2)}`));
// (Computers ring at once. People think first: that quiet is put before each bell.)
let quiet = 0, was = -1, did = -1e9;
for (let f = 0; f < (FROM + SECONDS) * 60 && s.phase !== rules.OVER; f++) {
    if (s.phase !== was) { was = s.phase; if (was === rules.RINGS && f / 60 >= FROM) quiet += THINK; }
    now = f / 60 - FROM + quiet; const on = now >= 0 && now < SECONDS - 4;
    rules.tick(s, s.players.map((p) => (p.on && partner.think ? partner.think(s, p, 0.8) : 0)));
    for (const e of s.events) if (e.id > seen) { seen = e.id; if (PACE && e.p === 0 && on) { const wait = did + PACE - now; if (wait > 0 && wait < PACE) { quiet += wait; now += wait; } did = now; } if (on) { sound.hear(e, s, 0); told[e.what] = (told[e.what] || 0) + 1; } }
    if (on && sound.street) sound.street(s, 0);
    if (on && sound.bell &&s.phase === rules.RINGS) sound.bell(s, s.t / rules.STEP);
}
const heard = await mix.startRendering(), l = heard.getChannelData(0), r = heard.getChannelData(1); let peak = 0; for (let i = 0; i < l.length; i++) peak = Math.max(peak, Math.abs(l[i]), Math.abs(r[i]));
console.log('RESULT the night:', bro.ear.quality(heard).text, 'peak', peak.toFixed(2), JSON.stringify(told)); console.log('second, sound, how loud:', when.join(', ')); save('night', l, r);
