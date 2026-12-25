// lib/tailor/jacket.js — a lined jacket: a straight body with buttons, a stand collar or none, patch pockets,
// facings, and a lining cut from the same draft, with a pleat at the back and a little length to move in.

import { cm, curve, lengthOf, nearest, part, sub } from './curve.js';
import { leastEase } from './measures.js';
import { Piece } from './piece.js';
import { pocket, pocketStep } from './skirts.js';
import { sleeve, sleeveLength, stand, trunk } from './tops.js';

const PLEAT = 1.5;
/** The same edges in another cloth; `allow` by an edge's name. */
function copied(q, name, allow, more) {
    const out = new Piece(name, { cuts: { lining: 2 }, drape: false, ...more }).from(...[...q.edges.values()][0].line[0]);
    for (const e of q.edges.values()) out.to(e.name, e.line, { allow: allow[e.name] ?? null });
    return out.close();
}

export function jacket(p, b, o) {
    if (!['stand', 'none'].includes(o.collar)) throw new RangeError(`tailor: the collar of a jacket is stand or none, not '${o.collar}'`);
    if (o.sleeves === 'none') throw new RangeError('tailor: a jacket has sleeves; give them a length');
    if (p.fabric.knit) p.notes.push(`A lining does not give: in ${p.fabric.name} the jacket will not either.`);
    const small = b.kind === 'child', k = small ? 0.7 : 1, lap = 2.5 * k, F = 8 * k, N = 4 * k, room = 6 * k;
    trunk(p, b, { ...o, neckline: 'shirt', ring: b.neck + (o.collar === 'none' ? 6 : 4) * k, front: lap, faced: true, room });
    const front = p.get('front'), back = p.get('back');
    if (o.collar === 'stand') stand(p, { high: small ? 2.8 : 4, lap });
    sleeve(p, b, { length: sleeveLength(o, b) + 1.5 * k, hem: o.hem, room: 4 * k });

    // The facing of the front: from the front edge to a line inside of it. The rest of the front is lined.
    const [hem, side, armhole, shoulder, neck, lapped, edge] = ['hem', 'side', 'armhole', 'shoulder', 'neck', 'neck lap', 'front edge'].map((n) => front.edge(n).line), long = lengthOf(shoulder), cut = nearest(hem, [F, hem[0][1]]).s, H = part(hem, cut, lengthOf(hem)), S = part(shoulder, long - N, long), way = sub(shoulder[shoulder.length - 1], shoulder[0]);
    // It leaves the hem upwards and comes to the shoulder at a right angle.
    const inner = curve(H[0], [0, 1], S[0], [way[1], -way[0]], [0.62, 0.25]);
    p.piece('front facing', { cuts: { main: 2, interfacing: 2 }, drape: false }).from(...hem[0]).to('hem', part(hem, 0, cut)).to('inner edge', inner).to('shoulder', S).to('neck', neck).to('neck lap', lapped).to('front edge', edge).close();
    p.piece('front lining', { cuts: { lining: 2 }, drape: false }).from(...H[0]).to('hem', H, { allow: 0 }).to('side', side).to('armhole', armhole).to('shoulder', part(shoulder, 0, long - N)).to('inner edge', inner.slice().reverse()).close();
    const facing = p.put(back.facing('back facing', ['neck'], N));
    facing.edge('inner').allow = null;
    // The lining of the back lies on the fold too, moved out by a pleat to stretch the arms in.
    const E = (n) => back.edge(n).line, out = (l) => l.map(([x, y]) => [x + PLEAT, y]), low = E('hem'), under = out(facing.edge('inner').line.slice().reverse()), top = under[under.length - 1], all = lengthOf(E('shoulder'));
    p.piece('back lining', { cuts: { lining: 1 }, drape: false }).from(0, low[0][1]).to('hem', [[0, low[0][1]], ...out(low)], { allow: 0 }).to('side', out(E('side'))).to('armhole', out(E('armhole'))).to('shoulder', out(part(E('shoulder'), 0, all - N))).to('neck', [...under, [0, top[1]]]).to('middle', [0, low[0][1]], { fold: true }).close()
        .mark('pleat', [[PLEAT, top[1]], [PLEAT, top[1] - 5]]);
    p.put(copied(p.get('sleeve'), 'sleeve lining', { hem: 0 }));

    p.seam('front edges', 'front.front edge', 'front facing.front edge').seam('tops of the laps', 'front.neck lap', 'front facing.neck lap').seam('facing shoulders', 'front facing.shoulder', 'back facing.shoulder', { notches: [] });
    p.seam('facing, front', 'front facing.neck', 'front.neck', { notches: [] }).seam('facing, back', 'back facing.neck', 'back.neck', { notches: [] });
    p.seam('lining to front facing', 'front lining.inner edge', '-front facing.inner edge').seam('lining to back facing', '-back facing.inner', 'back lining.neck', { ease: [PLEAT - 0.3, PLEAT + 0.3], notches: [] });
    p.seam('lining shoulders', 'front lining.shoulder', 'back lining.shoulder', { notches: [] }).seam('lining sides', 'front lining.side', 'back lining.side');
    const range = [0, lengthOf(armhole) * 0.07];
    p.seam('lining armhole, front', 'front lining.armhole', 'sleeve lining.front cap', { ease: range, notches: [0.42], flat: true }).seam('lining armhole, back', 'back lining.armhole', '-sleeve lining.back cap', { ease: range, notches: [0.42], back: true, flat: true }).seam('lining underarm', 'sleeve lining.front seam', '-sleeve lining.back seam');
    p.girth('neck', 2 * (front.sewn('neck') + back.sewn('neck')), { least: leastEase('neck', p.fabric, b) + 1 });
    if (o.pockets) { const w = (small ? 0.13 * b.hip + 2 : 16); pocket(p, 'front', { at: [front.widthAt(-b.back) * 0.55, -b.back - (small ? 1 : 2)], b, wide: Math.min(w, front.widthAt(-b.back) * 0.62) }); }

    const y0 = neck[neck.length - 1][1], n = Math.max(3, Math.round((o.length + y0 - 10) / (small ? 9 : 12)) + 1);
    front.buttons = Array.from({ length: n }, (_, i) => [0, y0 - 2 - i * (o.length + y0 - 12) / (n - 1)]);
    p.needs(n, `buttons of ${small ? 15 : 20} mm`);
    p.notes.push('The lining is cut to the finished length and sewn to the raw edge of the hem: so it is some 2 cm longer than its way, and the jacket is not pulled up when an arm is lifted.');

    if (o.pockets) pocketStep(p);
    p.step('shoulders', 'Iron the interfacing onto the facings. Sew the shoulders of front and back right sides together and press them open.', { sews: ['shoulders'], minutes: 25 });
    p.step('sleeves', 'Sew a row of long stitches along the upper half of each cap, draw it in until it is as long as the armhole, and sew it in, one notch in front and two behind.', { sews: ['front armhole', 'back armhole'], flat: ['front', 'back', 'sleeve'], after: ['shoulders'], minutes: 50 });
    p.step('sides', 'Sew each side and the sleeve above it in one go. Press the seams open over a rolled towel.', { sews: ['side seam', 'underarm'], after: ['sleeves'], minutes: 30 });
    p.step('lining', `Sew the shoulders of the facings. Lay a pleat of ${cm(2 * PLEAT)} cm in the middle of the back lining and hold it above. Sew the linings to the facings, then the shoulders, sleeves and sides of the lining as you did outside, but leave 20 cm open in one sleeve for turning.`, { sews: ['facing shoulders', 'lining to front facing', 'lining to back facing', 'lining shoulders', 'lining armhole, front', 'lining armhole, back', 'lining sides', 'lining underarm'], minutes: 90 });
    if (o.collar === 'stand') p.step('collar', 'Iron interfacing onto one stand. Sew the two stands right sides together along the top and round the ends, turn and press. Sew the outer one to the neckline of the jacket, its ends flush with the front edges.', { sews: ['stand, back', 'stand, front'], after: ['shoulders'], minutes: 40 });
    p.step('joining', `Put the lining into the jacket, right sides together, and sew from one hem up the front edge, round the neck${o.collar === 'stand' ? ' with the collar between' : ''}, and down the other edge. Clip the curve, cut the corners off, turn it and press the edge.`, { sews: ['front edges', 'tops of the laps', 'facing, front', 'facing, back'], after: ['lining', 'sides', ...(o.collar === 'stand' ? ['collar'] : [])], minutes: 50 });
    p.step('hems', `Through the opening in the lining, sew its lower edges to the raw edges of the hems, right sides together, sleeves too. Turn the hems up by ${cm(o.hem)} cm, hold them with a few stitches at the seams, and close the opening.`, { hems: ['front.hem', 'back.hem', 'sleeve.hem'], after: ['joining'], minutes: 60, shows: ['front', 'back'] });
    p.step('buttons', 'Work the buttonholes across the middle line, their ends 0.3 cm beyond it, and sew the buttons on with a shank as long as the cloth is thick.', { after: ['joining', 'hems'], minutes: 45, shows: ['front'] });
}
