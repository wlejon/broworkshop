// actions.js — what the keys do. The letters A to G write notes and are in main.js.

import { clear, h, rowKeys } from '/lib/kit/dom.js';

const value = (base) => (app) => app.setValue(base);
const toggle = (name) => (app) => app.act((e) => e.toggle(app.need(), name));
const tuplet = (n) => (app) => app.tuplet(n);

export const actions = [
    { id: 'entry', title: 'Write notes, or stop', key: 'n', run: (app) => app.setEntry(app.entry ? null : app.startPlace()) },
    { id: 'sixtyfourth', title: 'Sixty-fourth', key: '1', run: value(64) },
    { id: 'thirtysecond', title: 'Thirty-second', key: '2', run: value(32) },
    { id: 'sixteenth', title: 'Sixteenth', key: '3', run: value(16) },
    { id: 'eighth', title: 'Eighth', key: '4', run: value(8) },
    { id: 'quarter', title: 'Quarter', key: '5', run: value(4) },
    { id: 'half', title: 'Half', key: '6', run: value(2) },
    { id: 'whole', title: 'Whole', key: '7', run: value(1) },
    { id: 'dot', title: 'Dot', key: '.', run: (app) => app.toggleDot() },
    { id: 'rest', title: 'Rest', key: '0', run: (app) => app.enterRest() },
    { id: 'sharp', title: 'Sharp', key: '+', run: (app) => app.accidental(1) },
    { id: 'natural', title: 'Natural', key: '=', run: (app) => app.accidental(0) },
    { id: 'flat', title: 'Flat', key: '-', run: (app) => app.accidental(-1) },
    { id: 'respell', title: 'Other name of the note', key: 'j', run: (app) => app.act((e) => e.respell(app.need())) },
    { id: 'up', title: 'Up along the key', key: 'arrowup', run: (app) => app.move({ steps: 1 }) },
    { id: 'down', title: 'Down along the key', key: 'arrowdown', run: (app) => app.move({ steps: -1 }) },
    { id: 'upHalf', title: 'Up a semitone', key: 'alt+arrowup', run: (app) => app.move({ semitones: 1 }) },
    { id: 'downHalf', title: 'Down a semitone', key: 'alt+arrowdown', run: (app) => app.move({ semitones: -1 }) },
    { id: 'upOctave', title: 'Up an octave', key: 'mod+arrowup', run: (app) => app.move({ octaves: 1 }) },
    { id: 'downOctave', title: 'Down an octave', key: 'mod+arrowdown', run: (app) => app.move({ octaves: -1 }) },
    { id: 'left', title: 'To the note before', key: 'arrowleft', run: (app) => app.go(-1) },
    { id: 'right', title: 'To the next note', key: 'arrowright', run: (app) => app.go(1) },
    { id: 'moreLeft', title: 'Choose the one before too', key: 'shift+arrowleft', run: (app) => app.go(-1, true) },
    { id: 'moreRight', title: 'Choose the next one too', key: 'shift+arrowright', run: (app) => app.go(1, true) },
    { id: 'start', title: 'To the start', key: 'home', run: (app) => app.toStart() },
    { id: 'tie', title: 'Tie', key: 't', run: (app) => app.tie() },
    { id: 'slur', title: 'Slur over what is chosen', key: 's', run: (app) => app.act((e) => e.slur(app.need())) },
    { id: 'staccato', title: 'Staccato', key: 'shift+s', run: toggle('staccato') },
    { id: 'accent', title: 'Accent', key: 'shift+v', run: toggle('accent') },
    { id: 'tenuto', title: 'Tenuto', key: 'shift+n', run: toggle('tenuto') },
    { id: 'marcato', title: 'Marcato', key: 'shift+o', run: toggle('marcato') },
    { id: 'growing', title: 'Growing louder', key: '<', run: (app) => app.act((e) => e.hairpin(app.need(), 'crescendo')) },
    { id: 'fading', title: 'Fading', key: '>', run: (app) => app.act((e) => e.hairpin(app.need(), 'diminuendo')) },
    { id: 'duplet', title: 'Duplet', key: 'mod+2', run: tuplet(2) },
    { id: 'triplet', title: 'Triplet', key: 'mod+3', run: tuplet(3) },
    { id: 'quintuplet', title: 'Quintuplet', key: 'mod+5', run: tuplet(5) },
    { id: 'sextuplet', title: 'Sextuplet', key: 'mod+6', run: tuplet(6) },
    { id: 'septuplet', title: 'Septuplet', key: 'mod+7', run: tuplet(7) },
    { id: 'lyrics', title: 'Lyrics', key: 'mod+l', run: (app) => app.type('lyric') },
    { id: 'chordSymbol', title: 'Chord symbol', key: 'mod+k', run: (app) => app.type('chord') },
    { id: 'words', title: 'Words', key: 'mod+t', run: (app) => app.type('words') },
    { id: 'repeat', title: 'Repeat what is chosen after itself', key: 'r', run: (app) => app.repeat() },
    { id: 'delete', title: 'Delete', key: 'delete', run: (app) => app.remove() },
    { id: 'backspace', title: '', key: 'backspace', run: (app) => app.remove(true) },
    { id: 'removeBars', title: 'Take the bars out', key: 'mod+delete', run: (app) => app.removeBars() },
    { id: 'copy', title: 'Copy', key: 'mod+c', run: (app) => app.copy() },
    { id: 'cut', title: 'Cut', key: 'mod+x', run: (app) => app.copy(true) },
    { id: 'paste', title: 'Paste', key: 'mod+v', run: (app) => app.paste() },
    { id: 'all', title: 'Choose everything', key: 'mod+a', run: (app) => app.chooseAll() },
    { id: 'undo', title: 'Undo', key: 'mod+z', run: (app) => app.edit.undo() },
    { id: 'redo', title: 'Redo', key: 'mod+shift+z', run: (app) => app.edit.redo() },
    { id: 'redoToo', title: '', key: 'mod+y', run: (app) => app.edit.redo() },
    { id: 'play', title: 'Play from here, or stop', key: ' ', run: (app) => app.playOrStop() },
    { id: 'perform', title: 'How it is played', key: 'mod+e', run: (app) => app.panel('how') },
    { id: 'mix', title: 'The mix', key: 'mod+m', run: (app) => app.panel('mixer') },
    { id: 'mixNow', title: '', key: '', run: (app) => app.mixer.run() },
    { id: 'transpose', title: 'Transpose: all the music to another key', key: 'mod+shift+k', run: (app) => app.transposeDialog() },
    { id: 'new', title: 'New score', key: 'mod+n', run: (app) => app.newDialog() },
    { id: 'open', title: 'Open', key: 'mod+o', run: (app) => app.openDialog() },
    { id: 'save', title: 'Save', key: 'mod+s', run: (app) => app.saveDialog(false) },
    { id: 'saveAs', title: 'Save as MusicXML, MIDI, ABC or text', key: 'mod+shift+s', run: (app) => app.saveDialog(true) },
    { id: 'print', title: 'Print to PDF', key: 'mod+p', run: (app) => app.printDialog(null) },
    { id: 'sounds', title: 'Sounds of a SoundFont', key: '', run: (app) => app.chooseSounds() },
    { id: 'larger', title: 'Larger', key: 'mod+=', run: (app) => app.setZoom(app.zoom * 1.15) },
    { id: 'largerToo', title: '', key: 'mod++', run: (app) => app.setZoom(app.zoom * 1.15) },
    { id: 'smaller', title: 'Smaller', key: 'mod+-', run: (app) => app.setZoom(app.zoom / 1.15) },
    { id: 'fit', title: 'Natural size, or as wide as there is room for', key: 'mod+0', run: (app) => app.setZoom(0) },
    { id: 'help', title: 'What the keys do', key: 'f1', run: (app) => help(app) },
    { id: 'leave', title: 'Leave', key: 'escape', run: (app) => app.leave() },
];
const byKey = new Map(actions.filter((a) => a.key).map((a) => [a.key, a]));

