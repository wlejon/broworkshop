// render.js — a film as a file: every frame painted once, at its own time, and the sound
// to the sample. How fast the machine is changes how long it takes and nothing else.

import { filmLength, mustHold } from './film.js';
import { interleaved, mixFilm } from './sound.js';
import { Stage } from './stage.js';
import { breather } from './time.js';

/**
 * Render to `path`, .webm, .mp4 or .mov (or .gif, without sound): resolves to
 * { path, frames, width, height, mix }. `from` and `to` are frames; `scale` makes it smaller,
 * and a .gif has only each `every`th frame;
 * `quality` is 'realtime', 'good' or 'best', `codec` 'h264' (with AAC, what every player
 * takes), 'vp9' or 'av1'; unsaid, it is 'h264' for .mp4 and .mov where this machine has it,
 * and else 'vp9'. The file has its name only when it is whole. A media that cannot be shown stops it, unless `missing: true`.
 */
export async function renderFilm(film, path, { pool, from = 0, to = filmLength(film), scale = 1, every = 1, quality = 'good', codec = null, bitrateKbps, sound = true, missing = false, mix = null, onProgress = null, signal = null } = {}) {
    const fs = require('fs'), even = (x) => Math.max(2, 2 * Math.round(x * scale / 2)), width = even(film.width), height = even(film.height);
    mustHold(film);
    from = Math.max(0, Math.round(from));
    to = Math.min(filmLength(film), Math.round(to));
    if (to <= from) throw new Error('film: there is nothing to render');
    const wrong = await pool.ready(film);
    if (wrong.length && !missing) throw new Error('film: ' + wrong.map((w) => `${(film.media[w.media] || {}).path || w.media}: ${w.message}`).join('; '));
    const m = /^(.*?)(\.[^.\\/]+)$/.exec(path);
    if (!m || !/^\.(webm|mp4|mov|gif)$/i.test(m[2])) throw new Error('film: a file is .webm, .mp4, .mov or .gif');
    const gif = /gif$/i.test(m[2]), part = `${m[1]}.part${m[2]}`, [num, den] = Array.isArray(film.fps) ? film.fps : Number.isInteger(film.fps) ? [film.fps, 1] : [Math.round(film.fps * 1000), 1000];
    const stop = () => { if (signal && signal.aborted) throw signal.reason || new Error('stopped'); };
    if (!gif) every = 1;
    if (!sound || gif) mix = null;
    else if (!mix) mix = await mixFilm(film, pool, { from, to, signal, onProgress: onProgress && ((u) => onProgress(u * 0.1)) });
    stop();
    const options = { path: part, width, height, fps: num, fpsDen: den, quality, codec: codec || (/webm$/i.test(m[2]) ? 'vp9' : 'h264') };
    if (bitrateKbps) options.bitrateKbps = bitrateKbps;
    if (mix) Object.assign(options, { audioSampleRate: mix.sampleRate, audioChannels: 2 });
    const encode = () => {
        try { return new VideoEncoder(options); } catch (e) {
            if (codec || !/no H\.264 encoder/.test(e.message)) throw e;
            return new VideoEncoder({ ...options, codec: 'vp9' });
        }
    };
    const encoder = gif ? new GifEncoder({ path: part, width, height, fps: num / den / every }) : encode(), stage = new Stage(pool, { width, height }), pause = breather();
    let finished = false;
    try {
        const per = mix ? mix.sampleRate * den / num : 0, skip = mix ? Math.round((from - mix.from) * per) : 0;
        let heard = 0;
        for (let f = from; f < to; f += every) {
            stop();
            stage.show(film, f);
            if (stage.missing.length && !missing) throw new Error(`film: ${stage.missing[0]} gave no picture at frame ${f}${pool.problem(film, stage.missing[0]) ? ': ' + pool.problem(film, stage.missing[0]) : ''}`);
            const p = stage.pixels();
            encoder.addFrameRGBA(new Uint8Array(p.buffer, p.byteOffset, p.byteLength));
            if (mix) {
                // The sound of just this frame, so that the two go along together in the file.
                const until = Math.min(mix.length - skip, Math.round((f + 1 - from) * per));
                if (until > heard) encoder.addAudioFramesPCM(interleaved(mix, skip + heard, skip + until));
                heard = Math.max(heard, until);
            }
            if (onProgress) onProgress(0.1 + 0.9 * (f + 1 - from) / (to - from));
            await pause();
        }
        finished = true;
        if (encoder.finish() === false) throw new Error('film: the file could not be finished');
        if (fs.existsSync(path)) fs.unlinkSync(path);
        fs.renameSync(part, path);
    } catch (e) {
        try { if (!finished) encoder.finish(); } catch (_) { /* what stopped it is told */ }
        try { fs.unlinkSync(part); } catch (_) { /* there may be none */ }
        throw e;
    }
    return { path, frames: Math.ceil((to - from) / every),width, height, mix };
}
