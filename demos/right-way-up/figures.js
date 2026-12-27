// figures.js — what the reader takes hold of: a fall, two drums, a cat that twists, a cat that bends, and the fall again with its way on the map.
import { createForm, seenFrom } from '/lib/draw/form.js';
import { createFigure } from '/lib/essay/index.js';
import { PALETTE, cat } from './cat.js';
import { HALF, bendAt, fall, outTo, step, twist } from './turning.js';

const INK = '#2b2320', RED = '#b03a21', PALE = '#cfc3ae', WIDE = 470, D = Math.PI / 180, see = seenFrom(0.55, 0.2), clamp = (v, a, b) => Math.min(b, Math.max(a, v)), mix = (a, b, k) => a + (b - a) * k;
const smooth = (t) => { const q = clamp(t, 0, 1); return q * q * (3 - 2 * q); }, degrees = (a) => `${Math.round(Math.abs(a) / D)}°`;

const bent = ([x, y]) => ({ bend: bendAt(Math.hypot(x, y)), toward: Math.atan2(y, x) });

/** The round map of every bend, with a line on it, what it goes round, and where the cat is. */
function map(ctx, x, y, r, { line, place, small = false }) {
    const far = outTo(55 * D), k = r / far, on = ([a, b]) => [x + b * k, y + a * k];
    ctx.lineWidth = small ? 0.8 : 1; ctx.strokeStyle = INK; ctx.beginPath(); ctx.arc(x, y, r, 0, 7); ctx.stroke();
    ctx.strokeStyle = PALE; for (const b of [17.5, 35]) { ctx.beginPath(); ctx.arc(x, y, outTo(b * D) * k, 0, 7); ctx.stroke(); }
    if (line.length > 1) {
        ctx.beginPath(); line.forEach((p, i) => (i ? ctx.lineTo(...on(p)) : ctx.moveTo(...on(p)))); ctx.closePath(); ctx.fillStyle = 'rgba(176,58,33,0.2)'; ctx.fill('nonzero');
        ctx.beginPath(); line.forEach((p, i) => (i ? ctx.lineTo(...on(p)) : ctx.moveTo(...on(p)))); ctx.strokeStyle = RED; ctx.lineWidth = small ? 1.2 : 1.8; ctx.lineJoin = 'round'; ctx.stroke();
    }
    ctx.beginPath(); ctx.arc(...on(place), small ? 4 : 8, 0, 7); ctx.fillStyle = RED; ctx.fill();
}
const letters = (ctx, text, x, y, align = 'center', size = 15) => { ctx.font = `italic ${size}px ${getComputedStyle(document.body).fontFamily}`; ctx.fillStyle = INK; ctx.textAlign = align; ctx.textBaseline = 'alphabetic'; ctx.fillText(text, x, y); };

/** The cat on its way down at `t`, 0 to 1. */
function falling(t, size) {
    const { place, turn } = fall(t), left = Math.PI + turn, down = smooth((t - 0.72) / 0.28);
    return cat({ size, turn: left, ...bent(place), look: -Math.min(left, 1.1) * smooth(t / 0.3), out: [mix(mix(0.7, 0.25, smooth(t / 0.3)), 1, down), mix(mix(0.8, 0.45, smooth(t / 0.3)), 1, down)], reach: down, tail: -1.2 * Math.sin(t * Math.PI), nod: 0 });
}

