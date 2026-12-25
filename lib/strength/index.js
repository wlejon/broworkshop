// lib/strength — whether a part holds: how far it bends, how hard it is strained under steady
// loads, where it gives first and what to thicken. For a bro.cad solid or a closed mesh of
// one material that springs back. See README.md.
//
//   strength(part, 'aluminium, held at the two bolt holes, 500 N down on the shelf').text
//
// Lengths are mm, forces N, stresses N/mm2 (MPa), torques N mm.

import { Bricks } from './bricks.js';
import { Elements, vibrations } from './elements.js';
import { features } from './features.js';
import { Joint } from './joint.js';
import { materialOf } from './materials.js';
import { Moving, placed, placesOn, wayOver } from './moving.js';
import { MOST, Study } from './study.js';
import { named, read } from './words.js';

export { features } from './features.js';
export { MATERIALS, materialOf } from './materials.js';
export { paint } from './picture.js';
export { principal, vonMises } from './stress.js';
export { colour, Study } from './study.js';

const isVec = (v) => Array.isArray(v) && v.length === 3 && v.every(Number.isFinite), AXIS = { x: [1, 0, 0], y: [0, 1, 0], z: [0, 0, 1], '-x': [-1, 0, 0], '-y': [0, -1, 0], '-z': [0, 0, -1] };
const facesOf = (solid, pick, what) => { const f = solid.faces(pick); if (!f.length) throw new RangeError(`strength: ${what}: no face is picked by ${JSON.stringify(pick)}`); return f; };

/** What a pick of faces is called, and its middle. */
function called(f, faces) {
    const ids = new Set(faces.map((k) => k.id)), own = f.list.filter((g) => ids.has(g.id)), area = own.reduce((s, g) => s + g.area, 0), labels = [...new Set(own.map((g) => g.label))];
    return { label: labels.length > 3 ? `${own.length} faces` : labels.join(' and '), center: [0, 1, 2].map((k) => own.reduce((s, g) => s + g.area * g.center[k], 0) / area) };
}
function readFixes(f, fix, understood) {
    const list = (Array.isArray(fix) && !fix.some((k) => typeof k === 'number') ? fix : [fix]).filter((k) => k !== undefined && k !== null);
    if (!list.length) throw new RangeError('strength: nothing holds the part; give fix, a pick of faces');
    return list.map((k, i) => {
        const o = k && typeof k === 'object' && k.on !== undefined ? k : { on: k }, faces = facesOf(f.part, o.on, `fix ${i + 1}`);
        let mask = [1, 1, 1];
        if (o.along) mask = ['x', 'y', 'z'].map((a) => (o.along.includes(a) ? 1 : 0));
        if (o.slide) {
            // Rests on something smooth: held only square to the face.
            const n = faces[0].normal, a = n ? n.findIndex((v) => Math.abs(v) > 1 - 1e-6) : -1;
            if (a < 0 || faces.some((q) => q.type !== 'plane' || Math.abs(q.normal[a]) < 1 - 1e-6)) throw new RangeError(`strength: fix ${i + 1}: a face to slide on is flat and square to x, y or z`);
            mask = [0, 1, 2].map((q) => (q === a ? 1 : 0));
        }
        if (!mask.some(Boolean)) throw new RangeError(`strength: fix ${i + 1}: along is made of 'x', 'y' and 'z'`);
        const { label, center } = called(f, faces);
        understood.push(`${o.slide ? 'resting, free to slide' : o.along ? `held along ${o.along}` : 'held'}: ${label}`);
        return { name: o.name || (typeof o.on === 'string' ? o.on : `fix ${i + 1}`), faces: faces.map((q) => q.id), where: null, mask, slide: !!o.slide, center };
    });
}
function readLoads(f, loads, understood) {
    const list = Array.isArray(loads) ? loads : [loads];
    if (!list.length || !list[0]) throw new RangeError('strength: nothing pulls at the part; give loads');
    return list.map((l, i) => {
        const what = `load ${i + 1}`;
        if (l.gravity) { if (!isVec(l.gravity)) throw new TypeError(`strength: ${what}: gravity is [x, y, z] in m/s2`); understood.push('its own weight'); return { kind: 'gravity', g: l.gravity, name: 'its own weight' }; }
        const kinds = ['force', 'pressure', 'torque'].filter((k) => l[k] !== undefined);
        if (kinds.length !== 1 || l.on === undefined) throw new TypeError(`strength: ${what} is { on, force }, { on, pressure }, { on, torque, axis } or { gravity }`);
        if (l.force !== undefined && !(isVec(l.force) && Math.hypot(...l.force) > 0)) throw new TypeError(`strength: ${what}: the force is [x, y, z] in N`);
        const faces = facesOf(f.part, l.on, what), { label, center } = called(f, faces), own = { kind: kinds[0], faces: faces.map((k) => k.id), where: null, name: l.name || label, center };
        if (l.force) { const amount = `${+Math.hypot(...l.force).toPrecision(4)} N`; understood.push(`${amount} ${named(l.force, f)}, ${l.bearing ? 'bearing on' : 'spread over'} ${label}`); return { ...own, force: l.force, bearing: !!l.bearing, amount }; }
        if (l.pressure !== undefined) { const amount = `${l.pressure} N/mm2`; understood.push(`${amount} pressing on ${label}`); return { ...own, pressure: l.pressure, amount }; }
        const round = faces.find((k) => k.axis), a = l.axis && (l.axis.axis || l.axis), axis = a ? { origin: l.axis.origin || [0, 0, 0], dir: AXIS[a] || bro.cad.direction(a) } : round ? { origin: round.origin, dir: round.axis } : null;
        if (!axis) throw new TypeError(`strength: ${what}: a torque on flat faces needs its axis, { origin, axis }`);
        const amount = `${+l.torque.toPrecision(4)} N mm`;
        understood.push(`${amount} turning ${label} about ${named(axis.dir, f)}, right-handed`);
        return { ...own, torque: l.torque, axis, amount };
    });
}

