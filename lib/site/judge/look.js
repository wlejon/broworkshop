// look.js — what is to be seen at one width and on one side: what sticks out, is
// cut off or lies over something else, what is too small, too pale, too wide or
// alone. Everything is measured on the page as bro has laid it out.

import { contrast, hexOf, nearest, over, parseColor } from '../color.js';
import { atRest, declarations } from '../sheet.js';

const px = (v) => parseFloat(v) || 0;
const say = (n) => `${Math.round(n)} px`;
export const ACTS = 'a[href], button, input:not([type="hidden"]), select, textarea, summary, [role="button"], [role="link"], [role="checkbox"], [role="tab"], [tabindex]:not([tabindex="-1"])';

/** A question whose answer is folded away: only its summary is there to be seen. */
const shut = (el) => el.localName === 'details' && !el.hasAttribute('open');

/** The elements that are drawn, each with its box, its style and what cuts it off. */
export function survey(doc, win) {
    const all = [], of = new Map(), root = doc.documentElement;
    const walk = (el, up) => {
        const s = win.getComputedStyle(el);
        if (s.display === 'none') return;
        const r = el.getBoundingClientRect(), it = { el, s, r, up, out: up?.out || false, clip: up?.clip || null, fixed: up?.fixed || s.position === 'fixed' || s.position === 'sticky',
            // What scrolling never brings: `fixed`, and `sticky` that stops with its lower edge still below the window's.
            held: up?.held || s.position === 'fixed' || (s.position === 'sticky' && !((parseFloat(s.top) || 0) + r.height <= innerHeight + 1)) };
        if (s.position === 'fixed') it.clip = null;
        // For screen readers only, or a link that waits over the edge until it has the focus.
        if ((r.width <= 1.5 && r.height <= 1.5 && s.overflow !== 'visible') || (/absolute|fixed/.test(s.position) && r.width > 0 && (r.bottom <= 0 || r.right <= 0))) it.out = true;
        if (s.visibility !== 'hidden' && s.display !== 'contents') { all.push(it); of.set(el, it); } else of.set(el, it);
        const x = s.overflowX, y = s.overflowY;
        if (el !== root && el.localName !== 'body' && (x !== 'visible' || y !== 'visible')) it.inner = { el, r, x: x !== 'visible' && x, y: y !== 'visible' && y, up: it.clip };
        if (el.localName === 'svg' || s.contentVisibility === 'hidden') return;
        const shown = shut(el) ? [...el.children].filter((c) => c.localName === 'summary').slice(0, 1) : el.children;
        for (const c of shown) if (!/^(script|style|template|noscript|option|head)$/.test(c.localName)) walk(c, { ...it, clip: it.inner || it.clip });
    };
    walk(root, null);
    // walk() hands copies down; what is up from an element is found by the element.
    for (const it of all) it.up = of.get(it.el.parentElement) || null;
    return { all, of };
}

export const inline = (s) => /^inline$|^ruby/.test(s.display) || s.display === 'contents';
function blockOf(it, of) {
    let at = it;
    while (at.up && inline(at.s)) at = at.up;
    return at;
}

/** Every line of text: its box, whose it is, and how far something cuts it off. */
export function linesOf(v) {
    const out = [], range = v.doc.createRange();
    for (const it of v.all) {
        if (it.out || it.s.visibility === 'hidden' || it.el.localName === 'svg' || shut(it.el)) continue;
        for (const n of it.el.childNodes) {
            if (n.nodeType !== 3 || !n.data.trim()) continue;
            range.selectNodeContents(n);
            for (const r of range.getClientRects()) if (r.width > 1 && r.height > 1) out.push({ it, r, block: blockOf(it, v.of), text: n.data });
        }
    }
    return out;
}

/** What makes the page wider than its window. */
function sideways(v) {
    const root = v.doc.documentElement, wide = Math.max(root.scrollWidth, v.doc.body.scrollWidth) - v.width, held = (it) => { for (let c = it.clip; c; c = c.up) if (c.x && c.r.right <= v.width + 1) return true; return false; };
    const past = v.all.filter((it) => !it.out && it.el !== root && it.el !== v.doc.body && it.r.width > 0 && Math.max(it.r.right - v.width, -it.r.left) > 1 && !held(it));
    // The innermost ones are the cause; what they are in is only stretched, or stuck out of.
    const causes = past.filter((it) => !past.some((o) => o !== it && it.el.contains(o.el)));
    for (const it of causes.slice(0, 5)) {
        const by = Math.max(it.r.right - v.width, -it.r.left);
        v.say('sideways', wide > 1 ? 'error' : 'warning', it.el, `goes ${say(by)} over the ${it.r.right > v.width + 1 ? 'right' : 'left'} edge${wide > 1 ? `, so the whole page scrolls sideways` : ' and is cut off there'}`);
    }
    if (wide > 1 && !causes.length) v.say('sideways', 'error', root, `is ${say(wide)} wider than the window, by something that has no box of its own`);
}

