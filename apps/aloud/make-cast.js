// Makes cast.json, the voices agents speak with: each is described in words to
// the voice design model, and what it says is put, as the point it has among
// all voices, where the speaking model (customvoice) has its own speakers. The
// moods are directions from the emotion basis beside the Base model.
//
//   bro-headless --grant files apps/aloud apps/aloud/make-cast.js -- <folder with the three qwen-tts models> [cuda|vulkan]
import { VOICES } from './voices.js';
const fs = require('fs');
const [root, device] = bro.app.argv;

const packed = (v) => Buffer.from(Float32Array.from(v).buffer).toString('base64');
const LINES = [
    'Good evening. I have been through all of it, twice, and I think you will like what I found.',
    'There is one small thing left to decide, so tell me which way you would rather go, and I will see to the rest.',
];

const design = bro.tts.loadQwen(root + '/1.7B-voicedesign', { device });
const spoken = (line, o) => new Promise((ok, no) => bro.tts.synthesize(design, line, { ...o, onDone: (r, info) => (r && r.samples ? ok(r) : no(new Error(info && info.error || 'nothing said'))) }));
const takes = [];
for (const v of VOICES) {
    const of = [];
    for (const [i, line] of LINES.entries()) of.push(await spoken(line, { instruct: v.words, language: 'english', temperature: 0.6, topK: 50, seed: (v.seed || 1) + i }));
    takes.push(of);
}
design.dispose?.();

const base = bro.tts.loadQwen(root + '/0.6B-Base', { device });
const cast = VOICES.map((v, k) => {
    const points = takes[k].map((t) => base.embedSpeaker(t.samples, t.sampleRate));
    const mean = points[0].map((x, d) => points.reduce((s, p) => s + p[d], 0) / points.length);
    // (An average of points lies nearer the middle than they do.)
    const size = (p) => Math.hypot(...p), grow = points.reduce((s, p) => s + size(p), 0) / points.length / size(mean);
    console.log('VOICE', v.name, takes[k].map((t) => (t.samples.length / t.sampleRate).toFixed(1) + ' s').join(' '));
    return { name: v.name, words: v.words, ...(v.accent ? { accent: v.accent } : {}), at: packed(mean.map((x) => x * grow)) };
});

const basis = JSON.parse(fs.readFileSync(root + '/0.6B-Base/emotion_basis.json', 'utf8'));
const MOODS = { glad: 'HAP', sad: 'SAD', cross: 'ANG', worried: 'FEA', surprised: 'SUR', disgusted: 'DIS' };
const moods = Object.fromEntries(Object.entries(MOODS).map(([mood, e]) => [mood, packed(basis.full[e].map((x) => x * basis.defaultAlpha[e]))]));
fs.writeFileSync(bro.app.dir + '/cast.json', JSON.stringify({ moods, voices: cast }, null, 1) + '\n');
console.log('CAST', cast.length);
