// FBm tile generator for viz/noise.js. A multi-million-sample noise fill on
// the main thread was a ~1 Hz frame spike; here it runs off-thread while the
// page keeps sliding its viewRect over the previous tile.

import { fillNoise } from "./noise-kernel.js";

self.onmessage = (e) => {
    const m = e.data;
    const buf = new Float32Array(m.buffer);
    // Scroll offsets are in pixels, like the Simplex GPU shader's
    // (px + origin) * frequency, so scale them into the noise's space.
    fillNoise(buf, m.tileW, m.tileH, {
        type: m.type, ox: m.tileOx * m.frequency, oy: m.oy * m.frequency, step: m.frequency,
        octaves: m.octaves, gain: m.gain, lacunarity: m.lacunarity, seed: m.seed,
    });
    self.postMessage({ buffer: buf.buffer, tileW: m.tileW, tileH: m.tileH, tileOx: m.tileOx, oy: m.oy },
                     [buf.buffer]);
};
