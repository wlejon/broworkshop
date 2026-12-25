// stage.js — one place, and a camera that is set up in it as often as a scene is cut.
//
//   import { createStage, createShots, unheard } from '/lib/draw/stage.js';
//   const shots = createShots([
//       { at: 0, name: 'the hill', cam: [[0, [0, -600, 2300]], [6, [-300, -330, 1920]]] },     // seconds of the shot, [x, y, wide]
//       { at: 6.5, name: 'he sits', cam: [-300, -200, 900] },
//       { at: 11, name: 'the page', draw: thePage },                                            // a picture of its own
//   ], { until: 20 });
//   const stage = createStage({ width: 1920, height: 1080, home: [0, -300] });
//   const { shot, u } = shots.at(t); stage.look(shot.cam(u));
//   stage.on(ctx, 0.3); ctx.drawImage(hills, -1600, -1025);      // a layer far off: it goes by slower, and grows less
//   stage.on(ctx); figure.draw(ctx, pose, { x: -300, y: 0, scale: 0.8, line: stage.line });
//   stage.to([-130, -330]);                                      // where that is on the page, for a light
//
// Everybody's film is one length of time in one place: where they are, what they hold and what they
// feel are functions of the time, and a cut changes only who is looking. So nobody jumps at a cut, and a
// shot may be moved, or made longer, without anything in it being typed again.
//
// `wide` is how much of the place the picture takes in, in the place's own lengths. `deep` is how a
// layer goes with the camera: 1 as the actors do, 0 not at all, as the sky, more than 1 before them.
// What has a depth of its own, a bird over fields, is put with place([x, y, z]) instead: [X, Y, px a length].
import { keys } from '/lib/draw/move.js';

/**
 * `width` and `height` are the picture's px; `home` is where the camera stands when all the layers lie
 * as they were painted, and `wide` how much it takes in there: a small draft of a film is then the same film.
 */
export function createStage({ width, height, home = [0, 0], wide: usual = width, eye = 2400, level = 0 }) {
    let x = home[0], y = home[1], z = 1; const px = width / usual;
    const at = (deep) => { const k = px * (1 + (z - 1) * deep); return [k, width / 2 - (home[0] + (x - home[0]) * deep) * k, height / 2 - (home[1] + (y - home[1]) * deep) * k]; };
    return {
        look([cx, cy, wide = usual]) { x = cx; y = cy; z = usual / wide; },
        /** From here on this canvas is drawn on in the place's own lengths. */
        on(ctx, deep = 1) { const [k, dx, dy] = at(deep); ctx.setTransform(k, 0, 0, k, dx, dy); return ctx; },
        /** Where a place is on the page. */
        to([a, b], deep = 1) { const [k, dx, dy] = at(deep); return [a * k + dx, b * k + dy]; },
        /** Where a place with depth is on the page, z toward us, and how many px a length is there: `eye` is how far off we stand from the actors, `level` the height of the horizon. */
        place([a, b, c]) { const s = eye / Math.max(eye * 0.04, eye - c), k = px * z; return [width / 2 + (a - x) * s * k, height / 2 + (level + (b - level) * s - y) * k, s * k]; },
        /** How many px one of its lengths is. */
        size: (deep = 1) => at(deep)[0],
        /** The pen for this distance: nearer, a line is thicker, but not as much as what it goes round. */
        get line() { return z ** -0.45; },
        /** Is any of it in the picture? `reach` is how far a thing goes from its middle. */
        sees([a, b], reach = 0, deep = 1) { const [u, v] = this.to([a, b], deep), r = reach * at(deep)[0]; return u > -r && u < width + r && v > -r && v < height + r; },
    };
}

/** Shots in their order, each from its `at` to the next one's. */
export function createShots(list, { until }) {
    const all = list.map((s, i) => {
        const to = list[i + 1]?.at ?? until;
        if (!(to > s.at)) throw new Error(`shot '${s.name}' at ${s.at} s ends at ${to} s: shots go in the order of their time`);
        return { ...s, to, long: to - s.at, cam: !s.cam ? null : typeof s.cam[0] === 'number' ? () => s.cam : keys(s.cam) };
    });
    return { list: all, until, at(t) { let s = all[0]; for (const q of all) if (q.at <= t) s = q; return { shot: s, u: t - s.at }; } };
}

/**
 * What is seen to happen and is not heard: of `seen` [{ at, what }], those with no sound of `heard`
 * [{ at }] within `near` s. With `shots`, only what a shot shows counts, `shows(shot, one)` saying which.
 */
export function unheard(seen, heard, { near = 0.09, shots = null, shows = () => true } = {}) {
    return seen.filter((s) => (!shots || shows(shots.at(s.at).shot, s)) && !heard.some((h) => Math.abs(h.at - s.at) <= near));
}
