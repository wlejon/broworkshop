// silhouette.js — a beast's outline against a reference's, square on: each
// traced from its picture (a photograph on white, or a render on black), set
// on the same ground at the same height at the withers and the same middle of
// the trunk, and laid over one another: where the reference has the beast and
// it does not, and the other way, and its proportions beside the reference's.

/** Where `img` ({ width, height, pixels } RGBA) is the beast: a mask, its largest piece only. */
export function trace(img, { on = 'white' } = {}) {
    const { width: w, height: h, pixels: p } = img, mask = new Uint8Array(w * h);
    for (let i = 0; i < w * h; i++) {
        const r = p[4 * i], g = p[4 * i + 1], b = p[4 * i + 2], hi = Math.max(r, g, b), lo = Math.min(r, g, b);
        const lum = 0.3 * r + 0.59 * g + 0.11 * b;
        // (On white, a faint grey contact shadow is not the beast: dark or coloured is.)
        // (On black, its side in its own shade is still the beast.)
        mask[i] = on === 'white' ? (lum < 200 || hi - lo > 28 ? 1 : 0) : (hi > 3 ? 1 : 0);
    }
    // Its largest piece, four-connected.
    const label = new Int32Array(w * h).fill(-1), stack = [];
    let best = -1, bestN = 0;
    for (let s = 0; s < w * h; s++) {
        if (!mask[s] || label[s] >= 0) continue;
        let n = 0;
        stack.push(s); label[s] = s;
        while (stack.length) {
            const i = stack.pop(), x = i % w, y = (i - x) / w;
            n++;
            for (const j of [x > 0 ? i - 1 : -1, x + 1 < w ? i + 1 : -1, y > 0 ? i - w : -1, y + 1 < h ? i + w : -1]) if (j >= 0 && mask[j] && label[j] < 0) { label[j] = s; stack.push(j); }
        }
        if (n > bestN) { bestN = n; best = s; }
    }
    for (let i = 0; i < w * h; i++) mask[i] = label[i] === best ? 1 : 0;
    return { w, h, mask };
}

/**
 * Its frame of measure: the ground (its lowest row), the withers' height (the
 * median top over the middle fifth of its width, clear of head and tail), and
 * the trunk's span at 60% of that height (its longest run there: breast to
 * buttock). `faces`: 'left' (as a side view of it facing left), or 'front'.
 */
export function measure({ w, h, mask }) {
    let x0 = w, x1 = -1, ground = -1, top = h;
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (mask[y * w + x]) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); ground = Math.max(ground, y); top = Math.min(top, y); }
    const tops = [];
    for (let x = Math.round(x0 + 0.4 * (x1 - x0)); x <= Math.round(x0 + 0.6 * (x1 - x0)); x++) {
        for (let y = 0; y < h; y++) if (mask[y * w + x]) { tops.push(y); break; }
    }
    tops.sort((a, b) => a - b);
    const withers = tops[Math.floor(tops.length / 2)] ?? top, H = ground - withers;
    const row = Math.round(ground - 0.6 * H);
    let run = [0, 0], start = -1;
    for (let x = 0; x <= w; x++) {
        const on = x < w && mask[row * w + x];
        if (on && start < 0) start = x;
        if (!on && start >= 0) { if (x - start > run[1] - run[0]) run = [start, x]; start = -1; }
    }
    // The trunk's underline: the lowest it reaches over its middle fifth, above the legs.
    let belly = ground;
    for (let x = Math.round(run[0] + 0.4 * (run[1] - run[0])); x <= Math.round(run[0] + 0.6 * (run[1] - run[0])); x++) {
        let y = row;
        while (y < h && mask[y * w + x]) y++;
        belly = Math.min(belly, y);
    }
    return { x0, x1, top, ground, withers, H, trunk: run, mid: (run[0] + run[1]) / 2, belly };
}

/**
 * Picture `img` (RGBA) of a beast traced as `t`, redrawn in its frame of
 * measure (withers heights, from the trunk's middle on the ground: the same
 * frame overlay() lays outlines in), with a grid every tenth of the withers'
 * height and a brighter line every half: to read where its eye, joints and
 * the rest are, and to set another's beside it.
 */
