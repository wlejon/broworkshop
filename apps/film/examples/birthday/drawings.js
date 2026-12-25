// drawings.js — the pictures of "The birthday problem": flat shapes in few colours.
//
// params: `show` and what it needs, times in seconds of the clip:
//   people     `come`, when the first is there, `every`, and `meet`, when two find that they share a day
//   year       `mark`, when the first birthday is put in it, `every`, `match`, when the two are found
//   pairs      `joined`, how many of the 23 have joined, a number that grows; before that `all`, until when it
//              is people that are counted, `some`, [from, until] when one pair after another is shown, and
//              `spoken`, [{ i, from, until }], who is spoken of
//   nobody     see nobody.js
//   chart      `upto`, the size of room that the line has come to, `notes`, [{ n, text, from, side }]
//   classes    `from`, when the first of ten classes is there, `lit`, when seven of them light up

import { draw as counter } from '/lib/film/motion/counter.js';
import { SANS, fontAt, progress } from '/lib/film/motion/common.js';
import { BIRTHDAYS, DAYS, MONTHS, ROOM, dateOf, pairsOf, somebody, thrown } from './chances.js';
import { freeDays } from './nobody.js';

export const COLOURS = { sun: '#ffcb2e', mint: '#3fd0a4', coral: '#ff7a62', sky: '#8fd3ff', white: '#fffdf7', ink: '#1d1b22', red: '#e23b2e', violet: '#5b3fd6' };
const C = COLOURS, SHIRTS = [C.white, C.violet, C.red, C.mint, C.sky, C.coral], SKINS = ['#f2c9a1', '#c98d5e', '#8a5a3b', '#e8b48a', '#5f3d2a'];

function disc(ctx, x, y, r, colour) { ctx.fillStyle = colour; ctx.beginPath(); ctx.arc(x, y, Math.max(0, r), 0, 7); ctx.fill(); }
function words(ctx, text, x, y, px, { colour = C.ink, align = 'center', weight = 700 } = {}) {
    ctx.font = fontAt(px, { font: SANS, weight });
    ctx.fillStyle = colour;
    ctx.textAlign = align;
    ctx.textBaseline = 'middle';
    ctx.fillText(text, x, y);
}

/** One of the room, from the chest up, with its feet's place at (x, y); `up` is how far an arm is raised. */
function person(ctx, x, y, r, i, t, up = 0) {
    const nod = Math.sin(t * 2.1 + i * 1.7) * r * 0.05, shirt = SHIRTS[i % SHIRTS.length];
    ctx.fillStyle = shirt;
    ctx.beginPath();
    ctx.moveTo(x - r, y);
    ctx.bezierCurveTo(x - r, y - r * 1.25, x + r, y - r * 1.25, x + r, y);
    ctx.fill();
    if (up > 0) {
        ctx.strokeStyle = shirt;
        ctx.lineWidth = r * 0.42;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(x + r * 0.72, y - r * 0.35);
        ctx.lineTo(x + r * (0.95 + 0.1 * Math.sin(t * 9)), y - r * (0.35 + 1.75 * up));
        ctx.stroke();
        disc(ctx, x + r * (0.95 + 0.1 * Math.sin(t * 9)), y - r * (0.42 + 1.9 * up), r * 0.24, SKINS[i % SKINS.length]);
    }
    disc(ctx, x, y - r * 1.38 + nod, r * 0.62, SKINS[i % SKINS.length]);
    // Hair of a few kinds.
    ctx.fillStyle = ['#2b1d17', '#6b3e1f', '#d9a13a', '#1d1b22', '#8d8d93'][(i * 7 + 2) % 5];
    ctx.beginPath();
    ctx.arc(x, y - r * 1.42 + nod, r * 0.66, Math.PI * (i % 3 === 1 ? 0.92 : 1.04), Math.PI * (i % 3 === 1 ? 2.08 : 1.96));
    ctx.fill();
}

// Three rows, the farther ones higher: 7, 8 and 8.
function seats(w, h) {
    const out = [];
    for (const [row, n] of [7, 8, 8].entries()) for (let k = 0; k < n; k++) out.push([w * (0.5 + (k - (n - 1) / 2) * 0.108), h * (0.44 + row * 0.16)]);
    return out;
}

