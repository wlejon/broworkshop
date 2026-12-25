// apps/site/side.js: the left side: the pages and what is on the page that is open, a form for the section that is
// chosen, and the design. A form writes into the site's text; what is typed goes there after a moment.

import { clear, h } from '/lib/kit/dom.js';
import { ask, form, menu } from '/lib/kit/float.js';
import { design } from '/lib/site/design.js';
import { due, dueIn } from './due.js';
import { isText } from './text.js';
import { FORMS, change, fieldOf, headOf, insert, put, read, remove, setHead, take, titleOf, turn } from './blocks.js';

const LOOKS = [['plain', 'Plain', 255], ['warm', 'Warm', 45], ['crisp', 'Crisp', 200], ['paper', 'Paper', 25], ['manual', 'Manual', 265]], CORNERS = { plain: 8, warm: 3, crisp: 12, paper: 0, manual: 6 };
const slugOf = (t) => t.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
const two = (n) => String(n).padStart(2, '0'), dayIn = (days) => { const d = new Date(); d.setDate(d.getDate() + days); return `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())}`; };
/** When something begins and ends as fields of its page: without a time it is all day, and an end before the beginning is on the next day. */
function timesOf(day, from, to) {
    if (!from) return [['start', day], ['end', '']];
    const next = () => { const d = new Date(`${day}T12:00:00Z`); d.setUTCDate(d.getUTCDate() + 1); return d.toISOString().slice(0, 10); };
    return [['start', `${day}T${from}`], ['end', to ? `${to > from ? day : next()}T${to}` : '']];
}
let ids = 0;
const toWrite = () => h('i.due', { title: 'Still has words it came with' }, 'to write');

export class Side {
    /** `act`: now(), built(), page(), later(make, said), settle(), push(project, said, file), openPage(path), attempt(fn), pickPictures(several), picked(i). */
    constructor(box, act) { Object.assign(this, { box, act, tab: 'page', part: null, key: '' }); }
    get file() { return this.act.built()?.pages.find((p) => p.path === this.act.page())?.from || ''; }
    get text() { this.act.settle(); const t = this.act.now().get(this.file); return typeof t === 'string' ? t : ''; }
    get options() { this.act.settle(); try { return JSON.parse(this.act.now().get('site.json')); } catch { return null; } }

    /** Shows what there is now. A form that is typed in stays as it is. */
    show(typed = false) {
        const { act, box } = this, key = `${this.tab} ${act.page()} ${this.part}`;
        // The lists follow the page as it is made; a form is left alone.
        if (typed && key === this.key && (this.part !== null || this.tab === 'design')) return;
        const same = key === this.key, top = box.scrollTop;
        this.key = key; clear(box);
        if (!isText(act.now())) { box.append(h('p.quiet', null, 'This is a finished site. Change it in Text.')); this.pages(); return; }
        if (this.tab === 'design') this.design(); else if (this.part === 'head') this.head(); else if (this.part !== null && read(this.text).parts[this.part]) this.section(this.part); else { this.part = null; this.pages(); this.sections(); }
        if (same) box.scrollTop = top;
    }
    /** Opens the form of a part, and puts the caret where some words are. */
    open(part, words = '') {
        this.part = part; this.tab = 'page'; this.show(); this.act.picked(part);
        const clean = (t) => t.replace(/[^\p{L}\p{N}]+/gu, ' ').trim().toLowerCase(), w = clean(words);
        const at = w && Array.from(this.box.querySelectorAll('input[type=text], textarea')).find((f) => { const v = clean(f.value); return v && (v.includes(w) || w.includes(v)) && (v.length > 2 || v === w); });
        if (at) { at.scrollIntoView({ block: 'nearest' }); at.focus(); }
    }

    // ---- Pages, and what is on one ----

