// scene.js — "Late": a woman in ink, and her shadow, the one thing with a colour, which does as she does, only later.
// Both are played by lib/film/animate after the script below; the shadow is the same figure as a flat shape on the wall.
//
// params: `start`, the second of the play at which the clip begins; `eye`, [x, y, zoom], keyed; `near`, how many times
// larger she is, for a view from behind her, with `stand`, [x, y], where her feet then are.

import { createPlay, drawPlay, makePerson, painted, paperOver, smooth, toLayer } from '/lib/film/animate/index.js';
import { chance, handLine, ink } from '/lib/draw/line.js';

export const PAPER = '#f5efe0', BLACK = '#231d22', RED = '#e4472f';
/** Where she stands and where she waits, how far beside her the shadow belongs, and how high the foot of the wall is. */
const POST = -140, CORNER = 1215, BESIDE = 250, FOOT = -66;

export const SCRIPT = `
    (0.5)
    ADA comes in from the left to the post. While SHADE walks to the far.
    (0.3) SHADE looks at Ada. (0.2) SHADE hurries to the spot. SHADE turns to us. (0.2)
    [cat] (1.5)
    [seen] ADA turns to Shade. (0.4) ADA is doubtful. (0.6)
    [test] ADA waves. (0.2) SHADE waves. (0.4)
    ADA turns left. (0.2)
    [dance] SHADE jumps. SHADE cheers. SHADE puts their hands on their hips. SHADE hops. (0.2)
    [caught] ADA turns to the wall. (0.6)
    ADA points at Shade. (0.3) SHADE points at Ada. (0.4)
    [up] ADA turns to Shade. ADA jumps. SHADE jumps.
    [glee] ADA is glad. ADA laughs. While SHADE laughs. (0.2)
    [both] ADA jumps. While SHADE jumps. ADA cheers. While SHADE cheers. ADA waves. While SHADE waves. (0.2)
    [gone] ADA runs to the corner. While SHADE walks to the gap.
    [alone] SHADE looks at us. (0.3) SHADE turns to the window. SHADE bows. SHADE runs to the end.
    [last] (1.5) ADA turns left. (0.2) SHADE turns left. (1.6)
`;

const who = (more) => makePerson({ skin: PAPER, hair: { kind: 'bun', colour: BLACK }, top: { kind: 'dress', colour: '#808080' }, legs: { colour: PAPER }, shoes: BLACK, lashes: true, eyes: BLACK, body: { leg: 178, torso: 132, thick: 0.94 }, ...more });

let made = null;
export const play = () => (made ||= createPlay({
    script: SCRIPT, edges: [-1180, 1180],
    // It begins as far beside her as it belongs, so that they come in step; both out of the picture.
    cast: { ada: { she: true, person: who() }, shade: { x: -1180 + BESIDE, person: who({ ears: false }) } },
    // The gap is where it lets her by; at the corner she waits for it, and it comes to where it belongs.
    places: { post: { x: POST }, spot: { x: POST + BESIDE }, far: { x: POST + BESIDE + 170 }, gap: { x: POST + BESIDE - 130 }, corner: { x: CORNER }, end: { x: CORNER + BESIDE }, wall: { x: POST + BESIDE, y: -330, z: -400 }, window: { x: 700, y: -380 } },
}));

// ── The street, in lines ────────────────────────────────────────────────────

const box = (x, y, w, h) => [[x, y], [x + w, y], [x + w, y + h], [x, y + h]];
const path = (ctx, points) => { ctx.beginPath(); points.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y))); ctx.closePath(); };
function round(ctx, points, seed, width = 4, fill = null) {
    if (fill) { ctx.fillStyle = fill; path(ctx, points); ctx.fill(); }
    handLine(ctx, points, { closed: true, width, color: BLACK, seed: seed + points[0][0], wander: 1.4 });
}

/** The window's middle, and its sill. */
const WINDOW = 700, SILL = -318;

