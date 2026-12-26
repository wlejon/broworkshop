// own.js — one child's week without words: each day's pictures in the order they come, with the face of who brings and who fetches, and a bed at the end.
//
//   import { drawOwn, drawOwnDay, ownDay } from '/lib/family/own.js';
//   svg.innerHTML = drawOwn(week, 'Pim', { wide: 297, high: 210 });        // a page to print, with a box a day to tick when it is over
//   drawOwnDay(week, 'Pim', 2, { x: 0, y: 0, size: 60 })                   // { inner, wide }: one day in a row, for a screen
import { clock, DAYS } from './week.js';
import { face, picture } from './things.js';
import { coloursOf, mixed } from './sheet.js';

const f = (v) => +v.toFixed(2), esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
/** What somebody's day holds: [{ event, pic, from, with: names, home, asksIn, asks }], in order; `with` who comes along or brings it, `home` who fetches; `asksIn` and `asks` where nobody yet does. */
export function ownDay(week, name, d) {
    const p = week.people.find((q) => q.name === name), grown = (n) => week.people.find((q) => q.name === n).minds, list = week.stays(name, d).filter((s) => !s.lost).map(({ event: e, from }) => {
        // Who is wanted elsewhere at that hour does not bring or fetch: a child is not promised what cannot be.
        const [takes, fetches] = ['takes', 'fetches'].map((role) => (week.faults.some((q) => q.kind === 'clash' && q.role === role && q.event.id === e.id) ? null : e[role])), needs = week.needs(e);
        return { event: e, pic: e.pic ?? 'work', from: d === e.day ? from : null, what: e.what, with: takes ? [takes] : e.who.filter((n) => n !== name && grown(n)), home: d === e.last && !e.home && fetches ? fetches : null, asksIn: needs && d === e.day && !takes, asks: needs && d === e.last && !fetches };
    });
    // Who comes to the house for it is an event of its own.
    for (const e of week.events) if (e.home && d >= e.day && d <= e.last && !e.who.includes(name) && e.who.some((n) => week.people.find((q) => q.name === n).helper)) list.push({ event: e, pic: e.pic ?? 'book', from: e.from, what: e.what, with: e.who, home: null, asks: false }); return list.sort((a, b) => (a.from ?? 0) - (b.from ?? 0)).concat(p.bed ? [{ pic: 'bed', from: p.bed, what: 'Bed', with: [], home: null, bed: true }] : []);
}
const medal = (p, colour, x, y, r) => `<circle cx="${f(x)}" cy="${f(y)}" r="${f(r)}" fill="${mixed(colour, 0.62)}"/><svg x="${f(x - r)}" y="${f(y - r)}" width="${f(2 * r)}" height="${f(2 * r)}" viewBox="0 0 24 24"><g transform="translate(2.200 2.600) scale(.82)">${face({ wear: colour, ...p.face })}</g></svg><circle cx="${f(x)}" cy="${f(y)}" r="${f(r)}" fill="none" stroke="${colour}" stroke-width="${f(r * 0.17)}"/>`;
const pic = (name, x, y, s) => `<svg x="${f(x)}" y="${f(y)}" width="${f(s)}" height="${f(s)}" viewBox="0 0 24 24">${picture(name)}</svg>`, ring = (x, y, r) => `<circle cx="${f(x)}" cy="${f(y)}" r="${f(r)}" fill="#ffffff" stroke="#c22f2a" stroke-width="${f(r * 0.17)}" stroke-dasharray="${f(r * 0.5)} ${f(r * 0.35)}"/>`;

