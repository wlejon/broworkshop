// lib/sky/tonight.js: what is worth going outside for on a night, in sentences: when, where to look, and with the naked eye alone.

import { DAY, clock, dateText, dayStart, instant, turn } from './time.js';
import { compass, fromAngles, fromGalactic, placeOf, separation } from './coords.js';
import { apparent, look, observe, titled, zodiac } from './bodies.js';
import { configurations, crossings, lowest, moonPhase, risings } from './events.js';
import { lunarAt, lunarEclipses, solarAt, solarEclipses } from './eclipses.js';
import { CONSTELLATIONS, STARS } from './stars.js';
import { skyOver } from './chart.js';
import { dimming } from './horizon.js';

const HOUR = DAY / 24, MINUTE = HOUR / 60, { max, min, abs, round } = Math;
export const cap = (s) => s[0].toUpperCase() + s.slice(1);
export const listed = (a) => (a.length < 2 ? a.join('') : `${a.slice(0, -1).join(', ')} and ${a[a.length - 1]}`);

// The yearly showers, from memory: the sun's longitude at the most, meteors an hour under the best sky, how many days they are worth it to each side, and where they come from (2000).
export const SHOWERS = [['Quadrantids', 283.15, 110, 0.4, 230, 49], ['Lyrids', 32.3, 18, 1, 271, 34], ['Eta Aquariids', 45.5, 50, 3, 338, -1], ['Southern Delta Aquariids', 127, 25, 3, 340, -16], ['Perseids', 140, 100, 1.6, 48, 58], ['Orionids', 208, 20, 2.5, 95, 16], ['Leonids', 235.3, 15, 1, 152, 22], ['Geminids', 262.2, 150, 1.4, 112, 33], ['Ursids', 270.7, 10, 0.7, 217, 76]]
    .map(([name, lon, rate, days, ra, dec]) => ({ name, lon, rate, days, ra, dec }));

/** How far the sun is past the longitude of a shower's most, in degrees. The list is for the equinox of 2000, which has gone on since: by 2026 that is nine hours. */
export const pastMost = (shower, t) => { const now = instant(t); return turn(apparent('sun', now).lon - shower.lon - 1.397 * now.T); };

/** How low the sun must be for something of a magnitude to be found without a glass. */
export const neededDark = (mag) => (mag < -3.5 ? -1 : mag < -1.8 ? -4 : mag < -0.5 ? -6 : mag < 0.6 ? -8 : mag < 1.6 ? -10 : -13);
const LOWEST = 4;    // degrees over the horizon, under which houses and haze hide most things

/** The times between two moments in which something can be seen: [{ from, to, best, alt, az }], `best` when it stands highest in the dark. */
export function visibleFrom(what, where, from, to, { mag, lowest: over = LOWEST } = {}) {
    const place = placeOf(where), m = mag ?? look(what, (from + to) / 2).magnitude, dark = neededDark(m), room = (t) => min(observe(what, place, t).alt - over, dark - observe('sun', place, t).alt), cuts = crossings(room, from, to, 15 * MINUTE, 5000).map((c) => c.t), edges = [from, ...cuts, to], out = [];
    for (let i = 1; i < edges.length; i++) {
        const [a, b] = [edges[i - 1], edges[i]];
        if (b - a < 8 * MINUTE || room((a + b) / 2) <= 0) continue;
        let best = a, high = -90;
        for (let k = 0; k <= 24; k++) { const t = a + (b - a) * k / 24, { alt } = observe(what, place, t); if (alt > high) { high = alt; best = t; } }
        out.push({ from: a, to: b, best, alt: high, az: observe(what, place, best).az, mag: m });
    }
    return out;
}
/** 'low in the south-west', '35° up in the east', 'nearly overhead'. */
export const whereIs = ({ az, alt }) => (alt > 78 ? 'nearly overhead' : alt < 12 ? `low in the ${compass(az)}` : `${round(alt)}° up in the ${compass(az)}`);
const magText = (m) => `magnitude ${m.toFixed(1).replace('-', '\u2212')}`;

/**
 * What is worth looking at in the night that begins on a day ('2026-08-12', or any moment of it) at a place: { place, day, sunset, sunrise, darkFrom, darkTo, moon, items, text }. An item is
 * { kind: 'moon' | 'planet' | 'meeting' | 'eclipse' | 'meteors' | 'stars' | 'milky way', what, from, to, best, sentence, score }, the best first; `text` is all of it, and what the object is as a string.
 */
