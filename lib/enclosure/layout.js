// lib/enclosure/layout.js — what goes into a case, where it stands, and the openings that its
// ports need. z = 0 is the underside of the case, x and y are those that parts are placed in.

import { boardNamed, PLUGS } from './boards.js';

export const SIDES = ['front', 'right', 'back', 'left'];
const isNum = (v) => typeof v === 'number' && Number.isFinite(v);
const size3 = (v, what) => { if (!Array.isArray(v) || v.length !== 3 || !v.every((k) => isNum(k) && k > 0)) throw new TypeError(`enclosure: ${what} is [width, depth, height] in mm`); return v; };

/** A side of the case as a plane: x to the right for one who looks at it, y up (away from him on the lid), the normal toward him. */
export function planeOf(side, outer, top) {
    if (side === 'front') return { origin: [0, outer.lo[1], 0], x: [1, 0, 0], normal: [0, -1, 0] };
    if (side === 'right') return { origin: [outer.hi[0], 0, 0], x: [0, 1, 0], normal: [1, 0, 0] };
    if (side === 'back') return { origin: [0, outer.hi[1], 0], x: [-1, 0, 0], normal: [0, 1, 0] };
    if (side === 'left') return { origin: [outer.lo[0], 0, 0], x: [0, -1, 0], normal: [-1, 0, 0] };
    if (side === 'lid') return { origin: [0, 0, top], x: [1, 0, 0], normal: [0, 0, 1] };
    if (side === 'floor') return { origin: [0, 0, 0], x: [1, 0, 0], normal: [0, 0, -1] };
    throw new RangeError(`enclosure: '${side}' is not a side: front, right, back, left, lid, floor`);
}
/** Where a place is on a side: [across, up] in `planeOf`'s directions. */
export const across = (side, x, y) => (side === 'front' ? x : side === 'back' ? -x : side === 'right' ? y : -y);

/**
 * A part as it was asked for made whole. Its own coordinates: x and y from its corner, z = 0 at
 * the top of a board, or at the foot of what is no board.
 */
export function thingOf(given, i) {
    const o = typeof given === 'string' ? { board: given } : { ...given }, b = o.board ? boardNamed(o.board) : {};
    if (o.solid && o.solid.solid) o.solid = o.solid.solid;
    const size = size3(o.size || b.size || (o.solid && o.solid.bounds.size), `the size of part ${i + 1}${o.name ? `, '${o.name}',` : ''}`), holes = o.holes || b.holes, board = !!(holes || b.size || o.flat);
    const turn = ((o.turn || 0) % 360 + 360) % 360;
    if (turn % 90) throw new RangeError('enclosure: a part is turned by 0, 90, 180 or 270 degrees');
    const t = {
        name: o.name || b.board || `part ${i + 1}`, size, board, turn: turn / 90, at: o.at || null, solid: o.solid || null, memory: !!b.memory, watts: o.watts === undefined ? b.watts || 0 : o.watts,
        under: o.under === undefined ? b.under || 0 : o.under, holes: holes || null, hold: o.hold || (holes ? 'screws' : 'fence'), lift: o.lift, color: o.color,
        blocks: [...(b.blocks || []), ...(o.blocks || [])].map((k) => (Array.isArray(k) ? { name: k[0], lo: [k[1], k[2], 0], hi: [k[1] + k[3], k[2] + k[4], k[5]] } : { name: k.name || 'block', lo: [k.at[0], k.at[1], k.at[2] || 0], hi: [k.at[0] + k.size[0], k.at[1] + k.size[1], (k.at[2] || 0) + k.size[2]] })),
        ports: [...(b.ports || []), ...(o.ports || [])].filter((p) => !(o.without || []).includes(p.name)).map((p, k) => portOf(p, k, o.name || b.board)),
    };
    if (holes && !(holes.diameter > 0 && Array.isArray(holes.at))) throw new TypeError(`enclosure: the holes of '${t.name}' are { diameter, at: [[x, y], ...], screw }`);
    if (!['screws', 'snaps', 'fence', 'none'].includes(t.hold)) throw new RangeError(`enclosure: '${t.name}' is held by screws, snaps, fence or none, not '${t.hold}'`);
    if (!holes && (t.hold === 'screws' || t.hold === 'snaps')) throw new RangeError(`enclosure: '${t.name}' has no holes to be held at; give \`holes\`, or \`hold: 'fence'\``);
    // The box of the part's body, below z = 0 for a board.
    t.body = { name: 'body', lo: [0, 0, board ? -size[2] : 0], hi: [size[0], size[1], board ? 0 : size[2]] };
    return t;
}