    pages() {
        const { act } = this, list = h('div.rows'), here = act.page(), left = new Set(due(act.now()).map((d) => d.file)), more = h('button', { type: 'button', id: 'addpage', 'aria-haspopup': 'menu' }, '+ Page');
        const all = Object.entries(this.options?.collections || {}), lists = all.filter(([, c]) => c.layout !== 'event'), dates = all.filter(([, c]) => c.layout === 'event');
        more.onclick = () => { if (!all.length) { act.attempt(() => this.addPage()); return; } menu(more, [{ title: 'Page…', run: () => act.attempt(() => this.addPage()) }, ...lists.map(([name, c]) => ({ title: `New in "${c.title || name}"…`, run: () => act.attempt(() => this.addPage(name)) })), ...dates.map(([name]) => ({ title: 'Date…', run: () => act.attempt(() => this.addDate(name)) }))]); };
        for (const p of [...act.built()?.pages || []].filter((x) => x.file !== '/404.html').sort((x, y) => (x.path < y.path ? -1 : 1))) {
            const row = h(`button.row${p.path === here ? '.on' : ''}`, { type: 'button', title: p.path, dataset: { page: p.path }, onclick: () => act.attempt(() => { this.part = null; return act.openPage(p.path); }) }, h('span', { style: { paddingLeft: `${12 * Math.max(0, p.path.split('/').length - 3)}px` } }, p.path === '/' ? `${p.title} (first page)` : p.title));
            if (p.path !== here && left.has(p.from)) row.append(toWrite());
            const dots = p.from && p.path !== '/' && h('button.dots', { type: 'button', 'aria-label': `What to do with ${p.title}`, 'aria-haspopup': 'menu' }, '⋯');
            if (dots) dots.onclick = () => menu(dots, [{ title: 'Remove', run: () => act.attempt(() => this.removePage(p)) }]);
            list.append(h('div.line', null, row, dots));
        }
        this.box.append(h('h2', null, h('span', null, 'Pages'), isText(act.now()) ? more : null), list);
    }
    /** Asks for a date; answers its `{ file, text }` for a collection, or null. */
    askDate(list) {
        const input = (type, value = '') => h('input', { type, value }), what = h('input', { type: 'text', placeholder: 'Summer concert' }), day = input('date', dayIn(14)), from = input('time', '19:00'), to = input('time', '21:00'), place = h('input', { type: 'text', placeholder: 'The hall, town' }), about = h('input', { type: 'text', placeholder: 'What it is, and who may come' });
        return form('A new date', 'Add', [['What', what], ['Day', day], ['From', from], ['To', to], ['Where', place], ['In a sentence', about]], () => {
            const title = what.value.trim(), slug = slugOf(title);
            if (!slug) throw new Error('Say what it is');
            if (!day.value) throw new Error('It needs a day');
            // The address leaves the day at the beginning out: of the same name again, it has the day at its end.
            const again = [...this.act.now().keys()].some((n) => n.startsWith(`${list}/`) && n.slice(list.length + 1).replace(/^\d{4}-\d\d-\d\d-/, '') === `${slug}.md`), file = `${list}/${day.value}-${slug}${again ? `-${day.value}` : ''}.md`, words = about.value.trim();
            if (this.act.now().has(file)) throw new Error('There is one of that name on that day');
            let text = '---\n---\n';
            // Each goes in above those before it.
            for (const [key, v] of [['place', place.value.trim()], ...timesOf(day.value, from.value, to.value).reverse(), ['description', words], ['title', title]]) if (v) text = setHead(text, key, v);
            return { file, text };
        });
    }
    async addDate(list) {
        const got = await this.askDate(list); if (!got) return;
        this.part = null;
        await this.act.push(new Map(this.act.now()).set(got.file, got.text), 'a date was added', got.file);
    }
    async addPage(list = '') {
        const { act } = this; act.settle();
        const got = await ask(list ? 'A new post' : 'A new page', [{ name: 'title', label: 'Title', hint: 'About us' }, { name: 'about', label: 'In a sentence', hint: 'Who we are and how it began' }], 'Add', ({ title }) => (slugOf(title || '') ? '' : 'It needs a title'));
        if (!got) return;
        const slug = slugOf(got.title), day = new Date(), date = [day.getFullYear(), day.getMonth() + 1, day.getDate()].map((n) => String(n).padStart(2, '0')).join('-'), file = list ? `${list}/${date}-${slug}.md` : `${slug}.md`, next = new Map(act.now()), o = this.options;
        if (next.has(file)) throw new Error('There is a page of that name');
        next.set(file, setHead(setHead('---\ntitle: x\ndescription: \n---\n\nWrite here what there is to say.\n', 'title', got.title), 'description', got.about.trim()));
        if (!list) next.set('site.json', `${JSON.stringify({ ...o, menu: [...(o.menu || []), [got.title.trim(), `/${slug}/`]] }, null, 2)}\n`);
        this.part = null;
        await act.push(next, `the page ${got.title} was added`, file);
    }
    removePage(p) {
        const o = this.options, next = new Map(this.act.now()), menuLeft = (o.menu || []).filter(([, to]) => to !== p.path);
        next.delete(p.from);
        if (menuLeft.length !== (o.menu || []).length) next.set('site.json', `${JSON.stringify({ ...o, menu: menuLeft }, null, 2)}\n`);
        return this.act.push(next, `the page ${p.title} was removed`);
    }
    sections() {
        const { act, text } = this;
        if (!this.file) { this.box.append(h('h2', null, 'On this page'), h('p.quiet', null, 'This page is made of the posts in it')); return; }
        const list = h('div.rows', { id: 'parts' }), more = h('button', { type: 'button', id: 'addpart', 'aria-haspopup': 'menu' }, '+ Section'), row = (part, name, says) => h('div.line', null, h('button.row', { type: 'button', dataset: { part: String(part) }, onclick: () => this.open(part), onmouseenter: () => act.picked(part), onmouseleave: () => act.picked(null) }, h('span', null, name), h('small', null, says)));
        list.append(row('head', 'Title and summary', headOf(text).title));
        read(text).parts.forEach((p, i) => { const r = row(i, FORMS[p.kind].name, titleOf(p)); if (dueIn(p)) r.firstChild.append(toWrite()); list.append(r); });
        more.onclick = () => this.adding(more);
        this.box.append(h('h2', null, h('span', null, 'On this page'), more), list);
    }
    adding(anchor) {
        const { act } = this, o = this.options, own = Object.entries(o.collections || {}), posts = own.find(([, c]) => c.layout !== 'event'), events = own.find(([, c]) => c.layout === 'event'), images = this.images;
        const shown = (names) => `title: Pictures\n${names.map((n) => { const words = n.replace(/[-_]+/g, ' '); return `### ${words}\npicture: ${n}\nalt: ${words}`; }).join('\n')}`;
        const body = { listing: posts && `title: ${posts[1].title || 'Latest'}\nfrom: ${posts[0]}\ncount: 3`, dates: events && `title: ${events[1].title || 'Next dates'}\nfrom: ${events[0]}\ncount: 5`, find: o.search && 'title: Search' };
        const add = (kind, first, more = []) => {
            const { file, text } = this, n = read(text).parts.length;
            this.part = n;
            return act.push(new Map([...act.now(), ...more]).set(file, insert(text, n, kind === 'text' ? first : `::: ${kind}\n${first}\n:::`)), `${FORMS[kind].name} was added`).then(() => { if (this.part === n) act.picked(n); });
        };
        // What there is nothing of yet is asked for first.
        const begun = {
            gallery: async () => { const names = images.length ? images.slice(0, 3) : await act.pickPictures(true); if (names.length) await add('gallery', shown(names)); },
            dates: async () => {
                if (body.dates) { await add('dates', body.dates); return; }
                const got = await this.askDate('dates'); if (!got) return;
                const s = this.options, title = 'Dates';
                await add('dates', `title: ${title}\nfrom: dates\ncount: 5`, [[got.file, got.text], ['site.json', `${JSON.stringify({ ...s, menu: [...(s.menu || []), [title, '/dates/']], collections: { ...s.collections, dates: { title, description: `When and where, by ${s.name}.`, layout: 'event' } } }, null, 2)}\n`]]);
            },
        };
        menu(anchor, Object.entries(FORMS).filter(([kind, f]) => f.first || body[kind] || begun[kind]).map(([kind, f]) => ({ title: f.name + (kind === 'gallery' && !images.length || kind === 'dates' && !body.dates ? '…' : ''), run: () => act.attempt(() => (begun[kind] ? begun[kind]() : add(kind, f.first || body[kind]))) })));
    }

