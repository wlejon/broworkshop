// brush.js — what is in the hand, and what is on it: brushes as bundles of hairs,
// and media by how they lie, move and dry.
//
//   page.draw([[100, 200, 0.4], [300, 180, 0.9], [500, 240, 0.2]],        // [x, y, pressure, speed, tilt x, tilt y]
//             { ultramarine: 0.4, white: 0.8 }, { brush: 'flat', medium: 'oil', size: 28 });
//
// A brush: { hairs: how many, shape: how they stand, deep: the bundle's depth over its width,
//   hair: a hair's radius over the brush's half width, point: 0 to 1 how much it narrows as it is
//   eased off, follow: whether it trails round behind the hand (a round) or is held (a flat),
//   uneven: how much more some hairs carry than others, side: how much wider it is laid over, tilted,
//   skip: 0 to 1 how far it is that a brush running dry goes in streaks, a hair up here and down there,
//   and not only over the grain. `wolf` is a stiff ink brush: a fine point, and streaks,
//   face: 1 for a stick of powder, which has a hard face and no hairs (powder.bk): `stick` its end, `edge` its long side laid flat, `size` px long:
//   broad across itself and thin along, the way `turn` holds it }
// A medium is as bristle.bk has it; MEDIA below says of each what it does.
// Any of either's numbers may be given beside the name: { brush: 'round', point: 1, medium: 'oil', ridge: 0 }.
import { chance } from '/lib/draw/line.js';

// Each gives a hair's place [across, along] in -1 to 1.
const SHAPES = {
    /** Hairs in a disc, evenly. */
    disc: (i, n) => { const r = Math.sqrt((i + 0.5) / n), a = i * 2.39996; return [r * Math.cos(a), r * Math.sin(a)]; },
    /** A round bundle, as many hairs at its sides as in its middle: a stroke is as full at its edge. */
    full: (i, n, s) => { const u = (i + 0.2 + 0.6 * chance(i, s, 3)) / n * 2 - 1; return [u, (chance(i, s, 4) * 2 - 1) * Math.sqrt(Math.max(0, 1 - u * u))]; },
    /** Hairs in a row some deep. */
    row: (i, n, s) => { const deep = 3, wide = Math.ceil(n / deep), k = i % wide; return [(k + 0.5) / wide * 2 - 1 + (chance(i, s, 3) - 0.5) * 1.4 / wide, (Math.floor(i / wide) + 0.5) / deep * 2 - 1]; },
    /** A row with rounded corners. */
    tongue: (i, n, s) => { const [u, v] = SHAPES.row(i, n, s); return [u, v * 0.6 - (1 - Math.sqrt(Math.max(0, 1 - u * u * 0.9))) * 1.2]; },
    /** Tufts with gaps between. */
    fan: (i, n, s) => { const tufts = 9, k = i % tufts, a = ((k + 0.5) / tufts * 2 - 1) * 0.95; return [a + (chance(i, s) - 0.5) * 0.09, (chance(i, s, 2) - 0.5) - a * a * 0.8]; },
    /** One hard straight edge. */
    edge: (i, n) => [(i + 0.5) / n * 2 - 1, 0],
    /** Crumbs over a face. */
    crumbs: (i, n, s) => [chance(i, s, 1) * 2 - 1, chance(i, s, 2) * 2 - 1],
};

export const BRUSHES = {
    round:    { hairs: 56, shape: 'disc', deep: 1, hair: 0.17, point: 0.8, follow: true, uneven: 0.35, side: 0.3 },
    wolf:     { hairs: 96, shape: 'full', deep: 0.8, hair: 0.075, point: 0.88, follow: true, uneven: 0.9, side: 0.9, skip: 0.85 },
    mop:      { hairs: 72, shape: 'disc', deep: 1, hair: 0.2, point: 0.5, follow: true, uneven: 0.2, side: 0.4 },
    rigger:   { hairs: 14, shape: 'disc', deep: 1, hair: 0.42, point: 0.9, follow: true, uneven: 0.1, side: 0 },
    flat:     { hairs: 66, shape: 'row', deep: 0.18, hair: 0.075, point: 0.1, follow: false, uneven: 0.5, side: 0.1 },
    filbert:  { hairs: 66, shape: 'tongue', deep: 0.3, hair: 0.08, point: 0.35, follow: false, uneven: 0.45, side: 0.2 },
    fan:      { hairs: 54, shape: 'fan', deep: 0.35, hair: 0.045, point: 0.1, follow: false, uneven: 0.6, side: 0 },
    bristle:  { hairs: 48, shape: 'row', deep: 0.22, hair: 0.06, point: 0.1, follow: false, uneven: 0.8, side: 0.1 },
    knife:    { hairs: 60, shape: 'edge', deep: 0.05, hair: 0.05, point: 0, follow: false, uneven: 0.25, side: 0 },
    lead:     { hairs: 7, shape: 'disc', deep: 1, hair: 0.55, point: 0.45, follow: true, uneven: 0.2, side: 3 },
    nib:      { hairs: 7, shape: 'disc', deep: 1, hair: 0.6, point: 0.85, follow: true, uneven: 0, side: 0 },
    chisel:   { hairs: 24, shape: 'edge', deep: 0.3, hair: 0.12, point: 0, follow: false, uneven: 0, side: 0 },
    stick:    { hairs: 60, shape: 'crumbs', deep: 0.6, hair: 0.16, point: 0.2, follow: false, uneven: 0.7, side: 0.6, face: 1 },
    edge:     { hairs: 60, shape: 'crumbs', deep: 0.14, hair: 0.16, point: 0, follow: false, uneven: 0.7, side: 0, face: 1 },
    stump:    { hairs: 40, shape: 'disc', deep: 1, hair: 0.24, point: 0.4, follow: true, uneven: 0.1, side: 0.5 },
    finger:   { hairs: 48, shape: 'disc', deep: 1.2, hair: 0.24, point: 0.3, follow: true, uneven: 0.15, side: 0.2 },
};

