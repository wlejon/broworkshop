// apps/robot/scene.js: what stands there as a file: the robot, its things and where it is, or the cart, its floor and its
// map. An arm that is in the list goes by its name, another one with all its numbers.

import { Building } from '/lib/building/index.js';
import { Arm } from '/lib/robot/index.js';
import { facing } from '/lib/robot/examples/pair.js';
import { plainArm, ROBOTS } from './robots.js';

const FAR = { Infinity: 'inf', '-Infinity': '-inf' };
/** JSON has neither endless numbers nor lists of floats. */
const out = (k, v) => (v === Infinity || v === -Infinity ? FAR[v] : ArrayBuffer.isView(v) ? Array.from(v, (x) => +x.toPrecision(9)) : v), back = (k, v) => (v === 'inf' ? Infinity : v === '-inf' ? -Infinity : v);

/** The text of a state. A floor is kept as its house, `floor.source`. */
export function written(s) {
    const { robot } = s, body = s.floor ? { cart: s.cart, floor: s.floor.name, house: s.floor.source, at: s.at, thought: s.thought, start: s.start, map: s.map } : { ...(s.arm && !ROBOTS[robot] ? { arm: plainArm(s.arm) } : {}), things: s.things, q: s.q, ...(s.held ? { held: s.held } : {}) };
    return JSON.stringify({ scene: 1, robot, ...body }, out);
}

/** A state from its text; `floorOf(name, building, house)` makes a floor. */
export function readScene(text, name, floor) {
    const o = JSON.parse(text, back);
    if (!o || o.scene !== 1) throw new Error(`${name} is no scene that was saved here`);
    if (o.house) return { ...floor(o.floor, Building.from(o.house), o.house), cart: o.cart, at: o.at, thought: o.thought, start: o.start, map: o.map && { ...o.map, odds: Float32Array.from(o.map.odds) } };
    if (!Array.isArray(o.things) || !Array.isArray(o.q)) throw new Error(`${name} holds no robot`);
    const known = ROBOTS[o.robot];
    if (known && known.pair) return { robot: o.robot, arms: facing(), things: o.things, q: o.q };
    if (!o.arm && !(known && known.make)) throw new Error(`${name} has a robot that is not known: ${o.robot}`);
    return { robot: o.robot, arm: o.arm ? new Arm(o.arm) : known.make(), things: o.things, q: o.q, held: o.held || null };
}
