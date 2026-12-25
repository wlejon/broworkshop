// The app by its buttons, fields and pins, and a place kept as a file with its changes.
import { check, clickOn, done, eq, frames, near, press, setValue, shot, test, text, typeInto, waitFor } from '/lib/kit/test.js';
import { by } from '/lib/place/examples/town.js';
import { app, started } from '/app/main.js';

const fs = require('fs'), path = require('path');
const root = path.join(require('os').tmpdir(), 'bro-place-views-' + Date.now()), file = (name) => path.join(root, name);
fs.mkdirSync(root, { recursive: true });
const { place } = globalThis, recent = app.recent.prefs.snapshot();
let ready = false;
started.then(() => { ready = true; });
waitFor(() => ready, 'the page');
app.draft = file('unsaved.place');

const button = (words, inside) => [...document.querySelectorAll(`${inside} button`)].find((b) => b.textContent.trim().startsWith(words));
const quiet = () => waitFor(() => !/…$/.test(text('#note')) || document.getElementById('note').hidden, 'an end of the reckoning', 60000);
const pressed = (words, inside) => { const b = button(words, inside); check(b, `a button ${words}`); clickOn(b); frames(3); quiet(); };
const rows = () => [...document.querySelectorAll('.find')].map((r) => r.textContent), kind = () => app.desk.asked && app.desk.asked.hearing.kind;
const changes = () => [...document.querySelectorAll('#changes .what')].map((e) => e.textContent);
const mapAt = (p) => { const r = document.getElementById('map').getBoundingClientRect(), [x, y] = app.board.view.project(p); return [r.left + x, r.top + y]; };
const clickMap = (p) => { const [x, y] = mapAt(p); mouseMove(x, y); click(x, y); frames(3); quiet(); };

