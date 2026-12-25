// tools.js — what can be done with what is chosen, in a strip over the page: values
// and signs for notes, time and repeats for bars. And the small field that lyrics,
// chords and words are typed into at their place, and menus.

import { clear, h, rowKeys } from '/lib/kit/dom.js';

const S = bro.score;
export const TIMES = ['4/4', '3/4', '2/4', '6/8', '9/8', '12/8', '5/4', 'C', 'C|'], KEYS = ['Db', 'Ab', 'Eb', 'Bb', 'F', 'C', 'G', 'D', 'A', 'E', 'B', 'F#'];
/** 'Bb major' as it is printed. */
export const signs = (text) => text.replace(/b(?= )/g, '\u266d').replace(/#/g, '\u266f');

/** A value as it is written: 1, 2, 4 ... 64. */
export function valueIcon(base) {
    const s = 4.6, head = S.glyph(base >= 4 ? 'noteheadBlack' : base === 2 ? 'noteheadHalf' : 'noteheadWhole', s), x = head.box[2] - 0.12 * s, top = -3.2 * s;
    const stem = base >= 2 ? `<path d="M${x} 0V${top}h${0.13 * s}V0z"/>` : '', flag = base >= 8 ? `<g transform="translate(${x} ${top})"><path d="${S.glyph(`flag${{ 8: '8th', 16: '16th', 32: '32nd', 64: '64th' }[base]}Up`, s).path}"/></g>` : '';
    const up = base >= 2 ? 3.4 * s : 1.9 * s, width = base >= 8 ? 2.4 * s : head.box[2] + 1;
    return `<svg width="${width}" height="20" viewBox="-0.5 ${-up} ${width} 20"><path d="${head.path}"/>${stem}${flag}</svg>`;
}
/** A sign alone, no taller than the strip. */
export function signIcon(name) {
    const g = S.glyph(name, 5), [l, t, r, b] = g.box, k = Math.min(1, 17 / (b - t)), w = (r - l) * k + 2, height = (b - t) * k + 2;
    return `<svg width="${w}" height="${height}" viewBox="${l - 1 / k} ${t - 1 / k} ${w / k} ${height / k}"><path d="${g.path}"/></svg>`;
}

/** Called before a panel is drawn anew; what it gives, called after, puts the focus back on the control that had it. */
export function focusKept(host) {
    const all = () => [...host.querySelectorAll('button, select, input[type="range"]')], named = (e) => e.getAttribute('aria-label') || e.textContent;
    const at = document.activeElement, i = all().indexOf(at);
    if (i < 0) return () => {};
    const name = named(at);
    return () => { const now = all(), one = now.find((e) => named(e) === name) || now[Math.min(i, now.length - 1)]; if (one) one.focus(); };
}

/** A menu at a point of the window: [name, fn, key] entries, null for a line. */
export function menu(x, y, entries) {
    const old = document.getElementById('menu');
    if (old) old.remove();
    const box = h('div#menu', { role: 'menu' }), back = document.activeElement;
    const close = (e) => {
        if (e && box.contains(e.target)) return;
        box.remove();
        if (!e && back && back.focus) back.focus();
        document.removeEventListener('mousedown', close, true);
        document.removeEventListener('keydown', escape, true);
    };
    const escape = (e) => { if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); close(); } };
    for (const e of entries) box.append(e ? h('div.row', { role: 'menuitem', onclick: () => { close(); e[1](); } }, h('span', null, e[0]), e[2] ? h('span.key', null, e[2]) : null) : h('hr'));
    document.body.append(box);
    box.style.left = Math.max(0, Math.min(x, innerWidth - box.offsetWidth - 4)) + 'px';
    box.style.top = Math.max(0, Math.min(y, innerHeight - box.offsetHeight - 4)) + 'px';
    document.addEventListener('mousedown', close, true);
    document.addEventListener('keydown', escape, true);
    rowKeys(box, '.row', { role: 'menuitem' });
    const first = box.querySelector('.row');
    if (first) first.focus();
}

