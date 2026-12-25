// main.js: a place that is asked in words. lib/place answers, bro.geo.view draws the
// answer, lib/terrain3d shows it in 3D; without a file there is a town made in code.

import { clear, h, ids } from '/lib/kit/dom.js';
import { capital } from '/lib/place/words.js';
import { CHANGES, EXAMPLES } from './ask.js';
import { Board } from './board.js';
import { changeOf, titleOf } from './changes.js';
import { Desk, plain } from './desk.js';
import { changeLayers, keyOf } from './looks.js';
import { addressFor, boxAbout, endsOf, example, fetched, FILTER, placeFrom, readFiles } from './open.js';
import { saveMap, saveReport } from './report.js';
import { Space } from './space.js';

const path = require('path');
const settled = () => new Promise((r) => { requestAnimationFrame(() => requestAnimationFrame(() => r())); });
const clockOf = (t) => `${Math.floor(t)}:${String(Math.round(t % 1 * 60)).padStart(2, '0')}`;
const GRADES = { good: 'good to walk', shared: 'walked on the road', poor: 'poor to walk', no: 'closed to those on foot' }, WHEELED = { easy: 'easy in a wheelchair', hard: 'hard in a wheelchair', no: 'closed to wheelchairs' };

class App {
    constructor() {
        this.el = ids('side', 'name', 'open', 'fetch', 'fetch-form', 'fetch-at', 'fetch-wide', 'fetch-note', 'ask-form', 'ask', 'part', 'changes', 'answer', 'stage', 'map', 'was-box', 'was', 'split', 'over', 'marks', 'land', 'tools', 'compare', 'terrain', 'hint', 'space', 'card', 'when', 'scale', 'credit', 'note');
        this.desk = new Desk();
        this.comparing = false;
        this.board = new Board(this);
        this.space = new Space(this);
        this.wire();
    }

    async start() {
        const given = (bro.app.argv || []).filter((a) => a && !a.startsWith('-')).map((a) => path.resolve(bro.app.cwd || '.', a));
        if (given.length) await this.openFiles(given);
        if (!this.desk.parts) this.take(example());
    }

    // ---- places ------------------------------------------------------------------------------------

    /** Opens what a Place is made of. */
    take(parts) {
        this.space.close();
        const here = this.desk.open(parts);
        this.comparing = false;
        // A track's ends are where one starts and where one goes.
        if (parts.track) [this.desk.marks.a, this.desk.marks.b] = endsOf(parts.track).map((p) => (here.surface.within(...here.surface.xy(p)) ? p : null));
        this.board.use('look');
        this.board.fit(here.box);
        this.refresh();
        return here;
    }
    openFiles(files) {
        return this.busy('Reading…', async () => {
            const parts = await readFiles(files, this.desk.parts ? { box: this.desk.before.box, parts: this.desk.parts } : null);
            this.take(parts);
            this.note(parts.over ? 'It is laid over the place that was open.' : '');
            return this.desk.here;
        }, 'It could not be opened');
    }
    get(at, metres) {
        return this.busy('Asking OpenStreetMap; that may take a minute…', async () => {
            const parts = await fetched(at, metres);
            this.el.fetchForm.hidden = true;
            return this.take(parts);
        }, 'It could not be fetched');
    }
    /** Works on the part of a large map that is in view. */
    workHere() { return this.busy('Putting it in order…', () => this.take({ ...this.desk.parts, bounds: boxAbout(this.board.view.center), cut: true })); }

    // ---- asking and changing --------------------------------------------------------------------------