// wet: goes into the wash. lay: how much it gives; pick: how much it takes up; moves: how far what it
// lays can be moved after (oil all of it, ink none); gloss; tooth: only the grain's peaks take it; thirst: the
// same as it runs dry; fill: the thickest film (0 no end); ridge; reach: how far a load goes (px, of a 20 px
// brush); thick: of a unit of paint; dirties: how soon the brush takes the colour it goes through (px);
// rub: how gradually it gives over the grain as it is pressed (a brush hardly, 0.16; a lead 0.5);
// powder: with a brush that has a face it goes on as powder; packs: how much of the tooth a firm pass fills; hides: how much of
// what is under it is not seen where it lies; grit: how coarse the stick is (px);
// over: how well it covers paint that is still open (0 only mixes into it, 3 nearly hides it in one stroke).
export const MEDIA = {
    watercolour: { wet: true, brush: 'round', size: 24, lay: 1, depth: 0.5, tooth: 0, thirst: 0.95, reach: 1100, soft: 1.5 },
    ink:         { wet: true, brush: 'round', size: 14, lay: 1.5, depth: 0.4, tooth: 0, thirst: 1.7, reach: 1500, soft: 1.2 },
    gouache:     { brush: 'round', size: 22, lay: 1.3, pick: 0.12, moves: 0.35, gloss: 0.02, tooth: 0.08, thirst: 0.9, fill: 0.8, ridge: 0.4, reach: 650, thick: 0.35, dirties: 320, over: 3.5, soft: 1 },
    oil:         { brush: 'filbert', size: 26, lay: 1.1, pick: 0.3, moves: 1, gloss: 0.5, tooth: 0.08, thirst: 0.85, fill: 2.4, ridge: 0.9, reach: 800, thick: 1, dirties: 240, over: 2.4, soft: 0.8 },
    impasto:     { brush: 'bristle', size: 26, lay: 1.3, pick: 0.2, moves: 1, gloss: 0.6, tooth: 0.05, thirst: 0.6, fill: 4.5, ridge: 1, reach: 420, thick: 1.6, dirties: 320, over: 3, soft: 0.6 },
    knife:       { brush: 'knife', size: 40, lay: 1.4, pick: 0.45, moves: 1, gloss: 0.7, tooth: 0.3, thirst: 0.7, fill: 4, ridge: 0.15, reach: 380, thick: 1.5, dirties: 180, over: 2.6, soft: 0.4 },
    pencil:      { brush: 'lead', size: 2.2, lay: 0.13, rub: 0.62, grade: 0, pick: 0, moves: 0.3, gloss: 0.12, tooth: 1, thirst: 0, fill: 0.05, ridge: 0, reach: 1e5, thick: 0.05, dirties: 1e5, soft: 0.8 },
    charcoal:    { brush: 'stick', powder: true, packs: 0.1, hides: 0.72, grit: 1.8, size: 16, lay: 0.35, pick: 0.03, moves: 0.92, gloss: 0, tooth: 0.9, thirst: 0, fill: 0.07, ridge: 0, reach: 1e5, thick: 0.05, dirties: 900, over: 0.5, soft: 1 },
    pastel:      { brush: 'stick', powder: true, packs: 0.26, hides: 0.95, grit: 2.4, size: 18, lay: 0.6, pick: 0.06, moves: 0.6, gloss: 0, tooth: 0.75, thirst: 0, fill: 0.3, ridge: 0.2, reach: 6e4, thick: 0.18, dirties: 700, over: 2.6, soft: 0.9 },
    pen:         { brush: 'nib', size: 2.4, lay: 1.2, pick: 0, moves: 0, gloss: 0.02, tooth: 0.06, thirst: 0.3, fill: 0, ridge: 0, reach: 1e4, thick: 0, dirties: 1e5, over: 3, soft: 0.8 },
    marker:      { brush: 'chisel', size: 18, lay: 0.22, pick: 0, moves: 0, gloss: 0, tooth: 0.03, thirst: 0.5, fill: 0, ridge: 0, reach: 5000, thick: 0, dirties: 1e5, soft: 1.2 },
    // Nothing on them: what they do is to what is there.
    smudge:      { empty: true, brush: 'stump', size: 20, lay: 0.35, pick: 0.6, moves: 0.85, gloss: 0, tooth: 0, thirst: 0, fill: 0, ridge: 0, reach: 90, thick: 0.05, dirties: 14, soft: 3 },
    blend:       { empty: true, brush: 'mop', size: 30, lay: 0.1, pick: 0.6, moves: 1, gloss: 0.4, tooth: 0, thirst: 0, fill: 0, ridge: 0.3, reach: 400, thick: 1, dirties: 22, soft: 3 },
    eraser:      { empty: true, clean: true, brush: 'stump', size: 16, lay: 0, pick: 2.4, moves: 0, gloss: 0, tooth: 0.1, thirst: 0, fill: 0, ridge: 0, reach: 1e5, thick: 0, dirties: 1e5, soft: 2 },
    scrape:      { empty: true, clean: true, brush: 'knife', size: 30, lay: 0, pick: 1.5, moves: 0, gloss: 0, tooth: 0.25, thirst: 0, fill: 0, ridge: 0, reach: 1e5, thick: 0, dirties: 1e5, soft: 0.5 },
};

