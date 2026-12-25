// lib/tailor/trousers.js — trousers: with a waistband, darts and a zip in front, or with an elastic in a
// casing. y = 0 is the waist, x = 0 the middle of the body over the hip; the fork goes below 0.

import { along, cm, curve, lengthOf, part, solve, sub, through } from './curve.js';
import { easeOf, leastEase } from './measures.js';
import { pocket, pocketStep, waistband } from './skirts.js';

const LEGS = { narrow: [6, 4], straight: [11, 8], wide: [20, 24] };

/**
 * Slanted pockets in front: the front loses its corner at the waist, and a piece lies under it that has the
 * corner and the back of the bag. With it the front is whole again for every seam that follows.
 */
function hipPockets(p, k) {
    const q = p.get('front'), waist = q.edge('waist').line, side = q.edge('side').line, L = lengthOf(side), dart = q.takesOf('waist')[0], room = dart ? dart.from - 0.4 : lengthOf(waist) * 0.6, a = Math.min(4.5 * k, room * 0.5), wide = Math.min(a + 5 * k, room), s = 15 * k, low = s + 4 * k;
    const A = along(waist, a).p, B = along(side, L - s).p, P = along(waist, wide).p, E = along(side, L - low).p, line = curve(A, [0.3, -1], B, [0.8, -1], 0.3), bag = through([P, [P[0] - 1.5 * k, P[1] - s - 6 * k], [(P[0] + E[0]) / 2, E[1] - 7 * k], E], { out: [0, -1], into: [0.4, 1] });
    p.piece('hip piece', { cuts: { main: 2 }, drape: false }).from(...P).to('bag', bag).to('edge', part(side, L - low, L)).to('top', part(waist, 0, wide)).close().mark('the front comes to here', line);
    p.piece('pocket bag', { cuts: { lining: 2 }, drape: false }).from(...P).to('bag', bag).to('lower', part(side, L - low, L - s)).to('opening', line.slice().reverse()).to('upper', part(waist, a, wide)).close();
    p.seam('pocket bags', 'pocket bag.bag', 'hip piece.bag', { notches: [0.5] });
    q.away = { line, corner: side[side.length - 1] };
    q.prints.push(line);
    p.step('hip pockets', 'Sew each pocket bag to the slanted edge of a front, right sides together, with a piece of tape in the seam. Clip it, turn the bag to the inside, press, and sew along the edge. Lay the hip piece under it so that its line meets that edge, sew the two bags together round their curve, and hold the layers at the waist and the side with a few stitches: from now on they count as one.', { sews: ['pocket bags'], flat: ['front'], minutes: 45, shows: ['front', 'hip piece', 'pocket bag'] });
}
/** A fly over the zip: a facing for the side that laps over, and a shield behind the zip. */
function fly(p, zip, k) {
    const q = p.get('front'), waist = q.edge('waist').line, all = lengthOf(waist), wide = 4 * k, M = part(q.edge('middle').line, 0, zip + 1.5), end = M[M.length - 1], up = along(waist, all - wide).p, turn = [end[0] + wide, end[1] + 4 * k];
    p.piece('fly facing', { cuts: { main: 1, interfacing: 1 }, drape: false }).from(...M[0]).to('middle', M).to('foot', curve(end, [1, 0], turn, [0, 1], 0.5)).to('outer', up).to('top', part(waist, all - wide, all)).close();
    p.piece('fly shield', { cuts: { main: 1, interfacing: 1 }, drape: false }).from(0, 0).to('foot', [10 * k, 0]).to('side', [10 * k, zip + 2]).to('top', [0, zip + 2]).to('other side', [0, 0]).close().mark('fold along here', [[5 * k, 0], [5 * k, zip + 2]]);
    q.mark('stitching of the fly, left front', [[M[0][0] + 3.2 * k, M[0][1]], ...curve([end[0] + 3.2 * k, end[1] + 4 * k], [0, -1], end, [-1, -0.2], 0.5)]);
}