    /** Does what a sentence says: answers a question, or changes the place. Throws when it is not understood. */
    say(sentence) {
        const { desk } = this, heard = desk.hear(sentence);
        if (heard.act === 'undo' || heard.act === 'redo') this.step(heard.act === 'undo' ? -1 : 1);
        else if (heard.act === 'before') this.compare(true);
        else if (heard.act === '3d') this.space.open();
        else if (heard.act === 'change') this.put(heard.change);
        else {
            desk.question(sentence, heard);
            this.refresh();
            const { answer, hearing } = desk.asked, way = hearing.kind === 'coolWay' ? answer.cool : hearing.kind === 'wheels' ? answer.way || answer.feet : null;
            if (way) this.board.include(desk.here.layer(1, [way.xy], [{}]).bounds);
        }
        return heard;
    }
    /** The same from the page, with what goes wrong said there. */
    ask(sentence) {
        this.el.ask.value = sentence;
        return this.busy('Reckoning…', () => this.say(sentence));
    }
    put(change) {
        this.desk.add(change);
        this.changed();
    }
    change(change) { return this.busy('Reckoning…', () => this.put(change)); }
    step(by) { if (this.desk.step(by)) this.changed(); }
    changed() {
        const { desk } = this;
        if (!desk.changes.length) {
            this.comparing = false;
            this.space.side = 'now';
        }
        this.refresh();
        if (desk.trouble) this.note(`The question has no answer now: ${desk.trouble}.`, 'bad');
        desk.trouble = '';
    }
    compare(on = !this.comparing) {
        if (on && !this.desk.changes.length) throw new RangeError('There is nothing to compare yet: draw a change first');
        this.comparing = on;
        this.space.close();
        this.refresh();
    }
    mark(which, at) {
        this.desk.marks[which] = at;
        this.board.moved();
    }

    // ---- the page -----------------------------------------------------------------------------------------

    /** Shows a note, lets the page draw it, then works; gives null when that fails, and says why. */
    async busy(words, work, failed = '') {
        this.note(words, 'stay');
        await settled();
        try {
            const out = await work();
            if (this.el.note.textContent === words) this.note('');
            return out === undefined ? true : out;
        } catch (e) {
            // What was asked for and cannot be is a RangeError; anything else may be a fault here.
            if (!failed && !(e instanceof RangeError)) console.error(e);
            this.note(`${failed ? `${failed}: ` : ''}${failed ? (e.message || e) : plain(e)}.`, 'bad');
            return null;
        }
    }
    note(text, kind) {
        const { note } = this.el;
        clearTimeout(this.hush);
        note.textContent = text;
        note.hidden = !text;
        note.className = kind === 'bad' ? 'bad' : '';
        if (text && kind !== 'stay') this.hush = setTimeout(() => { note.hidden = true; }, kind === 'bad' ? 12000 : 6000);
    }

    refresh() {
        const { desk, el } = this, { asked, here, before } = desk;
        this.stale = false;
        this.drawing = asked ? asked.answer.drawing(asked.hearing.draw) : null;
        this.more = changeLayers(desk.changes);
        const { track } = desk.parts, way = track ? [{ data: track, as: 'route', stroke: '#6b4fa0', width: 3, title: 'Track' }] : [];
        this.board.show({ here, drawing: this.drawing, more: [...way, ...this.more] }, this.comparing ? { here: before, drawing: asked && asked.was ? asked.was.drawing(asked.hearing.draw) : null, more: way } : null);
        el.compare.disabled = !desk.changes.length;
        el.compare.classList.toggle('on', this.comparing);
        el.name.textContent = here.name || 'A place';
        el.credit.textContent = here.source;
        clear(el.part).hidden = !desk.parts.cut;
        if (desk.parts.cut) el.part.append('Only a part of this map is reckoned.', h('button', { onclick: () => this.workHere() }, 'Take what is in view'));
        this.renderChanges();
        this.renderAnswer();
        this.renderWhen();
        this.space.refresh();
    }