export const MOST_HAIRS = 96;
const known = (list, name, what) => { if (!list[name]) throw new TypeError(`no ${what} '${name}'; there are ${Object.keys(list).join(', ')}`); return list[name]; };

/** What `o` asks for, whole: the medium's own brush and size unless it says, and any number of either changed by it. */
export function outfit(o = {}) {
    const medium = o.medium ?? 'oil', m = { ...known(MEDIA, medium, 'medium') }, brush = o.brush ?? m.brush, b = { ...known(BRUSHES, brush, 'brush') };
    for (const [list, own] of [[m, MEDIA.oil], [b, BRUSHES.round]]) for (const k of Object.keys(own)) if (o[k] !== undefined && k !== 'brush' && k !== 'size') list[k] = o[k];
    if (o.depth !== undefined) m.depth = o.depth;
    for (const k of ['rub', 'packs', 'hides', 'grit']) if (o[k] !== undefined) m[k] = o[k];
    // A pencil's grade, -1 hard and grey to 1 soft and black: how much comes off, how much the paper holds of it, how blunt it goes.
    const grade = m.grade === undefined ? 0 : o.grade ?? m.grade;
    if (grade) { m.lay *= 2.4 ** grade; m.fill *= 2 ** grade; m.size *= 1.3 ** grade; }
    known(SHAPES, b.shape, 'shape of bundle');
    b.hairs = Math.min(MOST_HAIRS, Math.max(1, Math.round(b.hairs)));
    return { medium, brush, m, b, size: o.size ?? m.size };
}

/** The hairs of a brush, a vec4 each: across, along, how reluctant (0 the middle's, 1 the last to touch), how thick. */
export function hairsOf(b, seed = 1) {
    const out = new Float32Array(MOST_HAIRS * 4);
    for (let i = 0; i < b.hairs; i++) {
        const [u, v] = SHAPES[b.shape](i, b.hairs, seed), far = b.follow ? Math.hypot(u, v) : Math.abs(u) ** 6;
        const reluctant = b.shape === 'edge' ? 0.05 * chance(i, seed, 7) : Math.min(1, 0.55 * far * b.point + 0.4 * chance(i, seed, 7) * (0.3 + b.uneven));
        out.set([u, v, reluctant, b.shape === 'edge' ? 1 : 0.7 + 0.6 * chance(i, seed, 11)], i * 4);
    }
    return out;
}

/**
 * How the paint sits on the hairs, eight pigments each: `one` all over, and over to `two` on the other
 * side of a brush dipped twice. Some hairs carry more than others.
 */
