// lib/robot/urdf.js — an arm from a URDF file, the form robots are most often
// described in.
//
//   const arm = fromURDF(require('fs').readFileSync('arm.urdf', 'utf8'), { tip: 'tool0' });
//   arm.notes;             // what was left out or taken otherwise than the file has it
//
// The chain runs from the root to `tip`. Fixed joints are melted into what they
// are fixed to, and so is a branch beside the chain, as it stands with its joints at
// zero (a gripper keeps its weight). Collision shapes come from <collision>:
// boxes as they are, cylinders and spheres as rods with round ends, meshes as
// their bounding box where `load(filename)` gives { positions }, else not at all.

import { Arm, joined } from './arm.js';
import { apply, compose, fail, only, placeOf, pose, rpy, times, turnBack, turnMul } from './common.js';

const kids = (e, tag) => Array.from(e.children).filter((c) => c.tagName === tag), kid = (e, tag) => kids(e, tag)[0] || null;
const numbers = (text, n, what) => { const v = String(text).trim().split(/\s+/).map(Number); if (v.length !== n || !v.every(Number.isFinite)) fail('parse', `URDF: ${what} is "${text}", not ${n} numbers`); return v; };
const number = (e, name, what, usual) => { const t = e ? e.getAttribute(name) : null; if (t === null || t === undefined || t === '') { if (usual === undefined) fail('parse', `URDF: ${what} has no ${name}`); return usual; } return numbers(t, 1, `${what}'s ${name}`)[0]; };
function originOf(e, what) {
    const o = e && kid(e, 'origin');
    if (!o) return pose();
    return pose(o.getAttribute('xyz') ? numbers(o.getAttribute('xyz'), 3, `${what}'s xyz`) : [0, 0, 0], o.getAttribute('rpy') ? rpy(...numbers(o.getAttribute('rpy'), 3, `${what}'s rpy`)) : undefined);
}

function linkOf(e, load, notes) {
    const name = e.getAttribute('name'), what = `link ${name}`, inertial = kid(e, 'inertial'), out = { mass: 0, com: [0, 0, 0], inertia: new Array(9).fill(0), shapes: [] };
    if (inertial) {
        const at = originOf(inertial, what), I = kid(inertial, 'inertia'), g = (k) => number(I, k, `${what}'s inertia`, 0), xy = g('ixy'), xz = g('ixz'), yz = g('iyz');
        out.mass = number(kid(inertial, 'mass'), 'value', `${what}'s mass`); out.com = placeOf(at);
        out.inertia = turnMul(turnMul(at, [g('ixx'), xy, xz, xy, g('iyy'), yz, xz, yz, g('izz')]), turnBack(at));
    }
    for (const c of kids(e, 'collision')) {
        const T = originOf(c, what), geometry = kid(c, 'geometry'), g = geometry && geometry.children[0];
        if (!g) continue;
        if (g.tagName === 'box') out.shapes.push({ kind: 'box', half: numbers(g.getAttribute('size'), 3, `${what}'s box`).map((v) => v / 2), pose: T });
        else if (g.tagName === 'sphere') out.shapes.push({ kind: 'rod', a: placeOf(T), b: placeOf(T), r: number(g, 'radius', what) });
        else if (g.tagName === 'cylinder') { const h = number(g, 'length', what) / 2; out.shapes.push({ kind: 'rod', a: apply(T, [0, 0, -h]), b: apply(T, [0, 0, h]), r: number(g, 'radius', what) }); }
        else if (g.tagName === 'mesh') {
            const file = g.getAttribute('filename'), mesh = load ? load(file) : null, scale = g.getAttribute('scale') ? numbers(g.getAttribute('scale'), 3, `${what}'s scale`) : [1, 1, 1];
            if (!mesh) { notes.push(`${what}'s collision mesh ${file} was not read, so nothing is known of its shape.`); continue; }
            const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
            for (let i = 0; i < mesh.positions.length; i++) { const v = mesh.positions[i] * scale[i % 3]; lo[i % 3] = Math.min(lo[i % 3], v); hi[i % 3] = Math.max(hi[i % 3], v); }
            out.shapes.push({ kind: 'box', half: lo.map((v, k) => Math.max(1e-4, (hi[k] - v) / 2)), pose: compose(T, pose(lo.map((v, k) => (hi[k] + v) / 2))) });
        } else notes.push(`${what}: a collision shape <${g.tagName}> is not known.`);
    }
    return out;
}

