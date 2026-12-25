// main.js — the app: what is chosen, where the next note goes, and the files. What
// changes the music is in edit.js; app.edit has it for an agent too.

import { $, h, rowKeys } from '/lib/kit/dom.js';
import { ask } from '/lib/kit/float.js';
import { prefStore } from '/lib/kit/prefs.js';
import { recentFiles } from '/lib/kit/start.js';
import { actionFor, actions } from './actions.js';
import { upToTheEnd } from './bars.js';
import { Edit } from './edit.js';
import { How } from './how.js';
import { Mixer } from './mixer.js';
import { MARGIN, PAPER, Page, SPACE } from './page.js';
import { Parts } from './parts.js';
import { Keyboard, Player } from './player.js';
import { KEYS, menu, signs, TIMES, Tools } from './tools.js';

const S = bro.score, path = require('path');
const MUSIC = 'Music|musicxml;xml;mxl;mid;midi;abc;txt;score;json', KEEPS = /\.(musicxml|xml|mxl|txt|score|json)$/i;
const same = (a, b) => a.part === b.part && a.bar === b.bar && (a.voice || 0) === (b.voice || 0) && String(a.at) === String(b.at) && a.index === b.index;
/** Who a new score is for, and their parts. */
const FOR = { Piano: ['Piano'], 'Voice and piano': ['Voice', 'Piano'], 'Voice, with chords': ['Voice'], 'Four voices': ['Soprano', 'Alto', 'Tenor', 'Bass'], Guitar: ['Guitar'], Violin: ['Violin'], 'Violin and piano': ['Violin', 'Piano'], Flute: ['Flute'], 'String quartet': ['Violin 1', 'Violin 2', 'Viola', 'Cello'] };
const PLAY ='<svg width="14" height="14" viewBox="0 0 14 14"><path d="M3 1.5v11L12.5 7z"/></svg>', STOP = '<svg width="14" height="14" viewBox="0 0 14 14"><path d="M2.5 2.5h9v9h-9z"/></svg>';

class App {
    constructor() {
        this.prefs = prefStore('score.v1', { zoom: 0, size: 'A4', path: '', soundfont: '', style: '', hall: '', target: 0 });
        this.recent = recentFiles('score');
        this.fitting = 1;
        this.edit = new Edit(S.create({ title: 'Untitled', composer: '', parts: ['Piano'], bars: 16, tempo: 100 }));
        this.path = '';
        this.dirty = false;
        this.chosen = [];               // places of notes and rests
        this.bars = null;               // or whole bars: {from, to, parts}
        this.entry = null;              // where the next note goes, while writing
        this.last = null;               // the place of the note written last
        this.value = { base: 4, dots: 0, alter: null };
        this.shown = null;              // the one part on the page
        this.edit.where = () => ({ entry: this.entry, chosen: this.chosen, bars: this.bars, last: this.last, near: this.near });
        this.clip = null;
        this.player = new Player(this);
        this.keyboard = new Keyboard(this);
        this.page = new Page($('#desk'), $('#paper'), this);
        this.tools = new Tools(this);
        this.parts = new Parts($('#parts'), this);
        this.how = new How($('#how'), this);
        this.mixer = new Mixer($('#mixer'), this);
        this.edit.onchange((label, place) => this.changed(label, place));
        this.wire();
    }
    /** The page's size. Unless one was chosen it is the natural one, or as wide as there is room for. */
    get zoom() { return this.prefs.data.zoom || this.fitting; }
    get size() { return PAPER[this.prefs.data.size] ? this.prefs.data.size : 'A4'; }
    get playing() { return this.player.playing; }

    async start() {
        const given = (bro.app.argv || []).find((a) => a && !a.startsWith('-')), { data } = this.prefs, file = given ? path.resolve(bro.app.cwd || '.', given) : data.path;
        if (data.soundfont) { try { this.player.soundfont = S.soundFont(data.soundfont); } catch (_) { this.prefs.set({ soundfont: '' }); } }
        if (file) { try { this.open(file); } catch (e) { if (given) this.say(e.message, true); } }
        this.draw();
        // An empty score is there to be written.
        if (!this.path && !this.edit.score.parts.some((_, i) => [...this.edit.score.events(i)].some((x) => x.event.notes.length))) this.setEntry(this.startPlace());
    }

