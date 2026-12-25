// ifc.js: a building as an IFC4 file, for the programs architects and engineers work with.
//
//     fs.writeFileSync('house.ifc', toIFC(building));
//
// Every stretch of wall from joint to joint is an IfcWall with its layers, its openings cut by
// IfcOpeningElements and filled by doors and windows; floors, the roof, stairs, rooms as IfcSpaces and
// furniture stand in their storeys. The same building gives the same identities each time.

import { layersOf } from './plans.js';
import { thicknessOf, uValue } from './materials.js';
import { swings } from './model.js';
import { add, dot, edgesOf, forward, RAD, sub, tidy, triangulate, turned } from './plane.js';
import { heightOn } from './roof.js';
import { footprint } from './walls.js';

const real = (v) => { const s = (Math.abs(v) < 5e-7 ? 0 : v).toFixed(6).replace(/0+$/, ''); return s; };
const text = (s) => `'${[...String(s)].map((c) => { const k = c.codePointAt(0); return c === "'" ? "''" : c === '\\' ? '\\\\' : k >= 32 && k < 127 ? c : k < 65536 ? `\\X2\\${k.toString(16).toUpperCase().padStart(4, '0')}\\X0\\` : '?'; }).join('')}'`;
const list = (items) => `(${items.join(',')})`;
const SIGNS = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz_$';
/** An identity in IFC's 22 signs, always the same for the same words. */
export function guidOf(words) {
    let a = 0x811c9dc5, b = 0x9e3779b9, out = '';
    for (const c of words) { a = Math.imul(a ^ c.codePointAt(0), 0x01000193); b = Math.imul(b ^ a, 0x85ebca6b) + 0x6d2b79f5 | 0; }
    for (let i = 0; i < 22; i++) {
        a = Math.imul(a ^ (a >>> 15), 0x2c1b3c6d) + b | 0;
        b = Math.imul(b ^ (b >>> 13), 0x297a2d39) + i | 0;
        out += SIGNS[((a ^ b) >>> 9) & (i ? 63 : 3)];   // 128 bits: the first sign has two of them
    }
    return out;
}

class Step {
    constructor(seed) { this.lines = []; this.same = new Map(); this.seed = seed; this.given = new Set(); }
    put(entity) { this.lines.push(entity); return `#${this.lines.length}`; }
    /** What has no identity of its own is written once. */
    once(entity) { if (!this.same.has(entity)) this.same.set(entity, this.put(entity)); return this.same.get(entity); }
    guid(words) { let w = `${this.seed}/${words}`; while (this.given.has(w)) w += '+'; this.given.add(w); return `'${guidOf(w)}'`; }
    point(p) { return this.once(`IFCCARTESIANPOINT(${list(p.map(real))})`); }
    direction(d) { return this.once(`IFCDIRECTION(${list(d.map(real))})`); }
    axis(at = [0, 0, 0], x = [1, 0]) { return this.once(`IFCAXIS2PLACEMENT3D(${this.point(at)},${this.direction([0, 0, 1])},${this.direction([...x, 0])})`); }
    place(under, at, x) { return this.put(`IFCLOCALPLACEMENT(${under || '$'},${this.axis(at, x)})`); }
    curve(ring) { return this.put(`IFCPOLYLINE(${list([...ring, ring[0]].map((p) => this.point(p)))})`); }
    /** A ring, with holes, raised by a height. */
    raised(ring, z, height, holes = []) {
        const outer = this.curve(ring), profile = holes.length ? this.put(`IFCARBITRARYPROFILEDEFWITHVOIDS(.AREA.,$,${outer},${list(holes.map((h) => this.curve(h)))})`) : this.put(`IFCARBITRARYCLOSEDPROFILEDEF(.AREA.,$,${outer})`);
        return this.put(`IFCEXTRUDEDAREASOLID(${profile},${this.axis([0, 0, z])},${this.direction([0, 0, 1])},${real(height)})`);
    }
    /** Flat faces, each a list of [x, y, z]; points that are the same are one. */
    faces(faces, closed = true) {
        const points = [], at = new Map(), index = (p) => { const k = p.map((v) => Math.round(v * 1e4)).join(); if (!at.has(k)) { points.push(p); at.set(k, points.length); } return at.get(k); };
        const rings = faces.map((f) => f.map(index).filter((k, i, l) => k !== l[(i + 1) % l.length])).filter((f) => f.length > 2);
        const coordinates = this.put(`IFCCARTESIANPOINTLIST3D(${list(points.map((p) => list(p.map(real))))})`);
        return this.put(`IFCPOLYGONALFACESET(${coordinates},${closed ? '.T.' : '.F.'},${list(rings.map((f) => this.put(`IFCINDEXEDPOLYGONALFACE(${list(f)})`)))},$)`);
    }
    style(items, name, [r, g, b], clear = 0) {
        const s = this.once(`IFCSURFACESTYLE(${text(name)},.BOTH.,(${this.once(`IFCSURFACESTYLESHADING(${this.once(`IFCCOLOURRGB($,${real(r)},${real(g)},${real(b)})`)},${real(clear)})`)}))`);
        for (const i of items) this.put(`IFCSTYLEDITEM(${i},(${s}),$)`);
        return items;
    }
}