/**
 * Options: tip (the name of the link the tool is; else the end of the longest chain), load(filename) for meshes,
 * tool and base (poses), acceleration (rad/s2 or m/s2; URDF has none, else four times the speed's number).
 */
export function fromURDF(text, options = {}) {
    only('fromURDF', options, ['tip', 'load', 'tool', 'base', 'acceleration', 'home']);
    const doc = new DOMParser().parseFromString(text, 'text/xml'), robot = doc.documentElement;
    if (!robot || robot.tagName !== 'robot') fail('parse', `URDF: the file is to hold a <robot>, not ${robot ? `<${robot.tagName}>` : 'nothing'}`);
    const notes = [], links = new Map(kids(robot, 'link').map((e) => [e.getAttribute('name'), linkOf(e, options.load, notes)])), below = new Map([...links.keys()].map((n) => [n, []])), above = new Map();
    for (const e of kids(robot, 'joint')) {
        const name = e.getAttribute('name'), what = `joint ${name}`, end = (tag) => { const l = kid(e, tag), n = l && l.getAttribute('link'); if (!links.has(n)) fail('parse', `URDF: ${what}'s ${tag} is link "${n}", which is not there`); return n; };
        const j = { e, name, what, type: e.getAttribute('type'), parent: end('parent'), child: end('child'), at: originOf(e, what) };
        if (above.has(j.child)) fail('parse', `URDF: link ${j.child} hangs on two joints, ${above.get(j.child).name} and ${name}`);
        if (!['revolute', 'continuous', 'prismatic', 'fixed'].includes(j.type)) fail('parse', `URDF: ${what} is ${j.type}; revolute, continuous, prismatic and fixed are known`);
        below.get(j.parent).push(j); above.set(j.child, j);
    }
    const roots = [...links.keys()].filter((n) => !above.has(n));
    if (roots.length !== 1) fail('parse', `URDF: one link is to be the root; there are ${roots.length}: ${roots.join(', ')}`);
    const chainTo = (n) => { const out = []; for (let j = above.get(n), guard = 0; j; j = above.get(j.parent)) { if (guard++ > links.size) fail('parse', 'URDF: the joints go round in a ring'); out.unshift(j); } return out; };
    if (options.tip && !links.has(options.tip)) fail('input', `fromURDF: there is no link "${options.tip}"; there are ${[...links.keys()].join(', ')}`);
    const moving = (c) => c.filter((j) => j.type !== 'fixed').length;
    const tip = options.tip || [...links.keys()].reduce((a, b) => { const p = chainTo(a), q = chainTo(b); return moving(q) > moving(p) || (moving(q) === moving(p) && q.length > p.length) ? b : a; });
    const chain = chainTo(tip), on = new Set(chain);
    if (!moving(chain)) fail('input', `fromURDF: nothing moves between ${roots[0]} and ${tip}`);
    if (!options.tip) notes.push(`The tool is link ${tip}, the end of the longest chain.`);
    // A link with all that hangs on it beside the chain.
    const whole = (n) => below.get(n).filter((j) => !on.has(j)).reduce((l, j) => { if (j.type !== 'fixed') notes.push(`${j.name} is beside the chain and is held at zero.`); return joined(l, whole(j.child), j.at); }, links.get(n));

    const joints = [];
    let still = whole(roots[0]), carried = pose();
    for (const j of chain) {
        carried = compose(carried, j.at);
        if (j.type === 'fixed') {
            const more = whole(j.child);
            if (joints.length) joints[joints.length - 1].link = joined(joints[joints.length - 1].link, more, carried); else still = joined(still, more, carried);
            continue;
        }
        const limit = kid(j.e, 'limit'), axis = kid(j.e, 'axis'), damping = kid(j.e, 'dynamics'), endless = j.type === 'continuous', speed = number(limit, 'velocity', j.what, 0) || undefined, torque = number(limit, 'effort', j.what, 0) || undefined;
        if (!endless && !limit) fail('parse', `URDF: ${j.what} has no <limit>`);
        joints.push({
            name: j.name, type: j.type === 'prismatic' ? 'prismatic' : 'revolute', before: carried, axis: axis ? numbers(axis.getAttribute('xyz'), 3, `${j.what}'s axis`) : [1, 0, 0],
            low: endless ? -Infinity : number(limit, 'lower', j.what, 0), high: endless ? Infinity : number(limit, 'upper', j.what, 0), ...(speed ? { speed } : {}), ...(torque ? { torque } : {}),
            ...(options.acceleration ? { acceleration: options.acceleration } : {}), viscous: number(damping, 'damping', j.what, 0), coulomb: number(damping, 'friction', j.what, 0), link: whole(j.child),
        });
        carried = pose();
    }
    if (!joints.some((j) => j.link.mass > 0)) notes.push('The file gives no masses, so torques cannot be told.');
    if (!joints.some((j) => j.link.shapes.length)) notes.push('The file gives no collision shapes, so nothing can be said of what the arm hits.');
    const { tool = pose(), base, home } = options;
    return new Arm({ name: robot.getAttribute('name') || 'arm', joints, tool: compose(carried, tool), ...(base ? { base } : {}), ...(home ? { home } : {}), foot: still.shapes, notes });
}

