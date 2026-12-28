// Everything there ever was, by day: what the service kept, asked for a page at a time.
import { $, h, clear } from '/lib/kit/dom.js';

const day = (at) => new Date(at).toDateString();
/** The day as one says it. */
export function dayName(at, now = Date.now()) {
    const d = new Date(at), yesterday = new Date(now);
    yesterday.setDate(yesterday.getDate() - 1);
    if (day(at) === day(now)) return 'Today';
    if (day(at) === yesterday.toDateString()) return 'Yesterday';
    return d.toLocaleDateString([], { weekday: 'long', day: 'numeric', month: 'long', ...(d.getFullYear() === new Date(now).getFullYear() ? {} : { year: 'numeric' }) });
}

export class Past {
    /**
     * @param {Object} o
     * @param {function(Object)} o.ask the service for { find, who, first, skip }
     * @param {function(Object): HTMLElement} o.card of a message as it was kept
     */
    constructor(o) {
        this.o = o;
        this.last = '';
        this.count = 0;
        $('#find').addEventListener('input', () => { clearTimeout(this.timer); this.timer = setTimeout(() => this.ask(), 200); });
        $('#who').onchange = $('#order').onchange = () => this.ask();
    }

    get open() { return !$('#past').hidden; }

    show(on) {
        $('#past').hidden = !on;
        $('#log').hidden = on;
        if (on) this.ask();
    }

    ask(skip = 0) { this.o.ask({ find: $('#find').value, who: $('#who').value, first: $('#order').value === 'first', skip }); }

    /** @param {{past: Object[], from: number, more: boolean, who: string[]}} m the service's answer */
    got(m) {
        const box = $('#days'), who = $('#who').value;
        if (!m.from) { clear(box); this.last = ''; this.count = 0; box.scrollTop = 0; }
        if (m.from !== this.count) return;       // of a question asked before the present one
        clear($('#who')).append(h('option', { value: '' }, 'Everyone'), ...m.who.map((w) => h('option', { value: w }, w)));
        $('#who').value = who;
        const more = box.querySelector('.more');
        if (more) more.remove();
        for (const one of m.past) {
            if (day(one.at) !== this.last) { this.last = day(one.at); box.appendChild(h('h2', null, dayName(one.at))); }
            box.appendChild(this.o.card(one));
        }
        this.count += m.past.length;
        if (!this.count) box.appendChild(h('p.nothing', null, $('#find').value || who ? 'Nothing like that.' : 'Nothing has been said yet.'));
        if (m.more) box.appendChild(h('button.more', { onclick: () => this.ask(this.count) }, 'More'));
    }
}
