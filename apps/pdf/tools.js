// tools.js — what the pointer does on a page: marks what is selected, puts down
// notes and text, draws, boxes, and blacks out.

import { h, trackDrag } from '/lib/kit/dom.js';
import { closeFloat, openFloat } from './float.js';

const LEAST = 3;   // points: a smaller box was only a click

export class Tools {
    constructor(app) { this.app = app; }

    /** Listen to a new view. */
    attach(view) {
        view.element.addEventListener('mousedown', (e) => this.down(e));
        view.element.addEventListener('mouseup', () => { if (!this.app.tool) this.selected(); });
    }

    // ── What is selected ──

    selected() {
        const { app } = this, { view } = app, parts = view.selectionBoxes;
        if (!parts.length) return;
        const last = parts.at(-1), b = last.boxes.at(-1), r = view.pageElement(last.page).getBoundingClientRect(), k = view.scale;
        const box = { left: r.left + b.x * k, top: r.top + b.y * k, bottom: r.top + (b.y + b.height) * k };
        const text = view.selection;
        const act = (f) => () => {
            closeFloat(true);
            view.select();
            f();
        };
        const mark = (type) => act(() => app.change((doc) => {
            for (const p of parts) doc.page(p.page).annotate({ type, boxes: p.boxes, author: app.author, color: app.colours[type] });
        }));
        openFloat(box, [
            h('button', { onclick: act(() => navigator.clipboard.writeText(text)) }, 'Copy'),
            h('button', { onclick: mark('highlight') }, 'Highlight'),
            h('button', { onclick: mark('underline') }, 'Underline'),
            h('button', { onclick: mark('strikeout') }, 'Strike out'),
            h('button', { onclick: act(() => this.redact(parts)), title: 'Take it out of the file' }, 'Black out'),
        ], { label: 'Selected text' });
    }

    redact(parts) {
        let characters = 0, pictures = 0;
        const done = this.app.change((doc) => {
            for (const p of parts) {
                const gone = doc.page(p.page).redact(p.boxes);
                characters += gone.characters;
                pictures += gone.pictures;
            }
        });
        if (!done) return;
        const what = [characters && `${characters} ${characters === 1 ? 'character' : 'characters'}`, pictures && `part of ${pictures} ${pictures === 1 ? 'picture' : 'pictures'}`].filter(Boolean);
        this.app.note(what.length ? `${what.join(' and ')} will not be in the file that is saved` : 'Nothing was under it');
    }

    // ── The tools ──

    down(e) {
        const { app } = this, { tool, view } = app;
        if (!tool || e.button) return;
        const at = view.place(e);
        if (!at) return;
        e.preventDefault();
        const page = app.doc.page(at.page), hold = (p) => ({ x: Math.min(Math.max(p.x, 0), page.width), y: Math.min(Math.max(p.y, 0), page.height) });
        const from = hold(at);
        // Where the pointer is on this page, also when it is over another.
        const here = (m) => {
            const r = view.pageElement(at.page).getBoundingClientRect();
            return hold({ x: (m.clientX - r.left) / view.scale, y: (m.clientY - r.top) / view.scale });
        };
        if (tool === 'note' || tool === 'text') this.write(tool, at.page, from, e);
        else if (tool === 'ink') this.ink(at.page, from, here);
        else this.box(tool, at.page, from, here);
    }

    layer(number) { return this.app.view.pageElement(number).querySelector('.layer'); }

    write(type, number, { x, y }, e) {
        const { app } = this, words = h('textarea', { placeholder: type === 'note' ? 'Note' : 'Text' });
        app.setTool('');
        openFloat({ left: e.clientX, top: e.clientY - 6, bottom: e.clientY }, [words], {
            label: type,
            onClose: () => {
                if (words.value.trim()) app.change((doc) => doc.page(number).annotate({ type, x, y, text: words.value, author: app.author, color: app.colours[type] }));
            },
        });
        words.addEventListener('keydown', (k) => {
            if (k.key !== 'Enter' || k.shiftKey) return;
            k.preventDefault();
            closeFloat();
        });
    }

    ink(number, from, here) {
        const { app } = this, k = app.view.scale, layer = this.layer(number), colour = app.colours.ink, stroke = [[from.x, from.y]];
        const canvas = h('canvas.drawing', { width: layer.clientWidth, height: layer.clientHeight }), g = canvas.getContext('2d');
        layer.append(canvas);
        g.strokeStyle = colour;
        g.lineWidth = 2 * k;
        g.lineCap = g.lineJoin = 'round';
        trackDrag((m) => {
            const p = here(m), [x, y] = stroke.at(-1);
            if (Math.hypot(p.x - x, p.y - y) * k < 1.5) return;
            g.beginPath();
            g.moveTo(x * k, y * k);
            g.lineTo(p.x * k, p.y * k);
            g.stroke();
            stroke.push([p.x, p.y]);
        }, () => {
            canvas.remove();
            if (stroke.length > 1) app.change((doc) => doc.page(number).annotate({ type: 'ink', strokes: [stroke], author: app.author, color: colour }));
        });
    }

    box(tool, number, from, here) {
        const { app } = this, k = app.view.scale, el = h(`div.drag.${tool}`);
        let b = null;
        this.layer(number).append(el);
        trackDrag((m) => {
            const to = here(m);
            b = { x: Math.min(from.x, to.x), y: Math.min(from.y, to.y), width: Math.abs(to.x - from.x), height: Math.abs(to.y - from.y) };
            Object.assign(el.style, { left: `${b.x * k}px`, top: `${b.y * k}px`, width: `${b.width * k}px`, height: `${b.height * k}px` });
        }, () => {
            el.remove();
            if (!b || b.width < LEAST || b.height < LEAST) return;
            app.setTool('');
            if (tool === 'sign') {
                const r = app.view.pageElement(number).getBoundingClientRect();
                app.signing.ask(number, b, { left: r.left + b.x * k, top: r.top + b.y * k, bottom: r.top + (b.y + b.height) * k });
            } else if (tool === 'redact') this.redact([{ page: number, boxes: [b] }]);
            else app.change((doc) => doc.page(number).annotate({ type: tool, ...b, lineWidth: 1.5, author: app.author, color: app.colours[tool] }));
        });
    }
}
