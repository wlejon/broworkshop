// flat.js — a picture put down as a few flat shapes, each one mixture laid once: gouache, a poster, a screen print.
//
//   const got = flats(p, (x, y) => colour or null, [0, 0, 1200, 600], { n: 8, smooth: 6 });
//   got.colors                                       // what was mixed, in the order it was laid
//
// What is to be seen is a function of a place: linear light [r, g, b] (`light('#c8803c')`), null where nothing is to be laid.
// It may be brighter than paper: then it goes to white by way of its own colour.
import { chance } from '/lib/draw/line.js';
import { colorOf, labOf } from '/lib/paint/palette.js';

const toLinear = (v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4), toSrgb = (v) => (v <= 0.0031308 ? 12.92 * v : 1.055 * v ** (1 / 2.4) - 0.055);
/** A colour as light, [r, g, b] with 1 for white paper, `much` times as bright. */
export const light = (c, much = 1) => [1, 3, 5].map((i) => toLinear(parseInt(c.slice(i, i + 2), 16) / 255) * much);
/** Light as the nearest colour a page can show: what is brighter than paper goes to white, but keeps some of what it is. */
export function shown(c) {
    const most = Math.max(...c), k = most > 0.8 ? (0.8 + 0.2 * (1 - Math.exp(-(most - 0.8) / 0.9))) / most : 1, pale = most > 1 ? 0.8 * (1 - 1 / most ** 0.45) : 0;
    return '#' + c.map((v) => Math.round(Math.min(1, Math.max(0, toSrgb(Math.max(0, v * k * (1 - pale) + pale)))) * 255).toString(16).padStart(2, '0')).join('');
}
const apart = (p, q) => (p[0] - q[0]) ** 2 + 2.2 * (p[1] - q[1]) ** 2 + 2.2 * (p[2] - q[2]) ** 2;

/** Means over a square about each place, twice over: a soft blur of a grid. */
function eased(v, wide, tall, r) {
    if (r < 1) return v;
    let from = v;
    for (let n = 0; n < 2; n++) for (const [count, lines, step, next] of [[wide, tall, 1, wide], [tall, wide, wide, 1]]) {
        const to = new Float32Array(v.length);
        for (let l = 0; l < lines; l++) {
            const at = (i) => from[l * next + Math.min(count - 1, Math.max(0, i)) * step];
            let s = 0; for (let i = -r; i <= r; i++) s += at(i);
            for (let i = 0; i < count; i++) { to[l * next + i * step] = s / (2 * r + 1); s += at(i + r + 1) - at(i - r); }
        }
        from = to;
    }
    return from;
}

/**
 * What is seen in a box [x, y, width, height] as `n` flat shapes at most, the largest laid first and whole, the smaller over it, so that no gap is left
 * between two of them. `smooth` px is the smallest thing that keeps its form: less than that goes into what is round it. `apart` is how unlike two
 * mixtures must be to be two (Oklab): where the light hardly changes there is no edge, and far things are lost in the air. `colors` gives the
 * mixtures instead of choosing them. `step` px is how finely it looks. The rest goes to each shape (`ragged`, `angle`, `streak`, `dry`, `thick`), and `how`
 * (colour, its share of the whole, which it is) => more of the same for one of them.
 */
