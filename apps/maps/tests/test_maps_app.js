// The app: its made-up country, files of several kinds, looks, measuring, routes, 3D and print.
import { check, clickOn, done, eq, frames, near, press, shot, test, text, typeInto, waitFor } from '/lib/kit/test.js';
import { SHEET } from '/app/country/country.js';
import { app, started } from '/app/main.js';
import { entryOf, printed } from '/app/styles.js';

const fs = require('fs'), path = require('path');
const root = path.join(require('os').tmpdir(), 'bro-maps-test-' + Date.now());
fs.mkdirSync(root, { recursive: true });
const settle = (promise, what) => {
    let state = 0, error = null, value;
    promise.then((v) => { value = v; state = 1; }, (e) => { error = e; state = 2; });
    waitFor(() => state, what, 120000);
    if (error) throw error;
    return value;
};
const item = (key) => app.items.find((i) => i.key === key);
const point = (place) => { const p = app.view.project(place); return [place, p]; };
const saved = app.prefs.snapshot(), recent = app.recent.prefs.snapshot();

settle(started, 'the country');
frames(3);

try {
    test('a country to look at', () => {
        for (const k of ['heights', 'forest', 'rivers', 'coast', 'roads', 'rail', 'shires', 'places']) check(item(k), k);
        const towns = item('places').layer;
        check(towns.length > 60, `${towns.length} places`);
        eq(new Set(towns.column('name')).size, towns.length, 'names are told apart');
        check(item('shires').layer.length >= 6, 'shires');
        const heights = item('heights').raster, s = heights.range(0);
        check(s.max > 1500 && s.min < -20, `from ${s.min} to ${s.max} m`);
        for (let i = 0; i < towns.length; i++) check(heights.at(towns.labelPoint(i)) > -2, `${towns.get(i, 'name')} is on land`);
        check(app.view.labels.length > 10, `${app.view.labels.length} names are seen`);
        shot('country');
    });

    test('its rivers run down', () => {
        const heights = item('heights').raster, { xy, parts } = item('rivers').layer.arrays();
        let down = 0, all = 0;
        for (let p = 0; p + 1 < parts.length; p++) {
            const a = heights.at([xy[parts[p] * 2], xy[parts[p] * 2 + 1]]), e = parts[p + 1] - 1, b = heights.at([xy[e * 2], xy[e * 2 + 1]]);
            all++;
            if (a > b - 6) down++;
        }
        check(down / all > 0.95, `${down} of ${all} pieces run down`);
    });

    test('its cities are joined by road', () => {
        app.use('route');
        const net = settle(app.route.network(), 'the network'), towns = item('places').layer, cities = towns.indices({ rank: 1 }).map((i) => towns.labelPoint(i));
        check(cities.length >= 4, 'cities');
        const from = net.matrix([cities[0]], cities, { reach: 5000 });
        check(Array.from(from.seconds).filter((t) => t < 6 * 3600).length >= cities.length - 1, `seconds: ${Array.from(from.seconds)}`);
    });

    test('a route, and how far one comes', () => {
        const towns = item('places').layer, [a, b] = towns.indices({ rank: 1 }).map((i) => towns.labelPoint(i));
        settle(app.route.click(a), 'the start');
        settle(app.route.click(b), 'the way');
        check(app.route.way && app.route.way.metres >= bro.geo.distance(a, b) * 0.95, 'a way');
        check(document.querySelectorAll('#route .step').length > 1, 'steps');
        eq(document.querySelectorAll('.mark').length, 2);
        app.route.times = 60;
        settle(app.route.solve(), 'the areas');
        eq(app.route.reached.length, 4);
        frames(3);
        shot('route');
        app.route.times = 0;
        settle(app.route.turnRound(), 'the way back');
        check(bro.geo.distance(app.route.places[0], b) < 1 && app.route.way, 'the other way round');
        app.use('look');
        eq(document.querySelectorAll('.mark').length, 0, 'the marks are gone');
        check(document.getElementById('route').hidden, 'so is the card');
    });

    test('a route by names, and from far off the road', () => {
        const towns = item('places').layer, [i, j] = towns.indices({ rank: 1 }), { route } = app;
        app.use('route');
        check(!route.roads.some((r) => ['rivers', 'coast', 'rail', 'borders'].includes(r.key)), `only what is travelled on: ${route.roads.map((r) => r.name)}`);
        for (const [k, t] of [[0, i], [1, j]]) {
            const field = document.querySelectorAll('#route .end input')[k];
            field.focus();
            field.value = towns.get(t, 'name');
            field.dispatchEvent(new Event('input'));
            field.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter' }));
            waitFor(() => route.places[k], 'the place', 20000);
        }
        waitFor(() => route.way, 'the way', 60000);
        eq(route.names, [towns.get(i, 'name'), towns.get(j, 'name')]);
        // The highest place of all: a walk goes to the road.
        const peaks = item('peaks').layer, high = Array.from({ length: peaks.length }, (_, k) => k).sort((a, b) => peaks.get(b, 'metres') - peaks.get(a, 'metres'))[0];
        settle(route.put(1, peaks.labelPoint(high)), 'to a peak');
        check(route.way, route.trouble);
        eq(route.walks.map((w) => w.k), [1], 'on foot at that end');
        check(route.walks[0].metres > 150, `${route.walks[0].metres} m`);
        frames(3);
        shot('route-peak');
        const before = app.items.length;
        route.keep();
        eq([app.items.length, app.items[before].as], [before + 1, 'line'], 'it is a layer');
        app.remove(app.items[before]);
        app.use('look');
    });

    test('the timetable of the country', () => {
        app.use('journey');
        const tt = settle(app.journey.timetable(), 'the timetable'), towns = item('places').layer, served = new Set(tt.stops.filter((_, i) => tt.calls[i].length).map((s) => s.id.split('-')[0]));
        const kinds = new Set(tt.patterns.map((p) => tt.routes[p.route].kind));
        check(kinds.has('train') && kinds.has('bus') && kinds.has('tram'), [...kinds].join());
        check(served.size > towns.length * 0.85, `${served.size} of ${towns.length} places are served`);
        eq(tt.assumed, [], 'nothing had to be filled in');
        check(tt.tripsOn(`${new Date().getFullYear()}-06-15`) > 100, 'trips');
    });

    test('by timetable, and how far that goes', () => {
        const towns = item('places').layer, [a, b] = towns.indices({ rank: 1 }).map((i) => towns.labelPoint(i)), { journey } = app;
        settle(journey.click(a), 'the start');
        settle(journey.click(b), 'journeys');
        check(journey.answer && journey.answer.journeys.length, journey.trouble || 'journeys');
        for (const j of journey.answer.journeys) check(j.arrive > j.depart && j.legs.some((l) => l.kind === 'ride'), 'a ride');
        check(document.querySelectorAll('#journey .choice').length === journey.answer.journeys.length && document.querySelectorAll('#journey .leg').length, 'they are listed');
        journey.minutes = 60;
        settle(journey.solve(), 'the areas');
        eq(journey.answer.reached.layer.length, 4);
        frames(3);
        shot('timetable');
        document.querySelector('#journey .why').click();
        check(document.querySelectorAll('#journey .assumed li').length > 3, 'what it assumes');
        document.querySelector('#journey .why').click();
        journey.minutes = 0;
    });

    test('stops in the best order, and vans', () => {
        const towns = item('places').layer, at = towns.indices((p) => p.rank < 3).slice(0, 8).map((i) => towns.labelPoint(i)), { journey } = app;
        settle(journey.turnTo('stops'), 'the stops');
        for (const p of at) settle(journey.click(p), 'an order');
        const { best } = journey.answer;
        check(best.exact, 'counted');
        eq(best.order.length + best.left.length, 8);
        eq(document.querySelectorAll('#journey .stop').length, 8);
        near(journey.answer.way.seconds / best.travel, 1, 0.01, 'the way drawn is the one reckoned');
        frames(3);
        shot('stops');
        journey.vans = 2;
        journey.most = 4;
        settle(journey.solve(), 'two vans');
        eq(journey.answer.plan.faults, []);
        check(journey.answer.plan.rounds.every((r) => r.load <= 4), 'loads');
        journey.vans = 1;
    });

    test('a walk with its heights', () => {
        const towns = item('places').layer, all = Array.from({ length: towns.length }, (_, i) => towns.labelPoint(i)), { journey } = app, from = all[0];
        const [to] = all.slice(1).sort((p, q) => bro.geo.distance(from, p) - bro.geo.distance(from, q));
        settle(journey.turnTo('walk'), 'the walk');
        settle(journey.click(from), 'the start');
        settle(journey.click(to), 'the way');
        check(journey.answer && journey.answer.profile, journey.trouble || 'a profile');
        const p = journey.answer.profile;
        check(p.seconds > p.metres / 2 && p.seconds < p.metres * 3, `${p.metres} m in ${p.seconds} s`);
        app.view.fitBounds(journey.answer.way.layer.bounds, { padding: 60 });
        frames(3);
        shot('walk');
        app.use('look');
        eq(document.querySelectorAll('.mark').length, 0, 'the marks are gone');
    });

    test('measuring', () => {
        app.use('measure');
        const [w, s, e, n] = SHEET, x = (w + e) / 2, y = (s + n) / 2;
        for (const p of [[x, y], [x + 0.3, y], [x + 0.3, y + 0.2]]) app.measure.click(...point(p));
        app.measure.end();
        near(app.measure.length, bro.geo.distance([x, y], [x + 0.3, y]) + bro.geo.distance([x + 0.3, y], [x + 0.3, y + 0.2]), 1, 'length');
        const across = bro.geo.distance([x, y], [x + 0.3, y]), up = bro.geo.distance([x, y], [x, y + 0.2]);
        near(app.measure.area / (across * up / 2), 1, 0.02, 'area');
        app.use('look');
        eq(app.measure.points.length, 0);
    });

    test('what is there, and finding it', () => {
        const towns = item('places').layer, i = towns.indices({ rank: 1 })[0], name = towns.get(i, 'name');
        app.view.setView({ center: towns.labelPoint(i), zoom: 11 });
        frames(2);
        app.look.click(...point(towns.labelPoint(i)));
        eq(text('#card header b'), name);
        const [f] = app.search(name.toLowerCase());
        eq([f.item.key, f.name], ['places', name]);
        frames(2);
        shot('town');
        app.look.escape();
        check(document.getElementById('card').hidden, 'the card is gone');
    });

    // What is said in the box; the reply, after a ! where it is refused.
    const tell = (words) => {
        let over = false;
        app.el.note.textContent = '';
        app.heed(words).then(() => { over = true; });
        waitFor(() => over, words, 60000);
        return (app.el.note.classList.contains('bad') && !app.el.note.hidden ? '!' : '') + app.el.note.textContent;
    };
    const townAt = (name) => { const { layer } = item('places'); return layer.labelPoint(Array.from(layer.column('name')).indexOf(name)); };

    test('ways in plain words, typed in the box', () => {
        const names = Array.from(item('places').layer.column('name')), [a, b, c] = names;
        const same = (p, q, what) => { near(p[0], q[0], 1e-9, what); near(p[1], q[1], 1e-9, what); };
        clickOn('#find'); typeInto('#find', `${a} to ${b}`); press('Enter');
        waitFor(() => app.tool === app.route && app.route.way, 'the way', 60000);
        same(app.route.places[0], townAt(a), 'from'); same(app.route.places[1], townAt(b), 'to');
        tell(`how far is ${a} from ${c}?`); same(app.route.places[0], townAt(c), 'the other way round'); same(app.route.places[1], townAt(a), 'to');
        check(/in a straight line/.test(text('#note')), text('#note'));
        tell(`how do I get from ${b} to ${a.slice(0, 2)}${a.slice(3)}?`); same(app.route.places[1], townAt(a), 'a letter is missing');
        tell(`directions to ${c}`); same(app.route.places[0], townAt(a), 'from where one was');
        tell(`how far can I get from ${a} in 40 minutes?`); check(app.route.times === 40 && app.route.reached && app.route.places.length === 1, 'how far one comes');
        tell(`${a} to ${c} via ${b}`); check(app.tool === app.journey && app.journey.mode === 'stops', 'by another'); eq(app.journey.answer.best.order, [0, 1, 2]);
        tell(`train from ${a} to ${b} at 9 am`); check(app.journey.mode === 'transit' && app.journey.answer.journeys[0].depart >= 9 * 3600, 'the train');
        const was = JSON.stringify(app.journey.places);
        for (const s of ['London to Paris', `${a} to ${a}`, `by bike from ${a} to ${b}`, `${a} to ${b} avoiding motorways`, 'where am I?', 'make it bigger', 'nearest restaurant']) check(tell(s)[0] === '!', `${s}: ${text('#note')}`);
        eq(JSON.stringify(app.journey.places), was, 'nothing changed by what was refused');
        tell('clear'); check(app.tool === app.look && !(app.extra.get('journey') || []).length, 'cleared');
        app.journey.stay = 5; app.journey.depart = '8:00';
    });

    test('facts and layers in plain words', () => {
        const { layer } = item('places'), people = Array.from(layer.column('people')), names = Array.from(layer.column('name')), least = names[people.indexOf(Math.min(...people))];
        tell('what is the biggest town?'); eq(app.wishes.topic.name, names[people.indexOf(Math.max(...people))]);
        tell('the smallest town'); eq(app.wishes.topic.name, least); check(tell('how many people live there?').startsWith(String(Math.min(...people))), text('#note'));
        const peaks = item('peaks').layer, high = Array.from(peaks.column('metres')); tell('what is the highest point?'); eq(app.wishes.topic.name, peaks.get(high.indexOf(Math.max(...high)), 'name'));
        const rivers = item('rivers').layer, long = new Map(); Array.from(rivers.column('name')).forEach((n, i) => { if (n) long.set(n, (long.get(n) || 0) + rivers.lineLength(i)); });
        tell('the longest river'); eq(app.wishes.topic.name, [...long].sort((p, q) => q[1] - p[1])[0][0]);
        const shires = item('shires').layer, inside = names.filter((_, i) => [...bro.geo.at(shires, layer.labelPoint(i))].includes(0)).length;
        check(tell(`which towns are in ${shires.get(0, 'name')}?`).startsWith(`${inside} in`), text('#note'));
        tell('hide the roads'); eq(item('roads').look.visible, false); tell('show only the lakes and rivers'); eq(app.items.filter((i) => i.look.visible !== false).map((i) => i.key).sort(), ['lakes', 'rivers']);
        tell('show all layers'); check(app.items.every((i) => i.look.visible !== false), 'all');
        tell('make the rivers red'); eq(item('rivers').look.color, '#c8372d'); app.restyle(item('rivers'), { color: null });
        tell(`put a pin at ${least} called Grandma's house`); eq(app.pins.list.map((p) => p.name), ["Grandma's house"]); near(app.pins.list[0].at[0], layer.labelPoint(names.indexOf(least))[0], 1e-6);
        tell("remove the pin Grandma's house"); eq(app.pins.list.length, 0); tell('show the whole country'); app.use('measure'); app.use('look');
        waitFor(() => { frames(2); const v = app.view.bounds, l = layer.bounds; return v[0] < l[0] && v[1] < l[1] && v[2] > l[2] && v[3] > l[3]; }, 'all of it');
    });

    test('a layer changed beside it', () => {
        const forest = item('forest');
        app.list.open = forest;
        app.list.render();
        const box = document.querySelector(`.layer[data-id="${forest.id}"]`), color = box.querySelector('input[type=color]');
        color.value = '#ff0000';
        color.dispatchEvent(new Event('input'));
        eq(forest.entry.rules[0].fill, '#ff0000');
        app.restyle(item('places'), { by: 'people' });
        check(item('places').classes.key.length >= 3, 'classes');
        app.restyle(item('places'), { by: '' });
        app.restyle(forest, { color: null });
        app.list.open = null;
        app.list.render();
    });

    test('houses along the streets', () => {
        const towns = item('places').layer, at = towns.labelPoint(towns.indices({ rank: 1 })[0]), r = 0.004;
        const some = app.houses([at[0] - r, at[1] - r, at[0] + r, at[1] + r]);
        check(some && some.length > 60, `${some && some.length} houses`);
        const kinds = new Set(some.column('building'));
        check(kinds.has('church') && kinds.has('public') && kinds.has('apartments'), [...kinds].join());
        // Any box gives the same ones.
        const half = app.houses([at[0], at[1], at[0] + r, at[1] + r]), all = new Set(Array.from({ length: some.length }, (_, i) => String(some.labelPoint(i).map((v) => v.toFixed(7)))));
        for (let i = 0; i < half.length; i++) {
            const p = half.labelPoint(i);
            if (p[0] > at[0] && p[1] > at[1] && p[0] < at[0] + r && p[1] < at[1] + r) check(all.has(String(p.map((v) => v.toFixed(7)))), `one at ${p}`);
        }
        app.view.setView({ center: at, zoom: 15.4 });
        frames(3);
        check((app.extra.get('houses') || []).length === 1, 'they are on the map');
        shot('houses');
    });

    test('over the land in 3D', () => {
        const ready = () => waitFor(() => !app.fly.land.pending, 'the land', 180000);
        const towns = item('places').layer, at = towns.labelPoint(towns.indices({ rank: 1 })[0]), { fly } = app;
        app.view.fitBounds(SHEET, { padding: 0 });
        frames(2);
        fly.day = '2026-06-21';
        fly.toggle();
        check(fly.on && fly.land, `it is there: ${text('#note')}`);
        ready();
        frames(20);
        check(fly.land.labels.shown.length > 3, `names: ${fly.land.labels.shown.join()}`);
        shot('fly-country');
        fly.toggle();
        check(!fly.on && document.getElementById('land').hidden, 'and away');

        app.view.setView({ center: at, zoom: 15.5 });
        frames(2);
        fly.toggle();
        ready();
        frames(20);
        check([...fly.land.buildings.plots].length > 3, 'houses');
        shot('fly-town');
        fly.click(0, -0.3);
        check(fly.spot && bro.geo.distance(fly.spot.place, at) < 20000, 'a place under the pointer');
        settle(fly.look(), 'what is seen');
        check(fly.land.seen.share > 0 && fly.land.seen.share < 1, `${fly.land.seen.share} is seen`);
        frames(3);
        shot('fly-seen');
        fly.land.hideSeen();
        fly.setWhen('2026-10-20', 21);
        frames(20);
        shot('fly-evening');
        fly.setWhen('2026-06-21', 10.5);

        const before = fly.camera.position.slice();
        fly.play();
        check(fly.flight && document.getElementById('fly-play').textContent === 'Stop', 'a flight');
        frames(30);
        check(Math.hypot(...fly.camera.position.map((v, k) => v - before[k])) > 1, 'it moves');
        fly.stopFlight();
        const file = path.join(root, 'land.pdf');
        app.prefs.set({ paper: 'A5' });
        fly.picture(file);
        eq(fs.readFileSync(file).subarray(0, 5).toString(), '%PDF-');
        fly.repaint('map');
        ready();
        frames(3);
        shot('fly-map');
        fly.repaint('painted');
        fly.toggle();
    });

    test('places coloured by a column are named, seen, and have their key on the sheet', () => {
        const huts = { as: 'place', name: 'huts', color: '#a45aa8', look: { by: 'beds', width: 1, opacity: 1 }, layer: bro.geo.from([['Upper', 8.03, 12], ['Lake', 8.11, 60], ['Pass', 8.18, 30]].map(([name, x, beds]) => ({ type: 'Feature', properties: { name, beds }, geometry: { type: 'Point', coordinates: [x, 46.6] } }))) };
        check(entryOf(huts).rules.some((r) => r.label === 'name'), 'names by themselves');
        const layers = printed(huts, 100000), words = huts.classes.key.map(([, w]) => `beds ${w}`); eq(layers.map((l) => l.title).filter(Boolean), words);
        const sheet = bro.geo.map({ layers, width: 600, height: 400 }).svg(); for (const w of ['Upper', 'Lake', 'Pass', 'beds']) check(sheet.includes(w), w);
        eq(printed({ ...huts, look: { ...huts.look, by: '', label: '' } }, 100000, true).map((l) => [l.title, l.label]), [['huts', '']], 'one colour, no names');
    });

    test('printed at a scale', () => {
        settle(app.printer.toggle(), 'the sheet');
        app.printer.scale = 1000000;
        settle(app.printer.preview(), 'the sheet again');
        near(app.printer.map.metresPerPixel, 1000000 * 0.0254 / 96, 1, 'metres to a pixel');
        check(document.querySelector('#printer canvas'), 'it is seen');
        frames(2);
        shot('print');
        const file = path.join(root, 'sheet.pdf');
        app.printer.lay().save(file);
        eq(fs.readFileSync(file).subarray(0, 5).toString(), '%PDF-');
        const picture = path.join(root, 'sheet.png');
        app.printer.picture(picture);
        eq(fs.readFileSync(picture).subarray(1, 4).toString(), 'PNG');
        app.printer.close();
        // A route is on the sheet, with its ends by name.
        const towns = item('places').layer, [i, j] = towns.indices({ rank: 1 });
        app.use('route');
        settle(app.route.put(0, towns.labelPoint(i)), 'from');
        settle(app.route.put(1, towns.labelPoint(j)), 'to');
        app.view.fitBounds(app.route.way.layer.bounds, { padding: 60 });
        settle(app.printer.toggle(), 'the sheet with it');
        const plain = app.printer.map.svg(), name = towns.get(i, 'name');
        eq(app.printer.title, `${name} to ${towns.get(j, 'name')}`);
        check(plain.toLowerCase().includes('#2a62c9'), 'the way is drawn');
        frames(2);
        shot('print-route');
        app.printer.close();
        app.use('look');
    });

    test('places of one\'s own: named, noted, moved, taken away, and in the file', () => {
        const file = path.join(root, 'places.map'), [w, s, e, n] = SHEET, spot = (u, v) => [w + (e - w) * u, s + (n - s) * v], at = [spot(0.4, 0.5), spot(0.6, 0.4)];
        app.view.fitBounds(SHEET, { padding: 0 }); frames(2);
        const r = app.el.map.getBoundingClientRect(), page = (p) => { const [x, y] = app.view.project(p); return [r.left + x, r.top + y]; }, put = (p, name) => { mouseMove(...page(p)); click(...page(p)); frames(2); textInput(name); frames(1); };
        clickOn('[data-tool="pins"]'); eq(app.pins.item, undefined);
        put(at[0], 'Camp'); clickOn('#pins input[aria-label="Note"]'); textInput('by the lake'); press('Enter'); frames(1); eq(app.pins.on, -1, 'done');
        put(at[1], 'Bridge'); shot('places');
        eq(app.pins.list.map((p) => [p.name, p.note]), [['Camp', 'by the lake'], ['Bridge', '']]); eq(app.search('camp')[0].name, 'Camp', 'it is found');
        // A click on one takes it up again; its mark is dragged.
        mouseMove(...page(at[0])); click(...page(at[0])); frames(2); eq([app.pins.on, app.pins.list.length], [0, 2]);
        const [x, y] = page(at[0]); mouseMove(x, y); mouseDown(x, y, 0); mouseMove(x + 20, y + 10); frames(1); mouseMove(x + 40, y + 20); frames(1); mouseUp(x + 40, y + 20, 0); frames(1);
        const [mx, my] = page(app.pins.list[0].at); near(mx, x + 40, 1); near(my, y + 20, 1);
        app.use('look'); eq(settle(app.save(file), 'saved'), file); app.empty(); settle(app.openFiles([file]), 'opened');
        eq(app.pins.list.map((p) => [p.name, p.note]), [['Camp', 'by the lake'], ['Bridge', '']], 'after it is opened again');
        app.use('pins'); app.pins.pick(1); clickOn('#pins .line button'); eq(app.pins.list.map((p) => p.name), ['Camp']); app.pins.pick(0); clickOn('#pins .line button'); eq(app.pins.item, undefined, 'without places there is no layer'); app.use('look');
    });

    test('kept as a file, and opened again', () => {
        const file = path.join(root, 'mine.map'), [w, s, e, n] = SHEET, x = (w + e) / 2, y = (s + n) / 2;
        app.use('measure');
        for (const p of [[x, y], [x + 0.3, y], [x + 0.3, y + 0.2]]) app.measure.click(...point(p));
        app.measure.keep(true);
        const kept = app.items[app.items.length - 1];
        eq([kept.as, kept.kept], ['area', true]);
        app.restyle(item('forest'), { visible: false });
        app.view.setView({ center: [x, y], zoom: 9 });
        eq(settle(app.save(file), 'saved'), file);
        check(app.recent.files.includes(file), 'it is among the recent ones');
        const names = app.items.map((i) => i.name);
        app.empty();
        settle(app.openFiles([file]), 'opened');
        eq(app.items.map((i) => i.name), names);
        eq(item('forest').look.visible, false, 'as it looked');
        near(app.view.zoom, 9, 1e-6);
        near(app.items[app.items.length - 1].layer.area(0) / kept.layer.area(0), 1, 1e-6, 'the area');
        eq(app.title, 'mine');
        app.restyle(item('forest'), { visible: true });
        app.remove(app.items[app.items.length - 1]);
        app.use('look');
    });

    test('files of one\'s own take its place', () => {
        const roads = item('roads').layer, towns = item('places').layer, heights = item('heights').raster;
        bro.geo.save(roads, path.join(root, 'roads.fgb'));
        bro.geo.save(towns, path.join(root, 'towns.geojson'));
        bro.geo.saveRaster(heights, path.join(root, 'heights.tif'));
        const opened = settle(app.openFiles(['roads.fgb', 'towns.geojson', 'heights.tif'].map((n) => path.join(root, n))), 'the files');
        eq(opened.map((i) => i.as), ['road', 'city', 'raster']);
        check(app.items.some((i) => i.made), 'the country stays under what lies on it');
        fs.writeFileSync(path.join(root, 'mixed.geojson'), JSON.stringify({ type: 'FeatureCollection', features: [
            { type: 'Feature', properties: { name: 'a' }, geometry: { type: 'Point', coordinates: [10, 50] } },
            { type: 'Feature', properties: { name: 'b' }, geometry: { type: 'Polygon', coordinates: [[[10, 50], [11, 50], [11, 51], [10, 50]]] } },
        ] }));
        eq(settle(app.openFiles([path.join(root, 'mixed.geojson')]), 'a mixed file').map((i) => i.as), ['area', 'place'], 'each kind of shape is a layer');
        check(!app.items.some((i) => i.made), 'the country is gone');
        fs.writeFileSync(path.join(root, 'sites.csv'), 'name,lat,lon\nx,50.2,10.1\ny,50.3,10.2\n');
        eq(settle(app.openFiles([path.join(root, 'sites.csv')]), 'a table')[0].layer.length, 2);
        fs.writeFileSync(path.join(root, 'gtfs.zip'), bro.zip.pack({
            'agency.txt': 'agency_name,agency_timezone\nTown Bus,Europe/Paris\n', 'stops.txt': 'stop_id,stop_name,stop_lat,stop_lon\na,A,50.2,10.1\nb,B,50.3,10.2\n',
            'routes.txt': 'route_id,route_short_name,route_type\n1,1,3\n', 'trips.txt': 'route_id,service_id,trip_id\n1,d,t\n',
            'calendar.txt': 'service_id,monday,tuesday,wednesday,thursday,friday,saturday,sunday,start_date,end_date\nd,1,1,1,1,1,1,1,20200101,20991231\n',
            'stop_times.txt': 'trip_id,arrival_time,departure_time,stop_id,stop_sequence\nt,8:30:00,8:30:00,a,1\nt,8:50:00,8:50:00,b,2\n',
        }));
        const [stops] = settle(app.openFiles([path.join(root, 'gtfs.zip')]), 'a timetable');
        eq([stops.name, stops.layer.length, stops.timetable.tripsOn('2026-03-01')], ['Town Bus, stops', 2, 1]);
        app.use('journey');
        settle(app.journey.turnTo('transit'), 'the timetable');
        settle(app.journey.click([10.1, 50.2]), 'the start');
        settle(app.journey.click([10.2, 50.3]), 'the journey');
        eq(app.journey.answer.journeys.map((j) => [j.depart, j.arrive]), [[30600, 31800]]);
        app.use('look');
        eq(settle(app.openFiles([path.join(root, 'nothing.geojson')]), 'no file'), []);
        check(document.getElementById('note').className === 'bad', 'says what is wrong');
    });
} finally {
    app.prefs.restore(saved);
    app.recent.prefs.restore(recent);
    fs.rmSync(root, { recursive: true, force: true });
}
done('apps/maps');
