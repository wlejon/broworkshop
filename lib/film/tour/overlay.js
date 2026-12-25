// overlay.js — what is drawn over the recording of a window: what is lit, the pointer, keys, and the ground about the window.
//
// `params` of the clip: { stage, theme, title, opening, frames, fps, start, moves, shapes, presses, turns, marks, keyed, waits }, as
// compose.js takes them from the recorder's log; times in frames, places in pixels of the window. It is drawn from the time alone.

import { SANS } from '../motion/common.js';
import { pointerAt } from './hand.js';
import { toPicture, viewAt } from './view.js';

const clamp01 = (u) => Math.min(1, Math.max(0, u)), smooth = (u) => { const k = clamp01(u); return k * k * (3 - 2 * k); };
/** In within `a` frames and out within `b`. */
const shownAt = ({ at, len }, f, a, b) => smooth((f - at + 1) / a) * smooth((at + len - f) / b);
/** Pixels of a picture 1080 high for one of the pointer's drawing. */
const POINTER = 1.75;

const ARROW = [[0, 0], [0, 17], [3.9, 13.4], [6.5, 19.4], [9.3, 18.2], [6.8, 12.4], [12, 12.2]];
const TWO_WAY = [[-11, 0], [-6, -5], [-6, -1.6], [6, -1.6], [6, -5], [11, 0], [6, 5], [6, 1.6], [-6, 1.6], [-6, 5]];

function shapeOf(ctx, kind) {
    ctx.beginPath();
    if (kind === 'text') { for (const [x, y, w, h] of [[-0.9, -9, 1.8, 18], [-4, -10, 8, 1.8], [-4, 8.2, 8, 1.8]]) ctx.rect(x, y, w, h); return; }
    if (kind === 'ns-resize') ctx.rotate(Math.PI / 2);
    (kind === 'ew-resize' || kind === 'ns-resize' ? TWO_WAY : ARROW).forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
    ctx.closePath();
}

function pointer(ctx, p, view, f) {
    const at = pointerAt(p.moves, f, p.start), [x, y] = toPicture(view, at), press = p.presses.find((k) => f >= k.at && f <= k.at + k.len);
    let kind = 'default';
    for (const s of p.shapes) if (s.at <= f) ({ kind } = s);
    for (const k of p.presses) {
        const u = (f - k.at) / (0.5 * p.fps);
        if (u < 0 || u >= 1) continue;
        const [cx, cy] = toPicture(view, [k.x, k.y]);
        ctx.beginPath();
        ctx.arc(cx, cy, 8 + 34 * (1 - (1 - u) ** 3), 0, 2 * Math.PI);
        ctx.globalAlpha = 0.85 * (1 - u);
        ctx.strokeStyle = p.theme.accent;
        ctx.lineWidth = 5;
        ctx.stroke();
        ctx.globalAlpha = 1;
    }
    ctx.save();
    ctx.translate(x, y);
    // Its tip stays where it is as it is pressed.
    ctx.scale(POINTER * (press ? 0.88 : 1), POINTER * (press ? 0.88 : 1));
    ctx.lineJoin = 'round';
    ctx.shadowColor = 'rgba(0,0,0,0.35)';
    ctx.shadowBlur = 5;
    ctx.shadowOffsetY = 2;
    shapeOf(ctx, kind);
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 2.6;
    ctx.stroke();
    ctx.shadowColor = 'transparent';
    ctx.fillStyle = '#14171c';
    ctx.fill();
    ctx.restore();
    const wait = p.waits.find((k) => f >= k.at && f < k.at + k.len);
    if (wait) for (let i = 0; i < 3; i++) {
        ctx.beginPath();
        ctx.arc(x + 34 + i * 15, y + 40, 4.5, 0, 2 * Math.PI);
        ctx.globalAlpha = 0.35 + 0.65 * smooth(1 - Math.abs((f - wait.at) / wait.len * 3 - i - 0.5));
        ctx.fillStyle = p.theme.accent;
        ctx.fill();
        ctx.globalAlpha = 1;
    }
}

