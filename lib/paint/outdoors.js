// outdoors.js — more places for a picture to happen in, made as those of places.js are: a farmyard, a park, a beach, a wood, a
// mountain path, a garden, a river bank, a market, a station platform, a rooftop, a harvest field, and the inside of a church.
//
//   const at = OUTDOORS.park({ width: 1200, height: 840, hour: airOf(HOURS.afternoon, { season: 'autumn' }) });      // weather.js
//
// Each is a kit() (an eye, colours by the hour, the season and how far away a thing is) and a list of what stands there. What stands is
// { z, shape, paint(p) }: how far away it is, [name, outline, colour, edges] for the plan or null, and its painting; the far ones are painted first.
// A tree gives its `stem` besides, a lamp its `light` and a house its lit `panes`, for weather.js.
// A place of your own is the same: see `farmyard`. `near` { door: [across, away], ... } are the places beside what words name in it,
// and `afloat` one on its water, for ducks and boats. One that is `paved` shines in the rain, and its `lights` [across, up, away] with it.
import { box, ellipse } from '/lib/paint/plan.js';
import { blockIn, dabs, grade, grouped } from '/lib/paint/passage.js';
import { sizeOf } from '/lib/paint/form.js';
import { between } from '/lib/paint/palette.js';
import { barrel, bench, crate } from '/lib/paint/furniture.js';
import { person, paintPerson } from '/lib/paint/person.js';
import { solid } from '/lib/paint/solid.js';
import { clipped, ground, placeIn, room, slab, wall } from '/lib/paint/space.js';
import { body, cobbles, cottage, crownOf, eyeFor, houseFront, housesOn, jambNear, lamp, lantern, paintBoat, hullOf, skyOver, tinted, tree, treeNear } from '/lib/paint/places.js';
import { LEAVES, faded, landOf, pageOf, strewn } from '/lib/paint/weather.js';
import { chance, waver } from '/lib/draw/line.js';

const SPOTS = [[-0.6, 4.2], [0.75, 4.8], [-1.75, 5.5], [1.9, 5], [-2.6, 4.7]], WALK = [[-0.3, 4.2], [0.32, 4.15]], SIT = { make: () => bench({ wide: 1.3 }), looks: { bench: '#6d4d38' } }, BOX = { make: () => crate(), looks: { crate: '#8a6c4a' } };
const seen = (o, n = 40) => o.length > 2 && Math.abs(sizeOf(o)) > n;