    // ---- Forms ----

    /** The names of the site's pictures. */
    get images() { return [...this.act.now().keys()].filter((n) => /^images\/.+\.(svg|png|jpe?g|webp)$/i.test(n)).map((n) => n.slice(7).replace(/\.\w+$/, '')); }
    field(label, control) { control.id ||= `f${++ids}`; return h('div.field', null, h('label', { for: control.id }, label), control); }
    line(value, set, more = {}) { return h('input', { type: 'text', autocomplete: 'off', value: value ?? '', oninput: (e) => set(e.target.value), ...more }); }
    area(value, set, rows) { return h('textarea', { rows: String(rows ?? Math.min(9, Math.max(3, Math.ceil((value || '').length / 38) + 1))), oninput: (e) => set(e.target.value) }, value || ''); }
    choice(value, list, set) { const s = h('select', { onchange: (e) => set(e.target.value) }, ...list.map(([v, t]) => h('option', { value: v }, t))); s.value = value; return s; }
    /** Where a link leads: a page of the site, or an address. */
    link(value, set, more = {}) {
        const pages = (this.act.built()?.pages || []).filter((p) => p.path !== '/404.html'), known = pages.some((p) => p.path === value), other = value && !known, where = this.line(value, set, { placeholder: 'https://', 'aria-label': 'Address' });
        where.hidden = !other;
        const s = this.choice(other ? '?' : value || '', [['', more.none || 'Nowhere'], ...pages.map((p) => [p.path, p.title]), ['?', 'Another address…']], (v) => { where.hidden = v !== '?'; if (v === '?') { where.value = ''; where.focus(); } else set(v); });
        s.setAttribute('aria-label', 'Leads to');
        return h('div.link', null, s, where);
    }
    picture(o, save, again) {
        const { act } = this, s = this.choice(o.fields.picture || '', [['', 'None'], ...this.images.map((n) => [n, n]), ['?', 'Choose a file…']], (v) => act.attempt(async () => {
            const name = v === '?' ? (await act.pickPictures(false))[0] : v;
            if (name === undefined) { s.value = o.fields.picture || ''; return; }
            o.fields.picture = name; if (name && !o.fields.alt) o.fields.alt = name.replace(/[-_]+/g, ' '); save(); again();
        }));
        return [this.field('Picture', s), o.fields.picture ? this.field('What it shows, for who cannot see it', this.line(o.fields.alt, (v) => { o.fields.alt = v; save(); })) : null];
    }
    buttons(o, save, again, one) {
        const row = (b, i) => h('div.button', null, this.line(b[0], (v) => { b[0] = v; save(); }, { placeholder: 'Words on it', 'aria-label': 'Words on the button' }), this.link(b[1], (v) => { b[1] = v; save(); }), h('button.dots', { type: 'button', 'aria-label': 'Remove the button', onclick: () => { o.buttons.splice(i, 1); save(); again(); } }, '×'));
        return h('div.field', null, h('span.label', null, one ? 'Button' : 'Buttons'), ...o.buttons.map(row), one && o.buttons.length ? null : h('button.more', { type: 'button', onclick: () => { o.buttons.push(['Read on', '/']); save(); again(); } }, '+ Button'));
    }
    /** The controls for some fields of a section or of an item in it. */
    controls(o, spec, save, again) {
        return spec.flatMap(([key, label, kind, names]) => {
            const own = key[0] === '*', name = key.replace('*', ''), value = own ? o[name] : o.fields[name], set = (v) => { if (own) o[name] = v; else o.fields[name] = v; save(); };
            if (kind === 'picture') return this.picture(o, save, again);
            if (kind === 'buttons' || kind === 'button') return [this.buttons(o, save, again, kind === 'button')];
            if (kind === 'page') return [this.field(label, this.link(value, set))];
            if (kind === 'list') return [this.field(label, this.choice(value, Object.entries(this.options.collections || {}).map(([n, c]) => [n, c.title || n]), set))];
            if (kind === 'check') return [h('label.tick', null, h('input', { type: 'checkbox', checked: value === 'true', onchange: (e) => set(e.target.checked ? 'true' : '') }), label)];
            if (kind === 'mail') return [this.field(label, this.line((value || '').replace(/^mailto:/, ''), (v) => set(/^[^/\s]+@[^/\s]+$/.test(v.trim()) ? `mailto:${v.trim()}` : v), { placeholder: 'you@example.org' }))];
            if (Array.isArray(kind)) return [this.field(label, this.choice(value || kind[0], kind.map((k) => [k, names[k]]), (v) => { set(v === kind[0] ? '' : v); again(); }))];
            if (name === 'options' && o.fields.type !== 'select') return [];
            return [this.field(label, kind === 'area' ? this.area(value, set) : this.line(value, set))];
        });
    }
    /** The bar over a form: back to the list, and what can be done with the whole part. */
    top(name, entries) {
        const back = h('button', { type: 'button', id: 'back', onclick: () => { this.part = null; this.act.picked(null); this.show(); } }, '‹ Page'), dots = h('button.dots', { type: 'button', 'aria-label': `What to do with ${name}`, 'aria-haspopup': 'menu' }, '⋯');
        dots.onclick = () => menu(dots, entries);
        this.box.append(h('div.top', null, back, h('b', null, name), entries ? dots : null));
    }
    head() {
        const { act, file } = this, { title, description } = headOf(this.text), set = (key) => (v) => act.later(() => new Map(act.now()).set(file, setHead(act.now().get(file), key, v)), 'the title was changed'), path = act.page(), o = this.options, inMenu = (o.menu || []).some(([, to]) => to === path);
        this.top('Title and summary');
        const start = fieldOf(this.text, 'start'), when = [];
        if (start) {
            const input = (type, value) => h('input', { type, value, onchange: () => save() }), day = input('date', start.slice(0, 10)), from = input('time', start.slice(11, 16)), to = input('time', fieldOf(this.text, 'end').slice(11, 16));
            const save = () => { if (day.value) act.later(() => new Map(act.now()).set(file, timesOf(day.value, from.value, to.value).reduce((t, [key, v]) => setHead(t, key, v), act.now().get(file))), 'the date was changed'); };
            when.push(this.field('Day', day), this.field('From', from), this.field('To', to), this.field('Where', this.line(fieldOf(this.text, 'place'), set('place'))));
        }
        this.box.append(this.field('Title', this.line(title, set('title'))), ...when, this.field('Summary, as a search engine shows it', this.area(description, set('description'), 4)),
            path === '/' ? '' : h('label.tick', null, h('input', { type: 'checkbox', checked: inMenu, onchange: (e) => this.setSite((s) => { s.menu = (s.menu || []).filter(([, to]) => to !== path); if (e.target.checked) s.menu.push([headOf(this.text).title, path]); }) }), 'In the menu'));
    }
    section(i) {
        const { act, file, text } = this, { parts } = read(text), p = parts[i], f = FORMS[p.kind], push = (t, said, part) => { this.part = part; return act.attempt(() => act.push(new Map(act.now()).set(file, t), said)); };
        this.top(f.name, [{ title: 'Move up', off: i === 0, run: () => push(turn(this.text, i - 1), 'a section was moved', i - 1) }, { title: 'Move down', off: i === parts.length - 1, run: () => push(turn(this.text, i), 'a section was moved', i + 1) }, { title: 'Copy', run: () => push(insert(this.text, i, this.text.slice(p.from, p.to)), 'a section was copied', i + 1) }, null, { title: 'Remove', run: () => push(remove(this.text, i), `${f.name} was removed`, null) }]);
        const write = (by) => act.later(() => new Map(act.now()).set(file, change(act.now().get(file), i, by())), `${f.name} was changed`);
        if (p.kind === 'text') { this.box.append(this.area(p.body, (v) => write(() => v.trim() || 'Nothing yet'), 18), h('p.quiet', null, '## Heading   **bold**   [link](/)   - list')); return; }
        const o = take(p.kind, p.body), save = () => write(() => put(p.kind, o)), again = () => { this.key = ''; const top = this.box.scrollTop; clear(form).append(...draw()); this.key = `page ${act.page()} ${i}`; this.box.scrollTop = top; }, form = h('div.form');
        const card = (item, k) => {
            const dots = h('button.dots', { type: 'button', 'aria-label': `What to do with ${item.name}`, 'aria-haspopup': 'menu' }, '⋯'), move = (by) => () => { o.items.splice(k + by, 0, ...o.items.splice(k, 1)); save(); again(); };
            dots.onclick = () => menu(dots, [{ title: 'Move up', off: k === 0, run: move(-1) }, { title: 'Move down', off: k === o.items.length - 1, run: move(1) }, null, { title: 'Remove', run: () => { o.items.splice(k, 1); save(); again(); } }]);
            return h('div.item', null, h('div.over', null, h('b', null, `${f.item} ${k + 1}`), dots), ...this.controls(item, f.items, save, again));
        };
        const draw = () => [...this.controls(o, f.head, save, again), ...(f.items ? [...o.items.map(card), h('button.more', { type: 'button', id: 'additem', onclick: () => { o.items.push({ name: f.item, url: '', fields: p.kind === 'prices' ? { price: '10' } : p.kind === 'gallery' ? { picture: this.images[0] || '', alt: this.images[0] || '' } : {}, text: p.kind === 'quotes' || p.kind === 'questions' || p.kind === 'facts' ? 'Write here' : '', points: '', buttons: [] }); save(); again(); } }, `+ ${f.item}`)] : [])].filter(Boolean);
        form.append(...draw()); this.box.append(form);
    }

