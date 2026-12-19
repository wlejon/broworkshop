// pace.js — how finely the valley is drawn: as finely as this machine's GPU
// can in the time a frame may take it, found as it runs.

/** ms of GPU time a frame may take, and s between one look at it and the next. */
const MAY = 22, LOOKS = 0.8;
/** The least share of the window's pixels, each way, it is drawn at, and the steps it goes by: each change of it makes the scene's images anew. */
const LEAST = 0.4, STEP = 0.1;

/** pace(dt), called each frame, for `scene`. */
export function createPace(scene) {
    let scale = 1, since = 0, seen = [];
    return (dt) => {
        const ms = scene.cullStats().gpuMs;
        if (ms > 0) seen.push(ms);
        if ((since += dt) < LOOKS || seen.length < 5) return;
        const mid = seen.sort((a, b) => a - b)[seen.length >> 1];
        since = 0;
        seen = [];
        // (Time goes by the pixels, so by the square; finer again only where there is room to stay so.)
        const fits = scale * Math.sqrt(MAY / mid), to = Math.min(1, Math.max(LEAST, STEP * Math.floor(fits / STEP + 1e-6)));
        if (mid > MAY * 1.15 ? to >= scale - 1e-6 : to < scale + STEP - 1e-6 || mid > MAY * 0.7) return;
        scale = to;
        scene.setRenderScale(scale);
    };
}