/** The name of a key as the table has it. */
export function keyName(e) {
    const digit = /^Digit(\d)$/.exec(e.code || ''), key = digit && !e.shiftKey ? digit[1] : e.key.toLowerCase();
    // What shift is needed for on some keyboard is no other key.
    const plain = key.length === 1 && !/[a-z0-9]/.test(key);
    return `${e.ctrlKey || e.metaKey ? 'mod+' : ''}${e.altKey ? 'alt+' : ''}${e.shiftKey && !plain ? 'shift+' : ''}${key}`;
}
export const actionFor = (e) => byKey.get(keyName(e)) || null;

const SHOWN = { arrowup: '\u2191', arrowdown: '\u2193', arrowleft: '\u2190', arrowright: '\u2192', ' ': 'Space', escape: 'Esc', delete: 'Del', home: 'Home', f1: 'F1' };
function shown(key) {
    const m = /^((?:(?:mod|alt|shift)\+)*)(.*)$/.exec(key), last = m[2];
    return m[1].replace('mod', /Mac/.test(navigator.platform) ? '⌘' : 'Ctrl').replace('alt', 'Alt').replace('shift', 'Shift') + (SHOWN[last] || (last && last[0].toUpperCase() + last.slice(1)));
}

/** All of it in a list that a few letters narrow; a click does it. */
export function help(app) {
    const old = document.getElementById('help');
    if (old) { old.remove(); return; }
    const field = h('input', { placeholder: 'What do you want to do?', 'aria-label': 'Find a key' }), list = h('div.list'), box = h('div#help', null, field, list);
    const all = [{ title: 'A note', keys: 'A to G' }, { title: 'One more in the chord', keys: 'Shift+A to G' }, ...actions.filter((a) => a.title)];
    const draw = () => {
        const t = field.value.trim().toLowerCase();
        clear(list);
        list.append(...all.filter((a) => a.title.toLowerCase().includes(t)).map((a) => h('div.row', { onclick: () => { if (a.run) { box.remove(); app.run(a.id); } } }, h('span', null, a.title), h('span.key', null, a.keys || shown(a.key)))));
    };
    field.addEventListener('input', draw);
    field.addEventListener('keydown', (e) => { e.stopPropagation(); if (e.key === 'Escape' || e.key === 'F1') { box.remove(); app.page.desk.focus(); } });
    draw();
    rowKeys(list, '.row');
    box.addEventListener('keydown', (e) => { if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); box.remove(); app.page.desk.focus(); } });
    document.body.append(box);
    field.focus();
}
