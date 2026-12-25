// lib/sky/when.js: questions about the sky in plain words: "next full moon", "when is Venus highest this winter", "next total eclipse
// seen from Madrid". It knows the kinds of questions below and says so when it does not understand one.

import { DAY, MONTHS, clock, dateText, dayStart, instant, turn } from './time.js';
import { compass, placeOf } from './coords.js';
import { look, observe, titled } from './bodies.js';
import { findStar } from './stars.js';
import { PHASES, configurations, dayAt, meetings, moonDistances, moonPhases, risings, root, seasons, transits, turns } from './events.js';
import { lunarAt, lunarEclipses, solarAt, solarEclipses } from './eclipses.js';
import { SHOWERS, cap, neededDark, visibleFrom, whereIs } from './tonight.js';

const YEAR = 365.2425 * DAY, { abs, round } = Math;

// Towns, from memory, to about 0.1 degree.
const TOWNS = `Oslo 59.9 10.7 Europe/Oslo;Bergen 60.4 5.3 Europe/Oslo;Tromsø 69.6 19 Europe/Oslo;Stockholm 59.3 18.1 Europe/Stockholm;Copenhagen 55.7 12.6 Europe/Copenhagen;Helsinki 60.2 24.9 Europe/Helsinki;Reykjavik 64.1 -21.9 Atlantic/Reykjavik;London 51.5 -0.1 Europe/London;Dublin 53.3 -6.3 Europe/Dublin;Edinburgh 56 -3.2 Europe/London;Paris 48.9 2.4 Europe/Paris;Madrid 40.4 -3.7 Europe/Madrid;Barcelona 41.4 2.2 Europe/Madrid;Lisbon 38.7 -9.1 Europe/Lisbon;Berlin 52.5 13.4 Europe/Berlin;Munich 48.1 11.6 Europe/Berlin;Vienna 48.2 16.4 Europe/Vienna;Zurich 47.4 8.5 Europe/Zurich;Amsterdam 52.4 4.9 Europe/Amsterdam;Brussels 50.8 4.4 Europe/Brussels;Rome 41.9 12.5 Europe/Rome;Milan 45.5 9.2 Europe/Rome;Athens 38 23.7 Europe/Athens;Istanbul 41 29 Europe/Istanbul;Warsaw 52.2 21 Europe/Warsaw;Prague 50.1 14.4 Europe/Prague;Budapest 47.5 19 Europe/Budapest;Kyiv 50.5 30.5 Europe/Kyiv;Moscow 55.8 37.6 Europe/Moscow;Cairo 30 31.2 Africa/Cairo;Luxor 25.7 32.6 Africa/Cairo;Nairobi -1.3 36.8 Africa/Nairobi;Lagos 6.5 3.4 Africa/Lagos;Cape Town -33.9 18.4 Africa/Johannesburg;Johannesburg -26.2 28 Africa/Johannesburg;Dubai 25.2 55.3 Asia/Dubai;Tehran 35.7 51.4 Asia/Tehran;Delhi 28.6 77.2 Asia/Kolkata;Mumbai 19.1 72.9 Asia/Kolkata;Bangkok 13.8 100.5 Asia/Bangkok;Singapore 1.3 103.8 Asia/Singapore;Beijing 39.9 116.4 Asia/Shanghai;Shanghai 31.2 121.5 Asia/Shanghai;Hong Kong 22.3 114.2 Asia/Hong_Kong;Seoul 37.6 127 Asia/Seoul;Tokyo 35.7 139.7 Asia/Tokyo;Sydney -33.9 151.2 Australia/Sydney;Melbourne -37.8 145 Australia/Melbourne;Perth -32 115.9 Australia/Perth;Auckland -36.8 174.8 Pacific/Auckland;Honolulu 21.3 -157.9 Pacific/Honolulu;Anchorage 61.2 -149.9 America/Anchorage;Vancouver 49.3 -123.1 America/Vancouver;Seattle 47.6 -122.3 America/Los_Angeles;San Francisco 37.8 -122.4 America/Los_Angeles;Los Angeles 34.1 -118.2 America/Los_Angeles;Denver 39.7 -105 America/Denver;Dallas 32.8 -96.8 America/Chicago;Houston 29.8 -95.4 America/Chicago;Chicago 41.9 -87.6 America/Chicago;Toronto 43.7 -79.4 America/Toronto;New York 40.7 -74 America/New_York;Boston 42.4 -71.1 America/New_York;Washington 38.9 -77 America/New_York;Miami 25.8 -80.2 America/New_York;Mexico City 19.4 -99.1 America/Mexico_City;Bogotá 4.7 -74.1 America/Bogota;Lima -12 -77 America/Lima;Rio de Janeiro -22.9 -43.2 America/Sao_Paulo;São Paulo -23.6 -46.6 America/Sao_Paulo;Buenos Aires -34.6 -58.4 America/Argentina/Buenos_Aires;Santiago -33.4 -70.7 America/Santiago`
    .split(';').map((s) => { const m = /^(.+) (-?[\d.]+) (-?[\d.]+) (\S+)$/.exec(s); return { name: m[1], lat: Number(m[2]), lon: Number(m[3]), zone: m[4] }; });