    // ---- The design ----

    setSite(fn, said = 'the design was changed') { const { act } = this; act.later(() => { const o = JSON.parse(act.now().get('site.json')); fn(o); return new Map(act.now()).set('site.json', `${JSON.stringify(o, null, 2)}\n`); }, said); }
    design() {
        const o = this.options, { act, box } = this;
        if (!o) { box.append(h('p.quiet', null, 'site.json cannot be read. Mend it in Text.')); return; }
        const d = o.design || {}, look = d.look || 'plain', hue = d.hue ?? LOOKS.find(([n]) => n === look)[2], looks = h('div.looks'), dot = h('i.dot'), colour = (v) => { dot.style.background = design({ ...d, look, hue: v }).light.accent; };
        colour(hue);
        for (const [name, title] of LOOKS) looks.append(h(`button${name === look ? '.on' : ''}`, { type: 'button', onclick: () => { this.setSite((s) => { const { hue: _, corners: __, ...rest } = s.design || {}; s.design = { ...rest, look: name }; }); act.settle(); this.show(); } }, title));
        const range = (value, max, set) => h('input', { type: 'range', min: '0', max: String(max), step: '1', value: String(value), oninput: (e) => set(Number(e.target.value)) });
        box.append(h('h2', null, 'Look'), looks,
            this.field('Colour', h('div.colour', null, range(hue, 360, (v) => { colour(v); this.setSite((s) => { s.design = { ...s.design, hue: v }; }); }), dot)),
            this.field('Round corners', range(d.corners ?? CORNERS[look], 24, (v) => this.setSite((s) => { s.design = { ...s.design, corners: v }; }))),
            this.field('Room between things', this.choice(String(d.air ?? 1), [['0.75', 'Close'], ['1', 'Usual'], ['1.5', 'Wide']], (v) => this.setSite((s) => { s.design = { ...s.design, air: Number(v) }; }))),
            h('h2', null, 'The whole site'),
            this.field('Name', this.line(o.name, (v) => { if (v.trim()) this.setSite((s) => { s.name = v.trim(); }); })), this.field('What it is, in a sentence', this.area(o.description, (v) => this.setSite((s) => { s.description = v.trim(); }), 3)),
            this.field('Its address, once it is published', this.line(o.url, (v) => { if (URL.canParse(v)) this.setSite((s) => { s.url = v.trim(); }); })), this.field('Last line of each page', this.line(o.footer?.last, (v) => this.setSite((s) => { s.footer = { ...s.footer, last: v }; }))));
        const shown = h('div.rows'), draw = () => { const list = this.options.menu || []; clear(shown).append(...list.map(([title], k) => h('div.line', null, h('span.row', null, title), h('button.dots', { type: 'button', 'aria-label': `Move ${title} up`, disabled: !k, onclick: () => this.setMenu((m) => m.splice(k - 1, 0, ...m.splice(k, 1)), draw) }, '↑'), h('button.dots', { type: 'button', 'aria-label': `Take ${title} out of the menu`, onclick: () => this.setMenu((m) => m.splice(k, 1), draw) }, '×')))); };
        draw(); box.append(h('h2', null, 'Menu'), shown);
    }
    setMenu(fn, then) { this.setSite((s) => { s.menu = [...(s.menu || [])]; fn(s.menu); }, 'the menu was changed'); this.act.settle(); then(); }
}
