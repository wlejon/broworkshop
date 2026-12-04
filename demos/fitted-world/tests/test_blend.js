// Fitted World: the land blended from one place toward another, and past it.
// `-- <place> <toward>` (default the Grand Canyon toward the Moon's farside).
import { check, test, done, shot, frames } from "/lib/kit/test.js";
import { app, make, toward, setAltitude, groundAt } from "/app/main.js";

const [from = 'grand_canyon', to = 'moon_farside_highlands'] = globalThis.scriptArgs || [];
make(from, 'Rock051', 'Ground054');

for (const t of [0, 0.35, 0.65, 1, 1.4]) {
    test(`blend ${t}`, () => {
        const t0 = Date.now();
        toward(to, t);
        console.log(`  ${t}: ${document.getElementById('blend-value').textContent}, set in ${Date.now() - t0} ms; tile ${(app.fits.land.tile / 1000).toFixed(0)} km`);
        check(Number.isFinite(groundAt(0, 0)), 'ground');
        setAltitude(1500);
        frames(20);
        shot(`blend-${from}-${to}-${t}`);
    });
}

done('fitted-world blend');
