// plants.js: plants for a garden in a temperate climate: how large they get, the light they want, when they
// flower and what one costs. Sizes, months and prices (euros) are rounded, usual ones; soil and place change them.

import { hash } from '../dressing.js';

const linear = (hex) => [1, 3, 5].map((i) => { const v = parseInt(hex.slice(i, i + 2), 16) / 255; return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; });
const all = (list, kind, keys) => Object.fromEntries(list.map(([name, ...rest]) => [name, { name, kind, ...Object.fromEntries(keys.map((k, i) => [k, rest[i]])) }]));

/** Trees: [height, breadth] in metres after 1, 5 and 20 years, months of flower, its colour, the leaves' colour in autumn (none for an evergreen). */
export const TREES = all([
    ['apple', 'Malus domestica', [[2, 1], [3.5, 2.5], [5.5, 5]], [4, 5], '#f4dbe1', '#c9a63a', 45],
    ['crab apple', "Malus 'Evereste'", [[2, 1], [3.5, 2.3], [6, 4.5]], [4, 5], '#f7e6ea', '#d08a2c', 60],
    ['cherry', 'Prunus avium', [[2.5, 1.2], [5, 3], [10, 8]], [4, 4], '#ffffff', '#d9822b', 50],
    ['pear', 'Pyrus communis', [[2, 0.8], [4, 2], [8, 4.5]], [4, 4], '#ffffff', '#c98f30', 45],
    ['plum', 'Prunus domestica', [[2, 1], [4, 3], [6, 5]], [4, 4], '#ffffff', '#cfae48', 45],
    ['serviceberry', 'Amelanchier lamarckii', [[1.5, 1], [3, 2.2], [6, 5]], [4, 4], '#ffffff', '#d4552a', 70],
    ['magnolia', 'Magnolia × soulangeana', [[1.5, 1], [2.8, 2.3], [5.5, 6]], [4, 4], '#e7b3ca', '#b39a4a', 110],
    ['Japanese maple', 'Acer palmatum', [[1, 0.8], [1.8, 1.6], [4, 4]], null, '', '#c43a24', 80],
    ['field maple', 'Acer campestre', [[2.5, 1], [5, 2.5], [10, 7]], null, '', '#e0b030', 90],
    ['rowan', 'Sorbus aucuparia', [[2.5, 1], [5, 2.3], [9, 5]], [5, 6], '#f7f4e6', '#d0502c', 80],
    ['hornbeam', "Carpinus betulus 'Fastigiata'", [[2.5, 0.8], [5, 1.5], [9, 4]], null, '', '#d8a93a', 120],
    ['birch', 'Betula pendula', [[3, 1], [6, 2.5], [14, 6]], null, '', '#e3c243', 80],
    ['lime', 'Tilia cordata', [[3, 1.2], [6, 3], [14, 9]], [6, 7], '#e6dc96', '#dcc050', 130],
    ['walnut', 'Juglans regia', [[2, 1], [5, 3.5], [12, 10]], null, '', '#b9a04a', 90],
    ['oak', 'Quercus robur', [[2, 0.8], [4.5, 2.5], [12, 8]], null, '', '#a8722f', 90],
    ['pine', 'Pinus sylvestris', [[2, 1], [4, 2.2], [10, 5]], null, '', null, 90],
], 'tree', ['latin', 'sizes', 'months', 'flower', 'autumn', 'price']);
TREES.pine.evergreen = true;

