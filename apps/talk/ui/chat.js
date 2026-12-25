// What was written, and the files, in the order they came. Everything about a
// message or a file stands with it: who it is for, whether it has arrived, how
// far a file is, and the button for what can be done with it next.

import { h, clear, fmtBytes } from '/lib/kit/dom.js';

const time = (at) => {
    const d = new Date(at);
    return `${d.getHours()}:${String(d.getMinutes()).padStart(2, '0')}`;
};

/** Words, with each web address in them as a link that opens in the browser. */
const linked = (text) => text.split(/(https?:\/\/[^\s<>"]*[^\s<>".,;:!?)\]'])/).map((t, i) => (i % 2 ? h('a', { href: t, target: '_blank', rel: 'noopener' }, t) : t));

export class Chat {
    /**
     * @param {Element} log
     * @param {Object} o nameOf(id), save(file), stop(file)
     */
    constructor(log, o) {
        this.log = log;
        this.o = o;
        this.items = new Map();   // key -> { el, head, body, parts }
        this.messages = new Map();
    }

    item(key, mine) {
        let it = this.items.get(key);
        if (it) return it;
        const head = h('div.head'), body = h('div.body');
        it = { head, body, at: Date.now(), el: h(mine ? 'div.item.mine' : 'div.item', { dataset: { key } }, head, body) };
        this.items.set(key, it);
        const atEnd = this.log.scrollHeight - this.log.scrollTop - this.log.clientHeight < 40;
        this.log.appendChild(it.el);
        if (atEnd || mine) it.fresh = true;
        return it;
    }

    settle(it) {
        if (!it.fresh) return;
        it.fresh = false;
        this.log.scrollTop = this.log.scrollHeight;
    }

    message(m) {
        this.messages.set(m.key, m);
        const it = this.item(m.key, m.mine);
        const { nameOf } = this.o;
        let head;
        if (m.mine) {
            head = m.all ? 'To everyone' : 'To ' + nameOf(m.to);
            if (m.waiting.length) head += `, waiting for ${m.waiting.map(nameOf).join(', ')}`;
        } else {
            head = m.name + (m.all ? ', to everyone' : '');
        }
        it.head.textContent = `${head}  ${time(m.at)}`;
        if (!it.body.firstChild) it.body.append(...linked(m.text));
        this.settle(it);
    }

    file(f) {
        const it = this.item(f.key, f.mine);
        const name = this.o.nameOf(f.id);
        it.head.textContent = `${f.mine ? 'To ' + name : name}  ${time(it.at)}`;
        if (!it.parts) {
            const p = it.parts = { note: h('small'), save: h('button.main'), stop: h('button'), fill: h('i') };
            p.save.addEventListener('click', () => this.o.save(f));
            p.stop.addEventListener('click', () => this.o.stop(f));
            p.bar = h('div.bar', null, p.fill);
            clear(it.body).appendChild(h('div', null,
                h('div.file', null, h('span', null, f.name, p.note), p.save, p.stop), p.bar));
        }
        const { note, save, stop, bar, fill } = it.parts;
        const size = fmtBytes(f.size);
        note.textContent = {
            offered: f.mine ? `${size}, waiting for ${name} to save it` : size,
            moving: `${fmtBytes(f.at)} of ${size}`,
            done: f.mine ? `${size}, saved by ${name}` : `${size}, saved`,
            stopped: 'Not finished',
            gone: { no: f.mine ? `${name} said no thanks` : 'You said no thanks', back: f.mine ? 'Taken back' : `${name} took it back` }[f.why] || 'No longer offered',
        }[f.state];
        const moving = f.state === 'moving';
        save.hidden = f.mine || (f.state !== 'offered' && f.state !== 'stopped');
        save.textContent = f.state === 'stopped' ? 'Try again' : 'Save';
        stop.hidden = !(moving || f.state === 'offered' || (f.mine && f.state === 'stopped'));
        stop.textContent = moving ? 'Stop' : f.mine ? 'Take back' : 'No thanks';
        bar.hidden = !moving;
        fill.style.width = (f.size ? 100 * f.at / f.size : 100).toFixed(1) + '%';
        this.settle(it);
    }

    /** A name changed, or somebody left. */
    names() {
        for (const m of this.messages.values()) if (m.mine) this.message(m);
    }
}