export class Tools {
    constructor(app) {
        this.app = app;
        this.box = document.getElementById('tools');
        this.field = null;
    }

    button(content, title, fn, on) {
        const b = h('button' + (on ? '.on' : ''), { title, 'aria-label': title, onclick: (e) => fn(e, b) });
        if (content[0] === '<') b.innerHTML = content; else b.textContent = content;
        return b;
    }
    under(b, entries) { const r = b.getBoundingClientRect(); menu(r.left, r.bottom + 4, entries); }

    /** Draws the strip for what is chosen now; with nothing chosen, what a note would be written with. */
    draw() {
        const { app, box } = this, { chosen, entry, bars } = app, refocus = focusKept(box);
        clear(box);
        box.classList.toggle('away', app.playing);
        const write = this.button('<svg class="line" viewBox="0 0 20 20"><path d="M3 17l1-4L14 3l3 3L7 16z"/></svg>', entry ? 'Leave note entry (Esc)' : 'Write notes: A to G, or a click on the staff (N)', () => app.setEntry(entry ? null : app.startPlace()), !!entry);
        write.classList.add('write');
        write.append('Write');
        box.append(write, h('i'));
        if (bars) this.forBars(bars); else if (entry || chosen.length) this.forNotes(entry ? [] : chosen); else this.forPiece();
        refocus();
    }

    /** With nothing chosen: what goes for the whole piece. */
    forPiece() {
        const { app, box } = this;
        box.append(h('span.bars', null, 'The piece'), ...this.signature(0, { part: 0, bar: 0, voice: 0, at: '0' }), h('i'),
            this.button('Transpose', 'All the music moved to another key', () => app.run('transpose')));
    }
    /** Time, key and tempo from a bar on. */
    signature(bar, place) {
        const { app } = this, act = (fn) => app.act(fn);
        return [
            this.button('Time', 'Time from here on', (e, x) => this.under(x, [...TIMES.map((t) => [t, () => act((q) => q.setTime(bar, t))]), null, ['Another', () => this.type('time', place)]])),
            this.button('Key', 'Key signature from here on; the notes stay', (e, x) => this.under(x, KEYS.map((k) => [`${signs(`${k} major, ${S.keyName({ fifths: S.key(k).fifths, mode: 'minor' })}`)}`, () => act((q) => q.setKey(bar, k))]))),
            this.button('Tempo', 'Tempo from here on', () => this.type('tempo', place)),
        ];
    }