/** Hedges: plants to a metre, metres they grow in a year, the heights they are kept at, one's price. */
export const HEDGES = all([
    ['hornbeam hedge', 'Carpinus betulus', 3, 0.35, [0.8, 4], null, '', '#a9763a', 5],
    ['beech hedge', 'Fagus sylvatica', 3, 0.3, [0.8, 4], null, '', '#a8652f', 6],
    ['privet hedge', 'Ligustrum vulgare', 4, 0.35, [0.6, 3], [6, 7], '#f3f0e2', '#8a8a4a', 4],
    ['hawthorn hedge', 'Crataegus monogyna', 4, 0.4, [1, 4], [5, 6], '#ffffff', '#b06a34', 3],
    ['yew hedge', 'Taxus baccata', 3, 0.2, [0.5, 4], null, '', null, 18],
    ['laurel hedge', 'Prunus laurocerasus', 2, 0.4, [1, 3], [5, 5], '#f3f0e2', null, 14],
    ['holly hedge', "Ilex crenata", 5, 0.12, [0.3, 1.2], null, '', null, 9],
    ['lavender hedge', 'Lavandula angustifolia', 4, 0.25, [0.4, 0.6], [6, 8], '#7a68b8', null, 4],
], 'hedge', ['latin', 'perMetre', 'grows', 'heights', 'months', 'flower', 'autumn', 'price']);
for (const k of ['yew hedge', 'laurel hedge', 'holly hedge', 'lavender hedge']) HEDGES[k].evergreen = true;

/** What fills beds: the light it wants, height (m), plants to a square metre, months of flower, its colour. `wet` stands in a rain garden. */
export const FLOWERS = all([
    ['snowdrop', 'Galanthus nivalis', 'half shade', 0.12, 9, [2, 3], '#ffffff'],
    ['lenten rose', 'Helleborus orientalis', 'half shade', 0.4, 7, [2, 4], '#b5728c'],
    ['daffodil', 'Narcissus', 'sun half', 0.35, 9, [3, 4], '#f3cf3a'],
    ['lungwort', 'Pulmonaria officinalis', 'half shade', 0.25, 9, [3, 5], '#7a78c4'],
    ['tulip', 'Tulipa', 'sun', 0.4, 9, [4, 5], '#cf4038'],
    ['bugle', 'Ajuga reptans', 'half shade', 0.15, 9, [4, 5], '#4c55a8', true],
    ['bishop’s hat', 'Epimedium × versicolor', 'half shade', 0.3, 8, [4, 5], '#ead58a'],
    ['columbine', 'Aquilegia vulgaris', 'half', 0.6, 7, [5, 6], '#6d5fb0'],
    ['Siberian iris', 'Iris sibirica', 'sun half', 0.8, 6, [5, 6], '#4b4fae', true],
    ['peony', 'Paeonia lactiflora', 'sun', 0.8, 2, [5, 6], '#d9668a'],
    ['cranesbill', 'Geranium ‘Rozanne’', 'sun half', 0.4, 5, [6, 10], '#7368c8'],
    ['lady’s mantle', 'Alchemilla mollis', 'sun half', 0.4, 6, [6, 7], '#cfcf52'],
    ['catmint', 'Nepeta × faassenii', 'sun', 0.4, 6, [5, 9], '#8a80c4'],
    ['sage', 'Salvia nemorosa', 'sun', 0.5, 7, [6, 9], '#5a45a0'],
    ['yarrow', 'Achillea', 'sun', 0.6, 7, [6, 8], '#e4b83a'],
    ['lavender', 'Lavandula angustifolia', 'sun', 0.45, 5, [6, 8], '#7a68b8'],
    ['foxglove', 'Digitalis purpurea', 'half shade', 1.2, 7, [6, 7], '#b85a96'],
    ['goat’s beard', 'Aruncus dioicus', 'half shade', 1.5, 1, [6, 7], '#f2ecd4', true],
    ['daylily', 'Hemerocallis', 'sun half', 0.8, 4, [6, 8], '#e08a30', true],
    ['purple loosestrife', 'Lythrum salicaria', 'sun half', 1.1, 5, [7, 9], '#b8488c', true],
    ['hosta', 'Hosta', 'half shade', 0.5, 4, [7, 8], '#b9a8d4', true],
    ['astilbe', 'Astilbe', 'half shade', 0.7, 6, [7, 9], '#d4708c', true],
    ['coneflower', 'Echinacea purpurea', 'sun', 0.8, 7, [7, 9], '#c86a94'],
    ['orange coneflower', 'Rudbeckia fulgida', 'sun half', 0.7, 7, [7, 10], '#eeb02a', true],
    ['meadowsweet', 'Filipendula ulmaria', 'sun half', 1.2, 5, [6, 8], '#f4eed8', true],
    ['stonecrop', 'Hylotelephium ‘Herbstfreude’', 'sun', 0.5, 6, [8, 10], '#b8526a'],
    ['Japanese anemone', 'Anemone hupehensis', 'half shade', 0.9, 5, [8, 10], '#ecc6d4'],
    ['aster', 'Aster × frikartii', 'sun', 0.7, 6, [8, 10], '#7f76c8'],
    ['New England aster', 'Symphyotrichum novae-angliae', 'sun half', 1.3, 4, [9, 10], '#8a4a9c', true],
    ['monkshood', 'Aconitum carmichaelii', 'half shade', 1.2, 6, [9, 10], '#4a4e9e'],
    ['cyclamen', 'Cyclamen hederifolium', 'half shade', 0.1, 9, [8, 10], '#d880a8'],
    ['switch grass', 'Panicum virgatum', 'sun', 1.2, 3, [8, 10], '#b99a6a', true],
    ['tussock grass', 'Deschampsia cespitosa', 'sun half shade', 0.9, 4, [6, 8], '#c9b980', true],
    ['shuttlecock fern', 'Matteuccia struthiopteris', 'half shade', 0.9, 4, null, '', true],
    ['wood fern', 'Dryopteris filix-mas', 'half shade', 0.8, 4, null, ''],
], 'flower', ['latin', 'light', 'height', 'perArea', 'months', 'flower', 'wet']);
for (const f of Object.values(FLOWERS)) { f.light = f.light.split(' '); f.price = f.perArea >= 9 ? 1.2 : f.perArea <= 2 ? 11 : 4.5; }
/** Harmful when eaten: worth knowing where children or animals are about. */
export const POISONOUS = ['yew hedge', 'laurel hedge', 'privet hedge', 'foxglove', 'monkshood', 'daffodil', 'lenten rose'];

