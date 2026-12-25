// apps/sky/night.js: what `tonight` and `almanac` of lib/sky found, as rows: what it is, when, and how long it is up.

import { h } from '/lib/kit/dom.js';
import { DAY, MONTHS, clock, titled, wallClock } from '/lib/sky/index.js';
import { whereIs } from '/lib/sky/tonight.js';

const { max, min, round } = Math, upper = (s) => s[0].toUpperCase() + s.slice(1), HOUR = DAY / 24;
const COLORS = { moon: '#e9e4d2', mercury: '#c9b8a4', venus: '#fff3cf', mars: '#ff9d6b', jupiter: '#f6dcb4', saturn: '#ecd58f' };
const both = (names) => names.map((n) => (n === 'Alcyone' ? 'the Pleiades' : titled(n))).join(' and ').replace(/\bthe Moon\b/, 'Moon');

/** From sunset to sunrise; where the Sun does not set or rise, the eighteen hours about midnight. */
export const spanOf = (night) => [night.sunset ?? night.day + 15 * HOUR, night.sunrise ?? night.day + 33 * HOUR];

/** An item of a night as { name, detail, badge, size (of its dot), color }. */
function told(i) {
    const place = i.alt === undefined ? '' : whereIs(i);
    if (i.kind === 'moon') return { name: 'Moon', detail: `${round(i.lit * 100)} % lit, ${place}`, size: 13, color: COLORS.moon };
    if (i.kind === 'planet') return { name: titled(i.what), detail: `In ${i.constellation}, ${place}`, badge: i.opposition ? 'at its brightest' : '', size: max(5, min(12, 8 - i.mag)), color: COLORS[i.what] };
    if (i.kind === 'meeting') return { name: upper(both(i.what)), detail: `${i.separation < 1 ? i.separation.toFixed(1) : round(i.separation)}° apart, ${place}`, badge: i.separation < 1 ? 'close' : '', size: 8, color: COLORS[i.what[0]] || '#cfe0ff' };
    if (i.kind === 'eclipse') { const sun = i.what.kind === 'solar'; return { name: `Eclipse of the ${sun ? 'Sun' : 'Moon'}`, detail: sun ? 'Only with eclipse glasses' : upper(i.what.type), badge: 'rare', size: 13, color: sun ? '#ffd34d' : '#c8553a' }; }
    if (i.kind === 'meteors') return { name: i.what, detail: `Shooting stars, about ${max(3, round(i.rate / 5) * 5)} an hour`, size: 6, color: '#cfe0ff' };
    if (i.kind === 'stars') return { name: i.what.slice(0, 2).join(', '), detail: i.what.length > 2 ? `Also ${i.what.slice(2).join(' and ')}` : 'Constellations', size: 6, color: '#cfe0ff' };
    return { name: 'Milky Way', detail: 'Away from lamps, without the Moon', size: 6, color: '#8f9cc4' };
}

/** The best of a night in a sentence, or nothing. */
export function bestOf({ place, items }) {
    const named = [...new Map(items.map((i) => [told(i).name, i.best ?? i.from])).entries()].slice(0, 3).map(([name, t]) => `${name} at ${clock(place, t)}`);
    return named.length ? ` Best: ${named.join(', ')}.` : '';
}

/** The night as a scale from sunset to sunrise and a row for each thing, whose bar is the time it can be seen; `go(item)` when one is pressed. */
export function nightRows(night, go) {
    const { place, items } = night, [from, to] = spanOf(night), at = (t) => `${(max(0, min(1, (t - from) / (to - from))) * 100).toFixed(2)}%`, part = (name, a, b) => h(`i.${name}`, { style: { left: at(a), width: `${(max(0.004, (min(to, b) - max(from, a)) / (to - from)) * 100).toFixed(2)}%` } });
    const brightest = new Set(items.filter((i) => i.opposition).map((i) => i.what)), shown = items.filter((i) => !i.opposition).map((i) => (i.kind === 'planet' && brightest.has(i.what) ? { ...i, opposition: true, sentence: `${i.sentence} ${items.find((o) => o.opposition && o.what === i.what).sentence}` } : i));
    const next = wallClock(place, to), begin = wallClock(place, from);
    return [
        h('h2', null, `Night of ${begin.day}${begin.month === next.month ? '' : ` ${MONTHS[begin.month - 1]}`} to ${next.day} ${MONTHS[next.month - 1]}`),
        h('div.scale', { title: night.text.split('\n')[0] },
            h('span', null, night.sunset === null ? clock(place, from) : `Sunset ${clock(place, from)}`), h('span', null, night.sunrise === null ? clock(place, to) : `Sunrise ${clock(place, to)}`),
            h('div.track', null, night.darkFrom ? part('dark', night.darkFrom, night.darkTo ?? to) : null)),
        ...shown.map((i) => {
            const { name, detail, badge, size, color } = told(i), when = i.best ?? i.from;
            return h('button.item', { type: 'button', title: i.sentence, onclick: () => go(i) },
                h('span.dot', null, h('i', { style: { width: `${size}px`, height: `${size}px`, background: color } })),
                h('span.what', null, name, badge && h('em', null, badge), h('small', null, detail)), h('b', null, clock(place, when)),
                when < from - HOUR || when > to + HOUR ? null : h('div.track', null, i.from && i.to ? part('up', i.from, i.to) : null, h('i.best', { style: { left: at(when) } })));
        }),
        shown.length ? null : h('p', null, 'Nothing much for the naked eye.'),
    ].filter(Boolean);
}

export const KIND_NAMES = { all: 'Everything', eclipse: 'Eclipses', meeting: 'Close meetings', meteors: 'Shooting stars', planet: 'Planets', moon: 'Phases of the Moon', season: 'Seasons' };
/** The events of a year under their months, of one kind or all; what is past at `now` is dimmed. */
export function yearRows({ events, year, done }, place, kind, now, go) {
    const out = [], next = events.find((e) => e.t >= now && (kind === 'all' || e.kind === kind));
    let month = 0;
    for (const e of events) {
        if (kind !== 'all' && e.kind !== kind) continue;
        const w = wallClock(place, e.t);
        if (w.month !== month) { month = w.month; out.push(h('h2', null, MONTHS[month - 1])); }
        out.push(h(`button.event.${e.kind}${e.t < now ? '.past' : ''}${e === next ? '.next' : ''}`, { type: 'button', title: e.text, onclick: () => go(e) }, h('b', null, String(w.day)), h('span', null, e.title, h('small', null, e.kind === 'moon' || e.kind === 'season' ? clock(place, e.t) : e.text))));
    }
    if (done && !out.length) out.push(h('p', null, `None of these in ${year} from ${place.name || 'here'}.`));
    return out;
}
