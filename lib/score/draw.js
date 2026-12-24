// draw.js — an engraved page onto a canvas, or as SVG.
import { glyph } from './glyphs.js';

const FONTS = { title: ['400', 'normal'], roman: ['400', 'normal'], bold: ['700', 'normal'], italic: ['400', 'italic'], finger: ['500', 'normal'] };
export const FAMILY = '"Baskerville", "Libre Baskerville", "Century Schoolbook", "Georgia", serif';
export const fontOf = (font, px) => `${FONTS[font][1]} ${FONTS[font][0]} ${px}px ${FAMILY}`;
const paths = new Map(), pathOf = (d) => { let p = paths.get(d); if (!p) { if (paths.size > 400) paths.clear(); paths.set(d, p = new Path2D(d)); } return p; };

/** How wide words come out, in spaces: engrave()'s measureText. */
export function measurer(ctx) { return (text, size, font) => { ctx.font = fontOf(font, 100); return ctx.measureText(text).width / 100 * size; }; }

/**
 * Draws a page with its top left at 0, 0, `scale` px to the staff space. `ink` a colour, or a
 * function of an item (its `o` the event it belongs to, `h` the head) giving one; staff lines are `rule`;
 * `only` a function that says which items are drawn.
 */
export function draw(ctx, page, { scale = 10, ink = '#111', rule = null, only = null } = {}) {
    const of = typeof ink === 'function' ? ink : () => ink, base = of({}); ctx.save(); ctx.scale(scale, scale); ctx.lineCap = 'butt'; ctx.textBaseline = 'alphabetic';
    for (const it of page.items) {
        if (only && !only(it)) continue;
        const c = it.staff ? rule ?? base : of(it) ?? base; ctx.fillStyle = c; ctx.strokeStyle = c;
        if (it.staff) {
            // On whole pixels: five lines of one weight.
            const w = Math.max(1, Math.round(it.w * scale)), y = Math.round(it.y0 * scale - w / 2); ctx.fillRect(it.x0, y / scale, it.x1 - it.x0, w / scale);
        } else if (it.k === 'line') { ctx.lineWidth = it.w; ctx.beginPath(); ctx.moveTo(it.x0, it.y0); ctx.lineTo(it.x1, it.y1); ctx.stroke(); }
        else if (it.k === 'glyph') { ctx.save(); ctx.translate(it.x, it.y); ctx.scale(it.s, it.flip ? -it.s : it.s); ctx.fill(pathOf(glyph(it.name).d)); ctx.restore(); }
        else if (it.k === 'poly') { ctx.beginPath(); it.pts.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y))); ctx.closePath(); ctx.fill(); }
        else if (it.k === 'path') { ctx.save(); ctx.translate(it.x, it.y); ctx.scale(it.s, it.s); ctx.fill(new Path2D(it.d)); ctx.restore(); }
        else if (it.k === 'line2') { ctx.lineWidth = 0.1; ctx.beginPath(); ctx.moveTo(it.x, it.y - 0.4); ctx.lineTo(it.x, it.y - 0.4 - it.h); ctx.stroke(); }
        else if (it.k === 'text') { ctx.font = fontOf(it.font, it.size); ctx.textAlign = it.align ?? 'left'; ctx.fillText(it.text, it.x, it.y); }
    }
    ctx.restore();
}
