// firesound.js — a fire's sound (lib/fire/sound.js) rendered offline, to
// hear and to measure: `s` seconds of the roar and hiss of a fire of `kW`
// giving `steam` g/s, its flames flaring at the puffing rate, with a crack
// for each speck thrown at `cracks` a second (the bonfire throws about 4 a
// second at 100 kW), a few of them bursts. Reads it with bro.ear.quality, part by part
// and all together, and writes <out>.wav (by default the app's cache folder's fire.wav).
//   bro-headless --no-gpu demos/bonfire demos/bonfire/tests/firesound.js -- [kW=100] [steam=0.5] [cracks=4] [s=8] [out=path]
import { ROAR, CRACK, createFireSound } from "/lib/fire/sound.js";

const args = Object.fromEntries((globalThis.scriptArgs ?? []).map((a) => a.split('=')));
const kW = Number(args.kW ?? 100), steam = Number(args.steam ?? 0.5) / 1000, rate = Number(args.cracks ?? 4), s = Number(args.s ?? 8);
// (Into the app's own cache, as it may write there.)
const out = args.out ?? `${bro.app.cacheDir}/fire`, SR = 48000;
const roar = new SynthGraph({ ...ROAR, duration: s }), crack = new SynthGraph(CRACK);
const sound = createFireSound(null, [0, 0, 0]);
sound.update(0, { power: kW * 1000, flare: 1, steam });
const { roar: roarGain, rumble: rumbleGain, hiss: hissGain, cutoff } = sound.now;
const held = roar.render({ seed: 3, sampleRate: SR, params: { 'roar.gain': roarGain, 'rumble.gain': rumbleGain, 'hiss.gain': hissGain, 'rlp.cutoff': cutoff } }).getChannelData(0);
// (The flames flare at the puffing rate, ~2.7 Hz for a fire 0.3 m across: the roar swells with them.)
const mix = new Float32Array(Math.round(s * SR));
for (let i = 0; i < mix.length && i < held.length; i++) mix[i] = held[i] * (1 + 0.35 * Math.sin(2 * Math.PI * 2.7 * i / SR + 0.6 * Math.sin(2 * Math.PI * 0.4 * i / SR)));
const roarOnly = mix.slice();
let n = 0, seed = 10;
for (let t = -Math.log(Math.random()) / rate; t < s - 0.2; t += -Math.log(Math.random()) / rate) {
    const burst = Math.random() < 0.08 ? 4 + Math.floor(8 * Math.random()) : 1;
    const c = crack.render({ seed: seed++, sampleRate: SR }).getChannelData(0), g = Math.min(0.15 * Math.sqrt(burst), 1.2), at = Math.round(t * SR);
    for (let i = 0; i < c.length && at + i < mix.length; i++) mix[at + i] += c[i] * g;
    n++;
}
const rms = (a) => 20 * Math.log10(Math.sqrt(a.reduce((x, v) => x + v * v, 0) / a.length) + 1e-12);
const peak = (a) => 20 * Math.log10(a.reduce((x, v) => Math.max(x, Math.abs(v)), 0) + 1e-12);
console.log(`a fire of ${kW} kW: roar ${roarGain.toFixed(3)} (rumble ${rumbleGain.toFixed(3)}) below ${cutoff.toFixed(0)} Hz, hiss ${hissGain.toFixed(3)}; ${n} cracks over ${s} s`);
console.log(`  the roar alone: ${rms(roarOnly).toFixed(1)} dB rms, ${peak(roarOnly).toFixed(1)} dB peak: ${bro.ear.quality(roarOnly, { sampleRate: SR }).text}`);
const one = crack.render({ seed: 1, sampleRate: SR }).getChannelData(0);
console.log(`  a crack: ${(one.length / SR * 1000).toFixed(0)} ms, ${peak(one).toFixed(1)} dB peak: ${bro.ear.quality(one, { sampleRate: SR }).text}`);
console.log(`  all of it: ${rms(mix).toFixed(1)} dB rms, ${peak(mix).toFixed(1)} dB peak: ${bro.ear.quality(mix, { sampleRate: SR }).text}`);
const ctx = new AudioContext();
console.log(`  wrote ${out}.wav: ${ctx.saveWav(`${out}.wav`, mix, 1, SR)}`);
