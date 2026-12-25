// country/buildings.js: Hallemark's houses, made for the box one looks at. They stand along
// the streets: blocks with yards in the middle of a city, then rows, and single ones farther
// out. In the middle of each place is a church, in towns a market hall too.

import { Gather } from './shapes.js';

const LINED = new Set(['residential', 'tertiary', 'secondary', 'primary']);
const ONE = 111195;            // metres to a degree of latitude
const CLEAR = 22;              // metres kept free at each end of a street's piece, for the crossing

function chance(a, b, k) {
    let h = Math.imul(a, 374761393) ^ Math.imul(b, 668265263) ^ Math.imul(k + 1, 1274126177);
    h = Math.imul(h ^ (h >>> 13), 1103515245);
    h = Math.imul(h ^ (h >>> 16), 2246822519);
    return ((h ^ (h >>> 13)) >>> 0) / 4294967296;
}

// How far a point is from a piece of road, [ax, ay, bx, by].
function away([ax, ay, bx, by], x, y) {
    const dx = bx - ax, dy = by - ay, t = Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy || 1)));
    return Math.hypot(x - ax - dx * t, y - ay - dy * t);
}

// Whether a piece of road touches the box about x and y whose half sides are p and q.
function crosses([ax, ay, bx, by], x, y, p, q) {
    let from = 0, to = 1;
    for (const [a, d, half] of [[ax - x, bx - ax, p], [ay - y, by - ay, q]]) {
        if (Math.abs(d) < 1e-9) {
            if (Math.abs(a) > half) return false;
            continue;
        }
        const s = (-half - a) / d, t = (half - a) / d;
        from = Math.max(from, Math.min(s, t));
        to = Math.min(to, Math.max(s, t));
    }
    return from <= to;
}

// Metres about the middle of a place of so many people that streets' houses leave free.
const squareOf = (n) => (n > 50000 ? 115 : n > 5000 ? 78 : 54);

/**
 * A function from a box in degrees to a layer of the outlines in it and a little around it,
 * or null. The same house comes out the same for any box.
 */
