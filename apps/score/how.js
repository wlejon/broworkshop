// how.js — how the piece is played: the style, and what was decided for the bar that is
// chosen, or for all of them, each with its reason. A change is a mark in the score.

import { clear, h } from '/lib/kit/dom.js';
import { RULES, STYLES, overrule, perform, writeMidi } from '/lib/perform/index.js';
import { focusKept, menu } from './tools.js';

const path = require('path');
const CHOICES = { trill: ['main', 'upper'], grace: ['before', 'on'], roll: ['before', 'on'], turn: ['on', 'after'], pedal: ['harmony', 'half'], bow: ['down', 'up'] };
const NAMES = { trill: { main: 'From the note', upper: 'From the note above' }, grace: { before: 'Before the beat', on: 'On the beat' }, roll: { before: 'Before the beat', on: 'On the beat' }, turn: { on: 'At once', after: 'At the end of the note' }, pedal: { harmony: 'Down', half: 'Half down' }, bow: { down: 'Down', up: 'Up' } };
const between = (v, a, b) => Math.round(Math.max(a, Math.min(b, v)) * 1000) / 1000;
const MOST = 150;

/** A decision's number, more (1) or less (-1) of it. */
export function adjusted({ rule, value }, by) {
    if (rule === 'swing') return between(0.5 + (value - 0.5) * (by > 0 ? 1.4 : 0.6), 0.5, 0.75);
    if (rule === 'ending') return between(value * (by > 0 ? 0.8 : 1.2), 0.3, 0.95);
    if (rule === 'level') return between(value + by * 10, 15, 122);
    if (rule === 'touch') return between(value + by * 0.12, 0.3, 1.05);
    if (rule === 'rubato') return between(value * (by > 0 ? 1.5 : 0.6), 0, 1.5);
    return between(value * (by > 0 ? 1.5 : 0.6), -40, 200);
}

export class How {
    constructor(host, app) {
        this.host = host;
        this.app = app;
        this.cache = null;
        this.drawn = '';
    }
    get open() { return !this.host.hidden; }
    get style() { const { style } = this.app.prefs.data; return STYLES[style] ? style : ''; }
    /** The score as it is played now; made anew when the score or the style has changed. */
    get performance() {
        const { score } = this.app.edit;
        if (!this.cache || this.cache.score !== score) this.cache = { score, performance: perform(score, this.style ? { style: this.style } : {}) };
        return this.cache.performance;
    }
    changed() { this.cache = null; this.drawn = ''; if (this.open) this.draw(); }
    toggle(on) { this.host.hidden = on === undefined ? this.open : !on; this.drawn = ''; if (this.open) this.draw(); }
    setStyle(name) { this.app.prefs.set({ style: name }); this.app.player.stop(); this.app.mixer.changed(); this.changed(); }

    /** The bar that is chosen, or null. */
    get bar() { const { entry, chosen, bars } = this.app, at = entry || chosen[0] || (bars && { bar: bars.from }); return at ? Math.min(at.bar, this.app.edit.score.bars.length - 1) : null; }
    /** Drawn again only when another bar is chosen. */
    refresh() { if (this.open && this.drawn !== String(this.bar)) this.draw(); }
    decisions() { const { bar } = this; return this.performance.decisions.filter((d) => bar === null || d.bar === bar); }