export function tonight(where, day = Date.now()) {
    const place = placeOf(where), start = dayStart(place, day), noon = start + DAY / 2, end = noon + DAY, at = (t) => clock(place, t), items = [], put = (kind, what, score, sentence, span = {}) => items.push({ kind, what, score, sentence, ...span });
    const sunAlt = (t) => observe('sun', place, t).alt, sun = risings('sun', place, noon, end), dark = (h) => { const c = crossings((t) => sunAlt(t) - h, noon, end, 15 * MINUTE); return { from: sunAlt(noon) < h ? noon : c.find((x) => !x.up)?.t ?? null, to: c.find((x) => x.up)?.t ?? null }; };
    const sunset = sun.set[0] ?? null, sunrise = sun.rise[0] ?? null, full = dark(-16), some = full.from ? full : dark(-9), deep = sunAlt(lowest(sunAlt, noon + 6 * HOUR, end - 4 * HOUR, MINUTE));    // which is seldom at the clock's midnight
    const night = sunset === null ? (sun.up ? 'The Sun does not set this night.' : 'The Sun does not rise these days; it is night or twilight all day.') : `The Sun sets at ${at(sunset)}${full.from ? ` and it is dark from ${at(full.from)}${full.to ? ` to ${at(full.to)}` : ''}` : some.from ? `; it does not get fully dark, the darkest hours are ${at(some.from)} to ${at(some.to ?? end)}` : '; twilight lasts all night'}${sunrise ? `. It rises at ${at(sunrise)}` : ''}.`;
    const middle = full.from ? (full.from + (full.to ?? end)) / 2 : (noon + end) / 2;

    // The Moon.
    const phase = moonPhase(middle), ups = visibleFrom('moon', place, noon, end, { mag: -5, lowest: 1 }), moonUp = (t) => observe('moon', place, t).alt > 0, percent = `${round(phase.lit * 100)} % lit`;
    if (ups.length && phase.lit > 0.008) {
        const u = ups.reduce((a, b) => (b.to - b.from > a.to - a.from ? b : a)), name = { new: 'A very thin Moon', full: 'The full Moon' }[phase.name] ?? `The ${phase.name} Moon`, late = observe('moon', place, u.from).alt > 3;
        put('moon', 'moon', phase.lit > 0.03 && phase.lit < 0.7 ? 5 : 3, `${name} (${percent}) ${late ? 'is up from dusk' : `rises at ${at(u.from)}`} ${u.to < end - HOUR && observe('moon', place, u.to).alt < 3 ? `and goes down at ${at(u.to)}` : 'and stays until morning'}, highest at ${at(u.best)}, ${whereIs(u)}.`, { ...u, lit: phase.lit });
    }

    // The planets.
    const seen = [];
    for (const name of ['mercury', 'venus', 'mars', 'jupiter', 'saturn']) {
        const { magnitude } = look(name, middle), spans = visibleFrom(name, place, noon, end, { mag: magnitude, lowest: name === 'mercury' || name === 'venus' ? 3 : LOWEST });
        if (!spans.length || magnitude > 2.5) continue;
        const s = spans.reduce((a, b) => (b.to - b.from > a.to - a.from ? b : a)), first = observe(name, place, s.from), lastly = observe(name, place, s.to), evening = sunset !== null && s.from < middle, constellation = zodiac(observe(name, place, s.best), s.best);
        seen.push({ name, ...s });
        const how = s.alt < 9 ? 'It is low: find an open horizon.' : '', twilight = s.to - s.from < 1.6 * HOUR;
        const sentence = twilight
            ? `${titled(name)} (${magText(magnitude)}) shows for ${round((s.to - s.from) / MINUTE / 5) * 5} minutes ${evening ? 'after sunset' : 'before sunrise'}: look ${whereIs(evening ? first : lastly)} at ${at(evening ? s.from : s.to)}.`
            : `${titled(name)} (${magText(magnitude)}), in ${constellation}, ${first.alt > LOWEST + 1.5 ? `is out at ${at(s.from)}, ${whereIs(first)}` : `comes up in the ${compass(first.az)} by ${at(s.from)}`}, ${s.best - s.from > 0.4 * HOUR && s.to - s.best > 0.4 * HOUR ? `highest at ${at(s.best)}, ${whereIs(s)}` : `best at ${at(s.best)}, ${whereIs(s)}`}, ${s.to > (sunrise ?? end) - 1.6 * HOUR ? 'until dawn' : `until ${at(s.to)}`}.`;
        put('planet', name, 6 - magnitude * 0.9 + min(2, s.alt / 25) + (twilight ? -1.5 : 0), how ? `${sentence} ${how}` : sentence, { ...s, constellation });
        for (const c of configurations(name, middle - 6 * DAY, middle + 6 * DAY)) if (c.name === 'opposition') put('planet', name, 7, `${titled(name)} is ${abs(c.t - middle) < 0.6 * DAY ? 'opposite the Sun tonight' : `within days of its opposition (${dateText(place, c.t, { year: false })})`}: nearest, brightest and up all night.`, { ...s, constellation, opposition: c.t });
    }

    // What stands close together.
    const pairs = [], bright = ['Aldebaran', 'Regulus', 'Spica', 'Antares', 'Pollux', 'Alcyone'];
    if (ups.length) { for (const s of seen) pairs.push(['moon', s.name, 7]); for (const b of bright) pairs.push(['moon', b, 4]); }
    seen.forEach((a, i) => { for (const b of seen.slice(i + 1)) pairs.push([a.name, b.name, 4]); for (const b of bright) pairs.push([a.name, b, 3]); });
    for (const [a, b, near] of pairs) {
        // The Moon goes some seven degrees in half a day, planets hardly two.
        if (separation(observe(a, place, middle), observe(b, place, middle)) > near + (a === 'moon' ? 8 : 2)) continue;
        const A = a === 'moon' ? ups : visibleFrom(a, place, noon, end, {}), B = visibleFrom(b, place, noon, end, {});
        let best = null;
        for (const p of A) for (const q of B) { const from = max(p.from, q.from), to = min(p.to, q.to); if (to - from < 5 * MINUTE) continue; for (let k = 0; k <= 8; k++) { const t = from + (to - from) * k / 8, [x, y] = [observe(a, place, t), observe(b, place, t)], d = separation(x, y); if (!best || d < best.d) best = { d, t, x, y, from, to }; } }
        if (!best || best.d > near) continue;
        const { d, t, x, y } = best, other = b === 'Alcyone' ? 'the Pleiades' : titled(b), dAz = turn(y.az - x.az) * Math.cos(x.alt * Math.PI / 180), dAlt = y.alt - x.alt, side = abs(dAz) > abs(dAlt) ? (dAz > 0 ? 'to the right of' : 'to the left of') : dAlt > 0 ? 'above' : 'below';
        put('meeting', [a, b], 9.5 - d * 0.6 - (b === 'Alcyone' || bright.includes(b) ? 1.5 : 0), `${cap(other)} stands ${d < 1 ? `only ${d < 0.2 ? d.toFixed(2) : d.toFixed(1)}°` : `${round(d)}°`} ${side} ${titled(a)}, closest at ${at(t)}, ${whereIs(x)}.${d < 2.5 ? ' Both fit in a pair of binoculars.' : ''}`, { from: best.from, to: best.to, best: t, alt: x.alt, az: x.az, separation: d });
    }

    // Eclipses: of the Moon in the night, of the sun by day.
    for (const e of lunarEclipses(noon, end)) {
        const here = lunarAt(e, place);
        if (here.visible === 'none' || e.type === 'penumbral') { if (here.visible !== 'none') put('eclipse', e, 4, `The Moon goes through the Earth's outer shadow around ${at(e.t)}: one side of it is a little grey.`, { best: e.t }); continue; }
        put('eclipse', e, 20, `${e.type === 'total' ? 'A total' : 'A partial'} eclipse of the Moon: the shadow comes at ${at(e.partial[0])}, ${e.total ? `the Moon is red from ${at(e.total[0])} to ${at(e.total[1])}` : `most of it at ${at(e.t)}, ${round(e.magnitude * 100)} % of its width`}, and it is over at ${at(e.partial[1])}${here.rise ? `. The Moon rises within it, at ${at(here.rise)}` : here.set ? `. The Moon sets within it, at ${at(here.set)}` : ''}.`, { from: e.partial[0], to: e.partial[1], best: e.t });
    }
    for (const e of solarEclipses(start - HOUR * 6, start + 1.5 * DAY)) {
        const here = solarAt(e, place);
        if (!here.visible || here.visible.best < start || here.visible.best > end) continue;
        const v = here.visible, inner = here.type !== 'partial' && here.innerStart >= v.from && here.innerEnd <= v.to;
        put('eclipse', e, 25, `${v.best < start + DAY ? 'Today' : 'Tomorrow'} the Moon goes before the Sun, from ${at(v.from)} to ${at(v.to)}: ${inner ? `${here.type} for ${round(here.duration)} seconds from ${at(here.innerStart)}` : `at ${at(v.best)}, ${round(v.obscuration * 100)} % of it is covered`}. Never look without eclipse glasses${inner && here.type === 'total' ? ', but in the total part' : ''}.`, { from: v.from, to: v.to, best: v.best });
    }

    // Meteors.
    for (const s of SHOWERS) {
        const off = pastMost(s, middle) / 0.9856;
        if (abs(off) > s.days + 0.5 || !some.from) continue;
        let best = null;
        for (let t = some.from; t <= (some.to ?? end); t += 20 * MINUTE) { const { alt } = observe({ ra: s.ra, dec: s.dec, name: s.name }, place, t); if (alt < 8) continue; const lost = moonUp(t) ? phase.lit * 1.6 : 0, rate = s.rate * Math.sin(alt * Math.PI / 180) * 2.2 ** -(0.7 + lost + (sunAlt(t) > -16 ? 0.8 : 0)) * (abs(off) < 0.5 ? 1 : 0.55); if (!best || rate > best.rate) best = { t, rate, alt }; }
        if (best && best.rate > 3) put('meteors', s.name, 5 + min(6, best.rate / 8), `The ${s.name} are ${abs(off) < 0.6 ? 'at their most' : off < 0 ? 'rising to their most' : 'falling off'}: around ${at(best.t)} perhaps ${best.rate > 25 ? round(best.rate / 10) * 10 : round(best.rate / 5) * 5 || 3} meteors an hour, anywhere in the sky${moonUp(best.t) && phase.lit > 0.4 ? '; the Moon drowns the faint ones' : ''}.`, { best: best.t, rate: best.rate });
    }

    // The stars at a good hour, and the Milky Way.
    const hour = full.from ? min(full.from + 1.2 * HOUR, (full.from + (full.to ?? end)) / 2) : some.from ? (some.from + (some.to ?? end)) / 2 : null;
    if (hour !== null) {
        const sky = skyOver(place, hour), figures = CONSTELLATIONS.map((c) => { const h = sky.at(fromAngles(c.at.ra, c.at.dec)), light = c.stars.reduce((s, x) => s + 10 ** (-0.4 * max(0, x.mag)), 0) + c.stars.filter((x) => x.mag < 3).length * 0.12; return { name: c.name, ...h, light }; }).filter((c) => c.alt > 25 && c.light > 0.45).sort((a, b) => b.light - a.light).slice(0, 4);
        const [star] = STARS.filter((s) => s.mag < 1.6 && sky.star(s).alt > 15).sort((a, b) => a.mag + dimming(sky.star(a).alt) - b.mag - dimming(sky.star(b).alt));
        if (figures.length) put('stars', figures.map((f) => f.name), 3.5, `At ${at(hour)}, look for ${listed(figures.map((f) => `${f.name} (${f.alt > 78 ? 'overhead' : compass(f.az)})`))}.${star ? ` The brightest star is ${star.name}, ${whereIs(sky.star(star))}.` : ''}`, { best: hour });
        if (full.from) {
            const lit = (t) => moonUp(t) && phase.lit > 0.15, centre = fromGalactic(3, -3);
            let best = null;
            for (let t = full.from; t <= (full.to ?? end); t += 20 * MINUTE) { if (lit(t)) continue; const { alt, az } = observe({ ...centre, name: 'centre' }, place, t); if (!best || alt > best.alt) best = { t, alt, az }; }
            const arch = (h) => max(...[60, 80, 100, 120, 140, 160, 180, 200, 240, 280, 300].map((l) => { const { ra, dec } = fromGalactic(l, 0); return h.at(fromAngles(ra, dec)).alt; }));
            if (best && best.alt > 12) put('milky way', 'milky way', 5, `Away from lamps the brightest part of the Milky Way is ${whereIs(best)} at ${at(best.t)}, with no Moon.`, { best: best.t });
            else if (!lit(hour) && arch(sky) > 55) put('milky way', 'milky way', 3, 'Away from lamps the Milky Way goes high over the sky, with no Moon to drown it.', { best: hour });
        }
    }
    items.sort((a, b) => b.score - a.score);
    const text = [`${place.name ? `${place.name}, ` : ''}${dateText(place, start)}. ${night}`, ...(items.length ? items.map((i) => i.sentence) : ['There is nothing much to be seen with the naked eye.'])].join('\n');
    return { place, day: start, sunset, sunrise, darkFrom: full.from, darkTo: full.to, deepest: deep, moon: phase, items, text, toString() { return text; } };
}
/** The first night from a day on, within `days`, that has something of a kind ('meeting', 'eclipse', 'meteors', ...): what `tonight` says of it, or null. */
export function nextNight(where, kind, from = Date.now(), days = 60) { const place = placeOf(where), start = dayStart(place, instant(from).ms); for (let d = 0; d < days; d++) { const n = tonight(place, start + (d + 0.5) * DAY); if (n.items.some((i) => i.kind === kind)) return n; } return null; }