export function loadOf(b, hairs, one, two, much, seed = 1) {
    const a = new Float32Array(MOST_HAIRS * 4), c = new Float32Array(MOST_HAIRS * 4), left = new Float32Array(MOST_HAIRS);
    for (let i = 0; i < b.hairs; i++) {
        const own = 1 + b.uneven * (chance(i, seed, 21) - 0.5) * 1.3, across = two ? Math.min(1, Math.max(0, 0.5 + hairs[i * 4] * 1.4)) : 0;
        for (let e = 0; e < 8; e++) (e < 4 ? a : c)[i * 4 + e % 4] = (one[e] + ((two ? two[e] : 0) - one[e]) * across) * own * Math.min(1, 0.35 + 0.65 * much);
        left[i] = much * (1 - b.uneven * 0.5 * chance(i, seed, 23));
    }
    return { a, b: c, left };
}

/**
 * The hand's line cut into pieces as the kernels take them, as it comes: `add(points)`
 * gives the pieces that are sure, `end()` the last. Points are the page's px, [x, y, pressure,
 * speed, tilt x, tilt y]; speed 1 is an easy pace, tilt in degrees.
 */
export function cutter({ b, size }, { turn = null, scale = 1, corner = [0, 0] } = {}) {
    let last = null, held = null, any = false, angle = turn, far = 0;
    const end = (p) => {
        const [x, y, press = 0.6, speed = 1, tx = 0, ty = 0] = p, laid = Math.min(1, Math.hypot(tx, ty) / 60), hard = Math.min(1.2, Math.max(0, press));
        const r = Math.max(0.35, size / 2 * scale * (1 + (0.22 + 1.1 * hard - 1) * b.point) * (1 + b.side * laid));
        return { x: (x - corner[0]) * scale, y: (y - corner[1]) * scale, r, turn: angle ?? 0, press: hard, runs: Math.min(1, Math.max(0.3, 1.28 - 0.3 * speed)), lean: [tx, ty].map((t) => Math.sin(t * Math.PI / 180) * size * 0.4 * scale) };
    };
    const ROUND = 9, half = (a, b) => Math.max(-0.7, Math.min(0.7, Math.atan2(Math.sin(b - a), Math.cos(b - a)) / 2));   // (ROUND: as bristle.bk has it, over its limit)
    const piece = (p, q, before, after) => {
        const long = Math.hypot(q.x - p.x, q.y - p.y), from = far;
        far += long;
        return [p.x, p.y, p.r, p.turn, q.x, q.y, q.r, q.turn, p.press, q.press, (p.lean[0] + q.lean[0]) / 2, (p.lean[1] + q.lean[1]) / 2, p.runs, q.runs, before, after, from, long, 0, 0];
    };
    const put = (p) => {
        const q = end(p);
        if (last) {
            const dx = q.x - last.x, dy = q.y - last.y, gone = Math.hypot(dx, dy);
            if (gone < 0.05) return [];
            // Across the way it goes, or the nearest it comes to that by turning over.
            const want = Math.atan2(dy, dx) - Math.PI / 2;
            if (angle === null || (b.follow && !any)) { angle = want; last.turn = want; }
            else if (b.follow) {
                let off = (want - angle) % Math.PI;
                if (off > Math.PI / 2) off -= Math.PI; else if (off < -Math.PI / 2) off += Math.PI;
                angle += off * Math.min(1, gone / Math.max(size * scale * 0.5, 1));
            }
            q.turn = angle;
            const way = Math.atan2(dy, dx), turned = held ? half(held.way, way) : ROUND, out = held ? [piece(held.p, held.q, held.before, turned)] : [];
            held = { p: last, q, way, before: turned };
            any = true;
            last = q;
            return out;
        }
        last = q;
        return [];
    };
    return {
        add: (points) => points.flatMap(put),
        end() {
            if (held) { const out = [piece(held.p, held.q, held.before, ROUND)]; held = null; return out; }
            if (!last || any) return [];
            // A touch and no more: the brush set down.
            angle ??= 0; last.turn = angle;
            return [piece(last, { ...last, x: last.x + 0.02 }, ROUND, ROUND)];
        },
    };
}

/** The numbers bristle.bk calls Kind. `scale` is the picture's px to the page's. */
export function kindOf({ m, b, size }, scale) {
    const far = scale * Math.sqrt(size / 20), hair = Math.max(0.6, b.hair * size / 2 * scale);
    return Float32Array.of(
        b.hairs, b.deep, hair, Math.max(0.4, Math.min(m.soft * scale, hair), (b.skip ?? 0) * hair * 0.8),
        m.tooth, m.thirst, b.skip ?? 0, 1.4 / (b.hairs * hair),
        m.lay, m.pick ?? 0, m.moves ?? 0, m.gloss ?? 0,
        m.fill ?? 0, m.ridge ?? 0, m.reach * far, m.thick ?? 0,
        (m.dirties ?? 1e5) * scale, m.clean ? 1 : 0, m.depth ?? 0, m.over ?? 0,
        m.rub ?? 0.16, 0, 0, 0);
}
