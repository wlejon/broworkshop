// main.js — Whose Week: a family's week as threads. Lying together is being at home. A sheet for the kitchen wall, and beside it the day that is on.
// Arrows change week and day, P prints the sheet, a click on somebody shows theirs, and a name under the day settles what is open.
import { clear, h } from '/lib/kit/dom.js';
import { clock, clockWord, DAYS, readWeek } from '/lib/family/week.js';
import { between, drawDay, layoutDay } from '/lib/family/threads.js';
import { drawSheet, layoutSheet, mixed, whereNow } from '/lib/family/sheet.js';
import { drawOwn, drawOwnDay } from '/lib/family/own.js';
import { face, picture } from '/lib/family/things.js';
import { people, WEEKS } from './weeks.js';

document.fonts.add(await new FontFace('Hearth', 'url(/lib/type/hearth/Hearth-Regular.ttf)').load());
const NAMES = Object.keys(WEEKS), NOW = { ordinary: 24 + 15.3, empty: 48 + 9, worst: 48 + 14, away: 48 + 18.7 }, $ = (id) => document.getElementById(id), NS = 'http://www.w3.org/2000/svg', pen = document.createElement('canvas').getContext('2d');
pen.font = '100px Hearth'; const measure = (s, size) => pen.measureText(s).width * size / 100;
let name = 'ordinary', week, now, day, sheet, big, dim = null, slide = null, held = false;
const svg = (w, high, box, inner, say) => { const e = document.createElementNS(NS, 'svg'); e.setAttribute('width', w); e.setAttribute('height', high); e.setAttribute('viewBox', box); e.setAttribute('role', 'img'); e.setAttribute('aria-label', say); e.innerHTML = inner; return e; };
const phone = () => innerWidth < 700;
/** The week in words, for whoever cannot see it. */
const told = (d) => { const list = week.events.filter((e) => d >= e.day && d <= e.last && !e.usual); return `${DAYS[d]}: ${list.map((e) => `${e.what}${e.from ? ' at ' + clockWord(e.from) : ''}, ${[...e.who].join(' and ')}${e.takes ? `, taken by ${e.takes}` : ''}${e.fetches ? `, fetched by ${e.fetches}` : ''}`).join('; ') || 'nothing on'}.`; };

