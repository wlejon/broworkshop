// text.js — titles and captions: laying letters out, moving them, painting them.
//
//   { kind: 'text', text: 'The lake', y: 0.3,
//     style: { font: 'Georgia', size: 0.09, weight: 600, colour: '#fff', align: 'center',
//              tracking: 0.02, lineHeight: 1.15, width: 0.8, stroke: { width, colour },
//              shadow: { blur, x, y, colour }, box: { colour, pad, radius } },
//     animate: { in: { kind: 'rise', by: 'word', time: 0.5, stagger: 0.06, ease: 'outCubic' }, out: { kind: 'fade' } } }
//
// `size` is a part of the picture's height, `width` (where lines wrap) of its width, and
// tracking, stroke, shadow and box are in parts of the size: a film rendered smaller
// looks the same.

import { ease } from './ease.js';
import { clamp } from './time.js';

export const TEXT_STYLE = { font: 'sans-serif', size: 0.08, weight: 600, italic: false, colour: '#ffffff', align: 'center', tracking: 0, lineHeight: 1.2, width: 0.86 };

export const CAPTION_STYLE = { ...TEXT_STYLE, size: 0.05, weight: 500, width: 0.8, lineHeight: 1.3, box: { colour: 'rgba(0,0,0,0.62)', pad: 0.28, radius: 0.18 }, place: 'bottom', margin: 0.06 };

/** How a title's letters, words or lines may come and go. */
export const MOVES = {
    fade: () => ({}),
    rise: (k) => ({ y: 0.6 * k }),
    drop: (k) => ({ y: -0.6 * k }),
    slide: (k) => ({ x: -1.2 * k }),
    grow: (k) => ({ scale: 1 - 0.6 * k }),
    shrink: (k) => ({ scale: 1 + 0.8 * k }),
    turn: (k) => ({ rotate: -25 * k, y: 0.3 * k }),
    focus: (k) => ({ blur: 0.35 * k }),
    // Letters appear whole, one after another.
    type: () => ({ snap: true }),
};

let ruler = null;
function measurer() {
    if (!ruler) ruler = new OffscreenCanvas(8, 8).getContext('2d');
    return ruler;
}

const fontOf = (s, px) => `${s.italic ? 'italic ' : ''}${s.weight} ${px}px ${/[,"']/.test(s.font) || !/\s/.test(s.font) ? s.font : `"${s.font}"`}`;

const layouts = new Map();

/** Lines of a text at a size: { lines: [{ text, x, y, width }], width, height, px, ascent, font }, about its middle. */
export function layoutText(text, style, width, height) {
    const s = { ...TEXT_STYLE, ...style }, px = Math.max(1, s.size * height), font = fontOf(s, px), track = s.tracking * px;
    const name = `${font}|${track}|${s.width * width}|${s.align}|${s.lineHeight}|${text}`;
    let out = layouts.get(name);
    if (out) return out;
    const ctx = measurer();
    ctx.font = font;
    ctx.letterSpacing = track + 'px';
    const wide = (t) => Math.max(0, ctx.measureText(t).width - track), most = s.width * width, lines = [];
    for (const para of String(text).split('\n')) {
        let line = '';
        for (const word of para.split(/\s+/).filter(Boolean)) {
            const more = line ? line + ' ' + word : word;
            if (line && wide(more) > most) { lines.push(line); line = word; } else line = more;
        }
        lines.push(line);
    }
    const widths = lines.map(wide), w = Math.max(0, ...widths), step = s.lineHeight * px, h = step * lines.length;
    const edge = { left: () => -w / 2, right: (x) => w / 2 - x, center: (x) => -x / 2 }[s.align] || ((x) => -x / 2);
    out = { px, font, track, width: w, height: h, step, lines: lines.map((t, i) => ({ text: t, width: widths[i], x: edge(widths[i]), y: -h / 2 + step * (i + 0.5) })) };
    layouts.set(name, out);
    if (layouts.size > 300) layouts.delete(layouts.keys().next().value);
    return out;
}

/** How high a capital is in a context's font, in its pixels. */
export function capitalOf(ctx) {
    const m = ctx.measureText('H');
    return m.actualBoundingBoxAscent + m.actualBoundingBoxDescent;
}

/** How high a style's capitals are, as a part of the picture's height. */
export function capitalHeight(style) {
    const s = { ...TEXT_STYLE, ...style }, ctx = measurer();
    ctx.font = fontOf(s, 100);
    return capitalOf(ctx) / 100 * s.size;
}

// A line's pieces as they move on their own: letters keep the places shaping gives them.
function piecesOf(ctx, line, by) {
    if (by === 'line') return [{ text: line.text, x: line.x, width: line.width }];
    const parts = by === 'word' ? line.text.split(/(\s+)/) : letters(line.text), out = [];
    let before = '';
    for (const p of parts) {
        const from = before ? ctx.measureText(before).width : 0;
        before += p;
        if (p.trim()) out.push({ text: p, x: line.x + from, width: ctx.measureText(before).width - from });
    }
    return out;
}

function letters(text) {
    if (typeof Intl !== 'undefined' && Intl.Segmenter) return [...new Intl.Segmenter(undefined, { granularity: 'grapheme' }).segment(text)].map((s) => s.segment);
    return [...text];
}

