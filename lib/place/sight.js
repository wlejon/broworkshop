// lib/place/sight.js: sight lines past houses, trees and hills: from one place to another,
// all that is seen from a place, and from where on the streets something is seen.

import { compass } from '/lib/sky/coords.js';
import { Answer, capital, far, listed, share } from './words.js';

const APART = 10, RAD = Math.PI / 180;

/** `eye` and `target` are metres above the ground; the top of a building where `to` is one and `target` is not given. */
export function sight(here, { from, to, eye = 1.7, target, reach = 1500 } = {}) {
    if (!from && !to) throw new TypeError('place: a sight line needs `from`, `to` or both');
    const assumed = ['Houses are blocks up to the middle of their roofs, and trees are taken as dense, in leaf or not.'];
    return from && to ? line(here, from, to, { eye, target, assumed }) : from ? around(here, from, { eye, reach, target: target || 0, assumed }) : towards(here, to, { eye, target, reach, assumed });
}

const inside = (here, place, what) => { const [x, y] = here.surface.xy(place); if (!here.surface.within(x, y)) throw new RangeError(`place: ${what} is not on the map`); return [x, y]; };
// The point looked at: its height above the sea, and the building it is a part of.
function goal(here, place, target) {
    const { surface } = here, [x, y] = inside(here, place, 'what is looked at'), i = surface.at(x, y), b = surface.building[i], up = target ?? (b >= 0 ? surface.walls[i] : 0);
    const name = b >= 0 && here.buildings[b].name || (here.things.find((t) => t.name && Math.hypot(t.x - x, t.y - y) < 25) || {}).name || '';
    return { x, y, z: surface.height(x, y) + up, b, name: name || (b >= 0 ? `the building at ${here.spot(x, y)}` : here.spot(x, y)) };
}

function line(here, from, to, { eye, target, assumed }) {
    const { surface } = here, [x, y] = inside(here, from, 'the viewpoint'), g = goal(here, to, target), own = surface.building[surface.at(x, y)], but = [g.b, own].filter((b) => b >= 0);
    const z = surface.height(x, y) + eye, d = Math.hypot(g.x - x, g.y - y), hit = surface.between(x, y, z, g.x, g.y, g.z, { but }), seen = !(hit.over > 0), sentences = [];
    const f = d ? hit.metres / d : 0, at = [x + (g.x - x) * f, y + (g.y - y) * f], blocker = seen ? null : { what: hit.what, metres: hit.metres, over: hit.over, place: surface.place(...at) };
    const side = compass(Math.atan2(g.x - x, g.y - y) / RAD);
    if (seen) sentences.push(`From ${here.spot(x, y)} ${g.name} is in sight, ${far(d)} to the ${side}.`);
    else {
        const house = hit.what === 'house' ? here.buildings[surface.building[hit.i]] : null, what = house ? house.name || `a building at ${here.spot(...at)}` : hit.what === 'tree' ? `trees at ${here.spot(...at)}` : `the ground at ${here.spot(...at)}`;
        sentences.push(`From ${here.spot(x, y)} ${g.name} is hidden, ${far(d)} to the ${side}: ${what} ${hit.what === 'tree' ? 'stand' : 'stands'} ${hit.over < 1 ? 'just' : `${Math.round(hit.over)} m`} too high, ${far(hit.metres)} away.`);
        // How high one would have to be to look over what stands closest to the line.
        const rises = hit.over / Math.max(0.05, 1 - f);
        if (rises < 40) sentences.push(`It would come into sight about ${Math.max(1, Math.ceil(rises + eye - 1.7))} m higher up${hit.what === 'tree' ? ', or in part between the trees in winter' : ''}.`);
    }
    return new Answer(here, {
        sentences, assumed, seen, metres: d, blocker,
        draw: () => ({
            title: 'Line of sight', layers: [
                { data: here.layer(1, [[[x, y], seen ? [g.x, g.y] : at]], [{}]), as: 'route', stroke: '#2b7a78', width: 3, title: 'Seen', detail: 0 },
                ...(seen ? [] : [{ data: here.layer(1, [[at, [g.x, g.y]]], [{}]), as: 'route', stroke: '#a63a2b', width: 2, dash: [5, 4], casing: null, title: 'Hidden', detail: 0 }]),
                { data: here.points([{ x, y }, g], (p, i) => ({ name: i ? capital(g.name) : 'from here' })), as: 'place', label: 'name', fill: '#1d2b3a' },
            ],
        }),
    });
}

