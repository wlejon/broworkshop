// Seven days of the calendars, beside the mail.

import { h, clear } from '/lib/kit/dom.js';
import { clockOf, reason } from '../format.js';

const calendar = require('calendar');

const pad = (n) => String(n).padStart(2, '0');
const dayText = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;

export class Week {
    /** hooks: accounts() gives those signed in that have a calendar; tell(text) */
    constructor(root, hooks) {
        this.root = root;
        this.hooks = hooks;
        this.offset = 0;
        this.turn = 0;
        const move = (n) => { this.offset = n && this.offset + n; this.show(); };
        this.title = h('h3.grow');
        this.days = h('div#days');
        this.what = h('input#plan-what', { type: 'text', placeholder: 'New event', 'aria-label': 'New event', autocomplete: 'off' });
        this.day = h('input#plan-day', { type: 'date', 'aria-label': 'Day', value: dayText(new Date()) });
        this.from = h('input#plan-from', { type: 'time', 'aria-label': 'From' });
        this.to = h('input#plan-to', { type: 'time', 'aria-label': 'To' });
        this.addButton = h('button#plan-add', { type: 'submit' }, 'Add');
        root.append(
            h('header', null, this.title, h('button', { title: 'Earlier', onclick: () => move(-1) }, '\u2039'),
                h('button', { onclick: () => move(0) }, 'Today'), h('button', { title: 'Later', onclick: () => move(1) }, '\u203a')),
            this.days,
            h('form#plan', { onsubmit: (e) => { e.preventDefault(); this.plan(); } }, this.what, this.day,
                h('div.row', null, this.from, this.to), h('div.row', null, h('span.soft.grow', null, 'Without times: all day'), this.addButton)));
    }

    async show() {
        const accounts = this.hooks.accounts(), turn = ++this.turn;
        this.root.hidden = !accounts.length;
        if (!accounts.length) return;
        const now = new Date();
        const at = (i) => new Date(now.getFullYear(), now.getMonth(), now.getDate() + this.offset * 7 + i);
        const from = at(0), to = at(7);
        this.title.textContent = this.offset ? from.toLocaleDateString([], { day: 'numeric', month: 'long' }) : 'This week';
        const found = await Promise.allSettled(accounts.map((a) => a.events(from, to)));
        if (turn !== this.turn) return;
        clear(this.days);
        for (const r of found) if (r.status === 'rejected') this.days.appendChild(h('p.wrong', null, reason(r.reason)));
        const events = found.flatMap((r) => r.value || []).sort((a, b) => b.allDay - a.allDay || a.start - b.start);
        for (let i = 0; i < 7; i++) {
            const day = at(i), next = at(i + 1);
            const on = events.filter((e) => e.start < next && (e.end > day || +e.start === +day));
            if (!on.length && (i || this.offset)) continue;
            this.days.appendChild(h('h3', { class: !i && !this.offset ? 'today' : '' }, day.toLocaleDateString([], { weekday: 'long', day: 'numeric', month: 'short' })));
            for (const e of on) {
                const color = /^#[0-9a-f]{6}/i.exec(e.color || '');
                this.days.appendChild(h('div.event', { style: color ? { borderLeftColor: color[0] } : null },
                    h('time', null, e.allDay ? 'all day' : e.start < day ? '' : clockOf(e.start)),
                    h('div', null, e.event.summary || 'No title', e.event.location && h('small', null, e.event.location))));
            }
            if (!on.length) this.days.appendChild(h('p.soft', null, 'Nothing today'));
        }
    }

    /** Puts an event into an account's calendar. */
    async add(account, event) {
        try {
            await account.addEvent(event);
            await this.show();
            return true;
        } catch (e) {
            this.hooks.tell(e.code === 'ERR_DAV_CHANGED' ? 'It is in the calendar already.' : reason(e));
            return false;
        }
    }

    async plan() {
        const summary = this.what.value.trim();
        if (!summary) return this.what.focus();
        const day = this.day.value || dayText(new Date());
        const options = { summary, start: day };
        if (this.from.value) {
            options.start = `${day}T${this.from.value}`;
            if (this.to.value) options.end = `${day}T${this.to.value}`;
            else options.duration = 'PT1H';
        }
        let event;
        try {
            event = calendar.event(options);
        } catch (e) { return this.hooks.tell('The end is before the start.'); }
        this.addButton.disabled = true;
        if (await this.add(this.hooks.accounts()[0], event)) this.what.value = '';
        this.addButton.disabled = false;
    }
}