/** Text that is cut off, goes out of its box, or lies over other text. */
function lines(v) {
    const list = linesOf(v), once = new Set(), first = (kind, ...els) => { const k = els.map((e) => v.number(e)).join(); if (once.has(kind + k)) return false; once.add(kind + k); return true; }, seen = [];
    for (const l of list) {
        const { r, it, block } = l;
        let gone = false;
        for (let c = l.it.inner && !inline(l.it.s) ? l.it.inner : l.it.clip; c; c = c.up) {
            const x = Math.max(r.right - c.r.right, c.r.left - r.left), y = Math.max(r.bottom - r.height * 0.2 - c.r.bottom, c.r.top - r.top - r.height * 0.2);
            if ((c.x && x > 2) || (c.y && y > 2)) {
                if (r.right <= c.r.left || r.left >= c.r.right || r.bottom <= c.r.top || r.top >= c.r.bottom) gone = true;
                const scrolls = (c.x && x > 2 && /auto|scroll/.test(c.x)) || (c.y && y > 2 && /auto|scroll/.test(c.y));
                if (!scrolls && first('cut', block.el)) v.say('cut', 'error', block.el, `is cut off: ${say(Math.max(c.x ? x : 0, c.y ? y : 0))} of its text cannot be seen`);
                if (scrolls) l.scrolled = true;
                break;
            }
        }
        if (gone || it.fixed) continue;
        seen.push(l);
        const b = block.r, side = Math.max(r.right - b.right, b.left - r.left), down = r.bottom - r.height * 0.2 - b.bottom;
        if (!l.scrolled && b.width > 0 && (side > 2 || (down > 2 && b.height > 0)) && first('spill', block.el)) v.say('spill', 'warning', block.el, `does not hold its text, which goes ${say(Math.max(side, down))} out of it`);
    }
    // Lines are taken without the empty room over and under the letters, which may well overlap.
    const cores = seen.map((l) => ({ ...l, top: l.r.top + l.r.height * 0.22, bottom: l.r.bottom - l.r.height * 0.22 })).sort((a, b) => a.top - b.top);
    for (let i = 0; i < cores.length; i++) {
        const a = cores[i];
        for (let j = i + 1; j < cores.length && cores[j].top < a.bottom; j++) {
            const b = cores[j];
            if (a.block === b.block) continue;
            const x = Math.min(a.r.right, b.r.right) - Math.max(a.r.left, b.r.left), y = Math.min(a.bottom, b.bottom) - b.top;
            if (x > 4 && y > 2 && first('over', a.block.el, b.block.el)) v.say('over', 'error', b.block.el, `lies over ${v.place(a.block.el)}, by ${Math.round(x)} by ${say(y)}`);
        }
    }
    return list;
}

/** Things to press that are smaller than 24 px, but for links within a sentence and those with room about them (WCAG 2.5.8). */
export function targets(v) {
    const list = [];
    for (const el of v.doc.querySelectorAll(ACTS)) {
        const it = v.of.get(el);
        if (!it || it.out || !(it.r.width > 0) || /^(pre|div|section)$/.test(el.localName) || el.disabled) continue;
        let { left, top, right, bottom } = it.r;
        const label = /^(checkbox|radio)$/.test(el.getAttribute('type')) && (el.closest('label') || [...v.doc.querySelectorAll('label')].find((l) => el.id && l.getAttribute('for') === el.id));
        if (label) { const r = label.getBoundingClientRect(); left = Math.min(left, r.left); top = Math.min(top, r.top); right = Math.max(right, r.right); bottom = Math.max(bottom, r.bottom); }
        // A link's box is that of its line; a child in it may be the larger one to press.
        for (const c of el.children) { const r = c.getBoundingClientRect(); if (r.width > 0) { left = Math.min(left, r.left); top = Math.min(top, r.top); right = Math.max(right, r.right); bottom = Math.max(bottom, r.bottom); } }
        list.push({ el, it, left, top, right, bottom, w: right - left, h: bottom - top });
    }
    for (const t of list) {
        if (t.w >= 23.5 && t.h >= 23.5) continue;
        if (inline(t.it.s)) {
            const block = blockOf(t.it, v.of).el, rest = block.textContent.replace(/\s+/g, '').length - t.el.textContent.replace(/\s+/g, '').length;
            if (rest > 3 && block.querySelectorAll('a').length * 4 < block.textContent.split(/\s+/).length + 4) continue;
        }
        const x = (t.left + t.right) / 2, y = (t.top + t.bottom) / 2;
        const near = list.find((o) => {
            if (o === t || o.el.contains(t.el) || t.el.contains(o.el)) return false;
            const dx = Math.max(o.left - x, 0, x - o.right), dy = Math.max(o.top - y, 0, y - o.bottom);
            if (Math.hypot(dx, dy) < 12) return true;
            return (o.w < 24 || o.h < 24) && Math.hypot((o.left + o.right) / 2 - x, (o.top + o.bottom) / 2 - y) < 24;
        });
        if (near) v.say('target', 'warning', t.el, `is ${Math.round(t.w)} by ${say(t.h)} to press, less than 24, with ${v.place(near.el)} close by`);
    }
}

