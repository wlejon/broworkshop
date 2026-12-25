// palette.js — the box at the top that finds a file, a command or a name, and asks
// for a line of text; and small menus.

import { clear, h, rowKeys } from '/lib/kit/dom.js';

const ROWS = 60;

export class Palette {
    constructor(host) {
        this.host = host;
        this.close = null;
    }

    /**
     * Choose from what `find(text)` gives, a list of { label, detail, key, html }
     * or a promise of it: resolves to the one chosen, or null. `seen(item)` hears
     * which is under the bar.
     */
    pick(hint, find, { value = '', seen = null, free = false } = {}) {
        if (this.close) this.close(null);
        return new Promise((resolve) => {
            const field = h('input', { placeholder: hint, value, 'aria-label': hint }), list = h('div.list', { role: 'listbox' }), box = h('div#palette', null, free && h('label.asks', null, hint), field, list);
            let items = [], on = 0, asked = 0, done = false;
            const back = document.activeElement;
            const end = (item) => {
                if (done) return;
                done = true;
                this.close = null;
                box.remove();
                if (back && back.focus) back.focus();
                resolve(item);
            };
            this.close = end;
            const mark = (i) => {
                if (!items.length) return;
                on = (i + items.length) % items.length;
                [...list.children].forEach((r, k) => r.classList.toggle('on', k === on));
                if (list.children[on]) list.children[on].scrollIntoView({ block: 'nearest' });
                if (seen) seen(items[on]);
            };
            const search = async () => {
                const mine = ++asked, got = await find(field.value);
                if (mine !== asked || done) return;
                items = got.slice(0, ROWS);
                clear(list);
                list.append(...items.map((item, i) => {
                    const name = h('span.name', item.html ? null : { text: item.label });
                    if (item.html) name.innerHTML = item.html;
                    return h('div.row', { role: 'option', onmousedown: (e) => { e.preventDefault(); end(items[i]); } }, name, h('span.more', null, item.detail || ''), item.key ? h('span.key', null, item.key) : null);
                }));
                on = 0;
                if (list.children[0]) list.children[0].classList.add('on');
            };
            field.addEventListener('input', search);
            field.addEventListener('keydown', (e) => {
                if (e.key === 'ArrowDown') mark(on + 1);
                else if (e.key === 'ArrowUp') mark(on - 1);
                else if (e.key === 'Enter') end(items[on] || (free ? { text: field.value } : null));
                else if (e.key === 'Escape') end(null);
                else return;
                e.preventDefault();
                e.stopPropagation();
            });
            field.addEventListener('blur', () => end(null));
            this.host.append(box);
            field.focus();
            field.select();
            search();
        });
    }

    /** Ask for a line of text; null when given up. */
    async ask(hint, value = '') {
        const r = await this.pick(hint, () => [], { value, free: true });
        return r ? r.text.trim() : null;
    }
}

/** A menu at a point: [name, fn] entries, null for a line between. */
export function menu(x, y, entries) {
    const old = document.getElementById('menu');
    if (old) old.remove();
    const box = h('div#menu', { role: 'menu' }), back = document.activeElement;
    const close = (e) => {
        if (e && box.contains(e.target)) return;
        box.remove();
        if (!e && back && back.focus) back.focus();
        document.removeEventListener('mousedown', close, true);
        document.removeEventListener('keydown', escape, true);
    };
    const escape = (e) => { if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); close(); } };
    for (const e of entries) {
        box.append(e ? h('div.row', { role: 'menuitem', onclick: () => { close(); e[1](); } }, h('span.name', null, e[0]), h('span.more'), e[2] ? h('span.info', null, e[2]) : null) : h('hr'));
    }
    document.body.append(box);
    box.style.left = Math.max(0, Math.min(x, innerWidth - box.offsetWidth - 4)) + 'px';
    box.style.top = Math.max(0, Math.min(y, innerHeight - box.offsetHeight - 4)) + 'px';
    document.addEventListener('mousedown', close, true);
    document.addEventListener('keydown', escape, true);
    rowKeys(box, '.row', { role: 'menuitem' });
    const first = box.querySelector('.row');
    if (first) first.focus();
}