/** What every place out of doors is made with: the eye, `t` colours by the hour, `fade(z)` the same so far away, `land` the ground's, and things that stand on it. */
export function kit({ width: W, height: H, hour, eye = {}, framed = false }, base = {}) {
    const cam = eyeFor({ width: W, height: H }, { ...base, ...eye }), page = [W, H], t = tinted(hour), fade = faded(hour, t), land = landOf(hour, t), y0 = cam.horizon, k = H / 840, edge = pageOf(page), snow = !!hour.snow;
    /** Something flat standing on the ground from one place [across, away] to another, `h` high from `up`: an outline. */
    const upright = ([a, b], [c, d], h, up = 0) => clipped([cam.at([a, up + h, b]), cam.at([c, up + h, d]), cam.at([c, up, d]), cam.at([a, up, b])], edge), on = (places, up = 0) => ground(cam, places, page, up), flat = (p, o, c, more) => (seen(o) ? slab(p, o, c, more) : null);
    /** Who keeps a stall, seen over its table: one of the place, not of the sentence. */
    const keeper = (p, [x, z], seed) => {
        const who = placeIn(cam, person({ called: 'keeper', age: 34 + 9 * seed % 30, wear: ['shirt', 'trousers', 'apron', ...(seed % 2 ? ['cap'] : [])], head: { hair: seed % 2 ? 'short' : 'bun' } }), { at: [x, z], face: x > 0 ? -0.35 : 0.35 }), [u] = cam.at([x, 0, z]);
        if (u < -40 || u > W + 40) return;
        const looks = { skin: ['#c48e6c', '#b57c58', '#d5a688'][seed % 3], hair: ['#4a332a', '#6d4a30'][seed % 2], shirt: ['#8a9aa6', '#b5684a', '#c9b27e'][seed % 3], trousers: '#4a4658', apron: '#e2d9c4', cap: '#6b6052', shoe: '#33282a' }, c = fade(z);
        p.use({ medium: 'gouache', brush: 'filbert', layer: 'what stands there' });
        paintPerson(p, solid(who.parts, { cells: 150, within: [-20, -20, W + 40, H + 40] }), who, { looks: Object.fromEntries(Object.entries(looks).map(([k2, v]) => [k2, c(v)])), light: hour.light, dark: between(['#241c22', hour.shade], 0.35), warm: hour.warm, seed, broad: 1.2 });
        p.use({ medium: 'gouache', brush: 'flat', layer: 'what stands there' });
    };
    const stands = {
        tree: (x, z, high, seed = 1, name = null) => { const foot = cam.at([x, 0, z]), q = high * cam.size(z), bare = snow || hour.season === 'winter', c = fade(z), leaf = LEAVES[hour.season] ?? LEAVES.summer; return { z, shape: name && !bare ? [name, clipped(crownOf(foot, q, hour.wind ? 1 : 0), edge), c(between(leaf, 0.42)), 'soft'] : null, stem: [x, z, high], paint: (p) => tree(p, foot, q, c, hour.light, seed, { snow }) }; },
        /** A cottage or a barn (`door` a wide one of two leaves). */
        house: (x, z, o, name = 'house') => { const c = cottage(cam, page, [x, z], { snow, ...o }), tint = fade(z); return { z, shape: seen(c.front) ? [name, c.front, tint(c.color)] : null, roof: seen(c.roof) ? [`${name}'s roof`, c.roof, snow ? t('#e8ecf0') : tint(o.roof ?? '#6d5a5c')] : null, panes: c.panes, paint(p) { c.paint(p, { tint, glow: hour.dark > 0.2 ? '#ffd27c' : tint('#4f5b66') }); if (o.barn) { const w = wall(cam, { side: 'back', at: z, page }), m = cam.size(z); flat(p, w.rect(x + o.wide * 0.3, 0, o.wide * 0.4, o.high * 0.86), tint('#3b2d2a')); for (const u of [0.3, 0.52]) { const leaf = w.rect(x + o.wide * u, 0, o.wide * 0.18, o.high * 0.86); flat(p, leaf, tint('#8a5a3c')); p.brush(w.line([x + o.wide * u, 0.1], [x + o.wide * (u + 0.18), o.high * 0.8]), tint('#5e3b2a'), { brush: 'round', size: Math.max(1.6, m * 0.06), manner: 'draw evenly' }); } } } }; },
        /** A fence: posts, and `rails` between them. */
        fence: (a, b, { high = 1, rails = 2, every = 1.8, color = '#8d7a62' } = {}) => ({ z: Math.max(a[1], b[1]), shape: null, paint: (p) => p.passage('a fence', () => { const n = Math.max(1, Math.round(Math.hypot(b[0] - a[0], b[1] - a[1]) / every)), at = (i) => [a[0] + (b[0] - a[0]) * i / n, a[1] + (b[1] - a[1]) * i / n]; for (let i = 0; i <= n; i++) { const [x, z] = at(i), m = cam.size(z), c = fade(z)(color); p.brush([cam.at([x, 0, z]), cam.at([x, high * 1.08, z])], c, { brush: 'flat', size: Math.max(1.6, m * 0.09), manner: 'draw evenly' }); if (i < n) for (let r = 0; r < rails; r++) { const up = high * (r + 0.7) / rails, [u, v] = at(i + 1); p.brush([cam.at([x, up, z]), cam.at([u, up, v])], between([c, snow ? '#f2f4f6' : '#d8c8a4'], 0.25), { brush: 'flat', size: Math.max(1.4, m * 0.07), manner: 'draw evenly' }); } } }) }),
        /** Something leafy or built, as long as from `a` to `b`: a hedge, or with `bricks` or `stones` a wall. */
        row: (a, b, high, name, color, { leaves = false, joints = false } = {}) => { const o = upright(a, b, high), z = (a[1] + b[1]) / 2, c = leaves && snow ? land('#40582f') : fade(z)(color), m = cam.size(z); return { z, shape: seen(o) ? [name, o, c] : null, paint(p) { if (!seen(o)) return; blockIn(p, o, [c, between([c, hour.shade], 0.15), between([c, hour.warm], 0.1)], { size: Math.max(4, m * 0.16), angle: leaves ? 1.2 : 0.02, bleed: leaves ? 3 : 0, name }); if (leaves) dabs(p, o, [between([c, hour.warm], 0.25), between([c, hour.shade], 0.3)], { brush: 'filbert', size: Math.max(3, m * 0.09), long: 0.8, gather: 0.7, name }); if (joints) { const some = grouped({ size: 120, much: 0.5 }), w = Math.hypot(b[0] - a[0], b[1] - a[1]); for (let r = 0; r * 0.16 < high - 0.1; r++) for (let i = 0; i * 0.42 < w - 0.4; i++) { const f = (i * 0.42 + (r % 2) * 0.2) / w, at = (g) => cam.at([a[0] + (b[0] - a[0]) * g, 0.1 + r * 0.16, a[1] + (b[1] - a[1]) * g]), [u, v] = at(f); if (some(u, v) > chance(r, i)) p.brush([[u, v], at(f + 0.33 / w)], between([c, [hour.shade, hour.warm][(r + i) % 2]], 0.24), { size: Math.max(1.6, m * 0.12), manner: 'draw evenly' }); } } if (snow) p.brush([cam.at([a[0], high, a[1]]), cam.at([b[0], high, b[1]])], t('#f2f4f6'), { brush: 'round', size: Math.max(2, m * 0.09), manner: 'draw evenly', reach: 9000 }); } }; },
        /** A market stall, `wide` across from `x`: under a striped awning a cloth with the light through it, a shelf of jars and loaves, its table of fruit in heaps, and, where it is near, who keeps it. */
        stall: (x, z, wide, stripe, seed) => { const c = fade(z), front = upright([x, z], [x + wide, z], 0.8), top = on([[x, z + 0.9], [x + wide, z + 0.9], [x + wide, z], [x, z]], 0.8), sheet = (u, v) => clipped([cam.at([u, 2.75, z + 0.8]), cam.at([v, 2.75, z + 0.8]), cam.at([v, 2.15, z - 0.25]), cam.at([u, 2.15, z - 0.25])], edge), m = cam.size(z); return { z, shape: seen(sheet(x, x + wide)) ? [`stall ${seed}`, sheet(x, x + wide), c(between([stripe, '#efe4cc'], 0.45))] : null, paint: (p) => p.passage('a stall', () => {
            for (const e of [x + 0.05, x + wide - 0.05]) p.brush([cam.at([e, 0, z]), cam.at([e, 2.2, z])], c('#5c4838'), { brush: 'round', size: Math.max(1.8, m * 0.05), manner: 'draw evenly' });
            const cloth = upright([x, z + 0.9], [x + wide, z + 0.9], 1.5, 0.7), hem = cam.at([0, 0.7, z + 0.9])[1], head = cam.at([0, 2.2, z + 0.9])[1], lit = c(between(['#d2b88e', stripe], 0.16));
            if (seen(cloth)) grade(p, cloth, (u, v) => between([between([lit, hour.shade], 0.42), lit], (v - head) / Math.max(1, hem - head) * 1.6), { size: Math.max(4, m * 0.16), angle: 1.5, long: 2, stray: 0.05, name: 'the cloth behind it' });
            // On the shelf, jars, loaves and boxes, in twos and threes; no shelf where the keeper's head is.
            const who = x + wide * (seed % 2 ? 0.36 : 0.62), goods = ['#b5683a', '#d8a24a', '#7d8f58', '#e4d6b4', '#9a4a3e'], shelf = (a, b, up) => { p.brush([cam.at([a, up, z + 0.86]), cam.at([b, up, z + 0.86])], c('#6b4a34'), { brush: 'flat', size: Math.max(1.8, m * 0.045), manner: 'draw evenly' }); for (let u = a + 0.08, i = 0; u < b - 0.06; i++) { const tall = 0.13 + 0.13 * chance(seed, i, 71), w = 0.1 + 0.08 * chance(seed, i, 72); if (chance(seed, i, 73) > 0.16) p.brush([cam.at([u, up + 0.03, z + 0.84]), cam.at([u, up + tall, z + 0.84])], c(goods[Math.floor(chance(seed, i >> 1, 74) * 5)]), { brush: 'filbert', size: Math.max(2, w * m), manner: 'draw evenly' }); u += w + 0.035; } };
            for (const [a, b] of [[x + 0.12, who - 0.34], [who + 0.34, x + wide - 0.12]]) if (b - a > 0.3) shelf(a, b, 1.5);
            if (z < 10) keeper(p, [who, z + 0.55], seed);
            flat(p, front, c('#8d6c4e')); flat(p, top, c('#5d4a34'));
            const n = 4; for (let i = 0; i < n; i++) { const u = x + 0.1 + i * (wide - 0.1) / n, heap = on([[u, z + 0.75], [u + wide / n - 0.1, z + 0.75], [u + wide / n - 0.1, z + 0.05], [u, z + 0.05]], 0.86), [a, b] = [['#c8452e', '#d9713a'], ['#e0a93a', '#e9c25a'], ['#7f9a48', '#96ad58'], ['#8a4a6a', '#a8627c'], ['#d98a3a', '#e6a552']][(i + seed) % 5]; if (seen(heap)) { flat(p, heap, c(a)); dabs(p, heap, [c(a), c(b), between([c(a), hour.shade], 0.3)], { brush: 'round', size: Math.max(2.4, m * 0.075), long: 0, gather: 0, name: 'fruit' }); } }
            const s = Math.max(4, Math.round(wide / 0.32)); for (let i = 0; i < s; i++) { const u = x - 0.1 + (wide + 0.2) * i / s, v = x - 0.1 + (wide + 0.2) * (i + 1) / s, paint = c(i % 2 ? '#efe4cc' : stripe); flat(p, sheet(u, v), paint, { over: 1.5 }); flat(p, upright([u, z - 0.25], [v, z - 0.25], 0.22, 1.95), between([paint, hour.shade], 0.25), { over: 1.5 }); }
        }) }; },
        /** A lamp on a post. */
        post: (x, z, high = 2.9) => ({ z, shape: null, light: [x, high, z], paint(p) { const h = cam.at([x, high, z]), r = cam.size(z) * 0.055, c = fade(z); if (hour.dark > 0.2) lamp(p, h, r); p.brush([cam.at([x, 0, z]), h], c('#3a3a48'), { brush: 'round', size: Math.max(1.8, r), manner: 'draw evenly' }); lantern(p, h, r, c('#3a3a48'), hour.dark > 0.2 ? '#ffe2a4' : c('#b9c4c4')); } }),
        /** Hills or mountains along the horizon: `high` px at most, on a page of 840. */
        ridge: (name, z, high, color, seed, { peaks = false, caps = false } = {}) => { const n = peaks ? 9 : 16, top = Array.from({ length: n + 1 }, (_, i) => [W * i / n, y0 - k * high * (peaks ? (i % 2 ? 0.55 + 0.45 * chance(seed, i) : 0.25 + 0.3 * chance(seed, i)) : 0.6 + 0.4 * waver(i / 3.3, seed))]), o = [[-20, top[0][1]], ...top, [W + 20, top[n][1]], [W + 20, y0 + 6], [-20, y0 + 6]], c = between([fade(z)(color), hour.sky[1]], Math.min(0.75, z / 160)); return { z, shape: [name, o, c, 'soft'], paint(p) { blockIn(p, o, [c, between([c, hour.sky[0]], 0.18)], { size: 17 * k, angle: peaks ? 0.9 : 0.05, bleed: 2, name }); if (peaks) top.forEach(([x, y], i) => { if (!(i % 2) || !top[i + 1]) return; const l = (y0 - y), s = hour.light[0] < 0 ? -1 : 1; blockIn(p, [[x, y], [x + s * l * 0.42, y + l * 0.75], [x + s * l * 0.06, y + l * 0.62]], between([c, hour.warm], 0.3), { size: 9 * k, angle: 1, edge: false, name: 'its light side' }); if (caps || snow) blockIn(p, [[x, y - 1], [x + l * 0.15, y + l * 0.26], [x + l * 0.05, y + l * 0.2], [x - l * 0.03, y + l * 0.3], [x - l * 0.13, y + l * 0.2]], between([t('#f0f3f5'), hour.sky[1]], 0.15), { size: 6 * k, angle: 1, name: 'snow on it' }); }); } }; },
    };
    /** Plants on the ground that get smaller as they go away: grass, stubble, reeds, flowers. */
    const tufts = (p, paints, { n = 420, high = 0.09, far = 12, near = 2.3, lean = 0, seed = 5, where = () => true, name = 'grass' } = {}) => { body(p, name, 'rigger'); p.passage(name, () => strewn(cam, page, n, { near, far, seed }, (x, y, m, i) => { if (!where(x, y, m)) return; const l = m * high * (0.6 + 0.8 * chance(i, 5)), b = l * (lean + (hour.wind ? 0.5 : 0) + (chance(i, 6) - 0.5) * 0.7); if (l > 2) p.brush([[x, y], [x + b * 0.35, y - l * 0.6], [x + b, y - l]], paints[i % paints.length], { size: Math.max(1.4, m * 0.02), manner: 'flick' }); })); };
    /** Water between places, in the sky's own colours, with light lying on it. */
    const water = (name, places) => { const o = on(places), c = between([hour.sky[1], '#3f5a68'], 0.4), z = Math.max(...places.map((q) => q[1])), ys = o.map((q) => q[1]), a = Math.min(...ys), h = Math.max(...ys) - a; return { z, shape: seen(o) ? [name, o, c, 'soft'] : null, paint(p) { if (!seen(o)) return; grade(p, o, (x, y) => between([hour.sky[2], hour.sky[1], hour.sky[0]].map((q) => between([q, '#35505f'], 0.36)), (y - a) / h), { size: Math.max(5, Math.min(16 * k, h / 6)), angle: 0, long: 8, stray: 0.02, broken: 0.03, edge: false, name }); dabs(p, o, [between([hour.warm, hour.sky[2]], 0.4), between([hour.sky[2], '#ffffff'], 0.3)], { size: Math.max(2, 3.5 * k), every: 24 * k, long: 7, lie: 0, stray: 0.04, gather: 0.9, vary: 0.6, where: () => 0.7, name: 'light on the water' }); } }; };
    /** A path through [middle, away, half width]. */
    const path = (line, color, name = 'path') => { const o = on([...line.map(([x, z, w]) => [x - w, z]), ...[...line].reverse().map(([x, z, w]) => [x + w, z])]), c = land(color); return { name, o, c, shape: [name, o, c, 'soft'], paint(p) { if (seen(o)) grade(p, o, (x, y) => between([between([c, hour.shade], 0.12), c, between([c, hour.warm], 0.2)], 0.5 + 0.5 * waver(x / (60 * k) + y / 25, 4)), { size: 15 * k, angle: 0.03, long: 3, bleed: 5 * k, name }); } }; };

    /**
     * The place itself. `earth` is its ground's colour, `under(p)` what lies on it, `flats` paths and water on it, `list` what stands, `clouds` as
     * skyOver() has them, in shares of the page and the sky; anything more goes with it as it is.
     */
    const place = ({ words, earth, list = [], flats = [], under = null, clouds = [[0.72, 0.6, 0.42, 96], [0.24, 0.42, 0.34, 70]], seat = BOX, near = {}, frame = 'tree', ...more }) => {
        const all = [...list].filter(Boolean).sort((a, b) => b.z - a.z), below = box(0, y0, W, H - y0), own = land(earth), away = between([own, hour.fog ?? hour.sky[1]], hour.fog ? 0.75 : 0.35);
        return {
            cam, page, light: hour.light, words, near, seat: () => ({ make: seat.make(), looks: seat.looks }), spots: SPOTS, walk: WALK, things: [], misty: true, open: true, lights: all.map((q) => q.light).filter(Boolean), panes: all.flatMap((q) => q.panes ?? []), trees: all.map((q) => q.stem).filter(Boolean),
            frame: !framed ? null : frame === 'tree' ? treeNear(W, H, t, { light: hour.light, snow }) : jambNear(W, H, between([t(frame), hour.shade], 0.4), 'left', { stones: true }),
            shapes: [['sky', box(0, 0, W, y0), hour.sky[1], 'soft'], ...all.filter((q) => q.z >= 40 && q.shape).map((q) => q.shape), ['ground', below, own], ...flats.filter((q) => q.shape).map((q) => q.shape), ...all.filter((q) => q.z < 40).flatMap((q) => [q.shape, q.roof]).filter(Boolean)],
            /** `veils` are of mist, [{ z, paint(p) }] from the farthest: each lies before what is farther than it. */
            back(p, { veils = [] } = {}) {
                const mist = [...veils], before = (z) => { while (mist.length && mist[0].z > z) mist.shift().paint(p); };
                body(p, 'sky'); skyOver(p, { width: W, foot: y0, hour, clouds: clouds.map(([x, y, w, h]) => [W * x, y0 * y, W * w, h * k]) });
                body(p, 'far'); for (const q of all) if (q.z >= 40) q.paint(p);
                body(p, 'ground'); grade(p, box(-20, y0, W + 40, H - y0 + 20), (x, y) => between([away, own, own, between([own, hour.warm], 0.12)], (y - y0) / (H - y0)), { size: 42 * k, angle: 0.02, long: 3.4, edge: false, name: 'ground' });
                for (const q of flats) q.paint(p);
                under?.(p); body(p, 'what stands there'); for (const q of all) if (q.z < 40) { before(q.z); p.use({ medium: 'gouache', brush: 'flat', layer: 'what stands there' }); q.paint(p); }
                before(0);
            },
            ...more,
        };
    };
    /** Tufts of the ground's own growth at the feet of whoever stands there. */
    const rooted = (paints, high = 0.09) => (p, places) => { body(p, 'at their feet', 'rigger'); p.passage('at their feet', () => places.forEach(([x, y, m], i) => { for (let g = 0; g < 14; g++) { const u = x + (chance(i, g, 1) - 0.5) * m * 0.62, v = y + (chance(i, g, 2) - 0.15) * m * 0.07, l = m * high * (0.6 + 0.8 * chance(i, g, 3)), b = l * ((hour.wind ? 0.5 : 0.1) + (chance(i, g, 4) - 0.5) * 0.5); p.brush([[u, v], [u + b * 0.35, v - l * 0.6], [u + b, v - l]], paints[g % paints.length], { size: Math.max(2, m * 0.015), manner: 'flick' }); } })); };
    return { W, H, k, y0, cam, page, hour, t, fade, land, snow, dark: hour.dark > 0.2, upright, on, flat, ...stands, tufts, water, path, place, rooted };
}
const GRASS = ['#6a853e', '#86a052', '#a3b05c'], STRAW = ['#c9a95c', '#dcc27c', '#b08f4a'];

