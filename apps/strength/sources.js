// apps/strength/sources.js: where parts come from. A source is plain data, so that the page can keep it and the Worker can make
// the part from it again:
//
//   { kind: 'shape', shape, params, load }     a part in words, shapes.js
//   { kind: 'sample', id }                     one of SAMPLES
//   { kind: 'step', text }                     one solid, as STEP
//   { kind: 'mesh', positions, indices }       a closed mesh in mm, z up
//
// `made(source)` gives { part, fix, loads, material, name }: a CadSolid or { positions, indices }, and how it is held and loaded
// unless told otherwise, as picks of its faces.

import { enclosure } from '/lib/enclosure/index.js';
import { Building } from '/lib/building/index.js';
import { thicknessOf } from '/lib/building/materials.js';
import { bungalow } from '/lib/building/examples/houses.js';
import { gear } from '/lib/mechanism/index.js';
import { G, SHAPES, sourceOf } from './shapes.js';

/** Plain concrete without steel in it, which its pull breaks: the mean tensile strength of C25/30. */
export const CONCRETE = { name: 'plain concrete C25/30', E: 31000, nu: 0.2, yield: 2.6, density: 2400, brittle: true };

/**
 * A wall of a building with its openings, in mm: as thick as its thickest layer, as if that were cast in one. The other
 * layers bear nothing. `at` is a wall's id.
 */
export function wallOf(building, at) {
    const { storey, item: w } = building.need(at), { cad } = bro, along = Math.round(1000 * Math.hypot(w.b[0] - w.a[0], w.b[1] - w.a[1])), type = building.wallTypes[w.type], layer = type.layers.reduce((a, l) => (l.thickness > a.thickness && !['insulation', 'air', 'timber frame, insulated'].includes(l.material) ? l : a), { thickness: 0 }), thick = Math.round(1000 * (layer.thickness || thicknessOf(type))), high = Math.round(1000 * (w.height || storey.height));
    let solid = cad.box(along, thick, high, { at: [along / 2, 0, 0], name: 'wall' });
    const cuts = w.openings.map((o) => { const low = o.sill > 0 ? 1000 * o.sill : -1; return cad.box(1000 * o.width, thick + 2, 1000 * (o.sill + o.height) - low, { at: [1000 * o.at, 0, low], name: o.kind.replace(/ /g, '-') }); });
    if (cuts.length) solid = solid.subtract(...cuts);
    return { solid, long: along, name: `${type.name.toLowerCase()} ${w.id} of ${building.name}` };
}
/** The walls one may take from a building: [{ id, name }], those with openings first. */
export function wallsOf(building) {
    return building.storeys.flatMap((s, n) => s.walls.map((w) => ({ id: w.id, openings: w.openings.length, name: `${building.wallTypes[w.type].name} ${w.id}, ${s.name.toLowerCase()}, ${Math.hypot(w.b[0] - w.a[0], w.b[1] - w.a[1]).toFixed(1)} m${w.openings.length ? `, ${w.openings.length} opening${w.openings.length > 1 ? 's' : ''}` : ''}`, floor: n }))).sort((a, b) => b.openings - a.openings);
}
/** What a floor and what stands on it press on a wall, 20 kN to a metre: a usual house's. */
const ON_WALL = 20;
const ofWall = (building, id) => { const w = wallOf(building, id); return { part: w.solid, name: w.name, material: CONCRETE, fix: ['<z'], loads: [{ on: '>z', force: [0, 0, -ON_WALL * w.long] }] }; };

/** Parts of the other libraries to begin from; `from` says whose. */
export const SAMPLES = {
    lid: { name: 'the lid of a sensor case', from: 'enclosure', make() {
        const { lid } = enclosure('Pico', { name: 'Pocket sensor', lid: 'snaps' });
        return { part: lid, material: 'PLA', fix: ['<z'], loads: [{ on: '>z', force: [0, 0, -10 * G] }] };
    } },
    gear: { name: 'a gear, one tooth pushed', from: 'mechanism', make() {
        const g = gear(18, { module: 3, width: 20, bore: 20 }), { solid } = g;
        // The flank of the tooth at +x that looks up along y.
        const flank = solid.faces((f) => f.type !== 'plane' && f.normal[1] > 0.7 && f.center[0] > g.root).sort((a, b) => Math.abs(Math.hypot(a.center[0], a.center[1]) - g.radius) + Math.abs(a.center[1]) - Math.abs(Math.hypot(b.center[0], b.center[1]) - g.radius) - Math.abs(b.center[1]))[0];
        if (!flank) throw new Error('The flank of the tooth was not found');
        const bore = solid.faces((f) => f.type === 'cylinder' && f.inward && Math.abs(f.radius - 10) < 0.01).map((f) => f.id);
        return { part: solid, material: 'C45', fix: [bore], loads: [{ on: flank.id, force: [0, -2000, 0] }] };
    } },
    wall: { name: 'a wall of a bungalow, cast in concrete', from: 'building', make() {
        const b = bungalow(), w = wallsOf(b).find((k) => /bearing/i.test(k.name) && k.openings) || wallsOf(b)[0];
        return ofWall(b, w.id);
    } },
};