export function flats(p, seen, [bx, by, bw, bh], { n = 8, smooth = 5, step = Math.max(1.5, Math.sqrt(bw * bh / 2.5e5)), apart: least = 0.035, colors = null, how = null, name = 'flats', seed = 1, ...o } = {}) {
    const wide = Math.ceil(bw / step) + 1, tall = Math.ceil(bh / step) + 1, cells = wide * tall, L = new Float32Array(cells * 3), here = new Float32Array(cells);
    const known = new Map(), lab = (c) => { const h = shown(c); let v = known.get(h); if (!v) known.set(h, v = labOf(h)); return v; };
    let some = 0;
    for (let j = 0; j < tall; j++) for (let i = 0; i < wide; i++) { const c = seen(bx + i * step, by + j * step); if (!c) continue; const k = j * wide + i; L.set(lab(c), k * 3); here[k] = 1; some++; }
    if (!some) return { colors: [], share: [] };
    const at = (k) => [L[k * 3], L[k * 3 + 1], L[k * 3 + 2]];
    // Mixtures: each new one is taken where the picture is worst served, a common colour before a rare one; then all are moved to the middle of what they serve.
    let mix = colors?.map(labOf);
    if (!mix) {
        const few = []; for (let i = 0; few.length < 5000 && i < 40000; i++) { const k = Math.floor(chance(seed, i, 91) * cells); if (here[k]) few.push(at(k)); }
        mix = [0, 1, 2].map((e) => few.reduce((s, c) => s + c[e], 0) / few.length); mix = [mix];
        const nearest = (c) => { let b = 0, d = Infinity; for (let i = 0; i < mix.length; i++) { const v = apart(c, mix[i]); if (v < d) { d = v; b = i; } } return [b, d]; };
        const settle = () => { for (let r = 0; r < 6; r++) { const sum = mix.map(() => [0, 0, 0, 0]); for (const c of few) { const s = sum[nearest(c)[0]]; s[0] += c[0]; s[1] += c[1]; s[2] += c[2]; s[3]++; } mix = mix.map((m, i) => (sum[i][3] ? sum[i].slice(0, 3).map((v) => v / sum[i][3]) : m)); } };
        while (mix.length < n) {
            let best = null, most = 0;
            for (let i = 0; i < 160; i++) { const c = few[Math.floor(chance(seed, i, mix.length) * few.length)], far = nearest(c)[1]; if (far < least * least) continue; let gain = 0; for (let e = 0; e < few.length; e += 5) gain += Math.max(0, nearest(few[e])[1] - apart(few[e], c)); if (gain > most) { most = gain; best = c; } }
            if (!best) break;
            mix.push(best); settle();
        }
        // (Two that have come together are one.)
        mix = mix.filter((m, i) => !mix.slice(0, i).some((q) => apart(m, q) < (least * 0.7) ** 2));
    }
    const which = new Uint8Array(cells), count = mix.map(() => 0);
    for (let k = 0; k < cells; k++) if (here[k]) { let d = Infinity, b = 0; const c = at(k); for (let i = 0; i < mix.length; i++) { const v = apart(c, mix[i]); if (v < d) { d = v; b = i; } } which[k] = b; count[b]++; }
    const order = mix.map((_, i) => i).filter((i) => count[i]).sort((a, b) => count[b] - count[a]), r = Math.round(smooth / step / 2);
    const parts = order.map((i) => { const v = new Float32Array(cells); for (let k = 0; k < cells; k++) if (here[k] && which[k] === i) v[k] = 1; return eased(v, wide, tall, r); });
    // Each is laid where it is more there than any before it, and on under those that come after it: but not out to the edges they have with
    // others, or a thread of it would show there.
    const after = new Array(order.length); let top = new Float32Array(cells);
    for (let i = order.length - 1; i >= 0; i--) { after[i] = parts[i].map((v, k) => Math.max(v, top[k] - 0.5)); top = top.map((v, k) => Math.max(v, parts[i][k])); }
    const outline = [[bx, by], [bx + bw, by], [bx + bw, by + bh], [bx, by + bh]], given = eased(here, wide, tall, 1), whole = some === cells, before = new Float32Array(cells), list = order.map((i) => colorOf(mix[i]));
    p.passage(name, () => order.forEach((_, i) => {
        const values = new Array(cells); let any = false;
        for (let k = 0; k < cells; k++) { const v = i ? 0.5 + (after[i][k] - before[k]) / 2 : 1, w = whole ? v : Math.min(v, given[k]); values[k] = Math.round(w * 200) / 200; if (w > 0.5) any = true; }
        for (let k = 0; k < cells; k++) before[k] = Math.max(before[k], parts[i][k]);
        if (any) p.flat(outline, list[i], { soft: 1, ragged: 0.8, ...o, ...how?.(list[i], count[i] / some, i), seed: seed * 31 + i, crisp: true, tone: { at: [bx - step / 2, by - step / 2], step, wide, values } });
    }));
    return { colors: list, share: order.map((i) => count[i] / some) };
}