function portOf(p, i, of) {
    const name = p.name || p.plug || `opening ${i + 1}`, plug = p.plug ? PLUGS[p.plug] : null;
    if (p.plug && !plug) throw new RangeError(`enclosure: '${p.plug}' is not a plug that is known: ${Object.keys(PLUGS).join(', ')}; or give the opening's \`size\` or \`diameter\``);
    if (![...SIDES, 'top', 'bottom'].includes(p.side)) throw new RangeError(`enclosure: port '${name}'${of ? ` of '${of}'` : ''} needs a side: ${SIDES.join(', ')}, top or bottom`);
    const size = p.diameter ? [p.diameter, p.diameter] : p.size || (plug && plug.mouth);
    if (!size) throw new TypeError(`enclosure: port '${name}' needs a plug, a size or a diameter`);
    return { name, side: p.side, at: p.at, out: p.out || 0, deep: p.deep || 0, z: p.z === undefined ? size[1] / 2 : p.z, size, round: !!(p.diameter || (plug && plug.round)), boot: p.boot || (plug && plug.boot) || null, slack: p.slack === undefined ? (plug ? plug.slack : Infinity) : p.slack, chamfer: p.chamfer };
}

/** A place of a part in the case, with the part turned and put where it goes. */
export function put(t, [x, y]) {
    const [w, d] = t.size, [u, v] = [[x, y], [d - y, x], [w - x, d - y], [y, w - x]][t.turn];
    return [t.at[0] + u, t.at[1] + v];
}
/** A box of a part in the case. */
export function boxOf(t, b) {
    const p = put(t, b.lo), q = put(t, b.hi), z = t.zero;
    return { name: b.name, lo: [Math.min(p[0], q[0]), Math.min(p[1], q[1]), z + b.lo[2]], hi: [Math.max(p[0], q[0]), Math.max(p[1], q[1]), z + b.hi[2]] };
}
// The connector of a port, which stands on the board and out over its edge.
function connector(t, p) {
    const [w, d] = t.size, h = p.size[0] / 2, z = [p.z - p.size[1] / 2, p.z + p.size[1] / 2];
    const [lo, hi] = { front: [[p.at - h, -p.out], [p.at + h, p.deep]], back: [[p.at - h, d - p.deep], [p.at + h, d + p.out]], left: [[-p.out, p.at - h], [p.deep, p.at + h]], right: [[w - p.deep, p.at - h], [w + p.out, p.at + h]] }[p.side];
    return { name: p.name, lo: [...lo, z[0]], hi: [...hi, z[1]] };
}
const middleOf = (t, p) => { const [w, d] = t.size; return { front: [p.at, -p.out], back: [p.at, d + p.out], left: [-p.out, p.at], right: [w + p.out, p.at] }[p.side]; };

// Do two openings of a side leave less than `rib` between them?
const meet = (a, b, rib) => Math.abs(a.u - b.u) < (a.w + b.w) / 2 + rib && a.z - a.h / 2 < b.z + b.h / 2 + b.peak + rib && b.z - b.h / 2 < a.z + a.h / 2 + a.peak + rib;

/**
 * Where all is: { things, boxes, cavity, outer, openings, height }. `clear` is the room that the lid
 * wants at each side, `lip` how far it reaches down into the case, `post` the side of a corner post.
 */