/** A cat that falls as far as it is brought down. `way`: with its line on the map. */
export function createFall({ way = false } = {}) {
    const H = 660, top = 74, low = 566, size = 0.62, x = way ? 165 : 232, form = createForm({ width: WIDE, height: H, fine: 1.6 }); let t = 0, before = null, seen = 0;
    const deep = (q) => mix(top, low, q * q), figure = createFigure({
        width: WIDE, height: H, label: 'A cat falling',
        *draw(ctx, first) {
            const k = ctx.getTransform().a; if (!before || seen !== k) { const all = document.createElement('canvas'); all.width = Math.round(WIDE * k); all.height = Math.round(H * k); const c = all.getContext('2d'); c.scale(k, k); for (const q of [0, 0.5, 0.71, 0.87, 1]) { yield* form.steps(c, falling(q, size), { x, y: deep(q), see, ink: PALE, most: 0, line: 1.1 }); if (first) { ctx.clearRect(0, 0, WIDE, H); ctx.drawImage(all, 0, 0, WIDE, H); } } if (first) ctx.clearRect(0, 0, WIDE, H); before = all; seen = k; }
            // Where it was and will be, at equal steps down, in a pale line.
            ctx.drawImage(before, 0, 0, WIDE, H);
            ctx.strokeStyle = INK; ctx.lineWidth = 1.4; ctx.beginPath(); ctx.moveTo(x - 150, 632); ctx.quadraticCurveTo(x, 636, x + 160, 631); ctx.stroke();
            if (way) { map(ctx, 384, 116, 74, { line: fall.path.slice(0, Math.round(t * 600) + 1), place: fall(t).place, small: true }); letters(ctx, 'to its back', 384, 32, 'center', 13); letters(ctx, 'to its belly', 384, 208, 'center', 13); }
            yield* form.steps(ctx, falling(t, size), { seen: first, x, y: deep(t), see, palette: PALETTE, ink: INK, line: 1.45, thin: 0.32 });
        },
        drag(_, y, _dx, dy) { t = clamp(Math.sqrt(clamp((deep(t) + dy - top) / (low - top), 0, 1)), 0, 1); },
        keys(_, dy) { t = clamp(t + dy * 0.02, 0, 1); },
        acts: { slow: () => play(3.6), real: () => play(0.33), up: () => figure.go(0.7, (q) => { t = Math.min(t, 1 - q); }) },
        say: () => (t < 0.004 ? 'On its back, and not turning. Bring it down by hand, or let it fall {slowly|slow}, or {as fast as it does|real}.' : t > 0.996 ? 'On its feet, and not turning. {Take it up again|up}.' : `${degrees(fall(t).turn)} round, ${Math.round(t * 330)} thousandths of a second after it was let go.`),
    });
    /** Even in its own time, so that it falls as things fall. */
    function play(seconds) { t = 0; figure.redraw(); return figure.go(seconds, (q) => { t = q; }, { even: true }); }
    return { ...figure, play };
}

/** A drum from x `a` to `b`, `r` wide, turned by `at`; a red stripe down it. */
function drum(a, b, r, at) {
    const rim = 0.05, steps = [[a, 0], [a, r * 0.5], [a, r * (1 - rim)], [a + r * rim, r], [mix(a, b, 0.35), r], [mix(a, b, 0.7), r], [b - r * rim, r], [b, r * (1 - rim)], [b, r * 0.5], [b, 0]], n = steps.length - 1;
    return { nu: 64, nv: n * 3, lines: 52, tint: (u) => (Math.abs(u - 0.5) < 0.05 ? 2 : 1), tone: (_, v) => (v > 0.33 && v < 0.67 ? 0 : -0.36), at(u, v) { const q = Math.min(n - 1e-6, v * n), i = Math.floor(q), f = q - i, x = mix(steps[i][0], steps[i + 1][0], f), w = mix(steps[i][1], steps[i + 1][1], f), c = (u - 0.5) * 2 * Math.PI + at; return [x, -Math.sin(c) * w, Math.cos(c) * w]; } };
}