    wire() {
        // A button does not take the keys from the page.
        document.addEventListener('mousedown', (e) => { this.tabbed = false; if (e.target.closest && e.target.closest('button')) e.preventDefault(); });
        $('#file').addEventListener('click', () => this.fileMenu());
        for (const id of ['print', 'undo', 'redo', 'perform', 'mix']) $(`#${id}`).addEventListener('click', () => this.run(id));
        $('#rewind').addEventListener('click', () => this.toStart());
        $('#play').addEventListener('click', () => this.run('play'));
        $('#keyboard').addEventListener('click', () => this.listen());
        $('#smaller').addEventListener('click', () => this.run('smaller'));
        $('#larger').addEventListener('click', () => this.run('larger'));
        $('#zoom').addEventListener('click', () => this.run('fit'));
        new ResizeObserver(() => this.fit()).observe(this.page.desk);
        $('#keys').addEventListener('click', () => this.run('help'));
        rowKeys('#parts', 'div.title');
        rowKeys('#how', '.decision');
        window.addEventListener('keydown', (e) => this.keydown(e));
        window.addEventListener('beforeunload', (e) => { if (this.dirty && !confirm(`Leave without saving ${this.name}?`)) { e.preventDefault(); return; } this.player.stop(); this.keyboard.stop(); });
        const desk = $('#desk');
        desk.addEventListener('dragover', (e) => { if ([...((e.dataTransfer && e.dataTransfer.types) || [])].includes('Files')) e.preventDefault(); });
        desk.addEventListener('drop', (e) => { const f = e.dataTransfer && [...e.dataTransfer.files][0]; if (f && f.path) { e.preventDefault(); if (this.mayLeave()) this.attempt(() => this.open(f.path)); } });
    }
    keydown(e) {
        // A control that Tab came to has its own keys; the others are the music's.
        if (e.key === 'Tab') this.tabbed = true;
        if (this.tabbed && e.target && (e.target.tagName === 'BUTTON' ? /^(?: |Enter)$/ : e.target.type === 'range' ? /^(?:Arrow|Page|Home|End)/ : /^$/).test(e.key)) return;
        if (e.defaultPrevented || /^(INPUT|SELECT|TEXTAREA)$/.test((e.target && e.target.tagName) || '') && e.target.type !== 'range') return;
        const letter = !e.ctrlKey && !e.metaKey && !e.altKey && /^[a-g]$/i.test(e.key) ? e.key.toUpperCase() : '';
        if (letter) { e.preventDefault(); this.letter(letter, e.shiftKey); return; }
        const action = actionFor(e);
        if (action) { e.preventDefault(); this.run(action.id); }
    }
    run(id) { const a = actions.find((x) => x.id === id); return a && this.attempt(() => a.run(this)); }
    /** Does something; what goes wrong is said at the foot of the window. True when it went well. */
    attempt(fn) { try { const r = fn(); if (r && r.catch) r.catch((e) => this.say(e.message, true)); return true; } catch (e) { this.say(e.message, true); return false; } }
    /** A change of the music, by what is in app.edit. */
    act(fn, how) {
        this.quiet = !!(how && how.quiet);
        const ok = this.attempt(() => fn(this.edit));
        this.quiet = false;
        // What was taken back is a new score, the same to look at: the page goes by that one.
        if (!ok && this.page.view.engraving.score !== this.edit.score) this.draw();
        return ok;
    }
    need() { if (!this.chosen.length) throw new Error('Choose a note first'); return this.chosen; }

    // ---- drawing ------------------------------------------------------------------------