export function trousers(p, b, o) {
    if (!LEGS[o.leg]) throw new RangeError(`tailor: legs are ${Object.keys(LEGS).join(', ')}, not '${o.leg}'`);
    if (!['elastic', 'band'].includes(o.waist)) throw new RangeError(`tailor: the waist of trousers is elastic or band, not '${o.waist}'`);
    const small = b.kind === 'child', k = small ? 0.75 : 1, H = b.hip + easeOf('hip', p.fit, p.fabric, b) + (o.waist === 'elastic' ? 2 * k : 0), R = b.rise + k * (o.waist === 'elastic' ? 1.8 : 1), L = o.length, elastic = o.waist === 'elastic';
    if (![true, false, 'side', 'patch'].includes(o.pockets)) throw new RangeError(`tailor: the pockets of trousers are side, patch, true for both or false, not '${o.pockets}'`);
    if (elastic && o.pockets === 'side') throw new RangeError('tailor: slanted pockets end in a waistband; trousers with an elastic have patch pockets');
    if (elastic) o.fly = false;
    const slanted = !elastic && (o.pockets === true || o.pockets === 'side'), patched = o.pockets === true || o.pockets === 'patch', flown = !!o.fly && o.zip > 0;
    if (L < R + 4) throw new RangeError(`tailor: trousers of ${cm(L)} cm end above the crotch; they are ${cm(R + 4)} cm at the least`);
    const wide = { front: H / 4 - 0.5 * k, back: H / 4 + 0.5 * k }, fork = { front: H / 20 - 0.2 * k, back: H / 10 + 0.4 * k }, kneeY = -(b.outseam - b.kneeHeight), W = b.waist + easeOf('waist', p.fit, p.fabric, b);
    // Round the knee, round the foot; between crotch and knee it gets narrower evenly.
    const [atKnee, atFoot] = LEGS[o.leg], knee = b.knee + atKnee * k, foot = o.leg === 'wide' ? b.knee + atFoot * k : Math.max(b.ankle + 7 * k, b.knee - 6 * k + atFoot * k), top = wide.front + wide.back + fork.front + fork.back;
    const roundAt = (y) => (y > kneeY ? top * 0.97 + (knee - top * 0.97) * (y + R) / (kneeY + R) : knee + (foot - knee) * Math.min(1, (kneeY - y) / b.kneeHeight)), long = -L < kneeY - 5;
    const legOf = (side) => {
        const s = side === 'front' ? -1 : 1, mid = (wide[side] - fork[side]) / 2, half = (y) => roundAt(y) / 4 + s * 0.5 * k;
        return { mid, low: [mid - half(-L), mid + half(-L)], knee: [mid - half(kneeY), mid + half(kneeY)] };
    };
    // At the crotch the curve and the inseam meet at a right angle, so that it runs on from front to back without a corner.
    const lean = { front: 0.11, back: 0.26 };
    const inseam = (side, y) => { const g = legOf(side), at = [-fork[side], y], end = [g.low[0], -L]; return long ? through([at, [g.knee[0], kneeY], end], { out: [lean[side], -1], into: sub(end, [g.knee[0], kneeY]) }) : curve(at, [lean[side], -1], end, [0, -1], 0.3); };
    const outside = (side, topX, y) => { const g = legOf(side), at = [g.low[1], -L], hip = [wide[side], -b.hipDepth], up = [topX, y]; return through(long ? [at, [g.knee[1], kneeY], hip, up] : [at, hip, up], { out: long ? sub([g.knee[1], kneeY], at) : [0, 1], into: elastic ? [0, 1] : [-0.18, 1] }); };
    // Front and back are walked against each other: the back's crotch goes lower and its side higher until both seams match.
    const inner = lengthOf(inseam('front', -R)), low = solve((d) => lengthOf(inseam('back', -R - d)), inner, -2, 6);
    const takeIn = { front: elastic ? 0 : Math.max(0, wide.front - W / 4 - 0.3), back: elastic ? 0 : Math.max(0, wide.back - W / 4 + 0.3) }, middle = { front: elastic ? 0 : Math.min(0.8, takeIn.front * 0.15), back: elastic ? 1.4 * k : Math.min(2.5, takeIn.back * 0.35) };
    const side = { front: Math.min(3.2, (takeIn.front - middle.front) * 0.6), back: Math.min(2.2, Math.max(0, takeIn.back - middle.back) * 0.4) }, dart = { front: 0, back: 0 };
    for (const s of ['front', 'back']) { const rest = elastic ? 0 : takeIn[s] - middle[s] - side[s]; if (rest < 0.8) side[s] += Math.max(0, rest); else dart[s] = rest; }
    const outer = lengthOf(outside('front', wide.front - side.front, 0)), sideTop = solve((y) => lengthOf(outside('back', wide.back - side.back, y)), outer, -4, 5);
    const casing = o.elastic + 1;
    for (const s of ['front', 'back']) {
        const is = s === 'front', y = is ? -R : -R - low, up = is ? 0 : 1.8 * k, from = [middle[s], up], f = fork[s], turn = [0, y + f * (is ? 1.5 : 0.75)];
        const q = p.piece(s, { cuts: { main: 2 }, match: [0, -R], place: (v, g) => { const [x0, x1] = q.span(Math.max(-L + 0.2, Math.min(-1, v[1]))); return g.hips(s, Math.max(0, Math.min(1, (v[0] - x0) / Math.max(1, x1 - x0))), g.y.waist + v[1], 1.6); } });
        const down = outside(s, wide[s] - side[s], is ? 0 : sideTop), g = legOf(s);
        q.from(g.low[0], -L).to('hem', [g.low[1], -L], { hem: o.hem }).to('side', down);
        const start = down[down.length - 1], [mx, my] = sub(turn, from);
        q.to('waist', curve(start, elastic ? [-1, 0] : [-1, -0.18], from, [my, -mx], 0.3), elastic ? { hem: casing } : {});
        q.to('middle', [from, ...curve(turn, [mx, my], [-f, y], [-1, -lean[s]], [0.42, 0.55])]).to('inseam', inseam(s, y)).close();
        if (dart[s]) { const n = dart[s] > 3.6 ? 2 : 1, all = lengthOf(q.edge('waist').line); for (let i = 0; i < n; i++) q.take('waist', { at: all * (n === 1 ? 0.5 : 0.33 + 0.33 * i), width: dart[s] / n, depth: is ? b.hipDepth * 0.45 : b.hipDepth * 0.62 }); }
        if (elastic) q.elastic = { deep: o.elastic, ratio: Math.min(1, (b.waist * 0.98) / (2 * (wide.front + wide.back - middle.back))) };
    }
    const { front, back } = Object.fromEntries(['front', 'back'].map((s) => [s, p.get(s)]));
    p.seam('inseam', 'front.inseam', 'back.inseam', { notches: long ? [0.5] : [] }).seam('side seam', 'front.side', 'back.side', { notches: [0.35, 0.75] });
    p.seam('front crotch', 'front.middle', 'front.middle', { mirror: true, notches: [0.6], open: elastic ? 0 : o.zip }).seam('back crotch', 'back.middle', 'back.middle', { mirror: true, notches: [0.6], back: true });
    const level = -R - 1;
    p.girth('hip', H, { least: leastEase('hip', p.fabric, b) }).girth('thigh', front.widthAt(level - low) + back.widthAt(level - low), { least: leastEase('thigh', p.fabric, b) });
    if (long) p.girth('knee', knee, { least: leastEase('knee', p.fabric, b) });
    if (-L < -b.outseam + 0.25 * b.kneeHeight) p.opening('a leg at its hem', roundAt(-L) * (1 + p.fabric.stretch / 200), { what: 'the heel', need: b.ankle * 1.35 }, 'a wider leg');
    if (elastic) p.opening('the waist, its elastic pulled', 2 * (front.sewn('waist') + back.sewn('waist')), 'hip', 'wider trousers').needs(1, `elastic ${cm(o.elastic)} cm wide, ${cm(b.waist * (small ? 0.94 : 0.9) + 2)} cm long`);
    else {
        waistband(p, '-back.waist', 'front.waist', { from: 'back', closing: 'trouser hook or a button of 18 mm' }).note = 'the lap is on the right front';
        p.clasp('waistband.right').needs(1, `zip of ${o.zip} cm`);
        p.opening('the waist with its zip open', 2 * (front.sewn('waist') + back.sewn('waist')) + 2 * o.zip, 'hip', 'a longer zip');
    }
    if (patched) pocket(p, 'back', { at: [wide.back * 0.52, -b.hipDepth * 0.62], b });

    const darts = [...(dart.front ? ['front'] : []), ...(dart.back ? ['back'] : [])];
    if (darts.length) p.step('darts', 'Fold each dart right sides together, sew from the waist to the point, knot the threads and press it towards the middle.', { takes: darts, flat: darts, minutes: 8 * darts.length });
    if (patched) pocketStep(p, dart.back ? ['darts'] : []);
    if (slanted) hipPockets(p, k);
    if (flown) fly(p, o.zip, k);
    p.step('inseams', 'Lay each front on its back, right sides together, and sew the inside of the leg from the hem up to the crotch. Press it to the back.', { sews: ['inseam'], minutes: 20 });
    p.step('crotch', `Put the two halves right sides together, the inseams meeting, and sew ${elastic ? 'from the front waist through to the back waist in one curve' : `from the end of the zip, ${cm(o.zip)} cm below the front waist, through to the back waist`}. Sew the curve twice: it carries the most.`, { sews: ['front crotch', 'back crotch'], after: ['inseams'], minutes: 20 });
    if (flown) p.step('fly', 'Iron interfacing onto the facing and the shield, neaten the curved edge of the facing, and fold the shield along its middle. Sew the facing to the left front, right sides together, from the waist to the end of the opening; turn it in and press. Sew one side of the zip to the edge of the right front with the shield behind it, 0.5 cm further out than its middle. Lay the left front over it so that the middles meet, sew the other side of the zip to the facing alone, then the curved line from the right side through front and facing, the shield folded away. A few stitches back and forth at its lower end hold the pull.', { after: ['crotch'], minutes: 75, shows: ['front', 'fly facing', 'fly shield'] });
    else if (!elastic) p.step('zip', 'Sew the zip into the opening in front, the right edge lapping over the left by 1.5 cm.', { after: ['crotch'], minutes: 45, shows: ['front'] });
    p.step('sides', 'Sew the side seams from the hem to the waist, right sides together.', { sews: ['side seam'], after: ['crotch', ...(darts.length ? ['darts'] : [])], minutes: 20 });
    if (elastic) p.step('casing', `Fold the waist in by ${cm(casing)} cm, the raw edge turned under by 0.7 cm, and sew it round close to the edge, leaving 4 cm open at the back. Pull the elastic through with a safety pin, sew its ends flat over each other, and close the gap.`, { hems: ['front.waist', 'back.waist'], after: ['sides'], minutes: 30 });
    else p.step('waistband', 'Iron the interfacing onto the waistband. Sew one long edge to the waist, right sides together, close its ends, turn it, and sew the inner edge down.', { sews: ['waistband, first half', 'waistband, second half'], after: ['sides', flown ? 'fly' : 'zip'], minutes: 50 });
    p.step('hems', `Try them on, turn the hems up by ${cm(o.hem)} cm, the raw edge folded in, and sew them.`, { hems: ['front.hem', 'back.hem'], after: ['sides'], minutes: 20 });
}
