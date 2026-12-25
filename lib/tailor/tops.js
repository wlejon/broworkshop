// lib/tailor/tops.js — what is worn on the trunk: a T-shirt, a shirt with collar and cuffs, a simple
// dress. They share a front, a back and a sleeve whose cap is made as long as the armhole it goes
// into. y = 0 is the nape; x = 0 the middle.

import { add, along, beside, cm, curve, left, lengthOf, mul, solve, through, unit } from './curve.js';
import { DARTS, moveDart } from './darts.js';
import { easeOf, leastEase } from './measures.js';
import { gathered as falls, pocket, pocketStep } from './skirts.js';

const SLOPE = 20 * Math.PI / 180, DOWN = [Math.cos(SLOPE), -Math.sin(SLOPE)];
/** A line of a given length that bends evenly: `turn` degrees from its start to its end. */
export function bent(at, degrees, length, turn, n = 24) {
    const out = [at];
    let p = at;
    for (let i = 0; i < n; i++) { const a = (degrees + turn * (i + 0.5) / n) * Math.PI / 180; p = add(p, mul([Math.cos(a), Math.sin(a)], length / n)); out.push(p); }
    return out;
}
const trunkPlace = (side, wide) => ([x, y], f) => f.trunk(side, x, wide, f.y.nape + y, 1.6);

/**
 * Front and back. `o`: length (from the nape), neckline 'round' | 'v' | 'boat' | 'shirt', depth of the
 * neckline (more than usual), flare at the hem, ring (how long the neckline is to be), dart and dartAt (a key of
 * DARTS), front (the lap beyond the middle; `faced` when it is lined with a piece of its own), room (more of
 * it, for what is worn below), waist: true ends it at the waist.
 */
