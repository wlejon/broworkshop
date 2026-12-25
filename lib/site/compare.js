// compare.js — pictures of what a change did, page by page: before and after side
// by side, what differs framed, and the words that came and went.

import { lineDiff } from '../linediff.js';
import { Frame } from './judge/frame.js';
import { slug, tagsOf, unescape } from './html.js';

const CELL = 8;

/** Rows of a picture as numbers: two rows that look alike have one number. */
function rowsOf(p) {
    const out = new Uint32Array(p.height), all = new Uint32Array(p.data.buffer, p.data.byteOffset, p.width * p.height);
    for (let y = 0; y < p.height; y++) { let a = 0x811c9dc5; for (let i = y * p.width, e = i + p.width; i < e; i++) a = Math.imul(a ^ all[i], 0x01000193); out[y] = a; }
    return out;
}

/**
 * Where two pictures of one width differ. What is the same from the top and from
 * the bottom is taken off first, so that a page which only grew in the middle is
 * not different all the way down. `{ top, a: end, b: end, boxes, share }`.
 */
export function difference(a, b) {
    const x = rowsOf(a), y = rowsOf(b), most = Math.min(a.height, b.height);
    let top = 0, tail = 0;
    while (top < most && x[top] === y[top]) top++;
    if (top === a.height && top === b.height) return { same: true, top, a: top, b: top, boxes: [], share: 0 };
    while (tail < most - top && x[a.height - 1 - tail] === y[b.height - 1 - tail]) tail++;
    const A = a.height - tail, B = b.height - tail, high = Math.min(A, B) - top, cols = Math.ceil(a.width / CELL), rows = Math.ceil(Math.max(0, high) / CELL), hit = new Uint8Array(cols * rows);
    let n = 0;
    for (let v = 0; v < high; v++) {
        for (let u = 0, i = (top + v) * a.width * 4; u < a.width; u++, i += 4) {
            if (Math.abs(a.data[i] - b.data[i]) + Math.abs(a.data[i + 1] - b.data[i + 1]) + Math.abs(a.data[i + 2] - b.data[i + 2]) > 24) { n++; hit[Math.floor(v / CELL) * cols + Math.floor(u / CELL)] = 1; }
        }
    }
    // Cells next to each other, with a gap of two, are one place.
    const boxes = [], stack = [];
    for (let s = 0; s < hit.length; s++) {
        if (hit[s] !== 1) continue;
        let x0 = cols, x1 = 0, y0 = rows, y1 = 0;
        stack.push(s); hit[s] = 2;
        while (stack.length) {
            const c = stack.pop(), cx = c % cols, cy = Math.floor(c / cols);
            x0 = Math.min(x0, cx); x1 = Math.max(x1, cx); y0 = Math.min(y0, cy); y1 = Math.max(y1, cy);
            for (let dy = -3; dy <= 3; dy++) for (let dx = -3; dx <= 3; dx++) { const nx = cx + dx, ny = cy + dy, k = ny * cols + nx; if (nx >= 0 && nx < cols && ny >= 0 && ny < rows && hit[k] === 1) { hit[k] = 2; stack.push(k); } }
        }
        boxes.push({ x: x0 * CELL, y: top + y0 * CELL, w: Math.min(a.width, (x1 + 1) * CELL) - x0 * CELL, h: (y1 + 1 - y0) * CELL });
    }
    return { same: false, top, a: A, b: B, boxes: boxes.sort((p, q) => q.w * q.h - p.w * p.h), share: (n + Math.abs(A - B) * a.width) / (a.width * Math.max(a.height, b.height)) };
}