const plain = (s) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/ø/g, 'o').toLowerCase();
/** A town by its name, or undefined. */
export const townNamed = (name) => TOWNS.find((t) => plain(t.name) === plain(name));

export const QUESTIONS = ['next full moon (new moon, first quarter, last quarter, supermoon)', 'next total eclipse of the sun, seen from Madrid', 'next eclipse of the moon', 'when does Jupiter rise tomorrow', 'sunset on 2026-06-21', 'when does it get dark', 'when is Venus highest this winter', 'next solstice (equinox)', 'opposition of Mars', 'greatest elongation of Mercury', 'when do Jupiter and Saturn meet', 'next transit of Mercury', 'when are the Perseids'];

const NAMES = ['sun', 'moon', 'mercury', 'venus', 'mars', 'jupiter', 'saturn', 'uranus', 'neptune'];
function bodiesIn(q) {
    const found = NAMES.map((n) => ({ n, at: q.search(new RegExp(`\\b${n}\\b`)) })).filter((x) => x.at >= 0).sort((a, b) => a.at - b.at).map((x) => x.n);
    for (const w of q.match(/[a-z]{4,}/g) || []) { const s = findStar(w); if (s) found.push(s.name); }
    return found;
}

/** The time a question is about: { from, to, said }. `said` is how it was put, or null when nothing was said. */
function periodOf(q, now, place) {
    const day = dayStart(place, now), iso = /(\d{4}-\d\d-\d\d)/.exec(q);
    if (iso) { const from = dayStart(place, iso[1]); return { from, to: from + DAY, said: 'day' }; }
    if (/\btomorrow\b/.test(q)) { const from = dayStart(place, day + 1.5 * DAY); return { from, to: from + DAY, said: 'day' }; }
    if (/\b(tonight|today)\b/.test(q)) return { from: /tonight/.test(q) ? day + DAY / 2 : day, to: day + DAY * (/tonight/.test(q) ? 1.5 : 1), said: 'day' };
    const months = MONTHS.map((m) => m.toLowerCase()), m = months.findIndex((x) => new RegExp(`\\b(in|this|next|of) ${x}\\b`).test(q)), y = /\b(?:in|of|during|year|after) (\d{4})\b/.exec(q) || (m >= 0 && new RegExp(`${months[m]} (\\d{4})`).exec(q));
    const year = new Date(now).getUTCFullYear(), iso2 = (a, b) => `${a}-${String(b).padStart(2, '0')}-01`, monthFrom = (a, b) => dayStart(place, iso2(a + Math.floor(b / 12), b % 12 + 1));
    if (m >= 0) { let a = y ? Number(y[1]) : year; if (!y && monthFrom(a, m + 1) < now) a++; return { from: Math.max(y ? 0 : now, monthFrom(a, m)), to: monthFrom(a, m + 1), said: 'month' }; }
    if (y && /after/.test(y[0])) return { from: monthFrom(Number(y[1]) + 1, 0), to: null, said: 'after' };
    if (y) return { from: monthFrom(Number(y[1]), 0), to: monthFrom(Number(y[1]) + 1, 0), said: 'year' };
    if (/\bthis year\b/.test(q)) return { from: now, to: monthFrom(year + 1, 0), said: 'year' };
    if (/\bnext year\b/.test(q)) return { from: monthFrom(year + 1, 0), to: monthFrom(year + 2, 0), said: 'year' };
    if (/\bthis month\b/.test(q)) { const b = new Date(now).getUTCMonth(); return { from: now, to: monthFrom(year, b + 1), said: 'month' }; }
    const s = ['spring', 'summer', 'autumn', 'winter'].findIndex((x) => new RegExp(`\\b${x === 'autumn' ? '(autumn|fall)' : x}\\b`).test(q));
    if (s >= 0) {
        // By the sun's quarters; south of the equator half a year later.
        const quarter = (s + (place.lat < 0 ? 2 : 0)) % 4, all = [year - 1, year, year + 1, year + 2].flatMap((a) => seasons(a).map((x) => x.t)), k = all.findIndex((t, i) => i % 4 === quarter && all[i + 1] > now);
        return { from: Math.max(now, all[k]), to: all[k + 1], said: 'season' };
    }
    return { from: now, to: null, said: null };
}

