// lib/tailor/things.js — an apron, a tote bag, a cushion's cover, a baby's hat, curtains.

import { cm, curve } from './curve.js';
import { leastEase } from './measures.js';
import { pocket, pocketStep } from './skirts.js';

const near = (at, r = 1.2) => (p) => Math.hypot(p[0] - at[0], p[1] - at[1]) < r;

/** y = 0 is the waist. One piece on the fold, a strap for the neck, two ties. */
export function apron(p, b, o) {
    const small = b.kind === 'child', L = o.length, top = b.chest * 0.145, wide = b.hip / 4 + (small ? 3 : 6), high = o.bib ? b.back * 0.62 : 0, side = 2;
    const q = p.piece('apron', { cuts: { main: 1 }, place: ([x, y], f) => f.trunk('front', x, b.hip / 4, f.y.waist + y, 2) });
    q.from(0, -L).to('hem', [wide, -L], { hem: o.hem }).to('side', [wide, 0], { hem: side });
    if (o.bib) q.to('armhole', curve([wide, 0], [-1, 0.25], [top, high], [-0.06, 1], [0.35, 0.5]), { allow: 1.5 }).to('top', [0, high], { hem: 3 });
    else q.to('top', [0, 0], { allow: 1 });
    q.to('middle', [0, -L], { fold: true }).close();
    p.hold('apron', near([wide, 0]));
    const strip = (name, long, width, count) => p.piece(name, { cuts: { main: count }, drape: false }).from(0, 0).to('end', [2 * width, 0]).to('side', [2 * width, long]).to('other end', [0, long]).to('other side', [0, 0]).close().mark('fold along here', [[width, 0], [width, long]]);
    const tie = b.waist * 0.5 + (small ? 25 : 40);
    strip('tie', tie, 2.5, 2);
    if (o.bib) {
        // Long enough to lie behind the neck, and for the head to go through: a small child's is large.
        const loop = Math.max(2 * (b.back + 2 - high) + b.neck * 0.45, b.head + 2 - 2 * top);
        p.hold('apron', near([top, high]));
        strip('neck strap', loop, 2.5, 1);
        p.opening('the loop for the neck', loop + 2 * top, 'head', 'a longer strap');
        if (small) p.notes.push('For a small child, cut the neck strap in two and close it with hook and loop tape, so that it comes open when it catches on something.');
    }
    if (o.pockets) {
        const w = small ? 11 : 16, h = w * 0.95, y = -(small ? 5 : 9), k = p.piece('pocket', { cuts: { main: 1 }, drape: false });
        k.from(0, -h).to('foot', [w, -h]).to('right side', [w, 0]).to('top', [0, 0], { hem: 3 }).to('middle', [0, -h], { fold: true }).close();
        const put = [[0, y - h], [w, y - h], [w, y], [0, y]];
        q.mark('pocket', put, { print: true });
        p.pockets = { on: 'apron', ring: put };
        p.step('pocket', 'Turn the top of the pocket in and sew it. Press in the other edges, pin the pocket on its marks, sew round three sides, and once more down its middle to make two of it.', { hems: ['pocket.top'], flat: ['apron'], minutes: 20, shows: ['apron', 'pocket'] });
    }
    p.step('straps', `Fold the ties${o.bib ? ' and the neck strap' : ''} along the middle, right sides together, sew the long side and one end, turn them with a stick and press.`, { minutes: 30, shows: ['tie', ...(o.bib ? ['neck strap'] : [])] });
    if (o.bib) p.step('armholes', 'Turn the curved edges in twice, narrow, clip them where they pull, and sew.', { minutes: 20, shows: ['apron'] });
    p.step('sides', 'Turn the sides in by 2 cm, the raw edge folded under, with the end of a tie caught under each upper corner, and sew. Go over the ties in a square with a cross.', { hems: ['apron.side'], after: ['straps', ...(o.bib ? ['armholes'] : [])], minutes: 20 });
    p.step('top', o.bib ? 'Turn the top in by 3 cm with the ends of the neck strap under its corners, and sew.' : 'Turn the top in and sew it.', { hems: o.bib ? ['apron.top'] : [], after: ['straps'], minutes: 15, shows: ['apron'] });
    p.step('hem', `Turn up the hem by ${cm(o.hem)} cm and sew it.`, { hems: ['apron.hem'], after: ['sides'], minutes: 15 });
}

