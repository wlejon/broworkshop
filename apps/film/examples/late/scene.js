// scene.js — "Late": a woman in ink, and her shadow, the one thing with a colour, which does as she does, only later.
// Both are played by lib/film/animate after the script below; the shadow is the same figure as a flat shape on the wall.
//
// params: `start`, the second of the play at which the clip begins; `eye`, [x, y, zoom], keyed.

import { createPlay, drawPlay, makePerson, painted, paperOver, smooth, toLayer } from '/lib/film/animate/index.js';
import { chance, handLine, ink } from '/lib/draw/line.js';

export const PAPER = '#f5efe0', BLACK = '#231d22', RED = '#e4472f';
/** How far beside her the shadow belongs, and how high the foot of the wall is. */
const BESIDE = 110, FOOT = -66;

export const SCRIPT = `
    (0.6)
    ADA comes in from the left to the post. While SHADE walks to the wall.
    [on] SHADE walks to the corner. (0.3) SHADE looks at Ada. (0.2) SHADE hurries to the wall. SHADE turns to us.
    [seen] ADA turns to Shade. (0.4) ADA is doubtful. (0.5)
    ADA waves. (0.2) SHADE waves. (0.4)
    ADA turns left. (0.2)
    [dance] SHADE jumps. SHADE cheers. SHADE puts their hands on their hips. SHADE hops. (0.2)
    [caught] ADA turns to Shade. (0.5)
    ADA points at Shade. (0.3) SHADE points at Ada. (0.5)
    ADA jumps. SHADE jumps.
    ADA laughs. While SHADE laughs.
    [both] ADA jumps. While SHADE jumps. ADA cheers. While SHADE cheers. ADA waves. While SHADE waves. (0.3)
    [gone] ADA runs off to the right.
    [alone] SHADE looks at us. (0.4) SHADE bows. SHADE gasps. SHADE runs off to the right.
    (1.2)
`;

const who = () => makePerson({ skin: PAPER, hair: { kind: 'bun', colour: BLACK }, top: { kind: 'dress', colour: '#808080' }, legs: { colour: PAPER }, shoes: BLACK, lashes: true, eyes: BLACK, body: { leg: 178, torso: 132, thick: 0.94 } });

let made = null;
export const play = () => (made ||= createPlay({
    script: SCRIPT, edges: [-1060, 1060],
    // It begins as far beside her as it ends, so that they come in step.
    cast: { ada: { she: true, person: who() }, shade: { x: -1060 + BESIDE, person: who() } },
    places: { post: { x: -120 }, wall: { x: -120 + BESIDE }, corner: { x: 330 } },
}));

// ── The street, in lines ────────────────────────────────────────────────────

const box = (x, y, w, h) => [[x, y], [x + w, y], [x + w, y + h], [x, y + h]];