    renderChanges() {
        const { desk } = this, box = clear(this.el.changes), any = desk.changes.length || desk.past.length || desk.future.length;
        box.hidden = !any;
        if (!any) return;
        for (const c of desk.changes) box.append(h('div.line', { dataset: { change: String(c.id) } }, h('span', null, titleOf(c)), h('button', { title: 'Take it out', onclick: () => this.busy('Reckoning…', () => { desk.remove(c.id); this.changed(); }) }, '×')));
        box.append(h('div.line', null, h('span.quiet', null, desk.changes.length ? '' : 'Nothing is changed.'),
            h('button', { id: 'undo', title: 'Ctrl+Z', disabled: !desk.past.length, onclick: () => this.busy('Reckoning…', () => this.step(-1)) }, 'Undo'), h('button', { id: 'redo', title: 'Ctrl+Y', disabled: !desk.future.length, onclick: () => this.busy('Reckoning…', () => this.step(1)) }, 'Redo')));
    }

    renderAnswer() {
        const { desk } = this, { asked } = desk, box = clear(this.el.answer), examples = (title, list) => [h('h3', null, title), list.map((s) => h('button.example', { onclick: () => this.ask(s) }, s))];
        box.scrollTop = 0;
        if (!asked) {
            // Those that this place can answer: what they name is there.
            const known = (s) => { try { desk.hear(s); return true; } catch { return false; } };
            box.append(...examples('Ask', EXAMPLES.filter(known)).flat(), ...examples('Change', CHANGES.filter(known)).flat());
            return;
        }
        const { answer, hearing, was, numbers } = asked, { drawing } = this, unsure = [...hearing.notes, ...answer.assumed], { difference } = desk;
        box.append(h('h2', null, capital(drawing.title)), ...answer.sentences.map((s) => h('p', null, s)));
        if (hearing.kind === 'shade' && drawing.subtitle) box.append(h('p', { id: 'at-hour' }, drawing.subtitle));
        if (difference) box.append(h('p.change', null, difference));
        if (was) {
            const mood = (e) => { const d = e.value === null || e.was === null || e.was === undefined || e.say(e.value) === e.say(e.was) ? 0 : (e.value - e.was) * e.good; return d > 0 ? 'better' : d < 0 ? 'worse' : ''; };
            box.append(h('table', null, h('tr', null, h('th'), h('th', null, 'Before'), h('th', null, 'With it')), numbers.map((e) => h('tr', null, h('td', null, e.title), h('td', null, e.was === undefined ? '' : e.say(e.was)), h('td', { class: mood(e) }, e.say(e.value))))));
        }
        const key = keyOf({ under: drawing.under, layers: [...drawing.layers, ...this.more] });
        if (key.length) {
            const sign = (kind, color, k = {}) => h(`i.${k.dash ? 'dash' : kind}`, { style: k.dash ? `border-color:${color}` : `background:${color}${k.rim && kind === 'dot' ? `;box-shadow:0 0 0 1.5px ${k.rim}` : ''}` });
            box.append(h('h3', null, 'On the map'), ...key.map((k) => (k.steps ? h('div', null, h('div', null, k.title), h('div.steps', null, k.steps.map(([c, words]) => h('span.key', null, sign(k.kind, c), words)))) : h('div.key', null, sign(k.kind, k.color, k), k.title))));
        }
        if (unsure.length) box.append(h('h3', null, 'What is unsure'), h('ul#unsure', null, unsure.map((s) => h('li', null, s))));
        box.append(h('div.saves', null,
            h('button', { id: 'save-map', onclick: () => this.choose('Maps|pdf;svg;png', 'map.pdf', (f) => saveMap(desk, desk.asked, f)) }, 'Save map…'), h('button', { id: 'save-report', onclick: () => this.choose('Reports|pdf;html', 'report.pdf', (f) => this.report(f)) }, 'Save report…'),
            h('button', { id: 'more', onclick: () => { desk.asked = null; this.el.ask.value = ''; this.refresh(); } }, 'Other questions')));
    }

