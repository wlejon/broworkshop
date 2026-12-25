// lib/assembly/examples/machines.js — a desk lamp with a jointed arm and a small bench vice.

import { assembly, pin } from '../index.js';

const RAD = Math.PI / 180;

/**
 * A desk lamp: a heavy foot, a post, two arms that lie beside each other so that they pass, and a
 * shade that tilts. The arms' screws have lock nuts, and rub: `holding` says how much is needed.
 */
export function lamp({ lower: L1 = 220, upper: L2 = 200, lean = 110, reach = -15 } = {}) {
    const { cad } = bro, a = assembly('desk lamp'), pivot = 72, foot = 14;
    const arm = (length, thick, name) => cad.extrude(cad.slot(length, 13, { at: [length / 2, 0] }), thick, { plane: 'xz', both: true, name });
    const post = cad.box(40, 44, 8, { at: [0, 6, 0], name: 'foot' }).add(cad.box(30, 10, pivot, { at: [0, -11, 0], name: 'blade' }), cad.cylinder(15, 10, { at: [0, -16, pivot], axis: 'y', name: 'eye' }));
    const shade = cad.cone(45, 18, 60, { at: [0, 0, -105], name: 'shade' }).subtract(cad.cone(43.2, 15.2, 58, { at: [0, 0, -106], name: 'inside' }))
        .add(cad.box(20, 10, 47, { at: [0, 1, -47], name: 'neck' }), cad.cylinder(10, 10, { at: [0, -4, 0], axis: 'y', name: 'eye' }));
    const elbow = [L1 * Math.cos(lean * RAD), 0, foot + pivot + L1 * Math.sin(lean * RAD)], tip = [elbow[0] + L2 * Math.cos(reach * RAD), 0, elbow[2] + L2 * Math.sin(reach * RAD)];

    a.part('base', cad.cylinder(75, foot, { name: 'base' }), { color: [0.25, 0.27, 0.3] })
        .part('post', post, { at: [0, 0, foot], material: 'aluminium', color: [0.72, 0.74, 0.76] })
        .part('lower arm', arm(L1, 12, 'arm'), { at: [0, 0, foot + pivot], rotate: ['y', -lean], material: 'aluminium', color: [0.78, 0.45, 0.2] })
        .part('upper arm', arm(L2, 10, 'arm'), { at: [elbow[0], 11, elbow[2]], rotate: ['y', -reach], material: 'aluminium', color: [0.78, 0.45, 0.2] })
        .part('shade', shade, { at: tip, material: 'PETG', color: [0.9, 0.88, 0.82] });

    a.hinge(['post', { origin: [0, 0, pivot], axis: 'y' }], ['lower arm', 'y'])
        .hinge(['lower arm', { origin: [L1, 0, 0], axis: 'y' }], ['upper arm', 'y'])
        .hinge(['upper arm', { origin: [L2, 0, 0], axis: 'y' }], ['shade', 'y']);
    a.turning('shoulder', 'lower arm', 'y', { min: -15, max: 30 })
        .turning('elbow', 'upper arm', 'y', { from: 'lower arm', min: -30, max: 5 })
        .turning('tilt', 'shade', 'y', { from: 'upper arm', min: -20, max: 20 });

    a.bolt('post screws', { size: 'M5', on: ['post', { origin: [0, 11, 8], normal: '+z' }], at: [[-13, -9], [13, -9], [13, 9], [-13, 9]], into: 'base' })
        .bolt('shoulder bolt', { size: 'M6', on: ['post', { origin: [0, -16, pivot], normal: '-y' }], through: ['post', 'lower arm'], into: 'lock nut', hold: false })
        .bolt('elbow bolt', { size: 'M6', on: ['upper arm', { origin: [0, 5, 0], normal: '+y' }], through: ['upper arm', 'lower arm'], into: 'lock nut', hold: false })
        .bolt('tilt bolt', { size: 'M6', on: ['upper arm', { origin: [L2, 5, 0], normal: '+y' }], through: ['upper arm', 'shade'], into: 'lock nut', hold: false });
    return a;
}

/**
 * A small vice for a drill press: the jaw slides on two pins, and a spindle in the end of the body
 * pushes and pulls it by a keeper in a groove. All is drawn where it stands, 35 mm open.
 */