/** One day in a row, on the child's own thread. */
export function drawOwnDay(week, name, d, { x = 0, y = 0, size = 60, ink = '#2a2a33', wide = null } = {}) {
    const colours = coloursOf(week.people), of = (n) => week.people.find((p) => p.name === n), list = ownDay(week, name, d), step = Math.min(size * 2.3, wide ? (wide - size * 1.4) / Math.max(1, list.length) : 1e9), my = y + size * 0.62, end = x + size * 0.5 + list.length * step, out = [`<path d="M${f(x + size * 0.5)} ${f(my)}H${f(end)}" stroke="${colours[name]}" stroke-width="${f(size * 0.13)}" stroke-linecap="round"/>`, medal(of(name), colours[name], x + size * 0.5, my, size * 0.48)];
    list.forEach((q, i) => { const cx = x + size * 0.5 + (i + 1) * step - step * 0.12, r = size * 0.62; out.push(`<circle cx="${f(cx)}" cy="${f(my)}" r="${f(r)}" fill="#fdfaf3" stroke="${colours[name]}" stroke-width="${f(size * 0.05)}"/>`, pic(q.pic, cx - size * 0.4, my - size * 0.4, size * 0.8)); q.with.slice(0, 3).forEach((n, k) => out.push(medal(of(n), colours[n], cx - r * 0.98 + k * size * 0.4, my - r * (k ? 0.95 : 0.55), size * 0.23))); if (q.asksIn) out.push(ring(cx - r * 0.98, my - r * 0.55, size * 0.23)); if (q.home) out.push(medal(of(q.home), colours[q.home], cx + r * 0.98, my - r * 0.55, size * 0.23)); if (q.asks) out.push(ring(cx + r * 0.98, my - r * 0.55, size * 0.23)); out.push(`<text x="${f(cx)}" y="${f(my + r + size * 0.32)}" font-size="${f(size * 0.27)}" text-anchor="middle" fill="${ink}">${q.from === null ? '' : clock(q.from)}</text>`); });
    return { inner: out.join(''), wide: end - x + size * 0.7, high: size * 1.75 };
}

/** A page for the child's own height on the wall: a day a column, the pictures down its thread, a box to tick. */
export function drawOwn(week, name, { wide = 297, high = 210, margin = 11, paper = '#fdfaf3', ink = '#2a2a33' } = {}) {
    const colours = coloursOf(week.people), c = colours[name], of = (n) => week.people.find((p) => p.name === n), col = (wide - 2 * margin) / 7, out = [`<rect width="${wide}" height="${high}" fill="${paper}"/>`, medal(of(name), c, margin + 10, margin + 10, 10), `<text x="${margin + 25}" y="${margin + 15}" font-size="15" fill="${ink}">${esc(name)}’s week</text>`], top = margin + 28, box = 13, floor = high - margin - box - 5;
    const most = Math.max(1, ...DAYS.map((_, d) => ownDay(week, name, d).length)), room = floor - top - 14, step = Math.min(33, room / most), s = Math.min(21, step * 0.68, col * 0.55);
    for (let d = 0; d < 7; d++) {
        const x = margin + d * col, cx = x + col / 2, list = ownDay(week, name, d); out.push(`<rect x="${f(x + 1.200)}" y="${top}" width="${f(col - 2.400)}" height="${f(high - margin - top)}" rx="4" fill="${d > 4 ? '#f2e6cb' : '#f6f0e2'}"/><text x="${f(cx)}" y="${top + 9}" font-size="7.500" text-anchor="middle" fill="${ink}">${DAYS[d].slice(0, 3)}</text>`, `<path d="M${f(cx)} ${top + 13}V${f(floor)}" stroke="${c}" stroke-width="2.600" stroke-linecap="round"/>`);
        list.forEach((q, i) => { const y = q.bed ? floor - s * 0.55 : top + 15 + step * (i + 0.5), r = s * 0.62, m = s * 0.24; out.push(`<circle cx="${f(cx)}" cy="${f(y)}" r="${f(r)}" fill="${paper}" stroke="${c}" stroke-width="1"/>`, pic(q.pic, cx - s * 0.4, y - s * 0.4, s * 0.8)); q.with.slice(0, 3).forEach((n, k) => out.push(medal(of(n), colours[n], cx - r * 0.95 + k * m * 1.900, y - r * (k === 1 ? 1.05 : 0.8), m))); if (q.asksIn) out.push(ring(cx - r * 0.95, y - r * 0.8, m)); if (q.home) out.push(medal(of(q.home), colours[q.home], cx + r * 0.95, y + r * 0.8, m)); if (q.asks) out.push(ring(cx + r * 0.95, y + r * 0.8, m)); });
        out.push(`<rect x="${f(cx - box / 2)}" y="${f(high - margin - box - 2.500)}" width="${box}" height="${box}" rx="2" fill="#ffffff" stroke="${mixed(ink, 0.45)}" stroke-width=".5"/>`);
    }
    return out.join('');
}
