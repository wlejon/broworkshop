// lib/sky/examples/night.js: a night out: what there is to see, a chart to take along, the view at dusk, and when the space station comes over.
import { DAY, clock, compass, dayStart, eclipseMap, horizonView, orrery, passes, readTle, skyChart, solarEclipses, tonight } from '../index.js';

/** { text, drawings } for a place and a day; `tle` the satellite's elements, which should be no more than some days old. */
export function night(place, day, { tle } = {}) {
    const n = tonight(place, day), noon = dayStart(place, day) + DAY / 2, drawings = { chart: skyChart(place, n.darkFrom ? n.darkFrom + 3600000 : noon + DAY / 2), planets: orrery(noon) }, rows = [n.text];
    // In the north there is no dusk in summer.
    try { drawings.dusk = horizonView(place, day, { at: 'dusk' }); } catch (e) { if (!(e instanceof RangeError)) throw e; }
    if (tle) { const s = readTle(tle, { size: -1.8 }), seen = passes(s, place, noon, noon + DAY, { visible: true }); rows.push(seen.length ? seen.map((p) => `${s.name} comes up in the ${compass(p.az[0])} at ${clock(place, p.rise)} and is highest at ${clock(place, p.top)}, ${Math.round(p.alt)}° up in the ${compass(p.az[1])}.`).join('\n') : `${s.name} is not to be seen this night.`); }
    return { text: rows.join('\n'), drawings };
}
/** The next eclipse of the sun with a path from a moment on, as a map. */
export function nextPath(from, { theme = 'print' } = {}) {
    const t = Date.parse(from), e = solarEclipses(t, t + 4 * 365 * DAY).find((x) => x.central);
    return { eclipse: e, map: eclipseMap(e, { theme }) };
}
