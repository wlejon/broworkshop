// map.js — a map of bro.geo that is gone over: places that appear, ways that are drawn, and a view that moves.
//
//   params: {
//     map: { theme: 'paper', bounds: [-12, 35, 32, 60], layers: [{ data: 'maps/countries.geojson', as: 'country' }] },
//                                  // as bro.geo.map takes it (docs/geo-map-api.js); a path for `data` keeps a film small
//     view: { keys: [{ t: 0, v: [10, 48, 1], e: 'inOutCubic' }, { t: 90, v: [2.4, 48.9, 3] }] },
//                                  // [longitude, latitude, zoom]; at 1 the whole map fills the box
//     routes: [{ through: [[-0.1, 51.5], [2.35, 48.86]], from: 0.5, until: 2.5, colour, width: 0.006, tip: true }],
//     places: [{ at: [2.35, 48.86], name: 'Paris', from: 2.4, side: 'right', colour }],
//     size: 0.042,                 // of the names, a part of the picture's height
//     sharp: 2,                    // how much more finely the map is painted than the box, for zooming in
//     accent, ink, halo, font, box, ground,
//   }
//
// Ways go along great circles. A title, legend or scale that the map has would move with it, so it has none
// unless `map` asks.

import { SANS, boxIn, fontAt, ground, once, progress } from './common.js';

const sheetOf = once(({ map, sharp, w, h }) => {
    const m = bro.geo.map({ legend: false, scaleBar: false, north: false, frame: false, margin: 0, ...map, width: w, height: h }), c = new OffscreenCanvas(Math.ceil(w * sharp), Math.ceil(h * sharp)), ctx = c.getContext('2d');
    ctx.scale(sharp, sharp);
    m.draw(ctx);
    return { image: c, projection: m.projection };
}, 3);

// A way as points of the map, a step every hundredth of each leg; broken where the map ends.
const wayOf = once(({ through, sheet }) => {
    const { projection } = sheetOf(sheet), runs = [[]];
    let long = 0;
    for (let i = 0; i + 1 < through.length; i++) for (let k = i ? 1 : 0; k <= 100; k++) {
        const p = projection.project(bro.geo.between(through[i], through[i + 1], k / 100)), run = runs[runs.length - 1], last = run[run.length - 1];
        // Beyond the horizon, or over the edge of a map of the world.
        if (!p || (last && Math.hypot(p[0] - last.x, p[1] - last.y) > sheet.w / 3)) { if (run.length) runs.push([]); if (!p) continue; }
        const now = runs[runs.length - 1], before = now[now.length - 1];
        if (before) long += Math.hypot(p[0] - before.x, p[1] - before.y);
        now.push({ x: p[0], y: p[1], at: long });
    }
    return { runs, long };
}, 40);

export function draw(ctx, { t, width, height, params }) {
    ground(ctx, params, width, height);
    const box = boxIn(params, width, height), { map, sharp = 2, view = null, routes = [], places = [], accent = '#d1432b', ink = '#22252b', halo = '#fffdf6', font = SANS } = params;
    const w = Math.round(box.w), h = Math.round(box.h), sheet = { map, sharp, w, h }, { image, projection } = sheetOf(sheet), size = (params.size || 0.042) * height;
    let zoom = 1, cx = w / 2, cy = h / 2;
    if (view) {
        const p = projection.project([view[0], view[1]]);
        zoom = Math.max(1, view[2] || 1);
        // Not past the map's edge.
        if (p) { cx = Math.min(w - w / 2 / zoom, Math.max(w / 2 / zoom, p[0])); cy = Math.min(h - h / 2 / zoom, Math.max(h / 2 / zoom, p[1])); }
    }
    const X = (x) => box.x + w / 2 + (x - cx) * zoom, Y = (y) => box.y + h / 2 + (y - cy) * zoom;
    ctx.save();
    ctx.beginPath();
    ctx.rect(box.x, box.y, w, h);
    ctx.clip();
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(image, X(0), Y(0), w * zoom, h * zoom);
    ctx.lineCap = ctx.lineJoin = 'round';
    for (const r of routes) {
        const from = r.from || 0, u = progress(t, from, (r.until === undefined ? from + 1.5 : r.until) - from, r.ease || 'inOut');
        if (u <= 0) continue;
        const { runs, long } = wayOf({ through: r.through, sheet }), reach = long * u, wide = (r.width || 0.006) * height;
        let tip = null;
        ctx.beginPath();
        for (const run of runs) run.forEach((p, i) => {
            const before = run[i - 1];
            if (i === 0) { if (p.at <= reach) { ctx.moveTo(X(p.x), Y(p.y)); tip = p; } return; }
            if (before.at > reach) return;
            const k = p.at > reach ? (reach - before.at) / (p.at - before.at || 1) : 1;
            tip = { x: before.x + (p.x - before.x) * k, y: before.y + (p.y - before.y) * k };
            ctx.lineTo(X(tip.x), Y(tip.y));
        });
        ctx.strokeStyle = halo;
        ctx.lineWidth = wide * 2;
        ctx.stroke();
        ctx.strokeStyle = r.colour || accent;
        ctx.lineWidth = wide;
        ctx.stroke();
        if (r.tip !== false && tip && u < 1) { ctx.fillStyle = r.colour || accent; ctx.beginPath(); ctx.arc(X(tip.x), Y(tip.y), wide * 1.8, 0, 7); ctx.fill(); }
    }
    const base = ctx.globalAlpha;
    for (const p of places) {
        const at = projection.project(p.at), since = t - (p.from || 0);
        if (!at || since < 0) continue;
        const x = X(at[0]), y = Y(at[1]), r = size * 0.24 * progress(since, 0, 0.4, 'outBack'), ring = progress(since, 0, 0.9);
        if (ring < 1) { ctx.globalAlpha = base * (1 - ring); ctx.strokeStyle = p.colour || accent; ctx.lineWidth = size * 0.07; ctx.beginPath(); ctx.arc(x, y, size * (0.25 + 0.9 * ring), 0, 7); ctx.stroke(); }
        ctx.globalAlpha = base;
        ctx.fillStyle = halo;
        ctx.beginPath(); ctx.arc(x, y, Math.max(0, r * 1.45), 0, 7); ctx.fill();
        ctx.fillStyle = p.colour || accent;
        ctx.beginPath(); ctx.arc(x, y, Math.max(0, r), 0, 7); ctx.fill();
        if (!p.name) continue;
        const [dx, dy, align] = { right: [0.62, 0, 'left'], left: [-0.62, 0, 'right'], top: [0, -0.95, 'center'], bottom: [0, 0.95, 'center'] }[p.side || 'right'];
        ctx.globalAlpha = base * progress(since, 0.15, 0.35);
        ctx.font = fontAt(size, { font, weight: 650 });
        ctx.textAlign = align;
        ctx.textBaseline = 'middle';
        ctx.strokeStyle = halo;
        ctx.lineWidth = size * 0.22;
        ctx.strokeText(p.name, x + dx * size, y + dy * size);
        ctx.fillStyle = ink;
        ctx.fillText(p.name, x + dx * size, y + dy * size);
        ctx.globalAlpha = base;
    }
    ctx.restore();
}