/**
 * The answer to a question: { question, t (ms, or null when it does not happen), sentence, ... } with what was found; as a string it is the sentence. `place` is needed for what depends on it, unless the
 * question names a town ("from Oslo"); `now` is the moment from which "next" counts. A question that is not understood throws, with the kinds that are.
 */
export function when(question, { place: given, now: moment = Date.now() } = {}) {
    const q = plain(String(question)).replace(/[?!]/g, '').replace(/\s+/g, ' ').trim(), now = instant(moment).ms, named = TOWNS.filter((t) => new RegExp(`\\b(?:from|in|at|over|for) ${plain(t.name)}\\b`).test(q)).sort((a, b) => b.name.length - a.name.length)[0], known = named || (given ? placeOf(given) : null), place = known || { lat: 0, lon: 0, zone: 0 };
    const missing = /\b(?:seen|visible) from (.+)$/.exec(q);
    if (missing && !named && !/here|home/.test(missing[1])) throw new RangeError(`sky: '${missing[1]}' is not among the towns known here; give { place: { lat, lon, zone } } and ask "seen from here"`);
    const words = q.replace(named ? new RegExp(`\\b(?:from|in|at|over|for) ${plain(named.name)}\\b`) : /$^/, ''), { from, to, said } = periodOf(words, now, place), has = (re) => re.test(words), need = (what) => { if (!known) throw new RangeError(`sky: ${what} depends on the place; give { place } or name a town`); };
    const zone = known ? '' : ' UT', day = (t) => dateText(place, t), hour = (t) => `${clock(place, t)}${zone}`, full = (t) => `on ${day(t)} at ${hour(t)}`, here = known ? ` from ${known.name ?? 'there'}` : '', answer = (t, sentence, more = {}) => ({ question, t, sentence, ...more, toString() { return sentence; } });
    // Looks on in pieces until something is found, or the end that was asked for.
    const search = (find, piece, most) => { const end = to ?? from + most; for (let a = from; a < end; a += piece) { const r = find(a, Math.min(end, a + piece)); if (r) return r; } return null; }, none = (what) => answer(null, `There is no ${what} ${said ? 'in that time' : 'in the time looked through'}${here}.`);
    const bodies = bodiesIn(words), planet = bodies.find((b) => b !== 'sun' && b !== 'moon' && NAMES.includes(b));

    if (has(/eclipse/)) {
        const kind = (/\b(total|annular|partial)\b/.exec(words) || [])[1], moon = has(/moon|lunar/) && !has(/sun|solar/), local = /\b(from|in|at|over|for|visible|seen|here)\b/.test(q) && known && (named || has(/seen|visible|here/)), what = `${kind ? `${kind} ` : ''}eclipse of the ${moon ? 'Moon' : 'Sun'}`;
        if (has(/\b(seen|visible|here)\b/)) need('what is seen of an eclipse');
        if (moon) {
            const e = search((a, b) => lunarEclipses(a, b).find((x) => (kind ? x.type === kind : x.type !== 'penumbral') && (!local || lunarAt(x, known).visible !== 'none')), YEAR, 40 * YEAR);
            if (!e) return none(what);
            const see = known ? lunarAt(e, known) : null;
            return answer(e.t, `${cap(e.type)} eclipse of the Moon on ${day(e.t)}: in the shadow from ${hour(e.partial[0])} to ${hour(e.partial[1])}${e.total ? `, all of it from ${hour(e.total[0])} to ${hour(e.total[1])}` : `, at the most ${round(e.magnitude * 100)} % of its width`}${see ? see.visible === 'none' ? `; the Moon is down${here}` : see.visible === 'part' ? `; seen in part${here}, as the Moon ${see.rise ? `rises at ${hour(see.rise)}` : `sets at ${hour(see.set)}`}` : `; all of it is seen${here}` : ''}.`, { eclipse: e, here: see });
        }
        if (local) {
            const r = search((a, b) => { for (const e of solarEclipses(a, b)) { const h = solarAt(e, known); if (h.visible && h.visible.best > now && (kind === 'partial' ? h.type === 'partial' : kind ? h.type === kind && h.innerStart >= h.visible.from && h.innerEnd <= h.visible.to : h.visible.magnitude > 0.01)) return { e, h }; } return null; }, 5 * YEAR, kind && kind !== 'partial' ? 1000 * YEAR : 60 * YEAR);
            if (!r) return none(what);
            const { e, h } = r, v = h.visible;
            return answer(v.best, h.type !== 'partial' ? `${cap(h.type)} eclipse of the Sun${here} on ${day(h.max)}: ${h.type} for ${round(h.duration)} s from ${hour(h.innerStart)}, the Sun ${whereIs({ az: h.azimuth, alt: h.altitude })}. The whole goes from ${hour(v.from)} to ${hour(v.to)}.` : `The next one${here} is on ${day(v.best)}, partial there: from ${hour(v.from)} to ${hour(v.to)}, at the most ${round(v.obscuration * 100)} % of the Sun covered, at ${hour(v.best)}.`, { eclipse: e, here: h });
        }
        const e = search((a, b) => solarEclipses(a, b).find((x) => !kind || x.type === kind || (kind === 'total' && x.type === 'hybrid')), YEAR, 40 * YEAR);
        if (!e) return none(what);
        const spot = e.at && `${abs(e.at.lat).toFixed(0)}° ${e.at.lat < 0 ? 'south' : 'north'}, ${abs(e.at.lon).toFixed(0)}° ${e.at.lon < 0 ? 'west' : 'east'}`, h = known ? solarAt(e, known) : null;
        return answer(e.t, `${cap(e.type)} eclipse of the Sun ${full(e.t)}${spot ? `, greatest at ${spot}, where it lasts ${e.duration >= 60 ? `${Math.floor(round(e.duration) / 60)} min ` : ''}${round(e.duration) % 60} s` : ''}${h ? h.visible ? `; ${round(h.visible.obscuration * 100)} % of the Sun is covered${here} at ${hour(h.visible.best)}` : `; nothing of it is seen${here}` : ''}.`, { eclipse: e, here: h });
    }
    if (has(/super ?moon/)) {
        const f = search((a, b) => moonPhases(a, b, 'full moon').map((p) => ({ ...p, near: moonDistances(p.t - 16 * DAY, p.t + 16 * DAY).filter((x) => x.name === 'perigee').sort((x, y) => abs(x.t - p.t) - abs(y.t - p.t))[0] })).find((p) => p.near && abs(p.near.t - p.t) < 1.3 * DAY && p.near.distance < 361500), YEAR, 5 * YEAR);
        return f ? answer(f.t, `A full Moon near the Earth ${full(f.t)}: it is ${round(f.near.distance / 100) * 100} km away at its nearest, ${full(f.near.t)}.`, f) : none('such full Moon');
    }
    const phase = PHASES.find((p) => words.includes(p)) || (has(/half moon/) ? 'first quarter' : null);
    if (phase) { const [p] = moonPhases(from, to ?? from + 35 * DAY, phase); return p ? answer(p.t, `${cap(phase)} ${full(p.t)}.`, p) : none(phase); }
    if (has(/transit/) && (planet === 'mercury' || planet === 'venus')) {
        const t = search((a, b) => transits(planet, a, b)[0], 8 * YEAR, 250 * YEAR);
        if (!t) return none(`transit of ${titled(planet)}`);
        const up = known && [t.start, t.t, t.end].map((x) => observe('sun', known, x).alt > 0);
        return answer(t.t, `${titled(planet)} goes across the Sun on ${day(t.t)}, from ${hour(t.start)} to ${hour(t.end)}${known ? up.every(Boolean) ? `; all of it is seen${here}` : up.some(Boolean) ? `; a part of it is seen${here}` : `; the Sun is down${here}` : ''}.`, t);
    }
    const shower = SHOWERS.find((s) => words.includes(plain(s.name)));
    if (shower || has(/meteor|shooting star/)) {
        const all = (shower ? [shower] : SHOWERS.filter((s) => s.rate >= 40)).map((s) => { const lon = (t) => turn(observe('sun', place, t).lon - s.lon), t0 = from + ((((s.lon - observe('sun', place, from).lon) % 360) + 360) % 360) / 360 * YEAR; return { s, t: root(lon, t0 - 5 * DAY, t0 + 5 * DAY) }; }).sort((a, b) => a.t - b.t), [{ s, t }] = all;
        return answer(t, `The ${s.name} are at their most around ${day(t)}, up to ${s.rate} meteors an hour under the best sky with their source overhead. The Moon is ${round(look('moon', t).lit * 100)} % lit.`, { shower: s });
    }
    if (has(/solstice|equinox|(start|beginning|first day) of (spring|summer|autumn|fall|winter)/)) {
        const s = ['spring', 'summer', 'autumn', 'winter'].findIndex((x) => words.includes(x) || (x === 'autumn' && has(/\bfall\b/))), quarter = s < 0 ? -1 : (s + (place.lat < 0 ? 2 : 0)) % 4, start = s < 0 ? from : now, year = new Date(start).getUTCFullYear();
        const hit = [year, year + 1].flatMap((a) => seasons(a).map((x, k) => ({ ...x, k }))).find((x) => x.t > start && (quarter < 0 ? (has(/solstice/) ? x.k % 2 === 1 : x.k % 2 === 0) && MONTHS.every((m, i) => !words.includes(m.toLowerCase()) || i === x.k * 3 + 2) : x.k === quarter));
        return hit ? answer(hit.t, `The ${cap(hit.name)} is ${full(hit.t)}.`, hit) : none('such day');
    }
    if (has(/brightest/) && planet === 'venus') {
        const b = search((x, y) => turns((t) => look('venus', t).magnitude, x - 6 * DAY, y + 6 * DAY, 3 * DAY).find((r) => r.t >= x && r.t < y && abs(look('venus', r.t).elongation) > 15), YEAR, 3 * YEAR);
        return b ? answer(b.t, `Venus is brightest around ${day(b.t)}, magnitude ${b.value.toFixed(1).replace('-', '\u2212')}, in the ${look('venus', b.t).elongation > 0 ? 'evening' : 'morning'}.`, b) : none('such day of Venus');
    }
    if (has(/opposition|elongation|(superior|inferior) conjunction|brightest/) && planet) {
        const inner = planet === 'mercury' || planet === 'venus', want = has(/opposition|brightest/) && !inner ? /opposition/ : has(/inferior/) ? /inferior/ : has(/superior/) ? /superior/ : /elongation/, edge = has(/east|evening/) ? /east/ : has(/west|morning/) ? /west/ : /./;
        if (inner && has(/opposition/)) return answer(null, `${titled(planet)} is never opposite the Sun: it goes round within the Earth's orbit.`);
        const c = search((a, b) => configurations(planet, a - 6 * DAY, b + 6 * DAY).find((x) => x.t >= a && x.t < b && want.test(x.name) && edge.test(x.name)), YEAR, 5 * YEAR), l = c && look(planet, c.t);
        return c ? answer(c.t, `${titled(planet)}: ${c.name} ${full(c.t)}${/elongation/.test(c.name) ? `, ${c.elongation.toFixed(1)}° from the Sun, seen in the ${/east/.test(c.name) ? 'evening' : 'morning'}` : ''}, magnitude ${l.magnitude.toFixed(1).replace('-', '\u2212')}${/opposition/.test(c.name) ? `, ${observe(planet, place, c.t).distance.toFixed(2)} au away` : ''}.`, c) : none(`such place of ${titled(planet)}`);
    }
    if (bodies.length >= 2 && has(/meet|conjunction|close|near|together|pass/)) {
        const [a, b] = bodies, fast = bodies.includes('moon'), m = search((x, y) => meetings(a, b, x - 4 * DAY, y + 4 * DAY, { within: fast ? 12 : 8, ...(known ? { place: known } : {}) }).find((r) => r.t >= x && r.t < y), fast ? 60 * DAY : YEAR, 40 * YEAR);
        if (!m) return none(`meeting of ${titled(a)} and ${titled(b)}`);
        const { elongation } = look(a === 'moon' ? b : a, m.t);
        return answer(m.t, `${cap(titled(a))} and ${titled(b)} are nearest together ${full(m.t)}, ${m.separation < 1 ? `${(m.separation * 60).toFixed(m.separation < 0.2 ? 1 : 0)}′` : `${m.separation.toFixed(1)}°`} apart${abs(elongation) < 12 ? ', but too near the Sun to be seen' : elongation > 0 ? ', in the evening sky' : ', in the morning sky'}.`, m);
    }
    if (has(/\b(gets? dark|dark|twilight|dusk|dawn)\b/)) {
        need('twilight');
        const d = dayAt(known, said ? from + (said === 'day' && /tonight/.test(q) ? 0 : DAY / 2) : now), morning = has(/dawn|morning/), t = morning ? d.dawn : d.dusk, end = t.astronomical ?? t.nautical ?? t.civil;
        return end ? answer(end, `${morning ? 'The first light comes' : 'It is dark'}${here} ${morning ? 'at' : 'from'} ${hour(end)} on ${day(end)}${t.astronomical ? '' : ', as dark as it gets that night'}${(morning ? d.sunrise : d.sunset) === null ? '; the Sun does not come up that day' : `; the Sun ${morning ? `rises at ${hour(d.sunrise)}` : `sets at ${hour(d.sunset)}`}`}.`, { day: d }) : answer(null, `It does not get dark${here} that day.`, { day: d });
    }
    const verb = has(/sunrise|moonrise|\brises?\b|\bcomes? up\b/) ? 'rise' : has(/sunset|moonset|\bsets?\b|\bgoes? down\b/) ? 'set' : null, body = has(/sunrise|sunset/) ? 'sun' : has(/moonrise|moonset/) ? 'moon' : bodies[0];
    if (verb && body) {
        need('rising and setting');
        // "Next" counts from now; a time that was named has its own.
        const r = risings(body, known, from, from + (said === 'day' ? 1 : 2) * DAY), t = r[verb][0];
        if (t) { const o = observe(body, known, t); return answer(t, `${cap(titled(body))} ${verb}s${here} ${full(t)}, in the ${compass(o.az)}.`, { azimuth: o.az }); }
        return answer(null, `${cap(titled(body))} does not ${verb}${here} ${said === 'day' ? 'that day' : 'these days'}: it is ${r.up ? 'up' : 'down'} all the time.`);
    }
    if (has(/highest|best|visible|seen|see\b/) && body) {
        need('how high something stands');
        const a = said ? from : now, b = to ?? now + (planet ? 400 : 30) * DAY;
        return highest(body, known, a, b, { answer, hour, day, here });
    }
    throw new RangeError(`sky: '${question}' is not understood. It can be asked: ${QUESTIONS.join('; ')}`);
}

