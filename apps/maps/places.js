// places.js: a place by its name, typed or read back, and its way to the nearest road.

import { nameField } from '/lib/kit/names.js';

const FAR = 60000;   // metres from a road at which it is no longer walked to

/** What a place is called: a town at it, one near it, or nothing. */
export function nameAt(app, place) {
    const item = [...app.items].reverse().find((i) => i.as === 'city' && i.layer && i.layer.crs === 4326 && i.layer.column('name'));
    const [near] = item ? bro.geo.nearest(item.layer, place, { count: 1, within: 15000 }) : [], name = near && item.layer.get(near.index, 'name');
    return name ? (near.distance < 2500 ? name : `near ${name}`) : '';
}

/** The places moved onto the roads: { at: the points there, walks: [{ from, to, metres }] } */
export function ontoRoads(net, places, called = (k) => `place ${k + 1}`) {
    const at = [], walks = [];
    places.forEach((place, k) => {
        const road = net.snap(place, { reach: FAR });
        if (!road) throw new Error(`No road is within ${FAR / 1000} km of ${called(k)}.`);
        at.push(road.point);
        if (road.distance > 150) walks.push({ k, from: place, to: road.point, metres: road.distance });
    });
    return { at, walks };
}

/** A field to type a place in. `value` is what it says now; `take({ at, name })` is told what was chosen. */
export const placeField = (app, { title, value, placeholder, take }) => nameField({
    title, value, placeholder,
    find: (text) => app.search(text).slice(0, 6),
    take: (f) => take({ at: f.item.layer.labelPoint(f.index), name: f.name }),
    none: (text) => app.note(`No place here is called “${text}”.`, 'bad'),
});