/** Words on a plate of their own, their middle at x, y. */
function plate(ctx, text, x, y, { ink, ground, size = 36, weight = 600 }) {
    ctx.font = `${weight} ${size}px ${SANS}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const w = ctx.measureText(text).width + size * 0.9, h = size * 1.55;
    ctx.fillStyle = ground;
    ctx.beginPath();
    ctx.roundRect(x - w / 2, y - h / 2, w, h, size * 0.28);
    ctx.fill();
    ctx.fillStyle = ink;
    ctx.fillText(text, x, y + size * 0.04);
}

function marks(ctx, p, view, f) {
    const { stage: st, theme } = p, now = p.marks.filter((m) => f >= m.at && f < m.at + m.len).map((m) => {
        const [x, y] = toPicture(view, [m.box.x, m.box.y]), pad = 7;
        return { ...m, alpha: shownAt(m, f, p.fps * 0.3, p.fps * 0.35), x: x - pad, y: y - pad, w: m.box.width * view.s + 2 * pad, h: m.box.height * view.s + 2 * pad };
    });
    if (!now.length) return;
    ctx.save();
    ctx.beginPath();
    ctx.rect(st.x, st.y, st.w, st.h);
    for (const m of now) ctx.roundRect(m.x, m.y, m.w, m.h, 10);
    ctx.globalAlpha = 0.5 * Math.max(...now.map((m) => m.alpha));
    ctx.fillStyle = '#0c1016';
    ctx.fill('evenodd');
    for (const m of now) {
        ctx.globalAlpha = m.alpha;
        ctx.strokeStyle = theme.accent;
        ctx.lineWidth = 4;
        ctx.beginPath();
        ctx.roundRect(m.x, m.y, m.w, m.h, 10);
        ctx.stroke();
        if (!m.note) continue;
        // Under the thing, or over it where there is no room; within the window.
        ctx.font = `600 36px ${SANS}`;
        const half = ctx.measureText(m.note).width / 2 + 24, below = m.y + m.h + 48 < st.y + st.h - 34, x = Math.min(st.x + st.w - half - 10, Math.max(st.x + half + 10, m.x + m.w / 2));
        plate(ctx, m.note, x, below ? m.y + m.h + 44 : Math.max(st.y + 40, m.y - 44), { ink: theme.onAccent, ground: theme.accent });
    }
    ctx.restore();
}

function titled(ctx, p, f, W, H) {
    const { theme } = p, gone = smooth((f - p.opening + 0.45 * p.fps) / (0.45 * p.fps)), u = smooth(f / (0.5 * p.fps));
    if (gone >= 1) return;
    ctx.globalAlpha = 1 - gone;
    ctx.fillStyle = theme.ground;
    ctx.fillRect(0, 0, W, H);
    ctx.font = `700 130px ${SANS}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = theme.ink;
    ctx.globalAlpha = (1 - gone) * u;
    ctx.fillText(p.title, W / 2, H / 2 - 20 * gone, W * 0.86);
    const w = Math.min(W * 0.86, ctx.measureText(p.title).width);
    ctx.fillStyle = theme.accent;
    ctx.fillRect(W / 2 - w / 2, H / 2 + 88 - 20 * gone, w * u, 9);
    ctx.globalAlpha = 1;
}

export function draw(ctx, { t, width: W, height: H, params: p }) {
    // Frames, whatever is left of them after a time in seconds.
    const f = Math.round(t * p.fps * 1000) / 1000, { stage: st, theme } = p, view = viewAt(st, p.turns, f);
    ctx.save();
    ctx.beginPath();
    ctx.rect(st.x, st.y, st.w, st.h);
    ctx.clip();
    marks(ctx, p, view, f);
    ctx.restore();
    // The ground about the window: what is near fills no more than the stage.
    ctx.fillStyle = theme.ground;
    ctx.beginPath();
    ctx.rect(0, 0, W, H);
    ctx.roundRect(st.x, st.y, st.w, st.h, 14);
    ctx.fill('evenodd');
    ctx.strokeStyle = theme.edge;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.roundRect(st.x, st.y, st.w, st.h, 14);
    ctx.stroke();
    pointer(ctx, p, view, f);
    for (const k of p.keyed) if (f >= k.at && f < k.at + k.len) {
        ctx.globalAlpha = shownAt(k, f, p.fps * 0.12, p.fps * 0.3);
        plate(ctx, k.text, st.x + st.w / 2, st.y + st.h - 60, { ink: theme.ground, ground: theme.ink });
        ctx.globalAlpha = 1;
    }
    if (p.title) titled(ctx, p, f, W, H);
    const end = smooth((f - p.frames + 1 + 0.5 * p.fps) / (0.5 * p.fps));
    if (end > 0) { ctx.globalAlpha = end; ctx.fillStyle = theme.ground; ctx.fillRect(0, 0, W, H); ctx.globalAlpha = 1; }
}
