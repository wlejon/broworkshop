// hover.js — the card about what the pointer rests on. Sources are functions of an
// offset that give HTML or a promise of it; the first is the problems marked there.
//
//   editor.hover.sources.push(async (pos) => '<p>...</p>');

import { Card, escape } from './popup.js';

export class Hover {
    constructor(ed) {
        this.ed = ed;
        this.card = new Card(ed);
        this.sources = [(pos) => this.problems(pos)];
        this.asked = 0;
        this.at = -1;
        ed.own.showHover = () => { this.show(ed.main.head); };
        ed.on('point', (at) => this.point(at));
        ed.on('change', () => this.stop());
        ed.on('dispose', () => this.stop());
        // Leaving for the card itself keeps it: its text can be selected.
        this.card.el.addEventListener('pointerenter', () => { clearTimeout(this.timer); this.asked++; });
        ed.view.root.addEventListener('pointerleave', () => { clearTimeout(this.timer); this.card.hide(); });
    }

    stop() {
        clearTimeout(this.timer);
        this.asked++;
        this.at = -1;
    }

    point(at) {
        const on = at.zone === 'text' && at.past <= 0 ? at.pos : -1;
        if (on === this.at) return;
        this.at = on;
        clearTimeout(this.timer);
        // Near the word that the card is about it stays.
        if (this.card.open && on >= 0 && Math.abs(on - this.card.pos) < 2) return;
        this.asked++;
        this.timer = setTimeout(() => { if (on < 0) this.card.hide(); else this.show(on); }, this.card.open ? 180 : 350);
    }

    async show(pos) {
        const mine = ++this.asked;
        const parts = await Promise.all(this.sources.map((s) => Promise.resolve().then(() => s(pos)).catch(() => '')));
        if (mine === this.asked) this.card.show(pos, parts.filter(Boolean).join('<hr>'));
    }

    problems(pos) {
        const list = (this.ed.marks.get('problems') || []).filter((m) => m.from <= pos && Math.max(m.to, m.from + 1) >= pos && m.message);
        return list.map((m) => `<p><span class="${m.underline}">${escape(m.message)}</span>${m.source ? ` <span class="muted">${escape(m.source)}</span>` : ''}</p>`).join('');
    }
}
