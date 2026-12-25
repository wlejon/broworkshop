// lib/tailor/skirts.js — skirts: straight, A-line, a circle or a part of one, gathered; and the
// waistband, a strip round the waist that trousers have too. y = 0 is the waist.

import { arc, cm, curve, lengthOf } from './curve.js';
import { easeOf, leastEase } from './measures.js';

export const PI = Math.PI;
/** Round the trunk: a front from the middle of the front to the side, a back from the middle of the back. `high`: the world's height of y = 0. */
export const round = (side, wide, high, gap = 2) => ([x, y], f) => { const q = Math.min(1.15, x / wide) * PI / 2; return f.round(high(f) + y, side === 'front' ? q : PI - q, gap); };

/**
 * Cloth wider than the way round, in even folds: how far out it lies at an angle, `need` its width all round and `r`
 * the mean radius. The folds are symmetrical about the front, the sides and the back.
 */
export const folded = (angle, need, r, n = 12) => { const k = need / (2 * PI * r); return k > 1 ? r / n * Math.sqrt(2 * (k * k - 1)) * Math.cos(n * angle) : 0; };
/** A place for a skirt that is gathered at the waist: `wide` a quarter of its width. */
export const gathered = (side, wide) => ([x, y], f) => { const q = x / wide * PI / 2, a = side === 'front' ? q : PI - q, r = f.body.waist / (2 * PI) + 3, s = Math.min(1, -y / 12); return f.round(f.y.waist + y, a, 3 - y * 0.12 + s * (1 + folded(a, 4 * wide, r - y * 0.12))); };

/**
 * The waistband from the middle of the front round to the opening in the middle of the back (or the other
 * way round with `from` 'back'), folded along its top. `edges`: [piece.edge at its start, piece.edge at its end].
 */
export function waistband(p, first, last, { width = 3.5, lap = 3, from = 'front', closing = 'a button of 18 mm' } = {}) {
    const la = p.ref(first), lb = p.ref(last), a = la.of.sewn(la.edge), b = lb.of.sewn(lb.edge), end = a + b;
    const band = p.piece('waistband', { cuts: { main: 1, interfacing: 1 }, grain: 90, layer: 1, stiff: true, clip: { right: end, top: width }, place: ([x, y], f) => f.round(f.y.waist + y, from === 'front' ? x / end * PI : PI - x / end * PI, 2.5), match: [0, 0] });
    band.from(0, 0).to('join first', [a, 0]).to('join last', [end, 0]).to('lap', [end + lap, 0]).to('end', [end + lap, 2 * width]).to('inside', [0, 2 * width]).to('fold', [0, 0], { fold: true }).close();
    band.mark('fold along here', [[0, width], [end + lap, width]]);
    p.seam('waistband, first half', first, 'waistband.join first').seam('waistband, second half', last, 'waistband.join last');
    p.needs(1, closing);
    p.girth('waist', 2 * end, { least: leastEase('waist', p.fabric, p.body) });
    return band;
}

const SHAPES = ['straight', 'a-line', 'circle', 'half circle', 'gathered'];

