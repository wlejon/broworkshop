// main.js: a place and what can be known of it. lib/place answers, bro.geo.view draws the
// answer, lib/terrain3d shows it in 3D. The panel's buttons (panel.js), the box for words
// (ask.js) and `globalThis.place` all put their questions through the desk (desk.js).

import { clear, h, ids } from '/lib/kit/dom.js';
import { ask as dialog, menu } from '/lib/kit/float.js';
import { recentFiles, startScreen } from '/lib/kit/start.js';
import { Lost } from '/lib/kit/plainly.js';
import { wordsBox } from '/lib/kit/words.js';
import { capital, far, minutes } from '/lib/place/words.js';
import { CHANGES, EXAMPLES } from './ask.js';
import { Where } from './wishes.js';
import { Board } from './board.js';
import { changeOf, titleOf } from './changes.js';
import { Desk, plain } from './desk.js';
import { askWhere } from './get.js';
import { changeLayers } from './looks.js';
import { boxAbout, endsOf, example, fetched, FILTER, readFiles } from './open.js';
import { Panel } from './panel.js';
import { isPlace, readPlaceFile, writePlace } from './placefile.js';
import { saveMap, saveReport } from './report.js';
import { Space } from './space.js';
import { FIRST, questionOf, settingsOf } from './views.js';

