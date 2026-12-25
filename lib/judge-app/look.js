// look.js — what is to be seen of a running app at one size and in one state: text
// that is cut off, lost or covered, controls nobody can press, read or name, and
// a status that is not seen. The measuring is lib/site's; an app differs from a page in
// that it has one window, which mostly does not scroll, and things that lie over others.

import { ACTS, colours, inline, linesOf, needsPixels, survey, targets } from '/lib/site/judge/look.js';
import { nameOf } from '/lib/site/judge/place.js';
import { parseColor } from '/lib/site/color.js';

const px = (v) => parseFloat(v) || 0, say = (n) => `${Math.round(n)} px`, scrolls = (o) => /auto|scroll/.test(o);
export const FOCUS = 'a[href], button, input:not([type="hidden"]), select, textarea, summary, [tabindex], [contenteditable]:not([contenteditable="false"])';
const words = (s, n = 40) => { const t = s.replace(/\s+/g, ' ').trim(); return `\u201c${t.length > n ? `${t.slice(0, n - 1)}\u2026` : t}\u201d`; };

/** How much of an element is left after its own opacity and that of what it is in. */
function shown(it) { let o = 1; for (let at = it; at; at = at.up) o *= at.s.opacity === '' ? 1 : Number(at.s.opacity ?? 1); return o; }
export const seen = (it) => !!it && !it.out && it.s.visibility !== 'hidden' && it.r.width > 0 && it.r.height > 0 && shown(it) > 0.15;

/** A drawer that waits beside the window: it is put away, not lost. */
function putAway(v, it) {
    for (let at = it; at; at = at.up) if (/absolute|fixed/.test(at.s.position) && (at.r.right <= 0 || at.r.left >= v.width || at.r.bottom <= 0 || at.r.top >= v.height)) return true;
    return false;
}

/**
 * What becomes of a box on its way to the eye: `seen`, `rolled` (one scrolls to
 * it), `folded` (in something closed), `part` or `lost` (cut by `by`, an element or
 * null for the window).
 */
function fate(v, it, r, own) {
    const slack = r.height * 0.2;
    for (let c = own && it.inner && !inline(it.s) ? it.inner : it.clip; c; c = c.up) {
        const x = Math.max(r.right - c.r.right, c.r.left - r.left), y = Math.max(r.bottom - slack - c.r.bottom, c.r.top - r.top - slack), over = [c.x && x > 2, c.y && y > 2];
        if (!over[0] && !over[1]) continue;
        if ((over[0] && scrolls(c.x)) || (over[1] && scrolls(c.y))) return { how: 'rolled' };
        if (c.r.width < 8 || c.r.height < 8) return { how: 'folded' };
        const gone = r.right <= c.r.left || r.left >= c.r.right || r.bottom <= c.r.top || r.top >= c.r.bottom;
        return { how: gone ? 'lost' : 'part', by: c.el, px: Math.max(over[0] ? x : 0, over[1] ? y : 0) };
    }
    const right = r.right - v.width, down = r.bottom - slack - v.height, x = Math.max(right, -r.left), y = Math.max(down, -r.top - slack);
    if ((x <= 2 || (v.rolls.x && right > 2 && !it.fixed)) && (y <= 2 || (v.rolls.y && !it.fixed))) return { how: x > 2 || y > 2 ? 'rolled' : 'seen' };
    if (putAway(v, it)) return { how: 'folded' };
    return { how: r.left >= v.width || r.right <= 0 || r.top >= v.height || r.bottom <= 0 ? 'lost' : 'part', by: null, px: Math.max(x, y), edge: y > 2 && !(v.rolls.y && !it.fixed) ? (down > 2 ? 'lower' : 'upper') : right > 2 ? 'right' : 'left' };
}

/** Text that ends in dots is meant to; the whole of it has to be somewhere. */
const dotted = (s) => s.textOverflow === 'ellipsis' || (s.webkitLineClamp && !/^(none|unset|0?)$/.test(s.webkitLineClamp));

