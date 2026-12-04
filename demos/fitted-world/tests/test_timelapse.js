// Fitted World: a day's time-lapse from one view, recorded to
// tests/out/fitted-world-timelapse-<place>-<day>.webm: dawn, the day, dusk and
// the night after (stars, the Moon, the lights coming on).
// `-- body,lat,lon <alt m> <heading deg> <day> <from h> <to h> <seconds>`
// `<to day>` after the seconds runs the days on too, a year's seasons at
// one hour: `-- earth,46.55,7.98 2500 180 0 12 12 24 365`.
// (default the Spring Mountains from 1500 m looking east over Las Vegas, day 265, 4 h to 24 h in 24 s).
import { test, done, frames, check, shot } from "/lib/kit/test.js";
import { app, realFrom, setDay, setHour, look, FAST_ADAPT } from "/app/main.js";
import { fetchGlo30 } from "/lib/match/dem.js";

const [place = 'earth,36.14,-115.45', alt = '1500', heading = '85', day = '265', from = '4', to = '24', seconds = '24', dayTo] = globalThis.scriptArgs || [];
const [body, lat, lon] = place.split(',');
if (body === 'earth') await fetchGlo30(Number(lat), Number(lon)).catch(() => false);
realFrom(body, Number(lat), Number(lon));
setDay(Number(day));
const name = `${place.replace(/,/g, '_')}-${day}`;

test('timelapse', () => {
    const fps = 30, n = fps * Number(seconds);
    app.eye.speed = 0;
    app.adapt = FAST_ADAPT;
    app.eye.altitude = Number(alt);
    app.eye.heading = Number(heading) * Math.PI / 180;
    setHour(Number(from));
    look(0);
    perf.settle({ maxFrames: 4000 });
    const { width, height } = frameImage();
    const enc = new VideoEncoder({ path: `tests/out/fitted-world-timelapse-${name}.webm`, width, height, fps, quality: 'good' });
    for (let i = 0; i < n; i++) {
        const h = Number(from) + (Number(to) - Number(from)) * i / (n - 1);
        if (dayTo !== undefined) {
            const d = Math.round(Number(day) + (Number(dayTo) - Number(day)) * i / (n - 1));
            if (d !== app.day) { app.hour = h; setDay(((d % 365) + 365) % 365); }
        }
        setHour(h);
        look(0);
        frames(1);
        enc.addViewportFrame();
        if (i % (fps * 2) === 0) shot(`timelapse-${name}-${dayTo !== undefined ? `d${app.day}` : `${h.toFixed(1)}h`}`);
    }
    enc.finish();
    check(true, 'recorded');
});

done('fitted-world timelapse');