    /** Whether there is anything to save: not when all was undone. */
    get dirty() { return this.clean !== this.edit.text; }
    set dirty(on) { this.clean = on ? null : this.edit.text; }
    changed(label, place) {
        // Back where one was: after undoing a wrong note the right one goes in its place.
        if (place) Object.assign(this, place);
        this.mixer.changed();
        if (this.quiet) { this.player.mix(); this.parts.draw(); this.status(); return; }
        const { score } = this.edit, there = (p) => { try { return !!this.edit.find(p).event; } catch (_) { return false; } };
        this.chosen = this.chosen.filter(there).map((p) => (p.note !== undefined && p.note >= this.edit.find(p).event.notes.length ? Object.assign({}, p, { note: undefined }) : p));
        if (this.bars) { const to = Math.min(this.bars.to, score.bars.length); this.bars = this.bars.from < to && this.bars.parts.every((p) => score.parts[p]) ? Object.assign({}, this.bars, { to }) : null; }
        if (this.entry && (!score.parts[this.entry.part] || this.entry.bar > score.bars.length)) this.entry = null;
        if (this.shown !== null && !score.parts[this.shown]) this.shown = null;
        this.how.changed();
        this.player.stop();
        this.draw();
        if (place && (this.entry || this.chosen[0])) this.page.reveal(this.entry || this.chosen[0]);
    }
    draw() {
        this.page.draw();
        this.parts.draw();
        this.refresh();
    }
    /** What is chosen, and all that goes by it. */
    refresh() {
        document.body.classList.toggle('entering', !!this.entry);
        this.page.paint();
        this.tools.draw();
        this.how.refresh();
        this.status();
    }
    /** A panel at the right, 'how' or 'mixer', shown or put away. */
    panel(name) {
        const on = !this[name].open;
        for (const p of ['how', 'mixer']) this[p].toggle(on && p === name);
        $('#perform').classList.toggle('on', this.how.open);
        $('#mix').classList.toggle('on', this.mixer.open);
        this.tools.draw();
    }
    unchoose() { this.entry = null; this.chosen = []; this.bars = null; this.refresh(); }
    get name() { return this.path ? path.basename(this.path) : this.edit.score.title || 'Untitled'; }
    status() {
        const { score } = this.edit, set = (id, t) => { const e = $(id); if (e.textContent !== t) e.textContent = t; };
        set('#name', this.name + (this.dirty ? ' \u2022' : ''));
        $('#undo').disabled = !this.edit.history.canUndo();
        $('#redo').disabled = !this.edit.history.canRedo();
        set('#zoom', `${Math.round(this.zoom * 100)}%`);
        const at = this.entry || this.chosen[0] || (this.bars && { bar: this.bars.from, at: 0, part: this.bars.parts[0] });
        let where = `${score.bars.length} bars`;
        if (at) {
            const bar = score.bars[Math.min(at.bar, score.bars.length - 1)], beat = S.fraction(at.at || 0).mul(S.fraction(bar.time.unit)).valueOf() + 1;
            where = `${score.parts[at.part].name}, bar ${bar.number}, beat ${Math.round(beat * 100) / 100}`;
            const f = !this.entry && this.chosen.length === 1 && this.edit.find(this.chosen[0]);
            if (f && f.event && f.event.notes.length) where += `: ${f.event.notes.map((n) => S.pitchName(n)).join(' ')}`;
            else if (this.chosen.length > 1) where += `, ${this.chosen.length} chosen`;
        }
        set('#where', where);
        $('#keyboard').classList.toggle('on', this.keyboard.on);
        if (!this.playing) set('#clock', at ? `bar ${score.bars[Math.min(at.bar, score.bars.length - 1)].number}` : 'bar 1');
    }
    say(text, warn) {
        const note = $('#note');
        note.textContent = text;
        note.className = warn ? 'warn' : '';
        clearTimeout(this.noteTimer);
        this.noteTimer = setTimeout(() => { note.textContent = ''; }, warn ? 9000 : 4000);
    }
    said() { this.status(); }
    /** 0 for as wide as there is room for. */
    setZoom(z) { this.prefs.set({ zoom: z && Math.max(0.4, Math.min(3, z)) }); this.draw(); }
    // A panel was opened, or the window made smaller.
    fit() {
        const room = Math.max(0.4, Math.min(1, this.page.room()));
        if (Math.abs(room - this.fitting) < 0.005) return;
        this.fitting = room;
        if (!this.prefs.data.zoom) this.draw();
    }
    /** One part alone on the page, or null for all. */
    show(part) { this.shown = part; this.draw(); }

    // ---- choosing ------------------------------------------------------------------------------

