// Fitted World: one place through the year, its snow line from the weather
// stations about it. `-- <place>` (default the Swiss Alps, or their stand-in
// without bro-data).
import { check, test, done, shot, frames } from "/lib/kit/test.js";
import { hasExternalDem } from "/app/fallback_targets.js";
import { app, make, setDay, setAltitude } from "/app/main.js";

const [place = hasExternalDem() ? 'swiss_alps' : 'alpine_ridge'] = globalThis.scriptArgs || [];
make(place, 'Rock051', 'Ground054');
const c = app.fits.land.climate;
check(!!c, 'climate');
console.log(`  ${app.fits.land.title}: ${c.stations} stations; snow line ${[15, 105, 196, 288].map((d) => (c.snowline[d] / 1000).toFixed(2)).join(' / ')} km in Jan / Apr / Jul / Oct`);

for (const [name, day] of [['jan', 15], ['apr', 105], ['jul', 196], ['oct', 288]]) {
    test(name, () => {
        setDay(day);
        setAltitude(2500);
        frames(20);
        shot(`seasons-${place}-${name}`);
    });
}

done('fitted-world seasons');
