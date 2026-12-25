// lib/joinery/makers.js — a shelf, a table, a box and a workbench from their outside sizes. x goes
// along the front, y to the back, z up.

import { movement, sagOf, woodOf } from './wood.js';
import { Work } from './work.js';

const need = (o, keys, what) => { for (const k of keys) if (!(o[k] > 0)) throw new TypeError(`joinery.${what} needs ${keys.join(', ')} in mm; ${k} is ${o[k]}`); };

/**
 * A shelf to stand on the floor or to hang: two sides, a top, a bottom and `shelves` between them.
 * `joint` is 'dado' (grooves that stop before the front), 'dowels' or 'pocket screws'. `back` is a thin
 * sheet in a rabbet, which keeps it from leaning over sideways. `heights` puts the shelves where they
 * are wanted (undersides), `foot` lifts the bottom over a board set back, `lip` [height, thickness] is a strip under
 * each shelf's front, 'auto' where it would sink too far without. `load` is kg to the metre.
 */
export function shelf(options = {}) {
    const { width: W, height: H, depth: D, shelves = 3, thickness: T = 18, wood = 'birch plywood', joint = 'dado', back = 6, heights, foot = 60, lip = 'auto', load = 30, change, name = 'Shelf' } = options;
    need(options, ['width', 'height', 'depth'], 'shelf');
    if (!['dado', 'dowels', 'pocket screws'].includes(joint)) throw new RangeError(`joinery.shelf: '${joint}' is not dado, dowels or pocket screws`);
    if (W < 4 * T || D < 60) throw new RangeError('joinery.shelf: it is too narrow for its boards');
    const w = new Work(name, { wood, change }), deep = D - back, inner = W - 2 * T;
    w.board('left side', { at: [0, 0, 0], size: [T, D, H], grain: 'z' }).board('right side', { at: [W - T, 0, 0], size: [T, D, H], grain: 'z' });
    const low = foot + T, clear = H - T - low, each = (clear - shelves * T) / (shelves + 1);
    if (heights === undefined && each < 40) throw new RangeError(`joinery.shelf: ${shelves} shelves leave ${each.toFixed(0)} mm between them`);
    const rows = [['bottom', foot], ...(heights || Array.from({ length: shelves }, (_, i) => low + each * (i + 1) + T * i)).map((z, i) => [`shelf ${i + 1}`, z]), ['top', H - T]];
    const plain = sagOf({ wood, span: inner, depth: deep, thickness: T, load }), strip = Array.isArray(lip) ? lip : lip === 'auto' && !plain.ok ? [Math.max(30, 2 * T), T] : null;
    for (const [n, z] of rows) {
        w.board(n, { at: [T, 0, z], size: [inner, deep, T], grain: 'x' });
        for (const s of ['left side', 'right side']) {
            if (joint === 'dado') w.dado(s, n, { stop: Math.min(10, D / 10) }); else if (joint === 'dowels') w.dowels(s, n); else w.pocketScrews(s, n, { from: n === 'top' ? '+z' : '-z' });
        }
        // The bottom has a board under its front already, or the floor.
        if (strip && n !== 'bottom') w.board(`strip under ${n}`, { at: [T, 0, z - strip[0]], size: [inner, strip[1], strip[0]], grain: 'x' }).glue(n, `strip under ${n}`);
        if (n !== 'top') w.carries(n, { span: inner, depth: deep, thickness: T, load, lip: n === 'bottom' ? null : strip, foot: n === 'bottom' && foot > 0 });
    }
    if (foot > 0) {
        w.board('plinth', { at: [T, Math.min(30, D / 6), 0], size: [inner, T, foot], grain: 'x' });
        for (const s of ['left side', 'right side']) w.dowels(s, 'plinth', { count: 2 });
        w.glue('bottom', 'plinth');
    }
    if (back) {
        // It lies in a rabbet in the sides, and behind all the rest.
        w.board('back', { at: [T, deep, foot], size: [inner, back, H - foot], grain: 'z', face: 'y', wood: 'birch plywood' });
        for (const s of ['left side', 'right side']) w.dado(s, 'back', { depth: Math.round(T / 2) });
        w.hardware.push({ count: 2 * Math.ceil(H / 150) + 2 * Math.ceil(inner / 150), what: 'screw 3 × 20, for the back' });
    } else w.faults.push('Without a back it leans over sideways: fix it to the wall, or give it a back');
    if (H > 3 * D && H > 700) w.advice = 'It is tall for its depth: fix its top to the wall, or it can be pulled over.';
    w.steps = [
        joint === 'dado' ? 'Rout the grooves in both sides, laid side by side with a stop at the front, and the rabbets for the back.' : joint === 'dowels' ? 'Drill the holes for the dowels, with a jig, from the front edges.' : 'Drill the pockets in the undersides of the shelves, and over the top.',
        'Put it together dry on its back, and measure both diagonals: they are to be alike.',
        ...(strip ? ['Glue the strips under the front edges of the shelves.'] : []),
        joint === 'pocket screws' ? 'Clamp each shelf in its place and drive the screws.' : 'Glue one side: all shelves into it, then the other side on top; clamp at each shelf.',
        ...(foot > 0 ? ['Glue the plinth in under the bottom.'] : []), ...(back ? ['Lay the back in its rabbet while the glue is wet, and screw it down: it sets the corners square.'] : []),
        'Break the edges, sand to 180 and oil or varnish all sides alike.',
    ];
    return w;
}