    /** The day and hour, where something goes by them. */
    renderWhen() {
        const { desk, space, el } = this, kind = desk.asked && desk.asked.hearing.kind, box = el.when, on = space.on || kind === 'shade' || kind === 'coolWay', own = kind === 'shade' && !space.on;
        box.hidden = !on;
        if (!on || box.contains(document.activeElement)) return;
        const day = h('input', { type: 'date', 'aria-label': 'Day' }), hour = h('input', { type: 'range', 'aria-label': 'Hour', min: own ? 8 : 4, max: own ? 20 : 23, step: own ? 1 : 0.25 }), time = h('b', null, clockOf(desk.hour));
        day.value = desk.day;
        hour.value = String(desk.hour);
        day.addEventListener('change', () => { if (/^\d{4}-\d\d-\d\d$/.test(day.value)) this.busy('Reckoning…', () => this.setWhen({ day: day.value })); });
        hour.addEventListener('input', () => {
            const t = Number(hour.value);
            time.textContent = clockOf(t);
            // A way is looked for when the hand lets go; light and shade go along.
            if (kind === 'coolWay') {
                desk.hour = t;
                space.setWhen();
            } else this.soon(() => this.setWhen({ hour: t }));
        });
        hour.addEventListener('change', () => { if (kind === 'coolWay') this.busy('Reckoning…', () => this.setWhen({ hour: Number(hour.value) })); });
        clear(box).append(day, hour, time);
    }
    // Once a frame, the last one that was asked for.
    soon(work) {
        const waits = !!this.next;
        this.next = work;
        if (!waits) requestAnimationFrame(() => { const f = this.next; this.next = null; f(); });
    }
    setWhen(when) {
        const { desk, space } = this, kind = desk.asked && desk.asked.hearing.kind;
        desk.setWhen(when);
        space.setWhen();
        // In 3D the sun makes the shade; the map is drawn again when one is back on it.
        if (kind === 'shade' && space.on) this.stale = true;
        else if (kind === 'shade' || kind === 'coolWay') this.refresh();
        const time = this.el.when.querySelector('b');
        if (time) time.textContent = clockOf(desk.hour);
    }

    // ---- what is at a place ------------------------------------------------------------------------------------

    lookAt(place, [px, py]) {
        const { desk, board, el } = this, { here } = desk, { surface } = here, [x, y] = surface.xy(place), card = clear(el.card);
        if (!surface.within(x, y)) { card.hidden = true; return; }
        const b = here.buildings[surface.building[surface.at(x, y)]], one = 40075016.7 * Math.cos(place[1] * Math.PI / 180) / (256 * 2 ** board.view.zoom), thing = here.things.filter((t) => t.name && !t.area).map((t) => [Math.hypot(t.x - x, t.y - y), t]).filter(([d]) => d < 12 * one).sort((p, q) => p[0] - q[0])[0];
        const near = here.ways.near(x, y, { within: Math.max(6, 12 * one) }), s = !b && near ? near.piece : null, act = (words, f) => h('button', { onclick: () => { card.hidden = true; f(); } }, words), facts = [];
        if (b) facts.push(`${Math.round(b.high)} m high${b.homes ? `, ${b.homes === 1 ? 'one home' : `${b.homes} homes`}` : ''}`);
        if (s) facts.push(`${capital(GRADES[s.walk.grade])}: ${s.walk.why}.`, `${capital(WHEELED[s.wheels.grade])}: ${s.wheels.why}.`, ...(s.cars && s.traffic ? [`About ${s.traffic.toLocaleString('en-US')} vehicles a day, at ${Math.round(s.speed)} km/h${s.counted ? '' : ' (by its class)'}.`] : []));
        const title = thing ? thing[1].name : b ? b.name || 'A building' : s ? s.name || (s.steps ? 'Steps' : s.cars ? 'A road' : 'A path') : here.spot(x, y), { a, b: end } = desk.marks;
        card.append(h('b', null, capital(title)), ...facts.map((f) => h('p', null, f)), h('div.acts', null,
            act('From here', () => { this.mark('a', place); if (end) this.ask('The coolest way from here to there'); }), act('To here', () => { this.mark('b', place); if (a) this.ask('The coolest way from here to there'); }),
            act('What is near', () => { this.mark('a', place); this.ask('What is within 15 minutes of here?'); }), act('What is seen', () => { this.mark('a', place); this.ask('What is seen from here?'); }),
            b && act('Who sees it', () => this.ask(`Who sees ${b.name || `${place[1].toFixed(6)}, ${place[0].toFixed(6)}`}?`))));
        card.hidden = false;
        card.style.left = `${Math.max(8, Math.min(px + 14, el.stage.clientWidth - 282))}px`;
        card.style.top = `${Math.max(56, Math.min(py + 14, el.stage.clientHeight - card.offsetHeight - 10))}px`;
    }

