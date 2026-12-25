// events.js — a collection of events: their dates worked out by bro.calendar,
// also of those that come again, each as a page and an .ics, and all as one.

import { attrs, h, raw, wordsOf } from './html.js';

const MONTHS_ON = 12, DAY = 864e5;
const zoneOf = (build, list) => list.zone || build.site.options.zone || 'UTC';
const today = (build) => { const t = build.site.options.today; return t ? new Date(t instanceof Date ? t : /T/.test(t) ? t : `${t}T00:00:00Z`) : new Date(); };

/** A time as it is on the clocks of a zone, with how far these are from UTC: `2026-05-02T19:00:00+02:00`. */
export function isoIn(date, zone) {
    const p = Object.fromEntries(new Intl.DateTimeFormat('en-GB', { timeZone: zone, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit' }).formatToParts(date).map((x) => [x.type, x.value]));
    const off = Math.round((Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second) - Math.floor(date / 1000) * 1000) / 60000), two = (n) => String(Math.floor(n)).padStart(2, '0');
    return `${p.year}-${p.month}-${p.day}T${p.hour}:${p.minute}:${p.second}${off === 0 ? 'Z' : `${off < 0 ? '-' : '+'}${two(Math.abs(off) / 60)}:${two(Math.abs(off) % 60)}`}`;
}

/** An item as an event of bro.calendar. Its uid is its address, so that a calendar that has it changes it and does not add another. */
function eventOf(build, list, p) {
    if (p.event) return p.event;
    if (!p.start) throw new Error(`the event ${p.title} has no start, such as 2026-05-02T19:00`);
    const allDay = p.allDay ?? !/T/.test(String(p.start instanceof Date ? 'T' : p.start)), o = { summary: p.title, start: p.start, allDay, zone: zoneOf(build, list), uid: `${p.path.replace(/^\/|\/$/g, '').replace(/\//g, '.')}@${new URL(build.site.origin).host}`, url: build.site.whole(p.path) };
    for (const [key, value] of Object.entries({ end: p.end, duration: p.duration || (p.end || allDay ? null : 'PT1H'), rule: p.rule, except: p.except, also: p.also, location: [p.place, p.address].filter(Boolean).join(', '), description: p.description, status: p.off ? 'CANCELLED' : null })) if (value) o[key] = value;
    try { return p.event = bro.calendar.event(o); } catch (e) { throw new Error(`the event ${p.title}: ${e.message}`); }
}

/** What takes place from today on, in order: `[{ page, start, end, allDay }]`. */
export function comingOf(build, list) {
    const from = today(build), to = new Date(+from + (list.months || MONTHS_ON) * 30.5 * DAY), zone = zoneOf(build, list);
    return list.items.flatMap((page) => bro.calendar.between(eventOf(build, list, page), from, to, { zone, cancelled: true }).map((x) => ({ page, start: x.start, end: x.end, allDay: x.allDay }))).sort((a, b) => a.start - b.start);
}

/** The .ics of events. Its stamps are the day of the last change and not of the building, so that the same events are the same file. */
function ics(build, list, items) {
    const events = items.map((p) => eventOf(build, list, p)), stamp = items.map((p) => String(p.updated || (p.start instanceof Date ? p.start.toISOString() : p.start)).slice(0, 10).replace(/-/g, ''));
    let n = -1;
    return bro.calendar.text(events, { name: list.title || list.name }).replace(/^(?:BEGIN:VEVENT|(DTSTAMP|CREATED|LAST-MODIFIED):[^\r\n]*)/gm, (line, name) => { if (!name) { n++; return line; } return n < 0 ? line : `${name}:${stamp[n]}T000000Z`; });
}

/** Writes the calendars of a collection: one of all, and one beside each event's page. */
export function writeCalendars(build, list) {
    build.files.set(`${list.path}calendar.ics`, ics(build, list, list.items));
    for (const p of list.items) build.files.set(`${p.path}event.ics`, ics(build, list, [p]));
}

/** `Saturday, 2 May 2026, 19:00 – 21:30` in the page's language. */
function when(ctx, x, zone) {
    const lang = ctx.site.options.lang, date = new Intl.DateTimeFormat(lang, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric', timeZone: zone }), time = new Intl.DateTimeFormat(lang, { hour: '2-digit', minute: '2-digit', timeZone: zone });
    const first = date.format(x.start), last = date.format(x.allDay ? new Date(x.end - 1) : x.end);
    const text = x.allDay ? (first === last ? `${first}, ${ctx.words.allDay}` : `${first} \u2013 ${last}`) : first === last ? `${first}, ${time.format(x.start)} \u2013 ${time.format(x.end)}` : `${first}, ${time.format(x.start)} \u2013 ${last}, ${time.format(x.end)}`;
    return h`<time datetime="${x.allDay ? isoIn(x.start, zone).slice(0, 10) : isoIn(x.start, zone)}">${text}</time>`;
}

const entry = (ctx, x, zone, tag) => h`<li>${raw(`<${tag}>`)}<a href="${x.page.path}">${x.page.title}</a>${raw(`</${tag}>`)}<p class="small">${x.page.off && h`<strong>${ctx.words.off}</strong> \u00b7 `}${when(ctx, x, zone)}${x.page.place && h` \u00b7 ${x.page.place}`}</p>${x.page.description && h`<p>${x.page.description}</p>`}</li>
`;

/** The calendars to be had: the file, and the address that a calendar keeps following. */
const calendars = (ctx, list) => h`<p class="buttons"><a class="button quiet" href="${list.path}calendar.ics">${ctx.words.allDates}</a><a class="button quiet" href="${ctx.site.whole(`${list.path}calendar.ics`).replace(/^https?:/, 'webcal:')}">${ctx.words.follow}</a></p>`;

/** The layout of an event's page. */
export function event(ctx, p) {
    const { build } = ctx, list = build.collection(p.collection), zone = zoneOf(build, list), all = bro.calendar.between(eventOf(build, list, p), today(build), new Date(+today(build) + (list.months || MONTHS_ON) * 30.5 * DAY), { zone, cancelled: true });
    // One that has been keeps its date.
    const [first, ...more] = all.length ? all : bro.calendar.next(p.event, { after: '1970-01-01', zone }), iso = (d) => (first.allDay ? isoIn(d, zone).slice(0, 10) : isoIn(d, zone));
    if (first) {
        // What search engines are told of an event without a description.
        ctx.about = [wordsOf(when(ctx, first, zone)), p.place].filter(Boolean).join(', ');
        const amount = p.amount === undefined ? {} : { offers: { '@type': 'Offer', price: String(p.amount), priceCurrency: p.currency || ctx.site.options.currency || 'EUR', url: ctx.site.whole(p.path) } };
        ctx.told.push({ '@type': 'Event', name: p.title, ...(p.description ? { description: p.description } : {}), startDate: iso(first.start), endDate: first.allDay ? isoIn(new Date(first.end - 1), zone).slice(0, 10) : iso(first.end), eventStatus: `https://schema.org/${p.off ? 'EventCancelled' : 'EventScheduled'}`, location: { '@type': 'Place', name: p.place || ctx.site.options.name, ...(p.address ? { address: p.address } : {}) }, organizer: { '@type': 'Organization', name: ctx.site.options.name, url: ctx.site.whole('/') }, ...amount });
    }
    return h`<main id="content" class="band"><div class="wrap article">
<header class="article-head"><h1>${p.title}</h1>${p.off && h`<p class="lead"><strong>${ctx.words.off}</strong></p>`}${p.description && h`<p class="lead">${p.description}</p>`}${p.picture && ctx.picture(p.picture, { alt: p.alt, sizes: '(min-width: 46rem) 44rem, 100vw' })}</header>
<div class="facts"><dl>${first && h`<dt>${ctx.words.when}</dt><dd>${when(ctx, first, zone)}</dd>`}${(p.place || p.address) && h`<dt>${ctx.words.where}</dt><dd>${[p.place, p.address].filter(Boolean).join(', ')}</dd>`}</dl></div>
<p class="buttons"><a class="button" href="${p.path}event.ics">${ctx.words.addDate}</a></p>
<div class="flow after">${ctx.text(p.markdown || '')}${more.length > 0 && h`<h2>${ctx.words.more}</h2><ul>${more.slice(0, 12).map((x) => h`<li>${when(ctx, x, zone)}</li>`)}</ul>`}</div>
</div></main>`;
}

/** The layout of the list: what comes by month, then what has been. */
export function calendar(ctx, p, head) {
    const { build } = ctx, list = build.collection(p.of), zone = zoneOf(build, list), coming = comingOf(build, list), months = new Map(), month = new Intl.DateTimeFormat(ctx.site.options.lang, { month: 'long', year: 'numeric', timeZone: zone });
    for (const x of coming) { const m = month.format(x.start); if (!months.has(m)) months.set(m, []); months.get(m).push(x); }
    const been = list.items.filter((i) => !coming.some((x) => x.page === i)).reverse().slice(0, 20);
    return h`<main id="content">
${head}<section class="band"><div class="wrap flow">
${coming.length ? [...months].map(([name, xs]) => h`<h2 id="${ctx.id(name)}">${name}</h2><ul class="entries">
${xs.map((x) => entry(ctx, x, zone, 'h3'))}</ul>
`) : h`<p>${ctx.words.noDates}</p>
`}${list.items.length > 0 && calendars(ctx, list)}${been.length > 0 && h`<h2>${ctx.words.past}</h2><ul>${been.map((i) => h`<li><a href="${i.path}">${i.title}</a></li>`)}</ul>`}
</div></section>
</main>`;
}

/** The next dates of a collection, as a list for a section. */
export function nextDates(ctx, name, count) {
    const list = ctx.build.collection(name), zone = zoneOf(ctx.build, list), xs = comingOf(ctx.build, list).slice(0, count);
    return xs.length ? h`<ul${attrs({ class: 'entries' })}>
${xs.map((x) => entry(ctx, x, zone, 'h3'))}</ul>` : h`<p>${ctx.words.noDates}</p>`;
}