export const PLANTS = { ...TREES, ...HEDGES, ...FLOWERS };
const OTHER = { 'amelanchier': 'serviceberry', 'linden': 'lime', 'maple': 'field maple', 'mountain ash': 'rowan', 'fern': 'wood fern', 'grass': 'switch grass', 'geranium': 'cranesbill', 'salvia': 'sage', 'iris': 'Siberian iris', 'hellebore': 'lenten rose', 'anemone': 'Japanese anemone', 'cherry laurel': 'laurel hedge', 'boxwood': 'holly hedge', 'box': 'holly hedge' };
const single = (w) => w.replace(/ies$/, 'y').replace(/(?<=[a-z]{3})s$/, '');
/** The plant somebody names, of a kind ('tree', 'hedge', 'flower') or of any: its entry, or null. */
export function plantOf(words, kind) {
    const w = String(words).toLowerCase().replace(/’/g, "'").replace(/^(?:an?|the) /, '').replace(kind === 'tree' ? / trees?$/ : kind === 'hedge' ? / hedges?$/ : /^$/, '').trim(), some = Object.values(PLANTS).filter((p) => !kind || p.kind === kind);
    const has = (n) => some.find((p) => { const name = p.name.toLowerCase().replace(/’/g, "'"); return name === n || name === `${n} hedge` || p.latin.toLowerCase() === n; });
    return has(w) || has(single(w)) || (OTHER[single(w)] ? has(OTHER[single(w)].toLowerCase()) : null) || null;
}