    isChosen(place) { return this.chosen.some((p) => same(p, place) && (p.note === undefined || p.note === place.note)); }
    /** Places instead of what was chosen; 'toggle' adds or takes away, 'range' goes on to them. */
    choose(places, how) {
        this.tools.close();
        if (how === 'toggle') { let list = this.chosen; for (const p of places) list = this.isChosen(p) ? list.filter((q) => !same(q, p)) : list.concat(p); this.chosen = list; }
        else if (how === 'range' && this.chosen.length) this.chosen = this.edit.placesIn(this.edit.span([...this.chosen, ...places]));
        else this.chosen = places;
        this.bars = null;
        if (this.chosen.length) {
            this.entry = null;
            this.parts.current = this.chosen[0].part;
            this.parts.draw();
            const f = places.length === 1 && this.edit.find(places[0]);
            if (f && f.event) this.hear(places[0].note >= 0 ? [f.event.notes[places[0].note]] : f.event.notes, f.part);
        }
        this.refresh();
    }
    chooseBars(bar, part, extend) {
        this.tools.close();
        const b = extend && this.bars ? this.bars : { from: bar, to: bar + 1, parts: [part] }, parts = [];
        for (let p = Math.min(part, ...b.parts); p <= Math.max(part, ...b.parts); p++) parts.push(p);
        this.bars = { from: Math.min(b.from, bar), to: Math.max(b.to, bar + 1), parts };
        this.chosen = [];
        this.entry = null;
        this.parts.current = parts[0];
        this.parts.draw();
        this.refresh();
    }
    chooseAll() { const all = this.edit.score.parts.map((_, i) => i); this.entry = null; this.chosen = []; this.bars = { from: 0, to: this.edit.score.bars.length, parts: all }; this.refresh(); }
    /** The stretch that is chosen, as notes or as bars. */
    get span() { if (this.bars) return this.edit.barsSpan(this.bars.from, this.bars.to, this.bars.parts); return this.edit.span(this.need()); }
    go(by, extend) {
        if (this.entry) {
            const over = this.entry.bar >= this.edit.score.bars.length, to = !over ? this.edit.step(this.entry, by) : by < 0 ? this.lastPlace() : null;
            if (to) { this.entry = to; this.last = null; this.refresh(); this.page.reveal(to); }
            return;
        }
        const from = by > 0 ? this.chosen[this.chosen.length - 1] : this.chosen[0];
        if (!from) { this.choose([this.startPlace()]); return; }
        const at = this.edit.find(from), to = this.edit.step({ part: at.part, bar: at.bar, voice: at.voice, at: String(at.at) }, by);
        if (!to) return;
        this.choose([to], extend ? 'range' : '');
        this.page.reveal(to);
    }
    /** The last note or rest there is, in the voice that is written. */
    lastPlace() {
        const { part, voice = 0 } = this.entry, { bars } = this.edit.score, bar = bars.length - 1, list = this.edit.voiceOf(part, bar, voice).filter((e) => !e.grace), { length } = bars[bar];
        return { part, voice, bar, at: String(length.sub(list.length ? list[list.length - 1].length : length)) };
    }
    toStart() { if (this.playing) { this.player.play(null); return; } const p = { part: this.parts.current, bar: 0, voice: 0, at: '0' }; if (this.entry) this.setEntry(p); else this.choose([p]); this.page.desk.scrollTop = 0; }

    // ---- writing notes ----------------------------------------------------------------------------