/** Two drums on a rod: one is turned and the other goes back. */
export function createDrums() {
    const H = 300, form = createForm({ width: WIDE, height: H, fine: 1.6 }), R = 62, MORE = 0.45; let one = 0, two = 0, grown = 0;
    const heavy = () => (1 + MORE * grown) ** 4, turn = (by) => { one += by; two -= by / heavy(); };      // as hard to turn as the fourth power of how wide it is
    const figure = createFigure({
        width: WIDE, height: H, label: 'Two drums on a rod, in the air',
        *draw(ctx, first) { const r2 = R * (1 + MORE * grown), rod = (a, b) => ({ nu: 14, nv: 4, lines: 0, tint: () => 3, line: 1.2, at: (u, v) => [mix(a, b, v), -Math.cos(u * 2 * Math.PI) * 5, Math.sin(u * 2 * Math.PI) * 5] }); yield* form.steps(ctx, [rod(-178, 190), drum(40, 122, R, one), drum(-122, -40, r2, two)], { seen: first, y: 154, see: seenFrom(0.62, 0.24), palette: [null, '#e6d3b0', RED, '#8d7a63'], ink: INK, line: 1.6 }); },
        drag(x, y, dx, dy, first) { if (first) return; if (x > WIDE * 0.5) turn(-dy / R); else turn(dy / R * heavy()); },
        keys: (_, dy) => turn(-dy * 0.09),
        acts: { big: () => size(1), same: () => size(0), home: () => home() },
        say: () => (Math.abs(one) < 0.01 ? `Turn a drum up or down. {Make the far one ${grown > 0.5 ? 'the same' : 'bigger'}|${grown > 0.5 ? 'same' : 'big'}}.` : `The near drum has turned ${degrees(one)} ${one > 0 ? 'up' : 'down'}, the far one ${degrees(two)} ${two > 0 ? 'up' : 'down'}. {Bring them home|home}.`),
    });
    const home = () => { const a = one; return figure.go(0.4 + Math.min(1.4, Math.abs(a) / 2), (q) => turn(a * (1 - q) - one)); };
    const size = async (to) => { if (Math.abs(one) > 0.01 && !await home()) return; const from = grown; one = two = 0; await figure.go(0.6, (q) => { grown = mix(from, to, q); }); };
    return { ...figure, home, big: () => size(1), show: async () => { await figure.go(1.6, (q) => turn(1.6 * q - one)); } };
}

/** A cat that twists its front half against its hind half, with its legs in or out. */
export function createTwist() {
    const H = 330, form = createForm({ width: WIDE, height: H, fine: 1.6 }), MOST = 90 * D; let front = Math.PI, hind = Math.PI, out = [0, 1], goes = 0;
    const by = () => front - hind, turn = (d) => { const to = clamp(by() + d, -MOST, MOST) - by(), s = twist(to, ...out); front += s.front; hind += s.hind; };
    const figure = createFigure({
        width: WIDE, height: H, label: 'A cat in the air, its front half and its hind half turning apart',
        *draw(ctx, first) { yield* form.steps(ctx, cat({ size: 1.12, front, hind, out }), { seen: first, x: 236, y: 165, see, palette: PALETTE, ink: INK }); },
        drag(x, y, dx, dy, first) { if (first) return; if (x > WIDE * 0.47) turn(-dy / 42); else turn(dy / 42); },
        keys: (_, dy) => turn(-dy * 0.09),
        acts: { swap: () => swap(), again: () => once() },
        say() { const a = front - Math.PI, b = hind - Math.PI, legs = `{${out[0] < 0.5 ? 'Front legs out, hind legs in' : 'Front legs in, hind legs out'}|swap}`; return Math.abs(by()) < 0.02 ? (Math.abs(a) < 0.02 ? `Straight. Turn its shoulders up or down. ${legs}.` : `Straight again, and ${degrees(a)} further round. {Once more|again}.`) : `Its front has turned ${degrees(a)}, its hind half ${b * a < 0 ? `${degrees(b)} the other way` : degrees(b)}. ${legs}.`; },
    });
    const legs = (a) => { const from = out; return figure.go(0.35, (q) => { out = [mix(from[0], a, q), mix(from[1], 1 - a, q)]; }); }, swap = () => legs(out[0] < 0.5 ? 1 : 0), to = (a) => { const from = by(); return figure.go(0.9, (q) => turn(mix(from, a, q) - by())); };
    /** Legs, twist, legs, back: one go. */
    const once = async () => { if (Math.abs(by()) > 0.02 && !await to(0)) return; await legs(0) && await to(-MOST) && await legs(1) && await to(0) && goes++; };
    return { ...figure, swap, once, reach: () => legs(0).then((ok) => ok && to(-MOST)), back: () => legs(1).then((ok) => ok && to(0)) };
}

