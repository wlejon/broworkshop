// lib/sky/examples/voyage.js: when to leave for Mars, and the way to Saturn by Jupiter that was open in 1977.
import { dateText, launchWindows, tour } from '../index.js';

const UT = { zone: 0, lon: 0 }, day = (t) => dateText(UT, t);
/** The windows for Mars between two moments, and Voyager 2's first two planets with its dates and with the best ones near them. */
export function voyage(from = '2026-01-01T00:00Z', to = '2033-06-01T00:00Z') {
    const windows = launchWindows('earth', 'mars', from, to), dates = ['1977-08-20T00:00Z', '1979-07-09T00:00Z', '1981-08-26T00:00Z'], planets = ['earth', 'jupiter', 'saturn'], flown = tour(planets, dates, { arrival: 'pass' }), best = tour(planets, dates, { arrival: 'pass', search: 20 });
    const said = (name, r) => `${name}: ${r.leave.toFixed(2)} km/s to leave, past Jupiter at ${Math.round(r.flybys[0].altitude / 1000)} thousand km with a burn of ${r.flybys[0].burn.toFixed(2)} km/s, at Saturn after ${Math.round(r.days)} days.`;
    return { windows, flown, best, text: [...windows.map((w) => `To Mars: leave ${day(w.t1)}, there ${day(w.t2)}, ${Math.round(w.days)} days; ${w.leave.toFixed(2)} km/s to leave and ${w.stop.toFixed(2)} km/s to stop.`), said('On Voyager 2\'s days', flown), said(`Best near them, leaving ${day(best.times[0])}`, best)].join('\n') };
}