    startPlace() {
        if (this.chosen.length) { const f = this.edit.find(this.chosen[0]); return { part: f.part, bar: f.bar, voice: f.voice, at: String(f.at) }; }
        if (this.bars) return { part: this.bars.parts[0], bar: this.bars.from, voice: 0, at: '0' };
        return { part: this.parts.current, bar: 0, voice: 0, at: '0' };
    }
    /** Where the next note goes; null leaves note entry. */
    setEntry(place) {
        this.tools.close();
        const was = this.last;
        this.entry = place;
        this.last = null;
        this.value.alter = null;
        this.bars = null;
        this.chosen = !place && was ? [was] : [];
        this.refresh();
        if (place) this.page.reveal(place);
    }
    setVoice(v) { if (this.entry) { this.entry = Object.assign({}, this.entry, { voice: ((this.entry.voice || 0) >> 2) * 4 + v, at: '0', bar: Math.min(this.entry.bar, this.edit.score.bars.length - 1) }); this.last = null; this.refresh(); } }
    /** Notes, or none for a rest, at the caret with the value that is set. */
    write(notes) {
        const { base, dots } = this.value, at = this.entry;
        const start = this.edit.score.bars[at.bar] && S.fraction(at.at).cmp(this.edit.score.bars[at.bar].length) >= 0 ? { bar: at.bar + 1, at: '0' } : at;
        this.act((e) => {
            const next = e.enter(at, { notes, base, dots });
            this.last = notes.length ? { part: at.part, voice: at.voice || 0, bar: start.bar, at: String(start.at) } : null;
            this.near = notes.length ? notes[notes.length - 1] : this.near;
            this.entry = next;
            this.value.alter = null;
        });
        this.refresh();
        if (this.entry) this.page.reveal(this.entry);
        if (notes.length && this.last) this.hear(notes, at.part);
    }
    letter(name, chord) {
        const { edit } = this, where = this.entry || (this.chosen[0] && this.startPlace());
        if (!where) { this.setEntry(this.startPlace()); this.letter(name, chord); return; }
        const picked = !this.entry && edit.find(this.chosen[0]).event, near = this.entry ? this.near : picked && picked.notes[0];
        const pitch = edit.pitchFor(where, name, near || undefined);
        if (this.entry && this.value.alter !== null) pitch.alter = this.withAccidental(pitch, where, this.value.alter);
        if (chord) {
            const to = this.entry ? this.last : this.chosen[0];
            if (to && this.act((e) => e.addNote(to, pitch))) this.hear(edit.find(to).event.notes, to.part);
            this.value.alter = null;
        } else if (this.entry) this.write([pitch]);
        else if (picked && picked.notes.length && this.act((e) => e.setPitch(this.chosen[0], pitch))) this.hear([pitch], where.part);
        else if (picked && !picked.notes.length && this.act((e) => e.addNote(this.chosen[0], pitch))) this.hear([pitch], where.part);
    }
    // The accidental is as written; the pitch is as it sounds.
    withAccidental(pitch, place, alter) {
        const t = this.edit.partAt(place.part).transpose;
        if (!t) return alter;
        const w = S.shift(pitch, { steps: -t.steps, semitones: -t.semitones });
        return S.shift(Object.assign(w, { alter }), t).alter;
    }
    /** A click on the page while writing. */
    enterAt(hit, chord) {
        const same0 = this.entry && this.entry.part === hit.part && (this.entry.voice || 0) >> 2 === hit.staff;
        const voice = same0 ? this.entry.voice || 0 : hit.staff * 4, place = { part: hit.part, bar: hit.bar, voice, at: String(S.fraction(hit.quarter).div(S.fraction(4))) };
        if (this.value.alter !== null) hit.pitch.alter = this.withAccidental(hit.pitch, place, this.value.alter);
        if (chord) { this.act((e) => e.addNote(place, hit.pitch)); this.refresh(); return; }
        this.entry = place;
        this.write([hit.pitch]);
    }
    /** A key of the MIDI keyboard. */
    key(midi, chord) {
        const part = this.entry ? this.entry.part : this.parts.current, bars = this.edit.score.bars, bar = this.entry ? Math.min(this.entry.bar, bars.length - 1) : 0;
        const pitch = S.spell(midi, bars[bar].key.fifths);
        if (!this.entry) { this.hear([pitch], part); return; }
        if (chord && this.last) { if (this.act((e) => e.addNote(this.last, pitch))) this.hear([pitch], part); } else this.write([pitch]);
    }
    async listen() {
        if (this.keyboard.on) { this.keyboard.stop(); this.status(); return; }
        try { await this.keyboard.start(); this.say(this.keyboard.names.length ? `Listening to ${this.keyboard.names.join(', ')}` : 'No MIDI keyboard is there yet: one plugged in now will be heard'); } catch (e) { this.say(e.message, true); }
        this.status();
    }
    hear(notes, part) { const p = this.edit.score.parts[part]; if (p && notes.length) this.attempt(() => this.player.say(notes.filter(Boolean).map((n) => ({ step: n.step, alter: n.alter, octave: n.octave })), p)); }