/** The nearest thing with a ground of its own that an element stands on, below `stop`, at a point. */
function solid(v, el, stop, x, y) {
    for (let at = el; at && at !== stop; at = at.parentElement) {
        const it = v.of.get(at);
        if (!it || x < it.r.left || x > it.r.right || y < it.r.top || y > it.r.bottom) continue;
        if ((parseColor(it.s.backgroundColor)?.[3] ?? 0) > 0.85 || (it.s.backgroundImage && it.s.backgroundImage !== 'none') || /^(canvas|img|video)$/.test(at.localName)) return at;
    }
    return null;
}
/** Whether something at a point lies over an element: what lies there, or null. */
function covers(v, el, x, y) {
    const top = v.doc.elementFromPoint(x, y);
    if (!top || el.contains(top) || top.contains(el)) return null;
    let stop = el;
    while (stop && !stop.contains(top)) stop = stop.parentElement;
    return solid(v, top, stop, x, y);
}

/** Looks at every line of text; gives those that are to be seen. */
function texts(v) {
    const list = [], lost = new Map(), edges = new Map(), once = new Set(), first = (k, el) => { const key = k + v.number(el); if (once.has(key)) return false; once.add(key); return true; };
    const add = (map, key, l, f) => { const at = map.get(key); if (at) { at.n++; at.px = Math.max(at.px, f.px); } else map.set(key, { n: 1, l, px: f.px }); };
    // By the element and not by its lines: an engine may give the lines of such a text only as far as the dots.
    const dots = (el, text) => { if (!el.closest('[title], [aria-label]') && first('dots', el)) v.say('cut', 'note', el, `ends in dots, and the whole of ${words(text)} is nowhere to be read: a title would do`); };
    for (const it of v.all) if (it.inner && dotted(it.s) && seen(it) && it.el.textContent.trim() && (it.el.scrollWidth > it.el.clientWidth + 1 || (it.s.textOverflow !== 'ellipsis' && it.el.scrollHeight > it.el.clientHeight + 1))) dots(it.el, it.el.textContent);
    for (const l of linesOf(v)) {
        if (!seen(l.it)) continue;
        const f = fate(v, l.it, l.r, true), el = l.block.el;
        if (f.how === 'folded' || f.how === 'rolled') { if (f.how === 'rolled' && l.r.top < v.height && l.r.bottom > 0) l.rolled = true; continue; }
        if (f.how === 'lost' || f.how === 'part') {
            if (!f.by) { add(edges, f.edge, l, f); if (f.how === 'lost') continue; } else if (dotted(v.win.getComputedStyle(f.by))) {
                if (!el.closest('[title], [aria-label]')) dots(f.by, l.text);
                if (f.how === 'lost') continue;
            } else if (f.how === 'lost') { add(lost, f.by, l, f); continue; } else if (first('cut', el)) v.say('cut', 'error', el, `is cut off: ${say(f.px)} of ${words(l.text)} cannot be seen`);
            l.cut = true;
        }
        list.push(l);
        const b = l.block.r, side = Math.max(l.r.right - b.right, b.left - l.r.left), down = l.r.bottom - l.r.height * 0.2 - b.bottom;
        if (!l.cut && !l.block.inner && b.width > 0 && b.height > 0 && (side > 2 || down > 3) && first('spill', el)) v.say('spill', 'warning', el, `does not hold its text: ${words(l.text)} goes ${say(Math.max(side, down))} out of it`);
    }
    for (const [by, { n, l }] of lost) v.say('cut', 'warning', by, `hides ${n} line${n > 1 ? 's' : ''} of its text, from ${words(l.text)} on, and does not scroll`);
    for (const [edge, { n, l, px: far }] of edges) v.say('cut', 'error', l.block.el, `${n > 1 ? `and ${n - 1} more line${n > 2 ? 's' : ''} of text go` : 'goes'} up to ${say(far)} past the window\u2019s ${edge} edge, where nothing scrolls`, { key: `window ${edge}` });

    // Lines are taken without the empty room over and under the letters, which may well overlap.
    const cores = list.map((l) => ({ ...l, top: l.r.top + l.r.height * 0.24, bottom: l.r.bottom - l.r.height * 0.24 })).sort((a, b) => a.top - b.top);
    for (let i = 0; i < cores.length; i++) for (let j = i + 1; j < cores.length && cores[j].top < cores[i].bottom; j++) {
        const a = cores[i], b = cores[j];
        if (a.block === b.block) continue;
        const left = Math.max(a.r.left, b.r.left), x = Math.min(a.r.right, b.r.right) - left, y = Math.min(a.bottom, b.bottom) - b.top;
        if (x <= 4 || y <= 2) continue;
        const cx = left + x / 2, cy = b.top + y / 2, A = a.it.el, B = b.it.el;
        let stop = A;
        while (stop && !stop.contains(B)) stop = stop.parentElement;
        const sa = solid(v, A, stop, cx, cy), sb = solid(v, B, stop, cx, cy);
        if (sa || sb) {
            // A thing with a ground hides what is under it, as it should; text over such a thing's own text is still a fault.
            const top = v.doc.elementFromPoint(cx, cy);
            if ((sa && sb) || !top || (sa || sb).contains(top) || !(sa ? B : A).contains(top)) continue;
        }
        if (first(`over${v.number(a.block.el)}`, b.block.el)) v.say('over', 'error', b.block.el, `lies over ${v.place(a.block.el)}, by ${Math.round(x)} by ${say(y)}`);
    }
    return list;
}

