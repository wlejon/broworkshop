// houses.js: three houses: a cabin and a bungalow made wall by wall, and a family house from a sentence.
// `run(folder)` writes each one's drawings (PDF, SVG, DXF), its data, IFC file and report; `write.js` does
// so from the command line.

import { Building, check, design, furnish, toIFC, writeDrawings } from '/lib/building/index.js';

/** A cabin of 7 by 5 m in timber: one room, a bunk room and a shower. */
export function cabin() {
    const b = new Building({ name: 'Cabin by the lake', site: { place: [13.1, 47.8], north: 20 }, roof: { kind: 'gable', pitch: 42, overhang: 0.5 } });
    b.addStorey({ height: 2.8 });
    const [s, , n] = b.box(0, [0, 0], [7.2, 4.8], { type: 'timber exterior' });
    const p = b.wall(0, [4.6, 0], [4.6, 4.8], { type: 'stud' });
    b.wall(0, [4.6, 2.9], [7.2, 2.9], { type: 'stud' });
    const living = b.room(0, [2, 2], { name: 'Living', use: 'living' });
    b.room(0, [6, 1.5], { name: 'Bunk room', use: 'study' });
    b.room(0, [6, 4], { name: 'Shower room', use: 'ensuite' });
    b.open(s, { kind: 'french', at: 2.3 });
    b.open(s, { at: 5.9 });
    b.open(n, { kind: 'front door', at: 3.6, hinge: 'b' });
    b.open(n, { at: 1.3, width: 0.6, height: 0.6, sill: 1.5 });
    b.open(p, { kind: 'door', at: 2.2, hinge: 'b', side: 'right' });
    b.open(p, { kind: 'door', at: 3.6, width: 0.75, side: 'right' });
    furnish(b, { people: 2 });
    // The one room by hand: cooking, eating and a sofa in it.
    const own = [['kitchen', [0.51, 3.2], 270, [2.4, 0.62], 0.92], ['sofa', [4.07, 0.95], 90, [1.5, 0.9], 0.75], ['table', [1.9, 2.1], 0, [1.2, 0.8], 0.75]];
    const storey = b.storey(0);
    storey.furniture = [...storey.furniture.filter((f) => f.room !== living), ...own.map(([kind, at, angle, size, height]) => ({ id: b.id('p'), kind, room: living, at, angle, size, height }))];
    return b.touch();
}

/** A bungalow in an L with a hipped roof, everything on one level. */
export function bungalow() {
    const b = new Building({ name: 'Bungalow in an L', site: { place: [8.7, 50.1], north: 340 }, roof: { kind: 'hip', pitch: 25, overhang: 0.6 } });
    b.addStorey({ height: 2.9 });
    const [south, east, north, wing, , west] = b.ring(0, [[0, 0], [14, 0], [14, 7], [6, 7], [6, 12], [0, 12]]);
    const spine = b.wall(0, [6, 0], [6, 7], { type: 'bearing' }), cross = b.wall(0, [0, 7], [6, 7], { type: 'bearing' });
    const row = b.wall(0, [6, 5], [14, 5]), bath = b.wall(0, [11, 5], [11, 7]);
    b.wall(0, [9.8, 0], [9.8, 5]);
    b.room(0, [3, 3], { name: 'Living room', use: 'living' });
    b.room(0, [3, 9.5], { name: 'Kitchen', use: 'kitchen' });
    b.room(0, [8, 6], { name: 'Hall', use: 'hall' });
    b.room(0, [8, 2], { name: 'Bedroom', use: 'bedroom' });
    b.room(0, [12, 2], { name: 'Main bedroom', use: 'main bedroom' });
    b.room(0, [12.5, 6], { name: 'Bathroom', use: 'bath' });
    b.open(south, { kind: 'french', at: 3, width: 3 });
    b.open(south, { at: 7.9, width: 2 });
    b.open(south, { at: 11.9, width: 2.2 });
    b.open(east, { at: 6.1, width: 0.8, height: 0.8, sill: 1.4 });
    b.open(north, { kind: 'front door', at: 6 });
    b.open(wing, { kind: 'french', at: 2.5 });
    b.open(west, { at: 2.5, width: 2.2, sill: 1, height: 1.2 });
    b.open(spine, { kind: 'opening', at: 5.95, width: 1.4 });
    b.open(cross, { kind: 'opening', at: 3, width: 2.4 });
    b.open(row, { kind: 'door', at: 1, side: 'right' });
    b.open(row, { kind: 'door', at: 4.5, hinge: 'b', side: 'right' });
    b.open(bath, { kind: 'door', at: 1, width: 0.8, side: 'right' });
    furnish(b, { people: 3 });
    return b;
}

/** The best plan for a sentence, and what `design` says of it. */
export function family({ seed = 1, effort = 1 } = {}) {
    const found = design('a house for four on two floors, 120 m2, kitchen to the garden, a study', { seed, effort });
    return { building: found.options[0].building, found };
}

/** Writes all of a building into a folder that is there. Gives the paths. */
export function write(building, folder, more = '') {
    const fs = require('fs'), stem = `${folder}/${building.name.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`, checked = check(building), out = [];
    const put = (ending, text) => { fs.writeFileSync(`${stem}${ending}`, text); out.push(`${stem}${ending}`); };
    out.push(...writeDrawings(building, `${stem}.pdf`), ...writeDrawings(building, `${stem}.svg`), ...writeDrawings(building, `${stem}.dxf`));
    put('.json', JSON.stringify(building, null, 1));
    put('.ifc', toIFC(building));
    put('.txt', [building.describe(), more, checked.ok ? 'It passes every check.' : checked.faults.map((f) => `${f.says} ${f.remedy}`).join('\n'), checked.heat ? `${Math.round(checked.heat.demand)} kWh a year for heating.` : ''].filter(Boolean).join('\n\n'));
    return out;
}

/** All three into a folder. */
export function run(folder) {
    const { building, found } = family();
    return [...write(cabin(), folder), ...write(bungalow(), folder), ...write(building, folder, found.text)];
}
