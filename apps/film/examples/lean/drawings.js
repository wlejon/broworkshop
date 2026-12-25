// drawings.js — the flat pictures of "The lean". A clip's `params.show` says which one.
// Each paints a moment from its time and params alone, for a picture 1920 wide.

import { DECEMBER, JUNE, LEAN, YEAR, clamp01, colourOf, css, daylight, declination, inWords, skyAt, smooth } from './sun.js';

export const GROUND = '#070b16';
// LABEL is the smallest writing there is: its capitals are 2.6% of the picture's height.
const INK = '#efefef', QUIET = '#b4bac7', LINE = '#3a4666', GOLD = '#ffba42', TOWN = 52, FONT = 'sans-serif', RAD = Math.PI / 180, LABEL = 40;

const text = (ctx, words, x, y, size, { colour = INK, align = 'left', weight = 500, alpha = 1 } = {}) => {
    ctx.save();
    ctx.globalAlpha *= alpha;
    ctx.font = `${weight} ${size}px ${FONT}`;
    ctx.fillStyle = colour;
    ctx.textAlign = align;
    ctx.textBaseline = 'middle';
    ctx.fillText(words, x, y);
    ctx.restore();
};

const glow = (ctx, x, y, r, strength = 1) => {
    const g = ctx.createRadialGradient(x, y, r * 0.8, x, y, r * 6);
    g.addColorStop(0, `rgba(255,186,66,${0.34 * strength})`);
    g.addColorStop(0.35, `rgba(255,150,60,${0.1 * strength})`);
    g.addColorStop(1, 'rgba(255,140,60,0)');
    ctx.fillStyle = g;
    ctx.fillRect(x - r * 6, y - r * 6, r * 12, r * 12);
    ctx.fillStyle = '#ffe2a6';
    ctx.beginPath();
    ctx.arc(x, y, r, 0, 7);
    ctx.fill();
};

// ── The sky over the town, looking south: height over the horizon, and along it ──

const SKY = 6.1, HORIZON = 770, place = ([along, up]) => [960 + along * SKY, HORIZON - up * SKY];

// The sun's way over the sky on a day, as far as `u` of it.
function arc(ctx, day, u, width, colour) {
    const decl = declination(day), half = daylight(TOWN, decl) / 2, steps = 90, last = Math.max(1, Math.ceil(steps * u));
    ctx.strokeStyle = colour;
    ctx.lineWidth = width;
    ctx.lineCap = 'round';
    ctx.beginPath();
    let at = null;
    for (let i = 0; i <= last; i++) {
        at = place(skyAt(TOWN, decl, 12 - half + 2 * half * Math.min(u, i / steps)));
        ctx.lineTo(...at);
    }
    ctx.stroke();
    return at;
}

function horizon(ctx, alpha = 1) {
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.fillStyle = LINE;
    ctx.fillRect(130, HORIZON, 1660, 3);
    for (const [along, name] of [[-90, 'east'], [0, 'south'], [90, 'west']]) {
        ctx.fillRect(960 + along * SKY - 1.5, HORIZON, 3, 14);
        text(ctx, name, 960 + along * SKY, HORIZON + 48, LABEL, { colour: QUIET, align: 'center' });
    }
    ctx.restore();
}

function twoDays(ctx, t) {
    horizon(ctx, smooth(t, 0, 0.5));
    for (const [day, name, from, to] of [[DECEMBER, '21 December', 0.25, 2.3], [JUNE, '21 June', 2.67, 4.9]]) {
        if (t <= from) continue;
        const u = clamp01((t - from) / (to - from)), hours = daylight(TOWN, declination(day)), [x, y] = arc(ctx, day, u, 5, css(colourOf(hours))), [, top] = place(skyAt(TOWN, declination(day), 12));
        // The first day's sun has set by the time the second one's comes up.
        const up = Math.min(smooth(t, from, from + 0.2), 1 - smooth(t, to - 0.1, to + 0.25));
        if (up > 0) { ctx.save(); ctx.globalAlpha = up; glow(ctx, x, y, 26); ctx.restore(); }
        const seen = smooth(t, from + 0.3, from + 0.8);
        text(ctx, name, 960, top - 116, 44, { align: 'center', alpha: seen, colour: QUIET });
        // It counts as the day goes on.
        text(ctx, inWords(hours * u), 960, top - 60, 56, { align: 'center', alpha: seen, weight: 600 });
    }
}

function year(ctx, t) {
    horizon(ctx);
    // From midwinter up to midsummer: the days on the way down again go the same ways.
    const days = Math.round(183 * smooth(t, 0.2, 4.7));
    for (let i = 0; i <= days; i += 3) arc(ctx, DECEMBER + i, 1, 2.2, css(colourOf(daylight(TOWN, declination(DECEMBER + i))), 0.72));
    // One sun more goes over it all, on a day of spring, and sets as the film ends.
    const [x, y] = place(skyAt(TOWN, declination(110), 5 + 14 * clamp01((t - 0.3) / 5)));
    ctx.save();
    ctx.beginPath();
    ctx.rect(0, 0, 1920, HORIZON);
    ctx.clip();
    glow(ctx, x, y, 26);
    ctx.restore();
}

