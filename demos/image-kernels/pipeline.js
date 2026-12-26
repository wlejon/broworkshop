// pipeline.js — the picture as one number a pixel, and the effects on it. Every
// effect is a stage that can be on, applied in order to a ping-pong buffer pair:
//
//   source → mix → folds → filter → blocks → (even out) → color
//
// All buffers are bro.image.alloc'd once per size and reused across frames;
// JS never enters the per-pixel loop except for the cached patterns (kernels.js).

import { STENCILS, MOVING, fillSource } from "/app/kernels.js";

/** The stages, in order. */
export const stages = [
    { id: 'mix',    on: false, cfg: { op: 'lerp', src2: 'radial', t: 0.5 } },
    { id: 'folds',  on: false, cfg: { times: 2 } },
    { id: 'filter', on: false, cfg: { kernel: 'edges', times: 6 } },
    { id: 'blocks', on: false, cfg: { size: 12, smooth: false } },
    { id: 'even',   on: false, cfg: {} },
];
export const stage = (id) => stages.find((s) => s.id === id);

/** The buffers. Read through this object (tests see it live). */
export const field = {
    w: 0, h: 0,
    a: null, b: null,          // ping-pong
    source: null, sourceKind: '',
    second: null, secondKind: '',
    edge: null,                // the edges filter's other direction
    lo: null, loW: 0, loH: 0,  // the blocks
    picture: null,             // { name, w, h, values } once one is opened
};

export function allocField(w, h) {
    if (w === field.w && h === field.h) return;
    const make = () => bro.image.alloc(w, h, 1);
    Object.assign(field, { w, h, a: make(), b: make(), source: make(), second: make(), edge: null, lo: null, loW: 0, loH: 0, sourceKind: '', secondKind: '' });
}

/** Keep a decoded picture's brightness, -1 (black) to 1 (white), no larger than `most` across. */
export function setPicture(name, { pixels, width, height }, most = 1400) {
    const k = Math.min(1, most / Math.max(width, height));
    const w = Math.max(2, Math.round(width * k)), h = Math.max(2, Math.round(height * k));
    let px = pixels;
    if (k < 1) {
        px = bro.image.alloc(w, h, 4, 'uint8');
        bro.image.resizeU8(px, pixels, { srcW: width, srcH: height, dstW: w, dstH: h, channels: 4, filter: 'area' });
    }
    const values = bro.image.alloc(w, h, 1);
    for (let i = 0, p = 0; i < values.length; i++, p += 4) values[i] = (px[p] * 0.2126 + px[p + 1] * 0.7152 + px[p + 2] * 0.0722) / 127.5 - 1;
    field.picture = { name, w, h, values };
    field.sourceKind = '';
}

function runMix(c, src, dst, ctx) {
    if (c.src2 !== field.secondKind || (MOVING.has(c.src2) && ctx.moving)) {
        fillSource(field.second, c.src2, field.w, field.h, ctx.time * 0.5 + 3);
        field.secondKind = c.src2;
    }
    bro.image.combine(dst, src, field.second, c.op === 'lerp' ? { op: 'lerp', t: c.t } : { op: c.op });
}

// Folding at the middle: |x|, stretched back to the whole range, again and
// again. Each fold doubles the bands.
function runFolds(c, src, dst) {
    const { min, max } = bro.image.reduce(src, 'minmax'), half = Math.max(1e-6, (max - min) / 2);
    bro.image.map(dst, src, { op: 'affine', a: 1 / half, b: -(min + max) / 2 / half });
    for (let i = 0; i < c.times; i++) {
        bro.image.map(dst, dst, { op: 'abs' });
        bro.image.map(dst, dst, { op: 'affine', a: 2, b: -1 });
    }
}

function runFilter(c, src, dst) {
    const size = { srcW: field.w, srcH: field.h, edge: 'clamp' };
    if (c.kernel === 'edges') {
        // sqrt(gx² + gy²): the scratch keeps either pass from clobbering `src`
        // while the other needs it.
        if (!field.edge) field.edge = bro.image.alloc(field.w, field.h, 1);
        const gx = field.edge;
        bro.image.stencil(gx, src, STENCILS.sobelX, size);
        bro.image.stencil(dst, src, STENCILS.sobelY, size);
        bro.image.combine(gx, gx, gx, { op: 'mul' });
        bro.image.combine(dst, dst, dst, { op: 'mul' });
        bro.image.combine(dst, dst, gx, { op: 'add' });
        bro.image.map(dst, dst, { op: 'sqrt' });
        return dst;
    }
    const k = STENCILS[c.kernel], spec = { ...size, divisor: k.divisor };
    bro.image.stencil(dst, src, k, spec);
    if (c.kernel !== 'blur') return dst;
    // Small blurs one after another make a wide one.
    for (let i = 1; i < c.times; i++) {
        [src, dst] = [dst, src];
        bro.image.stencil(dst, src, k, spec);
    }
    return dst;
}

function runBlocks(c, src, dst) {
    const W = field.w, H = field.h;
    const loW = Math.max(2, Math.round(W / c.size)), loH = Math.max(2, Math.round(H / c.size));
    if (!field.lo || loW !== field.loW || loH !== field.loH) Object.assign(field, { lo: bro.image.alloc(loW, loH, 1), loW, loH });
    bro.image.resample(field.lo, src, { srcW: W, srcH: H, dstW: loW, dstH: loH, channels: 1, filter: 'bilinear' });
    bro.image.resample(dst, field.lo, { srcW: loW, srcH: loH, dstW: W, dstH: H, channels: 1, filter: c.smooth ? 'bilinear' : 'nearest' });
}

const RUN = { mix: runMix, folds: runFolds, filter: runFilter, blocks: runBlocks };

/** Run the stages that are on over ctx { source, moving, time }; returns the finished buffer. */
export function applyPipeline(ctx) {
    if (ctx.source !== field.sourceKind || (MOVING.has(ctx.source) && ctx.moving)) {
        if (ctx.source === 'picture') field.source.set(field.picture.values);
        else fillSource(field.source, ctx.source, field.w, field.h, ctx.time);
        field.sourceKind = ctx.source;
    }
    field.a.set(field.source);
    let src = field.a;
    for (const s of stages) {
        if (!s.on || !RUN[s.id]) continue;     // evening out is done by the colors
        const dst = src === field.a ? field.b : field.a;
        src = RUN[s.id](s.cfg, src, dst, ctx) || dst;
    }
    return src;
}
