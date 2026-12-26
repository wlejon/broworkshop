// sheet.js — a family's week on one sheet: seven days of threads under each other, who is who and how full they are at the top, what must be begun now at the foot, and white to write on.
//
//   import { layoutSheet, drawSheet, COLOURS } from '/lib/family/sheet.js';
//   const s = layoutSheet(week, { wide: 297, high: 420, measure });           // in mm, A3 upright; any box that is higher than wide will do
//   svg.setAttribute('viewBox', `0 0 ${s.wide} ${s.high}`); svg.innerHTML = drawSheet(s, { now: 2 * 24 + 15.5 });
//
// What a day needs is given first and what is left is shared out, so that an empty week is a page to write on; where a week needs more than there is, all of it is set smaller
// (`s.scale`, never under 0.72), then the lines to write on at the foot go; past that `s.over` says by how many mm it does not fit.
import { drawDay, layoutDay } from './threads.js';
import { DAYS } from './week.js';
import { face, picture } from './things.js';

export const COLOURS = ['#c7402d', '#2c4f86', '#2b9382', '#f0ad1e', '#8b5aa3', '#7a8b2f', '#d9718c'];
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'], esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]), f = (v) => +v.toFixed(2);
export const mixed = (c, u, to = '#fdfaf3') => { const q = (s) => [1, 3, 5].map((i) => parseInt(s.slice(i, i + 2), 16)), a = q(c), b = q(to); return '#' + a.map((v, i) => Math.round(v + (b[i] - v) * u).toString(16).padStart(2, '0')).join(''); };
/** By name: a person's own `colour`, or the next that is left. */
export const coloursOf = (people) => { const left = COLOURS.filter((c) => !people.some((p) => p.colour === c)); return Object.fromEntries(people.map((p) => [p.name, p.colour ?? left.shift() ?? '#555566'])); };
export const titleOf = (week) => { const a = week.date(0), b = week.date(6), m = (d) => MONTHS[d.getUTCMonth()]; return a.getUTCMonth() === b.getUTCMonth() ? `${a.getUTCDate()} to ${b.getUTCDate()} ${m(b)}` : `${a.getUTCDate()} ${m(a)} to ${b.getUTCDate()} ${m(b)}`; };

export function layoutSheet(week, { wide = 297, high = 420, margin = 11, hours = [7, 21.5], measure, notes = 3 } = {}) {
    const later = week.begin.slice(0, 5), head = 34, foot = later.length ? 10.500 + later.length * 8.4 : 0, gap = 2.6; let scale = 1, days, need, side, lines, room;
    for (;; scale -= 0.04) { lines = (scale < 0.95 ? Math.min(2, notes) : notes) * 8 + 3; room = high - 2 * margin - head - foot - lines - 7 * gap; side = 45 * Math.max(0.85, scale); const o = { hours, along: (wide - 2 * margin - side) / (hours[1] - hours[0]), lane: 2.6 * scale, text: 3.9 * scale, pic: 9 * scale, pad: 1.1 * scale, bend: 5 * scale, measure }; days = DAYS.map((_, d) => layoutDay(week, d, o)); const stack = week.people.filter((p) => !p.helper).length * 5.8 * scale + 2; need = days.map((q) => Math.max(stack, q.deep + 2.2 * q.lane)); if (need.reduce((a, b) => a + b, 0) <= room || scale < 0.75) break; }
    for (const all = need.reduce((a, b) => a + b, 0); all > room && lines > 3; ) { lines -= 8; room += 8; }
    const spare = Math.max(0, room - need.reduce((a, b) => a + b, 0)), rows = []; let y = margin + head; days.forEach((day, d) => { const h = need[d] + spare / 7; rows.push({ d, day, y, h, base: y + h - day.lane * 1.5 }); y += h + gap; });
    return { week, wide, high, margin, head, foot, lines, side, scale, over: Math.max(0, need.reduce((a, b) => a + b, 0) - room), rows, later, colours: coloursOf(week.people), end: y, measure };
}

/** Where everybody's face goes at an hour: on their thread, and those side by side set apart along it so that none hides another: [{ i, u, v }]. */
export function whereNow(day, hour, r) {
    const u = day.U(hour), k = Math.round(u / day.L * (day.lines[0].across.length - 1)), all = day.lines.map((q, i) => ({ i, u, v: q.across[k], on: u >= q.start && u <= q.end })).filter((q) => q.on).sort((a, b) => a.v - b.v), sets = []; for (const q of all) { if (sets.length && q.v - sets.at(-1).at(-1).v < 2 * r) sets.at(-1).push(q); else sets.push([q]); }
    for (const s of sets) s.forEach((q, i) => { q.u = clampTo(u + (i - (s.length - 1) / 2) * r * 1.700, r, day.L - r); }); return all;
}

