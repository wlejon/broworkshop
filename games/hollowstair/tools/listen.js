// listen.js — every sound looked at by bro.ear, and one turn mixed to turn.wav in the app's folder:
//   bro-headless --grant declared,files games/hollowstair games/hollowstair/tools/listen.js
import { VOICES, OTHERS, level, RATE, tower, pitch } from '/app/sound.js';
const t0 = performance.now(), all = [...VOICES.flatMap((f, k) => [1, 5, 9].map((n) => ['kind ' + k + ' note ' + n, f(n)])), ...Object.entries(OTHERS).map(([k, f]) => [k, f()])];
for (const [name, d] of all) { let peak = 0, e = 0; for (const v of d) { peak = Math.max(peak, Math.abs(v)); e += v * v; } const q = bro.ear.quality(d, { sampleRate: RATE }), want = name.startsWith('kind') ? pitch(+name.at(-1), [293.66, 293.66, 146.83, 293.66][+name[5]]) : 0; console.log(name.padEnd(14), 'rms ' + Math.sqrt(e / d.length).toFixed(3), 'f0 ' + (q.f0Hz ? q.f0Hz.toFixed(1) : '-') + (want ? ' of ' + want.toFixed(1) : ''), 'low/mid/pres/air', Object.values(q.bands).map((v) => v.toFixed(0)).join(' '), 'noise ' + q.noisePercent.toFixed(0) + '%', q.text); }
// One turn as somebody would hear it: two runs and a group, a strike held and one not.
const BEATS = [[[2, 2]], [[2, 3], [0, 3], [1, 3], [3, 3]], [[2, 4], [0, 4]], [[0, 5], [3, 5]], [[0, 6], [3, 6]], [[0, 7], [3, 7]], [[3, 8]], [], []];
const mix = new OfflineAudioContext(2, RATE * 9, RATE), put = (d, at, g, pan) => { const b = mix.createBuffer(1, d.length, RATE); b.copyToChannel(d, 0); const src = mix.createBufferSource(), v = mix.createGain(), p = mix.createStereoPanner(), w = mix.createGain(); src.buffer = b; v.gain.value = g; p.pan.value = pan; w.gain.value = 0.35; src.connect(v).connect(p).connect(mix.destination); p.connect(w).connect(room); src.start(at); };
const room = mix.createConvolver(), l = tower(2.8, 3), r = tower(2.8, 7), rb = mix.createBuffer(2, l.length, RATE); rb.copyToChannel(l, 0); rb.copyToChannel(r, 1); room.normalize = false; room.buffer = rb; room.connect(mix.destination);
BEATS.forEach((who, i) => { const at = 0.2 + i * 34 / 60; for (const [k, n] of who) put(VOICES[k](n), at, level(k, n) * 0.72, (n - 5) / 7); if (i === 2) put(OTHERS.held(), at + 0.31, 0.45, -0.3); if (i === 5) put(OTHERS.slam(), at + 0.31, 0.8, 0.2); });
const heard = await mix.startRendering();
console.log('turn: ' + bro.ear.quality(heard).text);
const l2 = heard.getChannelData(0), r2 = heard.getChannelData(1), both = new Float32Array(l2.length * 2);
for (let i = 0; i < l2.length; i++) { both[i * 2] = l2[i]; both[i * 2 + 1] = r2[i]; }
const path = bro.app.configDir + '/turn.wav';
console.log(new AudioContext().saveWav(path, both, 2, RATE) ? path : 'not written');