    draw() { const refocus = focusKept(this.host); this.fill(); refocus(); }
    fill() {
        const { host, app, bar } = this, top = this.drawn === String(bar) ? host.scrollTop : 0;
        this.drawn = String(bar);
        clear(host);
        let performance;
        try { ({ performance } = this); } catch (e) { host.append(h('div.why.warn', null, e.message)); return; }
        const style = h('select', { 'aria-label': 'Style', title: performance.style.why }, h('option', { value: '' }, this.style ? 'Suggested' : `${performance.style.title} (suggested)`), ...Object.keys(STYLES).map((k) => h('option', { value: k }, STYLES[k].title)));
        style.value = this.style;
        style.addEventListener('change', () => this.setStyle(style.value));
        host.append(h('div.line.named', null, h('span', null, 'Style'), style));
        const list = this.decisions(), { score } = app.edit;
        host.append(h('div.line.head', null, h('span.title', null, bar === null ? 'All bars' : `Bar ${score.bars[bar].number}`),
            bar === null ? null : h('button.small-text', { title: 'This part has the melody in what is chosen', onclick: () => this.lead() }, 'Melody'), bar === null ? null : h('button.small-text', { onclick: () => app.unchoose() }, 'All bars')));
        // A bar that is repeated is decided twice, and marked once.
        const seen = new Set(), rows = list.filter((d) => { const k = `${d.id}@${d.beat}`; return !seen.has(k) && seen.add(k); });
        for (const d of rows.slice(0, MOST)) host.append(this.row(d, bar === null));
        if (rows.length > MOST) host.append(h('div.why', null, `${rows.length - MOST} more: choose a bar to see its own`));
        if (!rows.length) host.append(h('div.why', null, 'Nothing here but what is written'));
        host.append(h('div.foot', null, h('button', { title: 'With this timing, as a MIDI file', onclick: () => app.attempt(() => this.midiDialog()) }, 'Save as MIDI')));
        host.scrollTop = top;
    }
    row(d, numbered) {
        const { app } = this, { score } = app.edit, part = d.part === null || score.parts.length < 2 ? '' : `${score.parts[d.part].name}: `;
        const button = h('button.small', { title: 'Play it otherwise', 'aria-label': `Change: ${d.text}`, onclick: (e) => { e.stopPropagation(); const r = button.getBoundingClientRect(); menu(r.left, r.bottom, this.ways(d)); } }, '\u22ef');
        return h('div.decision' + (d.by === 'mark' ? '.marked' : ''), { dataset: { id: d.id, rule: d.rule }, title: RULES[d.rule], onclick: () => app.page.reveal({ part: d.part === null ? 0 : d.part, bar: d.bar, voice: 0, at: '0' }) },
            h('div.line', null, numbered ? h('span.number', null, String(score.bars[d.bar].number)) : null, h('span.what', null, part + d.text), button), h('div.why', null, d.why));
    }
    /** What can be done with a decision, for a menu. */
    ways(d) {
        const set = (v) => () => this.set(d, v), on = d.value && d.value !== 'off', list = [];
        if (on && CHOICES[d.rule]) for (const c of CHOICES[d.rule]) { if (c !== d.value) list.push([NAMES[d.rule][c], set(c)]); }
        if (on && typeof d.value === 'number') list.push(['More', set(adjusted(d, 1))], ['Less', set(adjusted(d, -1))]);
        if (on && d.rule !== 'bow' && d.rule !== 'level' && d.rule !== 'touch') list.push(['Not at all', set('off')]);
        if (d.by === 'mark' && list.length) list.push(null);
        if (d.by === 'mark') list.push(['As the style has it', set('auto')]);
        return list;
    }
    /** Overrules a decision by a mark in the score: one step to undo. */
    set(d, value) { this.app.act((e) => e.change('Playing', () => { overrule(e.score, d, value); })); }
    /** Gives the melody to the part that is chosen, over the bars that are. */
    lead() {
        const { app, bar } = this, { bars } = app.edit.score, to = app.bars ? app.bars.to : Math.max(bar, ...app.chosen.map((p) => p.bar)) + 1, part = app.bars ? app.bars.parts[0] : app.startPlace().part;
        let length = 0;
        for (let b = bar; b < to; b++) length += bars[b].length.valueOf() * 4;
        this.set({ rule: 'lead', part, bar, beat: 1, from: 0, to: length }, 'on');
    }
    midi(file) { return writeMidi(this.app.edit.score, this.performance, file); }
    async midiDialog() {
        const name = (this.app.edit.score.title || 'Untitled').replace(/[\\/:*?"<>|]/g, ' ').trim(), file = await showSaveFileDialogAsync('MIDI|mid', `${name}.mid`);
        if (!file) return;
        this.midi(/\.midi?$/i.test(file) ? file : `${file}.mid`);
        this.app.say(`Wrote ${path.basename(file)}`);
    }
}
