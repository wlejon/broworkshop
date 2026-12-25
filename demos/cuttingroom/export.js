// The film written to a file, every frame exact, however long each takes.

import { at, end, lengthOf, mediaOf } from './edit.js';
import { paint, voice } from './player.js';

/** Writes `film` to `path` (WebM). `sounds`: media id to AudioBuffer. `tell(part)` is told how far it is; what it returns true for stops it. */
export async function write(film, sounds, path, tell = () => {}) {
    const { fps, width, height } = film, frames = lengthOf(film), solo = (kind) => film.tracks.some((t) => t.kind === kind && t.solo), heard = film.tracks.filter((t) => !t.mute && (!solo(t.kind) || t.solo));
    const rate = 48000, ac = new OfflineAudioContext(2, Math.ceil(frames / fps * rate), rate);
    for (const t of heard) if (t.kind === 'a') { const g = ac.createGain(); g.gain.value = t.gain ?? 1; g.connect(ac.destination); for (const c of t.clips) { const b = sounds.get(c.media); if (b) voice(ac, b, c, fps, 0, 0, g); } }
    const mix = await ac.startRendering(), L = mix.getChannelData(0), R = mix.getChannelData(1), page = document.createElement('canvas'); page.width = width; page.height = height;
    const g = page.getContext('2d', { alpha: false, willReadFrequently: true }), readers = new Map(), enc = new VideoEncoder({ path, width, height, fps, quality: 'good', bitrateKbps: 14000, audioSampleRate: rate, audioChannels: 2, audioBitrateKbps: 192 });
    let sent = 0;
    for (let f = 0; f < frames; f++) {
        g.globalAlpha = 1; g.fillStyle = '#000'; g.fillRect(0, 0, width, height);
        for (const t of heard) {
            const c = t.kind === 'v' && at(t, f); if (!c) continue;
            let r = readers.get(t.id); const m = mediaOf(film, c);
            if (r?.media !== m.id) { r = { media: m.id, clip: bro.media.openVideo(m.path), sheet: document.createElement('canvas') }; readers.set(t.id, r); }
            const zoom = c.look?.[2] ?? 1, k = Math.min(1, Math.max(c.box[2] * width / r.clip.width, c.box[3] * height / r.clip.height) * zoom), w = Math.max(2, Math.round(r.clip.width * k)), h = Math.max(2, Math.round(r.clip.height * k));
            const p = r.clip.frameAt((c.in + f - c.start) / fps + 0.001, { width: w, height: h });
            if (r.sheet.width !== w || r.sheet.height !== h) { r.sheet.width = w; r.sheet.height = h; }
            r.sheet.getContext('2d', { willReadFrequently: true }).putImageData(new ImageData(new Uint8ClampedArray(p.data.buffer, p.data.byteOffset, w * h * 4), w, h), 0, 0); paint(g, r.sheet, c, f, width, height);
        }
        enc.addFrameRGBA(g.getImageData(0, 0, width, height).data);
        const to = Math.min(L.length, Math.round((f + 1) / fps * rate)), pcm = new Float32Array((to - sent) * 2); for (let i = sent; i < to; i++) { pcm[(i - sent) * 2] = L[i]; pcm[(i - sent) * 2 + 1] = R[i]; } enc.addAudioFramesPCM(pcm); sent = to;
        if (f % 4 === 0) { if (tell(f / frames)) { enc.finish(); return false; } await new Promise((go) => setTimeout(go, 0)); }
    }
    if (!enc.finish()) throw new Error(enc.lastError || 'the file could not be finished');
    tell(1); return true;
}
