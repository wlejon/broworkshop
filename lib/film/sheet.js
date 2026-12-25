// sheet.js — a film as one picture: its frames in rows, and under each row what is heard
// there. Of a size that an agent sees every pixel of (4,784 patches of 28 × 28).

import { filmLength, nameOf, shots } from './film.js';
import { peaksOf } from './sound.js';
import { Stage } from './stage.js';
import { breather, clamp, rateOf, timecode } from './time.js';

const PATCHES = 4784, LABEL = 22, WAVE = 40, GAP = 8;

/** The frames of a sheet: `count` spread evenly, or with `by: 'shots'` the middle of each (the first and last of long ones). */
export function sheetFrames(film, { from = 0, to = filmLength(film), count = 24, by = 'time' } = {}) {
    if (by !== 'shots') return Array.from({ length: Math.min(count, to - from) }, (_, i, n = Math.min(count, to - from)) => Math.floor(from + (i + 0.5) * (to - from) / n));
    const all = shots(film).filter((s) => s.clip && s.to > from && s.from < to).map((s) => [Math.max(from, s.from), Math.min(to, s.to)]);
    const out = all.length * 2 <= count
        ? all.flatMap(([a, b]) => (b - a > rateOf(film) ? [a + Math.floor((b - a) * 0.15), b - 1 - Math.floor((b - a) * 0.15)] : [Math.floor((a + b) / 2)]))
        : all.map(([a, b]) => Math.floor((a + b) / 2));
    // More shots than there is room for: every so many.
    return out.length <= count ? out : Array.from({ length: count }, (_, i) => out[Math.floor(i * out.length / count)]);
}

/**
 * A contact sheet: { canvas, width, height, frames, columns }. `mix` (sound.js) draws the
 * sound under each row, from its first frame to the next row's; `findings` (check.js) are
 * marked in red on the frames nearest to them. `frames` gives them oneself.
 */
export async function contactSheet(film, pool, { width = 1932, mix = null, findings = [], frames = null, columns = 0, ...choice } = {}) {
    await pool.ready(film);
    const at = frames || sheetFrames(film, choice), n = Math.max(1, at.length), shape = film.height / film.width, foot = LABEL + (mix ? WAVE : 0) + GAP;
    const most = Math.floor(PATCHES / Math.ceil(width / 28)) * 28, tall = (c) => GAP + Math.ceil(n / c) * (Math.round((width - GAP) / c - GAP) * shape + foot);
    // As few columns, so as large frames, as the height allows.
    if (!columns) { columns = 1; while (tall(columns) > most && columns < n) columns++; }
    const cell = Math.floor((width - GAP) / columns), w = cell - GAP, h = Math.round(w * shape), rows = Math.ceil(n / columns), height = GAP + rows * (h + foot);
    const canvas = new OffscreenCanvas(width, height), ctx = canvas.getContext('2d'), stage = new Stage(pool, { width: w, height: h }), pause = breather();
    ctx.fillStyle = '#16181d';
    ctx.fillRect(0, 0, width, height);
    ctx.textBaseline = 'middle';
    const cuts = shots(film), end = filmLength(film);
    for (let i = 0; i < at.length; i++) {
        const x = GAP + (i % columns) * cell, y = GAP + Math.floor(i / columns) * (h + foot), f = at[i];
        stage.show(film, f);
        ctx.drawImage(stage.canvas, x, y);
        const next = at[i + 1] === undefined ? end : at[i + 1], wrong = findings.filter((q) => q.severity !== 'note' && q.len < end && q.at < next && q.at + Math.max(1, q.len) > f);
        if (wrong.length) { ctx.strokeStyle = '#ff5468'; ctx.lineWidth = 3; ctx.strokeRect(x + 1.5, y + 1.5, w - 3, h - 3); }
        const shot = cuts.findIndex((s) => f >= s.from && f < s.to), code = timecode(film, f), size = clamp(w / 14, 11, 15);
        ctx.font = `600 ${size}px sans-serif`;
        ctx.fillStyle = '#ffffff';
        ctx.fillText(code, x, y + h + LABEL / 2 + 1);
        const used = ctx.measureText(code).width + 8;
        ctx.font = `${size}px sans-serif`;
        ctx.fillStyle = wrong.length ? '#ff8a98' : '#aeb6c4';
        ctx.fillText(short(ctx, wrong.length ? wrong.map((q) => q.kind).join(', ') : shot >= 0 && cuts[shot].clip ? `${shot + 1} ${nameOf(film, cuts[shot].clip)}` : '', w - used), x + used, y + h + LABEL / 2 + 1);
        await pause();
    }
    if (mix) for (let r = 0; r < rows; r++) {
        const from = r ? at[r * columns] : 0, to = at[(r + 1) * columns] === undefined ? end : at[(r + 1) * columns];
        wave(ctx, film, mix, from, to, GAP, GAP + r * (h + foot) + h + LABEL, columns * cell - GAP, WAVE - 6, cuts);
    }
    return { canvas, width, height, frames: at, columns };
}

function short(ctx, text, width) {
    if (ctx.measureText(text).width <= width) return text;
    let n = text.length;
    while (n > 0 && ctx.measureText(text.slice(0, n) + '…').width > width) n--;
    return n > 1 ? text.slice(0, n) + '…' : '';
}

function wave(ctx, film, mix, from, to, x, y, w, h, cuts) {
    const per = mix.sampleRate / rateOf(film), a = Math.round((from - mix.from) * per), b = Math.round((to - mix.from) * per), n = Math.max(1, Math.floor(w));
    ctx.fillStyle = '#20242c';
    ctx.fillRect(x, y, w, h);
    const { min, max } = peaksOf(mix.channels.map((c) => c.subarray(Math.max(0, a), Math.max(0, b))), n);
    ctx.fillStyle = '#5fb3a1';
    for (let i = 0; i < n; i++) { const top = h / 2 - max[i] * h / 2, low = h / 2 - min[i] * h / 2; ctx.fillRect(x + i, y + top, 1, Math.max(1, low - top)); }
    // Where the cuts fall in it.
    ctx.fillStyle = '#ffd479';
    for (const s of cuts) if (s.from > from && s.from < to) ctx.fillRect(x + (s.from - from) / (to - from) * w, y, 1.5, h);
}

/** Write a sheet, or any canvas, as a PNG. */
export function savePicture(canvas, path) {
    const { width, height } = canvas, p = canvas.getContext('2d').getImageData(0, 0, width, height).data;
    bro.image.encodePngFile(path, new Uint8Array(p.buffer, p.byteOffset, p.byteLength), width, height, 4);
    return path;
}