const fs = require('fs'), path = require('path');
const settled = () => new Promise((r) => { requestAnimationFrame(() => requestAnimationFrame(() => r())); });
const clockOf = (t) => `${Math.floor(t)}:${String(Math.round(t % 1 * 60)).padStart(2, '0')}`;
const fileOf = (name) => name.replace(/[\\/:*?"<>|]/g, ' ').trim() || 'place';
const GRADES = { good: ['Good', 'good'], shared: ['On the road', 'so'], poor: ['Poor', 'so'], no: ['Closed', 'bad'] }, WHEELED = { easy: ['Easy', 'good'], hard: ['Hard', 'so'], no: ['Closed', 'bad'] };

class App {
    constructor() {
        this.el = ids('start', 'side', 'name', 'open', 'save', 'export', 'part', 'ask', 'views', 'answer', 'changes', 'stage', 'map', 'was-box', 'was', 'split', 'over', 'marks', 'land', 'tools', 'undo', 'redo', 'compare', 'terrain', 'hint', 'space', 'card', 'when', 'scale', 'key', 'credit', 'note');
        this.desk = new Desk();
        this.recent = recentFiles('place');
        this.file = null;
        // Where changes that no file has are kept until the next time.
        this.draft = path.join(bro.app.configDir || require('os').tmpdir(), 'unsaved.place');
        this.view = null;             // which of VIEWS is open, and what each is set to
        this.kept = {};
        this.comparing = false;
        this.drawing = null;
        this.more = [];
        this.board = new Board(this);
        this.space = new Space(this);
        this.panel = new Panel(this);
        this.words = wordsBox(this.el.ask, { suggest: [], run: async (text) => { if (!await this.ask(text)) throw new Error('not done'); } });
        this.wire();
    }

    async start() {
        const given = (bro.app.argv || []).filter((a) => a && !a.startsWith('-')).map((a) => path.resolve(bro.app.cwd || '.', a));
        if (given.length) await this.openFiles(given);
        if (!this.desk.parts) this.renderStart();
    }

    // ---- places ------------------------------------------------------------------------------------

    /** Before anything is open. */
    renderStart() {
        const { el } = this, draft = fs.existsSync(this.draft);
        startScreen(el.start, {
            begin: [...(draft ? [['Go on where you left off', () => this.goOn()]] : []), ['Get a town…', () => this.pickPlace()], ['Open a file…', () => this.pick()]],
            recent: this.recent.files, open: (f) => this.openFiles([f]), examples: [['Middleham, a town made up', () => this.openExample()]],
        });
        el.start.prepend(h('h1', null, 'Place'), h('p', null, 'Shade, noise, ways on foot and in a wheelchair, and what a change would do'));
    }

    /** Opens what a Place is made of; `state` is what a file has besides. */
    take(parts, { file = null, state = null } = {}) {
        this.space.close();
        const { el, desk } = this, here = desk.open(parts);
        Object.assign(this, { comparing: false, file, view: null, kept: {} });
        this.board.lit = null;
        // A track's ends are where one starts and where one goes.
        if (parts.track) [desk.marks.a, desk.marks.b] = endsOf(parts.track).map((p) => (here.surface.within(...here.surface.xy(p)) ? p : null));
        if (state) desk.restore(state);
        el.start.hidden = true;
        el.side.hidden = el.stage.hidden = false;
        this.board.resized();
        this.board.use('look');
        this.board.fit(here.box);
        if (state && state.at) this.board.view.setView(state.at);
        const { key, settings, said } = state && state.view || {};
        try {
            if (said) desk.question(said);
            else if (key) this.put(key, settings);
        } catch { /* it is shown without its question */ }
        // Those that this place can answer: what they name is there.
        const known = (s) => { try { return desk.hear(s).act !== 'go'; } catch { return false; } };
        this.words.suggest = [...EXAMPLES.filter(known).map((s) => ['', s]), ...CHANGES.filter(known).map((s) => ['Change', s])];
        this.refresh();
        return here;
    }
    /** Opens the town made in code. */
    openExample() { return this.busy('Building it…', async () => { if (await this.mayGo()) this.take(example()); }); }
    async openFiles(files) {
        const { desk } = this, over = desk.parts ? { box: desk.before.box, parts: desk.parts } : null;
        return this.busy('Reading…', async () => {
            const file = files.find(isPlace), parts = file ? null : await readFiles(files, over);
            // What is laid over the open place takes nothing away.
            if (parts && parts.over) return this.layOver(parts);
            if (!await this.mayGo()) return true;
            if (file) this.openPlace(file);
            else {
                this.take(parts);
                files.forEach((f) => this.recent.add(f));
            }
            return desk.here;
        }, 'It could not be opened');
    }
    layOver(parts) {
        const { desk, file } = this, { changes, day, hour } = desk;
        this.take(parts, { file, state: { ...this.state, changes, day, hour, marks: parts.track === desk.parts.track ? desk.marks : undefined } });
        desk.kept = null;
        this.renderName();
        this.keepDraft();
        this.note('Laid over the place that was open');
        return desk.here;
    }
    openPlace(file) {
        const { parts, ...state } = readPlaceFile(file);
        this.take(parts, { file, state });
        this.recent.add(file);
    }
    /** What was not saved the last time; it still is not. */
    goOn() {
        return this.busy('Reading…', () => {
            const { parts, ...state } = readPlaceFile(this.draft);
            this.take(parts, { state });
            this.desk.kept = null;
            this.renderName();
        }, 'It could not be opened');
    }
    async pickPlace() {
        const where = await askWhere();
        if (where && await this.mayGo()) await this.get(where.at, where.metres, where.name);
    }
    get(at, metres, name) {
        return this.busy('Asking OpenStreetMap; that may take a minute…', async () => this.take(await fetched(at, metres, { name })), 'It could not be fetched');
    }
    /** Works on the part of a large map that is in view. */
    async workHere() {
        if (await this.mayGo()) this.busy('Putting it in order…', () => this.take({ ...this.desk.parts, bounds: boxAbout(this.board.view.center), cut: true }));
    }
    /** Whether what is open can be left: asks when it has changes that no file has. Files that are laid over it do not take it away. */
    async mayGo() {
        const { desk } = this;
        if (!desk.parts || !desk.unsaved) return true;
        if (!await dialog(`${this.title} has changes that are not saved`, [], 'Discard them')) return false;
        this.forgetDraft();
        return true;
    }

    // ---- the place as a file ---------------------------------------------------------------------------

    get title() { return this.file ? path.basename(this.file, path.extname(this.file)) : this.desk.here.name || 'A place'; }
    get state() {
        const { asked } = this.desk, { center, zoom } = this.board.view;
        return { view: this.view ? { key: this.view, settings: this.settings, said: asked ? asked.said : '' } : null, at: { center, zoom } };
    }
    async save(file = this.file) {
        if (!file) [file] = [].concat(await showSaveFileDialogAsync('Place|place', `${fileOf(this.title)}.place`) || []);
        if (!file) return null;
        return this.busy('Writing…', () => {
            writePlace(file, this.desk, this.state);
            this.file = file;
            this.desk.kept = this.desk.changes;
            this.forgetDraft();
            this.recent.add(file);
            this.renderName();
            this.note(`Saved ${path.basename(file)}`);
            return file;
        }, 'It could not be saved');
    }
    // Changes that no file has are kept aside a moment after they are made.
    keepDraft() {
        clearTimeout(this.drafting);
        if (!this.desk.unsaved) return void this.forgetDraft();
        this.drafting = setTimeout(() => {
            try {
                fs.mkdirSync(path.dirname(this.draft), { recursive: true });
                writePlace(this.draft,this.desk, this.state);
            } catch (e) { this.note(`Your changes are not kept aside: ${e.message}`, 'bad'); }
        }, 1500);
    }
    forgetDraft() {
        clearTimeout(this.drafting);
        fs.rmSync(this.draft,{ force: true });
    }

    // ---- asking and changing --------------------------------------------------------------------------

    /** What the open view is set to. */
    get settings() { return this.kept[this.view] || FIRST[this.view]; }
    /** Puts a view's question; without all it needs there is no answer yet. */
    put(key, settings) {
        const { desk } = this;
        this.view = key;
        this.kept[key] = settings;
        const question = questionOf(key, settings, desk);
        if (question) desk.put(...question);
        else desk.asked = null;
    }
    /** Opens a view, as it was set last or as `settings` say. */
    look(key, settings = this.kept[key] || FIRST[key]) {
        return this.busy('Reckoning…', () => {
            this.put(key, settings);
            this.board.lit = null;
            this.refresh();
            this.showWay();
        });
    }
    // Brings the ends of a way into view.
    showWay() {
        const { desk: { asked, here }, board } = this, a = asked && asked.answer, way = a && (a.cool || a.way || a.feet);
        if (way) board.include(here.layer(1, [way.xy], [{}]).bounds);
    }
    /** Sets a pin, and asks again when the open view goes by it. */
    pin(which, at) {
        this.desk.marks[which] = at;
        return this.look(this.view);
    }
    turnRound() {
        const { marks } = this.desk;
        [marks.a, marks.b] = [marks.b, marks.a];
        return this.look('way');
    }

    /** Does what a sentence says: answers a question, changes the place, or goes to what it names. Throws when it is not understood. */
    say(sentence) {
        const { desk } = this;
        if (!desk.parts) throw new RangeError('Open a place first');
        let heard, reply = '';
        try { heard = desk.hear(sentence); } catch (e) { desk.begun = e instanceof Where ? e.begun : null; throw e; }
        desk.begun = null;
        if (heard.act === 'undo' || heard.act === 'redo') {
            if (!(heard.act === 'undo' ? desk.past : desk.future).length) throw new RangeError(`There is nothing to ${heard.act}`);
            this.step(heard.act === 'undo' ? -1 : 1);
            reply = heard.act === 'undo' ? 'Undone' : 'Done again';
        } else if (heard.act === 'before') this.compare(true);
        else if (heard.act === '3d') this.space.open();
        else if (heard.act === 'whole') this.board.fit(desk.here.box, { animate: true });
        else if (heard.act === 'zoom') { const { view } = this.board; view.setView({ center: view.center, zoom: view.zoom + heard.by }, { animate: true }); }
        else if (heard.act === 'change') {
            const was = desk.changes.length;
            this.add(...heard.changes);
            this.speakOf(desk.changes.slice(was));
            reply = [...heard.notes, `${heard.changes.length > 3 ?`${heard.changes.length} × ${titleOf(heard.changes[0]).replace(/^New: /, '')}` : desk.changes.slice(was).map((c) => titleOf(c).replace(/^New: /, '')).join('; ')}${heard.at ? /^(?:t?here)$/.test(heard.at) ? ` ${heard.at}` : ` at ${heard.at}` : ''}`].map((s) => s.replace(/\.$/, '')).join('. ');
        } else if (heard.act === 'set') {
            desk.set(heard.changes);
            this.changed();
            this.speakOf(desk.changes.filter((c) => c.id === heard.id));
            reply = heard.say;
        } else if (heard.act === 'difference') {
            if (!desk.changes.length) throw new RangeError('Nothing was changed yet');
            if (!desk.asked) throw new RangeError('Ask first what is to be compared, as in “how loud is it?”');
            reply = desk.difference;
        } else if (heard.act === 'go' || heard.act === 'tell') {
            const { place } = heard;
            if (place) {
                this.goTo(place);
                if (place.at) desk.topic = { name: place.name, at: place.at, named: [...desk.here.things, ...desk.here.buildings].some((t) => t.name === place.name) };
            }
            const spot = heard.act === 'go' && place.at ? desk.here.spot(...desk.here.surface.xy(place.at)) : '';
            reply = heard.say || `${/nearest of/.test(place.note) ? place.note : ''} ${place.name}${spot && !place.name.includes(spot) && !spot.includes(place.name) ? `, ${spot}` : ''}`.trim();
        } else {
            desk.question(heard.again || sentence, heard);
            this.board.lit = null;
            this.refresh();
            this.showWay();
            const { answer: a, hearing } = desk.asked, [first = ''] = a.sentences;
            reply = hearing.kind === 'coolWay' ? `${far(a.quick.metres)}, ${minutes(a.quick.value)} on foot${a.cool.metres > a.quick.metres * 1.02 ? `; with less sun ${far(a.cool.metres)}` : ''}` : first.length < 160 ? first : '';
        }
        heard.reply =[heard.took, reply].filter(Boolean).join(' ').replace(/^./, (c) => c.toUpperCase());
        if (heard.reply) this.note(`${heard.reply.replace(/\.$/, '')}.`, 'said');
        return heard;
    }
    /** What was put in last is "it" in the next sentence. */
    speakOf(changes) {
        const c = changes[changes.length - 1], line = c && (c.line || c.segments && c.segments[0]);
        this.desk.topic = c ? { id: c.id, ids: changes.map((k) => k.id), name: c.name || titleOf(c).replace(/^New: an? /, 'the '), at: c.at || line[Math.floor(line.length / 2)], named: c.kind === 'building' } : null;
    }
    /** The same from the page, with what goes wrong said there. */
    ask(sentence) { return this.busy('Reckoning…', () => this.say(sentence)); }
    goTo({ at, street }) {
        const { here } = this.desk;
        this.space.close();
        this.board.spot(street ? { lines: here.ways.pieces.filter((s) => s.name === street).map((s) => s.xy.map(([x, y]) => here.surface.place(x, y))) } : { at });
    }
    add(...changes) {
        this.desk.add(...changes);
        this.changed();
    }
    change(change) { return this.busy('Reckoning…', () => this.add(change)); }
    step(by) { if (this.desk.step(by)) this.changed(); }
    changed() {
        const { desk } = this;
        if (!desk.changes.length) {
            this.comparing = false;
            this.space.side = 'now';
        }
        this.board.lit = null;
        this.refresh();
        this.keepDraft();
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
            if (!failed && !(e instanceof RangeError || e instanceof Lost)) console.error(e);
            this.note(`${failed ? `${failed}: ` : ''}${failed ? (e.message || e) : plain(e)}.`.replace(/\?\.$/, '?'), 'bad');
            return null;
        }
    }
    note(text, kind) {
        const { note } = this.el;
        clearTimeout(this.hush);
        note.textContent = text;
        note.hidden = !text;
        note.className = kind === 'bad' ? 'bad' : '';
        if (text && kind !== 'stay') this.hush = setTimeout(() => { note.hidden = true; }, kind ? 12000 : 4000);
    }

    refresh() {
        const { desk, el } = this, { asked, here, before } = desk;
        this.stale = false;
        if (asked) {
            // Words set the same views as the buttons do.
            const [key, settings] = settingsOf(asked.hearing);
            this.view = key;
            this.kept[key] = settings;
        }
        this.drawing = asked ? asked.answer.drawing(asked.hearing.draw) : null;
        this.more = changeLayers(desk.changes);
        const { track } = desk.parts, way = track ? [{ data: track, as: 'route', stroke: '#6b4fa0', width: 3, title: 'Track' }] : [];
        this.board.show({ here, drawing: this.drawing, more: [...way, ...this.more] }, this.comparing ? { here: before, drawing: asked && asked.was ? asked.was.drawing(asked.hearing.draw) : null, more: way } : null);
        el.compare.disabled = !desk.changes.length;
        el.compare.classList.toggle('on', this.comparing);
        el.credit.textContent = here.source;
        clear(el.part).hidden = !desk.parts.cut;
        if (desk.parts.cut) el.part.append(h('span', null, 'Part of a larger map'), h('button', { title: 'Work on what the map shows now', onclick: () => this.workHere() }, 'Use this view'));
        this.renderName();
        this.panel.render();
        this.renderWhen();
        this.space.refresh();
    }
    renderName() {
        const { el, desk } = this, unsaved = desk.unsaved ? ' •' : '';
        el.name.textContent = `${this.title}${unsaved}`;
        el.name.title = unsaved ? 'Has changes that are not saved' : this.file || '';
        document.title = `${unsaved ? '• ' : ''}${this.title} – Place`;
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
        const { desk, space, el } = this, kind = desk.asked && desk.asked.hearing.kind;
        desk.setWhen(when);
        space.setWhen();
        // In 3D the sun makes the shade; the map is drawn again when one is back on it.
        if (kind === 'shade' && space.on) this.stale = true;
        else if (kind === 'shade' || kind === 'coolWay') this.refresh();
        if (kind === 'shade') this.panel.renderHour();
        const time = el.when.querySelector('b'), hour = el.when.querySelector('input[type=range]');
        if (time) time.textContent = clockOf(desk.hour);
        if (hour && document.activeElement !== hour) hour.value = String(desk.hour);
    }

    // ---- what is at a place ------------------------------------------------------------------------------------

    /** A click on the map: the next pin of an unfinished way, or what is there. */
    clicked(place, pixel) {
        const { marks, here } = this.desk;
        if (this.view === 'way' && !(marks.a && marks.b) && here.surface.within(...here.surface.xy(place))) return this.pin(marks.a ? 'b' : 'a', place);
        return this.lookAt(place, pixel);
    }
    lookAt(place, [px, py]) {
        const { desk, board, el } = this, { here } = desk, { surface } = here, [x, y] = surface.xy(place), card = clear(el.card);
        if (!surface.within(x, y)) { card.hidden = true; return; }
        const b = here.buildings[surface.building[surface.at(x, y)]], one = 40075016.7 * Math.cos(place[1] * Math.PI / 180) / (256 * 2 ** board.view.zoom), thing = here.things.filter((t) => t.name && !t.area).map((t) => [Math.hypot(t.x - x, t.y - y), t]).filter(([d]) => d < 12 * one).sort((p, q) => p[0] - q[0])[0];
        const near = here.ways.near(x, y, { within: Math.max(6, 12 * one) }), s = !b && near ? near.piece : null, act = (words, f) => h('button', { onclick: () => { card.hidden = true; f(); } }, words), facts = [];
        const fact = (what, value, [badge, tone] = [], why = '') => facts.push(h('div.fact', { title: why }, h('span', null, what), value && h('b', null, value), badge && h(`em.badge.${tone}`, null, badge)));
        if (b) fact('Height', `${Math.round(b.high)} m`);
        if (b && b.homes) fact('Homes', String(b.homes));
        if (s) {
            fact('Walking', '', GRADES[s.walk.grade], capital(s.walk.why));
            fact('Wheelchair', '', WHEELED[s.wheels.grade], capital(s.wheels.why));
            if (s.cars && s.traffic) fact('Traffic', `${s.counted ? '' : 'about '}${s.traffic.toLocaleString('en-US')} a day, ${Math.round(s.speed)} km/h`, [], s.counted ? '' : 'A usual number for a street of its class');
        }
        const title = thing ? thing[1].name : b ? b.name || 'A building' : s ? s.name || (s.steps ? 'Steps' : s.cars ? 'A road' : 'A path') : here.spot(x, y), from = (key, settings) => { this.desk.marks.a = place; this.look(key, settings); };
        card.append(h('b.title', null, capital(title)), ...facts, h('div.acts', null,
            act('Way from here', () => from('way')), act('Way to here', () => { this.desk.marks.b = place; this.look('way'); }),
            act('In reach', () => from('reach', { ...(this.kept.reach || FIRST.reach), homes: false })), act('View from here', () => from('sight', { mode: 'from', to: null })),
            b && act('Who sees it', () => this.look('sight', { mode: 'to', to: b.at }))));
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
        const { desk } = this, kept = { asked: desk.asked, day: desk.day, hour: desk.hour, moved: desk.moved, marks: { ...desk.marks } }, list = [];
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
    menuOpen() {
        const files = this.recent.files.filter((f) => f !== this.file);
        menu(this.el.open, [
            { title: 'Open a file…', key: 'Ctrl+O', run: () => this.pick() }, { title: 'Get a town from OpenStreetMap…', run: () => this.pickPlace() }, { title: 'Middleham, the example', run: () => this.openExample() },
            ...(files.length ? [null, ...files.map((f) => ({ title: path.basename(f), run: () => this.openFiles([f]) }))] : []),
        ]);
    }
    menuExport() {
        const { desk, space } = this, name = fileOf(this.title);
        menu(this.el.export, [
            { title: 'Map…', key: 'PDF, SVG, PNG', run: () => this.choose('Maps|pdf;svg;png', `${name}.pdf`, (f) => saveMap(desk, desk.asked, f)) },
            ...(desk.asked ? [{ title: 'Report…', key: 'PDF, HTML', run: () => this.choose('Reports|pdf;html', `${name} report.pdf`, (f) => this.report(f)) }] : []),
            ...(space.on ? [{ title: '3D picture…', key: 'PDF, PNG, JPG', run: () => this.choose('Pictures|pdf;png;jpg', `${name} 3D.pdf`, (f) => space.picture(f)) }] : []),
            null, { title: 'Save a copy as…', run: () => this.save(null) },
        ]);
    }

    wire() {
        const { el } = this;
        el.open.addEventListener('click', () => this.menuOpen());
        el.save.addEventListener('click', () => this.save());
        el.export.addEventListener('click', () => this.menuExport());
        el.undo.addEventListener('click', () => this.busy('Reckoning…', () => this.step(-1)));
        el.redo.addEventListener('click', () => this.busy('Reckoning…', () => this.step(1)));
        el.compare.addEventListener('click', () => this.compare());
        el.terrain.addEventListener('click', () => (this.space.on ? this.space.close() : this.busy('Building it…', () => this.space.open())));
        document.addEventListener('keydown', (e) => this.key(e));
        document.addEventListener('dragover', (e) => { if ([...((e.dataTransfer && e.dataTransfer.types) || [])].includes('Files')) e.preventDefault(); });
        document.addEventListener('drop', (e) => {
            const files = e.dataTransfer ? [...e.dataTransfer.files].map((f) => f.path).filter(Boolean) : [];
            if (!files.length) return;
            e.preventDefault();
            this.openFiles(files);
        });
        new ResizeObserver(() => { if (this.desk.parts) this.board.resized(); }).observe(el.stage);
    }
    key(e) {
        const typing = /^(INPUT|SELECT|TEXTAREA)$/.test((document.activeElement || {}).tagName || ''), key = e.key.toLowerCase(), does = (f) => { e.preventDefault(); f(); };
        if (document.getElementById('dialog')) return;
        if ((e.ctrlKey || e.metaKey) && key === 'o') return does(() => this.pick());
        if (!this.desk.parts) return;
        if (e.ctrlKey || e.metaKey) {
            if (key === 's') does(() => this.save(e.shiftKey ? null : this.file));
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
        const list = [].concat(files || []), over = app.desk.parts ? { box: app.desk.before.box, parts: app.desk.parts } : null;
        if (list.some(isPlace)) app.openPlace(list.find(isPlace));
        else {
            const parts = list.length ? await readFiles(list, over) : example();
            if (parts.over) app.layOver(parts);
            else app.take(parts);
        }
        return globalThis.place.state();
    },
    /** Keeps the place and its changes as a .place file. */
    async save(file) { await started; writePlace(file, app.desk, app.state); return file; },
    /** A question or a change in words. */
    async say(sentence) { await started; const { reply } = app.say(sentence); return { ...(told() || globalThis.place.state()), reply }; },
    /** A change as data: { kind: 'path' | 'trees', line }, { kind: 'close', at, name, to }, { kind: 'building', at, high, wide, deep, turn, name }, { kind: 'thing', what, at }. */
    async change(change) { await started; app.add(changeOf(change, app.desk.now.streets)); return told() || globalThis.place.state(); },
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