/** Front and back with a flat bottom made from their corners. y = 0 is the top. */
export function tote(p, b, o) {
    const [W, H, D] = [o.width, o.height, o.depth], w = (W + D) / 2, d = D / 2, low = -(H + d);
    if (!(W > 5 && H > 5) || D >= H) throw new RangeError(`tailor: a bag of ${cm(W)} × ${cm(H)} × ${cm(D)} cm cannot be made this way`);
    p.hang = 'hook';
    for (const side of ['front', 'back']) {
        const s = side === 'front' ? 1 : -1, q = p.piece(side, { cuts: { main: 1 }, stiff: true, match: [0, 0], place: ([x, y]) => [Math.min(x, W / 2), 120 + Math.max(y, -H), s * Math.max(0.05, d - Math.max(0, x - W / 2) - Math.max(0, -H - y))] });
        q.from(0, low).to('bottom', [w - d, low]);
        if (d) q.to('corner up', [w - d, low + d]).to('corner out', [w, low + d]);
        q.to('side', [w, 0]).to('top', [0, 0], { hem: o.hem }).to('middle', [0, low], { fold: true }).close();
        q.mark('handle', [[W / 4, 0], [W / 4, -o.hem]]);
        p.hold(side, near([W / 4, 0], 2));
    }
    p.seam('sides', 'front.side', 'back.side').seam('bottom', 'front.bottom', 'back.bottom');
    if (d) for (const side of ['front', 'back']) p.seam(`corner, ${side}`, `${side}.corner up`, `-${side}.corner out`, { notches: [] });
    p.piece('handle', { cuts: { main: 2 }, drape: false }).from(0, 0).to('end', [10, 0]).to('side', [10, o.handle]).to('other end', [0, o.handle]).to('other side', [0, 0]).close().mark('fold', [[2.5, 0], [2.5, o.handle]]).mark('fold', [[5, 0], [5, o.handle]]).mark('fold', [[7.5, 0], [7.5, o.handle]]);
    if (o.handle < 35) p.faults.push(`A handle of ${cm(o.handle)} cm does not go over an arm: make it 35 cm for the hand, 60 cm for the shoulder`);
    p.step('handles', 'Press both long edges of each handle to the middle line, fold it in half so that four layers lie on each other, and sew along both sides.', { minutes: 20, shows: ['handle'] });
    p.step('sides', 'Lay front and back right sides together and sew the sides and the bottom, but not the cut corners. Neaten the edges.', { sews: ['sides', 'bottom'], minutes: 20 });
    if (d) p.step('corners', 'Pull each cut corner open until the side seam lies on the seam of the bottom, and sew straight across, twice.', { sews: ['corner, front', 'corner, back'], after: ['sides'], minutes: 15 });
    p.step('top', `Turn the top in by ${cm(o.hem)} cm, the raw edge folded under, with the ends of the handles caught under it at their marks. Sew round at both edges, and a square with a cross over each handle.`, { hems: ['front.top', 'back.top'], after: ['handles', 'sides'], minutes: 35 });
}

/** A cover closed by its own back: two pieces that lie over each other. It is a little smaller than the pad, which then fills it. */
export function cushion(p, b, o) {
    const W = o.width - o.snug, H = (o.height || o.width) - o.snug, w = W / 2, over = Math.max(8, Math.min(14, H * 0.28)), half = (H + over) / 2;
    p.hang = 'stuffed';
    const sheet = (name, z, more) => p.piece(name, { cuts: { main: 1 }, match: [0, 0], place: ([x, y]) => [x, 100 + y, z], ...more }).from(0, -H / 2).to('bottom', [w, -H / 2]).to('side', [w, H / 2]).to('top', [0, H / 2]).to('middle', [0, -H / 2], { fold: true }).close();
    sheet('front', 0.6);
    sheet('closed back', -0.6, { only: true });
    p.piece('back', { cuts: { main: 2 }, drape: false }).from(0, 0).to('opening', [w, 0], { hem: 3 }).to('side', [w, half]).to('outer', [0, half]).to('middle', [0, 0], { fold: true }).close();
    p.seam('top edge', 'front.top', 'closed back.top').seam('bottom edge', 'front.bottom', 'closed back.bottom').seam('side edges', 'front.side', 'closed back.side').seam('back to front', 'front.top', 'back.outer', { paper: true });
    p.opening('the slit at the back', 2 * W, { what: 'the pad, pressed together', need: 1.3 * Math.min(o.width, o.height || o.width) }, 'a larger overlap');
    p.needs(1, `pad of ${cm(o.width)} × ${cm(o.height || o.width)} cm`);
    p.step('openings', 'Turn the edge of the opening of both backs in by 3 cm, the raw edge folded under, and sew.', { hems: ['back.opening'], flat: ['back'], minutes: 15 });
    p.step('edges', `Lay the front with its right side up, one back on it with its right side down along the upper edge, the other along the lower edge: they lie over each other by ${cm(over)} cm. Sew all the way round, neaten the edges, cut the corners off close to the seam.`, { sews: ['back to front', 'top edge', 'bottom edge', 'side edges'], after: ['openings'], minutes: 25, shows: ['front', 'back'] });
    p.step('turn', 'Turn it through the opening, push the corners out with a blunt stick, press, and put the pad in.', { after: ['edges'], minutes: 5, shows: ['front'] });
}