function farmyard(o) {
    const s = kit(o, { high: 1.6 }), { land, k } = s;
    return s.place({
        words: 'a yard of trodden earth between a barn and a farmhouse, a fence, fields beyond', earth: '#b99f7a', near: { door: [2.9, 9.6], barn: [-4, 9.8], house: [3, 9.6], fence: [0, 10.4], tree: [6.6, 12] }, leafy: true, frame: '#7d6048',
        list: [s.ridge('hills', 90, 62, '#7d8f86', 4), s.ridge('fields', 44, 22, '#8fa05a', 7), s.tree(7.6, 17, 6.4, 12, 'tree'), s.tree(-0.6, 24, 5, 5), s.house(-9.4, 11, { wide: 7.2, high: 3.3, deep: 6, wall: '#a0583f', roof: '#5f5254', lit: 0, barn: true }, 'barn'), s.house(2.2, 13, { wide: 6.4, high: 2.7, deep: 5, wall: '#dcc9a4', roof: '#9a5f48', lit: s.dark ? 0.8 : 0, seed: 4 }, 'farmhouse'), s.fence([-2.1, 12.6], [2.1, 12.6], { rails: 3 })],
        under(p) { s.tufts(p, STRAW.map(land), { n: 260, high: 0.035, lean: 1.6, far: 14, name: 'straw' }); s.tufts(p, GRASS.map(land), { n: 150, near: 8, far: 13, where: (x) => chance(Math.floor(x / (60 * k))) > 0.45 }); },
        things: [{ called: 'barrel', thing: barrel(), at: [-2.9, 7.4], looks: { barrel: '#6d4d38' } }],
    });
}

