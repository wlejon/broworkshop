// The editor as a person uses it: a note clicked in, a line typed, one dragged, a slur over notes
// chosen, all undone; and it plays (nothing is sent to a loudspeaker headless).
import { check, clickOn, done, eq, frames, press, q, setValue, shot, test, text, waitFor, waitRealtime } from '/lib/kit/test.js';
import { parse, print } from '/lib/score/score.js';

waitFor(() => globalThis.scoreApp?.page, 'the page'); frames(5);
const app = globalThis.scoreApp, first = app.text, bar = (b, v = 'rh') => app.score.bars[b].voices[v] ?? [];
/** Where on the window a staff's step (half spaces over its middle line) is at an event. */
const spot = (b, v, i, half) => { const n = app.page.pages.findIndex((P) => P.events.some((o) => o.b === b && o.v === v && o.i === i)), o = app.page.pages[n].events.find((x) => x.b === b && x.v === v && x.i === i), V = app.views[n], r = V.over.getBoundingClientRect(); return [r.left + (o.X + 0.6) * V.scale, r.top + (o.Y - half / 2) * V.scale]; };
const at = (...where) => { const [x, y] = spot(...where); mouseMove(x, y); frames(1); click(x, y); frames(2); };

test('it opens on a page, and that page can be written down', () => { eq(app.page.pages.length, 1); eq(print(parse(first)), first); check(q('[data-sign="len:4"]').classList.contains('on'), 'the pen is what is chosen'); });
test('a note clicked is chosen; an arrow moves it, a drag too', () => {
    at(1, 'rh', 0, 5); eq([app.sel.b, app.sel.v, app.sel.t].join(), '1,rh,0'); press('ArrowUp'); frames(1); eq(bar(1)[0].notes[0].p, 40, 'g to a'); press('ArrowDown'); frames(1); eq(bar(1)[0].notes[0].p, 39);
    const [x, y] = spot(1, 'rh', 0, 5), [, to] = spot(1, 'rh', 0, 1); mouseMove(x, y); mouseDown(x, y); mouseMove(x, to); frames(1); mouseUp(x, to); frames(2); eq(bar(1)[0].notes[0].p, 35, 'dragged two lines down'); clickOn('#undo'); frames(1); eq(app.text, first, 'and back');
});
test('letters write one note after another', () => {
    at(2, 'rh', 0, 7); press('4'); frames(1); for (const k of ['c', 'd', 'e', 'f']) { press(k); frames(1); }
    eq(bar(2).slice(0, 4).map((e) => e.base).join(), '8,8,8,8'); eq(bar(2).slice(0, 4).map((e) => ((e.notes[0].p % 7) + 7) % 7).join(), '0,1,2,3'); eq(bar(2)[2].notes[0].alter, -1, 'e flat, as the key has it');
    press('+'); frames(1); eq(bar(2)[3].notes[0].alter, 1, 'made sharp'); eq(app.caret.t, 1920, 'the next goes after it'); press('Backspace'); frames(1); check(bar(2).some((e) => e.rest), 'a rest in its place'); let n = 0; while (app.text !== first && n++ < 9) { clickOn('#undo'); frames(1); } eq(app.text, first, 'all undone');
});
test('a click on the staff writes there', () => { at(3, 'rh', 0, 4); press('Backspace'); frames(1); check(bar(3)[0].rest, 'nothing there'); press('3'); frames(1); at(3, 'rh', 0, 1); check(bar(3)[0].notes.length === 1, 'a note where it was clicked'); eq(bar(3)[0].notes[0].p, 35); at(3, 'rh', 0, 5); eq(bar(3)[0].notes.length, 2, 'a second makes a chord'); while (app.text !== first) { clickOn('#undo'); frames(1); } });
test('signs go on what is chosen', () => { at(1, 'rh', 0, 5); clickOn('[data-sign="mark:accent"]'); frames(1); check(bar(1)[0].marks.includes('accent')); check(q('[data-sign="mark:accent"]').classList.contains('on')); clickOn('[data-sign="mark:accent"]'); frames(1); check(!bar(1)[0].marks, 'and off'); clickOn('#undo'); clickOn('#undo'); frames(1); eq(app.text, first); });
test('the fields', () => { setValue('#title', 'Evening'); frames(1); eq(app.score.title, 'Evening'); clickOn('#more'); frames(1); check(app.score.bars.length > parse(first).bars.length); clickOn('#undo'); clickOn('#undo'); frames(1); eq(app.text, first); });
shot('score');
test('it plays, and stops', () => { clickOn('#play'); eq(text('#play'), 'Stop'); waitRealtime(() => app.sound.time !== null && app.sound.time > 2.4, 'sound', 20000); shot('playing'); clickOn('#play'); eq(text('#play'), 'Play'); check(!app.sound.playing); });
done('score app');
