// lib/sky/almanac.js: what happens in the sky of a place between two moments, as a list and as a calendar file (.ics).

import { DAY, clock, dateText, instant } from './time.js';
import { placeOf, separation } from './coords.js';
import { look, observe, titled } from './bodies.js';
import { configurations, meetings, moonPhases, root, seasons, transits } from './events.js';
import { lunarAt, lunarEclipses, solarAt, solarEclipses } from './eclipses.js';
import { SHOWERS, cap, pastMost, visibleFrom, whereIs } from './tonight.js';

const HOUR = DAY / 24, { abs, round, max, min } = Math, BRIGHT = ['mercury', 'venus', 'mars', 'jupiter', 'saturn'];
export const KINDS = ['moon', 'season', 'eclipse', 'planet', 'meeting', 'meteors'];

/**
 * The events that a place can see: [{ kind, t, from, to, what (body, or bodies), title, text }] by time. `kinds` some of KINDS. Meetings are at the moment in the dark when both are up and nearest together,
 * the Moon's within 3 degrees and those of planets within 2; those that are not seen from there are left out, as are eclipses.
 */
export function almanac(where, from, to, { kinds = KINDS } = {}) {
    const place = placeOf(where), a = instant(from).ms, b = instant(to).ms, out = [], within = (t) => t >= a && t < b, at = (t) => clock(place, t), has = (k) => kinds.includes(k);
    const wrong = kinds.find((k) => !KINDS.includes(k));
    if (wrong) throw new RangeError(`sky: there are no events of the kind '${wrong}'; there are ${KINDS.join(', ')}`);
    if (!(b > a)) throw new RangeError('sky: the end is before the start');
    const put = (kind, t, what, title, text, more = {}) => out.push({ kind, t, from: t, to: t, what, title, text, ...more }), years = [];
    for (let y = new Date(a).getUTCFullYear(); y <= new Date(b).getUTCFullYear(); y++) years.push(y);

    if (has('moon')) for (const p of moonPhases(a, b)) if (within(p.t)) put('moon', p.t, 'moon', cap(p.name), `${cap(p.name)} at ${at(p.t)}.`);
    if (has('season')) for (const y of years) for (const s of seasons(y)) if (within(s.t)) put('season', s.t, 'sun', cap(s.name), `The Sun reaches the ${cap(s.name)} at ${at(s.t)}.`);
    if (has('eclipse')) {
        for (const e of lunarEclipses(a, b)) {
            const here = e.partial && lunarAt(e, place);
            if (!here || here.visible === 'none' || !within(e.t)) continue;
            put('eclipse', e.t, 'moon', `${cap(e.type)} eclipse of the Moon`, `In the shadow from ${at(e.partial[0])} to ${at(e.partial[1])}${e.total ? `, all of it from ${at(e.total[0])} to ${at(e.total[1])}` : `, at the most ${round(e.magnitude * 100)} % of its width`}.${here.rise ? ` The Moon rises within it, at ${at(here.rise)}.` : here.set ? ` The Moon sets within it, at ${at(here.set)}.` : ''}`, { from: here.rise ?? e.partial[0], to: here.set ?? e.partial[1] });
        }
        for (const e of solarEclipses(a - HOUR * 5, b + HOUR * 5)) {
            const { visible: v, type, innerStart, innerEnd, duration } = solarAt(e, place), inner = v && type !== 'partial' && innerStart >= v.from && innerEnd <= v.to;
            if (!v || v.magnitude < 0.01 || !within(v.best)) continue;
            put('eclipse', v.best, 'sun', `${inner ? cap(type) : 'Partial'} eclipse of the Sun`, `From ${at(v.from)} to ${at(v.to)}; ${inner ? `${type} for ${round(duration)} seconds from ${at(innerStart)}` : `at ${at(v.best)}, ${round(v.obscuration * 100)} % of the Sun is covered`}. Never look without eclipse glasses.`, { from: v.from, to: v.to });
        }
        for (const p of ['mercury', 'venus']) for (const x of transits(p, a - DAY, b + DAY)) if (within(x.t) && [x.start, x.t, x.end].some((t) => observe('sun', place, t).alt > 0)) put('eclipse', x.t, 'sun', `${titled(p)} goes across the Sun`, `From ${at(x.start)} to ${at(x.end)}. Only with a telescope and a filter made for the Sun.`, { from: x.start, to: x.end });
    }
    if (has('planet')) for (const p of BRIGHT) for (const c of configurations(p, a - 6 * DAY, b + 6 * DAY)) {
        if (!within(c.t) || /conjunction/.test(c.name)) continue;
        const m = look(p, c.t).magnitude.toFixed(1).replace('-', '\u2212');
        put('planet', c.t, p, c.name === 'opposition' ? `${titled(p)} is opposite the Sun` : `${titled(p)}, ${c.name}`, c.name === 'opposition' ? `Nearest, brightest and up all night, magnitude ${m}.` : `${c.elongation.toFixed(1)}° from the Sun, in the ${/east/.test(c.name) ? 'evening' : 'morning'} sky, magnitude ${m}.`);
    }
    if (has('meeting')) {
        const pairs = BRIGHT.flatMap((p, i) => [['moon', p, 3], ...BRIGHT.slice(i + 1).map((o) => [p, o, 2])]);
        for (const [p, o, near] of pairs) for (const m of meetings(p, o, a - 4 * DAY, b + 4 * DAY, { within: near + (p === 'moon' ? 4 : 0.5), place })) {
            if (m.t < a - DAY || m.t > b + DAY || abs(look(o, m.t).elongation) < 10) continue;
            const best = together(p, o, place, m.t);
            if (!best || best.d > near || !within(best.t)) continue;
            const d = best.d < 1 ? `${round(best.d * 60)}′` : `${best.d.toFixed(1)}°`;
            put('meeting', best.t, [p, o], `${cap(titled(p))} and ${titled(o)}, ${d} apart`, `At ${at(best.t)}, ${whereIs(observe(p, place, best.t))}.`);
        }
    }
    if (has('meteors')) for (const y of years) for (const s of SHOWERS) {
        const guess = Date.UTC(y, 2, 20) + ((s.lon % 360) - (s.lon > 281 ? 360 : 0)) / 360 * 365.25 * DAY, t = root((x) => pastMost(s, x), guess - 8 * DAY, guess + 8 * DAY);
        if (within(t)) put('meteors', t, s.name, `The ${s.name} at their most`, `Up to ${s.rate} meteors an hour under the best sky with their source overhead, fewer from most places. The Moon is ${round(look('moon', t).lit * 100)} % lit.`);
    }
    return out.sort((x, y) => x.t - y.t);
}
// The moment within half a day at which both can be seen and are nearest together.
function together(p, o, place, t) {
    const A = visibleFrom(p, place, t - DAY / 2, t + DAY / 2, { lowest: 2 }), B = A.length ? visibleFrom(o, place, t - DAY / 2, t + DAY / 2, { lowest: 2 }) : [];
    let best = null;
    for (const x of A) for (const y of B) { const from = max(x.from, y.from), to = min(x.to, y.to); if (to > from) { const at = max(from, min(to, t)), d = separation(observe(p, place, at), observe(o, place, at)); if (!best || d < best.d) best = { t: at, d }; } }
    return best;
}

/** Events of `almanac` as the text of an .ics file, for any calendar. `remind`: minutes before each to be reminded, or none. The same events have the same names in it, so that loading them again doubles none. */
export function calendarText(events, where, { name = 'The sky', remind } = {}) {
    const place = placeOf(where), slug = (s) => s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
    return bro.calendar.text(events.map((e) => {
        const flat = e.to - e.from < HOUR / 4, title = e.kind === 'meeting' ? e.what.join('-') : e.title;
        return bro.calendar.event({ summary: e.title, description: e.text, start: new Date(e.from), end: new Date(flat ? e.from + HOUR / 2 : e.to), location: place.name ?? `${place.lat.toFixed(2)}, ${place.lon.toFixed(2)}`, categories: ['Sky', e.kind], uid: `sky-${dateText({ zone: 0 }, e.t).replace(/ /g, '-').toLowerCase()}-${slug(title)}`, ...(remind ? { alarms: [{ before: remind }] } : {}) });
    }), { name });
}