export function housesOf({ roads, places, heights }) {
    const { xy, parts, features } = roads.arrays(), classes = roads.column('highway'), people = places.column('people');
    const centres = Array.from({ length: places.length }, (_, i) => places.labelPoint(i));
    return ([west, south, east, north]) => {
        const middle = (south + north) / 2, wide = ONE * Math.cos(middle * Math.PI / 180), more = 260;
        const box = [west - more / wide, south - more / ONE, east + more / wide, north + more / ONE], out = new Gather(2);
        // Pieces of road near by, each measured from its own beginning.
        const near = [];
        for (const f of bro.geo.search(roads, box)) {
            for (let p = features[f]; p < features[f + 1]; p++) {
                for (let i = parts[p]; i + 1 < parts[p + 1]; i++) {
                    const a = [xy[i * 2], xy[i * 2 + 1]], b = [xy[i * 2 + 2], xy[i * 2 + 3]];
                    if (Math.max(a[0], b[0]) < box[0] || Math.min(a[0], b[0]) > box[2] || Math.max(a[1], b[1]) < box[1] || Math.min(a[1], b[1]) > box[3]) continue;
                    near.push({ f, i, a, b });
                }
            }
        }
        // A rectangle: `at` is its middle, `u` the way its front runs; sides in metres.
        const add = (at, k, u, across, along, tags) => {
            const n = [-u[1], u[0]];
            out.add([[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([s, t]) => [at[0] + (u[0] * s * along / 2 + n[0] * t * across / 2) / k, at[1] + (u[1] * s * along / 2 + n[1] * t * across / 2) / ONE]), tags);
        };
        const within = (p, m) => p[0] > west - m / wide && p[0] < east + m / wide && p[1] > south - m / ONE && p[1] < north + m / ONE;

        for (const { f, i, a, b } of near) {
            if (!LINED.has(classes[f])) continue;
            const k = ONE * Math.cos(a[1] * Math.PI / 180), dx = (b[0] - a[0]) * k, dy = (b[1] - a[1]) * ONE, long = Math.hypot(dx, dy);
            if (long < 12) continue;
            const mid = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2], [town] = bro.geo.nearest(places, mid);
            if (!town) continue;
            // 0 in the middle of a town, 1 where its houses end.
            const centre = centres[town.index], n = people[town.index], size = 1500 * Math.sqrt(n / 50000), out_there = town.distance / Math.max(size, 220);
            if (out_there > 1) continue;
            const street = classes[f] === 'residential' || long > 150, u = [dx / long, dy / long], seed = Math.round(a[0] * 1e6) ^ i;
            const tall = n > 60000 && out_there < 0.3, row = !tall && n > 9000 && out_there < 0.55, square = squareOf(n);
            // One behind the houses, `far` metres from the middle of the street, where that is nearer than any other.
            const behind = (c, far, side, u2, deep, wide2, tags) => {
                const x = u[0] * c - u[1] * far * side, y = u[1] * c + u[0] * far * side, at = [a[0] + x / k, a[1] + y / ONE], half = Math.max(deep, wide2) / 2;
                if (!within(at, 40) || Math.hypot((at[0] - centre[0]) * k, (at[1] - centre[1]) * ONE) < square + half) return;
                if (!(heights.at(at) > 0.6) || near.some((o) => (o.f !== f || o.i !== i) && away([(o.a[0] - a[0]) * k, (o.a[1] - a[1]) * ONE, (o.b[0] - a[0]) * k, (o.b[1] - a[1]) * ONE], x, y) < far + (o.f === f ? 0 : half))) return;
                add(at, k, u2, deep, wide2, tags);
            };
            for (const side of [-1, 1]) {
                let s = street ? CLEAR : 3, j = side < 0 ? 0 : 500;
                while (j < 1000) {
                    // Tall ones on the pavement, some behind a forecourt; rows step back together; single ones each as it likes.
                    const r = (q) => chance(seed, j, q), group = chance(seed, Math.floor(j / 6), 20), along = tall ? 22 + 22 * r(0) : row ? 8 + 5 * r(0) : 8.5 + 6 * r(0), across = tall ? 13 + 4 * r(1) : row ? 10 + 2 * r(1) : 7.5 + 3 * r(1);
                    const back = tall ? (r(2) < 0.14 ? 14 : 7.5) : row ? 6.8 + 5 * group * group : 8.5 + 5 * group + 9 * r(2) * r(2);
                    const gap = tall ? (r(3) < 0.2 ? 9 : 0.3) : row ? (r(3) < 0.12 ? 7 : 0.05) : 6 + 9 * r(3) + 26 * out_there * r(4);
                    if (s + along > long - (street ? CLEAR : 3)) break;
                    const c = s + along / 2, off = (back + across / 2) * side, x = u[0] * c - u[1] * off, y = u[1] * c + u[0] * off, at = [a[0] + x / k, a[1] + y / ONE];
                    s += along + gap;
                    j++;
                    // (Far enough out for what stands behind one to be made with the box it is in.)
                    if (!within(at, 100) || r(5) < 0.05 + 0.25 * out_there) continue;
                    // The churchyard and the market are left free.
                    if (Math.hypot((at[0] - centre[0]) * k, (at[1] - centre[1]) * ONE) < square + along / 2 - 6) continue;
                    const up = heights.at(at);
                    if (!(up > 0.6)) continue;
                    // Not on another road.
                    const reach = Math.hypot(along, across) / 2 + 3.5;
                    if (near.some((o) => (o.f !== f || o.i !== i) && away([(o.a[0] - a[0]) * k, (o.a[1] - a[1]) * ONE, (o.b[0] - a[0]) * k, (o.b[1] - a[1]) * ONE], x, y) < (classes[o.f] === classes[f] && o.f === f ? across / 2 + 2 : reach))) continue;
                    const rear = back + across, sideways = [-u[1], u[0]];
                    if (tall) {
                        // The nearer to the middle the higher; wings and houses in the yards close the blocks.
                        const levels = 3 + Math.floor(2.4 * r(7) + 2.2 * (1 - out_there / 0.3) + (n > 300000 ? 2.5 * r(8) : 0)), roof = r(10) < 0.55 ? 'gabled' : 'flat';
                        add(at, k, u, across, along, { building: r(6) < 0.3 ? 'office' : 'apartments', 'building:levels': levels, 'roof:shape': roof });
                        const deep = 12 + 9 * r(11);
                        if (r(12) < 0.6) behind(c + (r(13) < 0.5 ? -1 : 1) * (along / 2 - 5.5), rear + deep / 2 - 0.3, side, sideways, 11, deep, { building: 'apartments', 'building:levels': Math.max(2, levels - 1), 'roof:shape': 'flat' });
                        if (r(14) < 0.4) behind(c, rear + 34, side, u, 11, along * 0.8, { building: 'apartments', 'building:levels': Math.max(2, levels - 1), 'roof:shape': 'gabled' });
                    } else if (row) {
                        add(at, k, u, across, along, { building: 'terrace', 'building:levels': 2 + Math.floor(2 * r(7)), 'roof:shape': 'gabled' });
                        if (r(11) < 0.3) behind(c, rear + 2.2, side, sideways, along * 0.45, 5, { building: 'house', 'building:levels': 1, 'roof:shape': 'flat' });
                        if (r(12) < 0.35) behind(c, rear + 17 + 4 * r(13), side, u, 4, 4.5, { building: 'shed' });
                        // Now and then a workshop in the yard.
                        if (r(14) < 0.05) behind(c, rear + 26, side, u, 13, 20, { building: 'industrial', height: 6 });
                    } else {
                        // A little askew, some with their gable to the street.
                        const w = 0.14 * (r(9) - 0.5), v = [u[0] * Math.cos(w) - u[1] * Math.sin(w), u[0] * Math.sin(w) + u[1] * Math.cos(w)], turned = along < across * 1.35 && r(10) < 0.45;
                        add(at, k, v, turned ? along : across, turned ? across : along, { building: 'house', 'building:levels': r(7) < 0.4 ? 1 : 2, 'roof:shape': r(8) < 0.7 ? 'gabled' : 'hipped' });
                        if (r(11) < 0.45) behind(c + (r(12) - 0.5) * along, rear + 7 + 8 * r(13), side, v, 4 + 1.5 * r(14), 5.5, { building: 'garage' });
                    }
                }
            }
        }
        // At the middle of each place a church, its tower to the west, and in towns a market hall
        // across the square, wherever the streets that meet there leave room.
        for (const t of bro.geo.search(places, box)) {
            if (!within(centres[t], 130)) continue;
            const [lon, lat] = centres[t], k = ONE * Math.cos(lat * Math.PI / 180), n = people[t], city = n > 50000, square = squareOf(n), stand = [];
            const room = (long, wide) => {
                const r = Math.hypot(long, wide) / 2;
                for (let turn = 0; turn < 72; turn++) {
                    const w = turn * Math.PI / 12 + chance(t, stand.length, 1) * 6.28, far = r + 8 + Math.floor(turn / 24) * 12;
                    const x = Math.cos(w) * far, y = Math.sin(w) * far;
                    if (far + r > square - 10 || stand.some((s) => Math.hypot(s[0] - x, s[1] - y) < s[2] + r + 6)) continue;
                    // Streets keep their width beside its sides, which lie east and north.
                    if (near.some((o) => crosses([(o.a[0] - lon) * k, (o.a[1] - lat) * ONE, (o.b[0] - lon) * k, (o.b[1] - lat) * ONE], x, y, long / 2 + 7, wide / 2 + 7))) continue;
                    stand.push([x, y, r]);
                    return (dx, dy) => [lon + (x + dx) / k, lat + (y + dy) / ONE];
                }
                return null;
            };
            // As large as there is room for.
            for (const share of [1, 0.8, 0.62, 0.45]) {
                const long = share * (city ? 50 : n > 5000 ? 34 : 22), nave = long * 0.34, tower = share * (city ? 10 : 6.6), church = room(long + tower, long * (city ? 0.62 : 0.4));
                if (!church) continue;
                const high = city ? 27 : n > 5000 ? 19 : 13;
                add(church(tower / 2, 0), k, [1, 0], nave, long, { building: 'church', height: high, 'roof:shape': 'gabled' });
                if (city) add(church(tower / 2 + long * 0.14, 0), k, [0, 1], nave * 0.8, long * 0.62, { building: 'church', height: high - 1, 'roof:shape': 'gabled' });
                add(church(-long / 2, 0), k, [1, 0], tower, tower, { building: 'church', height: city ? 68 : n > 5000 ? 42 : 27, 'roof:shape': 'pyramidal' });
                break;
            }
            for (const share of n > 5000 ? [1, 0.7] : []) {
                const [w, d] = city ? [46 * share, 19 * share] : [26 * share, 13 * share], hall = room(w, d);
                if (!hall) continue;
                add(hall(0, 0), k, [1, 0], d, w, { building: 'public', height: city ? 18 : 12, 'roof:shape': 'hipped' });
                add(hall(0, 0), k, [1, 0], 5, 5.2, { building: 'public', height: city ? 30 : 20, 'roof:shape': 'pyramidal' });
                break;
            }
        }
        return out.count ? out.layer('Houses') : null;
    };
}
