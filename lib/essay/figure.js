// figure.js — a drawing the reader moves, that is still until somebody does.
//
//   const pump = createFigure({
//       width: 470, height: 300, label: 'A pump with its handle',
//       draw(ctx) { ... },                                          // in its own lengths, whatever the screen's
//       drag(x, y, dx, dy, first) { lift = y; },                    // a hand on it: where, how far since the last, and whether it was just put there
//       keys(dx, dy) { lift += dy * 4; },                           // the arrow keys
//       say: () => `The handle is at ${lift}.`,                     // the line under it, drawn again with it
//   });
//   pump.go(2, (t) => { lift = 100 * t; });                         // moves by itself for 2 s and stops; a hand on it stops it at once
//
// Nothing is drawn while nothing changes, or while it is out of sight, and nothing moves that the reader did not ask for. `draw` may be a
// generator (lib/kit/steps.js): the first time it is seen it is drawn in steps, before the reader's eyes, and `first` is true: draw(ctx, first).
import { h } from '/lib/kit/dom.js';
import { steps, whole } from '/lib/kit/steps.js';

/** What an essay is made with, its text and its figures: they share the time there is. */
export const run = steps();

const soft = (t) => t * t * (3 - 2 * t);

export function createFigure({ width, height, draw, drag = null, up = null, keys = null, say = null, label = '', acts = {}, cursor = 'grab' }) {
    const canvas = h('canvas', { style: `display:block;width:100%;aspect-ratio:${width}/${height};touch-action:pan-y;cursor:${drag ? cursor : 'default'}`, role: 'img' }), line = h('figcaption'), element = h('figure', { style: 'margin:0' }, canvas, line), ctx = canvas.getContext('2d');
    let asked = false, moving = null, last = null, said = null, near = false, stale = true, begun = null;
    if (drag || keys) canvas.tabIndex = 0;

    function paint() {
        asked = false;
        const now = say?.() ?? ''; if (now !== said) { said = now; line.replaceChildren(...words(now)); canvas.setAttribute('aria-label', [label, now.replace(/\{([^|]*)\|[^}]*\}/g, '$1')].filter(Boolean).join('. ')); }
        if (!near) { stale = true; return; } const box = canvas.getBoundingClientRect(); if (!box.width) return; stale = false;
        const k = box.width * devicePixelRatio / width, W = Math.round(width * k), H = Math.round(height * k); if (canvas.width !== W || canvas.height !== H) { canvas.width = W; canvas.height = H; }
        ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.clearRect(0, 0, W, H); ctx.setTransform(k, 0, 0, k, 0, 0); const first = begun === null, work = draw(ctx, first), mine = begun = {};
        if (work?.next) { if (first) run(function* () { while (begun === mine && !work.next().done) yield; }()); else whole(work); }
    }
    /** Its line, where {words|name} do something as they do in the text. */
    const words = (s) => s.split(/(\{[^{}|]+\|[\w-]+\})/).map((part) => { const m = /^\{([^|]+)\|([\w-]+)\}$/.exec(part); return m ? h('span.go', { role: 'button', tabindex: 0, onclick: () => acts[m[2]](), onkeydown: (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); acts[m[2]](); } } }, m[1]) : part; });
    const redraw = () => { if (!asked) { asked = true; requestAnimationFrame(paint); } }, stop = () => { moving = null; };

    const at = (e) => { const b = canvas.getBoundingClientRect(); return [(e.clientX - b.left) * width / b.width, (e.clientY - b.top) * height / b.height]; };
    if (drag) {
        canvas.onpointerdown = (e) => { if (e.button) return; stop(); canvas.setPointerCapture(e.pointerId); last = at(e); if (cursor === 'grab') canvas.style.cursor = 'grabbing'; drag(...last, 0, 0, true); redraw(); };
        canvas.onpointermove = (e) => { if (!last) return; const p = at(e); drag(...p, p[0] - last[0], p[1] - last[1], false); last = p; redraw(); };
        canvas.onpointerup = canvas.onpointercancel = () => { if (!last) return; last = null; canvas.style.cursor = cursor; up?.(); redraw(); };
    }
    if (keys) canvas.onkeydown = (e) => { const d = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key]; if (!d || e.ctrlKey || e.metaKey || e.altKey) return; e.preventDefault(); stop(); keys(...d); redraw(); };

    /** Moves for `seconds`, `step(t)` with t from 0 to 1, gently at both ends unless `even`; resolves true when it came to its end, false when a hand stopped it. */
    function go(seconds, step, { even = false } = {}) {
        const mine = moving = {}; let from = null;
        return new Promise((done) => {
            const tick = (now) => { if (moving !== mine) return done(false); from ??= now; const t = Math.min(1, (now - from) / 1000 / seconds); step(even ? t : soft(t)); redraw(); if (t < 1) requestAnimationFrame(tick); else { moving = null; done(true); } };
            requestAnimationFrame(tick);
        });
    }
    new ResizeObserver(() => { if (canvas.width !== Math.round(canvas.getBoundingClientRect().width * devicePixelRatio)) redraw(); }).observe(canvas);
    new IntersectionObserver((seen) => { near = seen.at(-1).isIntersecting; if (near && stale) redraw(); }, { rootMargin: '200px' }).observe(canvas); redraw();
    return { element, canvas, redraw, go, stop, get moving() { return moving !== null; } };
}
