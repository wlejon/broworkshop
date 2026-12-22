// Fitted World: a real day's weather as it moved, recorded to
// tests/out/fitted-world-weather-<place>-<date>.webm: the clouds every 10
// minutes as GOES saw them (its infrared, so the night too), blended
// between, over the real map from one view while the hours pass.
// `-- body,lat,lon <date> <from h> <to h> <seconds> <alt m> <heading °> <down>`
// (hours the sun's time there; down the eye's drop a metre ahead, 20 about
// straight down). The date must be one GIBS still keeps (about the last 90
// days). Default: a hurricane off Mexico's Pacific coast on 10 Oct 2026,
// from 400 km, 8 h to 18 h in 20 s.
import { test as kitTest, done, frames, check, shot } from "/lib/kit/test.js";
import { app, realFrom, setHour, setWeather, preloadWeather, look, FAST_ADAPT } from "/app/main.js";
import { hasColour } from "/lib/match/dem.js";

const here = hasColour(7), test = here ? kitTest : () => {};
if (!here) skipTest('bro-data, with the colour of the Earth the clouds lie over, is not checked out beside broworkshop');

const [place = 'earth,17.5,-105', date = '2026-10-10', from = '8', to = '18', seconds = '20', alt = '400000', heading = '20', down = '1.2'] = globalThis.scriptArgs || [];
const [body, lat, lon] = place.split(',');
realFrom(body, Number(lat), Number(lon));
setHour(Number(from));
setWeather(date);
const t0 = Date.now();
const got = here ? await preloadWeather(Number(from), Number(to)) : [];
console.log(`  ${got.filter(Boolean).length} of ${got.length} frames in ${((Date.now() - t0) / 1000).toFixed(0)} s`);
const name = `${place.replace(/,/g, '_')}-${date}`;

test('weather', () => {
    check(got.some(Boolean), 'GIBS has GOES frames for the day');
    const fps = 30, n = fps * Number(seconds);
    app.eye.speed = 0;
    app.adapt = FAST_ADAPT;
    app.eye.altitude = Number(alt);
    app.eye.heading = Number(heading) * Math.PI / 180;
    app.eye.down = Number(down);
    // The point in the middle of the view: the eye back from it.
    const x0 = app.eye.x, z0 = app.eye.z, back = Number(down) > 5 ? 0 : Number(alt) / (Number(down) + 0.02);
    app.eye.x = x0 - Math.sin(app.eye.heading) * back;
    app.eye.z = z0 + Math.cos(app.eye.heading) * back;
    setHour(Number(from));
    look(0);
    perf.settle({ maxFrames: 4000 });
    const { width, height } = frameImage();
    const enc = new VideoEncoder({ path: `tests/out/fitted-world-weather-${name}.webm`, width, height, fps, quality: 'good' });
    for (let i = 0; i < n; i++) {
        const h = Number(from) + (Number(to) - Number(from)) * i / (n - 1);
        setHour(h);
        // Lightning on the film's clock: its flickers at their own pace while the hours run.
        app.flashClock = i / fps;
        look(0);
        frames(1);
        enc.addViewportFrame();
        if (i % (fps * 4) === 0) shot(`weather-${name}-${h.toFixed(1)}h`);
    }
    enc.finish();
    check(true, 'recorded');
});

done('fitted-world weather');