/** How a top is held on rails that it moves across: buttons in grooves, some every 250 mm. */
function topOn(w, top, rails, along) {
    for (const r of rails) {
        const b = w.get(r), n = Math.max(2, Math.ceil((b.hi[b.grain] - b.lo[b.grain]) / 250));
        w.loose(top, r, `held by ${n} buttons in slots, free to move`, { count: n, what: `wooden button with a screw 4 × 30, for '${r}'` });
        // Slots 10 mm wide, 12 mm under the top; wide enough along the rail for the top's movement where the rail goes across its grain.
        const move = b.grain === along ? 0 : movement(w.get(top).wood, w.get(top).width, w.change), long = 32 + Math.ceil(move / 2) * 2, inside = b.lo[b.face] + b.hi[b.face] < w.get(top).lo[b.face] + w.get(top).hi[b.face] ? 1 : -1;
        for (let i = 0; i < n; i++) {
            const at = [0, 0, b.hi[2] - 22], size = [0, 0, 10], g = b.lo[b.grain] + (b.hi[b.grain] - b.lo[b.grain]) * (i + 0.5) / n;
            at[b.grain] = g - long / 2; size[b.grain] = long;
            size[b.face] = 10; at[b.face] = inside > 0 ? b.hi[b.face] - 10 : b.lo[b.face];
            w.cut(r, bro.cad.box(...size, { at, centered: false }), i ? '' : `${n} slots for buttons: ${long} × 10 mm, 10 deep, 12 under the upper edge`);
        }
    }
}

/**
 * A table: a top of one width, four legs, and rails with mortise and tenon. `leg` is the legs' side,
 * `rail` [height, thickness], `over` how far the top reaches past the legs. The top lies on buttons,
 * since it gets wider and narrower with the seasons and the rails do not.
 */
export function table(options = {}) {
    const { length: L, width: W, height: H = 740, top: T = 25, leg = 60, rail = [90, 22], over = 40, wood = 'oak', load = 40, change, name = 'Table' } = options;
    need(options, ['length', 'width'], 'table');
    if (L < 2 * (over + leg) + 100 || W < 2 * (over + leg) + 100) throw new RangeError('joinery.table: there is no room for rails between its legs');
    const w = new Work(name, { wood, change }), [high, t] = rail, z = H - T, x = [over, L - over - leg], y = [over, W - over - leg], set = Math.max(3, Math.round((leg - t) / 8));
    w.board('top', { at: [0, 0, z], size: [L, W, T], grain: 'x' });
    const legs = [['front left leg', 0, 0], ['front right leg', 1, 0], ['back left leg', 0, 1], ['back right leg', 1, 1]];
    for (const [n, i, j] of legs) w.board(n, { at: [x[i], y[j], 0], size: [leg, leg, z], grain: 'z' });
    // Rails stand a little back from the legs' outer faces.
    for (const [n, j, a, b] of [['front rail', 0, 0, 1], ['back rail', 1, 2, 3]]) { w.board(n, { at: [x[0] + leg, j ? y[1] + leg - set - t : y[0] + set, z - high], size: [x[1] - x[0] - leg, t, high], grain: 'x' }).tenon(legs[a][0], n).tenon(legs[b][0], n); }
    for (const [n, i, a, b] of [['left rail', 0, 0, 2], ['right rail', 1, 1, 3]]) { w.board(n, { at: [i ? x[1] + leg - set - t : x[0] + set, y[0] + leg, z - high], size: [t, y[1] - y[0] - leg, high], grain: 'y' }).tenon(legs[a][0], n).tenon(legs[b][0], n); }
    topOn(w, 'top', ['front rail', 'back rail', 'left rail', 'right rail'], 0);
    // Half of what stands on it goes to each long rail, over the legs' distance.
    w.carries('front rail', { span: x[1] - x[0] - leg, depth: t, thickness: high, load: load / 2 });
    w.steps = [
        'Glue up the top from boards with their heart sides turned in turn, and plane it when it has rested for a week.',
        'Cut the mortises in the legs, two in each upper end, before anything is shaped.',
        'Cut the tenons to fit: they go in by hand, and hold the rail by themselves.',
        'Cut the slots for the buttons in the inner faces of the rails.',
        'Glue the two short ends first, each two legs with a rail, flat on the bench. When they are dry, glue the long rails between them; measure the diagonals.',
        'Turn it over onto its top, set it in the middle, and screw the buttons to the top alone, with 3 mm of room at the long rails.',
        'Oil or varnish the top on both faces alike, or it cups.',
    ];
    if (H - T - high < 600 && H > 650) w.faults.push(`Under the rails there are ${H - T - high} mm: knees want 600`);
    return w;
}