    setValue(base) { this.value = { base, dots: 0, alter: this.value.alter }; if (!this.entry && this.chosen.length) this.act((e) => e.setValue(this.chosen, { base })); else this.refresh(); }
    toggleDot() {
        if (this.entry || !this.chosen.length) { this.value.dots = this.value.dots ? 0 : 1; this.refresh(); return; }
        const { event } = this.edit.find(this.need()[0]);
        if (event && !event.wholeBar) this.act((e) => e.setValue(this.chosen, { base: event.base, dots: event.dots ? 0 : 1 }));
    }
    enterRest() { if (this.entry) this.write([]); else this.remove(); }
    accidental(alter) { if (this.entry) { this.value.alter = this.value.alter === alter ? null : alter; this.refresh(); } else this.act((e) => e.alter(this.need(), alter)); }
    tuplet(n) {
        if (!this.entry) { this.act((e) => e.tuplet(this.need()[0], n)); return; }
        // While writing: over the value that is set, the caret on its first note.
        const { base, dots } = this.value, at = this.entry;
        this.act((e) => {
            e.change('Tuplet', () => { e.enter(at, { notes: ['C4'], base, dots }); e.tuplet(at, n); const { event } = e.find(at); this.value = { base: event.base, dots: event.dots, alter: null }; event.notes = []; });
            this.entry = Object.assign({}, at);
        });
        this.refresh();
    }
    move(by) { if (this.entry && this.last) { const { last } = this; if (this.act((e) => e.move(last, by))) { const f = this.edit.find(last); this.near = f.event.notes[f.event.notes.length - 1]; this.hear(f.event.notes, last.part); } return; } if (this.act((e) => e.move(this.need(), by)) && this.chosen.length === 1) { const f = this.edit.find(this.chosen[0]); this.hear(f.event.notes, f.part); } }
    tie() {
        if (!this.entry || !this.last) { this.act((e) => e.tie(this.need())); return; }
        // While writing: the same notes again, tied to those before.
        const { last } = this, { notes } = this.edit.find(last).event;
        this.act((e) => e.change('Tie', () => { const { base, dots } = this.value, at = this.entry, next = e.enter(at, { notes, base, dots }); e.tie(last); this.last = { part: at.part, voice: at.voice || 0, bar: at.bar, at: String(at.at) }; this.entry = next; }));
        this.refresh();
    }
    type(kind) { if (this.entry) { const to = this.last || this.entry; this.setEntry(null); this.choose([to]); } if (this.bars && ['lyric', 'chord', 'words'].includes(kind)) this.choose([this.startPlace()]); this.need(); this.tools.type(kind); }

    // ---- stretches ------------------------------------------------------------------------------------

    remove(back) {
        if (this.entry) {
            // While writing: back over the note before the caret.
            if (!back) return;
            const over = this.entry.bar >= this.edit.score.bars.length, before = this.last || (over ? this.lastPlace() : this.edit.step(this.entry, -1));
            if (before && this.act((e) => e.remove(before))) { this.entry = before; this.last = null; this.refresh(); this.page.reveal(before); }
            return;
        }
        if (this.bars) { const { span } = this; this.act((e) => e.clear(span)); } else this.act((e) => e.remove(this.need()));
    }
    removeBars() { const { span } = this; this.act((e) => e.deleteBars(span.from.bar, span.to.at.n === 0 ? span.to.bar : span.to.bar + 1)); }
    copy(cut) { const { span } = this; this.clip = this.edit.copy(span); if (cut) this.act((e) => e.clear(span)); this.say(cut ? 'Cut' : 'Copied'); }
    paste() { if (!this.clip) throw new Error('Nothing has been copied'); const at = this.entry || this.startPlace(); this.chooseSpan((e) => e.paste(at, this.clip)); }
    repeat() { const { span } = this, bars = this.bars; this.chooseSpan((e) => e.repeat(span), !!bars); }
    chooseSpan(fn, bars) {
        let span = null;
        if (!this.act((e) => { span = fn(e); })) return;
        if (bars) { this.chosen = []; this.bars = { from: span.from.bar, to: span.to.bar + (span.to.at.n ? 1 : 0), parts: span.parts }; this.refresh(); } else { this.entry = null; this.bars = null; this.chosen = this.edit.placesIn(span); this.refresh(); }
        this.page.reveal({ part: span.parts[0], bar: span.from.bar, voice: 0, at: String(span.from.at) });
    }
    leave() {
        const help = document.getElementById('help');
        if (help) help.remove();
        else if (this.playing) this.player.stop();
        else if (this.entry) this.setEntry(null);
        else this.unchoose();
    }

    // ---- playing -------------------------------------------------------------------------------------------