/** The colour behind an element, or null where a picture or a gradient is behind it. */
function groundOf(v, it) {
    const layers = [];
    for (let at = it; at; at = at.up) {
        const c = parseColor(at.s.backgroundColor);
        if (at.s.backgroundImage && at.s.backgroundImage !== 'none') return null;
        if (c && c[3] > 0) { layers.push(c); if (c[3] >= 0.999) break; }
    }
    let under = layers.at(-1)?.[3] >= 0.999 ? layers.pop() : parseColor(v.dark && /dark/.test(v.win.getComputedStyle(v.doc.documentElement).colorScheme || '') ? '#121212' : '#ffffff');
    while (layers.length) under = over(layers.pop(), under);
    return under;
}

/**
 * Text over a picture, by its pixels: letters and their soft edges take less than
 * half of a line's box, so what the ink has against the pixel at 55 % of them,
 * the clearest first, is what it has against the hardest part of the ground.
 */
function onPicture(v, line, ink) {
    const p = v.pixels, k = p.width / v.width, out = [], [x0, x1] = [line.r.left, line.r.right].map((x) => Math.round(Math.min(v.width, Math.max(0, x)) * k)), [y0, y1] = [line.r.top, line.r.bottom].map((y) => Math.round(Math.max(0, y) * k));
    const step = Math.max(1, Math.floor(Math.sqrt((x1 - x0) * (y1 - y0) / 4000)));
    for (let y = y0; y < Math.min(y1, p.height); y += step) for (let x = x0; x < Math.min(x1, p.width); x += step) { const i = (y * p.width + x) * 4; out.push(contrast(ink, [p.data[i] / 255, p.data[i + 1] / 255, p.data[i + 2] / 255, 1])); }
    return out.length ? out.sort((a, b) => b - a)[Math.floor(out.length * 0.55)] : 21;
}

export function colours(v, list) {
    const pictures = v.all.filter((it) => /^(img|video|canvas)$/.test(it.el.localName) && !it.out), done = new Set();
    for (const l of list) {
        const { it } = l, { s, el } = it;
        if (done.has(el) || el.closest('[aria-disabled="true"], :disabled')) continue;
        done.add(el);
        let ink = parseColor(s.color), faded = 1;
        if (!ink) continue;
        for (let at = it; at; at = at.up) faded *= at.s.opacity === '' ? 1 : Number(at.s.opacity ?? 1);
        if (faded === 0 || ink[3] === 0) continue;
        ink = [ink[0], ink[1], ink[2], ink[3] * faded];
        const size = px(s.fontSize), large = size >= 24 || (size >= 18.6 && Number(s.fontWeight) >= 700), need = large ? 3 : 4.5;
        const behind = pictures.some((p) => !p.el.contains(el) && Math.min(p.r.right, l.r.right) - Math.max(p.r.left, l.r.left) > l.r.width / 2 && Math.min(p.r.bottom, l.r.bottom) - Math.max(p.r.top, l.r.top) > l.r.height / 2);
        const ground = behind ? null : groundOf(v, it);
        if (!ground) {
            if (!v.pixels) continue;
            const c = onPicture(v, l, ink);
            if (c < need) v.say('contrast', c < need * 0.7 ? 'error' : 'warning', el, `stands on a picture and has ${c.toFixed(1)} to 1 against part of it, where ${need} is needed`);
            continue;
        }
        const seen = over(ink, ground), c = contrast(seen, ground);
        if (c >= need - 0.005) continue;
        const better = nearest(seen, ground, need + 0.05);
        v.say('contrast', c < need * 0.7 ? 'error' : 'warning', el, `has too little contrast: ${hexOf(seen)} on ${hexOf(ground)} is ${c.toFixed(2)} to 1, and ${need} is needed${better ? `; ${better} would do` : ''}`, { key: `${hexOf(seen)} on ${hexOf(ground)}`, better });
    }
    // The edge of a field is how it is seen to be one (WCAG 1.4.11).
    for (const el of v.doc.querySelectorAll('input:not([type="hidden"]):not([type="checkbox"]):not([type="radio"]):not([type="submit"]):not([type="range"]), select, textarea')) {
        const it = v.of.get(el);
        if (!it || it.out || !(it.r.width > 0)) continue;
        // One that is not seen takes the keys for something that is drawn, as an editor on a canvas does.
        let faded = 1;
        for (let at = it; at; at = at.up) faded *= at.s.opacity === '' ? 1 : Number(at.s.opacity ?? 1);
        if (faded < 0.1) continue;
        const outside = it.up && groundOf(v, it.up), fill = groundOf(v, it), edge = px(it.s.borderBottomWidth) > 0 && it.s.borderBottomStyle !== 'none' && parseColor(it.s.borderBottomColor);
        if (!outside || !fill) continue;
        const c = Math.max(contrast(fill, outside), edge ? contrast(over(edge, outside), outside) : 1);
        if (c < 2.995) v.say('contrast', 'warning', el, `can hardly be seen to be a field: its edge has ${c.toFixed(2)} to 1 against what is round it, and 3 is needed`);
    }
}