/** The words of a page, a line for each block. */
function linesOf(html) {
    const body = html.replace(/<head\b[\s\S]*?<\/head>|<!--[\s\S]*?-->|<(script|style)\b[\s\S]*?<\/\1\s*>/gi, '');
    return body.replace(/<\/?(?:p|div|li|h[1-6]|br|td|th|tr|dt|dd|section|article|figcaption|blockquote|pre|summary|details|label|header|footer|nav|main|ul|ol)\b[^>]*>/gi, '\n').replace(/<img\b[^>]*?\balt="([^"]*)"[^>]*>/gi, ' [$1] ').replace(/<[^>]+>/g, '').split('\n').map((l) => unescape(l).replace(/\s+/g, ' ').trim()).filter(Boolean).join('\n');
}

const canvasOf = (w, h) => { const c = document.createElement('canvas'); c.width = Math.max(1, Math.round(w)); c.height = Math.max(1, Math.round(h)); return c; };
const drawn = (p) => { const c = canvasOf(p.width, p.height); c.getContext('2d').putImageData(new ImageData(new Uint8ClampedArray(p.data), p.width, p.height), 0, 0); return c; };

/** One picture of both, from a little over the first change to a little under the last. */
function sheetOf(a, b, d, title, most) {
    const width = (a || b).width, pad = 60, from = Math.max(0, (d ? d.top : 0) - pad), to = Math.min(from + most, Math.max(a?.height || 0, b?.height || 0), (d ? Math.max(d.a, d.b) : Infinity) + pad), k = Math.min(1, 900 / width), high = Math.max(1, to - from) * k, w = width * k, c = canvasOf(w * 2 + 48, high + 64), g = c.getContext('2d');
    g.fillStyle = '#e9e9ec'; g.fillRect(0, 0, c.width, c.height);
    g.fillStyle = '#1d1d1f'; g.font = '600 16px system-ui, sans-serif'; g.textBaseline = 'middle';
    [['before', a, '#c4320a'], ['after', b, '#067647']].forEach(([name, p, ink], i) => {
        const x = 16 + i * (w + 16);
        g.fillStyle = '#1d1d1f';
        g.fillText(i ? name : `${title}   ${name}`, x, 24, w);
        if (!p) return;
        g.save();
        g.beginPath(); g.rect(x, 48, w, high); g.clip();
        g.imageSmoothingQuality = 'high';
        const part = Math.min(to, p.height) - from;
        if (part > 0) g.drawImage(drawn(p), 0, from, width, part, x, 48, w, part * k);
        g.strokeStyle = ink; g.lineWidth = 2;
        if (d) {
            for (const o of d.boxes.slice(0, 40)) g.strokeRect(x + o.x * k - 2, 48 + (o.y - from) * k - 2, o.w * k + 4, o.h * k + 4);
            const end = i ? d.b : d.a, both = Math.min(d.a, d.b);
            if (end > both) g.strokeRect(x + 1, 48 + (both - from) * k, w - 2, (end - both) * k);
        }
        g.restore();
    });
    return c;
}

/**
 * Compares two sites (what `site()`, `build()`, `readSite()` or `mend()` gives).
 * Gives `{ same, pages, text, sheets }`: for each page that differs `{ path, kind
 * ('changed' 'new' 'gone' 'unseen'), words, views }`, `unseen` for one whose
 * markup differs and whose picture does not; `words` are `[{ type: 'add' | 'del',
 * text }]`, `views` `[{ width, side, share, boxes, heights, sheet }]`, `sheet` a
 * canvas of before and after. With `dir` the sheets are PNG files there, and
 * `sheets` their paths. `widths` are 360 and 1280, `sides` only light, unless told.
 */