export function skirt(p, b, o) {
    if (!SHAPES.includes(o.shape)) throw new RangeError(`tailor: a skirt is ${SHAPES.join(', ')}, not '${o.shape}'`);
    const L = o.length, W = b.waist + easeOf('waist', p.fit, p.fabric, b), high = (f) => f.y.waist, hem = o.hem, zip = o.zip;
    if (!(L > 10)) throw new RangeError(`tailor: a skirt of ${cm(L)} cm is too short to draw`);
    const lay = (name, side, more = {}) => p.piece(name, { cuts: { main: side === 'front' ? 1 : 2 }, match: [0, -L], ...more });
    if (o.shape === 'circle' || o.shape === 'half circle') {
        // A quarter of the skirt: a piece of a ring whose inner edge is a quarter of the waist.
        const share = o.shape === 'circle' ? 1 : 0.5, turn = 90 * share, r = W / (2 * PI * share), at = [0, r];
        for (const side of ['front', 'back']) {
            // It begins as a cone in even folds, as wide everywhere as its cloth is.
            const q = lay(side, side, { place: ([x, y], f) => { const v = [x, r - y], q_ = Math.atan2(v[0], v[1]) / (turn * PI / 180) * PI / 2, a = side === 'front' ? q_ : PI - q_, down = Math.hypot(...v) - r, slope = share * 0.5, R = W / (2 * PI), p_ = f.round(f.y.waist, a, 1.5 + down * slope + folded(a, 2 * PI * (R + share * down), R + down * slope, share === 1 ? 12 : 8)); return [p_[0], f.y.waist - down * Math.sqrt(1 - slope * slope), p_[2]]; } });
            const inner = arc(at, r, -90, -90 + turn, 60), outer = arc(at, r + L, -90 + turn, -90, 90);
            q.from(...outer[outer.length - 1]);
            // Drafted from the middle of the hem round: hem, side, waist, middle.
            q.to('hem', outer.slice().reverse(), { hem: Math.min(hem, 1.5) }).to('side', [outer[0], inner[inner.length - 1]]).to('waist', inner.slice().reverse()).to('middle', [inner[0], outer[outer.length - 1]], side === 'front' ? { fold: true } : { centre: true, allow: 2 }).close();
        }
        p.notes.push('Let the skirt hang for a day before the hem is sewn: on the bias the cloth gets longer. Then measure the same height from the floor all round and cut it even.');
    } else if (o.shape === 'gathered') {
        const full = o.fullness, w = W * full / 4;
        if (full < 1.2 || full > 4) throw new RangeError(`tailor: a gathered skirt takes 1.2 to 4 times the waist, not ${full}`);
        for (const side of ['front', 'back']) {
            const q = lay(side, side, { place: gathered(side, w) });
            q.from(0, -L).to('hem', [w, -L], { hem }).to('side', [w, 0]).to('waist', [0, 0]).to('middle', [0, -L], side === 'front' ? { fold: true } : { centre: true, allow: 2 }).close();
        }
    } else {
        if (L < b.hipDepth + 5) throw new RangeError(`tailor: a skirt of this shape goes over the hip and is ${cm(b.hipDepth + 5)} cm long at the least, not ${cm(L)}`);
        const H = (b.hip + easeOf('hip', p.fit, p.fabric, b)) / 4, D = b.hipDepth, w = W / 4, all = H - w, flare = o.shape === 'a-line' ? o.flare : 0;
        // What the waist is smaller than the hip goes into the side and into darts, more of them behind.
        const plain = all < 2.6, drop = plain ? all : Math.min(3.2, all * 0.45), shift = plain ? 0 : 0.5, up = 1;
        const sideAt = H - drop;
        for (const side of ['front', 'back']) {
            const dip = side === 'front' ? -0.5 : -1, dart = plain ? 0 : all - drop + (side === 'front' ? -shift : shift);
            const q = lay(side, side, { place: round(side, H + flare, high) });
            // The side seam is one line for both: a curve over the hip, then straight down.
            const down = [flare, -(L - D)], hip = [H, -D], curved = curve(hip, [0, 1], [sideAt, up], [-drop * 0.9, D], 0.4), side_ = lengthOf(curved), foot = L + up - side_;
            const s = Math.hypot(...down), end = [H + down[0] / s * foot, -D + down[1] / s * foot];
            const low = curve([0, -L + (side === 'front' ? -0.5 : -1) + 0.5], [1, 0], end, flare ? [-down[1], down[0]] : [1, 0], 0.34);
            q.from(...low[0]).to('hem', low, { hem }).to('side', [end, ...curve(end, [-down[0], -down[1]], hip, [-flare * 0.4, L - D], 0.33).slice(1), ...curved.slice(1)]);
            q.to('waist', curve([sideAt, up], [-D, -drop * 0.9], [0, dip], [-1, 0], 0.3)).to('middle', [0, low[0][1]], side === 'front' ? { fold: true } : { centre: true, allow: 2 }).close();
            const line = q.sewn('waist'), n = dart > 3.8 ? 2 : 1, long = side === 'front' ? D * 0.45 : D * 0.65;
            if (dart > 0.6) for (let i = 0; i < n; i++) q.take('waist', { at: line * (n === 1 ? 0.5 : 0.34 + 0.32 * i), width: dart / n, depth: long - (n > 1 && i === 0 ? 1.5 : 0) });
        }
        p.girth('hip', 4 * H, { least: leastEase('hip', p.fabric, b) });
        if (o.shape === 'straight' && L > b.outseam - b.kneeHeight - 8) p.notes.push(`A straight skirt of ${cm(L)} cm needs a slit to walk in: leave the lowest ${cm(Math.max(12, L - (b.outseam - b.kneeHeight) + 20))} cm of the back seam open.`);
        // A step is some 70 cm round both knees for a grown body.
        const round_ = 4 * p.get('front').widthAt(-Math.min(L - 1, b.outseam - b.kneeHeight)), step = 0.6 * b.height;
        if (o.shape === 'a-line' && L >= b.outseam - b.kneeHeight - 8 && round_ < step) p.faults.push(`At the knee the skirt is ${cm(round_)} cm round, and a step takes some ${cm(step)} cm: give it more flare or a slit`);
    }
    const drawn = o.shape === 'gathered';
    p.seam('side seam', 'front.side', 'back.side', { notches: [0.25, 0.75] }).seam('back seam', 'back.middle', 'back.middle', { mirror: true, notches: [], open: zip });
    p.needs(1, `invisible zip of ${zip} cm`);
    if (drawn) {
        // Gathered, the band is as long as the waist, not as the cloth.
        const width = 3.5, lap = 3, end = W / 2;
        const band = p.piece('waistband', { cuts: { main: 1, interfacing: 1 }, grain: 90, layer: 1, stiff: true, clip: { right: end, top: width }, place: ([x, y], f) => f.round(f.y.waist + y, x / end * PI, 2.5) });
        band.from(0, 0).to('join first', [end / 2, 0]).to('join last', [end, 0]).to('lap', [end + lap, 0]).to('end', [end + lap, 2 * width]).to('inside', [0, 2 * width]).to('fold', [0, 0], { fold: true }).close().mark('fold along here', [[0, width], [end + lap, width]]);
        p.seam('waistband, first half', 'waistband.join first', '-front.waist', { gather: true }).seam('waistband, second half', 'waistband.join last', 'back.waist', { gather: true });
        p.girth('waist', 2 * end, { least: leastEase('waist', p.fabric, b) }).needs(1, 'a button of 18 mm');
    } else waistband(p, '-front.waist', 'back.waist');
    p.clasp('waistband.right');
    // The zip lets it over the hips, or over the head.
    p.opening('the waist with its zip open', 2 * lengthOf(p.get('waistband').edge('join first').line) + 2 * lengthOf(p.get('waistband').edge('join last').line) + 2 * zip, 'hip', 'a longer zip');
    if (o.pockets) pocket(p, 'front', { at: [0.62 * p.get('front').widthAt(-b.hipDepth), -b.hipDepth * 0.55], b });

    const darts = [...p.pieces.values()].filter((q) => q.takes.length).map((q) => q.name);
    if (darts.length) p.step('darts', 'Fold each dart right sides together so that its legs meet, sew from the edge to the point, and knot the threads there; do not sew back. Press the darts towards the middle.', { takes: darts, flat: darts, minutes: 8 * darts.length });
    if (o.pockets) pocketStep(p);
    p.step('zip', `Neaten the edges of the back pieces. Sew the zip into the uppermost ${zip} cm of the middle of the back, then close the seam below it${/slit/.test(p.notes.join()) ? ', down to the slit' : ''}. Press it open.`, { sews: ['back seam'], after: darts.length ? ['darts'] : [], minutes: 35 });
    p.step('sides', 'Lay front and back right sides together, sew the side seams from the hem up, and press them open.', { sews: ['side seam'], after: darts.length ? ['darts'] : [], minutes: 20 });
    if (drawn) p.step('gathers', 'Sew two rows of long stitches at 0.7 and 1.2 cm along the upper edge of the skirt, not over the seams, and draw the threads until it is as long as the waistband.', { after: ['sides'], minutes: 20, shows: ['front', 'back'] });
    p.step('waistband', `Iron the interfacing onto the waistband. Pin one long edge to the waist, right sides together, notch to notch${drawn ? ', the gathers even' : ''}, and sew. Fold it on its line, close the ends right sides together, turn it, and sew the inner edge down by hand or from the right side in the seam.`, { sews: ['waistband, first half', 'waistband, second half'], after: ['zip', 'sides', ...(drawn ? ['gathers'] : [])], minutes: 45 });
    p.step('button', 'Sew a buttonhole into the lap and the button under it.', { after: ['waistband'], minutes: 15, shows: ['waistband'] });
    p.step('hem', o.shape.includes('circle') ? 'Let it hang for a day, even it, turn the hem up twice, narrow, and sew.' : `Turn the hem up by ${cm(hem)} cm, the raw edge folded in by 1 cm, press, and sew it.`, { hems: ['front.hem', 'back.hem'], after: ['sides', 'zip'], minutes: 30 });
}

