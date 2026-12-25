// nobody.js — what the product means: people take days of the year one after another, each a day that is
// still free, and with each the chance that nobody matches falls.
//
// params: `joined`, how many have a day, a number that grows; `rest`, 0 to 1, how much of what the bar has
// lost is coloured in: the chance of a match.

import { SANS, fontAt } from '/lib/film/motion/common.js';
import { BIRTHDAYS, DAYS, ROOM, dateOf, nobody } from './chances.js';

// The same room, but the second of the two who share a day has another.
const TAKEN = BIRTHDAYS.days.map((day, i) => { if (i !== BIRTHDAYS.pair[1]) return day; let d = (day + 40) % DAYS; while (BIRTHDAYS.days.includes(d)) d++; return d; });

export function freeDays(ctx, t, w, h, { joined = 0, rest = 0 }, C) {
    const cell = w * 0.0188, left = w * 0.075, top = h * 0.345, colours = [C.violet, C.red, C.ink, C.coral], whole = Math.min(ROOM, Math.floor(joined)), part = whole === ROOM ? 0 : joined - whole;
    const place = (day) => { const [m, d] = dateOf(day); return [left + (d + 0.5) * cell, top + (m + 0.5) * cell]; };
    ctx.fillStyle = 'rgba(255,253,247,0.72)';
    for (let day = 0; day < DAYS; day++) { const [x, y] = place(day), s = cell * (0.76 + 0.03 * Math.sin(t * 2 - day * 0.09)); ctx.fillRect(x - s / 2, y - s / 2, s, s); }

    // The bar: all of it, and what is left.
    const x0 = w * 0.75, wide = w * 0.075, high = cell * 12, p = nobody(Math.max(1, whole)) + (nobody(Math.max(1, whole) + (part > 0 && whole ? 1 : 0)) - nobody(Math.max(1, whole))) * part, y = top + high * (1 - p);
    ctx.fillStyle = 'rgba(255,253,247,0.45)';
    ctx.fillRect(x0, top, wide, high);
    if (rest > 0) { ctx.fillStyle = C.red; ctx.fillRect(x0, y - (y - top) * rest, wide, (y - top) * rest); }
    ctx.fillStyle = C.ink;
    ctx.fillRect(x0, y, wide, high * p);
    ctx.fillRect(x0 - w * 0.012, top + high / 2 - h * 0.002, wide + w * 0.024, h * 0.004);
    const say = (text, px, tx, ty, colour, align = 'left', weight = 750) => { ctx.font = fontAt(px, { font: SANS, weight }); ctx.fillStyle = colour; ctx.textAlign = align; ctx.textBaseline = 'middle'; ctx.fillText(text, tx, ty); };
    say('½', h * 0.055, x0 - w * 0.018, top + high / 2, C.ink, 'right', 600);
    const base = ctx.globalAlpha;
    say(p.toFixed(p > 0.995 && p < 1 ? 3 : 2), h * 0.07, x0 + wide + w * 0.014, Math.min(top + high * 0.94, y + high * 0.07), C.ink);
    if (rest > 0) { ctx.globalAlpha = base * rest; say((1 - p).toFixed(2), h * 0.07, x0 + wide + w * 0.014, top + (y - top) / 2 - h * 0.012, C.red); ctx.globalAlpha = base; }

    // Who has come, each on a day; the next is on the way from the right.
    for (let i = 0; i < Math.min(ROOM, Math.ceil(joined)); i++) {
        const [x, y1] = place(TAKEN[i]), u = i < whole ? 1 : part, k = u * u * (3 - 2 * u), px = x + (w * 0.69 - x) * (1 - k), py = y1 + (top + high * 0.5 - y1) * (1 - k) - Math.sin(Math.PI * k) * h * 0.06, r = cell * (0.84 + 0.4 * (1 - k));
        ctx.fillStyle = colours[i % colours.length];
        ctx.beginPath();
        ctx.arc(px, py - r * 0.35, r * 0.5, 0, 7);
        ctx.fill();
        ctx.beginPath();
        ctx.arc(px, py + r * 0.95, r * 0.85, Math.PI, 0);
        ctx.fill();
        // The newest is ringed a moment.
        if (i === whole - 1 && whole < ROOM && part < 0.3) { ctx.strokeStyle = C.red; ctx.lineWidth = h * 0.005; ctx.beginPath(); ctx.arc(px, py, cell * (1.5 + 0.1 * Math.sin(t * 6)), 0, 7); ctx.stroke(); }
    }
}
