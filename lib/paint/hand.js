// hand.js — how a hand moves: a line of points given a manner, or taken from a pointer.
//
//   gesture([[100, 300], [260, 180]], 'flick')                       // points for page.draw: [x, y, pressure, speed, tilt x, tilt y]
//   gesture(line, 'drag slowly', { tremor: 0.6, seed: 4 })
//   const track = tracker(); track.add(event, x, y);                  // from a pointer, as it moves
//
// A manner is { press: [at the start, in the middle, at the end], land and leave: over how much of the
// line (0 to 1) it comes down and lifts, speed: [start, middle, end] (1 an easy pace), tremor: how far
// the hand shakes (px, for a 20 px brush), wander: how far it drifts, bow: how far a straight line
// bends, tilt: degrees }.
import { chance, waver } from '/lib/draw/line.js';
import { evenly, path } from '/lib/paint/paper.js';

export const MANNERS = {
    'stroke':        { press: [0.35, 0.75, 0.3], land: 0.15, leave: 0.25, speed: [0.8, 1, 1.1], tremor: 0.25, wander: 1, bow: 0.012 },
    'draw evenly':   { press: [0.6, 0.62, 0.6], land: 0.03, leave: 0.03, speed: [0.9, 0.9, 0.9], tremor: 0.25, wander: 0.8, bow: 0 },
    'flick':         { press: [0.85, 0.5, 0], land: 0.02, leave: 0.75, speed: [1.2, 2.2, 3], tremor: 0, wander: 0.4, bow: 0.05 },
    'drag slowly':   { press: [0.55, 0.65, 0.55], land: 0.06, leave: 0.1, speed: [0.25, 0.3, 0.35], tremor: 0.7, wander: 1.4, bow: 0.008 },
    'drag lightly':  { press: [0.2, 0.28, 0.15], land: 0.1, leave: 0.2, speed: [1.6, 1.9, 2], tremor: 0.3, wander: 1.5, bow: 0.01 },
    'press and lift': { press: [0.1, 1, 0], land: 0.4, leave: 0.45, speed: [0.5, 0.6, 1.2], tremor: 0.2, wander: 0.5, bow: 0.02 },
    'sweep':         { press: [0.5, 0.8, 0.4], land: 0.1, leave: 0.2, speed: [1.4, 1.7, 1.6], tremor: 0.05, wander: 1.5, bow: 0.06 },
    'dab':           { press: [0.7, 0.9, 0.3], land: 0.2, leave: 0.4, speed: [0.6, 0.6, 0.9], tremor: 0.1, wander: 0, bow: 0 },
    'scrub':         { press: [0.7, 0.75, 0.7], land: 0.02, leave: 0.02, speed: [2.2, 2.4, 2.2], tremor: 0.8, wander: 3, bow: 0 },
    'feel for it':   { press: [0.15, 0.3, 0.1], land: 0.2, leave: 0.3, speed: [1.2, 1.3, 1.4], tremor: 0.5, wander: 2.2, bow: 0.02 },
};

/** The manner named, or given; an unknown word is refused with the known ones. */
export function manner(how) {
    if (how && typeof how === 'object') return { ...MANNERS[how.like ?? 'stroke'], ...how };
    const m = MANNERS[how ?? 'stroke'];
    if (!m) throw new TypeError(`no manner '${how}'; there are ${Object.keys(MANNERS).join(', ')}`);
    return m;
}

/** How long a line is. */
export const lengthOf = (points) => points.reduce((s, p, i) => (i ? s + Math.hypot(p[0] - points[i - 1][0], p[1] - points[i - 1][1]) : 0), 0);

/**
 * A line as a hand makes it in this manner. Points are [x, y] or [x, y, pressure], which the manner's
 * then multiplies. `size` is the brush's (px): a small brush is steadied by the wrist, a large one moves
 * from the shoulder. `corners` keeps them sharp. The same seed makes the same line.
 */
export function gesture(points, how = 'stroke', { seed = 1, size = 20, tremor = null, press = 1, tilt = null, corners = false } = {}) {
    const m = manner(how), big = Math.sqrt(size / 20), shake = (tremor ?? m.tremor) * big, whole = lengthOf(points);
    if (points.length < 2 || whole < 0.5) return [[points[0][0], points[0][1], (points[0][2] ?? 1) * m.press[1] * press, m.speed[1], ...(tilt ?? m.tilt ?? [0, 0])]];
    let line = points.map(([x, y, p = 1]) => [x, y, p]);
    if (line.length === 2 && m.bow) {
        // Nobody draws a straight line: the arm turns about the elbow.
        const [a, b] = line, off = whole * m.bow * (chance(seed, 3) * 2 - 1);
        line = [a, [(a[0] + b[0]) / 2 + (a[1] - b[1]) / whole * off, (a[1] + b[1]) / 2 + (b[0] - a[0]) / whole * off, (a[2] + b[2]) / 2], b];
    }
    const step = Math.max(2, Math.min(size * 0.17, 14)), fine = corners ? evenly(line, step) : path(line, { closed: false, step }), n = fine.length;
    const mix3 = ([a, b, c], t) => (t < 0.5 ? a + (b - a) * t * 2 : b + (c - b) * (t * 2 - 1)), ease = (t) => { const u = Math.min(1, Math.max(0, t)); return u * u * (3 - 2 * u); };
    const drift = m.wander * big * Math.min(1, whole / 80), lean = tilt ?? m.tilt ?? [0, 0];
    let gone = 0;
    return fine.map((p, i) => {
        if (i) gone += Math.hypot(p[0] - fine[i - 1][0], p[1] - fine[i - 1][1]);
        const t = gone / Math.max(whole, 1), a = fine[Math.max(0, i - 1)], b = fine[Math.min(n - 1, i + 1)], l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
        // Slow drift, and the shake of a held hand, which is about ten to the second: closer together the slower it goes.
        const speed = mix3(m.speed, Math.min(1, t)), off = drift * waver(gone / 90, seed) * Math.min(1, t * 8, Math.abs(1 - t) * 8) + shake * waver(gone / (9 * Math.max(0.4, speed)), seed + 7);
        const down = m.press[0] + (m.press[1] - m.press[0]) * ease(m.land ? t / m.land : 1), left = m.press[2] + (m.press[1] - m.press[2]) * ease(m.leave ? (1 - t) / m.leave : 1);
        const weight = Math.min(down, left) * (1 + 0.1 * waver(gone / 45, seed + 13)) * (p[2] ?? 1) * press;
        return [p[0] + (b[1] - a[1]) / l * off, p[1] - (b[0] - a[0]) / l * off, Math.min(1.2, Math.max(0, weight)), speed, lean[0], lean[1]];
    });
}

