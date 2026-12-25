// apps/sky/words.js: what a sentence wants of the page. Fixed forms, no understanding: what fits none of them goes to `when` of
// lib/sky, which says itself what it can be asked.

import { DAY, MONTHS, TOWNS, dayStart, findComet, findConstellation, findStar, townNamed, wallClock, zoneOffset } from '/lib/sky/index.js';

const HOUR = DAY / 24, BODIES = ['sun', 'moon', 'mercury', 'venus', 'mars', 'jupiter', 'saturn', 'uranus', 'neptune'], MONTH = MONTHS.map((m) => m.toLowerCase()), NAMED = MONTH.map((m) => `${m}|${m.slice(0, 3)}`).join('|');
const POINTS = { north: 0, 'north-east': 45, northeast: 45, east: 90, 'south-east': 135, southeast: 135, south: 180, 'south-west': 225, southwest: 225, west: 270, 'north-west': 315, northwest: 315 }, POINT = Object.keys(POINTS).sort((a, b) => b.length - a.length).join('|');
export const EXAMPLES = ['What can I see tonight?', 'When is the next eclipse in Madrid?', 'My birthday is 3 May', 'Where does the sun set on my birthday?', 'When is the next total eclipse of the Sun?', 'When is Venus highest this winter?', 'When do Jupiter and Saturn meet?', 'When are the Perseids?', 'Show Orion', 'Go near Saturn', 'Go to Sydney', 'An hour a second', 'Stop', 'The way of Mars from November 2026 to June 2027', 'The way of Halley', 'A sundial for a wall facing 195', 'The calendar of 2027', 'Red light'];
const plain = (s) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/ø/g, 'o').toLowerCase();