function park(o) {
    const s = kit(o), { land } = s, grass = GRASS.map(land);
    return s.place({
        words: 'a lawn with a path through it, a great tree, a bench, trees beyond', earth: '#86a052', seat: SIT, leafy: true, near: { tree: [1.7, 5.7], bench: [-2.1, 6.6], path: [0.4, 5], pond: [-1.4, 10], water: [-1.4, 10], lamp: [-1.5, 7.6] }, afloat: [-4.3, 12.8],
        flats: [s.path([[0.2, 1, 0.75], [0.35, 5, 0.75], [1, 9, 0.75], [0.2, 15, 0.8], [-1.6, 24, 1]], '#cdb68e'), s.water('pond', [[-7.5, 12], [-6.8, 15.5], [-2.8, 15.5], [-1.9, 12.6], [-3.4, 11]])],
        list: [s.ridge('trees beyond', 45, 74, '#5f7a4c', 8), s.tree(-6.6, 20, 6.5, 4, 'tree 2'), s.tree(4.2, 23, 6, 9, 'tree 3'), s.tree(-1.4, 30, 6, 2), s.tree(8.6, 15, 6.6, 7, 'tree 4'), s.tree(2.7, 7.2, 6.2, 11, 'the great tree'), s.post(-1.4, 8.4)],
        under: (p) => s.tufts(p, grass, { n: 360, high: 0.06 }), feet: s.rooted(grass, 0.06),
        things: [{ called: 'parkbench', thing: bench({ wide: 1.5 }), at: [-2.5, 7], face: 0.35, looks: { bench: '#7a5a3c' } }],
    });
}

function beach(o) {
    const s = kit(o, { level: 0.4, high: 1.6 }), { cam, hour, land, t, k } = s, sea = 3000, shore = 9.5, foam = between([t('#f4f3ea'), hour.sky[2]], 0.25);
    const surf = Array.from({ length: 15 }, (_, i) => [-14 + 2 * i, shore + 0.7 * waver(i / 1.8, 3)]), boat = { x: s.W * 0.7, y: s.y0 + 13 * k, long: s.W * 0.055, hull: s.fade(40)('#4a5a78'), rail: s.fade(40)('#e8dccc'), mast: s.W * 0.055, lean: 3 };
    return s.place({
        words: 'sand going down to the sea, small waves, a sail far out, posts of an old breakwater', earth: '#dcc498', near: { water: [0, 8.4], sea: [0, 8.4], breakwater: [2.4, 7] }, afloat: [-1.6, 10.8], frame: '#8a7a68', clouds: [[0.3, 0.5, 0.46, 92], [0.8, 0.74, 0.34, 50]],
        flats: [s.water('sea', [...surf, [sea, sea], [-sea, sea]]), { shape: null, paint(p) { const band = [...surf, ...surf.map(([x, z]) => [x, z - 1.3]).reverse()]; blockIn(p, s.on(band), [between([land('#b99c74'), hour.sky[1]], 0.25), land('#bca079')], { size: 9 * k, angle: 0.01, bleed: 3, name: 'wet sand' }); for (const [far, m] of [[0, 1], [2.2, 0.8], [5.2, 0.6], [10, 0.45]]) p.brush(surf.map(([x, z], i) => { const w = z + far + (far ? 0.5 * waver(i / 1.3, far) : 0); return [...cam.at([x * (1 + far / 12), 0, w]), 0.5 + chance(i, far)]; }), foam, { brush: 'round', size: Math.max(2, 9 * k * m), manner: 'draw evenly', reach: 9000 }); } }],
        list: [s.ridge('headland', 95, 34, '#7c8a94', 3), ...Array.from({ length: 7 }, (_, i) => ({ z: 6.6 + i * 1.1, shape: null, paint(p) { const x = 2.7 + 0.12 * i, z = 6.6 + i * 1.1; p.brush([cam.at([x, 0, z]), cam.at([x + 0.03 * (i % 3 - 1), 0.75 - 0.05 * i + 0.1 * chance(i, 3), z])], s.fade(z)('#5a4c44'), { brush: 'flat', size: Math.max(3, cam.size(z) * 0.13), manner: 'draw evenly' }); } })), { z: 39, shape: ['sail', hullOf(boat), boat.hull], paint: (p) => paintBoat(p, boat, 0) }],
        under(p) { body(p, 'sand', 'round'); p.passage('ripples and shells', () => strewn(cam, s.page, 170, { far: 8 }, (x, y, m, i) => p.brush([[x, y], [x + m * 0.16 * (0.5 + chance(i, 5)), y + 1]], [land('#c6aa7c'), land('#ead8b2'), land('#efe6d2')][i % 7 === 0 ? 2 : i % 2], { size: Math.max(1.4, m * 0.015), manner: 'press and lift' }))); },
    });
}

function wood(o) {
    const s = kit(o, { level: 0.44 }), { cam, W, H, y0, k, hour, t, land, snow } = s, bare = snow || hour.season === 'winter', leaf = (LEAVES[hour.season] ?? LEAVES.summer).map(t), deep = between([bare ? t('#8f8f90') : between([leaf[0], leaf[1]], 0.6), hour.sky[1]], 0.38), lit = between([deep, hour.sky[2]], 0.5);
    const trunks = [[-1.7, 8.2], [2.6, 7.2], [-3.4, 6.4], [3.6, 10.5], [-4.2, 12], [0.9, 15], [-1.2, 18], [5.6, 14], [-6.5, 16], [2.6, 21], [-3.6, 24], [6.8, 22], [0.1, 28], [-7.8, 26], [4.4, 30]];
    const trunk = ([x, z], i) => { const m = cam.size(z), r = 0.16 + 0.1 * chance(i, 2), foot = cam.at([x, 0, z]), c = between([t(['#4d4038', '#5a4a3e', '#6a5a4c'][i % 3]), deep], Math.min(0.85, z / 32)), lean = (chance(i, 3) - 0.5) * 0.7 * m, side = hour.light[0] > 0 ? 1 : -1, o = clipped([[foot[0] + lean - r * m * 0.7, -30], [foot[0] + lean + r * m * 0.7, -30], [foot[0] + r * m, foot[1]], [foot[0] - r * m, foot[1]]], pageOf([W, H])); return { z, shape: z < 11 && seen(o) ? [`trunk ${i + 1}`, o, c] : null, paint(p) { s.flat(p, o, c); p.brush([[foot[0] + side * r * m * 0.62, foot[1] - 4], [foot[0] + lean + side * r * m * 0.45, -20]], between([c, hour.warm], 0.36), { brush: 'round', size: Math.max(1.6, r * m * 0.4), manner: 'press and lift', reach: 9000 }); p.brush([[foot[0] - r * m * 1.5, foot[1] + 2], [foot[0], foot[1] - r * m * 0.5], [foot[0] + r * m * 1.5, foot[1] + 2]], c, { brush: 'round', size: Math.max(2, r * m * 0.6), manner: 'press and lift' }); if (snow) p.brush([[foot[0] - side * r * m * 0.8, foot[1] - 4], [foot[0] + lean - side * r * m * 0.55, -20]], t('#eef1f5'), { brush: 'round', size: Math.max(1.4, r * m * 0.3), manner: 'press and lift', reach: 9000 }); } }; };
    const track = s.path([[-0.1, 1, 0.8], [0.1, 6, 0.65], [-0.5, 12, 0.6], [0.4, 22, 0.6]], '#b69a72'), place = s.place({
        words: 'tall trunks, a path going in among them, light through the leaves', earth: '#7d7a4c', leafy: true, near: { tree: [-1.5, 6.6], trees: [2.4, 6], path: [0, 5] }, flats: [track], list: trunks.map(trunk), feet: s.rooted(['#5c6a3c', '#7d7a4c'].map(land), 0.05),
    });
    return {
        ...place, misty: false, open: false, trees: trunks.map(([x, z]) => [x, z, 7]), shapes: [['the wood', box(0, 0, W, y0), deep, 'soft'], ...place.shapes.filter(([n]) => n !== 'sky')],
        back(p) {
            // (There is no sky, only the wood going on, lighter at its heart.)
            body(p, 'sky'); grade(p, box(-30, -30, W + 60, y0 + 50), (x, y) => between([lit, deep], Math.min(1, Math.hypot((x - W * 0.52) / (W * 0.42), (y - y0 * 0.85) / (y0 * 0.95)))), { size: 40 * k, angle: 1.4, long: 3, stray: 0.2, edge: false, name: 'the wood going on' });
            body(p, 'ground'); const own = land('#7d7a4c'); grade(p, box(-20, y0, W + 40, H - y0 + 20), (x, y) => between([lit, own, between([own, hour.shade], 0.2)], (y - y0) / (H - y0)), { size: 38 * k, angle: 0.02, long: 3.4, edge: false, name: 'ground' });
            track.paint(p);
            if (!hour.flat && !s.dark) { body(p, 'light on the ground', 'filbert'); p.passage('light on the ground', () => strewn(cam, s.page, 46, { near: 2.6, far: 13, seed: 31 }, (x, y, m, i) => p.brush([[x, y], [x + m * 0.3 * (0.4 + chance(i, 5)), y + 1]], between([own, hour.warm], 0.5), { size: Math.max(2.5, m * 0.06), manner: 'press and lift' }))); }
            if (!bare) s.tufts(p, ['#4f6a38', '#6f8a48', '#8fa05a'].map(land), { n: 300, high: 0.13, name: 'ferns', where: (x) => Math.abs(x - W / 2) > W * 0.16 });
            body(p, 'trunks'); trunks.map(trunk).sort((a, b) => b.z - a.z).forEach((q) => q.paint(p));
            if (!bare) { body(p, 'leaves', 'filbert'); dabs(p, box(-20, -20, W + 40, y0 * 0.62), [leaf[1], leaf[2], between([leaf[2], hour.warm], 0.35), leaf[0]], { size: 15 * k, long: 1.2, gather: 0.75, vary: 0.6, where: (x, y) => 0.95 - (y / (y0 * 0.62)) ** 1.5, name: 'leaves' }); }
        },
    };
}