function street(ctx, seed) {
    const round = (points, width = 4, fill = null) => { if (fill) { ctx.fillStyle = fill; ctx.beginPath(); points.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y))); ctx.fill(); } handLine(ctx, points, { closed: true, width, color: BLACK, seed: seed + points[0][0], wander: 1.4 }); };
    const line = (a, b, width = 3) => ink(ctx, [a, b], { width, color: BLACK, seed: seed + a[0] + a[1], wander: 2, taper: 0.06 });
    line([-1100, FOOT], [1100, FOOT], 5);
    line([-1100, 74], [1100, 74], 6);
    line([-1100, 92], [1100, 92], 3);
    for (let x = -1080; x < 1100; x += 190) line([x, 78], [x - 14, 90], 3);
    // Bricks, where the plaster has come off.
    for (const [x, y, n] of [[-560, -560, 5], [210, -640, 4], [560, -250, 5], [-250, -190, 2]]) for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) if (chance(x, i, j) > 0.35) round(box(x + i * 48 + (j % 2) * 24, y + j * 24, 43, 19), 2.4);
    // A window with its shutters, and the cat who sees all of it.
    round(box(388, -520, 150, 200), 5, BLACK);
    for (const x of [318, 542]) { round(box(x, -524, 66, 208), 4, PAPER); for (let y = -506; y < -330; y += 17) line([x + 9, y], [x + 57, y], 2.4); }
    round(box(372, -318, 182, 18), 4, PAPER);
    round([[430, -320], [424, -372], [434, -398], [430, -424], [444, -410], [462, -410], [476, -424], [473, -396], [488, -360], [488, -320]], 3, PAPER);
    for (const x of [444, 462]) { ctx.fillStyle = BLACK; ctx.beginPath(); ctx.ellipse(x, -398, 2.6, 4.6, 0, 0, 7); ctx.fill(); }
    ink(ctx, [[486, -324], [512, -318], [516, -290], [506, -272]], { width: 9, color: BLACK, seed: 4, taper: [0.02, 0.3] });
    // The lamp at the left: it is why there is a shadow, and which way it falls.
    round(box(-476, -640, 14, 640), 4, BLACK);
    round([[-500, -650], [-438, -650], [-428, -724], [-510, -724]], 5, PAPER);
    round([[-518, -724], [-469, -764], [-420, -724]], 5, BLACK);
    for (let i = 0; i < 7; i++) { const a = -0.5 + i * 0.36; line([-469 + 74 * Math.cos(a), -686 + 74 * Math.sin(a)], [-469 + 104 * Math.cos(a), -686 + 104 * Math.sin(a)], 3); }
    line([-820, -800], [-820, FOOT], 5);
    line([-796, -800], [-796, FOOT], 3);
}
// Drawn twice over, so that the lines live.
const streets = [3, 17].map((seed) => painted([-1100, -800, 2200, 1000], (ctx) => street(ctx, seed), 1.6));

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
    ctx.beginPath();
    for (const { outline } of person.figure.shapes({ ...pose, face: {} }, where)) if (outline && outline.length > 2) { outline.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y))); ctx.closePath(); ctx.fill(); ctx.beginPath(); }
}

export function draw(ctx, { t, width: w, height: h, params: { start = 0, eye = [0, -290, 1.3] } }) {
    const p = play(), T = start + t, { ada, shade } = p.at(T).people, seed = 1 + Math.floor(T * 8) % 97;
    ctx.fillStyle = PAPER;
    ctx.fillRect(0, 0, w, h);
    ctx.save();
    toLayer(ctx, { width: w, height: h }, { x: eye[0], y: eye[1], zoom: eye[2] });
    streets[Math.floor(T * 4) % 2](ctx);
    // The colour is printed a little out of register.
    ctx.save();
    ctx.globalCompositeOperation = 'multiply';
    ctx.translate(3, 2);
    ctx.fillStyle = RED;
    // It hangs on her feet only while it is where it belongs.
    const tied = 1 - smooth((Math.abs(shade.x - ada.x - BESIDE) - 25) / 60), off = Math.max(0, -Math.max(ada.pose.limbs.shoeL[0][1], ada.pose.limbs.shoeR[0][1]) - 14);
    if (tied > 0.02 && off < 4) { ctx.save(); ctx.globalAlpha = tied; ctx.beginPath(); ctx.moveTo(ada.x - 30, 6); ctx.lineTo(ada.x + 34, 6); ctx.lineTo(shade.x + 42, FOOT + 3); ctx.lineTo(shade.x - 38, FOOT + 3); ctx.fill(); ctx.restore(); }
    ctx.globalCompositeOperation = 'source-over';
    ctx.globalAlpha = 1;
    flat(ctx, p.people.shade, shade.pose, { x: shade.x, y: FOOT, scale: 1.14, seed, tilt: 0.12 });
    ctx.restore();
    drawPlay(ctx, p, T, { paint: inkOf(ctx), only: ['ada'], shade: 'rgba(0,0,0,0)', wander: 1.5 });
    ctx.restore();
    paperOver(ctx, w, h, { strong: 0.3, size: w / 1920 });
}