/** The part and how it is held and loaded, from words or from picks of its faces; `loaded` and `held` false where it may be neither. */
function understand(part, how, options, { loaded = true, held = true } = {}) {
    const words = typeof how === 'string', o = words ? options : { ...how, ...options }, f = features(part, { unit: o.unit, up: o.up, front: o.front });
    if (words) {
        const said = read(how, f, { loaded, held });
        if (!o.material && !said.material) throw new RangeError('strength: which material? Say it in the words ("steel, held at ...") or as the option `material`');
        return { o, features: f, ...said, material: materialOf(o.material || said.material) };
    }
    const understood = [], material = materialOf(o.material || 'S235'), fixes = held || o.fix !== undefined ? readFixes(f, o.fix, understood) : [];
    return { o, features: f, material, fixes, loads: loaded || o.loads !== undefined ? readLoads(f, o.loads, understood) : [], understood, ignored: [] };
}

/** Which solver, and the size of its elements. */
function chosen({ solver, size, gpu }, volume) {
    if (solver !== undefined && solver !== 'bricks' && solver !== 'tetrahedra') throw new RangeError(`strength: solver is 'bricks' or 'tetrahedra', not ${JSON.stringify(solver)}`);
    if (size !== undefined && !(size > 0)) throw new RangeError(`strength: a size of ${size} mm`);
    const kind = solver || (gpu !== undefined ? 'bricks' : !bro.kernel.gpu || (size && (8.5 * volume) / size ** 3 < 4000) ? 'tetrahedra' : 'bricks');
    return { kind, size: size || Math.cbrt(kind === 'bricks' ? volume / 5000 : (8.5 * volume) / 8000) };
}

/**
 * A part under steady loads, said in words (words.js) or as picks of its faces.
 *
 *   strength(part, words, options)
 *   strength(part, { fix, loads, ...options })
 *
 *   material   a name in MATERIALS, { E, nu, yield, density }, or { from: a name, ... }
 *   fix        faces that are held: a pick, a list of them, { on, along: 'xy' } to hold only
 *              those ways, or { on, slide: true } for a flat face that rests on something smooth
 *   loads      [{ on, force: [x, y, z] }]           spread evenly over the faces
 *              [{ on, force, bearing: true }]       as a pin pushes in its hole
 *              [{ on, pressure }]                   N/mm2, into the faces
 *              [{ on, torque, axis }]               N mm about the round face's axis, or { origin, axis }
 *              [{ gravity: [0, 0, -9.81] }]         its own weight, m/s2
 *   target     the safety factor wanted, 2
 *   size       of an element in mm; some five thousand bricks to the part unless given
 *   error      how far tetrahedra may be off round faces, in mm; a thirtieth of the smallest hole's radius unless given
 *   check      false to leave out the second, coarser run that `settled` comes from
 *   buckling   false to leave it out of `text`, `ok` and `picture()`
 *   known      a Study of just this, made with `check: false`, that is only to be checked now
 *   solver    'bricks' (on the GPU) or 'tetrahedra' (sparse, 64 bits); by the part's size unless given
 *   gpu        false runs the bricks without it
 *   unit, up, front   of a mesh: 'm', 'y' and 'z' unless given; of a CadSolid mm, 'z' and '-y'
 *
 * @returns {Study}
 */