function people(ctx, t, w, h, { come = 0.2, every = 0.06, meet = Infinity }) {
    const places = seats(w, h), order = places.map((_p, i) => i).sort((a, b) => ((a * 11) % ROOM) - ((b * 11) % ROOM)), when = [], [a, b] = BIRTHDAYS.pair, up = progress(t, meet, 0.35, 'outBack');
    order.forEach((i, n) => { when[i] = come + n * every; });
    places.forEach(([x, y], i) => {
        const u = progress(t, when[i], 0.4, 'outBack');
        if (u <= 0) return;
        ctx.save();
        ctx.beginPath();
        ctx.rect(0, 0, w, h);
        ctx.clip();
        const met = i === a || i === b;
        ctx.globalAlpha *= met || t < meet ? 1 : 1 - 0.62 * up;
        person(ctx, x, y + (1 - u) * h * 0.12, h * 0.066 * Math.max(0, u), i, t, met ? up : 0);
        ctx.restore();
    });
}

function year(ctx, t, w, h, { mark = 0.6, every = 0.07, match = Infinity }) {
    // Six months over six, as wide as the picture lets them.
    const cell = Math.min(w * 0.0192, h * 0.0345), gap = cell * 0.2, wide = 7 * cell, across = wide + cell * 1.2, down = cell * 9.2, left = (w - 6 * across + cell * 1.2) / 2, top = h * 0.12;
    const place = (day) => { const [m, d] = dateOf(day); return [left + (m % 6) * across + (d % 7) * cell, top + Math.floor(m / 6) * down + cell * 1.9 + Math.floor(d / 7) * cell]; };
    const NAMES = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'], found = progress(t, match, 0.4, 'outBack');
    MONTHS.forEach((_n, m) => {
        const u = progress(t, m * 0.03, 0.35);
        ctx.globalAlpha = u;
        words(ctx, NAMES[m], left + (m % 6) * across, top + Math.floor(m / 6) * down + cell * 0.7, h * 0.052, { align: 'left' });
    });
    ctx.globalAlpha = 1;
    for (let day = 0; day < DAYS; day++) {
        const u = progress(t, day * 0.001, 0.3), [x, y] = place(day), ripple = 1 + 0.06 * Math.sin(t * 2.4 - day * 0.05);
        ctx.fillStyle = 'rgba(255,253,247,0.62)';
        const s = (cell - gap) * u * ripple;
        ctx.fillRect(x + (cell - gap - s) / 2, y + (cell - gap - s) / 2, s, s);
    }
    BIRTHDAYS.days.forEach((day, i) => {
        const u = progress(t, mark + i * every, 0.3, 'outBack'), [x, y] = place(day), both = i === BIRTHDAYS.pair[0] || i === BIRTHDAYS.pair[1];
        if (u > 0) disc(ctx, x + (cell - gap) / 2, y + (cell - gap) / 2, cell * 0.52 * u, both && t >= match ? C.red : C.violet);
    });
    if (found > 0) {
        const [x, y] = place(BIRTHDAYS.days[BIRTHDAYS.pair[0]]);
        ctx.strokeStyle = C.red;
        ctx.lineWidth = h * 0.009;
        ctx.beginPath();
        ctx.arc(x + cell * 0.4, y + cell * 0.4, Math.max(0, cell * 1.7 * found * (1 + 0.05 * Math.sin(t * 6))), 0, 7);
        ctx.stroke();
    }
}