const STOPS = [0, 1, 5, 20, 40];
/** [height, breadth] of a tree after some years. */
export function sizeAt(tree, year) {
    const [a, b, c] = tree.sizes, list = [a.map((v) => v * 0.9), a, b, c, c.map((v) => v * 1.25)], y = Math.max(0, Math.min(40, year)), i = Math.min(3, STOPS.findIndex((s, k) => k && y <= s) - 1), t = (y - STOPS[i]) / (STOPS[i + 1] - STOPS[i]);
    return list[i].map((v, k) => v + (list[i + 1][k] - v) * t);
}
/** How high a hedge is that is kept at `height`. */
export const hedgeAt = (hedge, height, year) => Math.min(height, 0.6 * Math.min(1, height) + hedge.grows * year);

// What the year does, January first: how much leaf there is, and how much of it has turned.
const LEAF = [0, 0, 0.06, 0.55, 1, 1, 1, 1, 1, 0.75, 0.18, 0], TURN = [0, 0, 0, 0, 0, 0, 0, 0, 0.12, 0.8, 1, 1], GREENS = [[0.075, 0.125, 0.035], [0.055, 0.105, 0.04], [0.1, 0.14, 0.04], [0.08, 0.11, 0.055]];
/** A month (1 to 12) as it is in the north: south of the equator the year is turned round. */
export const northern = (month, lat = 50) => (lat < 0 ? (month + 5) % 12 + 1 : month);
/** Whether a plant flowers in a month (of the north). */
export const flowers = (plant, month) => !!plant.months && month >= plant.months[0] && month <= plant.months[1];
/** A plant in a month (of the north): { leaf: 0 to 1, colour: linear, flower: linear or null }. */
export function lookOf(plant, month) {
    const green = plant.name === 'lavender' || plant.name === 'lavender hedge' ? [0.13, 0.15, 0.1] : plant.evergreen ? [0.03, 0.065, 0.03] : GREENS[hash(plant.name) % GREENS.length], turn = plant.evergreen ? 0 : TURN[month - 1], autumn = plant.autumn ? linear(plant.autumn) : [0.2, 0.14, 0.06], fresh = month === 4 || month === 5 ? 1.25 : 1;
    // Hornbeam and beech hold their brown leaves over the winter when they are cut.
    const keeps = ['hornbeam hedge', 'beech hedge'].includes(plant.name) ? 0.55 : 0;
    return { leaf: plant.evergreen ? 1 : Math.max(keeps, LEAF[month - 1]), colour: green.map((v, i) => (v + (autumn[i] * 0.7 - v) * turn) * fresh), flower: flowers(plant, month) && plant.flower ? linear(plant.flower) : null };
}

/**
 * Plants for a bed: as many kinds as it has room for, all wanting its light ('sun', 'half' or 'shade'), chosen so
 * that something flowers in as many months as can be. `with` are kept in any case, `wet` is for a rain garden.
 */
export function chooseFlowers({ light = 'sun', area = 6, wet = false, include = [], seed = 1 } = {}) {
    const many = Math.max(3, Math.min(8, Math.round(area / 1.5) + 2)), out = include.map((n) => FLOWERS[n]).filter(Boolean), months = new Array(13).fill(0), count = (p) => { if (p.months) for (let m = p.months[0]; m <= p.months[1]; m++) months[m]++; };
    out.forEach(count);
    const free = Object.values(FLOWERS).filter((p) => p.light.includes(light) && (!wet || p.wet) && !out.includes(p));
    while (out.length < many && free.length) {
        const worth = (p) => {
            let w = (hash(p.name + seed) % 100) / 160 - (p.light[0] === light ? 0 : 0.3) - out.filter((q) => Math.abs(q.height - p.height) < 0.1).length * 0.4;
            if (p.months) for (let m = p.months[0]; m <= p.months[1]; m++) w += months[m] ? 0.15 / months[m] : 1; else w += out.some((q) => !q.months) ? 0 : 0.6;
            return w;
        };
        const best = free.reduce((a, b) => (worth(b) > worth(a) ? b : a));
        free.splice(free.indexOf(best), 1);
        out.push(best);
        count(best);
    }
    return out.map((p) => p.name);
}
