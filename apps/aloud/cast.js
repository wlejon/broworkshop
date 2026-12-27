// The cast (cast.json, made by make-cast.js) as the speaking model takes it.
const fs = require('fs');

const floats = (text) => { const b = Buffer.from(text, 'base64'); return new Float32Array(b.buffer.slice(b.byteOffset, b.byteOffset + b.length)); };
const added = (to, x, much) => { for (let i = 0; i < to.length; i++) to[i] += x[i] * much; return to; };

export function readCast(file = bro.app.dir + '/cast.json') {
    const { voices, moods } = JSON.parse(fs.readFileSync(file, 'utf8'));
    return { voices: new Map(voices.map((v) => [v.name, { ...v, at: floats(v.at) }])), moods: new Map(Object.entries(moods).map(([m, x]) => [m, floats(x)])) };
}

/**
 * What synthesizing as `name` needs.
 * @param {Object<string, number>} [mood] how much of each: 1 is plain to hear, 0.4 a touch, 1.5 a lot
 */
export function asVoice(cast, model, name, mood = {}) {
    const v = cast.voices.get(name), much = Object.entries(mood).filter(([, a]) => a);
    const o = { speakerVector: v.at, language: 'english' };
    if (much.length) o.voiceSteer = much.reduce((x, [m, a]) => added(x, cast.moods.get(m), a), new Float32Array(v.at.length));
    if (v.accent) {
        const en = Float32Array.from(model.languageEmbedding('english')), to = Float32Array.from(en);
        for (const [l, a] of Object.entries(v.accent)) { const x = model.languageEmbedding(l); for (let i = 0; i < to.length; i++) to[i] += a * (x[i] - en[i]); }
        o.languageVector = to;
    }
    return o;
}