/** Every bend of its back under one finger. */
export function createBend() {
    const H = 640, x = 235, y = 462, r = 146, far = outTo(55 * D), k = r / far, form = createForm({ width: WIDE, height: 300, fine: 1.6 }); let place = [0, 0], turn = 0, line = [[0, 0]], back = [0, 0];
    const move = (to) => { const l = Math.hypot(...to), p = l > far ? to.map((q) => q * far / l) : to; turn += step(place, p); place = p; const z = line.at(-1); if (Math.hypot(p[0] - z[0], p[1] - z[1]) > 0.006) line.push(p); };
    const fresh = () => { if (Math.hypot(...place) < 0.09) line = [place]; };
    const figure = createFigure({
        width: WIDE, height: H, label: 'A cat over a round map of the ways its back can bend', cursor: 'crosshair',
        *draw(ctx, first) {
            map(ctx, x, y, r, { line, place }); letters(ctx, 'to its back', x, y - r - 9); letters(ctx, 'to its belly', x, y + r + 20); letters(ctx, 'to one side', x - r - 8, y + 5, 'right'); letters(ctx, 'to the other', x + r + 6, y + 5, 'left');
            yield* form.steps(ctx, cat({ size: 0.88, turn: Math.PI + turn, ...bent(place), out: [0.35, 0.55] }), { seen: first, x: 236, y: 170, see, palette: PALETTE, ink: INK });
        },
        drag(px, py, dx, dy, first) { if (first) { if (py < y - r - 20) return; fresh(); back = [(py - y) / k, (px - x) / k]; if (Math.hypot(...back) > far * 1.15) return; const from = place, to = back; if (Math.hypot(to[0] - from[0], to[1] - from[1]) > 0.12) { figure.go(0.35, (q) => move([mix(from[0], to[0], q), mix(from[1], to[1], q)])); return; } } if (!figure.moving) move([(py - y) / k, (px - x) / k]); },
        keys: (dx, dy) => { fresh(); move([place[0] + dy * 0.03, place[1] + dx * 0.03]); },
        acts: { home: () => home() },
        say() { const b = 2 * bendAt(Math.hypot(...place)), whole = Math.floor((Math.abs(turn) + 0.01) / (2 * Math.PI)), t = `${whole ? `${whole === 1 ? 'once' : whole === 2 ? 'twice' : `${whole} times`} and ` : ''}${degrees(Math.abs(turn) - whole * 2 * Math.PI)}${turn > 0.01 ? ' the other way' : ''}`; return b < 2 * D ? (Math.abs(turn) < 0.01 ? 'Straight. Put a finger on the map.' : `Straight again, and ${t} round.`) : `Bent by ${degrees(b)}, and ${t} round. {Straight again|home}.`; },
    });
    const home = () => { const from = place; return figure.go(0.6, (q) => move(from.map((v) => v * (1 - q)))); };
    const start = async () => { if (Math.hypot(...place) > 0.02 && !await home()) return false; place = [0, 0]; line = [[0, 0]]; const from = turn, over = Math.round(turn / (2 * Math.PI)) * 2 * Math.PI; if (Math.abs(from - over) > 0.02 && !await figure.go(0.7, (q) => { turn = mix(from, over, q); })) return false; turn = 0; return true; };
    const along = async (seconds, path) => { if (await start()) await figure.go(seconds, (q) => move(path(q))); };
    /** Out to a bend, once round and in again. */
    const round = (bend, seconds) => { const o = outTo(bend / 2); return along(seconds, (q) => { const l = o * smooth(q / 0.18) * smooth((1 - q) / 0.18), a = 2 * Math.PI * clamp((q - 0.16) / 0.68, 0, 1); return [l * Math.cos(a), l * Math.sin(a)]; }); };
    return { ...figure, home, round: () => round(2 * HALF, 4), little: () => round(30 * D, 3), out: () => along(2.2, (q) => [outTo(40 * D) * Math.sin(Math.PI * q), 0]), eight: () => along(4.5, (q) => [0.42 * Math.sin(4 * Math.PI * q), 0.62 * Math.sin(2 * Math.PI * q)]) };
}