/**
 * An open box: four sides joined at the corners by 'dovetail' or 'box' (straight fingers), and a bottom in
 * a groove. The outside is `length` × `width` × `height`. `parts` divides it along its length.
 */
export function box(options = {}) {
    const { length: L, width: W, height: H, thickness: T = 12, wood = 'oak', joint = 'dovetail', bottom = 6, bottomWood = 'birch plywood', raise = 6, count, change, name = 'Box' } = options;
    need(options, ['length', 'width', 'height'], 'box');
    if (!['dovetail', 'box'].includes(joint)) throw new RangeError(`joinery.box: '${joint}' is not dovetail or box`);
    const w = new Work(name, { wood, change });
    w.board('front', { at: [0, 0, 0], size: [L, T, H], grain: 'x', face: 'y' }).board('back', { at: [0, W - T, 0], size: [L, T, H], grain: 'x', face: 'y' });
    w.board('left', { at: [0, 0, 0], size: [T, W, H], grain: 'y', face: 'x' }).board('right', { at: [L - T, 0, 0], size: [T, W, H], grain: 'y', face: 'x' });
    for (const s of ['left', 'right']) for (const f of ['front', 'back']) { if (joint === 'dovetail') w.dovetail(s, f, { count }); else w.boxJoint(s, f); }
    w.board('bottom', { at: [T, T, raise], size: [L - 2 * T, W - 2 * T, bottom], grain: 'x', face: 'z', wood: bottomWood });
    w.panel('bottom', ['front', 'back', 'left', 'right'], { depth: woodOf(bottomWood).sheet ? Math.max(3, Math.round(T / 2)) : Math.round(T * 0.6) });
    w.steps = [
        joint === 'dovetail' ? 'Saw the tails in the left and right sides; mark the pins on front and back from them with a knife, and chop them out.' : 'Cut the fingers of all four sides on the table saw with a jig, or with a router.',
        `Rout the groove for the bottom in all four sides, ${raise} mm above the lower edge. It stops within the corners and is not seen from outside.`,
        'Sand the insides, which are hard to reach later. Put it together dry with its bottom.',
        `Glue the corners alone. The bottom lies loose in its groove${woodOf(bottomWood).sheet ? '' : ', to move with the seasons'}. Clamp, and measure the diagonals.`,
        'Plane the ends of the joints flush, and oil.',
    ];
    return w;
}

/**
 * A workbench: a thick top, two end frames with through tenons, long stretchers that come off again
 * (barrel nuts and bolts), and a shelf of loose boards low down. The legs are flush with the top's front, to
 * clamp work against. `dogs`: holes of 19 mm in a row along the front.
 */