/** Lines longer than are well read, and letters smaller. */
function reading(v, list) {
    const blocks = new Map();
    for (const l of list) { if (!blocks.has(l.block)) blocks.set(l.block, new Set()); blocks.get(l.block).add(Math.round(l.r.top / 4)); }
    for (const [b, tops] of blocks) {
        const text = b.el.textContent.replace(/\s+/g, ' ').trim(), size = px(b.s.fontSize);
        if (tops.size >= 3 && !b.el.closest('pre')) {
            const each = text.length / (tops.size - 0.4);
            if (each > 88) v.say('long', 'warning', b.el, `has about ${Math.round(each)} letters a line; past 80 the eye loses the next one. A max-width of 60ch would do`);
        }
        if (size < 12 && text.length > 1) v.say('small', 'warning', b.el, `is written in ${Math.round(size * 10) / 10} px, which few can read`);
    }
}

/** Spaces that are none of the design's. */
function spacing(v) {
    const scale = v.spaces, on = (n) => n < 3 || (scale ? scale.some((s) => Math.abs(s - n) < 0.7) : Math.abs(n / 4 - Math.round(n / 4)) < 0.18), PLACES = [['marginTop', 'margin over it'], ['marginBottom', 'margin under it'], ['paddingTop', 'padding at the top'], ['paddingBottom', 'padding at the bottom'], ['paddingLeft', 'padding at the left'], ['rowGap', 'gap']];
    for (const it of v.all) {
        if (it.out || inline(it.s) || /^(html|body|svg|input|select|textarea|option|br|hr|sup|sub)$/.test(it.el.localName)) continue;
        for (const [key, where] of PLACES) {
            const n = Math.abs(px(it.s[key]));
            if (!on(n)) { v.say('spacing', 'note', it.el, `has ${Math.round(n * 10) / 10} px as ${where}, which is no step of the scale${scale ? ` (${scale.join(' ')})` : ' of 4 px'}`, { key: `${where} ${Math.round(n)}` }); break; }
        }
    }
}

/** One card left alone under a full row. */
function orphans(v) {
    for (const it of v.all) {
        if (!/grid|flex/.test(it.s.display) || it.out || (/flex/.test(it.s.display) && !/^wrap/.test(it.s.flexWrap))) continue;
        const kids = [...it.el.children].map((c) => v.of.get(c)).filter((k) => k && !k.out && k.r.height > 60 && k.r.width > 0 && !/absolute|fixed/.test(k.s.position));
        if (kids.length < 3 || new Set(kids.map((k) => k.el.localName)).size > 1) continue;
        const rows = [];
        for (const k of kids) { const row = rows.at(-1); if (row && Math.abs(row[0].r.top - k.r.top) < 5) row.push(k); else rows.push([k]); }
        const last = rows.at(-1);
        if (rows.length < 2 || rows[0].length < 2 || last.length > 1 || last[0].r.width > it.r.width * 0.7) continue;
        v.say('orphan', rows[0].length > 2 ? 'warning' : 'note', last[0].el, `is left alone in the last row, under rows of ${rows[0].length}`);
    }
}