function pairs(ctx, t, w, h, { joined = 0, all = -1, some = null, spoken = [] }) {
    const cx = w * 0.31, cy = h * 0.43, R = h * 0.33, at = (i) => { const a = -Math.PI / 2 + i / ROOM * 2 * Math.PI + t * 0.03; return [cx + Math.cos(a) * R, cy + Math.sin(a) * R]; };
    const whole = Math.min(ROOM, Math.floor(joined)), part = Math.min(1, joined - whole);
    ctx.lineCap = 'round';
    for (let i = 1; i <= whole && i < ROOM; i++) {
        const u = i < whole ? 1 : part, last = i === whole || (whole === ROOM && i === ROOM - 1);
        ctx.strokeStyle = last ? C.red : 'rgba(29,27,34,0.42)';
        ctx.lineWidth = h * (last ? 0.0046 : 0.0028);
        const [x, y] = at(i);
        for (let j = 0; j < i; j++) { const [p, q] = at(j); ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x + (p - x) * u, y + (q - y) * u); ctx.stroke(); }
    }
    // Two at a time, to say what a pair is.
    const lit = new Set();
    if (some && t >= some[0] && t < some[1]) {
        const n = Math.floor((t - some[0]) / 0.42), u = progress(t, some[0] + n * 0.42, 0.2), a = (n * 9 + 2) % ROOM, b = (a + 7 + n * 5 % 9) % ROOM, [x, y] = at(a), [p, q] = at(b);
        lit.add(a).add(b);
        ctx.strokeStyle = C.red;
        ctx.lineWidth = h * 0.009;
        ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x + (p - x) * u, y + (q - y) * u); ctx.stroke();
    }
    const counted = 1 - progress(t, all, 0.35), named = Math.max(0, ...spoken.map((s) => progress(t, s.from, 0.2) * (1 - progress(t, s.until, 0.25))));
    for (let i = 0; i < ROOM; i++) {
        const own = spoken.find((s) => s.i === i), said = own ? progress(t, own.from, 0.3, 'outBack') * (1 - progress(t, own.until, 0.3)) : 0, wave = counted * Math.max(0, Math.sin(t * 5 - i * 0.6));
        const u = Math.max(progress(joined, i, 0.4, 'outBack'), counted, lit.has(i) ? 1 : 0, said), [x, y] = at(i), shirt = SHIRTS[i % SHIRTS.length];
        disc(ctx, x, y, h * 0.019, 'rgba(255,253,247,0.55)');
        // The colour of the ground would not be seen.
        if (u > 0) disc(ctx, x, y, h * (0.028 + 0.008 * wave + 0.02 * said) * u, shirt === C.sky ? C.sun : shirt);
        if (said > 0 || lit.has(i)) { ctx.strokeStyle = C.ink; ctx.lineWidth = h * 0.006; ctx.beginPath(); ctx.arc(x, y, h * (lit.has(i) && !said ? 0.04 : 0.04 + 0.024 * Math.max(0, said)), 0, 7); ctx.stroke(); }
    }
    const base = ctx.globalAlpha, spot = { width: w, height: h };
    if (counted > 0) {
        ctx.globalAlpha = base * counted;
        counter(ctx, { ...spot, params: { value: ROOM, size: 0.27, weight: 800, label: 'people', labelSize: 0.075, colour: C.ink, box: [0.57, 0.16, 0.38, 0.54] } });
        ctx.globalAlpha = base;
    }
    const shown = Math.max(progress(joined, 1.02, 0.1), named);
    if (shown <= 0) return;
    // The lines that are whole, and those on their way.
    const now = joined >= ROOM ? pairsOf(ROOM) : pairsOf(Math.max(1, whole)) + whole * part;
    ctx.globalAlpha = base * shown;
    counter(ctx, { width: w, height: h, params: { value: Math.min(pairsOf(ROOM), now), size: 0.27, weight: 800, label: Math.round(now) === 1 ? 'pair' : 'pairs', labelSize: 0.075, colour: C.ink, box: [0.57, 0.16, 0.38, 0.54] } });
    ctx.globalAlpha = base;
}