// How a piece is, `index` of `count`: how far it is from being there (0 is there), and its move.
function stateOf(animate, index, seconds, len) {
    for (const [side, a] of [['in', animate.in], ['out', animate.out]]) {
        if (!a) continue;
        const time = a.time === undefined ? 0.5 : a.time, stagger = a.stagger === undefined ? (a.by === 'letter' ? 0.03 : 0.08) : a.stagger;
        const since = side === 'in' ? seconds - index.at * stagger : len - seconds - (index.count - 1 - index.at) * stagger;
        if (since >= time) continue;
        const u = clamp(time > 0 ? since / time : 1, 0, 1), made = (MOVES[a.kind] || MOVES.fade)(1 - ease(a.ease || 'outCubic', u));
        return { ...made, alpha: made.snap ? (since > 0 ? 1 : 0) : clamp(u * 1.6, 0, 1) };
    }
    return null;
}

/**
 * Paint a text about (0, 0) of a canvas. `width` and `height` are the picture's, `seconds`
 * and `len` where in its clip it is, for what moves.
 */
export function paintText(ctx, text, style, { width, height, animate = null, seconds = 0, len = Infinity } = {}) {
    const s = { ...TEXT_STYLE, ...style }, l = layoutText(text, s, width, height), { px } = l;
    if (!String(text).trim()) return l;
    ctx.save();
    ctx.font = l.font;
    ctx.letterSpacing = l.track + 'px';
    ctx.textBaseline = 'middle';
    ctx.textAlign = 'left';
    ctx.lineJoin = 'round';
    const base = ctx.globalAlpha;
    if (s.box) {
        const pad = (s.box.pad === undefined ? 0.3 : s.box.pad) * px, r = (s.box.radius || 0) * px;
        const whole = animate ? stateOf(animate, { at: 0, count: 1 }, seconds, len) : null;
        ctx.globalAlpha = base * (whole ? whole.alpha : 1);
        ctx.fillStyle = s.box.colour || 'rgba(0,0,0,0.6)';
        ctx.beginPath();
        ctx.roundRect(-l.width / 2 - pad * 1.4, -l.height / 2 - pad * 0.6, l.width + pad * 2.8, l.height + pad * 1.2, r);
        ctx.fill();
        ctx.globalAlpha = base;
    }
    const put = (t, x, y) => {
        const shadow = (on) => {
            const w = on && s.shadow;
            ctx.shadowColor = w ? w.colour || 'rgba(0,0,0,0.6)' : 'transparent';
            ctx.shadowBlur = w ? (w.blur === undefined ? 0.15 : w.blur) * px : 0;
            ctx.shadowOffsetX = w ? (w.x || 0) * px : 0;
            ctx.shadowOffsetY = w ? (w.y === undefined ? 0.04 : w.y) * px : 0;
        };
        shadow(true);
        if (s.stroke && s.stroke.width > 0) {
            // Under the letters, so half of it is seen.
            ctx.lineWidth = s.stroke.width * px * 2;
            ctx.strokeStyle = s.stroke.colour || '#000';
            ctx.strokeText(t, x, y);
            shadow(false);
        }
        ctx.fillStyle = s.colour;
        ctx.fillText(t, x, y);
        shadow(false);
    };
    if (!animate || (!animate.in && !animate.out)) {
        for (const line of l.lines) if (line.text) put(line.text, line.x, line.y);
    } else {
        const by = (animate.in || animate.out).by || 'line', all = [];
        for (const line of l.lines) for (const p of piecesOf(ctx, line, by)) all.push({ ...p, y: line.y });
        all.forEach((p, at) => {
            const m = stateOf(animate, { at, count: all.length }, seconds, len);
            if (!m) { put(p.text, p.x, p.y); return; }
            if (m.alpha <= 0) return;
            ctx.save();
            ctx.globalAlpha = base * m.alpha;
            ctx.translate(p.x + p.width / 2 + (m.x || 0) * px, p.y + (m.y || 0) * px);
            if (m.rotate) ctx.rotate(m.rotate * Math.PI / 180);
            if (m.scale !== undefined) ctx.scale(m.scale, m.scale);
            if (m.blur > 0.002) ctx.filter = `blur(${(m.blur * px).toFixed(2)}px)`;
            put(p.text, -p.width / 2, 0);
            ctx.restore();
        });
    }
    ctx.restore();
    return l;
}

/** How a caption is written in a frame: its size goes by the shorter side, or in a tall film a line would hold three words. */
export function captionStyle(style, width, height) {
    const s = { ...CAPTION_STYLE, ...style };
    return { ...s, size: s.size * Math.min(1, width / height) };
}

/** Paint a caption where captions go: `place` 'bottom' or 'top', `margin` off that edge. `lift` moves it up, over others. */
export function paintCaption(ctx, caption, width, height, lift = 0) {
    const s = captionStyle(caption.style, width, height), l = layoutText(caption.text, s, width, height);
    const y = s.place === 'top' ? s.margin * height + l.height / 2 + lift : height - s.margin * height - l.height / 2 - lift;
    ctx.save();
    ctx.translate(width / 2, y);
    paintText(ctx, caption.text, s, { width, height });
    ctx.restore();
    return l.height + s.size * height * 0.6;
}