function arrange() { sheet = layoutSheet(week, { measure }); const w = phone() ? innerWidth - 32 : innerWidth - innerHeight * 297 / 420 - 68; big = DAYS.map((_, d) => (phone() ? layoutDay(week, d, { turned: true, along: 46, lane: 9.5, text: 15, pic: 32, pad: 4, bend: 17, measure, hours: [7, 21.5] }) : layoutDay(week, d, { along: (w - 40) / 14.5, lane: 14, text: 23, pic: 56, pad: 6, bend: 28, measure }))); }
function paint(u = 1) {
    const from = slide && u < 1 ? slide : null, rows = from ? sheet.rows.map((r, d) => between(from.sheet.rows[d].day, r.day, u)) : null, high = innerHeight, s = from ? { ...sheet, rows: sheet.rows.map((r, d) => { const q = from.sheet.rows[d], k = u * u * (3 - 2 * u), m = (a, b) => a + (b - a) * k; return { ...r, y: m(q.y, r.y), h: m(q.h, r.h), base: m(q.base, r.base) }; }) } : sheet;
    clear($('sheet')); $('sheet').append(svg(high * 297 / 420, high, '0 0 297 420', drawSheet(s, { now, dim, days: rows }), DAYS.map((_, d) => told(d)).join(' ')));
    const q = from ? between(from.big[day], big[day], u) : big[day], colours = sheet.colours, look = { colours, picture, mixed, dim, paper: phone() ? '#fdfaf3' : '#e9e0cd', tint: phone() ? '#efe7d6' : '#d9ccb0' }, l = q.lane; let inner;
    if (phone()) { const w = innerWidth - 32, need = q.deep + l * 2 + 24, k = Math.min(1, w / need), H = (q.L + 40) * k; inner = hoursOf(q, 24, 18, need, true) + drawDay(q, { x: 24 + l, y: 18, ...look }) + riders(q, 24 + l, 18, colours, true); clear($('day')); $('day').append(svg(w, H, `0 0 ${need > w ? need : w} ${q.L + 40}`, inner, told(day))); }
    else { const w = innerWidth - innerHeight * 297 / 420 - 68, H = q.deep + l * 2 + 40; inner = hoursOf(q, 20, H - l - 6, H, false) + drawDay(q, { x: 20, y: H - l - 6, ...look }) + riders(q, 20, H - l - 6, colours, false); clear($('day')); $('day').append(svg(w, H, `0 0 ${w} ${H}`, inner, told(day))); }
}
function hoursOf(q, x, y, end, turned) { let s = ''; for (let t = Math.ceil(q.hours[0] / (turned ? 1 : 3)) * (turned ? 1 : 3); t < q.hours[1]; t += turned ? 1 : 3) { const u = q.U(t), word = t === 12 ? 'noon' : `${t}`; s += turned ? `<path d="M${x} ${y + u}H${end}" stroke="#d8cfbb" stroke-width="1"/><text x="${x - 5}" y="${y + u + 4}" text-anchor="end" font-size="12" fill="#8c8472">${t}</text>` : `<path d="M${x + u} 18V${y + q.lane}" stroke="#c4b798" stroke-width="1" stroke-dasharray="3 6"/><text x="${x + u}" y="13" text-anchor="middle" font-size="15" fill="#756b55">${word}</text>`; } return s; }
/** Everybody's face where they are now. */
function riders(q, x, y, colours, turned) { if (now === null || Math.floor(now / 24) !== day) return ''; const r = turned ? 13 : 21; let s = ''; whereNow(q, now % 24, r).forEach((w) => { const p = people[w.i], cx = turned ? x + w.v : x + w.u, cy = turned ? y + w.u : y - w.v; s += `<circle cx="${cx}" cy="${cy}" r="${r}" fill="${mixed(colours[p.name], 0.62)}"/><svg x="${cx - r}" y="${cy - r}" width="${2 * r}" height="${2 * r}" viewBox="0 0 24 24"><g transform="translate(2.200 2.600) scale(.82)">${face({ wear: colours[p.name], ...p.face })}</g></svg><circle cx="${cx}" cy="${cy}" r="${r}" fill="none" stroke="${colours[p.name]}" stroke-width="3"/>`; }); return s; }
function words() {
    document.body.className = phone() ? 'phone' : ''; const w = phone() ? innerWidth - 32 : innerWidth - innerHeight * 297 / 420 - 68, own = drawOwnDay(week, 'Pim', day, { x: 5, y: 10, size: phone() ? 46 : 92, wide: w }); clear($('own')); $('own').append(svg(w, own.high + 10, `0 0 ${w} ${own.high + 10}`, own.inner, 'Pim’s day in pictures')); clear($('page')); $('page').append(svg(1122, 794, '0 0 297 210', drawOwn(week, 'Pim'), 'Pim’s week in pictures')); clear($('days')); DAYS.forEach((d, i) => { const b = h('button', { onclick: () => { day = i; words(); paint(); }, class: week.faults.some((q) => q.day === i) ? 'open' : '' }, d.slice(0, 3)); if (i === day) b.setAttribute('aria-current', 'date'); $('days').append(b); });
    $('name').textContent = `${DAYS[day]}${Math.floor(now / 24) === day ? `, ${clock(now % 24)}` : ''}`; clear($('settle')); const open = week.faults.filter((q) => q.day === day); if (!open.length) $('settle').append(h('li.calm', null, week.faults.length ? `Nothing to settle here. ${[...new Set(week.faults.map((q) => DAYS[q.day]))].join(', ')}: still open.` : 'Nothing to settle this week.'));
    for (const q of open) $('settle').append(h('li', null, h('p', null, q.says.replace(/^\S+ /, '').replace(/^./, (c) => c.toUpperCase()).replace(/ [A-Z][^.]* could\.$/, '')), ...q.could.map((who) => { const b = h('button', { onclick: () => settle(q, who) }, who); b.style.background = sheet.colours[who]; return b; })));
}
/** Somebody does it: the week is read again, and the threads slide to where they belong now. */
export function settle(q, who) {
    const change = q.kind === 'take' ? { takes: who } : q.kind === 'fetch' ? { fetches: who } : q.kind === 'clash' && (q.role === 'takes' || q.role === 'fetches') ? { [q.role]: who } : null; if (!change && q.kind !== 'alone') return;
    slide = { sheet, big }; week = change ? week.with(q.event, change) : readWeek({ from: week.from, people, later: WEEKS[name].later, events: [...week.events, { what: `${who} minds`, pic: 'book', day: q.day, who: [who], from: q.at, to: q.to, home: true }] }); arrange(); words(); if (held) return; const t0 = performance.now(), step = (t) => { const u = Math.min(1, (t - t0) / 900); paint(u); if (u < 1) requestAnimationFrame(step); else slide = null; }; requestAnimationFrame(step);
}
export function show(which, d = null, t = null) { name = which; week = readWeek({ people, ...WEEKS[name] }); now = t ?? NOW[name]; day = d ?? Math.floor(now / 24); slide = null; arrange(); words(); paint(); }
/** On paper it is no hour in particular, and everybody's. */
function forPaper(fn) { const was = [now, dim]; now = null; dim = null; paint(); try { return fn(); } finally { [now, dim] = was; paint(); } }
export function print(path) { return forPaper(() => bro.pdf.print(document, { path, title: `Whose Week, from ${week.from}` })); }
globalThis.page = { show, settle, paint, print, names: NAMES, hold: (v = true) => { held = v; }, only: (who) => { dim = who; paint(); }, at: (t) => { now = t; words(); paint(); }, slide: (u) => paint(u), get week() { return week; }, get sheet() { return sheet; } };
$('sheet').addEventListener('click', (e) => { const who = e.target.closest?.('[data-who]')?.dataset.who ?? null; dim = dim === who ? null : who; paint(); });
addEventListener('resize', () => { arrange(); words(); paint(); });
addEventListener('keydown', (e) => { const i = NAMES.indexOf(name), step = { ArrowRight: 1, ArrowLeft: -1 }[e.key]; if (step) show(NAMES[(i + step + NAMES.length) % NAMES.length]); else if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { day = (day + (e.key === 'ArrowDown' ? 1 : 6)) % 7; words(); paint(); } else if (e.key === 'p') forPaper(() => globalThis.print()); });
show(name);