export function trunk(p, b, o) {
    const small = b.kind === 'child', ease = easeOf('chest', p.fit, p.fabric, b) + (o.room || 0), C = (b.chest + ease) / 4, deep = b.scye + (p.fabric.knit ? 0 : small ? 0.8 : 1.5) + Math.max(0, ease - 10) * 0.25 + (o.sleeveless ? -1.5 : 0);
    const high = small ? 1.5 : 2, base = b.neck / 5 - 0.2, X = b.across / 2 + ease / 12 - (o.sleeveless ? 1 : 0), more = o.depth || 0;
    const lines = (widen) => {
        const point = [base + widen * DOWN[0], high + widen * DOWN[1]], drop = o.neckline === 'boat' ? Math.max(3, base - 2) : base + (o.neckline === 'v' ? 9 : 1) + more, middle = [0, high - drop - widen * 0.8], inner = mul(left(DOWN), -1);
        const front = o.neckline === 'v' ? curve(point, [-0.42, -1], middle, [-point[0], middle[1] - point[1]], 0.25) : curve(point, inner, middle, [-1, 0], [0.5, 0.52]);
        return { point, front, back: curve(point, inner, [0, -widen * 0.25], [-1, 0], [0.2, 0.5]) };
    };
    const ringOf = (w) => { const l = lines(w); return 2 * (lengthOf(l.front) + lengthOf(l.back)); };
    const most = b.shoulder - (small ? 2.5 : 4), widen = o.ring ? solve(ringOf, o.ring, o.neckline === 'shirt' ? -1.5 : 0, most) : 0, { point, front, back } = lines(widen);
    const tip = add(point, mul(DOWN, b.shoulder - widen + (p.fit === 'loose' ? 1.5 : 0) - (o.sleeveless ? 1.5 : 0))), under = [C, -deep], up = left(DOWN);
    const waistW = (b.waist + 8 + (p.fit === 'loose' ? 6 : 0)) / 4, long = o.waist ? b.back + 0.5 : o.length;
    const hipW = (b.hip + easeOf('hip', p.fit, p.fabric, b) + (o.room || 0)) / 4, foot = o.waist ? Math.min(C, waistW) : (long > b.back + b.hipDepth * 0.6 ? Math.max(C, hipW) : C) + (o.flare || 0);
    if (long < deep + 4) throw new RangeError(`tailor: ${cm(long)} cm from the nape ends above the armpit; it is ${cm(deep + 4)} cm at the least`);
    // The armhole leaves the side seam at a right angle, whichever way the side leans.
    const armhole = (inset) => through([under, [Math.min(X, tip[0]) - inset, -deep * 0.56], tip], { out: [deep - long, C - foot], into: up, n: 48 });
    const lap = o.front || 0, dart = o.dart || 0;
    for (const side of ['front', 'back']) {
        const is = side === 'front', extra = is ? dart : 0, x0 = is ? -lap : 0, hemY = -long - extra, q = p.piece(side, { cuts: { main: is ? (lap ? 2 : 1) : o.backSeam ? 2 : 1 }, place: trunkPlace(side, Math.max(C, foot)), clip: is && lap ? { left: 0 } : null, match: [0, -deep] });
        const slope = [C - foot, long - deep], square = unit([slope[1], -slope[0]]), hem = Math.abs(slope[0]) < 0.3 ? [[x0, hemY], [foot, hemY]] : curve([x0, hemY], [1, 0], [foot, hemY + (o.waist ? 0 : Math.abs(slope[0]) * 0.12)], square, 0.33);
        q.from(...hem[0]).to(o.waist ? 'waist' : 'hem', hem, o.waist ? {} : { hem: o.hem }).to('side', under).to('armhole', armhole(is ? 0.8 : 0)).to('shoulder', point).to('neck', is ? front : back);
        if (is && lap) {
            q.to('neck lap', [-lap, front[front.length - 1][1]]).to('front edge', hem[0], o.faced ? {} : { allow: 0.5 }).close();
            if (o.faced) q.mark('middle', [[0, front[front.length - 1][1]], [0, hemY]]); else q.mark('fold', [[-lap + 3, front[front.length - 1][1]], [-lap + 3, hemY]]);
        } else q.to('middle', hem[0], is || !o.backSeam ? { fold: true } : { centre: true, allow: 2 }).close();
        // The dart of the bust begins below the armpit and stops short of the fullest place.
        if (!extra) continue;
        const at = lengthOf(q.edge('side').line) - 6 - extra / 2, to = o.dartAt || 'side';
        if (to === 'side') { q.take('side', { at, width: extra, depth: C * 0.42 }); continue; }
        // The fullest place is some tenth of the chest beside the middle.
        const apex = [b.chest * 0.105, along(q.edge('side').line, at).p[1]], edge = to === 'hem' && o.waist ? 'waist' : to, l = lengthOf(q.edge(edge).line);
        // On the shoulder it stays clear of the facing; below it is under the point it aims at.
        moveDart(q, { from: 'side', at, width: extra, apex, to: edge, flare: to === 'hem', short: to === 'waist' ? 2 : 3.5, place: to === 'shoulder' ? Math.max(1.2, Math.min(l * 0.45, l - 6)) : to === 'armhole' ? l * 0.45 : Math.min(apex[0], l * 0.6) });
    }
    p.seam('shoulders', 'front.shoulder', 'back.shoulder', { flat: true }).seam('side seam', 'front.side', 'back.side');
    p.girth('chest', 4 * C, { least: leastEase('chest', p.fabric, b) });
    if (o.waist) p.girth('waist', 4 * foot, { least: leastEase('waist', p.fabric, b) }); else if (long > b.back + b.hipDepth) p.girth('hip', 4 * (foot + (C - foot) * Math.max(0, (long - b.back - b.hipDepth) / (long - deep))), { least: leastEase('hip', p.fabric, b) });
    return { C, deep, ring: ringOf(widen), foot, long, point, tip };
}

/**
 * A sleeve for the armholes there are: the cap is as long as they are and `ease` more, as a share. Where that
 * is too narrow for the arm the cap is made lower. `cuff`: how long the cuff it goes into is.
 */