export function drawSheet(s, { now = null, dim = null, days = null, paper = '#fdfaf3', ink = '#2a2a33', back = true } = {}) {
    const { week, wide, high, margin, colours, side, scale } = s, out = [], text = (x, y, size, words, more = '') => `<text x="${f(x)}" y="${f(y)}" font-size="${f(size)}" fill="${ink}" ${more}>${esc(words)}</text>`, pic = (x, y, size, inner) => `<svg x="${f(x)}" y="${f(y)}" width="${f(size)}" height="${f(size)}" viewBox="0 0 24 24">${inner}</svg>`, rule = (x0, y0, x1, y1, w = 0.2, c = mixed(ink, 0.7)) => `<path d="M${f(x0)} ${f(y0)}L${f(x1)} ${f(y1)}" stroke="${c}" stroke-width="${w}" fill="none"/>`, medal = (p, x, y, r) => `<circle cx="${f(x)}" cy="${f(y)}" r="${f(r)}" fill="${mixed(colours[p.name], 0.62)}"/><svg x="${f(x - r)}" y="${f(y - r)}" width="${f(2 * r)}" height="${f(2 * r)}" viewBox="0 0 24 24"><g transform="translate(2.200 2.600) scale(.82)">${face({ wear: colours[p.name], ...p.face })}</g></svg><circle cx="${f(x)}" cy="${f(y)}" r="${f(r)}" fill="none" stroke="${colours[p.name]}" stroke-width="${f(r * 0.17)}"/>`;
    if (back) out.push(`<rect width="${wide}" height="${high}" fill="${paper}"/>`);
    // Who is who, and how full each one's week is: a bar a day, as high as the hours that are not as always.
    out.push(text(margin, margin + 12.5, 13, titleOf(week)), text(margin, margin + 20.500, 5, week.title ?? (week.faults.length ? `${['', 'One thing', 'Two things', 'Three things', 'Four things', 'Five things', 'Six things', 'Seven things', 'Eight things', 'Nine things'][week.faults.length] ?? 'Many things'} to settle` : 'Nothing to settle'), week.faults.length ? 'style="fill:#c22f2a"' : ''), text(margin, margin + 26.500, 3.300, 'Side by side: at home. Up: out, with whom. Pale: at work or school.', `style="fill:${mixed(ink, 0.35)}"`), text(margin, margin + 30.300, 3.300, week.faults.length ? '?  nobody yet: write a name in.   !  wanted in two places.   Bars: hours busy, Monday to Sunday.' : 'Bars: hours busy, Monday to Sunday.', `style="fill:${mixed(ink, 0.35)}"`));
    const folk = week.people.filter((p) => !p.helper || week.load(p.name).things), each = 33, x0 = wide - margin - folk.length * each + 5; folk.forEach((p, i) => { const x = x0 + i * each, y = margin + 8, l = week.load(p.name); out.push(`<g opacity="${dim && dim !== p.name ? 0.35 : 1}" data-who="${esc(p.name)}"><rect x="${f(x - 2)}" y="${f(margin - 1)}" width="${each - 3}" height="27" fill="${paper}"/>`, medal(p, x + 6, y, 7), text(x, margin + 23, 5.200, p.name)); l.days.forEach((h, d) => { const bx = x + 14.500 + d * 2, t = Math.min(12, h * 1.500); out.push(`<rect x="${f(bx)}" y="${f(y + 6.500 - Math.max(0.5, t))}" width="1.500" height="${f(Math.max(0.5, t))}" fill="${h ? colours[p.name] : mixed(ink, 0.75)}"/>`); }); out.push('</g>'); });
    // The days.
    for (const r of s.rows) {
        const day = days?.[r.d] ?? r.day, x = margin + side, date = week.date(r.d), L = day.L, today = now !== null && Math.floor(now / 24) === r.d; if (r.d > 4) out.push(`<rect x="${f(margin - 3)}" y="${f(r.y - 1)}" width="${f(wide - 2 * margin + 6)}" height="${f(r.h + 1.800)}" rx="2" fill="#f4ecdb"/>`);
        out.push(rule(margin, r.y - 1.300, wide - margin, r.y - 1.300, r.d ? 0.2 : 0.5, mixed(ink, r.d ? 0.65 : 0.1)));
        for (let h = Math.ceil(day.hours[0] / 3) * 3; h < day.hours[1]; h += 3) { const u = x + day.U(h); out.push(`<path d="M${f(u)} ${f(r.y)}V${f(r.base + day.lane)}" stroke="${mixed(ink, 0.82)}" stroke-width=".18" stroke-dasharray=".6 1.400"/>`, text(u + 0.700, r.y + 2.400, 2.700, h === 12 ? 'noon' : h, `style="fill:${mixed(ink, 0.45)}"`)); }
        out.push(text(margin, r.y + 8, 8.200, DAYS[r.d].slice(0, 3)), text(margin, r.y + 14.500, 5.400, `${date.getUTCDate()} ${MONTHS[date.getUTCMonth()].slice(0, 3)}`, `style="fill:${mixed(ink, 0.3)}"`)); if (week.faults.some((q) => q.day === r.d)) out.push(`<circle cx="${f(margin + 20)}" cy="${f(r.y + 5.300)}" r="1.900" fill="#c22f2a"/>`); if (today) out.push(`<path d="M${f(margin)} ${f(r.y + 17)}h14" stroke="#c22f2a" stroke-width="1.100" stroke-linecap="round"/>`);
        // Each thread comes from its own face.
        const own = week.people.filter((p) => !p.helper), size = Math.min(7 * scale, (r.h - 1) / own.length), fx = x - 13 * scale, faces = []; week.people.forEach((p, i) => { const line = day.lines[i], cy = r.base + day.lane * 0.6 - size * (own.indexOf(p) + 0.5); if (line.end <= line.start) return; if (p.helper) { faces.push(`<g opacity="${(dim && dim !== p.name ? 0.35 : 1) * (line.fade ?? 1)}">${medal(p, x + line.start - size * 0.3, r.base - line.home, size * 0.5)}</g>`); return; } const c = dim && dim !== p.name ? mixed(colours[p.name], 0.75) : colours[p.name], ly = r.base - line.across[0]; out.push(`<path d="M${f(fx)} ${f(cy)}C${f(fx + 8 * scale)} ${f(cy)} ${f(x - 6 * scale)} ${f(ly)} ${f(x + 0.200)} ${f(ly)}" stroke="${line.kind[0] === 'quiet' ? mixed(c, 0.72) : c}" stroke-width="${f(day.lane * 0.7)}" fill="none"/>`); out.push(`<g opacity="${dim && dim !== p.name ? 0.35 : 1}">${medal(p, fx, cy, size * 0.5)}</g>`); });
        out.push(drawDay(day, { x, y: r.base, colours, picture, paper: r.d > 4 ? '#f4ecdb' : paper, tint: r.d > 4 ? '#e8dcc3' : '#efe7d6', ink, dim, mixed }));
        out.push(...faces); if (today) for (const q of whereNow(day, now % 24, 3.200 * scale)) out.push(medal(week.people[q.i], x + q.u, r.base - q.v, 3.200 * scale));
    }
    // What is far off: a line as long as it is away, thick for as long as the work takes. Where the thick part reaches the left edge, it is time.
    if (s.later.length) {
        const y0 = s.end + 3, x = margin + side, span = Math.max(56, ...s.later.map((q) => q.on + 7)), w = wide - margin - x - 40, X = (d) => x + clampTo(d - 7, 0, span) / span * w; out.push(rule(margin, y0 - 3.500, wide - margin, y0 - 3.500, 0.5, mixed(ink, 0.1)), text(margin, y0 + 4.500, 6, 'Far off'), text(wide - margin, y0 + 1.800, 3, 'thick: so long it takes to do', `text-anchor="end" style="fill:${mixed(ink, 0.35)}"`));
        for (let d = 7; d <= 7 + span; d += 7) { const q = week.date(d); if (X(d) > x + w + 0.1) break; out.push(`<path d="M${f(X(d))} ${f(y0 + 3)}v${f(s.later.length * 8.400 + 2.500)}" stroke="${mixed(ink, 0.82)}" stroke-width=".18"/>`, X(d) + 10 > wide - margin - 40 ? '' : text(X(d) + 0.500, y0 + 1.800, 2.700, `${q.getUTCDate()} ${MONTHS[q.getUTCMonth()].slice(0, 3)}`, `style="fill:${mixed(ink, 0.45)}"`)); }
        s.later.forEach((q, i) => { const y = y0 + 9.500 + i * 8.400, hot = q.state === 'now' || q.state === 'late', c = hot ? '#c22f2a' : q.state === 'begun' ? '#2b9382' : mixed(ink, 0.35), a = X(Math.max(7, q.at)), b = X(q.on); out.push(rule(x, y, b, y, 0.35, mixed(ink, 0.5)), q.days ? `<path d="M${f(a)} ${f(y)}H${f(Math.max(b, a + 0.1))}" stroke="${c}" stroke-width="2.200" stroke-linecap="${hot ? 'butt' : 'round'}"/>` : '', pic(b - 0.500, y - 4, 8, picture(q.pic)), text(b + 8.500, y - 0.200, 3.900, q.what), text(b + 8.500, y + 3.400, 3, `${DAYS[(q.on % 7 + 7) % 7].slice(0, 3)} ${q.date.getUTCDate()} ${MONTHS[q.date.getUTCMonth()].slice(0, 3)}${q.who ? ', ' + q.who : ''}`, `style="fill:${mixed(ink, 0.3)}"`)); if (hot) out.push(`<circle cx="${f(x - 3)}" cy="${f(y)}" r="1.700" fill="${c}"/>`, text(x - 6, y + 1.300, 3.700, q.state === 'late' ? 'begin at once' : `begin by ${DAYS[Math.max(0, Math.floor(q.at))].slice(0, 3)} ${week.date(Math.max(0, Math.floor(q.at))).getUTCDate()}`, 'text-anchor="end" style="fill:#c22f2a"')); });
    }
    for (let y = high - margin; y > high - margin - s.lines + 6; y -= 8) out.push(rule(margin, y, wide - margin, y, 0.2, mixed(ink, 0.6)));
    return out.join('');
}
const clampTo = (v, a, b) => Math.min(b, Math.max(a, v));
