// ears.js — what a visitor says aloud, as words (bro.stt's Parakeet), and what
// the keeper says, aloud (bro.tts's Kokoro). Each does one thing at a time.

/** Calls of `fn`, an async function, one after another. */
const inTurn = (fn) => { let last = Promise.resolve(); return (...a) => { const now = last.then(() => fn(...a)); last = now.catch(() => {}); return now; }; };

/**
 * The ears of the weights in `dir` (parakeet-tdt-0.6b-v3). Resolves to
 * hear(pcm), 16 kHz mono floats, which resolves to the words in it, or ''.
 */
export async function loadEars(dir) {
    const model = await new Promise((yes, no) => bro.stt.loadParakeet(dir, { onReady: yes, onError: (m) => no(new Error(m)) })), words = model.tokenizer ?? bro.stt.loadParakeetTokenizer(`${dir}/tokenizer.json`);
    return inTurn((pcm) => new Promise((yes, no) => {
        model.transcribe(pcm, { onDone: (got, { error } = {}) => (error || !got ? no(new Error(error ?? 'nothing was made of it')) : yes(words.decode(got.tokenIds).trim())) });
    }));
}

/**
 * The voice `name` of the weights in `dir` (Kokoro), what turns English into
 * sounds in `assets` (brosoundml-data). Resolves to say(text), which resolves
 * to { samples, sampleRate }.
 */
export async function loadVoice(dir, name, assets) {
    bro.tts.setAssets({ lexicon: `${assets}/g2p/lexicon_en_us.bin`, pos: `${assets}/pos_tagger/model.bin`, kokoroConfig: `${dir}/config.json` });
    const model = await new Promise((yes, no) => bro.tts.loadKokoro(dir, { onReady: yes, onError: (m) => no(new Error(m)) })), voice = model.loadVoice(`${dir}/voices/${name}.bin`);
    const say = inTurn((text) => new Promise((yes, no) => {
        bro.tts.synthesize(model, bro.tts.phonemize(text), voice, { speed: 0.95, onDone: (got, { error } = {}) => (error || !got ? no(new Error(error ?? 'nothing was said')) : yes(got)) });
    }));
    // (The first it says takes seconds to come: said here, to nobody.)
    await say('Good morning to you, and welcome to the valley.');
    return say;
}