/** A patch pocket on a piece, one on each half: a square of its own with the corners below cut off. */
export function pocket(p, on, { at, b, wide = b.kind === 'child' ? 0.13 * b.hip + 2.5 : 15, high = wide * 1.12 }) {
    const w = wide / 2, c = wide * 0.14, q = p.piece('pocket', { cuts: { main: 2 }, drape: false });
    q.from(-w + c, -high).to('foot', [w - c, -high]).to('corner', [w, -high + c]).to('right side', [w, 0]).to('top', [-w, 0], { hem: 3 }).to('left side', [-w, -high + c]).to('other corner', [-w + c, -high]).close();
    const put = [[-w + c, -high], [w - c, -high], [w, -high + c], [w, 0], [-w, 0], [-w, -high + c], [-w + c, -high]].map((v) => [v[0] + at[0], v[1] + at[1]]);
    p.get(on).mark('pocket', put, { print: true });
    p.pockets = { on, ring: put };
    return q;
}
export const pocketStep = (p, after = []) => p.step('pockets', `Turn the top of each pocket in by 3 cm and sew it. Press the other edges in by ${cm(p.allow)} cm, pin the pockets on their marks on the ${p.pockets.on}, and sew round three sides, back and forth at both ends.`, { hems: ['pocket.top'], flat: [p.pockets.on], after, minutes: 30, shows: [p.pockets.on, 'pocket'] });
