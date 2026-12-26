// How long a voice takes from one person's microphone to the other's ears. Two
// machines run it, or one twice: `one` has a chirp for a voice, `two` hears it
// and has a microphone that hears its speakers, so the chirp comes back.
// `one` tells the way there and back; `two`, when it is on the same machine,
// the way there, for they run by one clock. The devices are made up and silent.
// Run: apps/talk/tests/lag.sh one|two [echo] [seconds=20]

import { text, setValue, clickOn } from '/lib/kit/test.js';
import { app } from '/app/main.js';
import settings from '/app/settings.js';

const [END, ...how] = scriptArgs, one = END === 'one';
const echo = how.includes('echo');      // with the echo and the noise taken out
const SECONDS = Number((how.find((h) => h.startsWith('seconds=')) || 'seconds=20').slice(8));
const EVERY = 0.5, RATE = 48000;
const { mesh, mic } = app;

/** The page as in a window: 60 frames a second by the wall's clock. */
let frame = Date.now();
function until(ready, what, seconds = 40) {
    const end = Date.now() + seconds * 1000;
    while (!ready()) {
        if (Date.now() > end) throw new Error('timed out: ' + what);
        advanceTime(1000 / 60);
        const now = Date.now();
        frame = Math.max(frame + 1000 / 60, now);
        wallSleep(Math.round(frame - now));
    }
}

audioDevices([
    { kind: 'audiooutput', id: 'speakers', name: 'Speakers', isDefault: true },
    { kind: 'audioinput', id: 'mic', name: 'Microphone', isDefault: true, ...(one ? { chirpEvery: EVERY } : { hears: 'speakers', hearsGain: 1, hearsDelay: 0 }) },
]);
runFrames(1, { audioLatencyMs: 5 });      // an output that runs by the clock, made up too
Object.assign(settings, { quiet: false, echo, key: '' });
mic.gated = false;
mic.echo = echo;
mesh.id = one ? 'lag-b-one' : 'lag-a-two';
mesh.discovery.port = 48912;
mesh.discovery.renew();

const other = one ? 'lag-a-two' : 'lag-b-one';
const them = () => mesh.people.get(other);
setValue('#name', END);
clickOn('#join');
until(() => mesh.joined && them() && them().linked && them().connected, 'the other one', 120);
clickOn(`.person[data-id="${other}"] .talk`);
until(() => text('#sign-title') === 'Microphone live' && mic.track, 'the microphone is live');
if (!echo) mic.track.applyConstraints({ noiseSuppression: false });

/** The chirp of the made-up microphones (broaudio/null_audio.h). */
const chirp = Float32Array.from({ length: RATE * 0.04 }, (_, i) => {
    const t = i / RATE, part = t / 0.04;
    return 0.5 * Math.min(1, part * 10, (1 - part) * 10) * Math.sin(2 * Math.PI * t * (300 + 1350 * part));
});
const power = chirp.reduce((sum, v) => sum + v * v, 0);

/** Where in `sound` the chirp is, in samples, and how like it that is, 0..1. */
function find(sound) {
    let best = 0, at = 0;
    for (let lag = 0; lag + chirp.length <= sound.length; lag++) {
        let sum = 0, there = 1e-9;
        for (let i = 0; i < chirp.length; i++) { const v = sound[lag + i]; sum += v * chirp[i]; there += v * v; }
        const like = Math.abs(sum) / Math.sqrt(there * power);
        if (like > best && there > 0.01) { best = like; at = lag; }
    }
    return { at, like: best };
}

const heard = [];                       // looked through afterwards, for a page that stands still sends nothing
const live = Date.now();
let next = Math.ceil(audioDeviceClock() / EVERY + 6) * EVERY;   // (it settles first)
while (Date.now() - live < SECONDS * 1000) {
    until(() => audioDeviceClock() > next + EVERY + 0.06, 'the time passes');
    heard.push(audioDeviceSound('speakers', next, EVERY + 0.04));
    next += EVERY;
}
let playing = null;
them().peer.pc.getStats().then((all) => { playing = Array.from(all.values()); });
until(() => playing, 'the numbers');
// Both have heard all by then. The search below stands still for seconds, which
// the other end would take for a lost connection.
until(() => Date.now() - live > SECONDS * 1000 + 4000, 'the other one ends');
mesh.close();
const lags = heard.map(find).filter((f) => f.like > 0.6).map((f) => f.at / RATE * 1000).sort((a, b) => a - b);
const part = (p) => lags.length ? lags[Math.min(lags.length - 1, Math.floor(p * lags.length))].toFixed(1) : '-';
console.log(`LAG ${END} ${one ? 'there and back' : 'one way (one machine only)'}: median ${part(0.5)} ms, least ${part(0)}, nine in ten under ${part(0.9)}; heard ${lags.length} of ${heard.length}`);
for (const s of playing) {
    if (s.type === 'inbound-rtp' && s.kind === 'audio') {
        console.log(`LAG ${END} jitter buffer ${(1000 * s.jitterBufferDelay / s.jitterBufferEmittedCount).toFixed(1)} ms, wanted ${(1000 * s.jitterBufferTargetDelay / s.jitterBufferEmittedCount).toFixed(1)}; jitter ${(1000 * s.jitter).toFixed(1)} ms; made up ${s.concealedSamples} of ${s.totalSamplesReceived}`);
    }
    if (s.type === 'media-playout') console.log(`LAG ${END} to the speakers after it ${(1000 * s.totalPlayoutDelay / s.totalSamplesCount).toFixed(1)} ms, ${s.synthesizedSamplesEvents} gaps`);
}