    playOrStop() { if (this.playing) this.player.stop(); else this.player.play(this.entry || this.chosen[0] || this.bars ? this.startPlayAt() : null); }
    startPlayAt() { return this.entry ? (this.entry.bar < this.edit.score.bars.length ? this.entry : null) : this.startPlace(); }
    playingChanged() {
        const b = $('#play');
        b.innerHTML = this.playing ? STOP : PLAY;
        b.setAttribute('aria-label', this.playing ? 'Stop' : 'Play');
        // The view's own colours go first, then those of what is chosen come back.
        if (!this.playing) this.page.view.show(null);
        this.refresh();
        const tick = () => {
            const p = this.player.playback;
            if (!p || p.stopped) { this.status(); return; }
            const at = this.page.view.engraving.at(p.performance, p.position), t = Math.floor(p.position);
            if (at) $('#clock').textContent = `bar ${this.edit.score.bars[at.bar].number}  ${Math.floor(t / 60)}:${String(t % 60).padStart(2, '0')}`;
            requestAnimationFrame(tick);
        };
        if (this.playing) tick();
    }

    // ---- files --------------------------------------------------------------------------------------------------

    mayLeave() { return !this.dirty || confirm(`Leave ${this.name} without saving it?`); }
    /** An empty score with the pen in hand; `of` is what bro.score.create takes. */
    newScore(of = {}) { this.path = ''; this.use(S.create({ title: 'Untitled', parts: ['Piano'], bars: 16, tempo: 100, ...of })); this.setEntry(this.startPlace()); $('#desk').focus(); }
    async newDialog() {
        if (!this.mayLeave()) return;
        const tempo = (v) => Number(v.tempo), a = await ask('New score', [
            { name: 'title', label: 'Title', value: '', hint: 'Untitled' }, { name: 'who', label: 'For', kind: 'choice', value: 'Piano', choices: Object.keys(FOR) },
            { name: 'time', label: 'Time', kind: 'choice', value: '4/4', choices: TIMES.filter((t) => /\d/.test(t)) },
            { name: 'key', label: 'Key', kind: 'choice', value: 'C', choices: [...KEYS.map((k) => [k, signs(`${k} major`)]), ...KEYS.map((k) => { const m = S.keyName({ fifths: S.key(k).fifths, mode: 'minor' }); return [m, signs(m)]; })] },
            { name: 'tempo', label: 'Beats a minute', value: '100' },
        ], 'Begin', (v) => (tempo(v) >= 5 && tempo(v) <= 999 ? null : 'A tempo is 5 to 999 beats a minute'));
        if (a) this.newScore({ title: a.title.trim() || 'Untitled', parts: FOR[a.who], time: a.time, key: a.key, tempo: tempo(a) });
    }
    /** All the music, its chords and signatures moved so that it begins in another key. */
    async transposeDialog() {
        const { mode } = this.edit.score.bars[0].key, minor = mode === 'minor', now = S.keyName(this.edit.score.bars[0].key), keys = KEYS.map((k) => (minor ? S.keyName({ fifths: S.key(k).fifths, mode }) : `${k} major`));
        const a = await ask(`Transpose from ${signs(now)}`, [
            { name: 'to', label: 'To', kind: 'choice', value: keys.find((k) => k === now) || keys[5], choices: keys.map((k) => [k, signs(k)]) },
            { name: 'direction', label: 'Which way', kind: 'choice', value: 'near', choices: [['near', 'The nearest'], ['up', 'Up'], ['down', 'Down']] },
        ], 'Transpose');
        if (a) this.act((e) => e.transform('Transpose', (s) => s.transpose(a)));
    }
    /** A score in the place of this one. Says what had to be mended in it. */
    use(score) {
        this.player.stop();
        Object.assign(this, { chosen: [], bars: null, entry: null, last: null, near: null, shown: null });
        this.parts.current = 0;
        const mended = this.edit.open(score);
        this.dirty = false;
        this.page.desk.scrollTop = 0;
        document.title = `${this.name} - Score`;
        this.status();
        if (mended.length) this.say(mended.length === 1 ? mended[0] : `${mended[0]}, and ${mended.length - 1} more like it`);
        return mended;
    }
    /** Opens MusicXML, .mxl, MIDI, ABC, the text form or JSON. */
    open(file) {
        const score = S.read(file);
        if (!score.title) score.title = path.basename(file).replace(/\.[^.]+$/, '');
        this.path = KEEPS.test(file) ? file : '';
        const mended = this.use(score);
        this.prefs.set({ path: file });
        this.recent.add(file);
        return mended;
    }
    /** Writes the score in the format of the name's ending. MIDI and ABC do not hold all of it, so they are copies. */
    save(file) {
        this.edit.score.write(file);
        this.recent.add(file);
        if (KEEPS.test(file)) { this.path = file; this.dirty = false; this.prefs.set({ path: file }); document.title = `${this.name} - Score`; this.say(`Saved ${this.name}`); }
        else this.say(`Wrote ${path.basename(file)}, a copy: MusicXML or text keeps all of the score`);
        this.status();
        return file;
    }
    /** The last files under the Open button, and the dialog for any other. */
    fileMenu() {
        const files = this.recent.files.filter((f) => f !== this.path), r = $('#file').getBoundingClientRect(), row = (title, id, key) => [title, () => this.run(id), key];
        return menu(r.left, r.bottom + 4, [row('New\u2026', 'new', 'Ctrl+N'), row('Open\u2026', 'open', 'Ctrl+O'), row('Save', 'save', 'Ctrl+S'), row('Save as\u2026', 'saveAs', 'Ctrl+Shift+S'),
            ...(files.length ? [null] : []), ...files.map((f) => [path.basename(f), () => { if (this.mayLeave()) this.attempt(() => this.open(f)); }])]);
    }
    async openDialog() { if (!this.mayLeave()) return; const [file] = await showOpenFileDialogAsync(MUSIC, false) || []; if (file) this.open(file); }
    async saveDialog(as) {
        if (this.path && !as) { this.save(this.path); return; }
        const name = (this.edit.score.title || 'Untitled').replace(/[\\/:*?"<>|]/g, ' ').trim(), file = await showSaveFileDialogAsync('Music|musicxml;mxl;mid;abc;txt;json', this.path || `${name}.musicxml`);
        if (file) this.save(/\.[a-z]+$/i.test(file) ? file : `${file}.musicxml`);
    }
    /** The score, or one part of it, as a PDF: to a path, or as bytes. */
    print(file, part, size) {
        const paper = PAPER[size] ? size : this.size, [width, height] = PAPER[paper], score = upToTheEnd(this.edit.score), alone = part !== null && part !== undefined;
        const e = score.engrave({ width, height, space: SPACE, margin: MARGIN, parts: alone ? [part] : undefined, partNames: !alone });
        const sheets = h('div#print-sheets');
        sheets.innerHTML = e.pages.map((p, i) => `<div style="width:${width}px;height:${height}px;overflow:hidden${i + 1 < e.pages.length ? ';break-after:page' : ''}">${e.svg(i)}</div>`).join('');
        document.body.append(sheets);
        try {
            return bro.pdf.print(sheets, Object.assign({ size: paper, margins: 0, title: score.title + (alone ? `, ${score.parts[part].name}` : '') }, score.composer ? { author: score.composer } : null, file ? { path: file } : null));
        } finally { sheets.remove(); }
    }
    async printDialog(part) {
        const base = (this.edit.score.title || 'Score') + (part === null ? '' : ` - ${this.edit.score.parts[part].name}`), file = await showSaveFileDialogAsync('PDF|pdf', `${base.replace(/[\\/:*?"<>|]/g, ' ').trim()}.pdf`);
        if (!file) return;
        const to = /\.pdf$/i.test(file) ? file : `${file}.pdf`;
        this.print(to, part);
        this.say(`Printed ${path.basename(to)}`);
    }
    async chooseSounds() {
        if (this.player.soundfont) { this.player.soundfont = null; this.prefs.set({ soundfont: '' }); this.parts.draw(); this.mixer.changed(); return; }
        const [file] = await showOpenFileDialogAsync('SoundFont|sf2;sf3', false) || [];
        if (!file) return;
        this.player.soundfont = S.soundFont(file);
        this.prefs.set({ soundfont: file });
        this.parts.draw();
        this.mixer.changed();
    }
}

export const app = new App();
export const started = app.start();
$('#play').innerHTML = PLAY;
// For an agent on the running app (bro-ctl): scoreApp.edit has every operation.
globalThis.scoreApp = app;