function chart(ctx, t, w, h, { upto = 1, notes = [] }) {
    const x0 = w * 0.13, x1 = w * 0.9, y0 = h * 0.7, y1 = h * 0.11, MOST = 80, X = (n) => x0 + (x1 - x0) * n / MOST, Y = (p) => y0 + (y1 - y0) * p;
    for (const [p, text] of [[0, '0'], [0.5, '50%'], [1, '100%']]) {
        ctx.fillStyle = p ? 'rgba(29,27,34,0.2)' : C.ink;
        ctx.fillRect(x0, Y(p) - h * 0.0015, x1 - x0, h * (p ? 0.003 : 0.005));
        words(ctx, text, x0 - w * 0.012, Y(p), h * 0.042, { align: 'right', weight: 600 });
    }
    for (const n of [20, 40, 60, 80]) words(ctx, n === 80 ? '80 people' : String(n), X(n), y0 + h * 0.04, h * 0.042, { weight: 600, align: n === 80 ? 'right' : 'center' });
    const line = () => { ctx.beginPath(); for (let n = 1; n <= upto; n += 0.25) { const lo = Math.floor(n), v = somebody(lo) + (somebody(lo + 1) - somebody(lo)) * (n - lo); ctx.lineTo(X(n), Y(v)); } };
    line();
    ctx.lineTo(X(upto), Y(0));
    ctx.lineTo(X(1), Y(0));
    ctx.fillStyle = 'rgba(255,122,98,0.28)';
    ctx.fill();
    line();
    ctx.strokeStyle = C.red;
    ctx.lineWidth = h * 0.011;
    ctx.lineJoin = ctx.lineCap = 'round';
    ctx.stroke();
    const lo = Math.floor(upto), tip = somebody(lo) + (somebody(lo + 1) - somebody(lo)) * (upto - lo);
    disc(ctx, X(upto), Y(tip), h * (0.015 + 0.002 * Math.sin(t * 7)), C.red);
    for (const n of notes) {
        const u = progress(t, n.from, 0.35, 'outBack');
        if (u <= 0) continue;
        const x = X(n.n), y = Y(somebody(n.n));
        ctx.fillStyle = C.ink;
        ctx.fillRect(x - h * 0.002, y, h * 0.004, (y0 - y) * Math.min(1, u));
        disc(ctx, x, y, h * 0.02 * u, C.ink);
        disc(ctx, x, y, h * 0.011 * u, C.sun);
        ctx.globalAlpha = Math.min(1, u);
        const [dx, dy, align] = n.side === 'left' ? [-0.035, -0.05, 'right'] : [0.032, 0.055, 'left'];
        words(ctx, `${n.n}: ${n.text}`, x + dx * h, y + dy * h, h * 0.06, { align, weight: 800 });
        ctx.globalAlpha = 1;
    }
}

function classes(ctx, t, w, h, { from = 0.1, lit = Infinity }) {
    const some = thrown(4), cell = w * 0.158, ON = new Set([0, 2, 3, 5, 6, 7, 9]);
    let order = 0;
    for (let i = 0; i < 10; i++) {
        const u = progress(t, from + i * 0.05, 0.35, 'outBack'), x = w * 0.5 + ((i % 5) - 2) * cell * 1.08, y = h * (0.25 + Math.floor(i / 5) * 0.31), on = ON.has(i) ? progress(t, lit + (order++) * 0.13, 0.3, 'outBack') : 0;
        const size = cell * 0.9 * u, a = Math.floor(some() * 30), b = (a + 1 + Math.floor(some() * 29)) % 30;
        if (size <= 0) continue;
        ctx.fillStyle = on > 0 ? C.sun : C.white;
        ctx.beginPath();
        ctx.roundRect(x - size / 2, y - size * 0.42, size, size * 0.84, size * 0.09);
        ctx.fill();
        for (let k = 0; k < 30; k++) {
            const bob = Math.sin(t * 2.5 + k + i) * size * 0.006, both = on > 0 && (k === a || k === b);
            disc(ctx, x + ((k % 6) - 2.5) * size * 0.145, y + (Math.floor(k / 6) - 2) * size * 0.145 + bob, size * (both ? 0.052 + 0.026 * on : 0.047), both ? C.red : on > 0 ? 'rgba(29,27,34,0.3)' : 'rgba(29,27,34,0.55)');
        }
    }
}

const nobody = (ctx, t, w, h, params) => freeDays(ctx, t, w, h, params, C);
const SHOWS = { people, year, pairs, nobody, chart, classes }, GROUND = { people: C.sun, year: C.mint, pairs: C.sky, chart: C.white, classes: C.coral };

export function draw(ctx, { t, width, height, params }) {
    ctx.fillStyle = params.ground || GROUND[params.show] || C.sun;
    ctx.fillRect(0, 0, width, height);
    if (SHOWS[params.show]) SHOWS[params.show](ctx, t, width, height, params);
}
