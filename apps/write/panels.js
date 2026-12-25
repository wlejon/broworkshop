// panels.js — what is at the sides: the outline, the styles, and the comments
// and the change the caret is in, beside the line they are about.

import { $, asButton, clear, h, rowKeys } from '/lib/kit/dom.js';
import { listComments } from '/lib/prose/index.js';
import { ask } from '/lib/kit/float.js';
import { LOOKS, styleOf } from './paper.js';

const GAP = 8;

/** The headings, when there are some to go between. */
export class Outline {
    constructor(app, el) {
        Object.assign(this, { app, el, says: '' });
        rowKeys(el, '.row');
    }

    update() {
        const { app, el } = this, book = app.book();
        if (book !== this.book) {
            this.book = book;
            this.list = book.of('heading');
            const list = this.list.map((o) => ({ level: o.level, text: `${o.number ? `${o.number}  ` : ''}${o.name || 'Untitled'}` })), says = JSON.stringify(list);
            el.hidden = list.length < 2;
            if (says !== this.says) {
                this.says = says;
                this.on = null;
                clear(el).append(...list.map((o, i) => h('div.row', { style: `padding-left: ${8 + (o.level - 1) * 12}px`, title: o.text, onclick: () => app.goTo(this.list[i].pos) }, o.text)));
            }
        }
        const { head } = app.ed.selection, here = el.children[this.list.findLastIndex((o) => o.pos <= head)] || null;
        if (here === this.on) return;
        this.on?.classList.remove('on');
        here?.classList.add('on');
        // Its row in sight, and nothing but this panel scrolled for it.
        if (here && (here.offsetTop < el.scrollTop || here.offsetTop + here.offsetHeight > el.scrollTop + el.clientHeight)) el.scrollTop = here.offsetTop - el.clientHeight / 3;
        this.on = here;
    }
}

/** The styles by name; the one of the line the caret is in can be changed. */
export class StylesPane {
    constructor(app, el) {
        Object.assign(this, { app, el, says: '' });
        rowKeys(el, '.style');
    }

    toggle(on = this.el.hidden) {
        this.el.hidden = !on;
        this.says = '';
        this.update();
    }

    update() {
        if (this.el.hidden) return;
        const { app, el } = this, now = styleOf(app.ed.session.block?.node), { looks } = app.settings, says = now + JSON.stringify(looks);
        // A field that is being typed in stays.
        if (says === this.says || (el.querySelector('.looks')?.contains(document.activeElement) && this.now === now)) return;
        this.says = says;
        this.now = now;
        clear(el).append(
            h('div', { style: 'display: flex; justify-content: space-between; align-items: center' }, h('b', null, 'Styles'), h('button', { onclick: () => this.toggle(false), title: 'Close' }, '\u00d7')),
            ...Object.keys(looks).flatMap((name) => [
                h('div.style', { class: name === now ? 'on' : '', style: this.sample(looks[name]), onclick: () => (name === 'Caption' ? null : app.style(name)) }, name),
                ...(name === now ? [this.looks(name, looks[name])] : []),
            ]),
            h('button', { onclick: () => this.add(now) }, 'New style...'));
    }

    sample(l) {
        return `font-family: '${(l.font || this.app.settings.looks.Normal.font || '').replace(/['";]/g, '')}', serif; font-size: ${Math.min(17, (l.size || 11) * 1.2)}px; font-weight: ${l.bold ? 700 : 400}; font-style: ${l.italic ? 'italic' : 'normal'}; color: ${l.color || 'inherit'}`;
    }

    looks(name, l) {
        const set = (key, value) => {
            const looks = { ...this.app.settings.looks, [name]: { ...this.app.settings.looks[name], [key]: value } };
            if (value === undefined) delete looks[name][key];
            this.app.setSettings({ looks });
        };
        const text = (key, label, number) => [h('label', null, label), h('input', {
            type: number ? 'number' : 'text', step: 'any', value: l[key] ?? '', placeholder: 'as Normal', dataset: { look: key },
            oninput: (e) => {
                const v = e.target.value.trim();
                if (!number || !v || Number(v) >= 0) set(key, v ? (number ? Number(v) : v) : undefined);
            },
        })];
        const flag = (key, label) => h('button', { class: l[key] ? 'on' : '', onclick: (e) => { set(key, !this.app.settings.looks[name][key]); e.target.classList.toggle('on'); } }, label);
        return h('div.looks', null, text('font', 'Font'), text('size', 'Size, pt', true), text('line', 'Lines', true), name === 'Normal' ? null : text('before', 'Above, pt', true), text('after', 'Below, pt', true),
            h('label', null, 'Colour'), h('input', { type: 'color', value: l.color || '#1d1d1f', dataset: { look: 'color' }, oninput: (e) => set('color', e.target.value) }),
            h('div.row', null, flag('bold', 'Bold'), flag('italic', 'Italic'), ['Normal', 'Quote', 'Caption'].includes(name) ? null : flag('page', 'On a new page'), LOOKS[name] ? null : h('button', { onclick: () => this.remove(name) }, 'Delete')));
    }