export async function compare(before, after, { widths = [360, 1280], sides = ['light'], dir, most = 2400, progress } = {}) {
    const [a, b] = [before, after].map((s) => (s.build ? s.build() : s)), old = new Map(a.pages.map((p) => [p.path, p])), now = new Map(b.pages.map((p) => [p.path, p])), out = [], sheets = [], frames = [new Frame(a), new Frame(b)];
    const css = (s) => [...s.files].filter(([f]) => f.endsWith('.css')).map(([f, t]) => f + t).join(), alike = css(a) === css(b);
    // Pictures by address: the same markup may show another picture now.
    const other = new Set([...new Set([...a.files.keys(), ...b.files.keys()])].filter((f) => !/\.(html?|css)$/.test(f)).filter((f) => { const x = a.files.get(f), y = b.files.get(f); return x !== y && (!x || !y || x.length !== y.length || (typeof x === 'string' ? true : x.some((v, i) => v !== y[i]))); }));
    try {
        for (const path of new Set([...old.keys(), ...now.keys()])) {
            progress?.(path);
            const p = old.get(path), q = now.get(path), x = p && a.files.get(p.file), y = q && b.files.get(q.file);
            if (p && q && x === y && alike && ![...other].some((f) => y.includes(f.split('/').pop()))) continue;
            const page = { path, kind: !p ? 'new' : !q ? 'gone' : 'changed', title: (q || p).title, words: lineDiff(p ? linesOf(x) : '', q ? linesOf(y) : '').filter((l) => l.type !== 'ctx'), views: [] };
            for (const side of sides) {
                if (p) await frames[0].open(p, side === 'dark');
                if (q) await frames[1].open(q, side === 'dark');
                for (const width of widths) {
                    const m = p && await frames[0].picture(width), n = q && await frames[1].picture(width), d = m && n ? difference(m, n) : null;
                    if (d?.same) continue;
                    const view = { width, side, share: d ? d.share : 1, boxes: d ? d.boxes : [], heights: [m?.height || 0, n?.height || 0], sheet: sheetOf(m, n, d, `${path}  ${width} px, ${side}`, most) };
                    if (dir) {
                        const fs = require('fs'), file = require('path').join(dir, `${slug(path === '/' ? 'home' : path)}-${width}-${side}.png`), g = view.sheet.getContext('2d').getImageData(0, 0, view.sheet.width, view.sheet.height);
                        fs.mkdirSync(dir, { recursive: true });
                        fs.writeFileSync(file, bro.image.encodePng(new Uint8Array(g.data.buffer, g.data.byteOffset, g.data.byteLength), g.width, g.height, 4));
                        view.file = file;
                        sheets.push(file);
                    }
                    page.views.push(view);
                }
            }
            if (p && q && !page.views.length) page.kind = tagsOf(x).length || x !== y ? 'unseen' : 'changed';
            if (page.kind !== 'unseen' || x !== y) out.push(page);
        }
    } finally { frames.forEach((f) => f.close()); }

    const count = Math.max(old.size, now.size), text = [`${out.filter((p) => p.kind !== 'unseen').length} of ${count} pages look different.`];
    for (const p of out) {
        text.push(p.kind === 'new' ? `${p.path} is new.` : p.kind === 'gone' ? `${p.path} is gone.` : p.kind === 'unseen' ? `${p.path} looks the same; its markup differs.` : `${p.path}`);
        if (p.kind === 'changed') for (const v of p.views) text.push(`  ${v.width} px, ${v.side}: ${v.share < 0.001 ? 'less than 0.1' : (v.share * 100).toFixed(1)}% of it${v.boxes.length ? `, in ${v.boxes.length} place${v.boxes.length > 1 ? 's' : ''}, the largest ${v.boxes[0].w} by ${v.boxes[0].h} px at ${v.boxes[0].x}, ${v.boxes[0].y}` : ''}${v.heights[0] !== v.heights[1] ? `; it is ${Math.abs(v.heights[1] - v.heights[0])} px ${v.heights[1] > v.heights[0] ? 'longer' : 'shorter'}` : ''}${v.file ? `  ${v.file}` : ''}`);
        if (p.kind === 'changed') for (const l of p.words.slice(0, 12)) text.push(`  ${l.type === 'add' ? '+' : '-'} ${l.text.length > 110 ? `${l.text.slice(0, 109)}\u2026` : l.text}`);
        if (p.kind === 'changed' && p.words.length > 12) text.push(`  and ${p.words.length - 12} more lines`);
    }
    return { same: !out.length, pages: out, sheets, text: text.join('\n') };
}
