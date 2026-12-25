// common.js — what the moving drawings share: progress, a box in the picture, fonts, and
// work that is done once for the same params.

import { ease } from '../ease.js';
import { clamp } from '../time.js';

/** 0 before `from`, 1 from `from + time` on, and an ease between, all in seconds. */
export const progress = (t, from, time = 0.4, how = 'outCubic') => (time > 0 ? ease(how, clamp((t - from) / time, 0, 1)) : t >= from ? 1 : 0);

/** `params.box`, [x, y, width, height] in parts of the picture, as pixels. */
export function boxIn({ box = [0.08, 0.1, 0.84, 0.8] }, width, height) {
    return { x: box[0] * width, y: box[1] * height, w: box[2] * width, h: box[3] * height };
}

export const SANS = 'system-ui, "Segoe UI", "Helvetica Neue", Arial, sans-serif';
export const SERIF = 'Cambria, "STIX Two Text", "Times New Roman", serif';
export const MONO = '"Cascadia Mono", Consolas, Menlo, "DejaVu Sans Mono", monospace';

export const fontAt = (px, { font = SANS, weight = 500, italic = false } = {}) => `${italic ? 'italic ' : ''}${weight} ${px}px ${font}`;

let ruler = null;
/** A context to measure text in. */
export function measurer() {
    if (!ruler) ruler = new OffscreenCanvas(8, 8).getContext('2d');
    return ruler;
}

/** `make(params)`, kept for the last `most` params there were; they are the same when they say the same. */
export function once(make, most = 16) {
    const kept = new Map();
    return (params) => {
        const key = JSON.stringify(params);
        let v = kept.get(key);
        if (v === undefined) v = make(params);
        else kept.delete(key);
        kept.set(key, v);
        if (kept.size > most) kept.delete(kept.keys().next().value);
        return v;
    };
}

/** Paint `params.ground` over the whole picture, when there is one. */
export function ground(ctx, params, width, height) {
    if (!params.ground) return;
    ctx.fillStyle = params.ground;
    ctx.fillRect(0, 0, width, height);
}