export function strength(part, how, options = {}) {
    if (!how || (typeof how !== 'string' && typeof how !== 'object')) throw new TypeError('strength: say how the part is held and loaded, in words or as { fix, loads }');
    const what = understand(part, how, options), { o, fixes, loads, material, features: f } = what, { target = 2, check = true, buckling = true, gpu, tolerance } = o, firm = new Set(fixes.filter((x) => !x.where && x.mask.every(Boolean)).flatMap((x) => x.faces));
    for (const l of loads) if (l.faces && l.faces.every((id) => firm.has(id))) throw new RangeError(`strength: ${l.name} is both held and loaded, so the load does nothing to the part`);
    let { kind, size } = chosen(o, f.part.volume);
    const once = (h) => {
        const Solver = kind === 'bricks' ? Bricks : Elements;
        try { return new Study(what, new Solver(f.part, material, fixes, loads, { size: h, ...(gpu !== undefined ? { gpu } : {}), ...(tolerance ? { tolerance } : {}), ...(o.error ? { error: o.error } : {}) }), target, buckling); } catch (e) {
            if (/what holds the part lets it/.test(e.message)) throw new Error(`${e.message} (${what.understood.filter((u) => /^(held|resting)/.test(u)).join('; ')}). Say what else holds it. It has: ${f.listing}`);
            throw e;
        }
    };
    let study = o.known || null;
    if (!study) try { study = once(size); } catch (e) {
        // Bricks in 32 bits do not come to an answer for a thin sheet; where they were not asked for, tetrahedra do it.
        if (kind !== 'bricks' || o.solver !== undefined || o.gpu !== undefined || o.size !== undefined || !/no answer came out/.test(e.message)) throw e;
        ({ kind, size } = chosen({ solver: 'tetrahedra' }, f.part.volume));
        study = once(size);
    }
    if (check) {
        const change = (a, b) => (a > 0 ? Math.abs(a - b) / a : 0), pc = (v) => `${(100 * v).toFixed(v < 0.01 ? 1 : 0)} %`, name = kind === 'bricks' ? 'bricks' : 'elements';
        let rough = null;
        // Elements are never larger than a wall is thick, so for thin walls a larger size gives the same ones again.
        if (kind === 'tetrahedra' && size > 1.2 * f.thin) study.settled = { ok: false, displacement: null, stress: null, away: null, safety: null, sizes: [size], why: 'Its thin walls set how large the elements are, so larger ones cannot be held against them; only a smaller size would tell how sure the numbers are.' };
        // A place that is held or loaded may be too small for larger elements to tell.
        else try { rough = once(1.6 * size); } catch (e) { study.settled = { ok: false, displacement: null, stress: null, away: null, safety: null, sizes: [size], why: `Whether the size of the ${name} matters is not known: larger ones do not do for this part.` }; }
        if (rough) {
            const move = change(study.displacement.max, rough.displacement.max), pull = change(study.stress.max, rough.stress.max), away = change(study.stress.away.max, rough.stress.away.max), safety = study.safety === null ? null : change(study.safety, rough.safety), ok = move < 0.03 && (safety === null ? pull : safety) < 0.1;
            study.settled = {
                ok, displacement: move, stress: pull, away, safety, sizes: [1.6 * size, size],
                why: ok ? `Larger ${name} give the same to ${pc(move)} in the movement and ${pc(safety === null ? pull : safety)} in the ${safety === null ? 'stress' : 'safety factor'}.`
                    : move >= 0.03 ? `Larger ${name} move it otherwise by ${pc(move)}: take a smaller size than ${three(size)}.`
                        : `The ${safety === null ? 'greatest stress' : 'safety factor'} still changes by ${pc(safety === null ? pull : safety)} with the size of the ${name}: take a smaller size than ${three(size)}.`,
            };
        }
    }
    return study;
}
const three = (v) => +v.toPrecision(3);

/**
 * One of the loads, a force, moving over the faces it is on; the others stay. Beside the options of `strength`:
 *
 *   path      places along which it goes, [[x, y, z], ...]; the longest way over its faces unless given
 *   steps     how many positions, 13
 *   radius    of what it touches, in mm; the load is greatest in the middle and nothing at the rim
 *   which     its name or its number among the loads; the last force unless given
 *
 * Tetrahedra serve unless there would be very many, as one factored matrix does for all positions.
 *
 * @returns {Moving}
 */
