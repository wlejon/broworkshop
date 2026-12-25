// palette.js — the box that finds a command or asks for a line of text; and menus.

import { asButton, clear, h } from '/lib/kit/dom.js';

let open = null;

/** Choose from [{ label, detail }] by typing: resolves to one, to { text } with `free`, or to null. */
export function pick(hint, items, { value = '', free = false } = {}) {
    if (open) open(null);
    return new Promise((resolve) => {
        const field = h('input', { placeholder: hint, value, 'aria-label': hint }), list = h('div.list', { role: 'listbox', 'aria-label': hint }), box = h('div#palette.popup', null, field, list), back = document.activeElement;
        let shown = [], on = 0;
        const end = (item) => {
            if (open !== end) return;
            open = null;
            box.remove();
            if (back && back.focus) back.focus();
            resolve(item);
        };
        open = end;
        const mark = (i) => {
            if (!shown.length) return;
            on = (i + shown.length) % shown.length;
            [...list.children].forEach((r, k) => { r.classList.toggle('on', k === on); r.setAttribute('aria-selected', String(k === on)); });
            list.children[on].scrollIntoView({ block: 'nearest' });
        };
        const find = () => {
            const words = field.value.toLowerCase().split(/\s+/).filter(Boolean);
            shown = items.filter((i) => words.every((w) => i.label.toLowerCase().includes(w)));
            clear(list).append(...shown.map((i) => h('div.row', { role: 'option', onmousedown: (e) => { e.preventDefault(); end(i); } }, h('span.name', null, i.label), h('span.more', null, i.detail || ''))));
            mark(0);
        };
        field.addEventListener('input', find);
        field.addEventListener('keydown', (e) => {
            e.stopPropagation();
            if (e.key === 'ArrowDown') mark(on + 1);
            else if (e.key === 'ArrowUp') mark(on - 1);
            else if (e.key === 'Enter') end(free ? { text: field.value } : shown[on] || null);
            else if (e.key === 'Escape') end(null);
            else return;
            e.preventDefault();
        });
        field.addEventListener('blur', () => end(null));
        document.body.append(box);
        field.focus();
        field.select();
        find();
    });
}

/** Ask for a line of text; null when given up. */
export async function ask(hint, value = '') {
    const r = await pick(hint, [], { value, free: true });
    return r ? r.text.trim() : null;
}

/** A menu at a point, or with its foot there: [name, fn, key] entries, null for a line between. */
export function menu(x, y, entries, above = false) {
    const old = document.getElementById('menu');
    if (old) old.remove();
    const box = h('div#menu.popup', { role: 'menu' }), back = document.activeElement;
    const away = (e) => {
        if (e && e.type === 'keydown') {
            const step = { ArrowDown: 1, ArrowUp: -1 }[e.key], rows = [...box.querySelectorAll('.row')];
            if (step) { e.preventDefault(); e.stopPropagation(); rows[(rows.indexOf(document.activeElement) + step + rows.length) % rows.length].focus(); }
            if (e.key !== 'Escape') return;
            e.stopPropagation();
        } else if (e && box.contains(e.target)) return;
        if (back && back.focus && box.contains(document.activeElement)) back.focus();
        box.remove();
        document.removeEventListener('mousedown', away, true);
        document.removeEventListener('keydown', away, true);
    };
    for (const e of entries) box.append(e ? asButton(h('div.row', { onclick: () => { away(); e[1](); } }, h('span.name', null, e[0]), h('span.more', null, e[2] || '')), { role: 'menuitem' }) : h('hr'));
    document.body.append(box);
    box.querySelector('.row')?.focus();
    box.style.left = Math.max(0, Math.min(x, innerWidth - box.offsetWidth - 4)) + 'px';
    box.style.top = Math.max(0, Math.min(above ? y - box.offsetHeight - 4 : y, innerHeight - box.offsetHeight - 4)) + 'px';
    document.addEventListener('mousedown', away, true);
    document.addEventListener('keydown', away, true);
}