/**
 * Points for page.draw from a pointer's events: `add(event, x, y)` (x, y on the page) gives the ones to
 * draw now. Pressure, tiltX and tiltY are taken as the event has them; a pointer whose pressure never
 * leaves 0.5, as a mouse's, presses by how fast it goes, lighter when quick. `steady` 0 to 1 smooths a hand.
 * How fast is told by the events' own times (`now(event)`), so a mouse that reports eight times in a
 * frame paints as one that reports once.
 */
export function tracker({ steady = 0.35, easy = 900, now = (event) => event.timeStamp || performance.now() } = {}) {
    let last = null, when = 0, speed = 1, felt = false, came = 0, far = 0;
    return {
        /** Whether this pointer has told its pressure. */
        get feels() { return felt; },
        add(event, x, y) {
            const at = now(event), given = event.pressure ?? 0.5;
            if (given > 0 && Math.abs(given - 0.5) > 0.004 && given < 0.999) felt = true;
            if (!last) { last = [x, y]; when = at; came = felt ? given : 0.45; return [[x, y, came, 1, event.tiltX || 0, event.tiltY || 0]]; }
            const nx = last[0] + (x - last[0]) * (1 - steady * 0.8), ny = last[1] + (y - last[1]) * (1 - steady * 0.8), gone = Math.hypot(nx - last[0], ny - last[1]);
            if (gone < 0.4) return [];
            far += gone;
            // (Reports of the same moment are one step between them.)
            const took = at - when;
            if (took > 0) { speed += (Math.min(3, far / took * 1000 / easy) - speed) * (1 - Math.exp(-took / 45)); far = 0; when = at; }
            const press = felt ? given : Math.min(0.9, Math.max(0.3, 0.85 - 0.25 * speed));
            came += (press - came) * (felt ? 0.5 : 1 - Math.exp(-Math.max(0, took) / 23));
            last = [nx, ny];
            return [[nx, ny, came, Math.max(0.2, speed), event.tiltX || 0, event.tiltY || 0]];
        },
    };
}

/**
 * Lines to and fro across an outline at an angle (radians), cut where they leave it: for shading and
 * filling. They end `inset` px short of its edge, and the first and last are `margin` px in from it.
 */
export function hatch(outline, { every = 12, angle = 0.8, loose = 0.2, inset = 0, margin = every * 0.5, seed = 1, shortest = 6 } = {}) {
    const c = Math.cos(angle), s = Math.sin(angle), turned = outline.map(([x, y]) => [x * c + y * s, y * c - x * s]);
    const ys = turned.map((p) => p[1]), top = Math.min(...ys), foot = Math.max(...ys), out = [];
    // (A shape narrower than the brush still has one line, down its middle.)
    const first = Math.min(top + margin, (top + foot) / 2), rows = Math.max(1, Math.ceil((foot - margin - first) / every - 0.05) + 1), gap = rows > 1 ? (foot - margin - first) / (rows - 1) : 0;
    for (let row = 0; row < rows; row++) {
        const y = first + gap * row + (row && row < rows - 1 ? gap * loose * (chance(row, seed) - 0.5) : 0);
        const cuts = [];
        for (let i = 0; i < turned.length; i++) {
            const p = turned[i], q = turned[(i + 1) % turned.length];
            if ((p[1] > y) !== (q[1] > y)) cuts.push(p[0] + (y - p[1]) / (q[1] - p[1]) * (q[0] - p[0]));
        }
        cuts.sort((a, b) => a - b);
        for (let i = 0; i + 1 < cuts.length; i += 2) {
            const a = cuts[i] + inset + loose * every * (chance(row, i, seed, 1) - 0.5), b = cuts[i + 1] - inset + loose * every * (chance(row, i, seed, 2) - 0.5);
            if (b - a < shortest) continue;
            const lift = (chance(row, i, seed, 3) - 0.5) * loose * every, ends = [[a, y], [b, y + lift]].map(([u, v]) => [u * c - v * s, u * s + v * c]);
            out.push(row % 2 ? ends.reverse() : ends);
        }
    }
    return out;
}
