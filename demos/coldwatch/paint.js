// The pictures: every box as one point of the field, and a box's day as a line.

import { COUNT, CARGOES, SAMPLES, fleet as f } from './fleet.js';
import { mark } from './ask.js';

// From colder than it should be, through right, to much too warm, in steps of
// a tenth of the cargo's slack.
const stops = [[-2, 34, 92, 140], [-0.7, 120, 172, 196], [0, 190, 211, 216], [0.7, 214, 214, 196], [1, 240, 178, 92], [2.2, 222, 92, 48], [5, 128, 20, 38]];
const RAMP = Array.from({ length: 80 }, (_, k) => {
    const v = k / 10 - 2; let j = 1; while (j < stops.length - 1 && stops[j][0] < v) j++;
    const a = stops[j - 1], b = stops[j], t = Math.min(1, Math.max(0, (v - a[0]) / (b[0] - a[0])));
    return [1, 2, 3].map((c) => Math.round(a[c] + (b[c] - a[c]) * t));
});
const WORDS = new Uint32Array(RAMP.map(([r, g, b]) => (255 << 24) | (b << 16) | (g << 8) | r));
const FAINT = new Uint32Array(RAMP.map((c) => { const [r, g, b] = c.map((v, i) => Math.round([228, 234, 235][i] * 0.88 + v * 0.12)); return (255 << 24) | (b << 16) | (g << 8) | r; }));
const step = (i) => Math.max(0, Math.min(79, Math.round((f.off[i] / CARGOES[f.cargo[i]].slack + 2) * 10)));
export const colour = (i) => `rgb(${RAMP[step(i)]})`;

/** The field: boxes down the columns, a cargo beside a cargo. */
export function field(canvas, labels) {
    const ctx = canvas.getContext('2d'), GAP = 3, where = new Uint32Array(COUNT);
    const counts = CARGOES.map(() => 0); for (let i = 0; i < COUNT; i++) counts[f.cargo[i]]++;
    let picture, words, w = 0, h = 0, lefts, stale = 0;
    const lay = () => {
        w = canvas.clientWidth;
        for (h = 40; counts.reduce((s, n) => s + Math.ceil(n / h) + GAP, -GAP) > w; h++);
        canvas.width = w; canvas.height = h; canvas.style.height = h + 'px';
        picture = ctx.createImageData(w, h); words = new Uint32Array(picture.data.buffer);
        lefts = []; let x = 0, i = 0;
        counts.forEach((n) => { lefts.push(x); for (let k = 0; k < n; k++, i++) where[i] = (k % h) * w + x + ((k / h) | 0); x += Math.ceil(n / h) + GAP; });
        labels.replaceChildren(...CARGOES.map((c, k) => { const s = document.createElement('button'); s.textContent = c.name; s.style.left = lefts[k] + 'px'; s.style.width = Math.ceil(counts[k] / h) + 'px'; return s; }));
        some(0, COUNT);
    };
    // Few enough to be hard to see, each found one that stands alone gets a ring.
    const rings = (found, n) => {
        ctx.strokeStyle = '#1d2f38'; ctx.lineWidth = 1; ctx.beginPath();
        for (let k = 0; k < n; k++) { if (mark[found[k] - 1] || mark[found[k] + 1]) continue; const p = where[found[k]], x = p % w + 0.5, y = ((p / w) | 0) + 0.5; ctx.moveTo(x + 3.5, y); ctx.arc(x, y, 3.5, 0, 7); }
        ctx.stroke();
    };
    const some = (a, b) => { for (let i = a; i < b; i++) words[where[i]] = (mark[i] ? WORDS : FAINT)[step(i)]; };
    return {
        lay,
        /** The boxes that have reported since, `n` from `first` and round the end. */
        heard(first, n) { const end = first + n; some(first, Math.min(COUNT, end)); if (end > COUNT) some(0, end - COUNT); },
        /** Every box is to be seen anew: over the next four frames. */
        all() { stale = 4; },
        draw(found, n) { if (stale) { stale--; some(COUNT / 4 * stale, COUNT / 4 * (stale + 1)); } ctx.putImageData(picture, 0, 0); if (n <= 40) rings(found, n); },
        /** The box under a point of the canvas, or -1. */
        at(x, y) { let k = lefts.length - 1; while (k > 0 && lefts[k] > x) k--; const n = (x - lefts[k]) * h + y; let i = n; for (let j = 0; j < k; j++) i += counts[j]; return n >= 0 && n < counts[k] && y < h ? i : -1; },
    };
}

// How far along a bar a number of degrees is: near ones apart, far ones in sight.
export const along = (off) => Math.sign(off) * Math.min(1, Math.log1p(Math.abs(off)) / Math.log(56));

/** A box's day in `w` by `h`: what it strayed, against what it may. */
export function day(ctx, i, w, h, big) {
    const slack = CARGOES[f.cargo[i]].slack, head = i * SAMPLES, at = f.at[i];
    let lo = -slack, hi = slack; for (let k = 0; k < SAMPLES; k++) { const v = f.day[head + k]; if (v < lo) lo = v; if (v > hi) hi = v; }
    const pad = big ? 30 : 3, y = (v) => h - pad - (v - lo) / (hi - lo) * (h - pad * 2), x = (k) => 1 + k * (w - 5) / (SAMPLES - 1);
    ctx.clearRect(0, 0, w, h);
    if (big) {
        ctx.font = '22px "Avenir Next", "Segoe UI", system-ui, sans-serif'; ctx.fillStyle = '#6b7f88'; ctx.textBaseline = 'alphabetic';
        const top = Math.round(hi * 10) / 10; ctx.fillText(`+${top}\u00b0`, 0, 18); ctx.fillText('a day ago', 0, h - 2); ctx.textAlign = 'right'; ctx.fillText('now', w, h - 2); ctx.textAlign = 'left';
    }
    ctx.fillStyle = '#dfe8ea'; ctx.fillRect(0, y(slack), w, Math.max(1, y(-slack) - y(slack)));
    ctx.beginPath(); for (let k = 0; k < SAMPLES; k++) ctx.lineTo(x(k), y(f.day[head + (at + 1 + k) % SAMPLES]));
    ctx.strokeStyle = '#3c5663'; ctx.lineWidth = big ? 3.5 : 1.4; ctx.lineJoin = 'round'; ctx.stroke();
    ctx.beginPath(); ctx.arc(x(SAMPLES - 1), y(f.day[head + at]), big ? 7 : 2.6, 0, 7); ctx.fillStyle = colour(i); ctx.fill();
}