// ── The title: a line that stood up, and leans ──────────────────────────────

function title(ctx, t) {
    const x = 960, y = 430, r = 170, u = clamp01((t - 0.67) / 0.9);
    // Over, back, and still.
    const lean = LEAN * RAD * (u >= 1 ? 1 : 1 - Math.exp(-5 * u) * Math.cos(9 * u) * (1 - u));
    ctx.strokeStyle = LINE;
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(x, y - r * 1.6);
    ctx.lineTo(x, y + r * 1.6);
    ctx.stroke();
    const light = ctx.createLinearGradient(x - r, 0, x + r, 0);
    light.addColorStop(0.1, css(colourOf(4)));
    light.addColorStop(0.52, '#4a5674');
    light.addColorStop(0.9, GOLD);
    ctx.fillStyle = light;
    ctx.beginPath();
    ctx.arc(x, y, r * smooth(t, 0, 0.4), 0, 7);
    ctx.fill();
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(lean);
    ctx.strokeStyle = INK;
    ctx.lineWidth = 5;
    ctx.lineCap = 'round';
    ctx.beginPath();
    const out = r * (1 + 0.6 * smooth(t, 0.1, 0.5));
    ctx.moveTo(0, -out); ctx.lineTo(0, -r * 1.06);
    ctx.moveTo(0, r * 1.06); ctx.lineTo(0, out);
    ctx.stroke();
    ctx.restore();
    if (lean > 0.02) {
        ctx.strokeStyle = GOLD;
        ctx.lineWidth = 4;
        ctx.beginPath();
        ctx.arc(x, y, r * 1.45, -Math.PI / 2, -Math.PI / 2 + lean);
        ctx.stroke();
        text(ctx, `${(lean / RAD).toFixed(1)}°`, x + r * 0.86, y - r * 1.45, 50, { weight: 600 });
    }
}

// ── The way round the sun, from over the north ──────────────────────────────

function orbit(ctx, t) {
    const x = 960, y = 540, r = 268, gone = 0.5 * smooth(t, 0.2, 2.5) + 0.5 * smooth(t, 2.5, 5), days = Math.min(YEAR, Math.floor(gone * YEAR));
    // Midsummer is at the left, and the year goes round against the clock.
    const way = (i) => [-Math.cos(2 * Math.PI * i / YEAR), Math.sin(2 * Math.PI * i / YEAR)];
    ctx.lineWidth = 3;
    for (let i = 0; i < days; i++) {
        const [dx, dy] = way(i), hours = daylight(TOWN, declination(JUNE + i)), from = r + 44, to = from + hours * 7;
        ctx.strokeStyle = css(colourOf(hours));
        ctx.beginPath();
        ctx.moveTo(x + dx * from, y + dy * from);
        ctx.lineTo(x + dx * to, y + dy * to);
        ctx.stroke();
    }
    ctx.strokeStyle = LINE;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, 7);
    ctx.stroke();
    glow(ctx, x, y, 44);
    for (const [i, name, align] of [[0, 'June', 'right'], [91.25, 'September', 'center'], [182.5, 'December', 'left'], [273.75, 'March', 'center']]) {
        const [dx, dy] = way(i), far = r + 44 + 7 * daylight(TOWN, declination(JUNE + i)) + 38;
        text(ctx, name, x + dx * far, y + dy * far, 44, { align, colour: QUIET, alpha: smooth(gone * YEAR, i - 1, i + 12) });
    }
    // The Earth, where it was at each quarter and where it is: its axis points the same way always.
    const earth = (i, alpha) => {
        const [dx, dy] = way(i), ex = x + dx * r, ey = y + dy * r, lit = Math.atan2(-dy, -dx);
        ctx.save();
        ctx.globalAlpha = alpha;
        ctx.translate(ex, ey);
        ctx.fillStyle = '#2d5cbe';
        ctx.beginPath(); ctx.arc(0, 0, 25, 0, 7); ctx.fill();
        ctx.fillStyle = GOLD;
        ctx.beginPath(); ctx.arc(0, 0, 25, lit - Math.PI / 2, lit + Math.PI / 2); ctx.fill();
        ctx.rotate(LEAN * RAD);
        ctx.strokeStyle = INK;
        ctx.lineWidth = 4;
        ctx.beginPath(); ctx.moveTo(0, -48); ctx.lineTo(0, 48); ctx.stroke();
        ctx.restore();
    };
    for (const i of [0, 91.25, 182.5, 273.75]) if (gone * YEAR > i + 14) earth(i, 0.5);
    earth(gone * YEAR, 1);
}

// ── The chart ───────────────────────────────────────────────────────────────

