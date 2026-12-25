// voices.js — what a narration can be spoken by, and when its words are said.
//
// A voice is { key, speak(text) }: `speak` gives { samples, sampleRate, words }, one channel
// of sound and [{ text, start, end }] in seconds, or no `words` when it does not know them.
// `key` names all that the sound depends on beside the text, so that a line spoken once is
// kept (narration.js). What bro has to make one from:
//
//   bro.tts       models that give samples: Qwen3-TTS, OmniVoice, Kokoro, Supertonic. With a
//                 `seed` the same words are the same samples again.
//   bro.stt       Parakeet, which says when each word of a known text is spoken.
//   speechSynthesis   the system's voices. They are played and give no samples, so a film
//                 cannot have them.

const letters = (w) => w.replace(/[^\p{L}\p{N}]/gu, '').length;
// How long a word is in the saying, against others, and the rest after it.
const weight = (w) => letters(w) + 1.6;
const rest = (w) => (/[.!?…]["'”’)]*$/.test(w) ? 6 : /[,;:–—]["'”’)]*$/.test(w) ? 3 : 0);
const wordsOf = (text) => text.split(/\s+/).filter(Boolean);

/** Where in a sound there is speech: [{ from, to }] in seconds, parted by at least `gap` of quiet. */
export function voiced(samples, sampleRate, { gap = 0.12, under = 32 } = {}) {
    const block = Math.max(1, Math.round(sampleRate / 100)), n = Math.ceil(samples.length / block), level = new Float32Array(n), out = [];
    let most = 0;
    for (let b = 0; b < n; b++) {
        const from = b * block, to = Math.min(samples.length, from + block);
        let sum = 0;
        for (let i = from; i < to; i++) sum += samples[i] * samples[i];
        level[b] = Math.sqrt(sum / (to - from));
        if (level[b] > most) most = level[b];
    }
    if (!(most > 1e-5)) return out;
    const least = most * 10 ** (-under / 20);
    for (let b = 0; b < n; b++) {
        if (level[b] < least) continue;
        const from = b * block / sampleRate, to = Math.min(samples.length, (b + 1) * block) / sampleRate, last = out[out.length - 1];
        if (last && from - last.to < gap) last.to = to; else out.push({ from, to });
    }
    return out;
}

/**
 * About when each word of a text is said, by how long the words are: [{ text, start, end }].
 * With `samples` the words are laid over where there is sound, so that pauses fall between
 * them; with `seconds` alone, over that time. Good to a third of a second or so.
 */
export function guessWords(text, { samples = null, sampleRate = 48000, seconds = 0 } = {}) {
    const words = wordsOf(text), spans = samples ? voiced(samples, sampleRate) : [];
    if (!words.length) return [];
    if (!spans.length) {
        const total = seconds || (samples ? samples.length / sampleRate : 0), all = words.reduce((n, w, i) => n + weight(w) + (i < words.length - 1 ? rest(w) : 0), 0);
        let at = 0;
        return words.map((w) => { const start = at / all * total, end = (at + weight(w)) / all * total; at += weight(w) + rest(w); return { text: w, start, end }; });
    }
    const spoken = spans.reduce((n, s) => n + s.to - s.from, 0), all = words.reduce((n, w) => n + weight(w), 0);
    // A time counted in speech alone, as one in the sound: at a pause, its near side for an end and its far one for a start.
    const NEAR = 0.03;
    const place = (t, far) => {
        for (const s of spans) {
            const len = s.to - s.from;
            if (far ? t < len - NEAR : t <= len + NEAR) return s.from + Math.min(len, Math.max(0, t));
            t -= len;
        }
        return spans[spans.length - 1].to;
    };
    let at = 0;
    return words.map((w) => {
        const start = place(at / all * spoken, true), end = place((at + weight(w)) / all * spoken, false);
        at += weight(w);
        return { text: w, start, end: Math.max(start, end) };
    });
}

/** A voice that says nothing, in the time that saying it would take: to lay a film out before there is a narrator. */
export function silentVoice({ speed = 15, sampleRate = 48000 } = {}) {
    return {
        key: `silent ${speed} ${sampleRate}`,
        speak(text) {
            const words = wordsOf(text), units = words.reduce((n, w, i) => n + weight(w) + (i < words.length - 1 ? rest(w) : 0), 0), seconds = Math.max(0.2, units / (speed * 1.25));
            return { samples: new Float32Array(Math.ceil(seconds * sampleRate)), sampleRate, words: guessWords(text, { seconds }) };
        },
    };
}

const is = (model, name) => typeof bro.tts[name] === 'function' && model instanceof bro.tts[name];

/**
 * A voice from a loaded model of bro.tts. `aligner` is a Parakeet model of bro.stt, without which
 * the words' times are guessed. The rest goes to the model: `instruct`, `seed`, `prompt`,
 * `voice` (Kokoro's and Supertonic's) ... `key` has to name the model and voice.
 */
export function modelVoice(model, { key, aligner = null, voice = null, ...options }) {
    if (!key) throw new Error('film: a voice needs a key, which names its model and how it speaks');
    // Both report the same way: (result, { cancelled, error }).
    const asked = (start) => new Promise((resolve, reject) => {
        start((result, info) => {
            if (info && info.error) reject(new Error(info.error));
            else if (info && info.cancelled) reject(new Error('the voice was stopped'));
            else resolve(result);
        });
    });
    const plain = Object.fromEntries(Object.entries(options).filter(([, v]) => ['string', 'number', 'boolean'].includes(typeof v)));
    return {
        key: `${key} ${JSON.stringify(plain)} ${aligner ? 'aligned' : 'guessed'}`,
        async speak(text) {
            const own = is(model, 'QwenTtsModel') && aligner ? { align: aligner } : {};
            const r = await asked((onDone) => (is(model, 'KokoroModel')
                ? bro.tts.synthesize(model, bro.tts.phonemize(text), voice, { ...options, onDone })
                : bro.tts.synthesize(model, text, { ...options, ...own, ...(voice ? { voice } : {}), onDone })));
            let { words } = r;
            if (!words && aligner) ({ words } = await asked((onDone) => aligner.align({ samples: r.samples, sampleRate: r.sampleRate }, text, { onDone })));
            return { samples: r.samples, sampleRate: r.sampleRate, words };
        },
    };
}

// Models that are loaded, so that a cast of several voices loads each once.
const loaded = new Map();

/**
 * The best voice there are weights for on this machine, or null: Qwen3-TTS, which is told
 * in words how to speak, else Kokoro. Its words are timed by Parakeet when that is there.
 */
export async function localVoice({ instruct = 'A calm, clear narrator with a warm low voice, unhurried.', seed = 7, temperature = 0.45 } = {}) {
    if (typeof bro === 'undefined' || !bro.tts || !bro.tts.loadQwen) return null;
    const { findWeights } = await import('/lib/kit/weights.js');
    const load = (loader, dir) => {
        if (!loaded.has(dir)) loaded.set(dir, new Promise((resolve, reject) => { loader(dir, { onReady: resolve, onError: (m) => { loaded.delete(dir); reject(new Error(m)); } }); }));
        return loaded.get(dir);
    };
    const model = 'model.safetensors';
    const hears = bro.stt && bro.stt.loadParakeet && findWeights(['brosoundml/weights/parakeet/0.6b-v3'], { probe: 'tokenizer.json' });
    const designed = findWeights(['brosoundml/weights/qwen-tts/1.7B-voicedesign'], { probe: model });
    const kokoro = designed ? null : findWeights(['brosoundml/weights/kokoro', 'brosoundml-data/kokoro'], { probe: model });
    if (!designed && !kokoro) return null;
    const aligner = hears ? await load(bro.stt.loadParakeet, hears) : null;
    if (designed) return modelVoice(await load(bro.tts.loadQwen, designed), { key: 'qwen 1.7B voicedesign', aligner, instruct, seed, temperature });
    const k = await load(bro.tts.loadKokoro, kokoro);
    return modelVoice(k, { key: 'kokoro af_heart', aligner, voice: k.loadVoice(kokoro + '/voices/af_heart.bin') });
}