const text = (v) => v.map((x) => String(+x.toPrecision(9))).join(' ');
/** The arm as a URDF, links and joints alike by their names; what fromURDF reads again as the same arm. */
export function toURDF(arm) {
    const angles = (T) => { const p = Math.atan2(-T[6], Math.hypot(T[0], T[3])); return Math.abs(Math.cos(p)) < 1e-9 ? [Math.atan2(-T[5], T[4]), p, 0] : [Math.atan2(T[7], T[8]), p, Math.atan2(T[3], T[0])]; };
    const origin = (T) => `<origin xyz="${text(placeOf(T))}" rpy="${text(angles(T))}"/>`;
    const shape = (s) => {
        if (s.kind === 'box') return `<collision>${origin(s.pose)}<geometry><box size="${text(times(s.half, 2))}"/></geometry></collision>`;
        const d = s.b.map((v, i) => v - s.a[i]), l = Math.hypot(...d), T = pose(s.a.map((v, i) => (v + s.b[i]) / 2), l > 1e-12 ? rpy(0, Math.acos(Math.max(-1, Math.min(1, d[2] / l))), Math.atan2(d[1], d[0])) : undefined);
        return `<collision>${origin(T)}<geometry>${l > 1e-12 ? `<cylinder radius="${s.r}" length="${+l.toPrecision(9)}"/>` : `<sphere radius="${s.r}"/>`}</geometry></collision>`;
    };
    const link = (name, l) => `  <link name="${name}">${l.mass ? `<inertial>${origin(pose(l.com))}<mass value="${l.mass}"/><inertia ixx="${l.inertia[0]}" ixy="${l.inertia[1]}" ixz="${l.inertia[2]}" iyy="${l.inertia[4]}" iyz="${l.inertia[5]}" izz="${l.inertia[8]}"/></inertial>` : ''}${l.shapes.map(shape).join('')}</link>`;
    const out = ['<?xml version="1.0"?>', `<robot name="${arm.name}">`, link('foot', { mass: 0, shapes: arm.foot })];
    arm.joints.forEach((j, i) => {
        const endless = j.high === Infinity, type = endless ? 'continuous' : j.type;
        out.push(link(`link ${i + 1}`, j.link), `  <joint name="${j.name}" type="${type}">${origin(j.before)}<parent link="${i ? `link ${i}` : 'foot'}"/><child link="link ${i + 1}"/><axis xyz="${text(j.axis)}"/><limit${endless ? '' : ` lower="${j.low}" upper="${j.high}"`} velocity="${j.speed}" effort="${j.torque === Infinity ? 0 : j.torque}"/><dynamics damping="${j.viscous}" friction="${j.coulomb}"/></joint>`);
    });
    out.push('  <link name="tool"/>', `  <joint name="to the tool" type="fixed">${origin(arm.tool)}<parent link="link ${arm.n}"/><child link="tool"/></joint>`, '</robot>', '');
    return out.join('\n');
}