/** Controls: past the window's edge, covered, without a name, for the mouse only. */
function controls(v) {
    const edges = new Map();
    for (const el of v.doc.querySelectorAll(ACTS)) {
        const it = v.of.get(el);
        if (!seen(it) || el.closest('[aria-hidden="true"]')) continue;
        const f = fate(v, it, it.r, false), r = it.r;
        if (f.how === 'lost' || (f.how === 'part' && f.px > Math.min(r.width, r.height) / 2)) { const key = f.by ? 0 : f.edge, at = edges.get(key); if (at) at.n++; else edges.set(key, { n: 1, el, f }); continue; }
        if (f.how === 'seen' && it.s.pointerEvents !== 'none' && !el.disabled && !el.matches('input[type="file"], input[type="checkbox"], input[type="radio"]')) {
            const by = covers(v, el, (r.left + r.right) / 2, (r.top + r.bottom) / 2);
            if (by) v.say('over', 'error', el, `cannot be pressed in its middle: ${v.place(by)} lies over it`);
        }
        name(v, el);
    }
    for (const [edge, { n, el, f }] of edges) v.say('cut', 'error', el, `${n > 1 ? `and ${n - 1} more to press lie` : 'lies'} ${edge ? `past the window\u2019s ${edge} edge` : `outside ${v.place(f.by)}`}, where nothing scrolls`, { key: `press ${edge}` });
    for (const el of v.doc.querySelectorAll('[contenteditable]:not([contenteditable="false"])')) if (seen(v.of.get(el)) && !named(el)) v.say('label', 'warning', el, 'can be written in and has no name (aria-label)');
    for (const el of v.doc.querySelectorAll('canvas')) if (seen(v.of.get(el)) && v.of.get(el).r.width * v.of.get(el).r.height > 40000 && !named(el) && !el.closest('[aria-hidden="true"], [aria-label], [role]') && !el.textContent.trim()) v.say('label', 'note', el, 'is a drawing that says nothing to who does not see it: role="img" and an aria-label would');

    // What the pointer turns into a hand over, and the keyboard never comes to.
    for (const it of v.all) {
        const { el } = it;
        if (it.s.cursor !== 'pointer' || it.up?.s.cursor === 'pointer' || !seen(it) || el.localName === 'label' || el.matches(FOCUS) || el.closest(`${FOCUS}, label, [aria-hidden="true"], [role="menu"], [role="listbox"], .menu-item`) || el.querySelector(FOCUS)) continue;
        v.say('keys', 'warning', el, `${el.textContent.trim() ? `(${words(el.textContent, 30)}) ` : ''}can be pressed with the mouse and not come to with the keyboard: a <button> can be both`);
    }
}
const named = (el) => (el.getAttribute('aria-label') || el.getAttribute('title') || el.getAttribute('aria-labelledby') || '').trim();
function name(v, el) {
    const n = nameOf(el), field = /^(input|select|textarea)$/.test(el.localName);
    if (!n && field) v.say('label', el.getAttribute('placeholder') ? 'warning' : 'error', el, el.getAttribute('placeholder') ? `has only a placeholder (${words(el.getAttribute('placeholder'))}), which goes when one types` : `has no label, no title and no aria-label${el.id ? ` (#${el.id})` : ''}`);
    else if (!n) v.say('label', 'error', el, `has no name${el.id ? ` (#${el.id})` : ''}: neither text nor a title or an aria-label`);
    else if (!field && !/[\p{L}\p{N}]/u.test(n) && !named(el)) v.say('label', 'warning', el, `is called only ${words(n)}, which is a sign and not a name: a title would say what it does`);
}

/** Letters too small, and scrolling that holds one fast or shows next to nothing. */
function reading(v, list) {
    for (const { it, text } of list) { const n = px(it.s.fontSize); if (n < 10.95 && /[\p{L}\p{N}]{2}/u.test(text)) v.say('small', n < 9.5 ? 'warning' : 'note', it.el, `is written in ${Math.round(n * 10) / 10} px`); }
    const rolls = v.all.filter((it) => it.inner && scrolls(it.s.overflowY) && it.el.scrollHeight > it.el.clientHeight + 1 && seen(it) && it.el.localName !== 'textarea');
    for (const it of rolls) {
        const h = it.el.clientHeight, all = it.el.scrollHeight, outer = rolls.find((o) => o !== it && o.el.contains(it.el) && it.r.width > o.r.width * 0.85 && h > o.el.clientHeight * 0.85);
        if (outer) v.say('scroll', 'warning', it.el, `scrolls, and fills ${v.place(outer.el)}, which scrolls too: the wheel does not get past it`);
        else if (h < 48 && all > h * 2.5) v.say('scroll', 'warning', it.el, `shows ${say(h)} of ${say(all)} at a time`);
    }
    if (v.rolls.x && Math.max(v.doc.documentElement.scrollWidth, v.doc.body.scrollWidth) - v.width > 1) v.say('scroll', 'warning', v.doc.documentElement, `is ${say(Math.max(v.doc.documentElement.scrollWidth, v.doc.body.scrollWidth) - v.width)} wider than its window and scrolls sideways`);
}

/** A status is there to be seen when it says something, and to be heard. */
function status(v) {
    for (const el of v.doc.querySelectorAll('#status, .status, .toast, [role="status"], [role="alert"], [aria-live]')) {
        const text = el.textContent.trim(), it = v.of.get(el);
        if (!text || el.closest('[aria-hidden="true"]') || el.querySelector('#status, .status, [role="status"]')) continue;
        if (it?.out) continue;                                     // for a screen reader alone
        if (!seen(it)) { if (el.id === 'status' && !it?.up?.out) v.say('status', 'warning', el, `says ${words(text)} and is hidden`); continue; }
        const r = it.r, f = fate(v, it, r, false), x = Math.min(r.right, r.left + 12), y = (r.top + r.bottom) / 2;
        if (f.how === 'lost') v.say('status', 'error', el, `says ${words(text)} where nobody sees it`);
        else if (it.s.pointerEvents !== 'none' && f.how === 'seen') { const by = covers(v, el, x, y); if (by) v.say('status', 'warning', el, `says ${words(text)} under ${v.place(by)}`); }
        if (el.id === 'status' && !el.closest('[role="status"], [role="alert"], [aria-live], output')) v.say('status', 'note', el, 'changes without a screen reader saying so: role="status" would');
    }
}

/** What there is of the app now, measured. `say(fault, severity, el, what, { key })` takes what is found. */
export function measure(say_, scope = null) {
    const doc = document, win = window, numbers = new Map(), root = getComputedStyle(doc.documentElement), body = getComputedStyle(doc.body), rolls = (a) => !/hidden|clip/.test(root[a]) && !/hidden|clip/.test(body[a]);
    const v = { doc, win, width: innerWidth, height: innerHeight, rolls: { x: rolls('overflowX'), y: rolls('overflowY') }, dark: /dark/.test(root.colorScheme || ''), number: (el) => { if (!numbers.has(el)) numbers.set(el, numbers.size); return numbers.get(el); } };
    // Where something has come up over the app, only that is looked at.
    v.say = (fault, severity, el, what, more = {}) => { if (!scope || scope.contains(el)) say_(fault, severity, el, what, more); };
    return Object.assign(v, survey(doc, win));
}

/** Everything of one view. */
export function lookAt(v, place) {
    v.place = place;
    const list = texts(v);
    controls(v);
    targets(v);
    reading(v, list);
    status(v);
    v.pixels = needsPixels(v.doc, v.win) ? getPixels(0, 0, v.width, v.height) : null;
    colours(v, list);
    return list;
}

/** Only what longer words would break. */
export function lookAtText(v, place) { v.place = place; return texts(v); }