function street(ctx, seed) {
    const line = (a, b, width = 3) => ink(ctx, [a, b], { width, color: BLACK, seed: seed + a[0] + a[1], wander: 2, taper: 0.06 });
    line([-1100, FOOT], [1700, FOOT], 5);
    line([-1100, 74], [1700, 74], 6);
    line([-1100, 92], [1700, 92], 3);
    for (let x = -1080; x < 1700; x += 190) line([x, 78], [x - 14, 90], 3);
    // Bricks, where the plaster has come off.
    for (const [x, y, n] of [[-600, -560, 4], [330, -680, 4], [880, -270, 5], [1290, -560, 4], [-330, -190, 2]]) for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) if (chance(x, i, j) > 0.35) round(ctx, box(x + i * 48 + (j % 2) * 24, y + j * 24, 43, 19), seed, 2.4);
    round(ctx, box(WINDOW - 75, -520, 150, 200), seed, 5, BLACK);
    for (const x of [WINDOW - 145, WINDOW + 79]) { round(ctx, box(x, -524, 66, 208), seed, 4, PAPER); for (let y = -506; y < -330; y += 17) line([x + 9, y], [x + 57, y], 2.4); }
    round(ctx, box(WINDOW - 91, SILL, 182, 18), seed, 4, PAPER);
    // The lamp at the left: it is why there is a shadow, and which way it falls.
    round(ctx, box(-476, -640, 14, 640), seed, 4, BLACK);
    round(ctx, [[-500, -650], [-438, -650], [-428, -724], [-510, -724]], seed, 5, PAPER);
    round(ctx, [[-518, -724], [-469, -764], [-420, -724]], seed, 5, BLACK);
    for (let i = 0; i < 7; i++) { const a = -0.5 + i * 0.36; line([-469 + 74 * Math.cos(a), -686 + 74 * Math.sin(a)], [-469 + 104 * Math.cos(a), -686 + 104 * Math.sin(a)], 3); }
    line([-820, -800], [-820, FOOT], 5);
    line([-796, -800], [-796, FOOT], 3);
}
// Drawn twice over, so that the lines live.
const streets = [3, 17].map((seed) => painted([-1100, -800, 2800, 1000], (ctx) => street(ctx, seed), 2));

// ── The cat, who sees all of it, and hers ───────────────────────────────────

const SITTING = [[-33, 0], [-39, -52], [-29, -78], [-33, -104], [-19, -90], [-1, -90], [13, -104], [10, -76], [25, -40], [25, 0]];

/** The seconds after [last] at which the cat's shadow gets up, leaps and is down. */
const UP = 0.7, LEAP = 1.25, DOWN = 1.75;

function cat(ctx, seed, t, p) {
    const s = t - p.cues.last, { shade } = p.at(t).people;
    // Whom she looks at: the shadow, for that is the odd one; at the end her own, and then us.
    const at = s > DOWN + 1.1 ? null : s > UP ? [WINDOW + 40 + 400 * Math.max(0, s - LEAP), -120] : [shade.x, -350];
    const look = at ? [Math.max(-1, Math.min(1, (at[0] - WINDOW) / 260)), Math.max(-1, Math.min(1, (at[1] + 400) / 260))] : [0, 0], shut = (t % 3.7) < 0.14 || (s > DOWN + 1.6 && s < DOWN + 1.95);
    ctx.save();
    ctx.translate(WINDOW, SILL);
    const tail = 14 * Math.sin(t * 1.7);
    round(ctx, SITTING, seed, 3, PAPER);
    ink(ctx, [[23, -4], [48, 0], [52 + tail * 0.3, 28], [42 + tail, 48]], { width: 9, color: BLACK, seed: 4, taper: [0.02, 0.3] });
    for (const x of [-19, -1]) {
        if (shut) { ink(ctx, [[x - 5, -78], [x, -76], [x + 5, -78]], { width: 2.4, color: BLACK, seed: 2 }); continue; }
        ctx.fillStyle = BLACK;
        ctx.beginPath();
        ctx.ellipse(x + 3.4 * look[0], -78 + 2.6 * look[1], 3, at ? 4.4 : 5.4, 0, 0, 7);
        ctx.fill();
    }
    for (const w of [-1, 1]) for (const y of [-1, 1]) ink(ctx, [[-10 + w * 8, -68 + y], [-10 + w * 25, -68 + y * 4]], { width: 1.4, color: BLACK, seed: w + y });
    ctx.restore();
}