export function sleeve(p, b, { length, cap = p.fabric.knit ? 0.25 : 0.28, ease = p.fabric.knit ? 0 : 0.03, hem = 2.5, wide = null, cuff = 0, pleats = 0, room = 0 }) {
    const f = p.get('front').sewn('armhole') * (1 + ease), k = p.get('back').sewn('armhole') * (1 + ease), arm = b.upperArm + easeOf('upperArm', p.fit, p.fabric, b) + room;
    const line = (w, h) => curve([w, 0], [-1, 0], [0, h], [-1, 0], [0.4, 0.42]), wideOf = (l, h) => solve((w) => lengthOf(line(w, h)), l, 0.5, l);
    let h = cap * (f + k);
    while (h > 2 && wideOf(f, h) + wideOf(k, h) < arm) h -= 0.25;
    const wf = wideOf(f, h), wb = wideOf(k, h), down = length - h;
    if (down < 2) throw new RangeError(`tailor: a sleeve of ${cm(length)} cm is shorter than its cap; it is ${cm(h + 3)} cm at the least`);
    const all = cuff ? cuff + pleats : wide || (length > b.arm * 0.7 ? Math.max(b.wrist + 9, (wf + wb) * 0.68) : wf + wb - 2.5), inn = (wf + wb - all) / 2, foot = [-(wb - inn), -down], end = [wf - inn, -down];
    if (inn < -8) p.faults.push(`The sleeve is ${cm(-2 * inn)} cm wider at its end than at the arm`);
    const q = p.piece('sleeve', { cuts: { main: 2 }, place: ([x, y], g) => g.sleeve(h - y, x / (x > 0 ? wf : wb) * Math.PI * 0.97, 1.4), match: [0, 0] });
    // Its end is at a right angle to both seams, so that it runs round without a corner.
    q.from(...foot).to('hem', curve(foot, [down, inn], end, [down, -inn], 0.33), cuff ? {} : { hem }).to('front seam', [wf, 0]).to('front cap', line(wf, h)).to('back cap', line(wb, h).slice(0, -1).reverse().reduce((out, v) => [...out, [-v[0], v[1]]], [[0, h]])).to('back seam', foot).close();
    if (pleats) for (const at of [all * 0.22, all * 0.22 + pleats / 2 + 1.5]) q.take('hem', { at, width: pleats / 2, depth: 5, kind: 'pleat' });
    const range = p.fabric.knit ? [-0.5, 1] : [0, f * 0.07];
    p.seam('front armhole', 'front.armhole', 'sleeve.front cap', { ease: range, notches: [0.42], flat: true }).seam('back armhole', 'back.armhole', '-sleeve.back cap', { ease: range, notches: [0.42], back: true, flat: true });
    p.seam('underarm', 'sleeve.front seam', '-sleeve.back seam', { notches: down > 25 ? [0.5] : [] });
    p.girth('upperArm', wf + wb, { least: leastEase('upperArm', p.fabric, b) });
    return { h, wf, wb };
}

const LENGTHS = (b) => ({ short: 0.36 * b.arm + (b.kind === 'child' ? 1.5 : 1), elbow: 0.56 * b.arm, long: b.arm + 1 });
export const sleeveLength = (o, b) =>(typeof o.sleeves === 'number' ? o.sleeves : LENGTHS(b)[o.sleeves]);

