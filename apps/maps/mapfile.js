// mapfile.js: a map kept as a file (.map): which layers it has, how each looks, and what is
// in view. A layer that was opened is named by its file, beside the map if it can be; one that
// was drawn here is in the map itself.

import { openFile } from './files.js';

const fs = require('fs'), path = require('path');

export const isMap = (file) => /\.map$/i.test(file);

/** The map as text. `left` gets the names of the layers it cannot hold. */
export function written(app, file, left = []) {
    const beside = path.dirname(path.resolve(file)), layers = [];
    for (const item of app.items) {
        const { name, look, color } = item, more = { look, color };
        if (item.made) layers.push({ country: item.key, look });
        else if (item.source) layers.push({ file: path.relative(beside, item.source.file).split(path.sep).join('/'), part: item.source.part, ...more });
        else if (item.layer && item.kept) layers.push({ name, as: item.as, data: item.layer.toGeoJSON(), ...more });
        else left.push(name);
    }
    const { center, zoom } = app.view;
    return JSON.stringify({ map: 1, view: { center, zoom }, layers }, null, 1);
}

/** What a map file holds: { view, country, specs, missing }: `country` the looks of the made-up one's layers, or null. */
export async function readMap(file) {
    const from = JSON.parse(fs.readFileSync(file, 'utf8')), beside = path.dirname(path.resolve(file)), read = new Map(), specs = [], missing = [];
    if (from.map !== 1 || !Array.isArray(from.layers)) throw new Error('it is not a map from here');
    let country = null;
    for (const l of from.layers) {
        if (l.country) (country = country || {})[l.country] = l.look;
        else if (l.data) specs.push({ name: l.name, as: l.as, layer: bro.geo.from(l.data), kept: true, look: l.look, color: l.color });
        else {
            const source = path.resolve(beside, l.file);
            if (!read.has(source)) {
                try {
                    read.set(source, await openFile(source));
                } catch (_) {
                    read.set(source, []);
                    missing.push(path.basename(source));
                }
            }
            const part = read.get(source)[l.part];
            if (part) specs.push({ ...part, source: { file: source, part: l.part }, look: l.look, color: l.color });
        }
    }
    return { view: from.view, country, specs, missing };
}
