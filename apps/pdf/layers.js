// layers.js — what can be touched on a page: its form fields, what is written
// on it, and the place that was found.

import { asButton, h, trackDrag } from '/lib/kit/dom.js';
import { closeFloat, openFloat } from './float.js';

export const COLOURS = ['#ffe633', '#7fdc7a', '#7ec8ff', '#ff9ecb', '#d9201a', '#1a5fd9', '#1d1d1f'];
const MARKUP = ['highlight', 'underline', 'strikeout', 'squiggly'];
const NAMES = {
    highlight: 'Highlight', underline: 'Underline', strikeout: 'Struck out', squiggly: 'Underline', note: 'Note', text: 'Text', ink: 'Drawing',
    line: 'Line', polyline: 'Line', polygon: 'Shape', rectangle: 'Box', ellipse: 'Ellipse', stamp: 'Stamp',
};

export class Layers {
    constructor(app) {
        this.app = app;
        this.shown = new Map();   // page number -> { layer, scale }
        this.forget();
    }

    /** The document changed. */
    forget() { this.fields = null; }

    /** Lay out what is on a page over its element (called by the viewer as it draws one). */
    show(number, element, scale) {
        element.querySelector('.layer')?.remove();
        const layer = h('div.layer', { dataset: { page: number } });
        this.shown.set(number, { layer, scale });
        element.append(layer);
        const { doc } = this.app;
        if (!this.fields) this.fields = doc.fields.map((f, i) => ({ ...f, index: i }));
        for (const f of this.fields) if (f.page === number) this.field(layer, f, scale);
        for (const a of doc.page(number).annotations()) if (NAMES[a.type] && !a.hidden) this.mark(layer, number, a, scale);
        this.hit();
    }

    at(layer, kind, b, scale) {
        const el = h(`div.${kind}`, { style: { left: `${b.x * scale}px`, top: `${b.y * scale}px`, width: `${b.width * scale}px`, height: `${b.height * scale}px` } });
        layer.append(el);
        return el;
    }

    /** Outline the place that was found last. */
    hit() {
        for (const { layer } of this.shown.values()) for (const e of layer.querySelectorAll('.hit')) e.remove();
        const { hit } = this.app, on = hit && this.shown.get(hit.page);
        if (on) for (const b of hit.boxes) this.at(on.layer, 'hit', b, on.scale);
    }

    // ── Form fields ──

    field(layer, f, scale) {
        if (f.readOnly || !['text', 'checkbox', 'radio', 'choice'].includes(f.type)) return;
        const el = this.at(layer, 'field', f, scale);
        el.title = f.label || f.name;
        el.dataset.field = f.index;
        el.classList.toggle('wanted', f.required && !f.checked && (f.value === null || f.value === ''));
        el.addEventListener('mousedown', (e) => e.stopPropagation());
        asButton(el, { name: f.label || f.name });
        el.addEventListener('click', () => { if (!el.firstChild) this.fill(f, el, scale); });
    }

    fill(f, el, scale) {
        const { app } = this;
        if (f.type === 'checkbox') return app.change((doc) => doc.fill({ [f.name]: !f.checked }));
        if (f.type === 'radio') return f.checked || app.change((doc) => doc.fill({ [f.name]: f.value }));
        const several = Array.isArray(f.value), was = several ? f.value : f.value ?? '';
        let input;
        if (f.type === 'choice') {
            const chosen = [].concat(was);
            input = h('select', { multiple: several }, several || f.required ? null : h('option', { value: '' }, ''),
                f.options.map((o) => h('option', { value: o.value }, o.text)));
            for (const o of input.options) o.selected = chosen.includes(o.value);
        } else {
            input = h(f.multiline ? 'textarea' : 'input', { value: was });
            if (f.maxLength) input.maxLength = f.maxLength;
        }
        input.style.fontSize = `${Math.min(f.multiline ? 12 * scale : f.height * scale * 0.66, 40)}px`;
        el.append(input);
        input.focus();
        input.select?.();
        let done = false;
        const leave = (keep, by = 0) => {
            if (done) return;
            done = true;
            const now = several ? Array.from(input.selectedOptions, (o) => o.value) : input.value;
            input.remove();
            if (keep && String(now) !== String(was)) app.change((doc) => doc.fill({ [f.name]: now === '' || now.length === 0 ? null : now }));
            if (by) this.next(f, by);
        };
        input.addEventListener('blur', () => leave(true));
        if (f.type === 'choice' && !several) input.addEventListener('change', () => leave(true));
        input.addEventListener('keydown', (e) => {
            const by = e.key === 'Tab' ? (e.shiftKey ? -1 : 1) : 0;
            if (!by && e.key !== 'Escape' && !(e.key === 'Enter' && !f.multiline)) return;
            e.preventDefault();
            e.stopPropagation();
            leave(e.key !== 'Escape', by);
        });
    }

