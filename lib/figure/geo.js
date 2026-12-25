// lib/figure/geo.js — maps, through bro.geo: areas and lines coloured by their
// properties (`geo`), and rows at their longitude and latitude (`geodot`).
// bro ships no map data: give a layer from `bro.geo.read` or GeoJSON.
//
//   const land = await bro.geo.read('countries.geojson');
//   figure(land, { marks: [geo({ color: 'density', text: 'name' })] })
//   figure(cities, { marks: [geo(land), geodot({ lon: 'lon', lat: 'lat', r: 'people' })] })

import { def } from "./marks.js";
import { Path } from "./list.js";
import { dotSize } from "./draw.js";

/** The projection the panel's maps share: the first one named, fitted to all that lies on it. */
function mapOf(p) {
    if (p.map) return p.map;
    const on = p.layers.filter((l) => l.geo), named = on.find((l) => l.geo.projection), pad = p.theme.text * 0.4, b = p.box, flat = on.some((l) => l.geo.layer.crs === 0);
    let name = named ? named.geo.projection : flat ? 'plane' : 'equalEarth', more = {};
    if (typeof name === 'object') { const { name: k = 'equalEarth', ...rest } = name; name = k; more = rest; }
    const fits = on.filter((l) => l.geo.fit !== false && l.geo.layer.length).map((l) => l.geo.layer), box = [b.x + pad, b.y + pad, b.x + b.w - pad, b.y + b.h - pad];
    return (p.map = bro.geo.projection(name, { box, view: [b.x, b.y, b.x + b.w, b.y + b.h], ...(fits.length && !more.world ? { fit: fits } : {}), ...more }));
}

/** Features as drawn, one path each; lines stay open. */
function drawn(proj, layer, f) {
    const r = proj.runs(layer, f), d = new Path(), pts = [];
    for (let k = 0; k + 1 < r.starts.length; k++) {
        const q = r.xy.subarray(r.starts[k] * 2, r.starts[k + 1] * 2);
        if (r.kinds[k] === 2) for (let i = 0; i < q.length; i += 2) pts.push(q[i], q[i + 1]); else if (q.length >= 4) d.poly(q, r.kinds[k] === 1);
    }
    return { d, pts, area: r.kinds.indexOf(1) >= 0 };
}

const asLayer = (data) => (typeof data.toGeoJSON === 'function' ? data : bro.geo.from(data));

/**
 * geo(layer, { color, text, projection, graticule, fill, stroke }): a map.
 * `projection` is a name ('equalEarth', 'mercator', 'albers', ...) or
 * `{ name, center, parallels, world: true }`; `graticule` true or degrees.
 */
export const geo = def('geo', (env) => {
    const { o, t, theme: th } = env, src = env.mark.data || t.origin;
    if (!src || typeof src !== 'object') throw new Error('figure: geo() needs a bro.geo layer or GeoJSON');
    const layer = asLayer(src), n = layer.length, text = o.text != null ? env.ch('text').values : null, color = env.color;
    return [env.layer('own', n, { geo: { layer, projection: o.projection, fit: o.fit }, color: color && color.values.length === n ? color : null, quiet: !color && !o.text, tip: env.tips(...(color ? ['color'] : [])).concat(text ? [{ label: null, values: text }] : []), draw(p, l) {
        const proj = mapOf(p), T = th.text;
        if (o.graticule) { const g = bro.geo.graticule({ step: o.graticule === true ? 15 : o.graticule }); p.add({ k: 'group', clip: [p.box.x, p.box.y, p.box.w, p.box.h], items: [{ k: 'path', role: 'grid', d: drawn(proj, g).d, stroke: th.grid, width: th.line * 0.4 }] }, 'grid'); }
        const placed = [];
        for (let i = 0; i < n; i++) {
            const f = drawn(proj, layer, i), plain = !color && !env.paint && !o.fill;
            if (f.d.d.length) {
                if (f.area) p.shape(l, i, f.d, { fill: o.fill || (plain ? th.land : p.colorAt(l, i)), stroke: o.stroke || th.bg, width: o.width ?? th.line * 0.4 }, proj.middle(layer, i));
                else p.add({ k: 'path', d: f.d, stroke: o.stroke || p.colorAt(l, i), width: o.width ?? th.line * 0.8, layer: l, i });
            }
            if (f.pts.length) p.add({ k: 'dots', x: f.pts.filter((_, k) => k % 2 === 0), y: f.pts.filter((_, k) => k % 2), r: th.size, fill: p.colorAt(l, i), layer: l });
            const c = text && text[i] != null && proj.middle(layer, i);
            if (c) placed.push({ x: c[0], y: c[1], text: String(text[i]), size: T * 0.88, fill: th.ink, halo: true, radius: 0, priority: layer.area(i) });
        }
        for (const q of placed) p.labels.push(q);
    } })];
});

/** geodot({ lon, lat, color, r, text }): dots at places, over a map. */
export const geodot = def('geodot', (env) => {
    const { o, t, theme: th } = env, lon = env.ch('lon', o.lon ?? 'lon').values, lat = env.ch('lat', o.lat ?? 'lat').values, r = o.r != null && typeof o.r !== 'number' ? env.ch('r') : null, text = o.text != null ? env.ch('text').values : null;
    // The map is fitted to those that have a place.
    const n = t.n, real = Array.from({ length: n }, (_, i) => i).filter((i) => Number.isFinite(lon[i]) && Number.isFinite(lat[i])), steps = Uint32Array.from({ length: real.length + 1 }, (_, i) => i);
    const layer = bro.geo.fromArrays({ xy: Float64Array.from(real.flatMap((i) => [lon[i], lat[i]])), parts: steps, kinds: new Uint8Array(real.length), features: steps });
    return [env.layer('own', n, { geo: { layer, projection: o.projection, fit: o.fit }, swatch: 'dot', color: env.color, r, rows: env.source(), tip: [...(text ? [{ label: null, values: text }] : []), ...env.tips('color', 'r')], draw(p, l) {
        const proj = mapOf(p), X = new Float64Array(n), Y = new Float64Array(n), one = typeof o.r === 'number' ? o.r : dotSize(th, n);
        X.fill(NaN); Y.fill(NaN);
        for (const i of real) { const q = proj.project([lon[i], lat[i]]); X[i] = q ? q[0] : NaN; Y[i] = q ? q[1] : NaN; }
        const R = r ? Float64Array.from(r.values, p.scales.r.map) : one, idx = Array.from({ length: n }, (_, i) => i), cols = p.colors(l);
        if (r) idx.sort((a, b) => R[b] - R[a]);
        p.add({ k: 'dots', idx, x: idx.map((i) => X[i]), y: idx.map((i) => Y[i]), r: r ? idx.map((i) => R[i]) : one, fill: typeof cols === 'string' ? cols : idx.map((i) => cols[i]), stroke: th.bg, width: th.line * 0.4, alpha: r ? 0.75 : 0.9, layer: l });
        p.targets.push({ k: 'points', layer: l, x: X, y: Y, r: R });
        for (let i = 0; i < n; i++) {
            if (X[i] !== X[i]) continue;
            const q = r ? R[i] : one;
            if (n <= 1500) p.solid.push([X[i] - q, Y[i] - q, X[i] + q, Y[i] + q]);
            if (text && text[i] != null) p.labels.push({ x: X[i], y: Y[i], text: String(text[i]), size: th.text * 0.92, fill: th.ink, halo: true, radius: q + 1, priority: r ? r.values[i] : 0 });
        }
    } })];
});
