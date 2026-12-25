// The places, seasons and weathers of lib/paint (places.js, outdoors.js, weather.js): each is read from a sentence, gives
// what gather() and a plan need, and is painted. All of them are left on one sheet, tests/out/shots/paint-places.png,
// and one park in every season and weather on another, tests/out/shots/paint-weathers.png.
//
// Run: bro-headless --grant files,declared lib-tests lib-tests/test_places.js
import { createPainting } from '/lib/paint/painting.js';
import { looker, together } from '/lib/paint/look.js';
import { valueOf } from '/lib/paint/palette.js';
import { HOURS } from '/lib/paint/places.js';
import { SEASONS, WEATHERS, airOf, faded, seasonal, weathered } from '/lib/paint/weather.js';
import { ALL_PLACES, paintingOf, readScene } from '/lib/paint/scene.js';

let failed = 0;
const check = (ok, what, seen) => { if (!ok) failed++; console.log(`  ${ok ? 'ok  ' : 'FAIL'} ${what}${ok ? '' : ': ' + JSON.stringify(seen)}`); };
const refused = (make) => { try { make(); return ''; } catch (e) { return e.message; } };

const SAID = {
    farmyard: 'A farmer sweeps in a farmyard in the morning.', park: 'Two friends walk through the park in autumn.', beach: 'A girl runs along the beach on a windy day.', wood: 'An old man walks in the woods in spring.',
    mountain: 'A man walks on a mountain path at noon.', garden: 'A woman reads in the garden among the blossom.', river: 'A boy waits by the river in the fog.', market: 'A baker talks with a neighbour at the market.',
    station: 'A woman waits on the station platform in the rain.', workshop: 'An old man writes in the workshop.', church: 'A grandmother sits in the church.', library: 'A girl reads in the library.', rooftop: 'A boy waves from the rooftop at dusk.', harvest: 'A farmer waits in a field at harvest.',
};

// ── read ──
for (const [place, said] of Object.entries(SAID)) { const r = readScene(said); check(r.place === place, `'${said}' is in the ${place}`, r); }
check(readScene(SAID.park).season === 'autumn' && readScene(SAID.garden).season === 'blossom' && readScene(SAID.river).weather === 'fog' && readScene(SAID.station).weather === 'rain' && readScene(SAID.beach).wind, 'the season and the weather are read');
check(readScene('A man waits in the street in the snow.').place === 'street' && readScene('A man waits in the snow.').place === 'lane', 'snow is a place only when none is named');

// ── weather ──
{
    const fog = airOf(HOURS.morning, { weather: 'fog' }), far = (z) => valueOf(faded(fog, (c) => c)(z)('#202020'));
    check(far(4) < far(12) && far(12) < far(40) && Math.abs(far(200) - valueOf(fog.fog)) < 0.02, 'fog takes what is far away and leaves what is near', [4, 12, 40, 200].map(far));
    check(seasonal('#40582f', 'autumn') !== '#40582f' && seasonal('#3f6f8a', 'autumn') === '#3f6f8a', 'a season turns leaves and not blue cloth');
    const wet = Object.keys(ALL_PLACES).filter((n) => { const hour = airOf(HOURS.dusk, { weather: 'rain' }); return weathered(ALL_PLACES[n]({ width: 1200, height: 840, hour }), { hour, weather: 'rain' }).wet; });
    check(wet.sort().join() === 'harbour,market,rooftop,station,street', 'paving shines in the rain, and grass does not', wet);
    check(refused(() => airOf(HOURS.noon, { weather: 'hail' })).includes('rain') && refused(() => airOf(HOURS.noon, { season: 'monsoon' })).includes('autumn'), 'what there is not is refused with what there is');
}

// ── every place holds what is asked of a place ──
for (const [name, make] of Object.entries(ALL_PLACES)) {
    const wrong = [];
    for (const weather of WEATHERS) for (const [i, eye] of [{}, { long: 1.04, level: 0.63, high: 0.75, center: 0.5 }].entries()) {
        const at = make({ width: 1200, height: 840, hour: airOf(HOURS.afternoon, { weather }), eye, framed: i > 0 });
        if (!at.spots?.length || !at.walk?.length || !at.seat().make.parts || !at.words || !at.light) wrong.push('it wants spots, walk, seat, words or light');
        for (const [n, o, c] of at.shapes) if (o.some((q) => !q.slice(0, 2).every(Number.isFinite)) || !/^#[0-9a-f]{6}$/.test(c)) wrong.push([weather, n, c]);
        if (i && !at.frame?.outline) wrong.push('nothing near');
        for (const [n, [x, z]] of Object.entries(at.near ?? {})) if (!(z > 2) || !Number.isFinite(x)) wrong.push(['near', n]);
    }
    check(!wrong.length, `${name}: it is whole`, wrong.slice(0, 4));
}

if (bro.kernel?.gpu) {
    const sheet = async (list, path, across) => {
        const out = [];
        let look = null;
        for (const [name, it] of list) {
            const began = Date.now(), p = await createPainting({ ...it.sheet, scale: 0.4, keeps: 0 });
            it.paint(p);
            look = looker(p, { plan: it.plan() });
            const im = p.image(), range = look.values().range, seen = look.compare();
            console.log(`  ${name}: ${p.ops.length} strokes, masses ${seen.masses}, ordered ${seen.ordered}, ${Date.now() - began} ms${it.unread.length ? `, not known: ${it.unread.join(', ')}` : ''}`);
            check(p.ops.length > 300 && range > 0.2, `${name}: it is painted`, { marks: p.ops.length, range });
            out.push({ name, image: new ImageData(im.data.slice(), im.width, im.height) });
            p.destroy();
        }
        look.write(together(out, { across }), path);
    };
    await sheet(Object.entries(SAID).map(([place, said]) => [place, paintingOf(said)]), 'tests/out/shots/paint-places.png', 3);
    const words = { spring: 'in spring', blossom: 'among the blossom', summer: 'in summer', autumn: 'in autumn', winter: 'in winter', snow: 'in the snow', grey: 'on a grey day', rain: 'in the rain', fog: 'in the fog', wind: 'on a windy day in autumn' };
    check(SEASONS.every((s) => words[s]), 'every season is on the sheet');
    await sheet(Object.entries(words).map(([n, w]) => [n, paintingOf(`Two friends walk through the park ${w}.`, { composition: 0 })]), 'tests/out/shots/paint-weathers.png', 3);
}

console.log(failed ? `RESULT FAIL ${failed}` : 'RESULT PASS');
if (failed) throw new Error(`${failed} failed`);
