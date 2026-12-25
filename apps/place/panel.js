// panel.js: the column beside the map: a button for each view, what the open one is set to,
// its numbers, what it found as rows that lead to their places, and the changes.

import { clear, h } from '/lib/kit/dom.js';
import { KINDS, USUAL } from '/lib/place/index.js';
import { capital } from '/lib/place/words.js';
import { titleOf } from './changes.js';
import { placeField } from './field.js';
import { rowsOf } from './findings.js';
import { keyOf } from './looks.js';
import { BY_HEIGHTS, landmark, VIEWS } from './views.js';

// What a best spot can be wished to be; each is also the word that lib/place knows it by.
const WISHES = ['quiet', 'sunny', 'shady', 'level', 'dry', 'step-free', 'busy', 'view', 'near homes', 'near a stop', 'near a school', 'near a grocer', 'near a park', 'away from a main road'];
const named = (k) => (KINDS[k] ? capital(KINDS[k].one.replace(/^an? /, '').replace(/ or .*/, '')) : { garden: 'Garden', market: 'Market', home: 'House' }[k] || capital(k));

export class Panel {
    constructor(app) {
        this.app = app;
        this.told = false;
        app.el.views.append(...VIEWS.map(([key, name, title]) => h('button', { title, dataset: { view: key }, onclick: () => app.look(key) }, name)));
    }

    render() {
        const { app } = this, { el, view } = app;
        for (const b of el.views.children) {
            b.classList.toggle('on', b.dataset.view === view);
            b.setAttribute('aria-pressed', String(b.dataset.view === view));
        }
        this.renderChanges();
        this.renderKey();
        const { scrollTop } = el.answer, same = this.was === view;
        this.was = view;
        // A field that is being typed in stays.
        clear(el.answer).append(...[view && this.controls(), app.desk.asked && this.results()].flat(3).filter(Boolean));
        el.answer.scrollTop = same ? scrollTop : 0;
    }

    // ---- what a view is set to ------------------------------------------------------------------

