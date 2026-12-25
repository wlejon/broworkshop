// The app: a town asked in words, changed by hand and by words, compared, in 3D, and in files.
import { check, clickOn, done, eq, frames, near, setValue, shot, test, text, throws, waitFor } from '/lib/kit/test.js';
import { by } from '/lib/place/examples/town.js';
import { whenIn } from '/app/ask.js';
import { app, started } from '/app/main.js';
import { addressFor, placeFrom } from '/app/open.js';

const fs = require('fs'), path = require('path');
const root = path.join(require('os').tmpdir(), 'bro-place-test-' + Date.now()), file = (name) => path.join(root, name);
fs.mkdirSync(root, { recursive: true });
const settle = (promise, what) => {
    let state = 0, error = null, value;
    promise.then((v) => { value = v; state = 1; }, (e) => { error = e; state = 2; });
    waitFor(() => state, what, 180000);
    if (error) throw error;
    return value;
};
const { place } = globalThis, say = (s) => settle(place.say(s), s), kindOf = (s) => app.desk.hear(s).kind, clean = () => { while (app.desk.changes.length) app.step(-1); };
const now0 = () => app.desk.changes[0];
const clickAt =(p) => settle(Promise.resolve(app.board.click(p, app.board.view.project(p))), 'a click');
const fails = (promise, re) => { let said = ''; try { settle(promise, 'an error'); } catch (e) { said = e.message; } check(re.test(said), `it says: ${said}`); };

settle(started, 'the page');
app.draft = file('unsaved.place');
frames(3);

