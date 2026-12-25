// asks.js — questions to the user that wait in a bar at the top while everything goes
// on. An agent's calls ask here (lib/code/agent.js): a dialog would hold the page, and
// with it whatever talks to it.

import { clear, h } from '/lib/kit/dom.js';

export class Asks {
    constructor(el) {
        Object.assign(this, { el, list: [] });
        this.draw();
    }

    /** A promise of true or false. `signal` gives the question up, which is false. */
    ask(question, { signal = null } = {}) {
        return new Promise((resolve) => {
            const ask = { question };
            ask.end = (yes) => {
                if (!this.list.includes(ask)) return;
                this.list = this.list.filter((a) => a !== ask);
                this.draw();
                resolve(yes);
            };
            this.list.push(ask);
            if (signal) signal.addEventListener('abort', () => ask.end(false));
            this.draw();
        });
    }

    draw() {
        clear(this.el);
        this.el.hidden = !this.list.length;
        for (const a of this.list) {
            this.el.append(h('div.ask', { role: 'alertdialog', 'aria-label': a.question }, h('span', null, `An agent asks: ${a.question}`),
                h('button', { onclick: () => a.end(true) }, 'Yes'), h('button', { onclick: () => a.end(false) }, 'No')));
        }
    }
}