export function tshirt(p, b, o) {
    if (!p.fabric.knit) p.notes.push(`A T-shirt is made of a knit. In ${p.fabric.name}, which does not give, take it loose and with a wide neckline.`);
    // The neckline is as long as it has to be for the head, with the cloth pulled.
    const give = 1 + 0.8 * p.fabric.stretch / 100, usual = b.neck * (o.neckline === 'boat' ? 1.5 : 1.24), ring = Math.max(usual, 1.03 * b.head / give);
    trunk(p, b, { ...o, ring });
    const nb = p.get('back').sewn('neck'), nf = p.get('front').sewn('neck'), w = o.band, k = p.fabric.knit ? 0.87 : 1;
    const band = p.piece('neckband', { cuts: { main: 1 }, grain: 90, clip: { top: w }, layer: 1, place: ([x, y], f) => f.collar(x / ((nb + nf) * k) * Math.PI, y - 1, 1.5) });
    band.from(0, 0).to('join front', [nf * k, 0]).to('join back', [(nb + nf) * k, 0]).to('end', [(nb + nf) * k, 2 * w], { centre: true }).to('inside', [0, 2 * w]).to('fold', [0, 0], { fold: true }).close().mark('fold along here', [[0, w], [(nb + nf) * k, w]]);
    p.seam('neckband, back', 'neckband.join back', 'back.neck', { stretch: k < 1, notches: [], flat: true }).seam('neckband, front', 'neckband.join front', '-front.neck', { stretch: k < 1, notches: [], flat: true }).seam('neckband closed', 'neckband.end', 'neckband.end', { mirror: true, notches: [], flat: true });
    p.opening('the neckline, pulled', (2 * nb + 2 * nf) * give, 'head', 'a wider neckline or a cloth that gives more');
    const long = sleeveLength(o, b);
    if (long) sleeve(p, b, { length: long, hem: o.hem });
    if (o.pockets) pocket(p, 'front', { at: [b.across * 0.24, -b.scye * 0.75], b, wide: b.kind === 'child' ? 7 : 10 });
    if (o.pockets) pocketStep(p);
    p.step('shoulders', 'Lay front and back right sides together and sew the shoulders, with a piece of tape in the seam so that it does not stretch.', { sews: ['shoulders'], minutes: 15 });
    p.step('neckband', `Close the neckband to a ring, fold it along its length wrong sides together and press. Mark quarters on it and on the neckline, pin them together${k < 1 ? ', and stretch the band to fit as you sew' : ''}. Press the seam down.`, { sews: ['neckband closed', 'neckband, back', 'neckband, front'], after: ['shoulders'], minutes: 30 });
    if (long) p.step('sleeves', 'While the sides are open, sew each cap into its armhole, one notch at the front and two at the back, right sides together.', { sews: ['front armhole', 'back armhole'], flat: ['front', 'back', 'sleeve'], after: ['shoulders'], minutes: 25 });
    p.step('sides', long ? 'Sew each side and the sleeve above it in one go, from the hem up to the armpit and on to the end of the sleeve.' : 'Sew the side seams.', { sews: ['side seam', ...(long ? ['underarm'] : [])], after: long ? ['sleeves'] : ['shoulders'], minutes: 20 });
    p.step('hems', `Turn up ${cm(o.hem)} cm at the hem${long ? ' and the sleeves' : ', and turn in the armholes by their allowance'}, press, and sew with a twin needle or a narrow zigzag, so that the seam gives.`, { hems: ['front.hem', 'back.hem', ...(long ? ['sleeve.hem'] : [])], after: ['sides'], minutes: 25 });
}

// Round the neck from the middle of the back to the front.
const ringPlace = (nb, nf) => (up, gap) => ([x, y], f) => f.collar(Math.PI - Math.min(1, x / (nb + nf)) * Math.PI, up(x, y), gap);
/** A stand for the neckline there is, `high`, with `lap` cm beyond the middle of the front. Gives its upper edge up to the middle, and a place for what is sewn to it. */
export function stand(p, { high, lap }) {
    const nb = p.get('back').sewn('neck'), nf = p.get('front').sewn('neck');
    // It bends towards the throat; bent, its lower edge keeps the neckline's length.
    const back = bent([0, 0], 0, nb, 0, 8), front = bent([nb, 0], 0, nf, 14), low = [...back, ...front.slice(1)], end = along(low, 1e9), upper = beside(low, -high), tail = add(end.p, mul(end.d, lap)), lift = (x) => (x > nb ? (x - nb) * Math.tan(7 * Math.PI / 180) * (x - nb) / nf : 0), place = ringPlace(nb, nf);
    p.piece('collar stand', { cuts: { main: 2, interfacing: 1 }, grain: 90, stiff: true, layer: 1, clip: { right: end.p[0] }, place: place((x, y) => y - lift(x), 1.2) })
        .from(0, 0).to('join back', back).to('join front', front).to('lap', tail).to('end', curve(tail, left(end.d), upper[upper.length - 1], mul(end.d, -1), 0.5)).to('top', upper.slice().reverse()).to('fold', [0, 0], { fold: true }).close();
    p.seam('stand, back', 'collar stand.join back', '-back.neck', { flat: true }).seam('stand, front', 'collar stand.join front', 'front.neck', { flat: true });
    return { nb, nf, upper, place };
}