export function workbench(options = {}) {
    const { length: L = 1800, width: W = 600, height: H = 870, top: T = 70, leg = 90, rail = [120, 45], over = 250, low = 150, dogs = true, wood = 'beech', load = 150, change, name = 'Workbench' } = options, [high, t] = rail;
    if (L < 2 * (over + leg) + 200 || W < 2 * leg + 150 || H < T + high * 2 + low) throw new RangeError('joinery.workbench: it is too small for its legs and rails');
    const w = new Work(name, { wood, change }), z = H - T, x = [over, L - over - leg], y = [0, W - leg];
    w.board('top', { at: [0, 0, z], size: [L, W, T], grain: 'x' });
    for (const [side, i] of [['left', 0], ['right', 1]]) {
        const f = `${side} front leg`, b = `${side} back leg`;
        w.board(f, { at: [x[i], y[0], 0], size: [leg, leg, z], grain: 'z' }).board(b, { at: [x[i], y[1], 0], size: [leg, leg, z], grain: 'z' });
        for (const [n, at] of [[`${side} upper rail`, z - high], [`${side} lower rail`, low]]) w.board(n, { at: [x[i] + (leg - t) / 2, leg, at], size: [t, W - 2 * leg, high], grain: 'y' }).tenon(f, n, { through: true }).tenon(b, n, { through: true });
    }
    // Long rails stand above the lower end rails, so that the bolts go past the tenons there.
    const up = low + high + 10;
    for (const [n, j] of [['front stretcher', 0], ['back stretcher', 1]]) {
        w.board(n, { at: [x[0] + leg, y[j] + (leg - t) / 2, up], size: [x[1] - x[0] - leg, t, high], grain: 'x' });
        for (const s of ['left', 'right']) {
            const l = `${s} ${j ? 'back' : 'front'} leg`, m = [s === 'left' ? x[0] : x[1] + leg, y[j] + leg / 2, up + high / 2], way = s === 'left' ? [1, 0, 0] : [-1, 0, 0], end = leg + 80;
            w.tenon(l, n, { depth: 20 });
            // A bolt through the leg into a barrel nut across the stretcher; the head is let in.
            const bolt = bro.cad.cylinder(5.5, end + 20, { at: m, axis: way });
            w.cut(l, bolt.add(bro.cad.cylinder(14, 12, { at: m, axis: way })), `a bolt's hole for ${n}: 11 mm, its head let in 28 mm wide and 12 deep, ${Math.round(up + high / 2)} from the floor`);
            w.cut(n, bolt.add(bro.cad.cylinder(8, t + 10, { at: [m[0] + way[0] * end, m[1] - t / 2 - 5, m[2]], axis: [0, 1, 0] })), `for the bolt at ${l}: 11 mm into the end, and 16 mm across for its nut, 80 from the shoulder`);
            w.get(l).marks.push(() => 'no glue in the stretcher\'s mortise');
        }
    }
    for (const j of w.joints) if (/stretcher/.test(j.b)) j.glued = false;
    w.hardware.push({ count: 4, what: 'bolt M10 × 180 with a barrel nut 16 mm and a washer' });
    // Loose boards lie on the lower end rails, with room between them.
    const span = x[1] - x[0] + leg - 2 * ((leg - t) / 2), n = Math.max(2, Math.floor((W - 2 * leg) / 110)), each = (W - 2 * leg - 4) / n - 5;
    for (let i = 0; i < n; i++) w.board(`shelf board ${i + 1}`, { at: [x[0] + (leg - t) / 2, leg + 4 + i * (each + 5), low + high], size: [span, each, 25], grain: 'x', wood: 'spruce' }).loose('left lower rail', `shelf board ${i + 1}`, 'lies loose').loose('right lower rail', `shelf board ${i + 1}`, 'lies loose').carries(`shelf board ${i + 1}`, { span: x[1] - x[0] - t, depth: each, thickness: 25, load: 10 });
    for (const s of ['left', 'right']) w.loose('top', `${s} upper rail`, 'held by two screws from below, the one behind in a slot', { count: 2, what: `coach screw M10 × ${high + 40}, for '${s} upper rail'` });
    if (dogs) for (let k = 60 + 9.5, i = 0; k < L - 60; k += 120, i++) w.cut('top', bro.cad.cylinder(9.5, T + 2, { at: [k, 60, z - 1] }), i ? '' : 'holes for bench dogs: 19 mm through, 60 from the front, the first 69.5 from the left, then every 120');
    w.carries('top', { span: x[1] - x[0], depth: W, thickness: T, load });
    w.steps = [
        `Glue the top up from strips on edge, ${T} mm high, the grain all one way; plane it when it is dry.`,
        'Chop the mortises through the legs from both faces.',
        'Glue the two end frames, a wedge in each tenon from outside; check that they do not wind.',
        'Bore for the bolts with the stretchers standing in their mortises. No glue there: it comes apart to be moved.',
        'Bolt the stretchers between the end frames, and lay the shelf boards on the lower rails.',
        'Lay the top on, flush with the front of the legs. Screw it from below: tight at the front, in slots at the back, so that it moves backward.',
        ...(dogs ? ['Bore the holes for the dogs upright, along the front.'] : []), 'Flatten the top once more where it stands, and oil it.',
    ];
    return w;
}