/** Where the keyboard goes otherwise than the eye. */
function order(v) {
    for (const it of v.all) {
        if (!/grid|flex/.test(it.s.display) || it.out) continue;
        const kids = [...it.el.children].map((c) => v.of.get(c)).filter((k) => k && !k.out && k.r.width > 0 && !/absolute|fixed|sticky/.test(k.s.position) && (k.el.matches(ACTS) || k.el.querySelector(ACTS)));
        for (let i = 1; i < kids.length; i++) {
            const a = kids[i - 1].r, b = kids[i].r, level = Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > Math.min(a.height, b.height) / 2, back = v.rtl ? b.left >= a.right - 1 : b.right <= a.left + 1;
            if (b.bottom <= a.top + 1 || (level && back)) { v.say('order', 'warning', kids[i].el, `comes before ${v.place(kids[i - 1].el)} to the eye and after it to the keyboard`); break; }
        }
    }
}

/** Whether what has the focus can be seen to: by the sheet's own rules, since a frame out of sight has no keyboard. */
function focus(v) {
    const rules = v.rules.filter((r) => /:focus/.test(r.selector) || /outline/.test(r.body)), done = new Set();
    const value = (el, text) => text.replace(/var\(\s*(--[\w-]+)\s*(?:,\s*([^()]*))?\)/g, (_, name, other) => v.win.getComputedStyle(el).getPropertyValue(name).trim() || other || '');
    for (const el of v.doc.querySelectorAll(ACTS)) {
        const it = v.of.get(el);
        if (!it || !(it.r.width > 0)) continue;
        const kind = v.kind(el);
        if (done.has(kind)) continue;
        done.add(kind);
        let outline = null, otherwise = false, last = null;
        for (const r of rules) {
            const at = r.parts.filter((p) => { const states = p.match(/:focus(?:-visible|-within)?/g); if (states?.includes(':focus-within') && states.length === 1) return false; try { return el.matches(atRest(p.replace(/:not\(:focus(-visible)?\)/g, ''))) && !/:not\(:focus-visible\)/.test(p); } catch { return false; } });
            if (!at.length) continue;
            for (const [p, raw] of declarations(r.body)) {
                const d = value(el, raw);
                if (p === 'outline' || p === 'outline-style' || p === 'outline-width') { outline = !/^(none|0(px)?)\b|\bnone\b/.test(d); last = d; } else if (p === 'outline-color' && outline) last = d;
                else if (at.some((s) => /:focus/.test(s)) && /^(box-shadow|border(-color|-bottom.*)?|background(-color)?|text-decoration.*)$/.test(p) && !/^none/.test(d)) otherwise = true;
            }
        }
        if (outline === false && !otherwise) v.say('focus', 'error', el, 'does not show that it has the focus: its outline is taken away and nothing is put in its place');
        else if (outline && last) {
            const c = last.split(/\s+(?![^(]*\))/).map(parseColor).find(Boolean), g = it.up && !it.out && groundOf(v, it.up);
            if (c && g && contrast(over(c, g), g) < 2.995) v.say('focus', 'warning', el, `shows the focus by an outline that has ${contrast(over(c, g), g).toFixed(2)} to 1 against the ground, and 3 is needed`);
        }
    }
}

/** Everything of one view. `v.whole` is set where shape is to be looked at too, and not only colours. */
export function look(v) {
    Object.assign(v, survey(v.doc, v.win));
    const list = v.whole ? null : linesOf(v);
    if (v.whole) {
        sideways(v);
        const found = lines(v);
        targets(v);
        reading(v, found);
        spacing(v);
        orphans(v);
        order(v);
        colours(v, found);
    } else colours(v, list);
    if (v.first) focus(v);
}

/** Whether a view has text that only its pixels can tell the ground of. */
export function needsPixels(doc, win) {
    const pictures = [...doc.querySelectorAll('img, video, canvas')].map((el) => el.getBoundingClientRect()).filter((r) => r.width > 0);
    return [...doc.body.querySelectorAll('*')].some((el) => {
        if (![...el.childNodes].some((n) => n.nodeType === 3 && n.data.trim()) || el.closest('svg, script, style, noscript, details:not([open]) > :not(summary)')) return false;
        const r = el.getBoundingClientRect();
        if (!(r.width > 0)) return false;
        if (pictures.some((p) => Math.min(p.right, r.right) - Math.max(p.left, r.left) > r.width / 2 && Math.min(p.bottom, r.bottom) - Math.max(p.top, r.top) > r.height / 2)) return true;
        for (let at = el; at; at = at.parentElement) {
            const s = win.getComputedStyle(at);
            if (s.backgroundImage && s.backgroundImage !== 'none') return true;
            if ((parseColor(s.backgroundColor)?.[3] ?? 0) >= 0.999) return false;
        }
        return false;
    });
}