    forNotes(places) {
        const { app, box } = this, line = () => box.append(h('i'));
        const events = places.map((p) => app.edit.find(p).event).filter(Boolean), sounding = events.filter((e) => e.notes.length);
        const base = app.entry || !places.length ? app.value.base : events[0] && events.every((e) => e.base === events[0].base && !e.wholeBar) ? events[0].base : 0, dots = app.entry ? app.value.dots : events[0] ? events[0].dots : 0;
        for (const [b, name, key] of [[16, 'Sixteenth', 3], [8, 'Eighth', 4], [4, 'Quarter', 5], [2, 'Half', 6], [1, 'Whole', 7]]) box.append(this.button(valueIcon(b), `${name} (${key})`, () => app.setValue(b), b === base));
        box.append(this.button('<svg width="6" height="14" viewBox="0 0 6 14"><circle cx="3" cy="8" r="2.2"/></svg>', 'Dot (.)', () => app.toggleDot(), dots > 0));
        if (app.entry) {
            box.append(this.button(signIcon('restQuarter'), 'Rest (0)', () => app.enterRest()));
            line();
            for (const [a, sign, name, key] of [[1, 'accidentalSharp', 'Sharp', '+'], [0, 'accidentalNatural', 'Natural', '='], [-1, 'accidentalFlat', 'Flat', '-']]) box.append(this.button(signIcon(sign), `${name}, for the next note (${key})`, () => app.accidental(a), app.value.alter === a));
            line();
            box.append(this.button(`Voice ${(app.entry.voice || 0) % 4 + 1}`, 'Another line of notes on the same staff', (e, b) => this.under(b, [0, 1, 2, 3].map((v) => [`Voice ${v + 1}`, () => app.setVoice(v)]))));
            return;
        }
        if (!places.length) return;
        if (sounding.length) {
            line();
            for (const [a, sign, name, key] of [[1, 'accidentalSharp', 'Sharp', '+'], [0, 'accidentalNatural', 'Natural', '='], [-1, 'accidentalFlat', 'Flat', '-']]) box.append(this.button(signIcon(sign), `${name} (${key})`, () => app.accidental(a)));
            line();
            const all = (f) => sounding.every(f), curve = (d) => `<svg width="17" height="8" viewBox="0 0 17 8"><path d="${d}"/></svg>`;
            box.append(this.button(curve('M1 1.5C5 7.5 12 7.5 16 1.5C12 5.6 5 5.6 1 1.5z'), 'Tie (T)', () => app.act((e) => e.tie(app.chosen)), all((e) => e.notes.every((n) => n.tie))));
            if (sounding.length > 1) box.append(this.button(curve('M1 7C5 -0.5 12 -0.5 16 7C12 1.4 5 1.4 1 7z'), 'Slur (S)', () => app.act((e) => e.slur(app.chosen))));
            for (const [name, sign, key] of [['staccato', 'articStaccatoAbove', 'Shift+S'], ['accent', 'articAccentAbove', 'Shift+V'], ['tenuto', 'articTenutoAbove', 'Shift+N'], ['marcato', 'articMarcatoAbove', 'Shift+O'], ['fermata', 'fermataAbove', '']])
                box.append(this.button(signIcon(sign), name[0].toUpperCase() + name.slice(1) + (key ? ` (${key})` : ''), () => app.act((e) => e.toggle(app.chosen, name)), all((e) => (name === 'fermata' ? e.fermata : (e.articulations || []).includes(name)))));
        }
        line();
        box.append(this.button('mf', 'Loudness', (e, b) => this.under(b, [...['pp', 'p', 'mp', 'mf', 'f', 'ff', 'sfz'].map((d) => [d, () => app.act((q) => q.dynamic(app.chosen[0], d))]), null,
            ['Growing', () => app.act((q) => q.hairpin(app.chosen, 'crescendo')), '<'], ['Fading', () => app.act((q) => q.hairpin(app.chosen, 'diminuendo')), '>'], null,
            ['None', () => app.act((q) => { const [p] = app.chosen; q.change('Loudness', () => { q.dynamic(p, null); q.hairpin([p], null); }); })]])),
        this.button('More', 'Tuplets, words, ornaments', (e, b) => this.under(b, this.more())));
    }
    more() {
        const { app } = this, on = (fn) => () => app.act((e) => fn(e, app.chosen)), mark = (name, title) => [title, on((e, c) => e.toggle(c, name))];
        return [
            ['Lyrics', () => this.type('lyric'), 'Ctrl+L'], ['Chord symbol', () => this.type('chord'), 'Ctrl+K'], ['Words', () => this.type('words'), 'Ctrl+T'], null,
            ['Triplet', on((e, c) => e.tuplet(c[0], 3)), 'Ctrl+3'], ['Quintuplet', on((e, c) => e.tuplet(c[0], 5)), 'Ctrl+5'], ['Sextuplet', on((e, c) => e.tuplet(c[0], 6)), 'Ctrl+6'], null,
            mark('trill', 'Trill'), mark('mordent', 'Mordent'), mark('prall', 'Short trill'), mark('turn', 'Turn'), mark('arpeggio', 'Rolled chord'), ['Tremolo', on((e, c) => e.tremolo(c, 3))], ['Pedal', on((e, c) => e.pedal(c))],
            null, ['Other name of the note', on((e, c) => e.respell(c)), 'J'], ['Repeat', () => app.run('repeat'), 'R'],
        ];
    }

