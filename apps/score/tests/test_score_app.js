// The app by its keys, mouse and files. Nothing is played: app.player is silent.
import { check, clickOn, done, eq, frames, press, setValue, shot, test, text, waitFor } from '/lib/kit/test.js';
import { Edit } from '/app/edit.js';
import { app, started } from '/app/main.js';

app.player.silent = true;
const S = bro.score, fs = require('fs'), path = require('path');
const root = path.join(require('os').tmpdir(), 'bro-score-test-' + Date.now()), saved = app.prefs.snapshot();
fs.mkdirSync(root, { recursive: true });
const SHIFT = 0x0001, CTRL = 0x0040;
const notes = () => [...app.edit.score.events(0)].filter((x) => x.event.notes.length).map((x) => x.event.notes.map((n) => S.pitchName(n)).join('+'));
const midis = (score) => [...score.events()].flatMap((x) => x.event.notes.map((n) => S.midiOf(n))).sort((a, b) => a - b);
const row = (name) => { const r = [...document.querySelectorAll('#menu .row')].find((x) => x.firstChild.textContent === name); check(r, `${name} is in the menu`); return r; };

let up = false;
started.then(() => { up = true; });
waitFor(() => up, 'the start');

try {
    test('writing with the keys', () => {
        app.use(S.create({ title: 'Test', parts: ['Violin'], bars: 6 }));
        for (const k of ['n', '4', 'c', 'd', '5', 'e']) press(k);
        press('c', SHIFT);
        eq(notes(), ['C5', 'D5', 'C5+E5']);
        check(document.body.classList.contains('entering') && !document.getElementById('caret').hidden, 'the caret shows');
        press('0');
        press('+');
        press('f');
        eq(notes().pop(), 'F#5');
        press('Backspace');
        eq(notes(), ['C5', 'D5', 'C5+E5']);
        press('z', CTRL);
        eq(notes().length, 4, 'undone');
        press('Escape');
        check(!app.entry && document.getElementById('caret').hidden, 'left');
        eq(app.edit.score.check(), []);
        check(app.dirty && text('#name').includes('\u2022'), 'not saved yet');
    });

    test('tuplets while writing', () => {
        app.use(S.create({ title: 'Test', parts: ['Violin'], bars: 6 }));
        press('n');
        press('5');
        press('3', CTRL);
        for (const k of ['c', 'd', 'e', '5', 'f']) press(k);
        eq([...app.edit.score.events(0)].slice(0, 4).map((x) => String(x.event.length)), ['1/12', '1/12', '1/12', '1/4']);
        press('Escape');
    });

    test('a MIDI keyboard', () => {
        app.use(S.create({ title: 'Test', parts: ['Violin'], bars: 6, key: 'F' }));
        press('n');
        const k = app.keyboard;
        k.message([0x90, 65, 80]); k.message([0x90, 70, 80]); k.message([0x80, 65, 0]); k.message([0x90, 70, 0]);
        k.message([0x90, 72, 80]); k.message([0x80, 72, 0]);
        eq(notes(), ['F4+Bb4', 'C5']);
        press('Escape');
    });

    test('after a wrong note is undone, the right one goes in its place', () => {
        app.use(S.parse('@title Test\n@part Violin\nr:1 | r:1 |]'));
        check(!app.dirty, 'nothing to save');
        app.setEntry({ part: 0, bar: 0, voice: 0, at: '0' });
        for (const k of 'cda') press(k);
        press('z', 0x40);
        eq([app.entry.bar, String(app.entry.at)], [0, '1/2']);
        press('e');
        eq(notes(), ['C5', 'D5', 'E5']);
        for (let i = 0; i < 3; i++) press('z', 0x40);
        eq([String(app.entry.at), app.dirty], ['0', false], 'where it began, and all is as it was saved');
        for (let i = 0; i < 3; i++) press('z', 0x41);
        eq([notes().length, String(app.entry.at), app.dirty], [3, '3/4', true], 'and again');
    });

    test('choosing on the page', () => {
        app.use(S.parse('@title Test\n@part Violin\nC5:4 D5 E5 F5 | G5 A5 B5 C6 |]'));
        frames(2);
        const heads = [...document.querySelectorAll('#paper [data-head]')];
        eq(heads.length, 8);
        const point = (e) => { const r = e.getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; };
        click(...point(heads[1]));
        frames(1);
        eq(app.chosen.map((p) => [p.bar, p.at]), [[0, '1/4']]);
        const tool = (name) => document.querySelector(`#tools [aria-label^="${name}"]`);
        check(tool('Tie') && tool('Staccato'), 'the strip has what can be done with a note');
        shot('chosen');
        press('ArrowUp');
        eq(notes()[1], 'E5');
        press('ArrowRight', SHIFT);
        eq(app.chosen.length, 2);
        press('s');
        eq(app.edit.score.parts[0].bars[0].voices[0][1].slurStart.length, 1);
        press('Escape');
        check(!tool('Tie') && tool('Write'), 'and without one, how to write');
        app.newScore();
        eq([app.entry.bar, app.entry.at], [0, '0'], 'a new score is ready to be written');
        clickOn('#tools .write');
        check(!app.entry, 'or not');
        app.use(S.parse('@title Test\n@part Violin\nC5:4 E5 E5 F5 | G5 A5 B5 C6 |]'));
        app.chooseBars(0, 0);
        press('r');
        eq(app.edit.score.bars.length, 2, 'over the bar after it');
        eq(notes().slice(4), notes().slice(0, 4));
    });

    test('a new score is asked for, moved to another key, and among the last files', () => {
        app.dirty = false;
        const files = app.recent.prefs.snapshot(), pressed = (words, inside) => { const b = [...document.querySelectorAll(`${inside} button`)].find((x) => x.textContent === words); check(b, words); clickOn(b); frames(3); };
        clickOn('#file'); frames(2); clickOn(row('New\u2026')); frames(3);
        textInput('Low River');
        setValue('#ask-who', 'Voice and piano'); setValue('#ask-time', '3/4'); setValue('#ask-key', 'G');
        shot('new');
        pressed('Begin', '#dialog');
        const { score } = app.edit;
        eq([score.title, score.parts.map((p) => p.name), score.bars[0].key.fifths, String(score.bars[0].time.beats ?? 3)], ['Low River', ['Voice', 'Piano'], 1, '3']);
        for (const k of ['g', 'b', 'd']) press(k);
        press('Escape'); press('Escape');
        app.edit.chord({ part: 0, bar: 0, voice: 0, at: '0' }, 'G/B');
        const was = midis(app.edit.score);
        app.unchoose(); pressed('Transpose', '#tools');
        setValue('#ask-to', 'Eb major'); pressed('Transpose', '#dialog');
        eq(midis(app.edit.score), was.map((m) => m - 4), 'the nearest way is down');
        eq([app.edit.score.bars[0].key.fifths, app.edit.score.parts[0].bars[0].chords[0].text], [-3, 'Eb/G']);
        press('z', CTRL);
        eq(midis(app.edit.score), was, 'one step to undo');
        const file = path.join(root, 'low.musicxml');
        app.save(file); app.newScore();
        clickOn('#file'); frames(2);
        clickOn(row('low.musicxml')); frames(3);
        eq([app.path, app.edit.score.title], [file, 'Low River']);
        app.recent.prefs.restore(files);
    });

    test('lyrics from note to note', () => {
        app.use(S.parse('@title Test\n@part Voice\nC5:4 D5 E5 F5 |]'));
        app.choose([{ part: 0, bar: 0, voice: 0, at: '0' }]);
        press('l', CTRL);
        textInput('Glo');
        press('-');
        textInput('ri');
        press(' ');
        textInput('a');
        press('Escape');
        eq([...app.edit.score.events(0)].map((x) => (x.event.lyrics || []).map((l) => l.text + (l.hyphen ? '-' : '')).join()), ['Glo-', 'ri', 'a', '']);
        check(!document.getElementById('typing'), 'the field is gone');
        app.use(S.parse('@title Test\n@part Voice\nC5:4 D5 E5 F5 |]'));
        app.choose([{ part: 0, bar: 0, voice: 0, at: '0' }]);
        press('l', CTRL);
        textInput('Low the ri-ver');
        press('Escape');
        eq([...app.edit.score.events(0)].map((x) => (x.event.lyrics || []).map((l) => l.text + (l.hyphen ? '-' : '')).join()), ['Low', 'the', 'ri-', 'ver'], 'a pasted line');
    });

    test('the page is as wide as there is room for', () => {
        const wide = () => document.querySelector('#paper .sheet').getBoundingClientRect(), desk = () => document.querySelector('#desk').getBoundingClientRect();
        eq(document.querySelector('#zoom').textContent, '100%');
        resize(900, 700);
        waitFor(() => wide().right <= desk().right, 'all of the page is seen');
        check(app.zoom < 1 && app.zoom > 0.6, app.zoom);
        app.run('larger');
        check(wide().right > desk().right, 'larger is as asked for');
        app.run('fit');
        resize(1280, 800);
        waitFor(() => app.zoom === 1, 'natural again');
    });

    test('what cannot be done is said and changes nothing', () => {
        const before = JSON.stringify(app.edit.score);
        app.choose([{ part: 0, bar: 0, voice: 0, at: '0' }]);
        app.run('tie');
        check(document.getElementById('note').className === 'warn' && text('#note'), 'said');
        eq(JSON.stringify(app.edit.score) === before, true);
        check(app.page.view.engraving.score === app.edit.score, 'the page is of the score there is');
    });

    test('parts and the mixer', () => {
        app.use(S.create({ title: 'Test', parts: ['Violin'], bars: 4 }));
        frames(1);
        clickOn('#parts .foot button');
        clickOn(row('Winds'));
        clickOn(row('Flute'));
        eq(app.edit.score.parts.map((p) => p.name), ['Violin', 'Flute']);
        eq(document.querySelectorAll('#parts .part').length, 2);
        clickOn('#parts .part[data-part="0"] .small');
        check(!app.player.heard(app.edit.score.parts[0]) && app.player.heard(app.edit.score.parts[1]), 'the violin is quiet');
        clickOn('#parts .part[data-part="0"] .small');
        const slider = document.querySelector('#parts .part[data-part="1"] input[type=range]');
        slider.value = '0.4';
        slider.dispatchEvent(new Event('input', { bubbles: true }));
        slider.dispatchEvent(new Event('change', { bubbles: true }));
        eq(app.edit.score.parts[1].volume, 0.4);
        app.edit.undo();
        eq(app.edit.score.parts[1].volume, 1);
        app.show(1);
        check(app.page.view.engraving.staves.every((s) => s.part === 1), 'one part on the page');
        app.show(null);
        shot('parts');
    });

    test('files', () => {
        const made = S.parse('@title Tune\n@key G\n@part Violin\nG4:4 A4 B4 D5 | E5:4. F#5:8 G5:2 |]'), want = midis(made);
        for (const ending of ['musicxml', 'mxl', 'mid', 'abc', 'txt', 'json']) {
            app.use(made.clone());
            app.edit.setTitle({ composer: 'Someone' });
            const file = path.join(root, `tune.${ending}`), whole = !['mid', 'abc'].includes(ending);
            app.save(file);
            eq(app.dirty, !whole, `${ending} keeps ${whole ? 'all' : 'not all'} of it`);
            app.open(file);
            eq(midis(app.edit.score), want, ending);
            eq(app.edit.score.check(), [], ending);
            eq(app.path, whole ? file : '', `where ${ending} is saved again`);
        }
    });

    test('printing', () => {
        app.use(S.create({ title: 'Long', parts: ['Violin', 'Piano'], bars: 90 }));
        const file = path.join(root, 'long.pdf');
        app.print(file, null);
        check(fs.readFileSync(file).subarray(0, 5).toString() === '%PDF-', 'a PDF');
        check(app.print(null, 0).length > 1000, 'one part as bytes');
        check(!document.getElementById('print-sheets'), 'nothing is left on the page');
        const pages = (score) => { app.use(score); return bro.pdf.open(new Uint8Array(app.print(null, null))).pageSizes.length; }, long = (more) => { const s = S.create({ title: 'Long', parts: ['Violin', 'Piano'], bars: 90 }); more(new Edit(s)); return s; };
        const all = pages(long(() => {})); check(all > 1, 'music paper is printed whole');
        eq(pages(long((e) => e.enter({ part: 0, bar: 1, at: 0 }, { notes: ['D5'], base: 4 }))), 1, 'the empty bars at the end are not');
        eq(app.edit.score.bars.length, 90, 'they are still in the score');
        eq(pages(long((e) => e.enter({ part: 0, bar: 89, at: 0 }, { notes: ['D5'], base: 4 }))), all);
    });
    test('the title is typed while one writes', () => {
        app.newScore(); frames(2);
        const r = app.page.view.pages[0].getBoundingClientRect(), x = r.left + r.width / 2, y = r.top + r.height * 0.06;
        mouseMove(x, y); click(x, y); frames(1); check(app.tools.field, 'a field'); textInput('Lullaby'); press('Enter'); eq(app.edit.score.title, 'Lullaby'); check(app.entry, 'the pen is still there');
    });

    const DUET = '@title Duet\n@tempo 90\n@part Violin\nC5:4 E5 G5 E5 | A5:2 G5 | F5:4 E5 D5 F5 | E5:1 |]\n@part Cello\nC3:2 G3 | F3 C3 | D3 G2 | C3:1 |]';
    test('how it is played', () => {
        app.prefs.set({ style: '', hall: '', target: 0 });
        app.use(S.parse(DUET));
        frames(1);
        clickOn('#perform');
        check(!document.getElementById('how').hidden && document.getElementById('perform').classList.contains('on'), 'the panel is there');
        const all = document.querySelectorAll('#how .decision').length;
        check(all > 4 && all <= app.how.performance.decisions.length, `${all} decisions`);
        shot('perform');
        const ending = () => app.how.performance.decisions.find((d) => d.rule === 'ending'), was = ending().value;
        clickOn('#how .decision[data-rule="ending"] .small');
        clickOn(row('Less'));
        check(ending().by === 'mark' && ending().value > was, 'a mark in the score has the last word');
        check(app.edit.score.parts.some((p) => p.bars.some((b) => b.marks.some((m) => /^=ending/.test(m.text || '')))), 'and stands there');
        press('z', CTRL);
        eq([ending().by, ending().value], ['style', was], 'undone');
        app.chooseBars(1, 0);
        frames(1);
        check(text('#how .title') === 'Bar 2' && [...document.querySelectorAll('#how .decision')].length < all, 'only what is decided there');
        setValue('#how select', 'plain');
        eq(app.how.performance.style.title, 'As written');
        setValue('#how select', '');
        const file = path.join(root, 'played.mid');
        app.how.midi(file);
        check(S.read(file).parts.length >= 2, 'as MIDI');
        clickOn('#perform');
        check(document.getElementById('how').hidden, 'and put away');
        press('Escape');
    });

    test('the mix', () => {
        app.use(S.parse(DUET));
        frames(1);
        clickOn('#mix');
        clickOn('#mixer .go');
        waitFor(() => app.mixer.result, 'the mix', 120000);
        const m = app.mixer.result;
        eq(m.stems.map((s) => s.name), ['Violin', 'Cello']);
        check(Math.abs(m.loudness.integrated - m.target) < 1.2, `${m.loudness.integrated.toFixed(1)} LUFS`);
        eq(document.querySelectorAll('#mixer .stem').length, 2);
        shot('mix');
        const file = path.join(root, 'mix.wav');
        app.mixer.save(file);
        check(fs.statSync(file).size > m.samples.length, 'a WAV');
        app.act((e) => e.setPart(1, { volume: 0.5 }), { quiet: true });
        check(!app.mixer.result && text('#mixer .go') === 'Make the recording', 'another balance asks for another mix');
        clickOn('#mix');
    });

    test('with Tab: a control keeps its own keys, and the focus when its panel is drawn anew', () => {
        const named = (e) => e.getAttribute('aria-label') || e.textContent, at = () => document.activeElement;
        const to = (name) => { for (let i = 0; i < 80; i++) { if (named(at()).startsWith(name)) return; press('Tab'); frames(1); } throw new Error('Tab does not come to ' + name); };
        const part = app.edit.score.parts[0], { muted } = app.player, was = muted.has(part.name);
        to('Mute: ');
        press('Space');
        check(muted.has(part.name) !== was && !app.playing, 'Space presses the button and plays nothing');
        check(named(at()).startsWith('Mute: '), `the focus stays, not on ${named(at())}`);
        press('Enter');
        eq(muted.has(part.name), was, 'and Enter');
        const { volume } = app.edit.score.parts[0];
        to('Loudness of ');
        press(volume > 0.5 ? 'ArrowLeft' : 'ArrowRight');
        frames(1);
        check(app.edit.score.parts[0].volume !== volume, 'an arrow moves the slider');
        check(named(at()).startsWith('Loudness of '), 'which keeps the focus');
        press('z', CTRL);
        eq(app.edit.score.parts[0].volume, volume, 'one step to undo');
        app.setEntry(app.startPlace());
        to('The score');
        check(getComputedStyle(document.getElementById('caret')).boxShadow !== 'none', 'the caret shows that the page has the focus');
        shot('focus');
        app.setEntry(null);
    });

    test('the list of keys', () => {
        app.run('help');
        const field = document.querySelector('#help input');
        field.value = 'octave';
        field.dispatchEvent(new Event('input', { bubbles: true }));
        eq(document.querySelectorAll('#help .row').length, 2);
        press('Escape');
        check(!document.getElementById('help'), 'closed');
    });
} finally {
    app.dirty = false;
    app.prefs.restore(saved);
    fs.rmSync(root, { recursive: true, force: true });
}

done('score');
