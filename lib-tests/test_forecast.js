// lib/forecast: a forecast read for somebody at the door, and the picture of it, which must say what the numbers say. And lib/glance.js.
import { clothesFor, feltAs, hourWord, readForecast } from '/lib/forecast/day.js';
import { shelter } from '/lib/forecast/dressed.js';
import { createRoad } from '/lib/forecast/road.js';
import { atAGlance, sharpness } from '/lib/glance.js';
import { check, done, eq, near, test, throws } from '/lib/kit/test.js';

const place = { name: 'Testing', lat: 52, lon: 0 }, make = (fn, date = '2027-03-23') => readForecast({ place, date, hours: Array.from({ length: 72 }, (_, h) => ({ temp: 9, wind: 8, cloud: 0.2, ...fn(h) })) });
const between = (h, a, b) => h >= a && h <= b, dry = make(() => ({})), rainy = make((h) => (between(h, 14, 17) ? { rain: 2, cloud: 1 } : {}));

test('colder, windier and duller each want more on', () => {
    check(clothesFor({ temp: 0 }) > clothesFor({ temp: 10 }), 'cold'); check(clothesFor({ temp: 8, wind: 40 }) > clothesFor({ temp: 8, wind: 5 }), 'wind'); check(clothesFor({ temp: 8, sun: 1 }) < clothesFor({ temp: 8 }), 'sun');
    near(feltAs({ temp: 0, wind: 30 }), -6.5, 0.2, 'wind chill as the usual tables have it'); eq(feltAs({ temp: 20, wind: 30 }), 20);
    const worn = [-6, 1, 6, 12, 28].map((temp) => make(() => ({ temp })).plan(9).wear.body); eq(new Set(worn).size, 5, `five temperatures, five garments: ${worn}`);
});
test('hours are said as people say them', () => { eq(hourWord(0), 'midnight'); eq(hourWord(12), 'noon'); eq(hourWord(15), 'three'); eq(hourWord(21.5), 'half past nine'); eq(hourWord(27), 'three'); });
test('rain later is taken along; rain now is worn; in a gale it is never an umbrella', () => {
    const p = rainy.plan(8); eq(p.take.join(), 'umbrella'); check(!p.wear.umbrella, 'not up yet'); /* (Between a dry hour and a wet one it begins on the way.) */ check(/one to six/.test(p.says[1]), p.says[1]); check(p.turns.some((q) => q.why === 'rain' && q.wear.umbrella), 'up when it rains');
    check(rainy.plan(14.5).wear.umbrella, 'up in it'); eq(rainy.plan(19).take.length, 0, 'over, nothing to take'); const g = make((h) => ({ wind: 60, rain: between(h, 6, 16) ? 3 : 0 })).plan(9); eq(g.wear.body, 'raincoat'); check(g.wear.hood && !g.wear.umbrella, 'hood, no umbrella');
});
test('thunder outranks rain, fog says when it lifts, and a dull day says so', () => {
    check(/^Thunder about six/.test(make((h) => (between(h, 17, 19) ? { rain: 5, thunder: h === 18 ? 1 : 0.2 } : {})).plan(10).says[1])); check(/^Fog till/.test(make((h) => ({ sight: h < 10 ? 0.1 : 20 })).plan(7).says[1])); check(/no surprises/.test(make(() => ({ cloud: 1 })).plan(8).says[1]));
});
test('at night it speaks of the morning, and as the peg for that day does', () => {
    const f = make((h) => ({ temp: h < 30 ? -4 : 12 })), p = f.plan(22.5); check(p.asleep && /^Tomorrow/.test(p.says[0]), p.says[0]); eq(p.put.body, f.peg(1).body); eq(p.wear.body, 'gown'); check(/^Later/.test(f.plan(2).says[0]));
});
test('the road: across is time, up is warmth, and it is dark when the sun is down', () => {
    const f = make((h) => ({ temp: 5 + 9 * Math.exp(-(((h % 24) - 15) ** 2) / 18) })), r = createRoad(f, { now: 8, width: 1000, height: 600 }), light = (h) => { const c = r.colorAt(r.x(h), 330); return [1, 3, 5].reduce((s, i) => s + parseInt(c.slice(i, i + 2), 16), 0); };
    for (const h of [8, 12, 20]) near(r.hour(r.x(h)), h, 1e-6, `hour ${h}`); check(r.x(12) < r.x(18), 'later is to the right'); check(r.y(15) < r.y(9) - 10, 'warmer is higher'); check(r.y(15) < r.y(22) - 10, 'and falls again'); check(light(13) > light(21.5) * 2, 'noon is brighter than night');
});
test('the words can be read over any hour of any sky', () => {
    const lum = (c) => { const [r, g, b] = [1, 3, 5].map((i) => { const v = parseInt(c.slice(i, i + 2), 16) / 255; return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }); return 0.2126 * r + 0.7152 * g + 0.0722 * b; }; let worst = 99, where = '';
    for (const [name, f] of [['dry', dry], ['rain', rainy], ['grey', make(() => ({ cloud: 1 }))], ['storm', make(() => ({ cloud: 1, rain: 5, thunder: 1 }))]]) for (let now = 0; now < 24; now += 1.5) { const r = createRoad(f, { now, width: 390, height: 680, top: 200 }), a = lum(r.ink(136, 90)), b = lum(r.colorAt(136, 90)), k = (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05); if (k < worst) { worst = k; where = `${name} at ${now}`; } } check(worst >= 4.5, `contrast ${worst.toFixed(2)} (${where})`);
    check(!/all day/.test(dry.plan(20).says[1]), dry.plan(20).says[1]);
});
test('what falls, falls in its hours only', () => {
    const shot = (f, s) => { const r = createRoad(f, { now: 8, width: 600, height: 700 }), c = document.createElement('canvas'); c.width = 600; c.height = 700; const g = c.getContext('2d'); r.draw(g, s); return { r, d: g.getImageData(0, 0, 600, 700).data }; }, a = shot(rainy, 1), b = shot(rainy, 1.3), moved = (h0, h1) => { let n = 0; const x0 = Math.round(a.r.x(h0)), x1 = Math.round(a.r.x(h1)); for (let y = 440; y < 520; y++) for (let x = x0; x < x1; x++) { const i = (y * 600 + x) * 4; if (Math.abs(a.d[i] - b.d[i]) + Math.abs(a.d[i + 1] - b.d[i + 1]) > 60) n++; } return n / (x1 - x0); };
    const wet = moved(14, 17), clear = moved(19.5, 22); check(wet > 1 && wet > clear * 5, `moving in the rain ${wet.toFixed(2)}, after it ${clear.toFixed(2)}`);
});
test('it is dry under an umbrella', () => {
    const long = make(() => ({ rain: 3, cloud: 1 })), at = (s) => { const r = createRoad(long, { now: 10, width: 600, height: 700 }), c = document.createElement('canvas'); c.width = 600; c.height = 700; const g = c.getContext('2d'); r.draw(g, s); return { r, d: g.getImageData(0, 0, 600, 700).data }; }, a = at(1), b = at(1.35), q = shelter(a.r.plan.wear, { ...a.r.figure, wind: 8 / 70 });
    const moved = (x0, x1) => { let n = 0; for (let y = Math.round(q.y + q.r * 0.2); y < a.r.figure.y - a.r.figure.tall * 0.62; y++) for (let x = Math.round(x0); x < x1; x++) { const i = (y * 600 + x) * 4; if (Math.abs(a.d[i] - b.d[i]) > 40) n++; } return n / (x1 - x0); };
    const under = moved(q.x + q.r * 0.45, q.x + q.r * 0.85), beside = moved(q.x + q.r * 1.3, q.x + q.r * 1.7); check(beside > 0.5 && under < beside * 0.15, `under it ${under.toFixed(2)}, beside it ${beside.toFixed(2)}`); eq(shelter({ body: 'coat' }, { x: 0, y: 0 }), null);
});
test('words on the ground can be read, and no star stands behind words', () => {
    const f = make((h) => ({ temp: h < 30 ? -4 : 12 })), lum = (d, i) => { const [r, g, b] = [d[i], d[i + 1], d[i + 2]].map((v) => (v / 255) ** 2.2); return 0.2126 * r + 0.7152 * g + 0.0722 * b; }; let worst = 99, stars = 0;
    for (const now of [6, 14, 17, 21]) { const r = createRoad(f, { now, width: 390, height: 640, top: 190, foot: 90 }), c = document.createElement('canvas'); c.width = 390; c.height = 640; const g = c.getContext('2d'), mark = [92, 200, 290].map((x) => ({ x: x - 24, y: 575, width: 48, height: 40, ink: r.ink(x, 595, 48) })), sky = { x: 20, y: 30, width: 300, height: 90 }; r.keep([sky, ...mark]); r.draw(g, 1); const d = g.getImageData(0, 0, 390, 640).data;
        for (const q of mark) { const ink = q.ink === '#17202b' ? 0.013 : 0.94; for (let y = q.y + 3; y < q.y + q.height - 3; y += 3) for (let x = q.x + 3; x < q.x + q.width - 3; x += 3) { const v = lum(d, (Math.round(y) * 390 + Math.round(x)) * 4); worst = Math.min(worst, (Math.max(v, ink) + 0.05) / (Math.min(v, ink) + 0.05)); } }
        for (let y = sky.y; y < sky.y + sky.height; y++) for (let x = sky.x + 1; x < sky.x + sky.width; x++) if (Math.abs(lum(d, (y * 390 + x) * 4) - lum(d, (y * 390 + x - 1) * 4)) > 0.05) stars++; }
    check(worst >= 4.5, `the hardest place to read: ${worst.toFixed(2)} to 1`); eq(stars, 0);
});
test('nothing grows before whoever is met', () => { const r = createRoad(rainy, { now: 8, width: 390, height: 640 }); check(r.met.length >= 1, 'met in the rain'); near(r.hour(r.met[0].x), 15.6, 0.6, 'at its hour'); });
test('a glance is sharp where it rests and coarse beside it, and from farther off coarser everywhere', () => {
    const c = document.createElement('canvas'); c.width = 400; c.height = 200; const g = c.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, 400, 200); g.fillStyle = '#000'; for (let x = 0; x < 400; x += 4) g.fillRect(x, 0, 2, 200);
    const swing = (k, x0) => { const d = k.getContext('2d').getImageData(x0, 100, 24, 1).data; let a = 255, b = 0; for (let i = 0; i < 24; i++) { a = Math.min(a, d[i * 4]); b = Math.max(b, d[i * 4]); } return b - a; }, hand = atAGlance(c, { wide: 0.065, from: 0.35, at: [60, 100] });
    check(swing(hand, 48) > 120, `lines seen where it looks: ${swing(hand, 48)}`); check(swing(hand, 370) < swing(hand, 48) * 0.6, `and not beside: ${swing(hand, 370)}`); check(swing(atAGlance(c, { wide: 0.065, from: 3 }), 190) < 12, 'nor from across the room');
    near(sharpness({ wide: 1, from: 1, px: 1000 }), 0.291, 0.001, 'a minute of arc at a metre'); throws(() => atAGlance(c, {}), /wide/);
});
done('forecast');
