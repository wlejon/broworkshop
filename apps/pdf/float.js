// float.js — the one thing that comes up beside what it is for.

import { h } from '/lib/kit/dom.js';

let open = null;   // { el, onClose }

/** Close what is up. `quiet`: without what its closing does. */
export function closeFloat(quiet = false) {
    const was = open;
    if (!was) return;
    open = null;
    was.el.remove();
    if (!quiet) was.onClose?.();
}

/** Put up `children` under `box` (window coordinates), or over it where there is no room. */
export function openFloat(box, children, { onClose, label } = {}) {
    closeFloat();
    const el = h('div.float', { role: 'dialog', 'aria-label': label }, children);
    document.body.append(el);
    const { width, height } = el.getBoundingClientRect();
    const left = Math.min(Math.max(8, box.left), window.innerWidth - width - 8);
    const below = box.bottom + 6, top = below + height > window.innerHeight - 8 ? box.top - height - 6 : below;
    el.style.left = `${left}px`;
    el.style.top = `${Math.max(8, Math.min(top, window.innerHeight - height - 8))}px`;
    open = { el, onClose };
    (el.querySelector('textarea, input') || el.querySelector('[autofocus]'))?.focus();
    return el;
}

/** Have `el`, already in its place, be what is up. */
export function holdFloat(el, onClose) {
    closeFloat();
    open = { el, onClose };
    el.focus();
}

window.addEventListener('mousedown', (e) => { if (open && !open.el.contains(e.target)) closeFloat(); }, true);
window.addEventListener('keydown', (e) => {
    if (e.key !== 'Escape' || !open) return;
    e.preventDefault();
    e.stopPropagation();
    closeFloat();   // (What was written is kept: undo takes it away.)
}, true);
