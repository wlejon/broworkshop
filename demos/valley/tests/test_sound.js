// What is heard in the valley (sounds/sound.js): that its tunes are whole
// loops, in tune; and that who plays, what burns and what stops doing so are
// heard, and no more, when they are there.
// Run: bro-headless --grant net,files demos/valley demos/valley/tests/test_sound.js -- world
import { check, eq } from "/lib/kit/test.js";
import { createKit } from "/app/make/kit.js";
import { openPlace } from "/app/place.js";
import { createSound } from "/app/sounds/sound.js";
import { tune } from "/app/sounds/tunes.js";
import { made } from "/app/tests/worlds.js";
import { PLAYED } from "/app/world/roles.js";

for (const kind of PLAYED) {
    const sr = 16000, s = tune(sr, kind, 1), rms = Math.sqrt(s.reduce((a, v) => a + v * v, 0) / s.length);
    check(s.every(Number.isFinite) && Math.abs(rms - 0.1) < 0.005, `${kind}: its level is ${rms}`);
    let most = 0;
    for (let i = 1; i < s.length; i++) most = Math.max(most, Math.abs(s[i] - s[i - 1]));
    check(Math.abs(s[0] - s.at(-1)) <= most, `${kind}: no seam where it begins again`);
}

const { store, clock } = made(), p = await openPlace({ store, now: () => clock.ms }), { land } = p, sound = p.sound = createSound(p);
await sound.ready;
const x = land.middle(0) + 8, put = async (id, z, make) => {
    const y = land.landAt(x, z), { kit, recipe } = createKit({ ground: () => 0 });
    make(kit);
    await p.things.show({ id, recipe: recipe(), made: 1, x, y, z, yaw: 0 });
    return { x, y, z, yaw: 0 };
};
const minstrel = await put('minstrel', -3, (k) => { k.figure({ high: 1.7 }); k.lute(); }), fire = await put('fire', -6, (k) => k.fire({ at: [0, 0, 0], wide: 0.6 }));
p.look([x, land.landAt(x, 1) + 1.6, 1], [x, land.landAt(x, -3) + 1, -3], 50);
/** What is heard of what stands there, after a few seconds of it as `things`; and how loud it all is (in the quieter moments, as a bird may sing in the rest). */
const hear = (things) => {
    p.posed = { ...p.host.world, things, time: 12 * 3600 };
    runFrames(120, { stepMs: 1000 / 30 });
    sound.ctx.startRecording({ channels: 1, seconds: 2 });
    runFrames(60, { stepMs: 1000 / 30 });
    const pcm = sound.ctx.stopRecording();
    const n = Math.floor(pcm.length / 20), levels = Array.from({ length: 20 }, (_, k) => Math.sqrt(pcm.subarray(k * n, k * n + n).reduce((a, v) => a + v * v, 0) / n)).sort((a, b) => a - b);
    return { heard: sound.heard.sort(), rms: levels[5] };
};
const quiet = hear({ minstrel, fire: { ...fire, fire: 0 } });
eq(quiet.heard, [], 'nobody plays and nothing burns');
check(quiet.rms > 1e-4, `but the valley itself is heard: ${quiet.rms}`);
const plays = hear({ minstrel: { ...minstrel, pose: 'play' }, fire: { ...fire, fire: 1 } });
eq(plays.heard, ['fire blaze0', 'fire crackle0', 'minstrel tune']);
check(plays.rms > 2 * quiet.rms, `one who plays is heard over it: ${plays.rms} to ${quiet.rms}`);
eq(hear({ minstrel, fire: { ...fire, fire: 0 } }).heard, [], 'and both have stopped');
eq(hear({ minstrel, fire: { ...fire, fire: 0, plays: { tune: 'organ', loud: 1 } } }).heard, ['fire tune'], 'what is given music to play plays it, whatever it is');
// What goes by itself is heard by how it goes: the air its ends go through.
const arms = await put('arms', -9, (k) => { k.beam([0, 0, 0], [0, 6, 0], { wide: 0.2 }); k.part('sails', { at: [0, 6, 0.3] }, (s) => { s.beam([-5, 0, 0], [5, 0, 0], { wide: 0.3 }); }); }), still = { minstrel, fire: { ...fire, fire: 0 } };
eq(hear({ ...still, arms }).heard, [], 'it stands');
eq(hear({ ...still, arms: { ...arms, turns: { part: 'sails', rate: 10, about: 'z' } } }).heard, ['arms sails']);
eq(hear({ ...still, arms: { ...arms, turns: null, sways: { part: 'sails', far: 1, about: 'z' } } }).heard, ['arms rush sails']);
// What hums does so as it stands, and what is flown with no engine rushes.
const saucer = await put('saucer', -12, (k) => { k.ball([1.5, 0.4, 1.5], { at: [0, 0.6, 0], of: 'steel' }); k.hum({ pitch: 0.9 }); });
eq(hear({ ...still, saucer }).heard, ['saucer hum']);
eq(hear({ ...still, saucer: { ...saucer, going: 12, air: { bank: 0, climb: 0, flap: 0 } } }).heard, ['saucer air', 'saucer hum']);
sound.mute();
check(hear({ minstrel, fire }).rms < 0.05 * quiet.rms, 'and it can be silenced');
p.host.close();
console.log('valley, as it is heard: passed');
process.exit(0);