function mountain(o) {
    const s = kit(o, { level: 0.5, high: 1.6 }), { cam, land, hour } = s, rock = (x, z, w, h, i) => ({ z, shape: null, paint(p) { const [u, v] = cam.at([x, 0, z]), m = cam.size(z), c = s.fade(z)(['#8b8580', '#9a9188', '#7c7a7c'][i % 3]), o = [[u - w * m * 0.5, v], [u - w * m * 0.4, v - h * m * 0.6], [u - w * m * 0.1, v - h * m], [u + w * m * 0.3, v - h * m * 0.8], [u + w * m * 0.5, v]]; blockIn(p, o, [between([c, hour.shade], 0.2), c], { size: Math.max(3, h * m * 0.3), angle: 1.1, seed: i, name: 'a rock' }); p.brush([o[1], o[2], o[3]], s.snow ? s.t('#f2f4f6') : between([c, hour.warm], 0.4), { size: Math.max(2, h * m * 0.2), manner: 'draw evenly' }); } });
    const pine = (x, z, high, i) => ({ z, shape: null, paint(p) { const [u, v] = cam.at([x, 0, z]), q = high * cam.size(z), c = s.fade(z)(['#33503c', '#3f5c42'][i % 2]); p.passage('a pine', () => { p.brush([[u, v], [u, v - q]], s.fade(z)('#4a3a30'), { brush: 'round', size: Math.max(1.5, q * 0.035), manner: 'draw evenly' }); for (let r = 0; r < 9; r++) { const y = v - q * (0.12 + 0.098 * r), w = q * 0.24 * (1 - r / 9.5); for (const e of [-1, 1]) p.brush([[u, y - q * 0.07], [u + e * w * (0.85 + 0.3 * chance(i, r, e)), y + q * 0.02]], r % 2 ? c : between([c, e * hour.light[0] > 0 ? hour.warm : hour.shade], 0.22), { brush: 'filbert', size: Math.max(2, q * 0.075), manner: 'press and lift' }); if (s.snow) p.brush([[u - w * 0.5, y - q * 0.03], [u, y - q * 0.075], [u + w * 0.5, y - q * 0.03]], s.t('#eef2f5'), { brush: 'round', size: Math.max(1.4, q * 0.02), manner: 'press and lift' }); } }); } });
    return s.place({
        words: 'a stony path along a slope, pines, high peaks across the valley', earth: '#92995e', near: { rock: [1.7, 5.6], rocks: [1.7, 5.6], tree: [-3, 8], trees: [-3, 8], path: [0, 5] }, frame: '#7d7670', clouds: [[0.66, 0.34, 0.4, 60], [0.2, 0.52, 0.3, 40]],
        flats: [s.path([[-0.1, 1, 0.7], [0, 5, 0.62], [0.9, 9, 0.6], [-0.6, 15, 0.6], [1.8, 26, 0.7]], '#c0ab8a')],
        list: [s.ridge('peaks', 120, 330, '#74839a', 5, { peaks: true, caps: true }), s.ridge('nearer peaks', 75, 190, '#6d7f82', 9, { peaks: true }), s.ridge('wooded slope', 45, 62, '#54705a', 6), ...[[-3.7, 10, 6.5], [-5.2, 12.5, 7.5], [4.9, 13, 6.4], [-2.9, 17, 6], [6.6, 18, 7], [3.6, 24, 6], [-6.4, 21, 7]].map(([x, z, h], i) => pine(x, z, h, i)), rock(2.4, 6.2, 1.5, 0.8, 0), rock(-2.6, 5.4, 0.8, 0.4, 1), rock(3.4, 8.6, 1.2, 0.7, 2), rock(-1.5, 11, 0.7, 0.4, 3)],
        under(p) { s.tufts(p, GRASS.map(land), { n: 260, high: 0.08 }); body(p, 'stones', 'round'); p.passage('stones', () => strewn(cam, s.page, 90, { far: 11, seed: 12 }, (x, y, m, i) => p.brush([[x, y], [x + m * 0.07, y]], [land('#a39a8c'), land('#8b8580')][i % 2], { size: Math.max(2, m * 0.05), manner: 'dab' }))); },
        feet: s.rooted(GRASS.map(land), 0.06),
    });
}

function garden(o) {
    const s = kit(o), { land, on, hour, k } = s, bare = s.snow || hour.season === 'winter', bed = (name, places) => ({ shape: seen(on(places)) ? [name, on(places), land(bare ? '#7a6248' : '#7c8a50'), 'soft'] : null, paint(p) { const q = on(places); if (!seen(q)) return; blockIn(p, q, [land('#6d553e'), land('#7a6248')], { size: 12 * k, angle: 0.02, bleed: 2, name }); if (bare) return; dabs(p, q, [land('#56703a'), land('#7d9a4e')], { brush: 'filbert', size: 11 * k, long: 1.6, lie: -1.4, gather: 0.3, where: () => 1, name: 'leaves' }); dabs(p, q, (hour.season === 'autumn' ? ['#c98336', '#a8443a', '#d9b05a'] : ['#d86a72', '#efc85a', '#e9e2ee', '#9a78b8']).map(s.t), { brush: 'round', size: 7.5 * k, long: 0, gather: 0.8, where: () => 0.9, name: 'flowers' }); } });
    return s.place({
        words: 'a lawn with beds of flowers, an apple tree, an old brick wall and a cottage over it', earth: '#8aa554', seat: SIT, leafy: true, near: { tree: [2.2, 6], wall: [-0.5, 8.6], flowers: [-2, 5.6], bed: [-2, 5.6], house: [-1, 8.6], bench: [-1, 7.8] },
        flats: [s.path([[0.3, 1, 0.5], [0.3, 6, 0.48], [0.8, 9.8, 0.48]], '#c9ae88'), bed('a bed', [[-5, 9.6], [-1, 9.6], [-1, 8.5], [-5, 8.5]]), bed('another bed', [[-4.6, 7.4], [-2.6, 7.4], [-1.9, 4.4], [-3.4, 4.4]]), bed('a third bed', [[2, 9.6], [7, 9.6], [7, 8.5], [2, 8.5]])],
        list: [s.ridge('trees beyond', 45, 80, '#66804e', 3), s.house(-7, 15, { wide: 6.5, high: 2.8, deep: 5, wall: '#d6c4a2', roof: '#8f5a48', lit: s.dark ? 0.8 : 0, seed: 2 }, 'cottage'), s.tree(7, 14, 5.4, 8, 'tree 2'), s.row([-9, 10], [9, 10], 1.9, 'garden wall', '#a9664c', { joints: true }), s.tree(3, 7.4, 4, s.hour.season === 'spring' ? 6 : 5, 'apple tree')],
        under: (p) => s.tufts(p, GRASS.map(land), { n: 280, high: 0.05 }), feet: s.rooted(GRASS.map(land), 0.05),
    });
}