try {
    test('every view answers in rows that lead to their places', () => {
        clickOn(button('Middleham', '#start'));
        waitFor(() => app.desk.parts, 'the town');
        quiet();
        for (const [words, is] of [['Walking', 'walkable'], ['Wheelchair', 'wheels'], ['Shade', 'shade'], ['Noise', 'noise'], ['In reach', 'within'], ['In sight', 'sight'], ['Missing', 'missing'], ['Heavy rain', 'water'], ['Best spot', 'site']]) {
            pressed(words, '#views');
            eq(kind(), is);
            check(rows().length > 1 && button(words, '#views').classList.contains('on'), `${words}: ${rows().length} rows`);
        }
        pressed('Wheelchair', '#views');
        const steps = [...document.querySelectorAll('.find')].find((r) => /Hill Steps/.test(r.textContent));
        check(/60 steps/.test(steps.textContent) && /Closed/.test(steps.textContent), steps.textContent);
        clickOn(steps);
        check(app.board.lit && app.board.lit.lines.length, 'it is shown on the map');
    });

    test('what a view is set to', () => {
        pressed('Noise', '#views');
        const day = text('#numbers');
        pressed('At night', '#answer');
        eq(app.desk.asked.hearing.options.night, true);
        check(text('#numbers') !== day, 'other numbers at night');
        pressed('In reach', '#views');
        pressed('5', '#answer');
        eq(app.desk.asked.hearing.options.minutes, 5);
        pressed('From every home', '#answer');
        eq(app.desk.asked.hearing.options.from, null);
        pressed('Missing', '#views');
        pressed('Stops', '#answer');
        eq(app.desk.asked.hearing.options.what, ['bench', 'crossing']);
        pressed('Heavy rain', '#views');
        setValue('#rain', 100);
        frames(3);
        quiet();
        eq(app.desk.asked.hearing.options.rain, 100);
        pressed('Best spot', '#views');
        setValue('#site-what', 'garden');
        frames(3);
        quiet();
        pressed('Quiet', '#answer');
        check(/^garden: .*quiet/.test(app.desk.asked.hearing.options.what), app.desk.asked.hearing.options.what);
        pressed('Noise', '#views');
        eq(app.desk.asked.hearing.options.night, true, 'as it was set last');
        // An hour by its bar.
        pressed('Shade', '#views');
        clickOn(document.querySelectorAll('#hours button')[1]);
        eq(app.desk.hour, 9);
        check(/09:00/.test(text('#numbers')), text('#numbers'));
    });

    test('a way by clicks, by names, by a pin that is dragged', () => {
        app.desk.marks = { a: null, b: null };
        app.board.fit(app.desk.here.box);
        pressed('Way', '#views');
        eq(kind(), null, 'it waits for its ends');
        clickMap(by(-300, 0));
        eq(kind(), null);
        clickMap(by(200, 200));
        eq(kind(), 'coolWay');
        const far = app.desk.asked.answer.quick.metres;
        near(far, 700, 10);
        const [x, y] = mapAt(app.desk.marks.b), [u, v] = mapAt(by(200, 100));
        mouseMove(x, y);
        mouseDown(x, y);
        mouseMove((x + u) / 2, (y + v) / 2);
        mouseMove(u, v);
        mouseUp(u, v);
        frames(3);
        quiet();
        near(app.desk.asked.answer.quick.metres, 600, 15, 'shorter now');
        typeInto('#at-b', 'hill sch');
        press('Enter');
        frames(3);
        quiet();
        check(bro.geo.distance(app.desk.marks.b, by(330, 45)) < 5, 'to the school');
        eq(document.getElementById('at-b').value, 'Hill School');
        clickOn('#turn');
        frames(3);
        quiet();
        eq(document.getElementById('at-a').value, 'Hill School');
        pressed('Wheelchair', '#answer');
        eq(kind(), 'wheels');
        shot('way');
    });

    test('a place is found by its name', () => {
        typeInto('#ask', 'duck pond');
        press('Enter');
        frames(3);
        quiet();
        check(app.board.lit && bro.geo.distance(app.board.lit.at, by(-335, 170)) < 20, 'the pond');
        eq(document.getElementById('ask').value, '');
    });

    test('a change takes nothing else along', () => {
        app.board.fit(app.desk.here.box);
        pressed('Noise', '#views');
        pressed('By day', '#answer');
        pressed('Other', '#tools');
        clickMap(by(-300, 400));
        const { numbers } = app.desk.asked;
        eq(numbers.map((e) => e.value), numbers.map((e) => e.was), 'a bench makes no noise');
        pressed('Trees', '#tools');
        clickMap(by(0, 100));
        clickMap(by(100, 100));
        pressed('Done', '#hint');
        eq(changes().length, 2);
        check(/•/.test(text('#name')), 'it is not saved');
        clickOn('#undo');
        frames(3);
        quiet();
        eq(changes().length, 1);
        clickOn('#redo');
        frames(3);
        quiet();
        eq(changes().length, 2);
    });

    test('kept as a file, and opened again', () => {
        const was = [changes(), text('#numbers'), rows()], at = app.board.view.zoom;
        setPickedFiles(file('green.place'));
        clickOn('#save');
        waitFor(() => fs.existsSync(file('green.place')), 'the file');
        quiet();
        eq(text('#name'), 'green');
        pressed('Wheelchair', '#views');
        clickOn('#undo');
        frames(3);
        quiet();
        // It asks before a change is lost.
        app.openFiles([file('green.place')]);
        waitFor(() => document.getElementById('dialog'), 'the question');
        clickOn(button('Cancel', '#dialog'));
        frames(5);
        eq(changes().length, 1);
        app.openFiles([file('green.place')]);
        waitFor(() => document.getElementById('dialog'), 'the question again');
        clickOn(button('Discard', '#dialog'));
        waitFor(() => changes().length === 2, 'the file');
        quiet();
        eq([changes(), text('#numbers'), rows()], was, 'all is as it was');
        near(app.board.view.zoom, at, 1e-9);
        check(app.recent.files[0] === file('green.place'), 'among the last ones');
    });

    test('changes that were not saved are there the next time', () => {
        fs.rmSync(app.draft, { force: true });
        app.change({ kind: 'thing', what: 'stop', at: by(0, 0) });
        waitFor(() => fs.existsSync(app.draft), 'the draft');
        quiet();
        const was = changes();
        app.forgetDraft = () => {};      // as if the window had been closed
        app.take(app.desk.parts);
        app.goOn();
        waitFor(() => changes().length === 3, 'where one left off');
        eq(changes(), was);
        check(app.desk.unsaved, 'it is still not saved');
        delete app.forgetDraft;
    });

    test('a street is closed where it is clicked', () => {
        const was = changes(), [x, y] = (pressed('Close street', '#tools'), mapAt(by(150, 0)));
        mouseMove(x, y); frames(2);
        const lit = app.board.lit;
        check(lit?.closing && lit.lines.length, 'what a click would close is lit');
        click(x, y); frames(3); quiet();
        eq(changes().length, was.length + 1); check(/closed to cars/.test(changes().join()), changes().join());
        clickMap(by(150, 0));
        eq(changes().length, was.length + 1, 'not twice'); check(/closed already/.test(text('#note')), text('#note'));
        pressed('Look', '#tools');
        clickOn('#undo'); frames(3); quiet();
        eq(changes(), was);
    });

    test('a track laid over it takes no change away', () => {
        const gpx = [by(-500, 200), by(-500, 0), by(100, 0)].map(([x, y]) => `<trkpt lat="${y}" lon="${x}"/>`).join('');
        fs.writeFileSync(file('walk.gpx'), `<?xml version="1.0"?><gpx version="1.1" creator="t" xmlns="http://www.topografix.com/GPX/1/1"><trk><name>Walk</name><trkseg>${gpx}</trkseg></trk></gpx>`);
        app.openFiles([file('walk.gpx')]);
        waitFor(() => app.desk.parts.track, 'the track');
        quiet();
        eq(changes().length, 3);
        eq(app.title, 'Middleham');
    });

    test('a map without heights says so, and answers what it can', () => {
        app.take({ ...app.desk.parts, heights: null, over: false });
        frames(3);
        quiet();
        pressed('Heavy rain', '#views');
        check(/no heights/.test(text('#needs')) && button('Open heights', '#needs'), text('#needs'));
        pressed('Best spot', '#views');
        eq(kind(), 'site');
        check(button('Dry', '#answer').disabled && button('Level', '#answer').disabled, 'what cannot be known is not to be wished');
        check(app.desk.asked.answer.assumed.some((s) => /level and dry is not known|dry .*not known/.test(s)), 'and it is said');
    });

    test('in a small window', () => {
        resize(1100, 700);
        frames(5);
        const b = document.getElementById('tools').getBoundingClientRect();
        check(b.right < 1100, 'the tools fit');
        check(document.getElementById('answer').getBoundingClientRect().height > 150, 'there is room for what was found');
        shot('small');
    });
} finally {
    app.recent.prefs.restore(recent);
    fs.rmSync(root, { recursive: true, force: true });
}
done('apps/place views');
