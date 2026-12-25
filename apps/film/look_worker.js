// look_worker.js — waveforms and thumbnails of files, away from the page.

self.onmessage = ({ data: { path, kind, duration } }) => {
    let out = null;
    try {
        if (kind === 'wave') {
            const p = bro.media.peaks(path, { buckets: Math.min(40000, Math.max(200, Math.ceil(duration * 50))) });
            if (p) out = { min: p.min, max: p.max, duration: p.duration };
        } else {
            const t = bro.media.thumbnails(path, { count: Math.min(80, Math.max(4, Math.ceil(duration / 1.5))), height: 48 });
            if (t) out = { width: t.width, height: t.height, count: t.count, times: Array.from(t.times), data: t.data };
        }
    } catch (e) {
        console.error(`film: ${path}: ${e.message}`);
    }
    self.postMessage({ path, kind, out });
};