export function shirt(p, b, o) {
    if (!['pointed', 'round'].includes(o.collar)) throw new RangeError(`tailor: the collar of a shirt is pointed or round, not '${o.collar}'`);
    if (p.fabric.knit) p.notes.push('A shirt with a collar and buttons is made of a cloth that does not give; in a knit the button bands go wavy.');
    const lapped = 1.5, small = b.kind === 'child', ring = b.neck + easeOf('neck', 'easy', p.fabric, b), high = small ? 2.4 : 3, fall = small ? 3.6 : 4.4;
    trunk(p, b, { ...o, neckline: 'shirt', ring, front: lapped + 3 });
    const { nb, nf, upper, place } = stand(p, { high, lap: lapped }), T = lengthOf(upper);
    const neck = bent([0, 0], 0, T, 5), at = neck[neck.length - 1], point = add(at, mul(unit([o.collar === 'round' ? 0.05 : 0.3, 1]), fall + (o.collar === 'round' ? 0.6 : 2.4))), round = o.collar === 'round';
    p.piece('collar', { cuts: { main: 2, interfacing: 1 }, grain: 90, stiff: true, layer: 3, place: place((x, y) => high + 0.4 - y * 0.9, 1.8) })
        .from(0, 0).to('neck', neck).to('front end', point).to('outer', round ? curve(point, [0, 1], [0, fall], [-1, 0], [0.25, 0.7]) : curve(point, [-1, -0.12], [0, fall], [-1, 0], 0.3)).to('fold', [0, 0], { fold: true }).close();
    p.seam('collar', '-collar stand.top', 'collar.neck', { flat: true });
    p.girth('neck', 2 * (nb + nf), { least: leastEase('neck', p.fabric, b) });
    const long = sleeveLength(o, b), cuffs = long > b.arm * 0.7;
    if (long) {
        const wide = small ? 4.5 : 6, len = b.wrist + (small ? 4 : 5.5), lap = 2;
        sleeve(p, b, { length: cuffs ? long + 1 - wide : long, cuff: cuffs ? len : 0, pleats: cuffs ? 5 : 0, hem: o.hem });
        if (cuffs) {
            const tube = ([x, y], f) => f.sleeve(long + 1 - y, (x / len * 2 - 1) * Math.PI * 0.97, 1.6);
            p.piece('cuff', { cuts: { main: 2, interfacing: 2 }, grain: 90, stiff: true, layer: 1, clip: { right: len, bottom: 0 }, place: tube }).from(0, -wide).to('inside', [len + lap, -wide]).to('lap end', [len + lap, wide]).to('lap', [len, wide]).to('join', [0, wide]).to('end', [0, -wide]).close().mark('fold along here', [[0, 0], [len + lap, 0]]);
            p.seam('cuff', '-cuff.join', 'sleeve.hem', { ease: [-0.3, 0.5], notches: [] });
            // Buttoned: its two ends meet. The slit is at the back of the sleeve, beyond the pleats.
            p.fasten('cuff.right', '-cuff.end');
            const foot = p.get('sleeve').edge('hem').line[0], slit = small ? 7 : 10;
            p.get('sleeve').mark(`slit, ${slit} cm`, [[foot[0] + 3.5, foot[1]], [foot[0] + 3.5, foot[1] + slit]]);
            p.girth('wrist', len, { least: leastEase('wrist', p.fabric, b) });
        }
    }
    if (o.pockets) pocket(p, 'front', { at: [b.across * 0.26, -b.scye * 0.8], b, wide: small ? 8 : 11.5 });
    // Buttons down the middle, one of them at the level of the chest.
    const top = p.get('front').edge('neck').line.slice(-1)[0][1], room = o.length + top - 12, n = Math.max(3, Math.round(room / (small ? 7 : 9)) + 1);
    p.get('front').buttons = Array.from({ length: n }, (_, i) => [0, top - 6 - i * room / (n - 1)]);
    p.needs(n + 1 + (cuffs ? 2 : 0), `buttons of ${small ? 10 : 11} mm`);

    if (o.pockets) pocketStep(p);
    p.step('front edges', 'Press the front edges in along the fold line, turn the raw edge under by its allowance and sew each band from hem to neck.', { flat: ['front'], minutes: 20, shows: ['front'] });
    p.step('shoulders', 'Sew the shoulders right sides together, press the seams to the back and sew them down from the right side.', { sews: ['shoulders'], minutes: 15 });
    p.step('collar', 'Iron the interfacing onto one collar and one stand. Sew the two collars right sides together along the ends and the outer edge, clip the corners, turn and press. Lay the collar between the two stands, sew along the top and round the ends, and turn.', { sews: ['collar'], minutes: 50, shows: ['collar', 'collar stand'] });
    p.step('stand', 'Sew the outer stand to the neckline, right sides together, its ends flush with the front edges. Turn the edge of the inner stand under and sew it down close to the edge.', { sews: ['stand, back', 'stand, front'], after: ['shoulders', 'collar', 'front edges'], minutes: 40 });
    if (long) p.step('sleeves', `${cuffs ? 'Cut the slits in the sleeves and bind them with a strip of cloth. ' : ''}Sew each cap into its armhole while the sides are open; it is a little longer than the armhole, so spread that over its upper half.`, { sews: ['front armhole', 'back armhole'], flat: ['front', 'back', 'sleeve'], after: ['shoulders'], minutes: 50 });
    p.step('sides', long ? 'Sew each side and the sleeve above it in one go, from the hem to the end of the sleeve.' : 'Sew the sides.', { sews: ['side seam', ...(long ? ['underarm'] : [])], after: long ? ['sleeves'] : ['shoulders'], minutes: 25 });
    if (cuffs) p.step('cuffs', 'Lay the pleats and hold them with a few stitches. Iron interfacing onto the cuffs, close their ends right sides together, turn them, and sew them on as the stand was.', { sews: ['cuff'], takes: ['sleeve'], after: ['sides'], minutes: 45 });
    p.step('hem', `Turn up the hem${long && !cuffs ? ' and the sleeves' : ''} twice and sew.`, { hems: ['front.hem', 'back.hem', ...(long && !cuffs ? ['sleeve.hem'] : [])], after: ['sides', 'front edges'], minutes: 20 });
    p.step('buttons', 'Sew the buttonholes upright on the middle line, one lying in the stand, and the buttons opposite them.', { after: ['stand', 'hem', ...(cuffs ? ['cuffs'] : [])], minutes: 45, shows: ['front'] });
}

