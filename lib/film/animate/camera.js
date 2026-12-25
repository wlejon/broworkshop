// camera.js — an eye over a drawn place with depth: near things pass quicker than far ones.
//
//   const eye = createCamera([[0, { x: 0, y: -300, zoom: 1 }], [3, { x: 120, y: -330, zoom: 1.4 }, { time: 2 }]]);
//   drawLayers(ctx, { width, height }, eye(t), [
//       { depth: 0.1, draw: sky }, { depth: 0.5, draw: houses }, { depth: 1, draw: people }, { depth: 1.3, draw: grass },
//   ]);
//
// Places are those of the play, in its own lengths: 1920 of them across the picture at zoom 1; `x`, `y` is what is in its middle.

import { track } from './motion.js';
import { waver } from '/lib/draw/line.js';

const flat = ({ x = 0, y = -300, zoom = 1 }) => [x, y, Math.log(zoom)];

/** A camera through keys [second, { x, y, zoom }, { time }]: it leaves softly and does not go past. `drift` lengths of a hand that is not quite still. */
export function createCamera(keys, { drift = 0, seed = 1 } = {}) {
    const at = track(keys.map(([t, v, how]) => [t, flat(v), { time: 1.2, ...how }]), { wind: 0, over: 0 });
    return (t) => { const [x, y, z] = at(t); return { x: x + drift * waver(t * 0.4, seed), y: y + drift * 0.6 * waver(t * 0.33, seed + 1), zoom: Math.exp(z) }; };
}

const SIZES = { wide: 1.02, full: 0.86, medium: 0.56, close: 0.34 };

/**
 * The view that frames some people as they are at `t`: `size` 'wide', 'full' (head to foot), 'medium' or 'close'.
 * More than one are all in it, however close. `low` is what part of the picture's height is kept free at its foot, for captions.
 */
export function frameOn(play, t, names = Object.keys(play.people), size = 'medium', { low = 0.16, ahead = 0.1 } = {}) {
    if (!SIZES[size]) throw new Error(`animate: no size "${size}": ${Object.keys(SIZES).join(', ')}`);
    const now = play.at(t), all = names.map((n) => ({ p: now.people[n], body: play.people[n] })), xs = all.map((a) => a.p.x);
    const top = Math.min(...all.map((a) => a.p.eyes[1] - (a.body.tall - a.body.eyes))) - 26, tall = Math.max(...all.map((a) => a.body.tall));
    // As much of them as the size says, from the top of the head down.
    const high = tall * SIZES[size] * (1 / (1 - low)), across = Math.max(...xs) - Math.min(...xs) + (size === 'close' ? 190 : 300), need = Math.max(high, across * 9 / 16), zoom = 1080 / need;
    // One alone has room before the face.
    const x = (Math.max(...xs) + Math.min(...xs)) / 2 + (all.length === 1 ? Math.sin(all[0].p.yaw) * ahead * need * 16 / 9 : 0);
    return { x, y: top + need / 2, zoom };
}

/** A context set to a layer: what is drawn at x, y after it is where it is in the play. */
export function toLayer(ctx, { width, height }, { x, y, zoom }, depth = 1) {
    // Far things grow less as the eye goes nearer, and go by more slowly. All meet where the eye is at rest, 0, -300.
    const k = width / 1920 * zoom ** Math.min(1.15, 0.25 + 0.75 * depth);
    ctx.translate(width / 2, height / 2);
    ctx.scale(k, k);
    ctx.translate(-x * depth, 300 - (y + 300) * depth);
}

/** Layers from far to near: [{ depth, draw(ctx, eye) }], each drawn in the play's lengths. */
export function drawLayers(ctx, size, eye, layers) {
    for (const { depth = 1, draw } of layers) { ctx.save(); toLayer(ctx, size, eye, depth); draw(ctx, eye); ctx.restore(); }
}

/** `paint(ctx)` once into a picture of its own over [x, y, wide, high] in the play's lengths, `fine` pixels for each: (ctx) → draws it there. */
export function painted([x, y, wide, high], paint, fine = 1) {
    let c = null;
    return (ctx) => {
        if (!c) {
            c = new OffscreenCanvas(Math.ceil(wide * fine), Math.ceil(high * fine));
            const q = c.getContext('2d');
            q.scale(fine, fine);
            q.translate(-x, -y);
            paint(q);
        }
        ctx.drawImage(c, x, y, wide, high);
    };
}