export function moving(part, how, { path, steps = 13, radius, which, ...options } = {}) {
    if (!how || (typeof how !== 'string' && typeof how !== 'object')) throw new TypeError('strength: say how the part is held and loaded, in words or as { fix, loads }');
    const what = understand(part, how, options), { o, fixes, loads, material, features: f } = what, forces = loads.filter((l) => l.kind === 'force' && !l.bearing), load = which === undefined ? forces[forces.length - 1] : typeof which === 'number' ? loads[which] : loads.find((l) => l.name === which);
    if (!load || !forces.includes(load)) throw new RangeError(`strength: which load moves? A force is wanted; there are ${loads.map((l, i) => `${i}: ${l.name}`).join(', ')}`);
    if (!(Number.isInteger(steps) && steps > 1)) throw new RangeError('strength: steps is a whole number above 1');
    if (path && !(path.length > 1 && path.every(isVec))) throw new TypeError('strength: path is two places [x, y, z] or more');
    const few = (8.5 * f.part.volume) / (o.size || Infinity) ** 3 < 2 * MOST, { kind, size } = chosen({ ...o, solver: o.solver || (few && o.gpu === undefined ? 'tetrahedra' : 'bricks') }, f.part.volume), Solver = kind === 'bricks' ? Bricks : Elements;
    const line = path || wayOver(f, load), whole = line.reduce((s, p, k) => (k ? s + Math.hypot(...p.map((v, c) => v - line[k - 1][c])) : 0), 0), r = radius || Math.max(1.2 * size, 0.05 * whole), rest = { size, ...(o.gpu !== undefined ? { gpu: o.gpu } : {}), ...(o.tolerance ? { tolerance: o.tolerance } : {}) };
    let like = null;
    const states = placesOn(line, steps).map((when) => {
        const now = loads.map((l) => (l === load ? placed(load, when, r) : l));
        try { const solver = new Solver(f.part, material, fixes, now, { ...rest, like }); like = like || solver; return { when, loads: now, solver }; } catch (e) {
            if (/have no area/.test(e.message)) throw new RangeError(`strength: at ${f.place(when)} the load touches nothing of ${load.name} within ${three(r)} mm; give another path or a larger radius`);
            throw e;
        }
    });
    return new Moving(what, states, new Solver(f.part, material, fixes, loads.filter((l) => l !== load), { ...rest, like }), { target: o.target || 2, radius: r });
}

/**
 * Two parts that lie on each other, bolted through the holes that go on from one into the other:
 *
 *   bolted({ wall: { part, how: 'steel, held at the back' }, bracket: { part, how: 'aluminium, 500 N down on the shelf' } }, options)
 *
 * `how` is as for `strength`, in words or as { material, fix, loads }; one of the two must be held.
 * Parts are taken where they stand. A hole narrower than the bolt, or without a far end, is a thread.
 *
 *   bolts      { size: 'M8', grade: '8.8', preload (N) } for all: the largest that goes in, 8.8, and 0.7 of
 *              what it stretches at unless given
 *   friction   0.12; 0 leaves what goes along to the bolts
 *   target     the safety factor wanted, 2
 *   size       of an element in mm
 *
 * @returns {Joint}
 */
export function bolted(parts, options = {}) {
    const names = Object.keys(parts || {});
    if (names.length !== 2 || names.some((n) => !parts[n] || !parts[n].part || !parts[n].how)) throw new TypeError('strength: bolted takes two parts by their names, each { part, how }');
    for (const k in options) if (!['bolts', 'friction', 'target', 'size'].includes(k)) throw new RangeError(`strength: bolted has no option '${k}'; there are bolts, friction, target and size`);
    const sides = names.map((n) => { const { part, how, ...o } = parts[n]; return understand(part, how, o, { loaded: false, held: false }); });
    if (!sides.some((s) => s.fixes.length)) throw new RangeError(`strength: neither ${names.join(' nor ')} is held`);
    return new Joint(sides, names, options);
}

/**
 * The lowest natural frequencies of a part and how it moves in each:
 * { frequencies (Hz), modes: [{ frequency, rigid, share, at(place) }], mass (kg), trust }.
 * `how` is words without a load, or { material, fix }; a part that nothing holds has six of about 0.
 */
export function vibration(part, how, options = {}) {
    const { o, features: f, material, fixes } = understand(part, how, options, { loaded: false, held: false }), { size = Math.cbrt((8.5 * f.part.volume) / MOST), count = 6, error } = o;
    return vibrations(f.part, material, fixes, { size, count, error });
}