    // ---- files -------------------------------------------------------------------------------------------------------

    /** Asks for a file and writes it. */
    async choose(filter, name, write) {
        const [file] = [].concat(await showSaveFileDialogAsync(filter, name) || []);
        if (!file) return null;
        const done = await this.busy('Writing…', () => write(file), 'It could not be saved');
        if (done) this.note(`Saved ${path.basename(file)}`);
        return done;
    }
    /** A report of what was asked last, or of several questions. */
    report(file, questions) {
        const { desk } = this, kept = { asked: desk.asked, day: desk.day, hour: desk.hour, moved: desk.moved }, list = [];
        try {
            if (!questions) { if (desk.asked) list.push({ asked: desk.asked, difference: desk.difference }); }
            for (const q of questions || []) {
                const heard = desk.hear(q);
                if (heard.act !== 'ask') throw new RangeError(`"${q}" is not a question`);
                desk.question(q, heard);
                list.push({ asked: desk.asked, difference: desk.difference });
            }
            return saveReport(desk, list, file);
        } finally {
            Object.assign(desk, kept);
        }
    }
    async pick() {
        const files = await showOpenFileDialogAsync(FILTER, true);
        if (files && files.length) await this.openFiles([].concat(files));
    }

    // Says where a request would go before there is one.
    renderFetch() {
        const { el } = this;
        let words = 'Nothing is asked before you press Get it.';
        try {
            const at = placeFrom(el.fetchAt.value), metres = Number(el.fetchWide.value);
            words = `Get it asks ${new URL(addressFor(at, metres)).host} for the map of these ${metres / 1000} km, and tells it only that place.`;
        } catch { /* it is not written yet */ }
        el.fetchNote.textContent = words;
    }

    wire() {
        const { el } = this;
        el.open.addEventListener('click', () => this.pick());
        el.fetch.addEventListener('click', () => {
            el.fetchForm.hidden = !el.fetchForm.hidden;
            this.renderFetch();
            if (!el.fetchForm.hidden) el.fetchAt.focus();
        });
        for (const e of [el.fetchAt, el.fetchWide]) e.addEventListener('input', () => this.renderFetch());
        el.fetchForm.addEventListener('submit', (e) => {
            e.preventDefault();
            let at = null;
            try { at = placeFrom(el.fetchAt.value); } catch (x) { this.note(`${x.message}.`, 'bad'); }
            if (at) this.get(at, Number(el.fetchWide.value));
        });
        el.askForm.addEventListener('submit', (e) => {
            e.preventDefault();
            if (el.ask.value.trim()) this.ask(el.ask.value.trim());
        });
        el.compare.addEventListener('click', () => this.compare());
        el.terrain.addEventListener('click', () => (this.space.on ? this.space.close() : this.busy('Building it…', () => this.space.open())));
        document.addEventListener('keydown', (e) => this.key(e));
        el.stage.addEventListener('dragover', (e) => { if ([...((e.dataTransfer && e.dataTransfer.types) || [])].includes('Files')) e.preventDefault(); });
        el.stage.addEventListener('drop', (e) => {
            const files = e.dataTransfer ? [...e.dataTransfer.files].map((f) => f.path).filter(Boolean) : [];
            if (!files.length) return;
            e.preventDefault();
            this.openFiles(files);
        });
        new ResizeObserver(() => { if (this.desk.parts) this.board.resized(); }).observe(el.stage);
    }
    key(e) {
        const typing = /^(INPUT|SELECT|TEXTAREA)$/.test((document.activeElement || {}).tagName || ''), key = e.key.toLowerCase(), does = (f) => { e.preventDefault(); f(); };
        if (e.ctrlKey || e.metaKey) {
            if (key === 'o') does(() => this.pick());
            else if (typing) return;
            else if (key === 'z') does(() => this.busy('Reckoning…', () => this.step(e.shiftKey ? 1 : -1)));
            else if (key === 'y') does(() => this.busy('Reckoning…', () => this.step(1)));
            return;
        }
        if (key === 'escape') {
            if (typing) document.activeElement.blur();
            else if (this.space.on) this.space.close();
            else this.board.escape();
        } else if (typing) return;
        else if (key === 'enter' && this.board.draft.length) this.board.end();
        else if (key === 't') this.el.terrain.click();
        else if (key === '/') does(() => { this.el.ask.focus(); this.el.ask.select(); });
    }
}