/** All of the ground that is seen from a place, by bro.geo.viewshed over houses and trees. */
function around(here, from, { eye, target, reach, assumed }) {
    const { surface } = here, [x, y] = inside(here, from, 'the viewpoint'), own = surface.building[surface.at(x, y)], values = Float32Array.from(surface.ground), at = surface.at(x, y);
    for (let i = 0; i < values.length; i++) if (surface.building[i] !== own || own < 0) values[i] += Math.max(surface.walls[i], surface.crowns[i]);
    // Under a tree one looks out below its crown.
    if (surface.crowns[at] > 0) for (let i = 0; i < values.length; i++) if (surface.crowns[i] > 0 && surface.building[i] < 0 && Math.hypot((i % surface.cols + 0.5) * surface.cell - x, surface.high - (Math.floor(i / surface.cols) + 0.5) * surface.cell - y) < 8) values[i] = surface.ground[i];
    const raster = bro.geo.viewshed(surface.raster(values), from, { eye, target, reach }), v = raster.band(0), sides = new Float64Array(8), seenIn = new Set();
    let all = 0, seen = 0;
    for (let i = 0; i < v.length; i++) {
        if (v[i] !== v[i]) continue;
        const b = surface.building[i];
        if (v[i] && b >= 0) seenIn.add(b);
        if (b >= 0) continue;
        all++;
        if (!v[i]) continue;
        seen++;
        const dx = (i % surface.cols + 0.5) * surface.cell - x, dy = surface.high - (Math.floor(i / surface.cols) + 0.5) * surface.cell - y;
        sides[Math.round((Math.atan2(dx, dy) / RAD + 360) / 45) % 8] += 1;
    }
    const best = sides.indexOf(Math.max(...sides)), ground = seen * surface.cell ** 2 / 10000, names = [...seenIn].map((b) => here.buildings[b].name).filter(Boolean), sentences = [];
    sentences.push(`From ${here.spot(x, y)} one sees ${share(all ? seen / all : 0)} of the ground ${reach < Math.hypot(surface.wide, surface.high) ? `within ${far(reach)}` : 'on the map'}, ${ground < 10 ? ground.toFixed(1) : Math.round(ground)} hectares.`);
    if (seen) sentences.push(`The view is widest to the ${compass(best * 45)}.`);
    if (names.length) sentences.push(`In sight: ${listed(names.slice(0, 5))}.`);
    const shown = bro.geo.raster({ like: raster, values: Float32Array.from(v, (s) => (s > 0 ? 1 : NaN)) });
    return new Answer(here, {
        sentences, assumed, raster, share: all ? seen / all : 0, hectares: ground, buildings: [...seenIn],
        draw: () => ({ title: 'What is seen from here', under: [{ raster: shown, ramp: [[0, '#f0c040'], [1, '#f0c040']], range: [0, 1], opacity: 0.6 }], layers: [{ data: here.points([{ x, y }], () => ({ name: 'from here' })), as: 'place', label: 'name', fill: '#1d2b3a', radius: 5 }] }),
    });
}

/** The streets from which something is seen. */
function towards(here, to, { eye, target, reach, assumed }) {
    const { surface } = here, g = goal(here, to, target), but = g.b >= 0 ? [g.b] : [], pieces = here.ways.pieces.filter((s) => s.walk.grade !== 'no' && Math.hypot(s.x - g.x, s.y - g.y) < reach + s.metres);
    const seen = new Map(pieces.map((s) => {
        const n = Math.max(1, Math.round(s.metres / APART));
        let yes = 0;
        for (let k = 0; k < n; k++) {
            const t = ((k + 0.5) / n - 0.5) * s.metres, x = s.x + s.dx * t, y = s.y + s.dy * t;
            if (surface.between(x, y, surface.height(x, y) + eye, g.x, g.y, g.z, { but }).over <= 0) yes++;
        }
        return [s.i, s.covered ? 0 : yes / n];
    }));
    const all = pieces.reduce((m, s) => m + s.metres, 0), good = pieces.reduce((m, s) => m + s.metres * seen.get(s.i), 0), sentences = [];
    const streets = here.byStreet(pieces).map((e) => ({ name: e.name, metres: e.pieces.reduce((m, s) => m + s.metres * seen.get(s.i), 0) })).filter((e) => e.metres > 30).sort((a, b) => b.metres - a.metres);
    sentences.push(good > 0 ? `${capital(g.name)} is seen from ${share(good / all)} of the streets within ${far(reach)}.` : `${capital(g.name)} is not seen from any street within ${far(reach)}.`);
    if (streets.length) sentences.push(`Most of it from ${listed(streets.slice(0, 3).map((e) => `${e.name} (${far(e.metres)})`))}.`);
    const away = pieces.filter((s) => seen.get(s.i) > 0.5).reduce((a, s) => { const d = Math.hypot(s.x - g.x, s.y - g.y); return a && a.d >= d ? a : { d, s }; }, null);
    if (away) sentences.push(`The furthest view of it is ${far(away.d)} away, at ${here.spot(away.s.x, away.s.y)}.`);
    const layer = here.lines(pieces, (s) => ({ seen: seen.get(s.i) > 0.5 ? 'yes' : seen.get(s.i) > 0 ? 'part' : 'no' }));
    return new Answer(here, {
        sentences, assumed, layer, share: all ? good / all : 0, streets,
        draw: () => ({ title: 'From where it is seen', layers: [...here.sorts(layer, 'seen', [['yes', 'In sight', '#d08a10', 3.6], ['part', 'In part', '#e8cf8e', 3.2]]), { data: here.points([g], () => ({ name: capital(g.name) })), as: 'place', label: 'name', fill: '#1d2b3a', radius: 6 }] }),
    });
}
