// popup.js — small elements beside a place in the text: where they go, the card
// that hovering shows, and a field that asks for a line of text.

import { renderMarkdown } from '../markdown.js';

export function make(tag, className = '', text = '') {
    const el = document.createElement(tag);
    if (className) el.className = className;
    if (text) el.textContent = text;
    return el;
}

/** Put a popup under a place in the text, or above it where there is no room; `above` prefers that side. */
export function placeAt(ed, el, pos, { above = false } = {}) {
    const { view } = ed, r = view.rect(pos);
    if (!el.parentNode) view.overlay.append(el);
    const w = el.offsetWidth, h = el.offsetHeight;
    const under = r.y + r.height + 2, over = r.y - h - 2;
    const top = above ? (over >= 0 ? over : under) : (under + h <= view.height || over < 0 ? under : over);
    el.style.left = Math.max(4, Math.min(view.width - w - 8, r.x)) + 'px';
    el.style.top = Math.max(0, top) + 'px';
    return el;
}

/** What a server sends as documentation, as safe HTML: a string, { kind, value }, { language, value } or a list of them. */
export function docHtml(value) {
    if (!value) return '';
    if (Array.isArray(value)) return value.map(docHtml).filter(Boolean).join('<hr>');
    if (typeof value === 'string') return renderMarkdown(value);
    if (value.language) return renderMarkdown('```' + value.language + '\n' + value.value + '\n```');
    if (value.kind === 'plaintext') return `<p>${escape(value.value)}</p>`;
    return value.value ? renderMarkdown(value.value) : '';
}

export const escape = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

/** One card at a time: show(pos, html) and hide(). */
export class Card {
    constructor(ed, options = {}) {
        this.ed = ed;
        this.options = options;
        this.el = make('div', 'ce-popup ce-doc');
        this.el.setAttribute('role', 'tooltip');
        this.pos = -1;
        this.offs = [ed.on('scroll', () => this.hide()), ed.on('change', () => { if (!options.stay) this.hide(); }), ed.on('document', () => this.hide()), ed.on('blur', () => this.hide())];
    }

    show(pos, html) {
        if (!html) return this.hide();
        this.pos = pos;
        this.el.innerHTML = html;
        placeAt(this.ed, this.el, pos, this.options);
    }

    hide() {
        if (this.pos < 0) return;
        this.pos = -1;
        this.el.remove();
    }

    get open() { return this.pos >= 0; }
}

/** Choose from a list beside the caret: a promise of the index, -1 when given up. */
export function choose(ed, names, pos = ed.main.head) {
    return new Promise((resolve) => {
        const box = make('div', 'ce-popup ce-list');
        box.tabIndex = -1;
        box.setAttribute('role', 'menu');
        let on = 0, done = false;
        const rows = names.map((name, i) => {
            const row = make('div', 'ce-item', name);
            row.setAttribute('role', 'menuitem');
            row.addEventListener('mousedown', (e) => { e.preventDefault(); end(i); });
            box.append(row);
            return row;
        });
        const show = (i) => { rows[on].classList.remove('on'); on = i; rows[on].classList.add('on'); rows[on].scrollIntoView({ block: 'nearest' }); ed.announce(names[on]); };
        const end = (i) => {
            if (done) return;
            done = true;
            box.remove();
            ed.focus();
            resolve(i);
        };
        box.addEventListener('keydown', (e) => {
            const step = { ArrowDown: 1, ArrowUp: -1 }[e.key];
            if (step) show((on + step + rows.length) % rows.length);
            else if (e.key === 'Enter') end(on);
            else if (e.key === 'Escape') end(-1);
            else return;
            e.preventDefault();
            e.stopPropagation();
        });
        box.addEventListener('blur', () => end(-1));
        box.style.maxHeight = '300px';
        box.style.overflowY = 'auto';
        placeAt(ed, box, pos);
        show(0);
        box.focus();
    });
}

/** Ask for a line of text beside the caret (or at the top): a promise of it, null when given up. */
export function ask(ed, { value = '', hint = '', top = false, input: typed = null } = {}) {
    return new Promise((resolve) => {
        const box = make('div', 'ce-popup ce-ask'), field = make('input'), label = make('div', 'hint', hint);
        field.value = value;
        field.setAttribute('aria-label', hint);
        box.append(field, label);
        let done = false;
        const end = (result) => {
            if (done) return;
            done = true;
            box.remove();
            ed.focus();
            resolve(result);
        };
        field.addEventListener('keydown', (e) => {
            if (e.key !== 'Enter' && e.key !== 'Escape') return;
            e.preventDefault();
            e.stopPropagation();
            end(e.key === 'Enter' ? field.value : null);
        });
        field.addEventListener('input', () => { if (typed) typed(field.value, label); });
        field.addEventListener('blur', () => end(null));
        if (top) {
            ed.view.overlay.append(box);
            box.style.top = '4px';
            box.style.left = Math.max(4, (ed.view.width - 260) / 2) + 'px';
        } else placeAt(ed, box, ed.main.head);
        field.focus();
        field.select();
    });
}