export function framed(img, t, { size = 720 } = {}) {
    const m = measure(t), out = new Uint8Array(size * size * 4), S = size / 2.3, cx = size / 2, gy = size * 0.92;
    for (let Y = 0; Y < size; Y++) for (let X = 0; X < size; X++) {
        const x = Math.round((X - cx) / S * m.H + m.mid), y = Math.round((Y - gy) / S * m.H + m.ground), k = 4 * (Y * size + X);
        const inside = x >= 0 && x < img.width && y >= 0 && y < img.height, j = 4 * (y * img.width + x);
        const u = (X - cx) / S, v = (gy - Y) / S, tenth = (w) => Math.abs(w * 10 - Math.round(w * 10)) < 10 / S, half = (w) => Math.abs(w * 2 - Math.round(w * 2)) < 2.2 / S;
        const c = inside ? [img.pixels[j], img.pixels[j + 1], img.pixels[j + 2]] : [16, 16, 16];
        const line = half(u) || half(v) ? 0.55 : tenth(u) || tenth(v) ? 0.25 : 0;
        out.set([c[0] + (60 - c[0]) * line, c[1] + (170 - c[1]) * line, c[2] + (240 - c[2]) * line, 255], k);
    }
    return { width: size, height: size, pixels: out };
}

/**
 * `model` laid over `ref` (traces of square-on views of the same side), each
 * scaled to the same withers height: an overlay picture (ref only red, model
 * only cyan, both grey), the share of either's area that is both (iou), that
 * by band (head end, trunk, hind end; and the legs below the belly), and each
 * one's proportions in withers heights.
 */
export function overlay(model, ref, { size = 720 } = {}) {
    const a = measure(model), b = measure(ref), out = new Uint8Array(size * size * 4);
    // A point in the picture, in withers heights from the trunk's middle on the ground.
    const S = size / 2.3, cx = size / 2, gy = size * 0.92;
    const at = (t, m, X, Y) => {
        const x = Math.round((X - cx) / S * m.H + m.mid), y = Math.round((Y - gy) / S * m.H + m.ground);
        return x >= 0 && x < t.w && y >= 0 && y < t.h ? t.mask[y * t.w + x] : 0;
    };
    const bands = { head: [0, 0], trunk: [0, 0], hind: [0, 0], legs: [0, 0] };
    let both = 0, any = 0;
    for (let Y = 0; Y < size; Y++) for (let X = 0; X < size; X++) {
        const m = at(model, a, X, Y), r = at(ref, b, X, Y), k = 4 * (Y * size + X);
        out.set(m && r ? [150, 150, 150, 255] : r ? [230, 60, 50, 255] : m ? [40, 200, 230, 255] : [16, 16, 16, 255], k);
        if (!m && !r) continue;
        any++; if (m && r) both++;
        const u = (X - cx) / S, v = (gy - Y) / S, legs = v < (b.ground - b.belly) / b.H;
        const band = legs ? 'legs' : u < -0.55 ? 'head' : u > 0.55 ? 'hind' : 'trunk';
        bands[band][1]++; if (m && r) bands[band][0]++;
    }
    // (The ground and the withers' height, faint.)
    for (let X = 0; X < size; X++) for (const Y of [Math.round(gy), Math.round(gy - S)]) out.set([90, 90, 60, 255], 4 * (Y * size + X));
    const prop = (m) => ({ length: +((m.trunk[1] - m.trunk[0]) / m.H).toFixed(3), legs: +((m.ground - m.belly) / m.H).toFixed(3), high: +((m.ground - m.top) / m.H).toFixed(3), reach: +((m.mid - m.x0) / m.H).toFixed(3), back: +((m.x1 - m.mid) / m.H).toFixed(3) });
    return {
        width: size, height: size, pixels: out, iou: +(both / Math.max(1, any)).toFixed(3),
        bands: Object.fromEntries(Object.entries(bands).map(([k, [i, n]]) => [k, +(i / Math.max(1, n)).toFixed(3)])),
        model: prop(a), ref: prop(b),
    };
}