/** The moment a place's clocks show a day and an hour. */
export function wallTo(place, year, month, day, hours = 0) { const wall = Date.UTC(year, month - 1, day) + hours * HOUR, first = wall - zoneOffset(place, wall) * HOUR; return wall - zoneOffset(place, first) * HOUR; }
export const iso = (y, m, d) => `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
/** A day in words, '3 May', 'May 3 2027' or '2027-05-03': { year (or null), month, day, text (the words) }; null when there is none. */
export function dayIn(q) {
    let m = /\b(\d{4})-(\d\d)-(\d\d)\b/.exec(q);
    const good = (year, month, day, text) => { if (month < 1 || month > 12 || day < 1 || new Date(Date.UTC(year ?? 2024, month - 1, day)).getUTCDate() !== day) throw new Error(`There is no day ${text}`); return { year, month, day, text }; };
    if (m) return good(Number(m[1]), Number(m[2]), Number(m[3]), m[0]);
    m = new RegExp(`\\b(\\d{1,2})(?:st|nd|rd|th|\\.)?(?: of)? (${NAMED})\\b\\.?(?:,? (\\d{4})\\b)?`).exec(q);
    if (m) return good(m[3] ? Number(m[3]) : null, MONTH.findIndex((x) => x.startsWith(m[2].slice(0, 3))) + 1, Number(m[1]), m[0]);
    m = new RegExp(`\\b(${NAMED}) (\\d{1,2})(?:st|nd|rd|th)?\\b(?:,? (\\d{4})\\b)?`).exec(q);
    return m ? good(m[3] ? Number(m[3]) : null, MONTH.findIndex((x) => x.startsWith(m[1].slice(0, 3))) + 1, Number(m[2]), m[0]) : null;
}
/** The next such day from a moment on, as '2027-05-03'. */
export function nextDay({ year, month, day }, place, t) {
    if (year) return iso(year, month, day);
    const now = wallClock(place, t), today = iso(now.year, now.month, now.day);
    for (let y = now.year; ; y++) { const s = iso(y, month, day); if (s >= today && new Date(Date.UTC(y, month - 1, day)).getUTCDate() === day) return s; }
}
const hourIn = (q) => { let m = /\b(\d{1,2}):(\d\d)\b/.exec(q); if (m && m[1] < 24 && m[2] < 60) return Number(m[1]) + m[2] / 60; m = /\b(\d{1,2}) ?(am|pm)\b/.exec(q); if (m && m[1] >= 1 && m[1] <= 12) return m[1] % 12 + (m[2] === 'pm' ? 12 : 0); return /\bmidnight\b/.test(q) ? 0 : /\bnoon\b/.test(q) ? 12 : null; };
/** The moment that is said in a sentence, on the clocks of a place; null when none is. */
export function momentIn(q, place, t) {
    const hour = hourIn(q), said = dayIn(q), now = wallClock(place, t);
    let day = said ? nextDay(said, place, t) : null;
    if (!day && /\btomorrow\b/.test(q)) { const c = wallClock(place, dayStart(place, dayStart(place, t) + 1.5 * DAY)); day = iso(c.year, c.month, c.day); }
    if (!day && hour === null) return null;
    const [y, m, d] = (day || iso(now.year, now.month, now.day)).split('-').map(Number);
    return wallTo(place, y, m, d, hour ?? now.hour + now.minute / 60);
}
/** The town whose clocks a place most likely goes by: the nearest one known, or null where that is over 1000 km off. */
export function clocksAt({ lat, lon }) {
    const D = Math.PI / 180, far = (t) => 6371 * Math.acos(Math.min(1, Math.sin(lat * D) * Math.sin(t.lat * D) + Math.cos(lat * D) * Math.cos(t.lat * D) * Math.cos((lon - t.lon) * D)));
    const [near] = TOWNS.map((town) => ({ town, d: far(town) })).sort((a, b) => a.d - b.d);
    return near.d < 1000 ? near.town : null;
}
/** A place with the clocks of the nearest town, if it says none itself. */
export const withClocks = (p) => (p.zone === undefined && clocksAt(p) ? { ...p, zone: clocksAt(p).zone } : p);
/** A place that is named: a town, or 'latitude, longitude' with the clocks of the nearest town; null when there is none. */
export function placeIn(text) {
    const q = plain(text).trim(), m = /(-?\d{1,2}(?:\.\d+)?) ?°? ?([ns])?[, ]+(-?\d{1,3}(?:\.\d+)?) ?°? ?([ew])?$/.exec(q);
    if (m) { const lat = Number(m[1]) * (m[2] === 's' ? -1 : 1), lon = Number(m[3]) * (m[4] === 'w' ? -1 : 1); if (Math.abs(lat) <= 90 && Math.abs(lon) <= 180) return withClocks({ name: `${Math.abs(lat)}° ${lat < 0 ? 'S' : 'N'}, ${Math.abs(lon)}° ${lon < 0 ? 'W' : 'E'}`, lat, lon }); }
    return townNamed(q) || TOWNS.filter((t) => new RegExp(`\\b${plain(t.name)}\\b`).test(q)).sort((a, b) => b.name.length - a.name.length)[0] || null;
}
/** What is meant to be looked at: { body }, { star }, { constellation }, { comet }, { az, alt } or null. */
export function thingIn(text, t, comets = []) {
    const q = plain(text).replace(/^(?:the|planet|star|constellation|to|towards?|at) /, '').replace(/^the /, '').trim();
    if (BODIES.includes(q)) return { body: q };
    if (/^(?:zenith|up|overhead|straight up)$/.test(q)) return { az: null, alt: 88 };
    if (POINTS[q] !== undefined) return { az: POINTS[q], alt: 25 };
    const star = findStar(text.trim().replace(/^the star /i, '')) || findStar(q);
    if (star) return { star };
    const constellation = findConstellation(q);
    if (constellation) return { constellation };
    if (/^milky way$/.test(q)) return { milkyway: true };
    const comet = findComet(q, t, comets);
    return comet ? { comet } : null;
}
function spanIn(q, place, t) {
    const at = (m, y) => { const now = wallClock(place, t); return wallTo(place, y ? Number(y) : m < now.month ? now.year + 1 : now.year, m, 1); }, num = (w) => MONTH.findIndex((x) => x.startsWith(w.slice(0, 3))) + 1, days = [];
    let m = new RegExp(`from (${NAMED})(?: (\\d{4}))? (?:to|until|till) (${NAMED})(?: (\\d{4}))?`).exec(q);
    if (m) { const from = at(num(m[1]), m[2] || (m[4] && num(m[1]) <= num(m[3]) ? m[4] : undefined)), a = wallClock(place, from), y = m[4] || (num(m[3]) < a.month ? a.year + 1 : a.year), to = num(m[3]) === 12 ? wallTo(place, Number(y) + 1, 1, 1) : wallTo(place, Number(y), num(m[3]) + 1, 1); return { from, to }; }
    let rest = q; for (let k = 0; k < 2; k++) { const d = dayIn(rest); if (d) { days.push(d); rest = rest.replace(d.text, ' '); } }
    if (days.length === 2) { const [a, b] = days.map((d) => ({ ...d })); if (!a.year) a.year = b.year; const from = dayStart(place, nextDay(a, place, t)); return { from, to: dayStart(place, nextDay(b, place, from)) }; }
    m = /(?:over|for|next|in) (?:the next )?(\d{1,2}|a|one|two|three|six|twelve) (month|week|year)s?/.exec(q);
    if (m) { const n = { a: 1, one: 1, two: 2, three: 3, six: 6, twelve: 12 }[m[1]] || Number(m[1]); return { from: t, to: t + n * { month: 30.44, week: 7, year: 365.25 }[m[2]] * DAY }; }
    m = /\b(?:in|of|over) (\d{4})\b/.exec(q);
    return m ? { from: wallTo(place, Number(m[1]), 1, 1), to: wallTo(place, Number(m[1]) + 1, 1, 1) } : { from: t, to: t + 240 * DAY };
}

/** Whether nothing but a day and an hour is said, so that no other word is passed over. */
function onlyTime(q) {
    const d = dayIn(q);
    return !/[a-z]/.test((d ? q.replace(d.text, ' ') : q).replace(/\b\d{1,2}(?::\d\d)? ?(?:am|pm)?\b/g, ' ').replace(/\b(?:at|on|the|to|in|of|and|around|about|o'clock|today|tonight|tomorrow|now|noon|midday|midnight|morning|evening|night|sharp)\b/g, ' '));
}
/** What a sentence wants: { do, ... }. `now` { place, t, birthday, comets }. */
export function understand(sentence, { place, t, birthday, comets = [] }) {
    const q = plain(String(sentence)).replace(/[?!]+/g, '').replace(/[.]+$/, '').replace(/\s+/g, ' ').trim().replace(/^(?:(?:when|what time) is )?(?:the )?(?:next )?moon ?(rise|set)\b/, 'when does the moon $1'), is = (re) => re.test(q);
    if (!q) throw new Error('Nothing was said');
    let m;
    if ((m = /\bmy birthday is (?:on )?(.+)$/.exec(q))) { const d = dayIn(m[1]); if (!d) throw new Error('Which day is it? Say: my birthday is 3 May'); return { do: 'birthday', month: d.month, day: d.day }; }
    if (is(/\b(?:red|night) (?:mode|light)\b|^red\b/)) return { do: 'red', on: !is(/\b(?:off|out|no|without|end|leave)\b/) };
    if (is(/^back$|^go back$|^undo$/)) return { do: 'back' };
    if (is(/^(?:stop|pause|halt|stand still)$/)) return { do: 'play', on: false };
    if (is(/^(?:now|to now|go to now|the present|back to now)$/)) return { do: 'now' };
    if (is(/^(?:play|run|go on|start|let time run)$/)) return { do: 'play', on: true };
    if (is(/^faster$|^slower$|^backwards?$|^forwards?$/)) return { do: 'rate', change: q.replace(/s$/, '') };
    if ((m = /^(?:run |play |let time run )?(?:at )?(?:(\d+|a|an|one) )?(second|minute|hour|day)s? (?:a|per|each) second$/.exec(q))) return { do: 'rate', rate: (Number(m[1]) || 1) * { second: 1, minute: 60, hour: 3600, day: 86400 }[m[2]] };
    if (is(/\bsun ?dial/)) {
        const f = /\bfac(?:es|ing) (?:the )?(\d+(?:\.\d+)?|[a-z-]+)/.exec(q), size = /(\d+(?:\.\d+)?) ?(?:cm )?(?:x|by|×) ?(\d+(?:\.\d+)?) ?(mm|cm)?/.exec(q), tilt = /\b(?:leaning|tilted?)(?: by| at)? (\d+(?:\.\d+)?)/.exec(q), dial = {};
        const facing = f ? (POINTS[f[1]] ?? Number(f[1])) : (m = new RegExp(`\\b(${POINT}) wall`).exec(q)) ? POINTS[m[1]] : undefined;
        if (f && !(facing >= 0 && facing <= 360)) throw new Error('Which way does the wall look? Say it in degrees from north by east, or as south-west');
        if (tilt) { dial.kind = 'leaning'; dial.tilt = Number(tilt[1]); } else if (is(/\bwall\b|vertical|upright/) || (f && !is(/table|ground|garden|horizontal|flat/))) dial.kind = 'wall'; else dial.kind = 'table';
        if (facing !== undefined) dial.facing = facing;
        if (size) { const k = size[3] === 'mm' ? 1 : 10; dial.width = Number(size[1]) * k; dial.height = Number(size[2]) * k; }
        return { do: 'dial', dial };
    }
    if (is(/\bcalendar\b|\balmanac\b|\bevents (?:of|in)\b/)) { m = /\b(\d{4})\b/.exec(q); return { do: 'calendar', year: m ? Number(m[1]) : is(/next year/) ? wallClock(place, t).year + 1 : wallClock(place, t).year }; }
    if (is(/^(?:hide|no|remove|clear) (?:the )?(?:way|path)$/)) return { do: 'way', what: null };
    if (!is(/eclipse/) && ((m = /\b(?:way|path|track|course) (?:of|for) (.+)$/.exec(q)) || (m = /^(?:the )?(.+?)'s (?:way|path|track|course)\b(.*)$/.exec(q)))) {
        const name = m[1].split(/ (?:from|over|for|in|among|next|until|to) /)[0], thing = thingIn(name, t, comets);
        if (!thing || !(thing.comet || (thing.body && thing.body !== 'sun' && thing.body !== 'moon'))) throw new Error(`"${name}" has no way of its own among the stars here; name a planet, or a comet: Halley, Hale-Bopp, NEOWISE, Tsuchinshan-ATLAS`);
        // A comet's own days, when none are said.
        const said = is(/\bfrom\b|\bover\b|\bfor (?:the )?(?:next |\d|a |one|two|three|six)|\bin \d{4}|\bnext\b/), c = thing.comet;
        return { do: 'way', what: c || thing.body, ...(c && !said ? { from: wallTo(place, ...c.at.map(Math.floor)) - 75 * DAY, to: wallTo(place, ...c.at.map(Math.floor)) + 75 * DAY } : spanIn(q, place, t)) };
    }
    if ((m = /\b(?:map|path) of (?:the )?(next )?(?:(?:total|annular|solar) )*eclipse/.exec(q))) return { do: 'map' };
    if (is(/\bwhat (?:can|could|will) (?:i|we|one) see\b|\bworth (?:seeing|looking)|^tonight$|\bwhat is (?:there to see|up tonight|in the sky tonight)\b/)) { const said = townSaid(q), p = said || place; return { do: 'tonight', place: said, day: momentIn(q, p, t) }; }
    if (is(/\bwhat is (?:up|this|in the sky|there)\b|^what do i see\b|\bwhat am i looking at\b/)) return { do: 'describe' };
    if ((m = /^(?:where is|where's|show(?: me)?|find|look(?: at| to| towards)?|point (?:at|to)|go near|zoom (?:in )?(?:on|to)|follow) (.+)$/.exec(q)) && !is(/\b(?:rise|set|eclipse)s?\b/)) {
        const when = momentIn(m[1], place, t), name = m[1].replace(/ (?:tonight|now|tomorrow|at \d|on \d|on the \d|on [a-z]+ \d).*$/, ''), thing = thingIn(name, when ?? t, comets);
        if (!thing) throw new Error(`Nothing here is called "${name}". Name a planet, a bright star, a constellation, a comet or a direction`);
        return { do: 'look', thing, t: when, follow: is(/^follow/), near: is(/^(?:go near|zoom)/) };
    }
    // A name alone.
    const alone = thingIn(q, t, comets);
    if (alone) return { do: 'look', thing: alone, t: null, follow: false, near: false };
    if ((m = /^(?:i am|i'm|we are|go|move|travel|fly|the sky|from|in|at|over)(?: (?:in|to|over|at|from))* (.+)$/.exec(q)) || (m = /^(.+)$/.exec(q))) {
        const p = placeIn(m[1].replace(/ (?:on|at) .*\d.*$/, '')), plainly = !/\b(?:when|where|what|how|next|does|is|rises?|sets?|sunset|sunrise|full|new|eclipse)\b/.test(q.replace('new york', '')), when = plainly ? momentIn(q.replace(/-?\d+\.\d+/g, ' '), p || place, t) : null;
        if (plainly && (p || (when !== null && onlyTime(m[1])))) return { do: 'go', place: p, t: when };
    }
    // What is left is a question of time; days in words are given as numbers.
    let asked = q;
    if (/\bmy birthday\b/.test(asked)) { if (!birthday) throw new Error('Which day is your birthday? Say: my birthday is 3 May'); asked = asked.replace(/(?:on )?my birthday/, `on ${nextDay({ ...birthday, year: null }, place, t)}`); }
    const d = dayIn(asked);
    if (d) asked = asked.replace(d.text, nextDay(d, place, t));
    return { do: 'when', question: asked };
}
/** The town that follows 'in', 'from' or the like in a question, or null. */
export const townIn = (question) => { const q = plain(question); return TOWNS.filter((t) => new RegExp(`\\b(?:from|in|at|over|for) ${plain(t.name)}\\b`).test(q)).sort((a, b) => b.name.length - a.name.length)[0] || null; };
// The same, but a town that is not known is refused rather than passed over.
function townSaid(q) {
    const town = townIn(q), m = /\b(?:in|from|over) ([a-z][a-z .-]+)$/.exec(q.replace(/ (?:tonight|tomorrow)$/, ''));
    if (!town && m && !new RegExp(`^(?:the|here|my|this|next|${NAMED})\\b`).test(m[1])) throw new Error(`"${m[1]}" is not among the towns known here. Go there first by its latitude and longitude: go to 61.2, 10.4`);
    return town;
}