export function vice() {
    const { cad } = bro, a = assembly('bench vice'), z = 32;
    let body = cad.box(160, 60, 12, { at: [80, 0, 0], name: 'bed' }).add(cad.box(25, 60, 57, { at: [12.5, 0, 0], name: 'fixed' }), cad.box(20, 60, 50, { at: [150, 0, 0], name: 'end' }));
    body = body.hole({ on: { origin: [160, 0, z], normal: '+x' }, thread: 'M12', depth: 21, flat: true, name: 'nut' });
    for (const y of [-20, 20]) body = body.subtract(cad.cylinder(5, 151, { at: [10, y, z], axis: 'x', name: 'seat' }));
    let jaw = cad.box(25, 60, 45, { at: [82.5, 0, 12], name: 'jaw' }).subtract(cad.cylinder(4.1, 5.2, { at: [90.8, 0, z], axis: 'x', name: 'socket' }));
    for (const y of [-20, 20]) jaw = jaw.subtract(cad.cylinder(5.1, 40, { at: [60, y, z], axis: 'x', name: 'slide' }));
    const plate = cad.box(5, 60, 20, { at: [2.5, 0, 0], name: 'plate' });
    // From the tip: a disc in the jaw, a groove for the keeper, the thread, the head.
    const spindle = cad.cylinder(4, 4, { at: [91, 0, z], axis: 'x', name: 'tip' }).add(cad.cylinder(3, 5.6, { at: [94, 0, z], axis: 'x', name: 'groove' }), cad.cylinder(6, 109, { at: [99.4, 0, z], axis: 'x', name: 'screw' }), cad.cylinder(9, 16, { at: [208, 0, z], axis: 'x', name: 'head' }))
        .thread('screw:side', { size: 'M12', name: 'M12' }).subtract(cad.cylinder(3.1, 30, { at: [216, 0, z - 15], name: 'eye' }));
    const keeper = cad.box(4, 24, 30, { at: [97, 0, 24], name: 'keeper' }).subtract(cad.box(6, 6.3, 10, { at: [97, 0, 22], name: 'slot' }), cad.cylinder(3.15, 6, { at: [94, 0, z], axis: 'x', name: 'slot' }));

    a.part('body', body, { material: 'cast iron', color: [0.3, 0.42, 0.5] })
        .part('jaw', jaw, { material: 'cast iron', color: [0.3, 0.42, 0.5] })
        .part('jaw plate 1', plate, { at: [25, 0, 37], color: [0.75, 0.75, 0.73] })
        .part('jaw plate 2', plate, { at: [70, 0, 37], rotate: ['z', 180], color: [0.75, 0.75, 0.73] });
    for (const [i, y] of [-20, 20].entries()) a.part(`guide ${i + 1}`, pin(10, 150), { at: [10, y, z], rotate: ['y', 90], color: [0.8, 0.8, 0.78] }).lock('body', `guide ${i + 1}`).shares('body', `guide ${i + 1}`);
    a.part('spindle', spindle, { color: [0.6, 0.6, 0.62] }).part('keeper', keeper, { color: [0.75, 0.75, 0.73] }).part('handle', pin(6, 80), { at: [216, 0, z - 40], color: [0.8, 0.8, 0.78] });

    const line = { origin: [95, 0, z], axis: 'x' };
    a.slider(['body', 'x'], ['jaw', 'x']).concentric(['body', line], ['spindle', line]).hinge(['jaw', line], ['spindle', line]).lock('spindle', 'handle').shares('spindle', 'body');
    a.travel('opening', 'jaw', 'x', { min: -35, max: 30 }).turning('spindle', 'spindle', 'x').screw('spindle', 'opening', 1.75);

    a.bolt('fixed plate screws', { size: 'M5', head: 'countersunk', on: ['jaw plate 1', { origin: [5, 0, 10], normal: '+x' }], at: [[-20, 0], [20, 0]], into: 'body' })
        .bolt('jaw plate screws', { size: 'M5', head: 'countersunk', on: ['jaw plate 2', { origin: [5, 0, 10], normal: '+x' }], at: [[-20, 0], [20, 0]], into: 'jaw' })
        .bolt('keeper screws', { size: 'M4', on: ['keeper', { origin: [99, 0, 47], normal: '+x' }], at: [[-7, 0], [7, 0]], into: 'jaw' });
    return a;
}

export const MACHINES = { lamp, vice };