export function layOut(things, { wall, floor, lid, gap, room, play, bridge, clear, lip, post, least }) {
    let row = 0;
    for (const t of things) {
        const wide = t.turn % 2 ? t.size[1] : t.size[0];
        if (!t.at) t.at = [row, 0];
        row = Math.max(row, t.at[0] + wide + 2 * gap + 4);
        // A board stands clear of what is under it, and high enough for the plugs' grips to pass over the floor.
        const need = t.ports.filter((p) => SIDES.includes(p.side) && p.boot).map((p) => p.boot[1] / 2 + play - p.z - t.size[2]);
        t.stand = t.lift !== undefined ? t.lift : t.board ? Math.max(3, t.under + 1, ...need) : 0;
        t.zero = floor + t.stand + (t.board ? t.size[2] : 0);
        for (const p of t.ports) {
            p.whole = !SIDES.includes(p.side);
            p.wall = p.whole ? (p.side === 'top' ? 'lid' : 'floor') : SIDES[(SIDES.indexOf(p.side) + t.turn) % 4];
            p.mouth = p.whole ? put(t, p.at) : put(t, middleOf(t, p));
        }
        t.boxes = [boxOf(t, t.body), ...t.blocks.map((b) => boxOf(t, b)), ...t.ports.filter((p) => !p.whole && p.deep).map((p) => boxOf(t, connector(t, p)))];
    }

    // The room inside: round the parts with a gap, round what sticks out with half a millimetre, and as the lid wants it.
    const cavity = { lo: [Infinity, Infinity], hi: [-Infinity, -Infinity] };
    const reach = (x, y, by) => { const want = { left: x[0] - Math.max(by, clear.left), front: y[0] - Math.max(by, clear.front), right: x[1] + Math.max(by, clear.right), back: y[1] + Math.max(by, clear.back) }; cavity.lo = [Math.min(cavity.lo[0], want.left), Math.min(cavity.lo[1], want.front)]; cavity.hi = [Math.max(cavity.hi[0], want.right), Math.max(cavity.hi[1], want.back)]; };
    for (const t of things) t.boxes.forEach((b, i) => reach([b.lo[0], b.hi[0]], [b.lo[1], b.hi[1]], i ? 0.5 : gap));
    // Posts in the corners: the case grows, at the side where it takes less and where no port is moved away from its wall.
    if (post) {
        const boxes = things.flatMap((t) => t.boxes), ported = new Set(things.flatMap((t) => t.ports.map((p) => p.wall)));
        for (let round = 0; round < 8; round++) {
            let moved = false;
            for (const [sx, sy] of [[0, 0], [1, 0], [0, 1], [1, 1]]) for (const b of boxes) {
                const ox = sx ? b.hi[0] - (cavity.hi[0] - post) : cavity.lo[0] + post - b.lo[0], oy = sy ? b.hi[1] - (cavity.hi[1] - post) : cavity.lo[1] + post - b.lo[1];
                if (ox <= -0.3 + 1e-9 || oy <= -0.3 + 1e-9) continue;
                const cx = ox + 0.3 + (ported.has(sx ? 'right' : 'left') ? 100 : 0), cy = oy + 0.3 + (ported.has(sy ? 'back' : 'front') ? 100 : 0);
                if (cx < cy) { if (sx) cavity.hi[0] += ox + 0.3; else cavity.lo[0] -= ox + 0.3; } else if (sy) cavity.hi[1] += oy + 0.3; else cavity.lo[1] -= oy + 0.3;
                moved = true;
            }
            if (!moved) break;
        }
    }
    const outer = { lo: cavity.lo.map((v) => v - wall), hi: cavity.hi.map((v) => v + wall) };

    // Openings: as large as the connector where the plug's grip can stay outside, else as large as the grip.
    let openings = [];
    for (const t of things) for (const p of t.ports) {
        const [x, y] = p.mouth, side = { front: y - outer.lo[1], back: outer.hi[1] - y, left: x - outer.lo[0], right: outer.hi[0] - x }[p.wall];
        const buried = p.whole ? 0 : side, large = p.boot && buried > p.slack, [w, h] = (large ? p.boot.map((v, k) => Math.max(v, p.size[k])) : p.size).map((v) => v + 2 * play);
        p.buried = buried;
        openings.push({ name: p.name, of: t.name, side: p.wall, u: p.whole ? x : across(p.wall, x, y), z: p.whole ? (p.wall === 'floor' ? -y : y) : t.zero + p.z, w, h, round: p.round, chamfer: p.chamfer, whole: p.whole, peak: 0, ports: [p] });
    }
    // What is wider than a bridge gets a roof of 45 degrees at both ends, so that it prints without supports.
    const roof = (o) => { o.peak = !o.whole && !o.round && o.w > bridge ? (o.w - bridge) / 2 : 0; return o; };
    openings.forEach(roof);
    for (let i = 0; i < openings.length; i++) for (let j = i + 1; j < openings.length; j++) {
        const a = openings[i], b = openings[j];
        if (a.side !== b.side || !meet(a, b, 1.2)) continue;
        const l = Math.min(a.u - a.w / 2, b.u - b.w / 2), r = Math.max(a.u + a.w / 2, b.u + b.w / 2), d = Math.min(a.z - a.h / 2, b.z - b.h / 2), u = Math.max(a.z + a.h / 2, b.z + b.h / 2);
        openings.splice(j, 1);
        openings[i] = roof({ ...a, name: `${a.name} and ${b.name}`, u: (l + r) / 2, w: r - l, z: (d + u) / 2, h: u - d, round: false, ports: [...a.ports, ...b.ports] });
        i = -1;
        break;
    }

    // As low as it can be: room over the parts, the lid's lip clear of what is near a wall and of the openings.
    let height = Math.max(floor + least, ...openings.filter((o) => !o.whole).map((o) => o.z + o.h / 2 + o.peak + 1.2 + lip));
    for (const t of things) for (const b of t.boxes) {
        const near = b.lo[0] < cavity.lo[0] + 2 || b.lo[1] < cavity.lo[1] + 2 || b.hi[0] > cavity.hi[0] - 2 || b.hi[1] > cavity.hi[1] - 2;
        height = Math.max(height, b.hi[2] + room, near ? b.hi[2] + lip + 0.5 : 0);
    }
    return { things, cavity, outer, openings, height, lid };
}