    forBars(bars) {
        const { app, box } = this, { score } = app.edit, b = score.bars[bars.from], n = bars.to - bars.from, last = score.bars[bars.to - 1], act = (fn) => app.act(fn);
        const place = { part: bars.parts[0], bar: bars.from, at: 0 };
        box.append(h('span.bars', null, n > 1 ? `Bars ${b.number}\u2013${last.number}` : `Bar ${b.number}`),
            ...this.signature(bars.from),
            this.button('Clef', 'Clef from here on', (e, x) => this.under(x, ['treble', 'bass', 'alto', 'tenor', 'treble8', 'soprano'].map((c) => [c === 'treble8' ? 'Treble, an octave down' : c[0].toUpperCase() + c.slice(1), () => act((q) => q.setClef(place, c))]))));
        box.append(h('i'), this.button('Repeat', 'Repeats and bar lines', (e, x) => this.under(x, [
            [b.repeatStart && last.repeatEnd ? 'Take the repeat away' : 'Repeat these bars', () => act((q) => q.change('Repeat', () => { const on = !(b.repeatStart && last.repeatEnd); q.setBar(bars.from, { repeatStart: on }); q.setBar(bars.to - 1, { repeatEnd: on }); }))],
            ['First ending', () => act((q) => this.endings(q, bars, [1]))], ['Second ending', () => act((q) => this.endings(q, bars, [2]))], ['No ending', () => act((q) => this.endings(q, bars, null))], null,
            ['Double line after', () => act((q) => q.setBar(bars.to - 1, { barline: last.barline === 'double' ? '' : 'double' }))], ['Rehearsal mark', () => this.type('rehearsal')], null,
            ['New line here', () => act((q) => q.setBar(bars.from, { break: b.break === 'system' ? '' : 'system' }))], ['New page here', () => act((q) => q.setBar(bars.from, { break: b.break === 'page' ? '' : 'page' }))],
        ])));
        box.append(this.button('Add', 'Put in bars', (e, x) => this.under(x, [['Before', () => act((q) => q.insertBars(bars.from, n))], ['After', () => act((q) => q.insertBars(bars.to, n))], null, ['Four at the end', () => act((q) => q.insertBars(q.score.bars.length, 4))], ['Upbeat of a quarter', () => act((q) => q.upbeat('1/4'))], ['No upbeat', () => act((q) => q.upbeat(null))]])),
            this.button('Remove', 'Take these bars out (Ctrl+Delete)', () => app.run('removeBars')));
    }
    endings(edit, bars, numbers) { edit.change('Ending', () => { for (let b = bars.from; b < bars.to; b++) edit.setBar(b, { ending: numbers }); }); }

