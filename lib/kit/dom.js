// lib/kit/dom.js — tiny DOM helpers: query, build, format.
//
//   import { $, $$, h, clear } from "/lib/kit/dom.js";
//   const row = h('div.k-row', null,
//       h('button.primary', { onclick: go }, 'Run'),
//       h('span.dim#note', null, 'idle'));

import './keys.js';

/**
 * querySelector that throws when the selector matches nothing. An element
 * passes straight through, so kit widgets take "selector or element" via $.
 */
export function $(sel, root) {
    if (typeof sel !== 'string') return sel;
    const el = (root || document).querySelector(sel);
    if (!el) throw new Error('kit: no element matches ' + sel);
    return el;
}

/** querySelectorAll as an array. */
export function $$(sel, root) {
    return Array.from((root || document).querySelectorAll(sel));
}

/**
 * Build an element. `tag` may carry `.class` and `#id` suffixes
 * ('button.small.active', 'div#log'). `props`:
 *   class / className  string (added to the tag's classes)
 *   style              string or object
 *   dataset            object
 *   on<event>          function -> addEventListener(event)
 *   text               textContent
 *   anything else      property if the element has it, else attribute
 * Children: strings, numbers, nodes, arrays, null/false (skipped).
 */
export function h(tag, props, ...children) {
    const m = /^([a-z0-9-]*)((?:[.#][\w-]+)*)$/i.exec(tag);
    if (!m) throw new Error('kit: bad tag ' + tag);
    const el = document.createElement(m[1] || 'div');
    for (const part of m[2].match(/[.#][\w-]+/g) || []) {
        if (part[0] === '.') el.classList.add(part.slice(1));
        else el.id = part.slice(1);
    }
    if (props) {
        for (const k in props) {
            const v = props[k];
            if (v == null || v === false) continue;
            if (k === 'class' || k === 'className') {
                for (const c of String(v).split(/\s+/)) if (c) el.classList.add(c);
            } else if (k === 'style') {
                if (typeof v === 'string') el.setAttribute('style', v);
                else for (const s in v) el.style[s] = v[s];
            } else if (k === 'dataset') {
                for (const d in v) el.dataset[d] = v[d];
            } else if (k === 'text') {
                el.textContent = v;
            } else if (k.length > 2 && k.startsWith('on') && typeof v === 'function') {
                el.addEventListener(k.slice(2), v);
            } else if (k in el && k !== 'list' && k !== 'form') {
                el[k] = v;
            } else {
                el.setAttribute(k, v === true ? '' : String(v));
            }
        }
    }
    append(el, children);
    return el;
}

function append(el, kids) {
    for (const c of kids) {
        if (c == null || c === false) continue;
        if (Array.isArray(c)) append(el, c);
        else el.appendChild(typeof c === 'object' ? c : document.createTextNode(String(c)));
    }
}

/**
 * Makes something that is pressed with the mouse a button for the keyboard too: Tab
 * comes to it, Enter and Space click it. For rows and pictures that cannot be a
 * <button>. `role` is what it is called; a `name` is given where its text is none.
 */
export function asButton(el, { role = 'button', name = '' } = {}) {
    el.tabIndex = 0;
    if (!el.getAttribute('role')) el.setAttribute('role', role);
    if (name) el.setAttribute('aria-label', name);
    el.addEventListener('keydown', (e) => {
        if (e.target !== el || !presses(e)) return;
        e.preventDefault();
        e.stopPropagation();
        el.click();
    });
    return el;
}

// Enter or Space, on something that shows the focus: after a click of the mouse the
// keys stay the program's own, where Space may start and stop what plays.
// A menu that is open has them in any case.
const takesKeys = (e) => !e.ctrlKey && !e.altKey && !e.metaKey && (/^(menuitem|option)/.test(e.target.getAttribute('role') || '') || e.target.matches(':focus-visible'));
const presses = (e) => (e.key === 'Enter' || e.key === ' ') && takesKeys(e);

/**
 * The same for rows that come and go: whatever in `root` matches `sel`, now or later.
 * Tab comes to one of them, the up and down arrows (left and right too, where `across`)
 * go on to the next, Enter and Space click it, and rows that are drawn anew by that keep
 * the focus. Returns a function that ends it.
 */
export function rowKeys(root, sel, { role = 'button', across = false } = {}) {
    root = $(root);
    const STEP = { ArrowDown: 1, ArrowUp: -1, ...(across ? { ArrowRight: 1, ArrowLeft: -1 } : null) };
    let at = 0, held = false;
    const rows = () => $$(sel, root).filter((r) => !r.closest('[hidden]'));
    const come = (all, row) => { for (const r of all) { const n = r === row ? 0 : -1; if (r.tabIndex !== n || !r.hasAttribute('tabindex')) r.tabIndex = n; } };
    const dress = () => {
        const all = rows(), now = document.activeElement;
        if (!all.length) return;
        for (const r of all) if (!r.getAttribute('role')) r.setAttribute('role', role);
        const row = all.includes(now) ? now : all[Math.min(at, all.length - 1)];
        come(all, row);
        if (held && (!now || now === document.body)) row.focus();
    };
    const key = (e) => {
        const all = rows(), i = all.indexOf(e.target);
        if (i < 0) return;
        if (presses(e)) { at = i; held = true; e.target.click(); }
        else if (STEP[e.key] && takesKeys(e)) {
            const next = all[Math.max(0, Math.min(all.length - 1, i + STEP[e.key]))];
            come(all, next);
            next.focus();
            next.scrollIntoView({ block: 'nearest' });
        } else return;
        e.preventDefault();
        e.stopPropagation();
    };
    const focus = (e) => { const all = rows(), i = all.indexOf(e.target); if (i >= 0) { at = i; come(all, e.target); } };
    const loose = () => { held = false; };
    const watch = new MutationObserver(dress);
    watch.observe(root, { childList: true, subtree: true, attributes: true, attributeFilter: ['hidden'] });
    root.addEventListener('keydown', key);
    root.addEventListener('focusin', focus);
    window.addEventListener('mousedown', loose, true);
    dress();
    return () => { watch.disconnect(); root.removeEventListener('keydown', key); root.removeEventListener('focusin', focus); window.removeEventListener('mousedown', loose, true); };
}

/** Remove every child; returns the element. */
export function clear(el) {
    while (el.firstChild) el.removeChild(el.firstChild);
    return el;
}

/** Look up many ids at once: ids('status', 'go') -> { status, go }. Throws on a miss. */
export function ids(...names) {
    const out = {};
    for (const n of names) {
        const el = document.getElementById(n);
        if (!el) throw new Error('kit: no element #' + n);
        out[n.replace(/-(\w)/g, (_, c) => c.toUpperCase())] = el;
    }
    return out;
}

/**
 * Follow one mouse drag: call from a mousedown handler. Listens on window for
 * mousemove -> onMove(e) and the first mouseup -> onUp(e), then detaches, so
 * a widget never leaves window listeners behind. Returns a cancel function.
 */
export function trackDrag(onMove, onUp) {
    const move = (e) => { if (onMove) onMove(e); };
    const up = (e) => { stop(); if (onUp) onUp(e); };
    function stop() {
        window.removeEventListener('mousemove', move);
        window.removeEventListener('mouseup', up);
    }
    window.addEventListener('mousemove', move);
    window.addEventListener('mouseup', up);
    return stop;
}

// --- formatting ---------------------------------------------------------------

/** 1536 -> "1.5 KB". */
export function fmtBytes(n) {
    const u = ['B', 'KB', 'MB', 'GB', 'TB'];
    let i = 0;
    while (Math.abs(n) >= 1024 && i < u.length - 1) { n /= 1024; i++; }
    return (i ? n.toFixed(1) : String(n)) + ' ' + u[i];
}

/** Milliseconds -> "12.3 ms" / "4.20 s" / "2m 05s". */
export function fmtMs(ms) {
    if (ms < 1000) return ms.toFixed(ms < 10 ? 2 : 1) + ' ms';
    if (ms < 60000) return (ms / 1000).toFixed(2) + ' s';
    const s = Math.round(ms / 1000);
    return Math.floor(s / 60) + 'm ' + String(s % 60).padStart(2, '0') + 's';
}

/** A duration in seconds as "m:ss.s" (`digits` decimals, default 1). */
export function fmtClock(sec, digits) {
    const d = digits == null ? 1 : digits;
    const m = Math.floor(sec / 60), s = (sec % 60).toFixed(d);
    return m + ':' + s.padStart(d ? 3 + d : 2, '0');
}

/** Wall-clock "hh:mm:ss". */
export function clock(d) {
    d = d || new Date();
    const p = (n) => String(n).padStart(2, '0');
    return p(d.getHours()) + ':' + p(d.getMinutes()) + ':' + p(d.getSeconds());
}