function river(o) {
    const s = kit(o, { high: 1.6 }), { land, cam } = s;
    return s.place({
        words: 'a grassy bank, a slow river with reeds, trees on the other side', earth: '#8a9f55', leafy: true, near: { water: [0, 6.6], river: [0, 6.6], reeds: [-2.2, 6], tree: [3.2, 6.4], bridge: [4, 14], bank: [0, 6] }, afloat: [-1.2, 8.8],
        flats: [s.water('river', [[-26, 7.4], [-7, 7.6], [0, 7.2], [8, 7.8], [26, 7.4], [30, 17], [6, 15.5], [-6, 16.5], [-30, 15.5]])],
        list: [s.ridge('hills', 90, 66, '#7d9088', 6), s.ridge('woods', 45, 40, '#6d8656', 2), s.tree(-7, 18, 5.6, 4, 'tree 2'), s.tree(-3.4, 20, 5, 10, 'tree 3'), s.tree(7.4, 19, 6.4, 7, 'tree 4'), s.tree(1.6, 26, 5, 5), s.tree(4.2, 7, 5.6, 14, 'tree'), { z: 7.3, shape: null, paint(p) { body(p, 'reeds', 'rigger'); p.passage('reeds', () => { for (let i = 0; i < 90; i++) { const x = -4.6 + 2.9 * chance(i, 1), z = 6.9 + 0.7 * chance(i, 2), h = 0.7 + 0.8 * chance(i, 3), b = (chance(i, 4) - 0.5) * 0.35 + (s.hour.wind ? 0.3 : 0), a = cam.at([x, 0, z]), e = cam.at([x + b, h, z]), m = cam.size(z); p.brush([a, [(a[0] + e[0]) / 2 - b * m * 0.12, (a[1] + e[1]) / 2], e], land(['#6d8240', '#8f9a4e', '#b0a45a'][i % 3]), { size: Math.max(1.6, m * 0.02), manner: 'flick' }); if (i % 7 === 0) p.brush([[e[0], e[1]], [e[0] + 1, e[1] + m * 0.13]], s.t('#6b4630'), { brush: 'round', size: Math.max(2, m * 0.035), manner: 'draw evenly' }); } }); } }],
        under: (p) => s.tufts(p, GRASS.map(land), { n: 330, high: 0.1, far: 7.2 }), feet: s.rooted(GRASS.map(land)),
    });
}

function market(o) {
    const s = kit(o, { high: 1.6 }), { cam, page, land, hour, fade } = s, E = wall(cam, { side: 'back', at: 19, page }), road = land('#bfa98a');
    const houses = housesOn(E, [[-17, -11, 7.4, '#cfa27c'], [-11, -5.4, 8.4, '#e2c496'], [-5.4, 0.4, 7.2, '#c98f74'], [0.4, 6, 8.8, '#dcc6a0'], [6, 11.6, 7.6, '#b9a08c'], [11.6, 18, 8.2, '#d8b088']].map(([a, b, h, c]) => [a, b, h, fade(19)(c)]));
    return s.place({
        paved: true, words: 'stalls under striped awnings on the cobbles of a square, houses round it', earth: '#bfa98a', near: { stall: [1.6, 6.4], stalls: [1.6, 6.4], house: [0, 16], shop: [1.6, 6.4] }, frame: '#7d6658', clouds: [[0.5, 0.4, 0.4, 60]],
        list: [...houses.map((h) => ({ z: 19.2, shape: [`house ${h.i + 1}`, h.outline, between([h.color, s.t('#565a58')], 0.18)], paint(p) { houseFront(p, cam, E, h, { sun: !hour.flat && !s.dark, seed: h.i + 3, tint: fade(19), lit: s.dark ? 0.6 : 0.1 }); } })), s.stall(-6.4, 9.6, 2.6, '#b5483c', 1), s.stall(-3.2, 10.6, 2.5, '#4f7a6a', 2), s.stall(0.5, 10.4, 2.6, '#c98f3a', 3), s.stall(3.7, 9.4, 2.7, '#46688a', 4), s.stall(1.9, 7.2, 2.4, '#b5483c', 5)],
        under: (p) => cobbles(p, cam, { from: -9, to: 9, far: 14, paints: [between([road, hour.warm], 0.25), between([road, '#7a6656'], 0.22), between([road, hour.shade], 0.18)] }),
        things: [{ called: 'crates', thing: crate({ wide: 0.7, high: 0.4 }), at: [-2.7, 6.9], face: 0.3, looks: { crate: '#8a6c4a' } }],
    });
}

function station(o) {
    const s = kit(o, { high: 1.6, center: 0.46 }), { cam, page, t, fade, hour, land } = s, L = wall(cam, { side: 'left', at: -2.7, page }), R = wall(cam, { side: 'right', at: 4.1, page }), far = 34, cars = [[2.3, 9.4], [9.9, 17], [17.5, 24.6], [25.1, far]], [front] = housesOn(R, [[2.4, 26, 5, fade(12)('#b8745a')]]);
    const canopy = s.on([[1.7, 3.4], [1.7, 26], [4.1, 26], [4.1, 3.4]], 3.4), whole = L.rect(2.3, 0.1, far - 2.3, 2.75);
    return s.place({
        paved: true, words: 'a long platform with a train standing at it, a roof on posts, a clock', earth: '#b7ada0', seat: SIT, near: { train: [-1.9, 5.4], bench: [2.6, 6.6], door: [-1.9, 5.8], clock: [1.3, 7.6], post: [1.4, 6.6] }, frame: '#6a5a54', clouds: [[0.46, 0.5, 0.4, 70]],
        list: [s.ridge('beyond the station', 60, 36, '#76867c', 5), { z: 30, shape: ['train', whole, fade(9)('#7a3b38')], paint: (p) => p.passage('a train', () => {
            for (const [a, b] of [...cars].reverse()) { const c = fade((a + b) / 2), n = Math.max(2, Math.round((b - a) / 1.5)); s.flat(p, L.rect(a, 0.05, b - a, 2.85), c('#7a3b38')); s.flat(p, L.rect(a, 1.25, b - a, 1.05), c('#e0d0ac')); s.flat(p, L.rect(a, 2.75, b - a, 0.22), c('#4c4a50')); for (let i = 0; i < n; i++) { const w = (b - a) / n, u = a + i * w + w * 0.16; s.flat(p, L.rect(u, 1.4, w * 0.68, 0.75), i % 3 && s.dark ? '#f3cf86' : c('#52656e')); } const d = L.rect(a + 0.12, 0.12, 0.75, 2.25); s.flat(p, d, c('#5e2d2c')); s.flat(p, L.rect(a + 0.28, 1.4, 0.44, 0.7), c('#52656e')); p.brush(L.line([a, 1.2], [b, 1.2]), c('#caa85e'), { brush: 'round', size: Math.max(1.5, cam.size(a) * 0.022), manner: 'draw evenly', reach: 9000 }); }
        }) }, { z: 29, shape: front ? ['station house', front.outline, front.color] : null, paint(p) { if (front) houseFront(p, cam, R, front, { sun: false, seed: 5, tint: fade(12), lit: s.dark ? 0.8 : 0.2 }); } },
            { z: 28, shape: seen(canopy) ? ['canopy', canopy, t('#5c5a58')] : null, paint(p) { s.flat(p, canopy, t('#5c5a58')); const lip = s.upright([1.7, 3.4], [1.7, 26], 0.3, 3.3); s.flat(p, lip, t('#d8ccae')); for (const z of [24, 19, 14.5, 10.5, 7]) p.brush([cam.at([1.75, 0, z]), cam.at([1.75, 3.3, z])], fade(z)('#4f6b5c'), { brush: 'flat', size: Math.max(2, cam.size(z) * 0.11), manner: 'draw evenly' }); const [x, y] = cam.at([1.35, 2.85, 8]), r = cam.size(8) * 0.2; p.brush([[x, y], [x + r * 1.6, y]], t('#3a3a44'), { brush: 'round', size: r * 0.3, manner: 'draw evenly' }); blockIn(p, ellipse(x, y, r * 1.15, r * 1.15), t('#3a3a44'), { size: r * 0.6, name: 'a clock' }); blockIn(p, ellipse(x, y, r * 0.9, r * 0.9), t('#f2ead4'), { size: r * 0.5, name: 'a clock' }); for (const [a, l] of [[-0.9, 0.7], [0.5, 0.5]]) p.brush([[x, y], [x + Math.cos(a) * r * l, y + Math.sin(a) * r * l]], t('#2a2a32'), { brush: 'round', size: Math.max(1.4, r * 0.12), manner: 'draw evenly' }); } }],
        under(p) { cobbles(p, cam, { from: -2.2, to: 4, far: 22, stone: [0.7, 0.55], much: 0.5, paints: [between([land('#b7ada0'), hour.warm], 0.18), between([land('#b7ada0'), hour.shade], 0.14)] }); p.brush([cam.at([-2.25, 0, 1.2]), cam.at([-2.25, 0, far])], t('#efe6d0'), { size: 9 * s.k, manner: 'press and lift', reach: 9000 }); },
    });
}