    /**
     * A field at the place it is for. For lyrics a space goes on to the next note
     * and a hyphen goes on within the word.
     */
    type(kind, at = null) {
        const { app } = this, bars = app.bars, place = at || (bars ? { part: bars.parts[0], bar: bars.from, voice: 0, at: '0' } : app.chosen[0]);
        if (!place) return;
        const f = app.edit.find(place), t = app.edit.score.parts[f.part].transpose, pb = app.edit.score.parts[f.part].bars[f.bar], bar = app.edit.score.bars[f.bar];
        if (kind === 'lyric' && !(f.event && f.event.notes.length)) { this.next(place); return; }
        const line = f.event && (f.event.lyrics || []).find((l) => l.verse === 1), tempo = bar.tempos.find((x) => x.at.n === 0), chord = pb.chords.find((c) => c.at.eq(f.at)), words = pb.marks.find((m) => m.kind === 'words' && m.at.eq(f.at) && (m.staff || 0) === f.voice >> 2), mark = bar.marks.find((m) => m.kind === 'rehearsal');
        const now = {
            lyric: line ? line.text + (line.hyphen ? '-' : line.extend ? '_' : '') : '', chord: chord && !t ? chord.text : '', words: words ? words.text : '',
            tempo: tempo ? `${tempo.text ? `${tempo.text} ` : ''}${tempo.bpm}` : '', time: '', rehearsal: mark ? mark.text : '',
        }[kind];
        const hint = { lyric: 'Syllable', chord: 'Am7', words: 'dolce', tempo: 'Allegro 120', time: '7/8 or 2+3/8', rehearsal: 'A' }[kind], spot = app.page.spot(place);
        const put = (text) => app.act((e) => {
            if (kind === 'lyric') e.lyric(place, text);
            else if (kind === 'chord') e.chord(place, text);
            else if (kind === 'words') e.words(place, text);
            else if (kind === 'rehearsal') e.setBar(place.bar, { rehearsal: text });
            else if (kind === 'time') { if (text) e.setTime(place.bar, text); }
            else {
                const m = /^(.*?)\s*(\d+(?:\.\d+)?)?$/.exec(text);
                e.setTempo({ bar: place.bar, at: 0 }, text ? { bpm: m[2] ? Number(m[2]) : tempo ? tempo.bpm : 120, text: m[1] } : null);
            }
        });
        this.ask({ x: spot.x - 10, y: kind === 'lyric' ? spot.y + spot.height + 34 : spot.y - 46 }, now, hint, put, kind === 'lyric' ? () => this.next(place) : null);
    }
    /** The title or the composer, where it is printed. */
    heading(kind) {
        const { app } = this, sheet = app.page.view.pages[0], x = sheet.offsetLeft + (kind === 'title' ? sheet.offsetWidth / 2 - 65 : sheet.offsetWidth * 0.93 - 130);
        this.ask({ x, y: sheet.offsetTop + (kind === 'title' ? 0.05 : 0.09) * sheet.offsetHeight }, app.edit.score[kind], kind === 'title' ? 'Title' : 'Composer', (text) => app.act((e) => e.setTitle({ [kind]: text })), null);
    }
    // A field at a point of the paper. `next`, when there is one, is where a space or a hyphen goes on to.
    ask(at, now, hint, put, next) {
        const { app } = this;
        this.close();
        const field = h('input#typing', { value: now, placeholder: hint, 'aria-label': hint });
        Object.assign(field.style, { left: at.x + 'px', top: at.y + 'px' });
        let done = false;
        const finish = (keep) => { if (done) return false; done = true; const text = field.value.trim(); this.field = null; field.remove(); app.page.desk.focus(); return !keep || text === now || put(text); };
        field.addEventListener('keydown', (e) => {
            e.stopPropagation();
            if (e.key === 'Enter') { e.preventDefault(); finish(true); }
            // Escape ends a line of lyrics: the last syllable stays.
            else if (e.key === 'Escape') { e.preventDefault(); finish(!!next); }
            else if (next && (e.key === ' ' || e.key === '-')) { e.preventDefault(); if (e.key === '-' && field.value) field.value += '-'; if (finish(true)) next(); }
        });
        // Several words at once, pasted or spoken: each to its note.
        if (next) field.addEventListener('input', () => {
            const [, first, rest] = /^\s*([^\s-]+(?:-|\s+))(.*)$/s.exec(field.value) || [];
            if (first === undefined) return;
            field.value = first.trim();
            if (!finish(true)) return;
            next();
            const on = this.field;
            if (!rest.trim()) return;
            if (!on || on === field) { this.app.say(`There is no note left for “${rest.trim()}”`, true); return; }
            on.value = rest;
            on.dispatchEvent(new Event('input'));
        });
        field.addEventListener('blur', () => finish(true));
        this.field = field;
        app.page.paper.append(field);
        field.focus();
        field.select();
    }
    close() { if (this.field) this.field.blur(); }
    /** Goes on with the syllables at the next note of the voice. */
    next(place) {
        const { app } = this;
        let p = app.edit.step(place, 1);
        while (p) { const { event } = app.edit.find(p); if (event && event.notes.length) break; p = app.edit.step(p, 1); }
        if (!p) return;
        app.choose([p]);
        this.type('lyric');
    }
}