/** A part as a solid in its place. With `up`, all that it goes through on its way in from above, to that height. */
export function solidOf(t, up) {
    const { cad } = bro;
    if (t.solid && up === undefined) {
        const { min } = t.solid.bounds, own = t.solid.move(-min[0], -min[1], -min[2]), [w, d] = t.size, turned = t.turn ? own.rotate('z', 90 * t.turn).move(...[[0, 0, 0], [d, 0, 0], [w, d, 0], [0, w, 0]][t.turn]) : own;
        return turned.move(t.at[0], t.at[1], t.zero - (t.board ? t.size[2] : 0));
    }
    const [body, ...rest] = t.boxes, block = (b) => cad.box(b.hi[0] - b.lo[0], b.hi[1] - b.lo[1], (up === undefined ? b.hi[2] : up) - b.lo[2], { at: b.lo, centered: false, name: b.name });
    let plate = cad.rect(body.hi[0] - body.lo[0], body.hi[1] - body.lo[1], { at: body.lo.slice(0, 2), corner: true });
    if (t.holes) plate = plate.with(...t.holes.at.map((h) => cad.circle(t.holes.diameter / 2, { at: put(t, h) })));
    const main = cad.extrude(plate, { from: body.lo[2], to: up === undefined ? body.hi[2] : up, name: 'board' });
    return rest.length ? cad.union(main, ...rest.map(block)) : main;
}

/** The plugs of a part as they are in use, from its mouth as far off as `slack` out of the case: [{ name, solid }]. */
export function plugsOf(t, long = 25) {
    return t.ports.filter((p) => !p.whole && p.boot).map((p) => {
        const [w, h] = p.boot, z = t.zero + p.z, [x, y] = p.mouth, from = Math.min(p.slack, 100), n = { front: [0, -1], back: [0, 1], left: [-1, 0], right: [1, 0] }[p.wall], a = [x + n[0] * from, y + n[1] * from], b = [x + n[0] * (from + long), y + n[1] * (from + long)];
        const lo = [Math.min(a[0], b[0]) - (n[0] ? 0 : w / 2), Math.min(a[1], b[1]) - (n[1] ? 0 : w / 2)], hi = [Math.max(a[0], b[0]) + (n[0] ? 0 : w / 2), Math.max(a[1], b[1]) + (n[1] ? 0 : w / 2)];
        const solid = p.round ? bro.cad.cylinder(w / 2, long, { at: [...a, z], axis: [...n, 0] }) : bro.cad.box(hi[0] - lo[0], hi[1] - lo[1], h, { at: [...lo, z - h / 2], centered: false });
        return { name: p.name, port: p, solid };
    });
}
