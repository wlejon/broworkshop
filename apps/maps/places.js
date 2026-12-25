// places.js: a place by its name, typed or read back, and its way to the nearest road.

import { h } from '/lib/kit/dom.js';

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

/** All of a field's words are chosen when it is come to, by key or by click, so that typing replaces them. */
export function selectWhole(input) {
    let fresh = false;
    input.addEventListener('focus', () => { fresh = true; input.select(); });
    // A click puts the caret where it was made, after the focus.
    input.addEventListener('click', () => {
        if (fresh && input.selectionStart === input.selectionEnd) input.select();
        fresh = false;
    });
}

/**
 * A field to type a place in, with what is found under it.
 * `value` is what it says now; `take({ at, name })` is told what was chosen.
 */
export function placeField(app, { title, value, placeholder, take }) {
    const input = h('input', { 'aria-label': title, placeholder, spellcheck: 'false' }), list = h('div.found', { role: 'listbox', 'aria-label': `Places for ${title}`, hidden: true });
    let found = [], picked = 0;
    input.value = value || '';
    const choose = (f) => {
        if (!f) return;
        list.hidden = true;
        take({ at: f.item.layer.labelPoint(f.index), name: f.name });
    };
    const rows = () => list.replaceChildren(...found.map((f, i) => h('div', { role: 'option', class: i === picked ? 'on' : '', onmousedown: (e) => { e.preventDefault(); choose(f); } }, f.name, h('span', null, f.item.name))));
    const look = () => {
        found = app.search(input.value).slice(0, 6);
        picked = 0;
        rows();
        list.hidden = !found.length;
    };
    selectWhole(input);
    input.addEventListener('input', look);
    input.addEventListener('blur', () => { list.hidden = true; input.value = value || ''; });
    input.addEventListener('keydown', (e) => {
        const by = { ArrowDown: 1, ArrowUp: -1 }[e.key];
        if (by && found.length) {
            e.preventDefault();
            picked = Math.max(0, Math.min(found.length - 1, picked + by));
            rows();
        } else if (e.key === 'Enter') {
            if (list.hidden) look();
            if (found.length) choose(found[picked]);
            else app.note(`No place here is called “${input.value.trim()}”.`, 'bad');
        }
    });
    return h('div.place', null, input, list);
}