/** An STL file's triangles, in the file's own numbers: { positions, indices }. */
export function readSTL(bytes) {
    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength), count = bytes.length >= 84 ? view.getUint32(80, true) : -1, P = [];
    const put = (t) => {
        // A triangle two of whose corners are one place has no surface.
        const same = (a, b) => t[3 * a] === t[3 * b] && t[3 * a + 1] === t[3 * b + 1] && t[3 * a + 2] === t[3 * b + 2];
        if (!same(0, 1) && !same(1, 2) && !same(2, 0)) P.push(...t);
    };
    if (count > 0 && bytes.length === 84 + 50 * count) for (let i = 0; i < count; i++) put(Array.from({ length: 9 }, (_, k) => view.getFloat32(84 + 50 * i + 12 + 4 * k, true)));
    else {
        const text = new TextDecoder().decode(bytes), found = [...text.matchAll(/vertex\s+(\S+)\s+(\S+)\s+(\S+)/g)].flatMap((m) => [Number(m[1]), Number(m[2]), Number(m[3])]);
        if (!/^\s*solid/.test(text) || !found.length || found.length % 9 || found.some((v) => !Number.isFinite(v))) throw new Error('This is no STL file that can be read');
        for (let i = 0; i < found.length; i += 9) put(found.slice(i, i + 9));
    }
    if (!P.length) throw new Error('The file has no triangles');
    return { positions: Float64Array.from(P), indices: Uint32Array.from({ length: P.length / 3 }, (_, i) => i) };
}

/** What a file holds: [{ name, source }]. `ending` is step, stp, stl, or json for a house of apps/house. */
export function partsIn(bytes, ending, name) {
    const plain = name.replace(/\.[^.]+$/, '');
    if (ending === 'stl') return [{ name: plain, source: { kind: 'mesh', ...readSTL(bytes) } }];
    if (ending === 'step' || ending === 'stp') {
        const { parts, warnings } = bro.cad.read(bytes);
        if (!parts.length) throw new Error(`${name} holds no solid${warnings.length ? `: ${warnings[0]}` : ''}`);
        return parts.map((p, i) => ({ name: parts.length === 1 ? plain : p.name || `${plain} ${i + 1}`, source: sourceOf(p.solid) }));
    }
    if (ending === 'json') {
        const json = JSON.parse(new TextDecoder().decode(bytes)), building = Building.from(json), walls = building.storeys.length ? wallsOf(building) : [];
        if (!walls.length) throw new Error(`${name} holds no house`);
        return walls.map((w) => ({ name: w.name, source: { kind: 'wall', house: json, id: w.id } }));
    }
    throw new Error(`A .${ending} file is not read here; .step, .stl and a house's .json are`);
}

/** Makes the part of a source. */
export function made(source) {
    if (source.kind === 'shape') {
        const s = SHAPES[source.shape].build(source.params), load = source.load;
        return { part: s.solid, fix: s.fix, loads: [s.axis ? { on: s.on, torque: load, axis: s.axis } : { on: s.on, force: s.way.map((v) => v * load) }] };
    }
    if (source.kind === 'sample') { const s = SAMPLES[source.id]; return { name: s.name, ...s.make() }; }
    if (source.kind === 'wall') return ofWall(Building.from(source.house), source.id);
    if (source.kind === 'step') return { part: bro.cad.read(source.text).parts[0].solid };
    if (source.kind === 'mesh') { const by = source.scale || 1; return { part: { positions: by === 1 ? source.positions : source.positions.map((v) => v * by), indices: source.indices } }; }
    throw new Error(`There is no kind of part "${source.kind}"`);
}
