// Fitted World: one point of the real map from dusk into the night, a still
// at each hour (tests/out/shots/demos_fitted-world-night-<point>-<hour>.png):
// the towns' lights (Black Marble) coming on and the stars coming out.
// `-- <body,lat,lon> <altitude m> <heading °> <day of year> <hours,...> <down>`
// (down: the eye's drop a metre ahead, 20 about straight down)
// (default Las Vegas from the west, over Red Rock, in late September).
import { test as kitTest, done, frames, shot } from "/lib/kit/test.js";
import { app, realFrom, setDay, setHour } from "/app/main.js";
import { fetchGlo30, hasNight } from "/lib/match/dem.js";

const test = hasNight() ? kitTest : () => {};
if (!hasNight()) skipTest('bro-data, with the Earth at night, is not checked out beside broworkshop');

const [point = 'earth,36.14,-115.45', alt = '1500', heading = '85', day = '265', hours = '18.5,19,19.5,20.5', down] = globalThis.scriptArgs || [];
const [body, lat, lon] = point.split(',');
if (body === 'earth') await fetchGlo30(Number(lat), Number(lon)).catch(() => false);
realFrom(body, Number(lat), Number(lon));
// The day's clouds fetched before the stills.
setDay(Number(day));
await app.cloudsReady;
const name = point.replace(/,/g, '_');

test('night', () => {
    app.eye.altitude = Number(alt);
    app.eye.speed = 0;
    app.eye.heading = Number(heading) * Math.PI / 180;
    if (down !== undefined) app.eye.down = Number(down);
    setDay(Number(day));
    for (const h of hours.split(',').map(Number)) {
        setHour(h);
        perf.settle({ maxFrames: 2000 });
        frames(240);
        console.log(`  ${h}: ${document.getElementById('day-value').textContent}`);
        shot(`night-${name}-${h}`);
    }
});

done('fitted-world night');