    async add(from) {
        const got = await ask('New style', [{ name: 'name', label: 'Name', value: '' }]), name = got?.name.trim().replace(/["\\]/g, ''), { looks } = this.app.settings;
        if (!name || looks[name]) return;
        this.app.setSettings({ looks: { ...looks, [name]: { ...looks[from] } } });
        this.app.style(name);
    }

    remove(name) {
        const { [name]: gone, ...looks } = this.app.settings.looks;
        this.app.setSettings({ looks });
        this.app.ed.run('style', null);
    }
}

const ago = (at) => (at ? new Date(at).toLocaleDateString(undefined, { day: 'numeric', month: 'short' }) : '');

/** Cards beside the page: the comments, and the change the caret is in. */
export class Margin {
    constructor(app, el) {
        Object.assign(this, { app, el, says: '', cards: [] });
    }

    get wanted() { return this.cards.length > 0; }

    update() {
        const { ed, ed: { session, selection: sel } } = this.app;
        if (this.of !== session.doc || this.threads !== session.comments) {
            Object.assign(this, { of: session.doc, threads: session.comments, comments: listComments(session.doc, session.comments).filter((c) => c.thread && !c.thread.done) });
        }
        const { comments } = this;
        const change = sel.type === 'text' ? session.changes().find((c) => c.from <= sel.head && c.to >= sel.head) : null;
        const here = comments.find((c) => c.from <= sel.head && c.to >= sel.head && ed.selection.type === 'text');
        const says = JSON.stringify([comments.map((c) => c.thread), here?.id, change && [change.kind, change.author, change.text]]);
        const writing = this.el.contains(document.activeElement) && document.activeElement.tagName === 'TEXTAREA';
        const list = [...comments, ...(change ? [change] : [])].sort((a, b) => a.from - b.from);
        if (says !== this.says && !(writing && list.length === this.cards.length)) {
            this.says = says;
            clear(this.el);
            this.cards = list.map((c) => ({ ...c, el: c.thread ? this.comment(c, c === here) : this.change(c) }));
            this.el.append(...this.cards.map((c) => c.el));
        } else this.cards.forEach((c, i) => { if (list[i]) c.from = list[i].from; });
        this.place();
    }

    /** Each beside its line, or as near below it as those before it leave room. */
    place() {
        const { app: { ed, paper } } = this, top = paper.getBoundingClientRect().top;
        let free = 0;
        for (const c of this.cards) {
            const rect = ed.view.rectAt(Math.min(c.from, ed.doc.inside)), y = Math.max(free, rect ? rect.top - top - 4 : free);
            c.el.style.top = `${Math.round(y)}px`;
            free = y + c.el.offsetHeight + GAP;
        }
    }

    comment({ id, from, thread }, on) {
        const { session } = this.app.ed, save = (patch) => session.setComment({ ...thread, ...patch, id });
        const says = (who, at, text) => [h('div.who', null, h('span', null, who), h('span', null, ago(at))), h('div', { class: `says${on ? '' : ' cut'}` }, text)];
        const card = h('div.card', { class: on ? 'on' : '', dataset: { id } }, ...says(thread.author, thread.at, thread.text), thread.replies.map((r) => h('div.reply', null, ...says(r.author, r.at, r.text))));
        const go = (e) => {
            if (on || e.target.closest('button, textarea')) return;
            e.preventDefault();
            session.select(from + 1);
            this.app.ed.focus();
        };
        card.addEventListener('mousedown', go);
        // A key makes a click without the mouse having gone down.
        if (!on) asButton(card, { name: `Comment by ${thread.author}: ${thread.text}` }).addEventListener('click', (e) => { if (!e.detail) go(e); });
        if (!thread.text) card.append(this.field('Comment', (text) => (text ? save({ text }) : session.run('removeComment', id))));
        else if (on) {
            card.append(this.field('Reply', (text) => text && save({ replies: [...thread.replies, { author: session.author, at: Date.now(), text }] })), h('div.acts', null,
                h('button', { onclick: () => save({ done: true }) }, 'Done'), h('button', { onclick: () => session.run('removeComment', id) }, 'Delete')));
        }
        return card;
    }

    /** A field that gives its text on Enter, or when it is left. */
    field(hint, take) {
        let given = false;
        const give = (text) => {
            if (given) return;
            given = true;
            this.says = '';
            el.blur();
            take(text);
            this.update();
        };
        const el = h('textarea', { rows: 1, placeholder: hint, 'aria-label': hint });
        el.addEventListener('keydown', (e) => {
            if (e.key === 'Enter' && !e.shiftKey) give(el.value.trim());
            else if (e.key === 'Escape') give('');
            else return;
            e.preventDefault();
            e.stopPropagation();
            this.app.ed.focus();
        });
        el.addEventListener('blur', () => give(el.value.trim()));
        return el;
    }

    change(c) {
        const { session } = this.app.ed, words = c.text.trim() ? `\u201c${c.text.trim()}\u201d` : 'a new line';
        const settle = (name) => () => {
            session.run(name, c);
            this.app.ed.focus();
        };
        return h(`div.card.on.${c.kind}`, { dataset: { change: c.kind } }, h('div.who', null, h('span', null, c.author), h('span', null, ago(c.at))), h('div.says.cut', null, `${c.kind === 'insert' ? 'Put in' : 'Deleted'} ${words}`),
            h('div.acts', { onmousedown: (e) => e.preventDefault() }, h('button', { onclick: settle('acceptChange') }, 'Accept'), h('button', { onclick: settle('rejectChange') }, 'Reject')));
    }

    /** Begin a comment on what is selected, or the word at the caret. */
    add() {
        const { ed } = this.app;
        if (!ed.run('comment', '')) return this.app.note('Select what the comment is about');
        this.update();
        this.el.querySelector('textarea[placeholder="Comment"]')?.focus();
    }
}

/** Finding and replacing, over the desk while it is open. */
export class FindBar {
    constructor(app) {
        const { finder } = app.ed, el = this.el = $('#find'), text = this.text = $('#find-text'), by = $('#replace-text'), count = $('#find-count');
        this.app = app;
        this.options = {};
        finder.onChange = () => {
            const { matches, index, query } = finder;
            count.textContent = !query ? '' : matches.length ? `${index + 1} of ${matches.length}` : 'None';
        };
        const look = () => {
            finder.find(text.value, this.options);
            const here = finder.matches[finder.index];
            if (here) app.ed.reveal(here.from);
        };
        const go = (dir) => {
            if (finder.next(dir)) app.ed.reveal();
        };
        text.addEventListener('input', look);
        el.addEventListener('keydown', (e) => {
            if (e.key === 'Escape') this.close();
            else if (e.key === 'Enter' && e.target === text) go(e.shiftKey ? -1 : 1);
            else if (e.key === 'Enter' && e.target === by) finder.replace(by.value);
            else return;
            e.preventDefault();
            e.stopPropagation();
        });
        $('#find-next').addEventListener('click', () => go(1));
        $('#find-last').addEventListener('click', () => go(-1));
        for (const [id, name] of [['#find-case', 'caseSensitive'], ['#find-word', 'word'], ['#find-regex', 'regex']]) {
            $(id).addEventListener('click', (e) => {
                this.options = { ...this.options, [name]: !this.options[name] };
                e.currentTarget.classList.toggle('on', this.options[name]);
                look();
            });
        }
        $('#replace-one').addEventListener('click', () => finder.replace(by.value));
        $('#replace-all').addEventListener('click', () => {
            const n = finder.replaceAll(by.value);
            app.note(n === 1 ? 'Replaced one' : `Replaced ${n}`);
        });
    }

    open(replacing = false) {
        const { session, selection: sel } = this.app.ed, words = sel.type === 'text' && !sel.empty ? session.text(sel.from, sel.to) : '';
        this.el.hidden = false;
        $('#find-by').hidden = !replacing;
        if (words && !words.includes('\n')) this.text.value = words;
        this.app.ed.finder.find(this.text.value, this.options);
        this.text.focus();
        this.text.select();
    }

    close() {
        this.el.hidden = true;
        this.app.ed.finder.close();
        this.app.ed.focus();
    }
}