export const app = new App();
export const started = app.start();
started.catch((e) => { console.error(e); app.note(e.message, 'bad'); });

// ---- for agents ----------------------------------------------------------------------------------------------------

const told = () => {
    const { desk } = app, { asked } = desk;
    return asked && {
        asked: asked.said, kind: asked.hearing.kind, title: app.drawing.title, sentences: asked.answer.sentences, unsure: [...asked.hearing.notes, ...asked.answer.assumed], difference: desk.difference,
        numbers: asked.numbers.map((e) => ({ title: e.title, value: e.value, text: e.say(e.value), ...(e.was === undefined ? {} : { before: e.was, beforeText: e.say(e.was) }) })),
    };
};
/** What an agent does here, without the page: README.md. What cannot be done throws, and says why. */
globalThis.place = {
    examples: EXAMPLES, changes: CHANGES,
    /** Files, or nothing for the town made in code. */
    async open(files) {
        await started;
        if (files && files.length) app.take(await readFiles([].concat(files), app.desk.parts ? { box: app.desk.before.box, parts: app.desk.parts } : null));
        else app.take(example());
        return globalThis.place.state();
    },
    /** A question or a change in words. */
    async say(sentence) { await started; app.say(sentence); return told() || globalThis.place.state(); },
    /** A change as data: { kind: 'path' | 'trees', line }, { kind: 'close', at, name, to }, { kind: 'building', at, high, wide, deep, turn, name }, { kind: 'thing', what, at }. */
    async change(change) { await started; app.put(changeOf(change, app.desk.now.streets)); return told() || globalThis.place.state(); },
    async undo() { await started; app.step(-1); return globalThis.place.state(); },
    async redo() { await started; app.step(1); return globalThis.place.state(); },
    /** The places that "here" and "there" mean, [lon, lat]. */
    mark(a, b) { if (a !== undefined) app.mark('a', a); if (b !== undefined) app.mark('b', b); },
    when(when) { app.setWhen(when); return told(); },
    compare(on = true) { app.compare(on); },
    in3d(on = true) { if (on) app.space.open(); else app.space.close(); },
    /** The map of the last answer (.pdf, .svg, .png); in 3D the picture (.pdf, .png, .jpg). */
    saveMap(file) { if (app.space.on) app.space.picture(file); else saveMap(app.desk, app.desk.asked, file); return file; },
    /** A report (.pdf, .html) of the last answer, or of several questions. */
    saveReport(file, questions) { return app.report(file, questions); },
    state() {
        const { desk } = app, { here } = desk;
        return { name: here.name, source: here.source, box: here.box, buildings: here.buildings.length, homes: here.homeCount, streets: here.byStreet(here.ways.pieces).map((e) => e.name), things: here.things.filter((t) => t.name).map((t) => ({ name: t.name, kinds: t.kinds, at: t.at })), changes: desk.changes.map((c) => ({ id: c.id, kind: c.kind, title: titleOf(c) })), day: desk.day, hour: desk.hour, marks: { ...desk.marks }, asked: desk.asked ? desk.asked.said : null, in3d: app.space.on };
    },
};