function rooftop(o) {
    const s = kit(o, { level: 0.44, high: 1.6 }), { cam, W, y0, k, hour, t, fade } = s, edge = 7.6, roofs = [];
    // The town below: rows of gables, each row nearer, larger and lower down the page, paler as it goes away.
    for (const [r, [y, w, z]] of [[10, 0.075, 90], [26, 0.1, 64], [52, 0.14, 42], [92, 0.19, 28]].entries()) for (let i = -1; i * w < 1.1; i++) { const x = W * (i * w + (chance(r, 9) - 0.5) * 0.06), l = W * w * 0.94, foot = y0 + y * k, h = l * (0.3 + 0.16 * chance(r, i + 2)), c = between([fade(z)(['#b0664a', '#a5745a', '#8f5a4c', '#bf8258'][Math.floor(chance(r, i + 2, 3) * 4)]), hour.sky[1]], 0.55 - 0.13 * r), wallC = between([fade(z)(['#e0cba4', '#cdb79c', '#d9bc94'][Math.floor(chance(r, i + 2, 4) * 3)]), hour.sky[1]], 0.5 - 0.12 * r); roofs.push({ x, l, foot, h, c, wallC, r, i }); }
    const flatTop = s.on([[-9, 0.9], [-9, edge], [9, edge], [9, 0.9]]), town = box(0, y0 - 6 * k, W, cam.at([0, 0.6, edge])[1] - y0 + 6 * k), place = s.place({ paved: true, words: 'a flat roof with a low wall, chimneys, a whole town of roofs below', earth: '#b0a08e', near: { chimney: [2.2, 6.4], wall: [0, 7], edge: [0, 7] }, frame: '#8a5f4c' });
    const stack = (x, z, h) => ({ z, front: s.upright([x, z], [x + 0.8, z], h), side: s.upright(x > 0 ? [x, z] : [x + 0.8, z], x > 0 ? [x, z + 0.7] : [x + 0.8, z + 0.7], h), x, h }), stacks = [stack(2.3, 7.1, 1.9), stack(-3.6, 7.2, 1.5)];
    return {
        ...place, misty: false, open: false, shapes: [['sky', box(0, 0, W, y0), hour.sky[1], 'soft'], ['town', town, fade(40)('#ad8068'), 'soft'], ['ground', flatTop, t('#b0a08e')], ...stacks.map((q, i) => [`chimney ${i + 1}`, q.front, t('#a9664c')])],
        back(p) {
            body(p, 'sky'); skyOver(p, { width: W, foot: y0, hour, clouds: [[W * 0.7, y0 * 0.5, W * 0.46, 104 * k], [W * 0.2, y0 * 0.66, W * 0.34, 60 * k]] });
            body(p, 'town'); blockIn(p, box(-20, y0 - 4 * k, W + 40, cam.at([0, 0, edge])[1] - y0 + 8 * k), [fade(60)('#8d7a78'), fade(60)('#98857c')], { size: 16 * k, angle: 0.01, name: 'the town' });
            p.passage('roofs', () => { for (const { x, l, foot, h, c, wallC, r, i } of roofs) { slab(p, box(x, foot, l * 0.96, h * 1.3), wallC, { most: 40 * k }); blockIn(p, [[x - l * 0.04, foot + 2], [x + l * 0.14, foot - h * 0.8], [x + l * 0.84, foot - h * 0.8], [x + l, foot + 2]], [c, between([c, hour.warm], 0.14)], { size: Math.max(3, h * 0.24), angle: 0.02, seed: i + 9, name: 'a roof' }); if (chance(r, i, 6) > 0.4) p.brush([[x + l * 0.68, foot - h * 0.7], [x + l * 0.68, foot - h * 1.25]], between([c, hour.shade], 0.25), { size: Math.max(2.5, l * 0.06), manner: 'draw evenly' }); for (let e = 0; e < 3 && r > 0; e++) p.brush([[x + l * (0.2 + 0.28 * e), foot + h * 0.4], [x + l * (0.2 + 0.28 * e), foot + h * 0.75]], s.dark && chance(r, i, e) > 0.5 ? '#ffd27c' : between([wallC, '#3a4454'], 0.55), { size: Math.max(2, l * 0.055), manner: 'draw evenly' }); } });
            body(p, 'roof'); const own = s.land('#b0a08e'); grade(p, flatTop, (x, y) => between([between([own, hour.shade], 0.1), own, between([own, hour.warm], 0.2)], (y - y0) / (s.H - y0)), { size: 34 * k, angle: 0.01, long: 4, name: 'the flat roof' });
            const low = s.row([-9, edge], [9, edge], 0.62, 'a low wall', '#a9775e', { joints: true }); p.use({ brush: 'flat' }); low.paint(p);
            for (const q of stacks) { if (seen(q.side)) s.flat(p, q.side, between([t('#a9664c'), hour.shade], 0.4)); s.flat(p, q.front, t('#a9664c')); s.flat(p, s.upright([q.x - 0.06, q.z - 0.02], [q.x + 0.86, q.z - 0.02], 0.14, q.h), t('#c9b49a')); for (const e of [0.2, 0.6]) s.flat(p, s.upright([q.x + e - 0.11, q.z], [q.x + e + 0.11, q.z], 0.36, q.h + 0.14), t('#b87a58')); }
        },
    };
}

function harvest(o) {
    const s = kit(o, { level: 0.46 }), { land, cam, hour } = s, straw = STRAW.map(land);
    const bale = (x, z, r, i) => ({ z, shape: z < 14 ? [`bale ${i + 1}`, clipped(ellipse(...cam.at([x, r, z]), r * cam.size(z) * 1.05, r * cam.size(z)), pageOf(s.page)), s.fade(z)('#c9a552')] : null, paint(p) { const m = cam.size(z), [u, v] = cam.at([x, r, z]), c = s.fade(z)('#d3b264'), back = ellipse(u + r * m * 0.55, v - r * m * 0.02, r * m, r * m); p.passage('a bale', () => { blockIn(p, back, [between([c, hour.shade], 0.3), between([c, hour.shade], 0.2)], { size: Math.max(3, r * m * 0.3), angle: 0.05, name: 'its side' }); blockIn(p, ellipse(u, v, r * m, r * m), [c, between([c, hour.warm], 0.25)], { size: Math.max(3, r * m * 0.28), angle: 0.6, name: 'its end' }); for (const q of [0.72, 0.45, 0.2]) p.brush(ellipse(u, v, r * m * q, r * m * q, { from: q, to: q + 5.4, points: 18 }), between([c, hour.shade], 0.35), { brush: 'round', size: Math.max(1.4, r * m * 0.05), manner: 'press and lift' }); if (s.snow) p.brush(ellipse(u + r * m * 0.2, v, r * m, r * m, { from: -2.5, to: -0.7, points: 9 }), s.t('#f2f4f6'), { brush: 'round', size: Math.max(2, r * m * 0.14), manner: 'draw evenly' }); }); } });
    return s.place({
        words: 'a cut field with round bales on it, standing corn beyond, a line of trees', earth: '#d3b56c', leafy: true, near: { bale: [2, 6.2], bales: [2, 6.2], corn: [0, 12], tree: [-5, 26] }, clouds: [[0.64, 0.66, 0.5, 130], [0.16, 0.5, 0.36, 88]],
        list: [s.ridge('hills', 90, 50, '#8799a4', 4), s.ridge('trees', 46, 36, '#6a8048', 9), s.row([-40, 24], [40, 24], 1, 'standing corn', '#c9a040'), s.tree(-6.5, 30, 6, 5, 'tree 1'), s.tree(9, 32, 6.4, 8, 'tree 2'), bale(2.9, 7.4, 0.72, 0), bale(-4.2, 11, 0.72, 1), bale(5.4, 14, 0.72, 2), bale(-1.4, 18, 0.72, 3), bale(-8, 19, 0.72, 4)],
        under(p) { s.tufts(p, [...straw, land('#a8843c')], { n: 620, high: 0.07, far: 15, name: 'stubble' }); }, feet: s.rooted(straw, 0.07),
    });
}

