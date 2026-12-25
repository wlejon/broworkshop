// A town made in code, whose faults are known, asked about each of them.
import { check, done, eq, near, test, throws } from '/lib/kit/test.js';
import { emission, Place, wishesOf } from '/lib/place/index.js';
import { sunOn, sunsOf } from '/lib/place/shade.js';
import { block, by, heightAt, heights, layerOf, plots, town } from '/lib/place/examples/town.js';

const here = new Place(town()), { surface, ways } = here;
const xy = (e, n) => surface.xy(by(e, n)), nearest = (e, n) => ways.near(...xy(e, n)).piece;
// Metres east and north in the town of a point in the place's own metres.
const [ox, oy] = xy(0, 0), back = (p) => [p.x - ox, p.y - oy];
const says = (answer, ...words) => { for (const w of words) check(w instanceof RegExp ? w.test(answer.text) : answer.text.includes(w), `'${w}' in: ${answer.text}`); };
const sound = (answer) => {
    check(answer.sentences.length > 0, 'it says something');
    for (const s of answer.sentences) check(/^[A-Z0-9'"]/.test(s) && /[.!]$/.test(s) && !/undefined|NaN|null|Infinity|\[object/.test(s), `a sentence: ${s}`);
    for (const s of answer.assumed) check(/\.$/.test(s) && !/undefined|NaN/.test(s), `what is assumed: ${s}`);
    const svg = answer.map({ width: 700, height: 560 }).svg();
    // Its streets and its title; a place of one street makes a short file.
    check(svg.startsWith('<svg') && svg.includes('<path') && /<text[^>]*>[^<]{4,}<\/text>/.test(svg) && !/NaN|undefined/.test(svg), `a map: ${svg.length} characters, ${svg.slice(0, 300)}`);
    return answer;
};

test('the town as it was made', () => {
    check(here.homes.length > 150, `${here.homes.length} houses`);
    eq(here.treeCount, 44);
    near(surface.height(...xy(0, 100)), heightAt(0, 100), 0.4, 'the ground');
    near(surface.walls[surface.at(...xy(-70, -35))], 24, 0.1, 'the flats');
    eq(surface.building[surface.at(...xy(0, -600))], -1);
    check(ways.pieces.every((s) => s.metres <= 60.01), 'short pieces');
    // Streets that share a place hang together there.
    eq(ways.nodes.filter((n) => Math.hypot(n.x - xy(-150, 0)[0], n.y - xy(-150, 0)[1]) < 0.5).map((n) => n.pieces.length), [4]);
    eq(here.spot(...xy(-100, 2)), 'Main Road by Church Street');
    near(ways.pieces.reduce((m, s) => m + s.metres, 0), 1600 * 2 + 300 + 1000 * 2 + 800 * 4 + 150 + 130 + 350, 5, 'length of all streets');
});

test('ways take the time that they should', () => {
    const cost = (s) => s.metres, from = here.onto(by(-500, 100)), to = here.onto(by(200, 100)), way = ways.route(from, to, cost);
    // By the park path or Main Road: 100 m down, 700 m along, 100 m up.
    near(way.metres, 900, 1);
    near(way.value, 900, 1);
    const same = ways.route(here.onto(by(-600, 0)), here.onto(by(-590, 0)), cost);
    near(same.metres, 10, 0.5, 'on one piece');
    // Up the hill takes longer than down.
    const walk = (s, f) => (f ? s.there : s.back), low = here.onto(by(200, 250)), high = here.onto(by(480, 250));
    check(ways.route(low, high, walk).value > 1.08 * ways.route(high, low, walk).value, 'uphill');
});

test('where one can walk', () => {
    const a = sound(here.walkable());
    eq([nearest(0, 0), nearest(0, -600), nearest(200, -450), nearest(-300, 125)].map((s) => s.walk.grade), ['good', 'no', 'poor', 'good']);
    near(a.shares.good + a.shares.shared + a.shares.poor + a.shares.no, 1, 1e-9);
    says(a, 'Station Road is poor to walk', 'Bypass cannot be walked');
});

test('in a wheelchair', () => {
    const a = sound(here.wheels());
    eq(nearest(-150, -200).wheels.grade, 'hard', 'setts');
    eq(nearest(570, 500).wheels.grade, 'no', 'steps');
    eq(nearest(-150, 200).wheels.grade, 'easy');
    check(nearest(500, 180).wheels.grade !== 'easy', 'the hill');
    check(a.cutOff > 4, `${a.cutOff} homes`);
    says(a, 'Hill Steps (60 steps)', 'cannot be reached in a wheelchair', 'Church Street (sett)');
    const none = sound(here.wheels({ from: by(700, 500), to: by(-400, 0) }));
    eq(none.way, null);
    says(none, 'no way in a wheelchair', 'steps without a ramp');
    const round = sound(here.wheels({ from: by(-150, 400), to: by(-150, -290) }));
    check(round.way.metres >= round.feet.metres - 60, 'no shorter than on foot');
});

test('sun and shade', () => {
    // The flats stand south of Main Road and shade it at noon in October; nothing shades the bypass.
    const [noon] = sunsOf(here, '2026-10-21', 13, 13);
    near(noon.alt, 29, 2);
    near(noon.az, 180, 12);
    eq([sunOn(here, noon, ...xy(-70, 0)), sunOn(here, noon, ...xy(0, -600))], [0, 1]);
    const [night] = sunsOf(here, '2026-10-21', 23, 23);
    eq(sunOn(here, night, ...xy(0, -600)), 0);
    const a = sound(here.shade({ day: '2026-07-21' })), mean = (e) => { const l = [60, 100, 160, 200].map((n) => a.sun(nearest(e, n))); return l.reduce((x, y) => x + y) / l.length; };
    eq(a.hours.length, 13);
    check(mean(-150) < 0.7 * mean(-500), `the avenue has ${mean(-150)} hours of sun, West Street ${mean(-500)}`);
    const by_noon = a.hours.find((h) => h.hour === 13), late = a.hours.find((h) => h.hour === 20);
    check(late.shade > by_noon.shade, 'longer shadows in the evening');
    a.map({ hour: 18 });
    const way = sound(here.coolWay({ from: by(-500, 240), to: by(-150, 10), day: '2026-07-21', hour: 16 }));
    check(way.sun.cool <= way.sun.quick && way.cool.metres <= 1.5 * way.quick.metres, JSON.stringify(way.sun));
});

test('noise of roads', () => {
    // By the rules' own formula: 840 vehicles an hour, 10% lorries, 50 km/h.
    near(emission({ traffic: 14000, speed: 50, lorries: 10 }), 64.9, 0.3);
    near(emission({ traffic: 14000, speed: 50 }) - emission({ traffic: 7000, speed: 50 }), 3, 0.02, 'half the traffic');
    // One long road on level ground, against the formula for long roads.
    const road = { highway: 'primary', name: 'Long Road', traffic: 14000, lorries: 10, maxspeed: 50 };
    const open = new Place({ streets: layerOf([{ kind: 1, points: [[-1500, 0], [1500, 0]], tags: road }]), bounds: [...by(-1500, -300), ...by(1500, 300)], cell: 4 }), heard = open.noise({ cell: 25 });
    const long = (d) => { const h = 1.1; return 64.9 + 15.8 - 10 * Math.log10(d) - 0.0142 * d ** 0.9 - 4.8 * Math.exp(-((h / d * (8.5 + 100 / d)) ** 1.3)); };
    for (const d of [25, 50, 100, 200]) near(heard.at(by(0, d)), long(d), 2, `${d} m beside it`);

    const a = sound(here.noise()), quiet = a.at(by(-70, -60)), loud = a.at(by(-150, -60));
    eq(a.loudest[0].name, 'Bypass');
    check(quiet < a.at(by(-70, -15)) - 8, `behind the flats ${quiet}`);
    check(a.at(by(0, 12)) > a.at(by(0, 120)) + 8, 'less further away');
    check(loud > quiet, 'the flats keep it off');
    check(a.over(55) > a.over(65), 'homes');
});

test('what is missing, and why', () => {
    const a = sound(here.missing()), of = (what) => a.places.filter((p) => p.what === what);
    const [stop] = of('stop'), [crossing] = of('crossing'), [bench] = of('bench');
    check(Math.abs(back(stop)[1]) < 5 && back(stop)[0] > -200, `a stop on Main Road, at ${back(stop)}`);
    check(stop.homes > 40, `${stop.homes} homes`);
    // The one crossing is at West Street.
    check(Math.abs(back(crossing)[1]) < 5 && back(crossing)[0] > -400, `a crossing at ${back(crossing)}`);
    check(/50 km\/h/.test(crossing.why) && /14|17|16/.test(crossing.why), crossing.why);
    // The one bench is in the park.
    check(bench.homes > 20 && /nearest bench is ([2-9]\d\d m|\d\.\d km) on/.test(bench.why), bench.why);
    eq(here.missing({ what: 'bench', most: 1 }).places.length, 1);
    throws(() => here.missing({ what: 'fountain' }), /not looked for/);
});

test('within fifteen minutes', () => {
    const a = sound(here.within(by(-780, 5))), kinds = (list) => list.map((e) => e.kind);
    check(kinds(a.near).includes('food') && kinds(a.near).includes('stop'), kinds(a.near).join());
    eq([a.missing.includes('pharmacy'), a.missing.includes('kindergarten')], [true, true]);
    const shop = a.list.find((e) => e.kind === 'food'), far = a.list.find((e) => e.kind === 'pharmacy');
    near(shop.minutes, (780 - 215 + 45) / 5000 * 60, 1.2);
    near(far.minutes, 1560 / 5000 * 60, 2);
    says(a, 'Not on the map at all', 'a kindergarten');
    check(bro.geo.at(a.area, by(-500, 0)).length === 1 && !bro.geo.at(a.area, by(780, 0)).length, 'the area');
    const all = sound(here.within());
    check(all.kinds.food > all.kinds.pharmacy && all.full === 0, JSON.stringify(all.kinds));
    check(here.within({ minutes: 30 }).kinds.pharmacy > all.kinds.pharmacy, 'more in half an hour');
});

test('where the rain goes', () => {
    const a = sound(here.water()), [pool] = a.pools;
    near(back(pool)[0], -330, 25);
    near(back(pool)[1], -330, 25);
    check(pool.depth > 0.3 && a.wet.some((h) => h.why === 'pool'), `${pool.depth} m`);
    check(a.streams.length > 0 && a.depthAt(...xy(0, 100)) === 0, 'streams, and dry ground');
    // The valley's water runs into the hollow too, so that 10 mm may fill it to the brim as 50 do.
    const [some] = here.water({ rain: 10 }).pools, [little] = here.water({ rain: 1 }).pools, told = JSON.stringify([little, some, pool]);
    near(some.comes / pool.comes, 0.2, 1e-6, 'a fifth of the rain');
    check(some.depth <= pool.depth && (some.full < 1 || Math.abs(some.depth - pool.depth) < 1e-3), `no deeper than full: ${told}`);
    check(little.full < 1 && little.depth < pool.depth - 0.1, `less rain, less water: ${told}`);
    near(little.volume, pool.volume, 1e-6 * pool.volume, 'what it holds');
    says(a, 'South Street');
    throws(() => here.water({ rain: 0 }), /mm/);
});

test('sight lines', () => {
    const open = sound(here.sight({ from: by(-150, -200), to: by(-118, 48) }));
    eq(open.seen, true, open.text);
    says(open, 'Saint Anne\'s Church is in sight');
    const shut = sound(here.sight({ from: by(-70, -70), to: by(-70, 5), target: 1 }));
    eq([shut.seen, shut.blocker.what], [false, 'house']);
    says(shut, 'The Long House stands');
    const all = sound(here.sight({ from: by(-310, 100) }));
    check(all.share > 0 && all.share < 0.9, `${all.share}`);
    const tower = sound(here.sight({ to: by(-118, 48) })), shed = here.sight({ to: by(-118, 48), target: 2 });
    check(tower.share > shed.share, 'a tower is seen from further than its foot');
});

test('wishes in words', () => {
    eq(wishesOf('quiet, sunny and within 5 minutes of a school; not near a main road, above all dry, must be level').map((w) => [w.kind, w.of || '', w.minutes || w.metres || 0, w.weight, w.must]),
        [['quiet', '', 0, 1, false], ['sun', '', 0, 1, false], ['near', 'school', 5, 1, false], ['away', 'road', 80, 1, false], ['dry', '', 0, 2, false], ['level', '', 0, 1, true]]);
    eq(wishesOf('away from a café')[0].of, 'cafe');
    throws(() => wishesOf('purple'), /not understood/);
});

test('a place for something', () => {
    const a = sound(here.siteFor('a playground')), [first] = a.sites;
    eq(a.sites.length, 3);
    check(a.sites.every((s, i) => !i || s.score <= a.sites[i - 1].score), 'the best first');
    check(first.score > 50 && first.marks.length === 7, `${first.score}`);
    for (const s of a.sites) check(surface.building[surface.at(s.x, s.y)] < 0, 'on open ground');
    // Of three plots the one that is neither loud nor wet.
    const b = sound(here.siteFor('a house: quiet, dry', plots()));
    eq(b.sites.length, 3);
    says(b, 'The best place for a house is The north plot');
    const low = b.sites.find((s) => s.plot === 2);
    check(low.marks[1].score < 0.2, low.marks[1].said);
    // What must be is.
    const c = here.siteFor('a bench: must be quiet, near a park', [...by(-500, 0), ...by(-150, 250)]);
    check(c.sites.length > 0 && c.sites.every((s) => s.marks[0].value <= 55), c.text);
    throws(() => here.siteFor('a lighthouse'), /say what is wished/);
});

test('with little to go by', () => {
    const bare = new Place({ streets: layerOf([{ kind: 1, points: [[0, 0], [300, 0]], tags: { highway: 'residential' } }]), bounds: [...by(-50, -100), ...by(350, 100)] });
    sound(bare.walkable());
    sound(bare.wheels());
    sound(bare.missing());
    sound(bare.shade({ day: '2026-12-21', from: 0, to: 3 }));
    check(bare.assumed.some((s) => /taken as level/.test(s)), 'it says that there are no heights');
    throws(() => bare.water(), /heights/);
    throws(() => bare.within(), /no homes/);
    throws(() => bare.within(by(5000, 0)), /no way/);
    throws(() => new Place({ streets: layerOf([{ kind: 1, points: [[0, 0], [9, 0]], tags: { railway: 'rail' } }]), bounds: [...by(-50, -50), ...by(50, 50)] }), /highway/);
    // Coarse heights are said to be so.
    check(new Place({ ...town(), heights: heights({ step: 50 }) }).assumed.some((s) => /50 m apart/.test(s)), 'coarse heights');
    eq(block(0, 0, 2, 2).length, 4);
});

done('lib/place');