/** Her shadow sits beside her on the dark of the room, until it has seen enough. */
function catShadow(ctx, s) {
    ctx.fillStyle = RED;
    ctx.strokeStyle = RED;
    if (s < LEAP) {
        const up = smooth((s - UP) / 0.3), low = smooth((s - UP - 0.32) / 0.2);
        ctx.save();
        if (up === 0) { path(ctx, box(WINDOW - 75, -520, 150, 200)); ctx.clip(); }
        ctx.translate(WINDOW + 24 + 16 * up, SILL);
        ctx.scale(1.08 - 0.1 * up + 0.16 * low, 1.1 + 0.14 * up - 0.4 * low);
        path(ctx, SITTING);
        ctx.fill();
        ctx.restore();
        return;
    }
    // Down from the sill by an arc, and along the wall.
    const u = Math.min(1, (s - LEAP) / (DOWN - LEAP)), run = Math.max(0, s - DOWN), x = WINDOW + 40 + 130 * u + 560 * run, y = SILL + (FOOT - SILL) * u * u - 60 * Math.sin(Math.PI * u) * (1 - u) - (run ? 9 * Math.abs(Math.sin(run * 13)) : 0), stride = run ? Math.sin(run * 26) : 0.9;
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(u < 1 ? -0.5 + 1.1 * u : 0.05 * Math.sin(run * 26));
    ctx.lineCap = 'round';
    for (const [from, way] of [[-34, 1], [-26, -1], [26, 1], [34, -1]]) { ctx.lineWidth = 10; ctx.beginPath(); ctx.moveTo(from, -38); ctx.quadraticCurveTo(from + 10 * stride * way, -20, from + 27 * stride * way, -3 - 7 * Math.max(0, -stride * way)); ctx.stroke(); }
    ctx.beginPath();
    ctx.ellipse(0, -46, 46, 19, 0, 0, 7);
    ctx.ellipse(52, -64, 21, 18, 0, 0, 7);
    ctx.fill();
    for (const e of [40, 58]) { path(ctx, [[e - 8, -74], [e - 1, -97], [e + 9, -75]]); ctx.fill(); }
    ctx.lineWidth = 9;
    ctx.beginPath();
    ctx.moveTo(-42, -50);
    ctx.quadraticCurveTo(-74, -58, -82, -92 - 8 * stride);
    ctx.stroke();
    ctx.restore();
}

// ── Printing ────────────────────────────────────────────────────────────────

// Strokes, unevenly thick, which repeat; the pattern is laid on aslant.
function hatched() {
    const n = 48, c = new OffscreenCanvas(n, n), g = c.getContext('2d');
    g.fillStyle = PAPER;
    g.fillRect(0, 0, n, n);
    g.fillStyle = BLACK;
    for (let k = 0; k < 6; k++) g.fillRect(k * 8 + 2, 0, 2.2 + 1.4 * chance(k, 3), n);
    return c;
}
const inks = new WeakMap();
function inkOf(ctx) {
    let paint = inks.get(ctx);
    if (!paint) {
        const hatch = ctx.createPattern(hatched(), 'repeat');
        hatch.setTransform({ a: 0.62, b: 0.36, c: -0.36, d: 0.62, e: 0, f: 0 });
        // Three things to print with: paper, black, and strokes.
        inks.set(ctx, paint = (colour) => (colour === '#808080' ? hatch : [BLACK, '#8e3b3f'].includes(colour) ? BLACK : PAPER));
    }
    return paint;
}

function flat(ctx, person, pose, where) {
    for (const { outline } of person.figure.shapes({ ...pose, face: {} }, where)) if (outline && outline.length > 2) { path(ctx, outline); ctx.fill(); }
}

export function draw(ctx, { t, width: w, height: h, params: { start = 0, eye = [0, -290, 1.3], near = 1, stand = [0, 0] } }) {
    const p = play(), T = start + t, { ada, shade } = p.at(T).people, seed = 1 + Math.floor(T * 8) % 97;
    ctx.fillStyle = PAPER;
    ctx.fillRect(0, 0, w, h);
    ctx.save();
    toLayer(ctx, { width: w, height: h }, { x: eye[0], y: eye[1], zoom: eye[2] });
    streets[Math.floor(T * 4) % 2](ctx);
    // The colour is printed a little out of register.
    const red = (paint) => { ctx.save(); ctx.translate(3, 2); paint(); ctx.restore(); };
    red(() => catShadow(ctx, T - p.cues.last));
    cat(ctx, 3 + Math.floor(T * 4) % 2 * 14, T, p);
    red(() => {
        ctx.fillStyle = RED;
        // It hangs on her feet only while it is where it belongs.
        const tied = 1 - smooth((Math.abs(shade.x - ada.x - BESIDE) - 25) / 60), off = Math.max(0, -Math.max(ada.pose.limbs.shoeL[0][1], ada.pose.limbs.shoeR[0][1]) - 14);
        if (near === 1 && tied > 0.02 && off < 4) { ctx.save(); ctx.globalAlpha = tied; path(ctx, [[ada.x - 30, 6], [ada.x + 34, 6], [shade.x + 42, FOOT + 3], [shade.x - 38, FOOT + 3]]); ctx.fill(); ctx.restore(); }
        flat(ctx, p.people.shade, shade.pose, { x: shade.x, y: FOOT, scale: 1.14, seed, tilt: 0.12 });
    });
    if (near !== 1) { ctx.translate(...stand); ctx.scale(near, near); ctx.translate(-ada.x, 0); }
    drawPlay(ctx, p, T, { paint: inkOf(ctx), only: ['ada'], shade: 'rgba(0,0,0,0)', wander: 1.5 });
    ctx.restore();
    paperOver(ctx, w, h, { strong: 0.3, size: w / 1920 });
}
