// silhouette.js — a beast's outline against a reference's, square on: each
// traced from its picture (a photograph on white, or a render on black), set
// on the same ground at the same height at the withers and the same middle of
// the trunk, and laid over one another: where the reference has the beast and
// it does not, and the other way, and its proportions beside the reference's.

/**
 * Where `img` ({ width, height, pixels } RGBA) is the beast: a mask, its largest piece only.
 * Given a `matte` (its coverage, a byte a pixel, as a matting model gives it), the beast is
 * where that is over half: so a white patch on a black and white beast against white is
 * the beast, which no tracing by colour can tell.
 */
export function trace(img, { on = 'white', matte = null } = {}) {
    const { width: w, height: h, pixels: p } = img, mask = new Uint8Array(w * h);
    const lumOf = (i) => 0.3 * p[4 * i] + 0.59 * p[4 * i + 1] + 0.11 * p[4 * i + 2];
    const satOf = (i) => Math.max(p[4 * i], p[4 * i + 1], p[4 * i + 2]) - Math.min(p[4 * i], p[4 * i + 1], p[4 * i + 2]);
    const stack = [];
    if (matte) {
        for (let i = 0; i < w * h; i++) mask[i] = matte[i] > 127 ? 1 : 0;
    } else if (on === 'white') {
        // The background is what is reached from the picture's edges through pale
        // grey that changes only gently, step to step: a soft shadow on the ground
        // is background, and a white patch on a black and white beast, behind the
        // edge of its outline, is not.
        mask.fill(1);
        const pale = (i) => lumOf(i) > 185 && satOf(i) < 30;
        const admit = (j, from) => { if (mask[j] && pale(j) && Math.abs(lumOf(j) - lumOf(from)) < 6) { mask[j] = 0; stack.push(j); } };
        for (let i = 0; i < w * h; i++) {
            const x = i % w, y = (i - x) / w;
            if ((x === 0 || y === 0 || x === w - 1 || y === h - 1) && pale(i)) { mask[i] = 0; stack.push(i); }
        }
        while (stack.length) {
            const i = stack.pop(), x = i % w, y = (i - x) / w;
            if (x > 0) admit(i - 1, i);
            if (x + 1 < w) admit(i + 1, i);
            if (y > 0) admit(i - w, i);
            if (y + 1 < h) admit(i + w, i);
        }
    } else {
        // (On black, its side in its own shade is still the beast.)
        for (let i = 0; i < w * h; i++) mask[i] = Math.max(p[4 * i], p[4 * i + 1], p[4 * i + 2]) > 3 ? 1 : 0;
    }
    // Its largest piece, four-connected.
    const label = new Int32Array(w * h).fill(-1);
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
 * A trace given `crown` (a stag's antlers spread back over his withers) takes
 * its withers where its outline is thick across, below the antlers.
 */
export function measure({ w, h, mask, crown = false }) {
    let x0 = w, x1 = -1, ground = -1, top = h;
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (mask[y * w + x]) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); ground = Math.max(ground, y); top = Math.min(top, y); }
    // (Its withers are the top of its body. One with a `crown` of antlers spread
    // back over it: where its outline is thick across, a sixth of its length, not
    // its tines; else its top, as a photograph's pale patches break its outline.)
    const thick = crown ? Math.round(0.15 * (x1 - x0)) : 1, across = (x, y) => {
        let a = x, b = x;
        while (a > 0 && mask[y * w + a - 1]) a--;
        while (b < w - 1 && mask[y * w + b + 1]) b++;
        return b - a + 1;
    };
    const tops = [];
    for (let x = Math.round(x0 + 0.4 * (x1 - x0)); x <= Math.round(x0 + 0.6 * (x1 - x0)); x++) {
        for (let y = 0; y < h; y++) if (mask[y * w + x] && across(x, y) >= thick) { tops.push(y); break; }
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
 * The two measured, the reference's middle moved to where its trunk best
 * covers the model's: their outlines' overlap between the bellies' and the
 * withers' heights, at offsets up to 0.4 withers heights either way. (Their
 * trunks' spans alone move with a tail's hair or a breast.)
 */
export function aligned(model, ref) {
    const a = measure(model), b = measure(ref);
    const on = (t, m, u, v) => {
        const x = Math.round(m.mid + u * m.H), y = Math.round(m.ground - v * m.H);
        return x >= 0 && x < t.w && y >= 0 && y < t.h ? t.mask[y * t.w + x] : 0;
    };
    const lo = Math.max((a.ground - a.belly) / a.H, (b.ground - b.belly) / b.H);
    let best = 0, bestScore = -1;
    for (let du = -0.4; du <= 0.4001; du += 0.01) {
        let both = 0, any = 0;
        for (let v = lo; v <= 1; v += 0.02) for (let u = -1.6; u <= 1.6; u += 0.01) {
            const m = on(model, a, u, v), r = on(ref, b, u + du, v);
            any += m | r; both += m & r;
        }
        if (both / Math.max(1, any) > bestScore) { bestScore = both / Math.max(1, any); best = du; }
    }
    return [a, { ...b, mid: b.mid + best * b.H }];
}

/**
 * Its outline column by column, the reference's beside the model's: at each
 * of the model's columns `cols` (pixels), the model's top and the bottom of
 * the run under it (over the legs, the trunk's underline; at the head, its
 * jaw), and the reference's at the same place in withers heights, both in
 * the model's pixels: rows, from its ground.
 */
export function profile(model, ref, cols) {
    const [a, b] = aligned(model, ref);
    const run = (t, x) => {
        x = Math.round(x);
        if (x < 0 || x >= t.w) return null;
        let y = 0;
        while (y < t.h && !t.mask[y * t.w + x]) y++;
        if (y >= t.h) return null;
        let e = y;
        while (e < t.h && t.mask[e * t.w + x]) e++;
        return [y, e];
    };
    return cols.map((X) => {
        const m = run(model, X), r = run(ref, b.mid + (X - a.mid) / a.H * b.H);
        const up = (t, mm, y) => (mm.ground - y) / mm.H * a.H;
        return { X, model: m && [up(model, a, m[0]), up(model, a, m[1])], ref: r && [up(ref, b, r[0]), up(ref, b, r[1])] };
    });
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
    const [a, b] = aligned(model, ref), out = new Uint8Array(size * size * 4);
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