    /** On to the next field that is written in. */
    next(from, by) {
        const list = (this.fields || this.app.doc.fields.map((f, i) => ({ ...f, index: i }))).filter((f) => f.page && !f.readOnly && (f.type === 'text' || f.type === 'choice'));
        const to = list[list.findIndex((f) => f.index === from.index) + by];
        if (!to) return;
        const { view } = this.app, find = () => this.shown.get(to.page)?.layer.querySelector(`[data-field="${to.index}"]`);
        const box = find()?.getBoundingClientRect(), desk = view.element.getBoundingClientRect();
        if (!box || box.top < desk.top || box.bottom > desk.bottom) view.goTo(to.page, Math.max(0, to.y - 100));
        find()?.click();
    }

    // ── What is written on the page ──

    mark(layer, number, a, scale) {
        const el = this.at(layer, 'mark', a, scale), markup = MARKUP.includes(a.type);
        el.dataset.id = a.id;
        if (a.text && a.type !== 'text') el.title = a.text;
        const { app } = this;
        asButton(el, { name: a.text || String(NAMES[a.type]) });
        if (markup) {   // text under it can still be selected
            el.addEventListener('click', () => { if (!app.tool && !app.view.selection) this.card(number, a, el); });
            return;
        }
        // The mouse opens it as it comes up; a click without one is a key.
        el.addEventListener('click', (e) => { if (!e.detail && !app.tool) this.card(number, a, el); });
        el.addEventListener('mousedown', (e) => {
            if (e.button || app.tool) return;
            e.stopPropagation();
            e.preventDefault();
            const from = { x: e.clientX, y: e.clientY };
            let dx = 0, dy = 0;
            trackDrag((m) => {
                dx = m.clientX - from.x;
                dy = m.clientY - from.y;
                if (Math.hypot(dx, dy) > 3) el.style.transform = `translate(${dx}px, ${dy}px)`;
            }, () => {
                if (Math.hypot(dx, dy) > 3) app.change((doc) => doc.page(number).annotate({ id: a.id, x: a.x + dx / scale, y: a.y + dy / scale }));
                else this.card(number, a, el);
            });
        });
    }

    card(number, a, el) {
        const { app } = this;
        const words = h('textarea', { placeholder: a.type === 'text' ? 'Text' : 'Say something about it', value: a.text || '' });
        const save = (more = {}) => {
            const text = words.value === (a.text || '') ? {} : { text: words.value };
            if (!Object.keys({ ...text, ...more }).length) return;
            app.change((doc) => doc.page(number).annotate({ id: a.id, ...text, ...more }));
            a = { ...a, ...text, ...more };
        };
        el.classList.add('open');
        const remove = () => {
            closeFloat(true);
            app.change((doc) => doc.page(number).removeAnnotation(a.id));
        };
        openFloat(el.getBoundingClientRect(), [
            a.author || a.modified ? h('div.who', null, [a.author, a.modified && new Date(a.modified).toLocaleDateString()].filter(Boolean).join(', ')) : null,
            words,
            h('span', null, a.type === 'stamp' ? null : COLOURS.map((c) => h(`button.swatch${c === a.color ? '.on' : ''}`, {
                style: { background: c }, title: c,
                onclick: () => {
                    closeFloat(true);
                    app.colours[a.type] = c;
                    save({ color: c });
                },
            }))),
            a.type === 'text' ? [['A−', 'Smaller', 1 / 1.15], ['A+', 'Larger', 1.15]].map(([sign, title, by]) => h('button', { title, ariaLabel: title, onclick: () => save({ size: Math.min(Math.max(a.size * by, 5), 96) }) }, sign)) : null,
            h('span.room'),
            h('button', { onclick: remove }, 'Delete'),
        ], { label: NAMES[a.type], onClose: () => { el.classList.remove('open'); save(); } });
    }
}