try {
    test('a town to ask about', () => {
        check(!document.getElementById('start').hidden && /Middleham/.test(text('#start')), 'nothing is open at first');
        fails(place.say('How loud is it?'), /Open a place/);
        settle(place.open(), 'the town');
        frames(3);
        const s = place.state();
        eq(s.name, 'Middleham');
        check(s.streets.includes('Main Road') && s.homes > 100, `${s.homes} homes`);
        eq(app.desk.here.trees.length, 44, 'its trees one by one');
        check(app.words.suggest.length > 10 && document.querySelectorAll('#views button').length === 10, 'what can be asked');
        check(app.board.view.labels.length > 5, 'names on the map');
        shot('town');
    });

    test('days and hours in words', () => {
        const at = (s) => { const { day, hour } = whenIn(s, { today: '2026-03-10' }); return [day, hour]; };
        eq(at('the coolest way to the school at 3 pm in july'), ['2026-07-21', 15]);
        eq(at('shade on 5 august at 17:30'), ['2026-08-05', 17.5]);
        eq(at('shade at noon in winter'), ['2026-12-21', 12]);
        eq(at('what is within 15 minutes of the market'), [null, null]);
        eq(whenIn('shade in summer', { today: '2026-03-10', south: true }).day, '2026-12-21');
        throws(() => whenIn('shade on 31 june', { today: '2026-03-10' }), /no 31 June/);
    });

    test('what sentences ask', () => {
        eq(['Where can a wheelchair not go?', 'The coolest way to the school at 3 pm in July', 'Where would a bench be used most?', 'Who sees the church?', 'How loud is it at night?', 'Which streets are in shade at 5 pm?',
            'Where does the water go after 50 mm of rain?', 'What is within 15 minutes of the market?', 'What do all homes have within 10 minutes?', 'The best place for a playground: quiet, near a school', 'Where can one walk?', 'What is seen from the church?'].map(kindOf),
        ['wheels', 'coolWay', 'missing', 'sight', 'noise', 'shade', 'water', 'within', 'within', 'site', 'walkable', 'sight']);
        eq(['Which homes are far from a bus stop?', 'Which streets have no bench?', 'How far is the bus stop?', 'How far is the school from the church?'].map(kindOf), ['missing', 'missing', 'coolWay', 'coolWay']);
        eq(app.desk.hear('Which homes are far from a bus stop?').options.what, ['stop']);
        eq(app.desk.hear('How loud is it at night?').options.night, true);
        eq(app.desk.hear('Where does the water go after 30 mm of rain?').options.rain, 30);
        const { from, to } = app.desk.hear('The way from Upper Row to the doctor in a wheelchair').options;
        check(from && bro.geo.distance(to, by(232, -30)) < 5, 'to the doctor');
        fails(place.say('Who sees the lighthouse?'), /lighthouse” is not found.*Main Road/);
        fails(place.say('What is the meaning of life?'), /^Not understood: .*Ask about shade/);
        eq(['What happens when it rains hard?', 'Where does it flood in a rainstorm?'].map(kindOf), ['water', 'water']);
        const stop = app.desk.hear('Where is the nearest bus stop?'), far = app.desk.hear('Show me the nearest pharmacy to the school'); eq([stop.act, stop.place.name, far.place.name], ['go', 'West End', 'East Pharmacy']);
        check(say('How many people live here?').reply.includes(`${place.state().homes} homes here; the map does not say`), 'how many homes');
        fails(place.say('What is near here?'), /not set yet/);
    });

    test('where a wheelchair does not go', () => {
        settle(app.ask('Where can a wheelchair not go?'), 'the answer');
        eq(app.desk.asked.hearing.kind, 'wheels');
        check(/Hill Steps/.test(text('#answer')), 'the steps are named');
        check(!document.querySelector('#unsure'), 'the words are folded away');
        clickOn('#how');
        check(document.querySelectorAll('#unsure li').length >= 1 && document.querySelectorAll('.key').length >= 3, 'what is unsure, and a key');
        frames(3);
        shot('wheelchair');
    });

    test('the cool way, at another hour too', () => {
        const a = say('The coolest way to the school at 3 pm in July');
        eq([a.kind, app.desk.hour, app.desk.day.slice(5)], ['coolWay', 15, '07-21']);
        check(a.unsure.some((s) => /No start was given/.test(s)), 'it says where it starts');
        check(!document.getElementById('when').hidden, 'the hour can be moved');
        frames(40);
        shot('cool-way');
        place.when({ hour: 9 });
        check(/09:00/.test(place.state() && app.desk.asked.answer.text), app.desk.asked.answer.text);
    });

    test('shade by the hour', () => {
        say('Which streets are in shade at 5 pm in July?');
        check(/17:00/.test(app.drawing.title), app.drawing.title);
        setValue('#when input[type=range]', 10);
        frames(3);
        check(/10:00/.test(app.drawing.title) && /10:00/.test(text('#numbers')), app.drawing.title);
        shot('shade');
    });

    test('other answers on the map', () => {
        for (const [name, s] of [['bench', 'Where would a bench be used most?'], ['noise', 'How loud is it?'], ['near', 'What is within 15 minutes of the market?'], ['water', 'Where does the water go after 50 mm of rain?'], ['playground', 'The best place for a playground: quiet, near a school'], ['church', 'Who sees the church?']]) {
            const a = say(s);
            check(a.sentences.length && a.title, s);
            frames(3);
            shot(name);
        }
    });

    test('a path drawn by hand', () => {
        clean();
        const cut = say('Where can a wheelchair not go?').numbers.find((e) => e.title === 'Homes cut off').value;
        app.board.use('path');
        // From Hill Street to Upper Row, around the hill.
        for (const p of [by(500, 440), by(575, 440), by(650, 498), by(650, 498)]) clickAt(p);
        eq(app.desk.changes.map((c) => c.kind), ['path']);
        const ways = app.desk.here.ways, added = ways.pieces.filter((s) => s.p.added);
        near(added.reduce((m, s) => m + s.metres, 0), 75 + Math.hypot(75, 60), 8, 'metres');
        check(app.desk.here.ways.route(app.desk.here.onto(by(500, 300)), app.desk.here.onto(by(780, 500)), (s) => (s.steps ? Infinity : s.metres)), 'it joins both streets');
        check(app.desk.asked.was && app.desk.difference, 'compared');
        eq(app.desk.asked.numbers.find((e) => e.title === 'Homes cut off').was, cut);
        check(document.querySelectorAll('#answer table tr').length === 4, 'a table of both');
        app.board.use('look');
    });

    test('what a change does not touch keeps its numbers', () => {
        clean();
        for (const spot of [by(60, -100), by(160, -100)]) settle(app.change({ kind: 'building', at: spot, wide: 18, deep: 18, turn: 90, high: 30, name: 'the new building' }), 'a building');
        eq(app.desk.changes.map((c) => c.name), ['the new building', 'the new building 2']);
        const a = say('Where does the water go after 50 mm of rain?'), wet = a.numbers.find((e) => e.title === 'Buildings in its way');
        eq(app.desk.here.box, app.desk.before.box, 'the same ground');
        eq(wet.value, wet.was === undefined ? wet.before : wet.was, 'houses do not turn the water');
        clean();
    });

    test('before and after side by side', () => {
        clean();
        settle(place.say('Plant trees along South Street'), 'trees');
        check(app.desk.here.trees.length > 100, `${app.desk.here.trees.length} trees`);
        const a = say('Which streets are in shade at 5 pm in July?'), day = a.numbers.find((e) => e.title === 'Over the day');
        check(day.value > day.before, `${day.beforeText} to ${day.text}`);
        app.compare(true);
        frames(3);
        check(!document.getElementById('was-box').hidden, 'both are there');
        near(app.board.was.zoom, app.board.view.zoom, 1e-9, 'at the same zoom');
        shot('compare');
        app.compare(false);
    });

    test('a closed street, and back', () => {
        clean();
        say('How loud is it?');
        app.board.use('close');
        clickAt(by(0, 0));
        const [c] = app.desk.changes;
        eq([c.kind, c.name, c.to], ['close', 'Main Road', 'cars']);
        near(c.segments.reduce((m, s) => m + bro.geo.distance(...s), 0), 350, 3, 'from Church Street to East Street');
        const loud = app.desk.asked.numbers[0];
        check(loud.value < loud.was, `${loud.was} to ${loud.value} homes`);
        check(app.desk.asked.answer.assumed.some((s) => /not reckoned/.test(s)), 'where the cars go is unsure');
        frames(3);
        shot('closed');
        app.board.use('look');
        clickOn('#undo');
        waitFor(() => !app.desk.changes.length, 'undone');
        clickOn('#redo');
        waitFor(() => app.desk.changes.length === 1, 'done again');
        settle(place.say('Close Church Street to all'), 'closed to all');
        const shut = app.desk.here.ways.pieces.filter((s) => s.name === 'Church Street');
        check(shut.length && shut.every((s) => s.walk.grade === 'no'), 'nobody walks there');
        clean();
    });

    test('a new tower, and who sees it', () => {
        clean();
        settle(place.say('Build a tower of 40 m at the market'), 'the tower');
        const a = say('Who sees the new tower?');
        check(/The new tower is seen from \d+%/.test(a.sentences[0]), a.sentences[0]);
        check(/does not stand there yet/.test(a.difference), a.difference);
        frames(3);
        shot('tower');
        settle(place.change({ kind: 'thing', what: 'bench', at: by(-150, -200) }), 'a bench');
        eq(app.desk.here.of('bench').length, 2);
        fails(place.change({ kind: 'path', line: [by(0, 0)] }), /two places/);
        fails(place.change({ kind: 'moat' }), /no kind of change/);
    });

    test('things put in, moved, changed and taken out as one says it', () => {
        clean();
        const now = () => app.desk.changes, away = (a, b) => bro.geo.distance(a, b), named = (s) => app.desk.here.buildings.concat(app.desk.here.things).find((t) => t.name === s).at;
        fails(place.say('add a playground'), /Where\?/); eq(now().length, 0);
        say('at the market'); eq(now().map((c) => c.what), ['playground']); check(away(now()[0].at, named('Market Hall')) < 5, 'at the market');
        say('move it to the church'); eq(now().length, 1); check(away(now()[0].at, named('Saint Anne\'s Church')) < 5, 'at the church');
        say('remove it'); eq(now().length, 0);
        say('build a 5 storey house next to the doctor'); eq(now()[0].high, 15); say('make it twice as high'); eq(now()[0].high, 30); say('make it 60 feet high'); near(now()[0].high, 18.3, 0.05); say('make the house higher'); check(now()[0].high > 18.3, 'higher');
        eq(app.desk.hear('Who can see it?').kind, 'sight');
        say('add 3 benches in South Street'); eq(now().filter((c) => c.what === 'bench').length, 3); check(away(now()[1].at, now()[2].at) > 100, 'along the street');
        say('put trees and a cafe at the market'); eq(now().slice(-2).map((c) => c.what || c.kind), ['trees', 'cafe']);
        say('remove the benches'); eq(now().filter((c) => c.what === 'bench').length, 0);
        const stood = app.desk.here.trees.length; say('plant 10 trees along South Street'); eq(app.desk.here.trees.length, stood + 10);
        say('start over'); eq(now().length, 0); say('undo'); eq(now().length, 4); say('start over');
        // What is on the map itself is not taken out, and a wish for something else is no question about noise.
        for (const s of ['remove the church', 'build a bridge', 'build a car park', 'make Main Road quieter', 'make it nice', 'add a volcano at the market', 'open Main Road again']) { fails(place.say(s), /./); eq(now().length, 0, s); }
    });

    test('a street is slower, closed and open again', () => {
        clean();
        say('How loud is it?'); say('slow down Main Road');
        const loud = app.desk.asked.numbers; eq(now0().speed, 30); check(loud.some((e) => e.value < e.was), 'less noise');
        say('undo'); say('speed limit of 20 mph on Main Road'); eq(now0().speed, 32);
        say('start over'); say('close main road'); eq(now0().kind, 'close'); say('open it again'); eq(app.desk.changes.length, 0);
        say('close the street in front of the school'); eq(now0().kind, 'close'); clean();
    });

    test('what there is on the map', () => {
        const says = (s, re) => check(re.test(say(s).reply), `${s}: ${app.el.note.textContent}`);
        clean(); fails(place.say('did it help?'), /Nothing was changed/); say('how loud is it?'); say('make Main Road car free'); eq(now0().kind, 'close'); says('did it help?', /homes over 65/i); clean();
        say('I would like a bench at the market'); eq(now0().what, 'bench'); clean();
        fails(place.say('who lives in Church Street?'), /not on a map/);
        says('How long is Main Road?', /1\.6 km/); says('how many trees are there', /^44 /); says('what is the tallest building?', /Saint Anne.*36 m/); says('is there a playground?', /^Yes/); says('where can I buy bread?', /no bakery/); says('where is it steep?', /Hill Street/); says('how big is this town?', /1\.7 km by/); says('where is the scool?', /“scool”.*Hill School/);
        eq(['take me to the market', 'where should I live?', 'where is it quiet?', 'is Main Road noisy?'].map(kindOf), ['coolWay', 'site', 'noise', 'noise']);
        fails(place.say('where can I park my car?'), /Parking/);
    });

    test('what is at a place', () => {
        app.board.fit(app.desk.here.box);
        frames(3);
        app.lookAt(by(500, 350), app.board.view.project(by(500, 350)));
        check(/Hill Street/.test(text('#card b')) && /400 a day/.test(text('#card')), text('#card'));
        app.lookAt(by(-118, 48), app.board.view.project(by(-118, 48)));
        check(/Saint Anne/.test(text('#card b')), text('#card b'));
        shot('card');
        place.mark(by(-500, 240), by(-150, 10));
        eq(say('The coolest way from here to there').kind, 'coolWay');
        eq(document.querySelectorAll('.mark').length, 2);
    });

    test('in 3D with the sun of an hour', () => {
        place.in3d(true);
        check(app.space.on && app.space.land, `it is there: ${text('#note')}`);
        const ready = () => { waitFor(() => !app.space.land.pending, 'the land', 180000); frames(20); };
        ready();
        check(app.space.land.trees.count >= 44, `${app.space.land.trees.count} trees`);
        check([...app.space.land.buildings.plots].length > 0, 'houses');
        check(app.space.land.labels.shown.length > 2, `names: ${app.space.land.labels.shown.join()}`);
        shot('space');
        const high = app.space.land.sun.altitude;
        place.when({ hour: 19 });
        check(app.space.land.sun.altitude < high, 'the sun is lower');
        app.space.move({ turn: 40, tilt: 14, near: 0.6 });
        ready();
        shot('space-evening');
        app.space.show('before');
        ready();
        shot('space-before');
        app.space.show('now');
        app.space.picture(file('space.png'), { width: 640, height: 400 });
        check(fs.statSync(file('space.png')).size > 20000, 'a picture');
        place.in3d(false);
        check(document.getElementById('land').hidden, 'and away');
    });

    test('maps and reports in files', () => {
        clean();
        settle(place.say('Close Church Street to cars'), 'a change');
        say('How loud is it?');
        for (const n of ['map.pdf', 'map.svg', 'map.png']) check(fs.statSync(place.saveMap(file(n))).size > 5000, n);
        place.saveReport(file('report.pdf'));
        eq(fs.readFileSync(file('report.pdf')).subarray(0, 5).toString(), '%PDF-');
        place.saveReport(file('report.html'), ['Where can a wheelchair not go?', 'How loud is it?']);
        const html = fs.readFileSync(file('report.html'), 'utf8');
        eq((html.match(/<svg /g) || []).length, 4, 'before and after of both');
        check(/What is unsure/.test(html) && /Church Street closed to cars/.test(html) && !/map-\d-here/.test(html), 'its parts');
        eq(app.desk.asked.said, 'How loud is it?', 'the question on the page stays');
        fs.mkdirSync('tests/out/place-app', { recursive: true });
        for (const n of ['report.pdf', 'report.html', 'map.png']) fs.copyFileSync(file(n), `tests/out/place-app/${n}`);
    });

    test('files of one\'s own', () => {
        const { streets, buildings, things } = app.desk.parts;
        bro.geo.save(streets, file('streets.geojson'));
        bro.geo.save(buildings, file('houses.geojson'));
        bro.geo.save(things, file('things.geojson'));
        const s = settle(place.open(['streets', 'houses', 'things'].map((n) => file(`${n}.geojson`))), 'the files');
        eq([s.name, s.buildings, s.changes.length], ['streets', buildings.length, 0]);
        check(app.desk.here.assumed.some((a) => /No heights/.test(a)), 'level ground is said');
        // A track over it: its ends are the marks.
        const gpx = (points) => `<?xml version="1.0"?><gpx version="1.1" creator="t" xmlns="http://www.topografix.com/GPX/1/1"><trk><name>Walk</name><trkseg>${points.map(([x, y]) => `<trkpt lat="${y}" lon="${x}"/>`).join('')}</trkseg></trk></gpx>`;
        fs.writeFileSync(file('walk.gpx'), gpx([by(-500, 200), by(-500, 0), by(100, 0)]));
        eq(settle(place.open(file('walk.gpx')), 'a track').name, 'streets', 'the place stays');
        check(bro.geo.distance(app.desk.marks.a, by(-500, 200)) < 1 && bro.geo.distance(app.desk.marks.b, by(100, 0)) < 1, 'its ends');
        frames(3);
        shot('track');
        fs.writeFileSync(file('far.gpx'), gpx([[20, 40], [20.01, 40], [20.01, 40.005]]));
        eq(settle(place.open(file('far.gpx')), 'a track elsewhere').name, 'far');
        fails(place.open(file('nothing.geojson')), /./);
        eq(place.state().name, 'far', 'what was open stays');
        eq(settle(place.open(), 'the town').name, 'Middleham');
    });

    test('nothing is asked of a server by itself', () => {
        eq(placeFrom('59.913, 10.739'), [10.739, 59.913]);
        eq(placeFrom('33.9 S 18.4 E'), [18.4, -33.9]);
        eq(placeFrom('https://www.openstreetmap.org/#map=15/59.9130/10.7390'), [10.739, 59.913]);
        throws(() => placeFrom('Oslo'), /latitude and longitude/);
        const { fetch } = globalThis, asked = [];
        globalThis.fetch = (url) => {
            asked.push(String(url));
            return Promise.resolve(/nominatim/.test(url) ? { ok: true, json: () => Promise.resolve([{ name: 'Oslo', display_name: 'Oslo, Norway', lat: '59.913', lon: '10.739' }]) } : { ok: false, status: 429 });
        };
        try {
            app.pickPlace();
            waitFor(() => document.getElementById('where'), 'the dialog');
            setValue('#where', '59.913, 10.739');
            check(/overpass-api\.de/.test(text('#dialog .goes')), text('#dialog .goes'));
            setValue('#where', 'oslo');
            check(/nominatim/.test(text('#dialog .goes')), text('#dialog .goes'));
            frames(5);
            eq(asked.length, 0, 'before it is pressed');
            clickOn('#dialog button.main');
            waitFor(() => document.querySelector('#dialog .places button'), 'what is called that');
            eq(asked.length, 1);
            clickOn('#dialog .places button');
            waitFor(() => /busy/.test(text('#note')), 'what the server said');
            eq(asked.slice(1), [addressFor([10.739, 59.913], 1600)], 'one request, for the box only');
        } finally {
            globalThis.fetch = fetch;
        }
    });
} finally {
    fs.rmSync(root, { recursive: true, force: true });
}
done('apps/place');