    controls() {
        const { app } = this, { view, settings: s, desk } = app, { here, marks } = desk, set = (more) => app.look(view, { ...s, ...more });
        const choice = (label, value, list, take) => h('div.choice', { role: 'group', 'aria-label': label }, list.map(([v, words, title]) => h('button', { class: v === value ? 'on' : '', 'aria-pressed': String(v === value), title, onclick: () => take(v) }, words)));
        const line = (label, control) => h('div.set', null, h('span', null, label), control);
        // By the house it is in, or the thing it is at.
        const name = (at) => {
            const [x, y] = here.surface.xy(at), b = here.buildings[here.surface.building[here.surface.at(x, y)]], t = here.things.find((e) => e.name && Math.hypot(e.x - x, e.y - y) < 8);
            return capital(b && b.name || t && t.name || here.spot(x, y));
        };
        const field = (key, label, at, take, title = label) => line(label, placeField(app, { id: `at-${key}`, title, value: at && name(at), placeholder: 'A name, or click the map', take }));
        const pin = (k, label) => field(k, label, marks[k], (at) => app.pin(k, at)), onWheels = choice('How', s.wheels, [[false, 'On foot'], [true, 'Wheelchair']], (wheels) => set({ wheels }));
        if (view === 'noise') return choice('When', s.night, [[false, 'By day'], [true, 'At night']], (night) => set({ night }));
        if (view === 'reach') {
            return [choice('From', s.homes, [[false, 'From one place'], [true, 'From every home']], (homes) => set({ homes })), s.homes ? null : pin('a', 'From'),
                line('Within', choice('Minutes', s.minutes, [5, 10, 15, 20, 30].map((m) => [m, String(m), `${m} minutes`]), (minutes) => set({ minutes }))), onWheels];
        }
        if (view === 'way') return [pin('a', 'From'), pin('b', 'To'), h('div.set', null, onWheels, h('button', { id: 'turn', title: 'The other way round', 'aria-label': 'The other way round', disabled: !marks.a && !marks.b, onclick: () => app.turnRound() }, '⇅'))];
        if (view === 'sight') {
            const known = landmark(here), to = s.to || known && known.at;
            return [choice('What', s.mode, [['to', 'Who sees it'], ['from', 'From here'], ['line', 'Between']], (mode) => set({ mode })), s.mode === 'to' ? null : pin('a', 'From'), s.mode === 'from' ? null : field('to', s.mode === 'to' ? 'What' : 'To', to, (at) => set({ to: at }))];
        }
        if (view === 'missing') return h('div.chips', null, [['bench', 'Benches'], ['stop', 'Stops'], ['crossing', 'Crossings']].map(([k, words]) => { const on = s.what.includes(k); return h('button', { class: on ? 'on' : '', 'aria-pressed': String(on), onclick: () => set({ what: ['bench', 'stop', 'crossing'].filter((w) => (w === k ? !on : s.what.includes(w))) }) }, words); }));
        if (view === 'water') {
            if (!here.heights) return h('div#needs', null, h('p', null, 'The map has no heights of the ground.'), h('button.main', { title: 'A GeoTIFF of heights', onclick: () => app.pick() }, 'Open heights…'));
            const said = h('b', null, `${s.rain} mm`), rain = h('input', { type: 'range', id: 'rain', min: 10, max: 120, step: 5, 'aria-label': 'Rain in millimetres' });
            rain.value = String(s.rain);
            rain.addEventListener('input', () => { said.textContent = `${rain.value} mm`; });
            rain.addEventListener('change', () => set({ rain: Number(rain.value) }));
            return h('div.set', null, h('span', null, 'Rain'), rain, said);
        }
        if (view === 'site') return this.site(s, set);
        return null;
    }
    // What is to be put somewhere, and what is wished for it.
    site(s, set) {
        const [head, tail = ''] = s.what.split(':'), what = head.trim().replace(/^(an?|the) /, ''), usual = USUAL[what] || '', wishes = (tail.trim() ? tail : usual).split(',').map((w) => w.trim()).filter(Boolean), pick = h('select', { id: 'site-what', 'aria-label': 'What' }, [...new Set([...Object.keys(USUAL), what])].map((k) => h('option', { value: k }, named(k))));
        pick.value = what;
        pick.addEventListener('change', () => set({ what: `${pick.value}: ${USUAL[pick.value] || wishes.join(', ')}` }));
        return [h('div.set', null, h('span', null, 'For'), pick), h('div.chips', { 'aria-label': 'What it is to be' }, [...new Set([...wishes, ...WISHES])].map((w) => {
            const blind = !this.app.desk.here.heights && BY_HEIGHTS.includes(w), on = wishes.includes(w) && !blind, left = wishes.filter((v) => v !== w);
            return h('button', { class: on ? 'on' : '', 'aria-pressed': String(on), title: blind ? 'The map has no heights of the ground' : '', disabled: blind || on && !left.length, onclick: () => set({ what: `${what}: ${(on ? left : [...wishes, w]).join(', ')}` }) }, capital(w === 'view' ? 'a view' : w));
        }))];
    }

    // ---- what was found -------------------------------------------------------------------------------