const PLACES = [[0, 'Equator', '#338ced'], [40, '40° north', '#e76624'], [60, '60° north', '#00a888']];
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'], STARTS = [0, 31, 59, 90, 120, 151, 181, 212, 243, 273, 304, 334];

function chart(ctx, t) {
    const left = 230, right = 1470, top = 230, bottom = 830, X = (day) => left + (day - 1) / 364 * (right - left), Y = (hours) => bottom - hours / 24 * (bottom - top);
    const seen = smooth(t, 0, 0.5), u = smooth(t, 0.5, 6.9);
    ctx.globalAlpha = seen;
    text(ctx, 'Hours of daylight through the year', left, 122, 54, { weight: 600 });
    for (let h = 0; h <= 24; h += 6) {
        ctx.fillStyle = h ? LINE : '#76819c';
        ctx.fillRect(left, Y(h) - 1.5, right - left, 3);
        text(ctx, String(h), left - 28, Y(h), LABEL, { colour: QUIET, align: 'right' });
    }
    MONTHS.forEach((m, i) => text(ctx, m, X(STARTS[i] + 15), bottom + 46, LABEL, { colour: QUIET, align: 'center' }));
    ctx.globalAlpha = 1;
    if (u <= 0) return;
    const day = 1 + 364 * u, tips = PLACES.map(([latitude]) => Y(daylight(latitude, declination(day))));
    // Where the lines meet there is no room for three names, nor for three dots: only the lines go on.
    const rooms = tips.map((y, i) => Math.min(...tips.filter((_, k) => k !== i).map((other) => Math.abs(other - y))));
    PLACES.forEach(([latitude, , colour]) => {
        ctx.strokeStyle = colour;
        ctx.lineWidth = 6;
        ctx.lineJoin = ctx.lineCap = 'round';
        ctx.beginPath();
        for (let d = 1; d < day; d += 2) ctx.lineTo(X(d), Y(daylight(latitude, declination(d))));
        ctx.lineTo(X(day), Y(daylight(latitude, declination(day))));
        ctx.stroke();
    });
    PLACES.forEach(([, name, colour], i) => {
        const y = tips[i], dot = smooth(rooms[i], 20, 46);
        if (dot > 0) {
            ctx.fillStyle = GROUND;
            ctx.beginPath(); ctx.arc(X(day), y, 16 * dot, 0, 7); ctx.fill();
            ctx.fillStyle = colour;
            ctx.beginPath(); ctx.arc(X(day), y, 11 * dot, 0, 7); ctx.fill();
        }
        text(ctx, name, X(day) + 34, y, 44, { alpha: smooth(rooms[i], 46, 64) * seen });
    });
    // The longest day of the northernmost, where the story is.
    const peak = daylight(60, declination(JUNE));
    text(ctx, inWords(peak), X(JUNE), Y(peak) - 44, 44, { align: 'center', weight: 600, alpha: smooth(day, JUNE + 50, JUNE + 70) });
}

// ── A clock for the corner, over the town. It has no ground of its own ──────

function clock(ctx, t, { hour = 12, day = JUNE }) {
    const decl = declination(day), half = daylight(TOWN, decl) / 2, x = 190, y = 880, r = 74, angle = (h) => Math.PI / 2 + h / 24 * 2 * Math.PI;
    // Dark enough that a lit window behind it does not show through the words.
    ctx.save();
    ctx.shadowColor = 'rgba(7,11,22,0.8)';
    ctx.shadowBlur = 36;
    ctx.fillStyle = 'rgba(7,11,22,0.94)';
    ctx.beginPath(); ctx.roundRect(80, 770, 540, 220, 28); ctx.fill();
    ctx.restore();
    ctx.lineWidth = 14;
    ctx.strokeStyle = '#2b3654';
    ctx.beginPath(); ctx.arc(x, y, r, 0, 7); ctx.stroke();
    ctx.strokeStyle = GOLD;
    ctx.beginPath(); ctx.arc(x, y, r, angle(12 - half), angle(12 + half)); ctx.stroke();
    const a = angle(hour);
    ctx.fillStyle = INK;
    ctx.beginPath(); ctx.arc(x + Math.cos(a) * r, y + Math.sin(a) * r, 13, 0, 7); ctx.fill();
    const minutes = Math.floor(hour * 60 + 1e-6);
    text(ctx, day === JUNE ? '21 June' : '21 December', 310, 846, 44, { colour: '#d3d8e2' });
    text(ctx, `${String(Math.floor(minutes / 60)).padStart(2, '0')}:${String(minutes % 60).padStart(2, '0')}`, 310, 912, 66, { weight: 600 });
}

const SHOWS = { twoDays, year, title, orbit, chart, clock };

export function draw(ctx, { t, width, params }) {
    const show = SHOWS[params.show];
    if (!show) throw new Error(`there is no drawing ${params.show}`);
    ctx.scale(width / 1920, width / 1920);
    if (show !== clock) { ctx.fillStyle = GROUND; ctx.fillRect(0, 0, 1920, 1080); }
    show(ctx, t, params);
}