/** Two pieces with a dome above, in a knit that is smaller than the head and pulled on. y = 0 is the edge when worn. */
export function hat(p, b, o) {
    if (!p.fabric.knit) p.faults.push(`A hat without a fastening has to stretch over the head, and ${p.fabric.name} does not: take a jersey`);
    const round = b.head * (p.fabric.knit ? 0.93 : 1.04), w = round / 4, straight = b.head * 0.16, dome = b.head * 0.215, cuff = o.cuff;
    for (const side of ['front', 'back']) {
        const q = p.piece(side, { cuts: { main: 1 }, match: [0, 0], place: ([x, y], f) => f.cap((side === 'front' ? x / w : 2 - x / w) * Math.PI / 2, Math.max(0, y), straight + dome, 0.8), clip: cuff ? { bottom: 0 } : null });
        q.from(0, -2 * cuff).to('hem', [w, -2 * cuff], { hem: cuff ? 1 : 2.5 }).to('side', [w, straight]).to('dome', curve([w, straight], [0, 1], [0, straight + dome], [-1, 0], [0.5, 0.45])).to('middle', [0, -2 * cuff], { fold: true }).close();
        if (cuff) q.mark('edge of the hat, fold up', [[0, 0], [w, 0]]).mark('fold in', [[0, -cuff], [w, -cuff]]);
    }
    p.seam('side seam', 'front.side', 'back.side', { notches: [] }).seam('crown', 'front.dome', 'back.dome');
    p.girth('head', round, { least: leastEase('head', p.fabric, b) });
    p.opening('the edge of the hat, pulled', round * (1 + 0.8 * p.fabric.stretch / 100), 'head', 'a cloth that gives more');
    if (b.height < 100) p.notes.push('No cords or ribbons to tie on a baby\'s hat, and nothing sewn on that could come off and be swallowed. Not for sleeping in.');
    p.step('seam', 'Lay both pieces right sides together and sew from the lower edge over the crown to the other lower edge, with a narrow zigzag or an overlock stitch.', { sews: ['side seam', 'crown'], minutes: 15 });
    p.step('hem', cuff ? `Fold the lower edge in along its upper line, so that ${cm(cuff)} cm lie double, sew it loosely, and turn the double edge up to the outside.` : 'Turn the edge in by 2.5 cm and sew it with a stitch that gives.', { hems: ['front.hem', 'back.hem'], after: ['seam'], minutes: 15 });
}

/** Curtains for a rail or rod: as many widths of cloth as the fullness asks for, a tape along the top. */
export function curtain(p, b, o) {
    const each = o.width * o.fullness / o.panels, use = p.fabric.width * (1 - p.fabric.shrink / 200) - 2 - 6, n = Math.max(1, Math.ceil(each / use - 0.02)), w = Math.min(use, each / n), L = o.length, run = o.width / o.panels / n;
    p.hang = 'rail';
    const folds = Math.max(2, Math.round(run / 9)), deep = run / folds / 4 * Math.sqrt(Math.max(0, (w / run) ** 2 - 1));
    const q = p.piece('width', { cuts: { main: n * o.panels }, match: [0, 0], place: ([x, y]) => [0.5 + x / w * run, L + 3 + y, deep * Math.sin(2 * Math.PI * folds * x / w)] });
    q.from(0, -L).to('hem', [w, -L], { hem: o.hem }).to('right', [w, 0], { allow: 3 }).to('top', [0, 0], { hem: 5 }).to('left', [0, -L], { allow: 3 }).close();
    p.hold('width', ([, y]) => y > -0.01);
    if (n > 1) p.seam('widths', 'width.right', '-width.left', { paper: true, notches: [0.25, 0.5, 0.75] });
    p.needs(1, `curtain tape, ${Math.ceil((each * o.panels + 10) / 10) * 10} cm`).needs(Math.ceil(o.width / 8 + o.panels), 'curtain hooks or gliders');
    if (o.fullness < 1.5) p.faults.push(`Cloth of ${cm(o.fullness)} times the width hangs almost flat: take 1.8 to 2.5 times`);
    p.notes.push(`Each of the ${o.panels} curtains is ${n} width${n > 1 ? 's' : ''} of cloth, ${cm(n * w)} cm, drawn in to ${cm(n * run)} cm. Wash the cloth before cutting it, or it will end above the sill.`);
    if (n > 1) p.step('widths', 'Sew the widths of each curtain together, their pattern matched, and neaten the seams. Half a width goes to the outer side.', { sews: ['widths'], minutes: 20 * o.panels });
    p.step('sides', 'Turn the sides in twice by 1.5 cm and sew them.', { after: n > 1 ? ['widths'] : [], minutes: 20 * o.panels, shows: ['width'] });
    p.step('top', 'Turn the top down by 5 cm, lay the tape over the raw edge, and sew it along both of its edges in the same direction, the cords left free at one end.', { hems: ['width.top'], after: ['sides'], minutes: 25 * o.panels });
    p.step('hem', `Draw the cords until the curtain has its width, hang it for a day or two, then turn up ${cm(o.hem)} cm, with the raw edge folded in, and sew the hem.`, { hems: ['width.hem'], after: ['top'], minutes: 30 * o.panels });
}