export function dress(p, b, o) {
    const long = o.length + b.back, gathered = o.skirt === 'gathered', small = b.kind === 'child', sleeves = sleeveLength(o, b), give = 1 + 0.8 * p.fabric.stretch / 100;
    if (!['a-line', 'gathered'].includes(o.skirt)) throw new RangeError(`tailor: the skirt of a dress is a-line or gathered, not '${o.skirt}'`);
    const ring = b.neck * (o.neckline === 'boat' ? 1.5 : 1.3), knee = b.outseam - b.kneeHeight, at = o.dart, zip = o.zip === null ? (gathered ? Math.ceil(b.back + (small ? 10 : 16)) : small ? 25 : 40) : o.zip;
    if (b.kind !== 'woman' ? at !== 'none' : !DARTS[at]) throw new RangeError(b.kind === 'woman' ? `tailor: the darts of a dress are at ${Object.keys(DARTS).join(', ')}, not '${at}'` : 'tailor: only the front of a woman\'s dress has darts for the bust');
    if (at === 'waist' && !gathered) throw new RangeError('tailor: a dart goes to the waist where there is a seam at the waist: take a gathered skirt, or let it out into the hem');
    const t = trunk(p, b, { ...o, ring, length: long, waist: gathered, flare: gathered ? 0 : o.flare * Math.min(1.6, o.length / knee), backSeam: true, sleeveless: !sleeves, dartAt: at, dart: b.kind === 'woman' ? Math.max(1.5, 2.5 + (b.chest - 88) * 0.05) : 0 });
    if (gathered) {
        const w = t.foot * o.fullness;
        for (const side of ['front', 'back']) p.piece(`skirt ${side}`, { cuts: { main: side === 'front' ? 1 : 2 }, match: [0, -o.length], place: falls(side, w) })
            .from(0, -o.length).to('hem', [w, -o.length], { hem: o.hem }).to('side', [w, 0]).to('waist', [0, 0]).to('middle', [0, -o.length], side === 'front' ? { fold: true } : { centre: true, allow: 2 }).close();
        p.seam('waist, front', 'front.waist', '-skirt front.waist', { gather: true }).seam('waist, back', 'back.waist', '-skirt back.waist', { gather: true }).seam('skirt side seam', 'skirt front.side', 'skirt back.side', { notches: [0.3, 0.7] }).seam('skirt back seam', 'skirt back.middle', 'skirt back.middle', { mirror: true, notches: [] });
    }
    p.seam('back seam', 'back.middle', 'back.middle', { mirror: true, notches: [], open: zip });
    for (const side of ['front', 'back']) p.put(p.get(side).facing(`${side} facing`, ['neck'], small ? 4 : 5.5));
    p.seam('facing shoulders', 'front facing.shoulder', 'back facing.shoulder', { notches: [] }).seam('facing, front', 'front facing.neck', 'front.neck', { notches: [] }).seam('facing, back', 'back facing.neck', 'back.neck', { notches: [] });
    p.opening(`the neckline${zip ? ' with its zip open' : ''}`, t.ring * give + 2 * zip, 'head', zip ? 'a longer zip' : 'a zip at the back (zip: 40) or a wider neckline');
    if (gathered) p.opening('the waist', (4 * t.foot) * give + 2 * Math.max(0, zip - b.back), 'chest', 'a longer zip');
    if (zip) p.needs(1, `invisible zip of ${zip} cm`).needs(1, 'hook and eye');
    if (sleeves) sleeve(p, b, { length: sleeves, hem: o.hem > 3 ? 3 : o.hem });
    else p.needs(1, `bias tape, ${Math.ceil(2 * (p.get('front').sewn('armhole') + p.get('back').sewn('armhole')) / 10 + 1) * 10} cm, for the armholes`);
    const on = gathered ? 'skirt front' : 'front';
    if (o.pockets) pocket(p, on, { at: [p.get(on).widthAt(gathered ? -10 : -b.back - 12) * (gathered ? 0.4 : 0.55), gathered ? -8 : -b.back - 8], b });

    const darts = p.get('front').takes.length > 0;
    if (darts) p.step('darts', `Fold the darts ${DARTS[at]} of the front right sides together, sew from the edge to the point, knot the threads, and press them ${at === 'side' || at === 'armhole' ? 'down' : 'towards the middle'}.`, { takes: ['front'], flat: ['front'], minutes: 15 });
    if (o.pockets) pocketStep(p);
    p.step('shoulders', 'Sew the shoulders of front and back right sides together, and the shoulders of the facings. Press them open.', { sews: ['shoulders', 'facing shoulders'], minutes: 20 });
    const before = [];
    if (gathered) {
        p.step('skirt', 'Sew two rows of long stitches along the upper edges of the skirt pieces and draw them in until they are as wide as the bodice above. Sew front to front and each back to its back, and press the seams up.', { sews: ['waist, front', 'waist, back'], takes: [], after: darts ? ['darts'] : [], minutes: 45 });
        before.push('skirt');
    }
    p.step('zip', `Neaten the middle edges of the back. ${zip ? `Sew the zip into the uppermost ${zip} cm and close the seam below it.` : 'Close the seam.'}`, { sews: ['back seam', ...(gathered ? ['skirt back seam'] : [])], after: before, minutes: zip ? 40 : 15 });
    p.step('facing', 'Iron interfacing onto the facings and neaten their outer edge. Sew them to the neckline right sides together, clip the curve every centimetre, turn them in, and hold them down at the shoulders.', { sews: ['facing, front', 'facing, back'], after: ['shoulders', 'zip'], minutes: 40 });
    if (sleeves) p.step('sleeves', 'Sew each cap into its armhole while the sides are open; spread its small extra length over the upper half.', { sews: ['front armhole', 'back armhole'], flat: ['sleeve'], after: ['shoulders'], minutes: 40 });
    p.step('sides', `Sew the side seams${sleeves ? ' and the sleeves in one go' : ''}${darts && at === 'side' ? ', the darts pressed down' : ''}${gathered ? ', the seams of the waist meeting' : ''}.`, { sews: ['side seam', ...(gathered ? ['skirt side seam'] : []), ...(sleeves ? ['underarm'] : [])], after: [...(sleeves ? ['sleeves'] : ['shoulders']), ...(darts ? ['darts'] : []), ...before], minutes: 25 });
    if (!sleeves) p.step('armholes', 'Bind the armholes with the bias tape, turned to the inside.', { after: ['sides', 'shoulders'], minutes: 35, shows: ['front', 'back'] });
    p.step('hem', `Turn the hem up by ${cm(o.hem)} cm and sew it by hand or by machine${sleeves ? '; the sleeves the same' : ''}.`, { hems: [...(gathered ? ['skirt front.hem', 'skirt back.hem'] : ['front.hem', 'back.hem']), ...(sleeves ? ['sleeve.hem'] : [])], after: ['sides', 'zip'], minutes: 35 });
}