function church({ width: W, height: H, hour, eye = {}, framed = false }) {
    const cam = eyeFor({ width: W, height: H }, { high: 1.6, level: 0.5, long: 0.78, ...eye, ...(eye.long ? { long: Math.min(0.9, eye.long), level: Math.min(0.56, Math.max(0.46, eye.level)) } : {}) }), page = [W, H], k = H / 840, deep = 14, hall = room(cam, { left: -3.9, right: 3.9, back: deep, high: 7.4, page }), o = hall.outlines, dim = Math.max(0.16, hour.dark), tone = { ...hour, dark: dim, warm: '#ffe6b4', shade: '#3a3848', much: 0.22 }, t = (c) => between([c, tone.shade], dim), stone = '#c9bda6', side = hour.light[0] < 0 ? 'left' : 'right', B = hall.wall('back');
    const by = (c, x) => between(side === 'left' ? [between([t(c), tone.shade], 0.3), t(c), between([t(c), tone.warm], 0.25)] : [between([t(c), tone.warm], 0.25), t(c), between([t(c), tone.shade], 0.3)], x / W), arch = (w, u, up, wide, high) => clipped([...Array.from({ length: 13 }, (_, i) => { const a = Math.PI * (1 - i / 12); return w.on(u + wide / 2 + Math.cos(a) * wide / 2, up + high - wide / 2 + Math.sin(a) * wide * 0.62); }), w.on(u + wide, up), w.on(u, up)], pageOf(page)), rose = arch(B, -1.2, 2.5, 2.4, 3.9), GLASS = ['#3f6aa0', '#b5483c', '#e0b04a', '#4f8a6a', '#8a5a9c', '#7fb0cc'].map((c) => (hour.dark > 0.3 ? between([c, '#1c2544'], 0.55) : between([c, hour.sky[2]], 0.2)));
    const lights = ['left', 'right'].flatMap((n) => [4.6, 7.4, 10.2, 12.6].map((z) => ({ n, o: arch(hall.wall(n), z - 0.55, 2.6, 1.1, 2.8) }))).filter((q) => seen(q.o)), pews = [11, 9.8, 8.6, 7.4, 6.2].flatMap((z) => [[-3.3, -1.05], [1.05, 3.3]].map(([a, b]) => ({ z, a, b })));
    const upright = ([a, b], z, h, up = 0) => clipped([cam.at([a, up + h, z]), cam.at([b, up + h, z]), cam.at([b, up, z]), cam.at([a, up, z])], pageOf(page));
    return {
        cam, page, indoors: true, deep, light: [hour.light[0], -0.6, 0.4], hour: tone, frame: framed ? jambNear(W, H, between(['#9a8d78', tone.shade], 0.5), side === 'left' ? 'right' : 'left', { stones: true }) : null, words: 'a tall stone church, rows of pews, a great window of coloured glass', seat: () => ({ make: SIT.make(), looks: { bench: '#6d4a34' } }),
        spots: [[-0.35, 4.3], [0.6, 5.1], [-1.6, 4.6], [1.9, 4.7], [-0.4, 6.2]], walk: WALK, things: [], near: { window: [0, 11], pew: [-1.4, 5.4], pews: [-1.4, 5.4], altar: [0, 11], door: [0, 4] },
        shapes: [['back wall', o.back, by(stone, W / 2)], ['ceiling', o.ceiling, by('#a89a86', W / 2)], ['left wall', o.left, by(stone, 0)], ['right wall', o.right, by(stone, W)], ['floor', o.floor, by('#a8957c', W / 2)], ['great window', rose, between([GLASS[0], GLASS[2]], 0.4)], ['pews on the left', upright([-3.3, -1.05], 6.2, 0.95), t('#6d4a34')], ['pews on the right', upright([1.05, 3.3], 6.2, 0.95), t('#6d4a34')]].filter((q) => q[1].length > 2),
        back(p) {
            body(p, 'church');
            for (const [n, c, size, angle] of [['ceiling', '#a89a86', 30, 0.02], ['floor', '#a8957c', 24, 0.01], ['back', stone, 20, 1.55], ['left', stone, 26, 1.55], ['right', stone, 26, 1.55]]) grade(p, o[n], (x, y) => between([by(c, x), tone.shade], n === 'ceiling' ? 0.25 : 0.22 * (1 - Math.min(1, y / (H * 0.6)))), { size: size * k, angle, long: 3, stray: 0.03, broken: 0.006, ...(n === 'floor' || n === 'ceiling' ? { bleed: 18 * k } : {}), name: n });
            cobbles(p, cam, { from: -3.8, to: 3.8, far: deep, stone: [0.7, 0.7], much: 0.5, paints: [by('#b9a68c', W * 0.6), by('#98866e', W * 0.4)] });
            // Ribs of stone up both walls and over.
            for (const z of [13.6, 11.4, 8.8, 6]) { const line = [[-3.85, 0], [-3.85, 4.9], [-2.6, 6.5], [0, 7.3], [2.6, 6.5], [3.85, 4.9], [3.85, 0]].map(([x, y]) => cam.at([x, y, z])); p.brush(line, by('#ddd0b6', W / 2), { brush: 'round', size: Math.max(3, cam.size(z) * 0.16), manner: 'draw evenly', reach: 9000 }); }
            const pane = (q, seed, m) => p.passage('coloured glass', () => { blockIn(p, q, between([GLASS[0], '#20263a'], 0.35), { size: Math.max(3, m), name: 'leads' }); dabs(p, q, GLASS, { brush: 'flat', size: Math.max(2.6, m * 0.9), every: Math.max(3.4, m * 1.15), long: 1.1, lie: 1.5, stray: 0.25, gather: 0, vary: 0.1, loose: 0.35, seed, name: 'glass' }); });
            for (const [i, q] of lights.entries()) pane(q.o, i, 8 * k); pane(rose, 9, 9 * k); for (const l of [B.line([0, 2.5], [0, 6.3]), B.line([-1.2, 3.7], [1.2, 3.7]), B.line([-1.2, 4.9], [1.2, 4.9]), [...rose, rose[0]]]) p.brush(l, by('#ddd0b6', W / 2), { brush: 'round', size: 4.5 * k, manner: 'draw evenly', reach: 9000 });
            const cloth = upright([-1.1, 1.1], 12.4, 1, 0); slab(p, cloth, t('#efe6d2')); slab(p, upright([-1.1, 1.1], 12.35, 0.12, 0.98), t('#b5483c'));
            // Colour from the glass lying on the floor, by day.
            if (hour.dark < 0.3 && !hour.flat) { const s = side === 'left' ? 1 : -1; body(p, 'colour on the floor', 'filbert'); p.passage('colour on the floor', () => { for (let i = 0; i < 40; i++) { const x = s * (-1 + 2.6 * chance(i, 1)), z = 5 + 5 * chance(i, 2), [u, v] = cam.at([x, 0, z]), m = cam.size(z); p.brush([[u, v], [u + m * 0.16, v + 1]], between([by('#b9a68c', u), GLASS[i % 6]], 0.45), { size: Math.max(2.5, m * 0.06), manner: 'press and lift' }); } }); }
            body(p, 'pews'); p.passage('pews', () => { for (const { z, a, b } of pews) { const c = between([t('#6d4a34'), by(stone, W / 2)], Math.min(0.4, (z - 6) / 16)); slab(p, upright([a, b], z, 0.92), c, { most: 40 }); p.brush([cam.at([a, 0.93, z]), cam.at([b, 0.93, z])], between([c, tone.warm], 0.4), { brush: 'round', size: Math.max(1.8, cam.size(z) * 0.035), manner: 'draw evenly' }); const e = a < 0 ? b : a; slab(p, upright([e - 0.05, e + 0.05], z - 0.02, 1.04), between([c, tone.shade], 0.3)); } });
        },
    };
}

/** Each by its name, as PLACES has them. */
export const OUTDOORS = { farmyard, park, beach, wood, mountain, garden, river, market, station, rooftop, harvest, church };
