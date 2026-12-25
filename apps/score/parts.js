// parts.js — the players at the side: who they are, how loud, and which of them is
// on the page. What is seldom wanted shows for the part that is chosen only.

import { clear, h } from '/lib/kit/dom.js';
import { focusKept, menu } from './tools.js';

const title = (n) => n[0].toUpperCase() + n.slice(1);
/** The instruments by family, for a menu. */
const FAMILIES = [['Keyboard', ['piano', 'electric piano', 'harpsichord', 'celesta', 'organ', 'accordion']], ['Strings', ['violin', 'viola', 'cello', 'double bass', 'strings', 'harp']],
    ['Winds', ['piccolo', 'flute', 'recorder', 'oboe', 'english horn', 'clarinet', 'bass clarinet', 'bassoon', 'soprano sax', 'alto sax', 'tenor sax', 'baritone sax']],
    ['Brass', ['horn', 'trumpet', 'trombone', 'tuba']], ['Voices', ['soprano', 'alto', 'tenor', 'bass', 'voice', 'choir']],
    ['Guitars', ['guitar', 'steel guitar', 'electric guitar', 'bass guitar', 'banjo']], ['Mallets', ['glockenspiel', 'vibraphone', 'marimba', 'xylophone', 'tubular bells', 'timpani']],
    ['Synths', ['lead', 'pad', 'synth bass']]];

export class Parts {
    constructor(host, app) {
        this.host = host;
        this.app = app;
        this.current = 0;
    }

    draw() {
        const { host, app } = this, { score } = app.edit;
        this.current = Math.min(this.current, score.parts.length - 1);
        const top = host.scrollTop, refocus = focusKept(host);
        clear(host);
        score.parts.forEach((part, i) => host.append(this.row(part, i, i === this.current)));
        const add = h('button', { onclick: () => { const r = add.getBoundingClientRect(); this.families(r.left, r.bottom, true, (name) => this.add(name)); } }, '+ Add an instrument');
        host.append(h('div.foot', null, add, h('button', { title: 'Play with the sounds of a SoundFont', onclick: () => app.run('sounds') }, app.player.soundfont ? `Sounds: ${app.player.soundfont.name}` : 'Sounds: built in')));
        host.scrollTop = top;
        refocus();
    }

    row(part, i, on) {
        const { app } = this, { player } = app, small = (text, tip, lit, fn) => h('button.small' + (lit ? '.on' : ''), { title: tip, 'aria-label': `${tip}: ${part.name}`, 'aria-pressed': String(!!lit), onclick: fn }, text);
        const row = h('div.part' + (on ? '.on' : '') + (player.heard(part) ? '' : '.quiet'), { dataset: { part: i } });
        const name = h('div.title', { title: 'Twice to rename', onclick: () => { if (this.current !== i) { this.current = i; this.draw(); } }, ondblclick: () => this.rename(row, part, i) }, part.name);
        const volume = h('input', { type: 'range', min: '0', max: '1', step: '0.01', value: String(part.volume), title: 'Loudness', 'aria-label': `Loudness of ${part.name}` });
        // Heard while it moves; one step to undo when it is let go.
        const was = part.volume, live = () => app.edit.score.parts[i];
        volume.addEventListener('input', () => { live().volume = Number(volume.value); player.mix(); });
        volume.addEventListener('change', () => { const v = Number(volume.value); live().volume = was; app.act((e) => e.setPart(i, { volume: v }), { quiet: true }); });
        row.append(h('div.line', null, name, small('Mute', 'Mute', player.muted.has(part.name), () => { player.toggle(player.muted, part); this.draw(); }), small('Solo', 'Heard alone', player.alone.has(part.name), () => { player.toggle(player.alone, part); this.draw(); })), h('div.line', null, volume));
        if (on) {
            const pan = h('input', { type: 'range', min: '-1', max: '1', step: '0.05', value: String(part.pan === null || part.pan === undefined ? 0 : part.pan), title: 'Left or right', 'aria-label': `Place of ${part.name}` });
            pan.addEventListener('change', () => app.act((e) => e.setPart(i, { pan: Number(pan.value) }), { quiet: true }));
            const which = h('button', { title: 'Change the instrument', disabled: part.percussion, onclick: () => { const r = which.getBoundingClientRect(); this.families(r.left, r.bottom, false, (n) => app.act((e) => e.setPart(i, { instrument: n }))); } }, `Sound: ${title(part.instrument)}`);
            const more = h('button.small', { title: 'Order, remove', onclick: () => { const r = more.getBoundingClientRect(); menu(r.left, r.bottom, [
                i > 0 && ['Up', () => { this.current = i - 1; app.act((e) => e.movePart(i, i - 1)); }], i + 1 < app.edit.score.parts.length && ['Down', () => { this.current = i + 1; app.act((e) => e.movePart(i, i + 1)); }],
                [app.shown === i ? 'Show all the parts' : 'Show only this part', () => app.show(app.shown === i ? null : i)], ['Rename', () => this.rename(row, part, i)], ['Print this part',() => app.printDialog(i)], app.edit.score.parts.length > 1 && ['Remove', () => { app.shown = null; app.choose([]); app.act((e) => e.removePart(i)); }],
            ].filter(Boolean)); } }, '\u22ef');
            row.append(h('div.more', null, h('div.line', null, which, h('span', { style: { flex: '1' } }), more), h('label', { title: 'Where it is heard, from left to right' }, h('span', null, 'Left'), pan, h('span.right', null, 'Right'))));
        }
        return row;
    }
    families(x, y, drums, then) {
        menu(x, y, [...FAMILIES.map(([family, names]) => [family, () => menu(x, y, names.map((n) => [title(n), () => then(n)]))]), ...(drums ? [['Drums', () => then('drums')]] : [])]);
    }
    add(name) {
        const { app } = this, taken = app.edit.score.parts.filter((p) => p.instrument === name).length, i = app.edit.score.parts.length;
        this.current = i;
        app.act((e) => e.addPart({ name: title(name) + (taken ? ` ${taken + 1}` : ''), instrument: name }));
    }
    rename(row, part, i) {
        const field = h('input.title', { value: part.name, 'aria-label': 'Name' }), old = row.querySelector('.title');
        old.replaceWith(field);
        let done = false;
        const finish = (keep) => { if (done) return; done = true; const name = field.value.trim(); if (keep && name && name !== part.name) this.app.act((e) => e.setPart(i, { name })); else this.draw(); };
        field.addEventListener('keydown', (e) => { e.stopPropagation(); if (e.key === 'Enter') finish(true); else if (e.key === 'Escape') finish(false); });
        field.addEventListener('blur', () => finish(true));
        field.focus();
        field.select();
    }
}