// A ring raised to a top that slopes: its faces, for `faces`.
function prism(ring, z0, up) {
    const r = tidy(forward(ring)), { points, triangles } = triangulate(r), out = [];
    for (const [a, b] of edgesOf(r)) out.push([[...a, z0], [...b, z0], [...b, up(b)], [...a, up(a)]]);
    if (r.length === 4) return [...out, r.map((p) => [...p, up(p)]), r.slice().reverse().map((p) => [...p, z0])];
    for (const t of triangles) out.push(t.map((i) => [...points[i], up(points[i])]), t.slice().reverse().map((i) => [...points[i], z0]));
    return out;
}
const FURNITURE = { bed: 'BED', table: 'TABLE', desk: 'DESK', sofa: 'SOFA', armchair: 'CHAIR', shelf: 'SHELF' };

/** The building as the text of an IFC4 file; `when` is the time that is written into it. */
export function toIFC(building, { when = new Date(), furniture = true } = {}) {
    const s = new Step(building.name), { site } = building;
    const rel = (kind, words, ...rest) => s.put(`${kind}(${s.guid(words)},$,$,$,${rest.join(',')})`);
    const units = s.put(`IFCUNITASSIGNMENT(${list([['LENGTHUNIT', 'METRE'], ['AREAUNIT', 'SQUARE_METRE'], ['VOLUMEUNIT', 'CUBIC_METRE'], ['PLANEANGLEUNIT', 'RADIAN'], ['THERMODYNAMICTEMPERATUREUNIT', 'KELVIN']].map(([a, b]) => s.put(`IFCSIUNIT(*,.${a}.,$,.${b}.)`)))})`);
    const context = s.put(`IFCGEOMETRICREPRESENTATIONCONTEXT($,'Model',3,1.E-05,${s.axis()},${s.direction([-Math.sin(site.north * RAD), Math.cos(site.north * RAD)])})`);
    const part = (name, view) => s.put(`IFCGEOMETRICREPRESENTATIONSUBCONTEXT('${name}','Model',*,*,*,*,${context},$,.${view}.,$)`), body = part('Body', 'MODEL_VIEW'), axis = part('Axis', 'GRAPH_VIEW');
    const project = s.put(`IFCPROJECT(${s.guid('project')},$,${text(building.name)},$,$,$,$,(${context}),${units})`);
    const degrees = (v) => { const k = Math.sign(v) || 1, a = Math.round(Math.abs(v) * 3600e6), whole = Math.floor(a / 3600e6), m = Math.floor(a / 60e6) % 60, sec = Math.floor(a / 1e6) % 60; return list([whole, m, sec, a % 1e6].map((n) => n * k)); };
    const land = s.place(null), land_ = s.put(`IFCSITE(${s.guid('site')},$,'Site',$,$,${land},$,$,.ELEMENT.,${degrees(site.place[1])},${degrees(site.place[0])},0.,$,$)`);
    const house = s.place(land), house_ = s.put(`IFCBUILDING(${s.guid('building')},$,${text(building.name)},${building.about ? text(building.about) : '$'},$,${house},$,$,.ELEMENT.,$,$,$)`);
    rel('IFCRELAGGREGATES', 'project site', project, `(${land_})`);
    rel('IFCRELAGGREGATES', 'site building', land_, `(${house_})`);

    const shape = (items, kind = 'SweptSolid', more = []) => s.put(`IFCPRODUCTDEFINITIONSHAPE($,$,${list([...more, s.put(`IFCSHAPEREPRESENTATION(${body},'Body','${kind}',${list(items)})`)])})`);
    const element = (type, id, name, place, form, ...rest) => s.put(`${type}(${s.guid(`${type} ${id}`)},$,${text(name)},$,$,${place},${form},${text(id)}${rest.map((r) => `,${r}`).join('')})`);
    const sets = new Map(), setOf = (type) => {
        if (!sets.has(type)) sets.set(type, s.put(`IFCMATERIALLAYERSET(${list(type.layers.map((l) => s.put(`IFCMATERIALLAYER(${s.once(`IFCMATERIAL(${text(l.material)},$,$)`)},${real(l.thickness)},${l.material === 'air' ? '.U.' : '$'},$,$,$,$)`)))},${text(type.name)},$)`));
        return sets.get(type);
    };
    const made = new Map(), of = (thing, material) => { if (!made.has(material)) made.set(material, []); made.get(material).push(thing); };
    const says = (thing, words, set, values) => rel('IFCRELDEFINESBYPROPERTIES', `${words} ${set}`, `(${thing})`, s.put(`IFCPROPERTYSET(${s.guid(`${words} ${set} set`)},$,'${set}',$,${list(values.map(([k, kind, v]) => s.put(`IFCPROPERTYSINGLEVALUE('${k}',$,${kind}(${typeof v === 'boolean' ? (v ? '.T.' : '.F.') : typeof v === 'number' ? real(v) : text(v)}),$)`)))})`));
    const storeys = [];

    building.storeys.forEach((storey, n) => {
        const plan = building.plan(n), top = n === building.storeys.length - 1, floor = s.place(house, [0, 0, plan.z]), has = [], spaces = [];
        const level = s.put(`IFCBUILDINGSTOREY(${s.guid(`storey ${n}`)},$,${text(storey.name)},$,$,${floor},$,$,.ELEMENT.,${real(plan.z)})`), count = new Map();
        storeys.push(level);

        // Walls, each about its own axis: x along it, y to its left.
        for (const e of plan.net.edges) {
            const type = building.wallTypes[e.wall.type], origin = add(e.wall.a, e.dir, e.s0), own = (p) => { const d = sub(p, origin); return [dot(d, e.dir), dot(d, e.normal)]; }, back = ([x, y]) => add(add(origin, e.dir, x), e.normal, y);
            const k = (count.get(e.wall.id) || 0) + 1, id = k > 1 ? `${e.wall.id}.${k}` : e.wall.id, place = s.place(floor, [...origin, 0], e.dir), full = building.topOf(plan, e);
            count.set(e.wall.id, k);
            const crown = e.exterior ? building.crown(n, e) : [], sloped = crown.some(([, h]) => h > full + 1e-3);
            let items, kind = 'SweptSolid';
            if (sloped) {
                const stops = [e.s0, ...crown.slice(1, -1).map(([x]) => x).filter((x) => x > e.s0 + 1e-3 && x < e.s1 - 1e-3), e.s1], up = (p) => full + Math.max(0, building.cover.heightAt(back(p)));
                kind = 'Tessellation';
                items = stops.slice(1).map((to, i) => s.faces(prism(footprint(e, stops[i], to).map(own), 0, up)));
            } else items = [s.raised(footprint(e).map(own), 0, full)];
            s.style(items, type.name, type.inner ? [0.93, 0.92, 0.89] : [0.89, 0.87, 0.82]);
            const line = s.put(`IFCSHAPEREPRESENTATION(${axis},'Axis','Curve2D',(${s.put(`IFCPOLYLINE((${s.point([0, 0])},${s.point([e.length, 0])}))`)}))`);
            const wall = element('IFCWALL', id, `${type.name} ${id}`, place, shape(items, kind, [line]), '.STANDARD.');
            has.push(wall);
            const inwards = layersOf(building, e)[0].from > 0;   // the first layer lies to the left
            of(wall, s.once(`IFCMATERIALLAYERSETUSAGE(${setOf(type)},.AXIS2.,.${inwards ? 'NEGATIVE' : 'POSITIVE'}.,${real(inwards ? e.half : -e.half)},$)`));
            says(wall, `wall ${n} ${id}`, 'Pset_WallCommon', [['IsExternal', 'IFCBOOLEAN', e.exterior], ['ThermalTransmittance', 'IFCTHERMALTRANSMITTANCEMEASURE', uValue(type)]]);

            for (const o of plan.openings) {
                if (o.edge !== e) continue;
                const x = o.s0 - e.s0, w = o.width, h = o.height, deep = e.half + 0.05, hole = element('IFCOPENINGELEMENT', `${o.id} opening`, `Opening ${o.id}`, s.place(place, [x, 0, o.sill]), shape([s.raised([[0, -deep], [w, -deep], [w, deep], [0, deep]], 0, h)]), '.OPENING.');
                rel('IFCRELVOIDSELEMENT', `voids ${o.id}`, wall, hole);
                if (o.kind === 'opening') continue;
                // A door opens toward its own y, and hangs at the left or the right as one looks that way.
                const turn = o.leaf ? o.side === 'right' : o.kind === 'french' && e.outside > 0, spot = turn ? s.place(place, [x + w, 0, o.sill], [-1, 0]) : s.place(place, [x, 0, o.sill]), t = 0.055, frame = [[0, -0.04], [w, -0.04], [w, 0.04], [0, 0.04]];
                let thing;
                if (o.glass) {
                    const f = [s.raised(frame, 0, t), s.raised(frame, h - t, t), ...[0, w - t].map((a) => s.raised([[a, -0.04], [a + t, -0.04], [a + t, 0.04], [a, 0.04]], t, h - 2 * t))], pane = [s.raised([[t, -0.01], [w - t, -0.01], [w - t, 0.01], [t, 0.01]], t, h - 2 * t)];
                    const form = shape([...s.style(f, 'Frame', [0.3, 0.32, 0.33]), ...s.style(pane, 'Glass', [0.72, 0.84, 0.88], 0.8)]);
                    thing = o.way ? element('IFCDOOR', o.id, `French window ${o.id}`, spot, form, real(h), real(w), '.DOOR.', swings(o).length ? '.DOUBLE_DOOR_SINGLE_SWING.' : '.DOUBLE_DOOR_SLIDING.', '$') : element('IFCWINDOW', o.id, `Window ${o.id}`, spot, form, real(h), real(w), '.WINDOW.', '.NOTDEFINED.', '$');
                } else {
                    const hung = (o.side === 'left') === (o.hinge === 'a') ? 'SINGLE_SWING_LEFT' : 'SINGLE_SWING_RIGHT', form = shape(s.style([s.raised([[0, -0.02], [w, -0.02], [w, 0.02], [0, 0.02]], 0, h)], 'Door', [0.85, 0.83, 0.78]));
                    thing = element('IFCDOOR', o.id, `${o.kind[0].toUpperCase()}${o.kind.slice(1)} ${o.id}`, spot, form, real(h), real(w), '.DOOR.', `.${o.leaf ? hung : o.kind === 'garage door' ? 'ROLLINGUP' : 'SLIDING_TO_LEFT'}.`, '$');
                }
                rel('IFCRELFILLSELEMENT', `fills ${o.id}`, hole, thing);
                has.push(thing);
            }
        }

        // Floors: the slab under this storey, open over the stair, and the ceiling under an attic.
        const slab = (id, type, ring, z, kind) => { const t = thicknessOf(type), thing = element('IFCSLAB', id, type.name, floor, shape(s.style([s.raised(ring, z - t, t)], 'Slab', [0.78, 0.78, 0.77])), `.${kind}.`); has.push(thing); of(thing, setOf(type)); return thing; };
        const ring = n ? building.slabRing(n) : plan.outline;
        if (ring) {
            const under = building.slabUnder(n), it = slab(`slab ${n}`, under, ring, 0, n ? 'FLOOR' : 'BASESLAB'), t = thicknessOf(under);
            plan.voids.forEach((v, i) => rel('IFCRELVOIDSELEMENT', `voids slab ${n} ${i}`, it, element('IFCOPENINGELEMENT', `slab ${n} opening ${i + 1}`, `Stairwell ${v.id}`, floor, shape([s.raised(v.ring, -t - 0.05, t + 0.1)]), '.OPENING.')));
            if (top && plan.over) slab(`ceiling ${n}`, plan.over, building.slabRing(n), plan.height, 'FLOOR');
        }
        for (const t of plan.stairs) has.push(element('IFCSTAIR', t.id, `Stair ${t.id}, ${t.risers} steps`, floor, shape(s.style(t.treads.map((step) => { const down = Math.max(0, step.z - t.rise * 1.7); return s.raised(step.ring, down, step.z - down); }), 'Stair', [0.66, 0.5, 0.33])), { straight: '.STRAIGHT_RUN_STAIR.', l: '.QUARTER_TURN_STAIR.', u: '.HALF_TURN_STAIR.' }[t.kind]));

        plan.rooms.forEach((r, i) => {
            const id = r.id || `room ${n}.${i + 1}`, room = s.put(`IFCSPACE(${s.guid(`space ${n} ${id}`)},$,${text(`${n}.${String(i + 1).padStart(2, '0')}`)},$,${r.use ? text(r.use) : '$'},${floor},${shape(s.style([s.raised(r.ring, 0, plan.clear, r.holes)], 'Room', [0.8, 0.86, 0.9], 0.85))},${text(r.name || 'Room')},.ELEMENT.,.${r.use === 'garage' ? 'PARKING' : 'INTERNAL'}.,$)`);
            spaces.push(room);
            rel('IFCRELDEFINESBYPROPERTIES', `${n} ${id} quantities`, `(${room})`, s.put(`IFCELEMENTQUANTITY(${s.guid(`${n} ${id} quantity`)},$,'Qto_SpaceBaseQuantities',$,$,(${s.put(`IFCQUANTITYAREA('NetFloorArea',$,$,${real(r.area)},$)`)},${s.put(`IFCQUANTITYLENGTH('NetPerimeter',$,$,${real(r.perimeter)},$)`)},${s.put(`IFCQUANTITYVOLUME('NetVolume',$,$,${real(r.area * plan.clear)},$)`)}))`));
        });
        if (furniture) for (const f of storey.furniture) {
            const [w, d] = f.size;
            has.push(element('IFCFURNITURE', f.id, f.kind, s.place(floor, [...f.at, 0], turned(f.angle)), shape(s.style([s.raised([[-w / 2, -d / 2], [w / 2, -d / 2], [w / 2, d / 2], [-w / 2, d / 2]], 0, f.height)], 'Furniture', [0.72, 0.6, 0.45])), FURNITURE[f.kind] ? `.${FURNITURE[f.kind]}.` : '.NOTDEFINED.'));
        }
        if (top && building.cover) has.push(roof(plan.height));
        if (has.length) rel('IFCRELCONTAINEDINSPATIALSTRUCTURE', `in storey ${n}`, list(has), level);
        if (spaces.length) rel('IFCRELAGGREGATES', `rooms of ${n}`, level, list(spaces));

        function roof(z) {
            const { cover } = building, t = building.roofDepth, up = (f, p, k) => [...p, z + heightOn(f.plane, p) + k], faces = [];
            for (const f of cover.facets) faces.push(f.ring.map((p) => up(f, p, t)), f.ring.slice().reverse().map((p) => up(f, p, 0)));
            for (const l of cover.lines) if (l.kind === 'edge') faces.push([up(l.facet, l.a, 0), up(l.facet, l.b, 0), up(l.facet, l.b, t), up(l.facet, l.a, t)]);
            const flat = building.roof.kind === 'flat', thing = element('IFCROOF', 'roof', flat ? 'Flat roof' : `Roof, ${cover.pitch} degrees`, floor, shape(s.style([s.faces(faces, false)], 'Roof', flat ? [0.6, 0.6, 0.58] : [0.48, 0.29, 0.23]), 'Tessellation'), `.${{ flat: 'FLAT_ROOF', shed: 'SHED_ROOF', gable: 'GABLE_ROOF', hip: 'HIP_ROOF' }[building.roof.kind]}.`);
            of(thing, setOf(building.slabTypes[flat ? 'flat roof' : 'tiles']));
            return thing;
        }
    });
    if (storeys.length) rel('IFCRELAGGREGATES', 'building storeys', house_, list(storeys));
    [...made].forEach(([material, things], i) => rel('IFCRELASSOCIATESMATERIAL', `material ${i}`, list(things), material));

    const stamp = new Date(when).toISOString().slice(0, 19);
    return ['ISO-10303-21;', 'HEADER;', "FILE_DESCRIPTION(('ViewDefinition [ReferenceView_V1.2]'),'2;1');", `FILE_NAME(${text(`${building.name}.ifc`)},'${stamp}',(''),(''),'lib/building','lib/building','');`, "FILE_SCHEMA(('IFC4'));", 'ENDSEC;', 'DATA;', ...s.lines.map((l, i) => `#${i + 1}=${l};`), 'ENDSEC;', 'END-ISO-10303-21;', ''].join('\n');
}