    results() {
        const { app } = this, { desk } = app, { asked, here } = desk, { hearing, answer, was, gone, numbers } = asked, out = [];
        if (hearing.kind === 'shade') out.push(this.day(answer));
        const mood = (e) => { const d = e.value === null || e.was === null || e.was === undefined || e.say(e.value) === e.say(e.was) ? 0 : (e.value - e.was) * e.good; return d > 0 ? 'better' : d < 0 ? 'worse' : ''; };
        // Of a way and of a spot the rows say it all, unless there is a before.
        if (was || !['coolWay', 'site'].includes(hearing.kind) && !(hearing.kind === 'wheels' && hearing.options.to)) out.push(h('table#numbers', null, was && h('tr', null, h('th'), h('th', null, 'Before'), h('th', null, 'After')), numbers.map((e) => h('tr', null, h('td', null, e.title), was && h('td', null, e.was === undefined ? '' : e.say(e.was)), h('td', { class: mood(e) }, e.say(e.value))))));
        if (gone) out.push(h('p.quiet', null, gone));
        const rows = rowsOf(here, asked);
        out.push(h('div#found', null, rows.map((r) => this.row(r))));
        const unsure = [...hearing.notes, ...answer.assumed];
        out.push(h('button#how', { 'aria-expanded': String(this.told), onclick: () => { this.told = !this.told; this.render(); } }, `${this.told ? '▾' : '▸'} In words, and how it is reckoned`));
        if (this.told) out.push(h('div#told', null, answer.sentences.map((s) => h('p', null, s)), h('ul#unsure', null, unsure.map((s) => h('li', null, s)))));
        return out;
    }
    row(r) {
        const { board } = this.app, there = r.at || r.lines;
        return h(there ? 'button.find' : 'div.find', { title: r.why || '', onclick: there ? () => board.spot(r) : null },
            h('span', null, h('span', null, r.what), r.detail && h('small', null, r.detail), r.bar !== undefined && h('i.bar', null, h('i', { style: `width:${Math.round(100 * Math.max(0.01, Math.min(1, r.bar)))}%;background:${r.color}` })), r.chips && h('div.marks', null, r.chips.map(([words, tone]) => h(`em.${tone}`, null, words)))),
            r.value && h('b', null, r.value), r.badge && h(`em.badge.${r.tone}`, null, r.badge));
    }
    // How much shade there is by the hour; a click goes to it.
    day(answer) {
        const { app } = this, { desk } = app, now = answer.hours.reduce((a, b) => (Math.abs(b.hour - desk.hour) < Math.abs(a.hour - desk.hour) ? b : a));
        return h('div#hours', { role: 'group', 'aria-label': 'Shade by the hour' }, answer.hours.map((e) => h('button', { class: e === now ? 'on' : '', title: `${e.clock}: ${Math.round(e.shade * 100)}% in the shade`, 'aria-label': e.clock, onclick: () => app.setWhen({ hour: e.hour }) }, h('i', { style: `height:${Math.round(2 + 44 * e.shade)}px` }), h('small', null, e.hour % 2 ? '' : String(e.hour)))));
    }
    /** What goes by the hour, while the hour is moved. */
    renderHour() {
        const { app } = this, { asked } = app.desk;
        if (!asked || asked.hearing.kind !== 'shade') return;
        const old = document.getElementById('hours'), table = document.getElementById('numbers');
        if (!old || !table) return void this.render();
        old.replaceWith(this.day(asked.answer));
        asked.numbers.forEach((e, i) => {
            const cells = table.querySelectorAll('tr')[i + (asked.was ? 1 : 0)].children;
            cells[0].textContent = e.title;
            if (asked.was) cells[1].textContent = e.was === undefined ? '' : e.say(e.was);
            cells[cells.length - 1].textContent = e.say(e.value);
        });
    }

    // ---- the key, on the map -------------------------------------------------------------------------------

    renderKey() {
        const { app } = this, { drawing, el } = app, key = drawing ? keyOf(drawing) : [], box = clear(el.key);
        box.hidden = !key.length;
        const sign = (kind, color, k = {}) => h(`i.${k.dash ? 'dash' : kind}`, { style: k.dash ? `border-color:${color}` : `background:${color}${k.rim && kind === 'dot' ? `;box-shadow:0 0 0 1.5px ${k.rim}` : ''}` });
        for (const k of key) box.append(k.steps ? h('div.steps', null, h('div', null, k.title), k.steps.map(([c, words]) => h('div.key', null, sign(k.kind, c), words))) : h('div.key', null, sign(k.kind, k.color, k), k.title));
    }

    // ---- the changes ------------------------------------------------------------------------------------------

    renderChanges() {
        const { app } = this, { desk, el } = app, more = desk.changes.length > el.changes.querySelectorAll('.line').length, box = clear(el.changes);
        el.undo.disabled = !desk.past.length;
        el.redo.disabled = !desk.future.length;
        box.hidden = !desk.changes.length;
        if (box.hidden) return;
        box.append(h('h3', null, 'Changes'), ...desk.changes.map((c) => h('div.line', { dataset: { change: String(c.id) } },
            h('button.what', { title: 'Show it on the map', onclick: () => app.board.spot(c.segments ? { lines: c.segments } : c.line ? { lines: [c.line] } : { at: c.at }) }, titleOf(c)),
            h('button', { title: 'Take it out', 'aria-label': `Take out: ${titleOf(c)}`, onclick: () => app.busy('Reckoning…', () => { desk.remove(c.id); app.changed(); }) }, '×'))));
        if (more) box.scrollTop = box.scrollHeight;
    }
}