// The day on which something stands highest while it is dark enough to see it.
function highest(body, place, a, b, { answer, hour, day, here }) {
    if (body === 'sun') {
        let best = null;
        for (let t = dayStart(place, a) + DAY / 2; t <= b + DAY / 2; t += Math.max(DAY, (b - a) / 60)) { const [x] = risings('sun', place, t - DAY / 2, t + DAY / 2).transit; if (x && x.t >= a && (!best || x.alt > best.alt)) best = x; }
        return best ? answer(best.t, `The Sun stands highest${here} on ${day(best.t)} at ${hour(best.t)}, ${best.alt.toFixed(1)}° up.`, best) : answer(null, `The Sun does not come up${here} in that time.`);
    }
    // Before the search by days, each night's best: at the ends of the time in which it is dark, or where it goes through the meridian.
    const first = dayStart(place, a) + DAY / 2, nights = Math.max(1, Math.round((b - a) / DAY)), step = Math.max(1, Math.round(nights / 60)), of = (n) => { const from = first + n * DAY, spans = visibleFrom(body, place, from, from + DAY).filter((s) => s.best >= a && s.best <= b + DAY); return spans.length ? spans.reduce((x, y) => (y.alt > x.alt ? y : x)) : null; };
    let best = null;
    const better = (x, y) => x && (!y || x.alt > y.alt + 0.25 || (x.alt > y.alt - 0.25 && x.mag < y.mag - 0.02)), take = (n) => { const s = of(n); if (better(s, best)) best = { ...s, n }; };
    for (let n = 0; n < nights; n += step) take(n);
    if (!best) return answer(null, `${cap(titled(body))} is not to be seen${here} in that time: it is too near the Sun, too low or too faint.`);
    const middle = best.n;
    if (step > 1) for (let n = Math.max(0, middle - step); n <= Math.min(nights - 1, middle + step); n++) take(n);
    const { elongation } = look(body, best.best), inner = body === 'venus' || body === 'mercury';
    return answer(best.best, `${cap(titled(body))} stands highest${here} on ${day(best.best)} at ${hour(best.best)}, ${whereIs(best)}${inner ? `, ${elongation > 0 ? 'after sunset' : 'before sunrise'}` : ''}, magnitude ${best.mag.toFixed(1).replace('-', '\u2212')}.`, { ...best, t: best.best, dark: neededDark(best.mag) });
}
