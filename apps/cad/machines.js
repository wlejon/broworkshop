// machines.js — programs to begin from that make more than one part: they move, and one
// of them says what its arm is to carry.

export const MACHINES = [
    { id: 'press', title: 'Crank press', code: `// A crank drives a ram down a guide. Run it: the torque is what the crank needs.
const crankThrow = 20, rodLength = 80, crankHeight = 150;
const push = 4000;   // N, over the last 8 mm of the way down

// Lengths across the machine are along y; the front is toward you.
let frame = cad.box(140, 110, 20, { at: [0, -10, -20], name: 'table' });
frame = frame.add(cad.box(120, 12, 200, { at: [0, 26, -1], name: 'back' }));
for (const x of [-27.3, 27.3]) frame = frame.add(cad.box(14, 17, 95, { at: [x, 12.5, 10], name: 'guide' }));
frame = frame.subtract(cad.cylinder(10.1, 40, { at: [0, 10, crankHeight], axis: 'y', name: 'bearing' }));

const crank = cad.cylinder(32, 14, { at: [0, 4, 0], axis: 'y', name: 'disc' })
    .add(cad.cylinder(10, 46, { at: [0, 17, 0], axis: 'y', name: 'shaft' }))
    .add(cad.cylinder(8, 17, { at: [0, -12, crankThrow], axis: 'y', name: 'pin' }));

const eyes = cad.circle(8.1).named('big').with(cad.circle(6.1, { at: [0, -rodLength] }).named('small'));
const rod = cad.extrude(cad.slot(rodLength, 14, { angle: 90, at: [0, -rodLength / 2] }).with(eyes), 12, { plane: 'xz', offset: -2, name: 'rod' });

const ram = cad.box(40, 14, 60, { at: [0, 11, -45], name: 'ram' })
    .add(cad.cylinder(6, 17, { at: [0, -12, 0], axis: 'y', name: 'wrist' }));

const m = mechanism.machine('press');
m.part('frame', frame, { color: [0.42, 0.47, 0.52] })
    .part('crank', crank, { at: [0, 0, crankHeight], color: [0.72, 0.42, 0.2] })
    .part('rod', rod, { at: [0, 0, crankHeight + crankThrow], color: [0.75, 0.72, 0.62] })
    .part('ram', ram, { at: [0, 0, crankHeight + crankThrow - rodLength], color: [0.3, 0.5, 0.62] });

m.hinge(['frame', 'bearing:side'], ['crank', 'shaft:side'])
    .hinge(['crank', 'pin:side'], ['rod', 'rod:side:big'])
    .hinge(['rod', 'rod:side:small'], ['ram', 'wrist:side'])
    .slider(['frame', 'z'], ['ram', 'z']);

m.turning('crank', 'crank', 'shaft:side').travel('ram', 'ram', 'z');
m.load('ram', { at: [0, 11, -45], force: ({ value, rate }) => [0, 0, value('ram') < 8 - 2 * crankThrow && rate('ram') < 0 ? push : 0] });
m.drive('crank', 360);

return m;
` },
    { id: 'gearbox', title: 'Two-speed gearbox', code: `// The pair of gears on the input slides along its key: 1 is slow, 2 is even.
const speed = 1;
const torque = 5000;   // N mm, against the output
const { machine, gear, gearPair, shaft, key, bearing } = mechanism;

const size = { module: 2, width: 10, bore: 15, key: true, backlash: 0.2 };
const teeth = speed === 1 ? [20, 40] : [30, 30];
const pair = gearPair(teeth[0], teeth[1], size), apart = pair.center;

let housing = cad.box(160, 100, 76, { at: [35, 0, -20], name: 'case' });
housing = housing.subtract(cad.box(148, 104, 58, { at: [35, -8, -11], name: 'inside' }));
housing = housing.subtract(cad.cylinder(16, 80, { at: [0, 0, -22], name: 'seat1' }), cad.cylinder(16, 80, { at: [apart, 0, -22], name: 'seat2' }));

// Small and large in one, 3 mm between them.
const slider = gear(20, { ...size, hub: { diameter: 28, length: 3 } }).solid.add(gear(30, size).solid.move(0, 0, 13));
const axle = shaft([{ diameter: 14.9, length: 80, key: { length: 41, from: 19.5 } }]), feather = key(14.9, 36), ball = bearing(6002);
const turned = ['z', pair.phase(0)];

const m = machine('gearbox');
m.part('housing', housing, { color: [0.42, 0.47, 0.52] });
for (const [i, x] of [0, apart].entries()) for (const [k, z] of [-20, 47].entries()) m.part('bearing ' + (2 * i + k + 1), ball, { at: [x, 0, z], fixed: true, color: [0.7, 0.7, 0.68], group: 'bearings' });
m.part('input', axle, { at: [0, 0, -22] })
    .part('input key', feather)
    .part('slider', slider, { at: [0, 0, speed === 1 ? 0 : 13], color: [0.72, 0.42, 0.2] })
    .part('output', axle, { at: [apart, 0, -22], rotate: turned })
    .part('output key', feather, { at: [apart, 0, 0], rotate: turned })
    .part('slow wheel', gear(40, size), { at: [apart, 0, 0], rotate: turned, color: [0.3, 0.5, 0.62] })
    .part('even wheel', gear(30, size), { at: [apart, 0, 26], rotate: turned, color: [0.3, 0.5, 0.62] });

m.hinge(['housing', { origin: [0, 0, 0], axis: 'z' }], ['input', 'z']).lock('input', 'input key').lock('input', 'slider');
m.hinge(['housing', { origin: [apart, 0, 0], axis: 'z' }], ['output', 'z']).lock('output', 'output key').lock('output', 'slow wheel').lock('output', 'even wheel');

m.turning('input', 'input', 'z').turning('output', 'output', 'z').gear('input', 'output', teeth);
m.load('output', { torque: [0, 0, torque] });
m.drive('input', 360).lasts(1, 48);

return m;
` },
    { id: 'folding', title: 'Folding bracket', code: `// An arm that folds up to the wall. Out, its heel rests on the plate.
const reach = 146, high = 16, wide = 19.6, thick = 6;
const load = 300;   // N, over the arm

const cheek = cad.path([-1, -12]).line([14, -12]).arc([14, 12], { center: [14, 0] }).line([-1, 12]).close();
let wall = cad.box(thick, 50, 120, { at: [-thick / 2, 0, -100], name: 'plate' });
wall = wall.add(cad.extrude(cheek, { plane: 'xz', from: 10, to: 16, name: 'cheek1' }), cad.extrude(cheek, { plane: 'xz', from: -16, to: -10, name: 'cheek2' }));
wall = wall.subtract(cad.cylinder(4, 40, { at: [14, -20, 0], axis: 'y', name: 'bore' }));
for (const z of [-45, -85]) wall = wall.subtract(cad.cylinder(3.3, 20, { at: [-10, 0, z], axis: 'x', name: 'screw' }));

// Seen from the front, the pin at 0, 0; round behind it above, so that it turns past the plate.
const side = cad.path([-13.9, -high / 2]).line([reach, -high / 2], 'under').line([reach, high / 2], 'tip').line([0, high / 2], 'top')
    .arc([-high / 2, 0], { center: [0, 0] }, 'back').line([-13.9, -3], 'back').close('heel');
const arm = cad.extrude(side.with(cad.circle(4.1).named('eye'), cad.slot(80, 3.5, { at: [75, 0] }).named('window')), wide, { plane: 'xz', both: true, name: 'arm' });

const m = mechanism.machine('folding bracket');
m.part('wall', wall, { color: [0.42, 0.47, 0.52] })
    .part('arm', arm, { at: [14, 0, 0], density: 2700, color: [0.72, 0.42, 0.2] })
    .part('pin', cad.cylinder(4, 36, { at: [0, -18, 0], axis: 'y', name: 'pin' }), { at: [14, 0, 0] });
m.lock('wall', 'pin').hinge(['wall', { origin: [14, 0, 0], axis: 'y' }], ['arm', 'arm:side:eye']);
m.turning('fold', 'arm', 'y', { reverse: true }).drive('fold', 90).lasts(1, 36);

// What "Strength" works out.
m.strain = {
    part: 'arm', material: 'aluminium 6061-T6',
    fix: ['arm:side:eye', { on: 'arm:side:heel', slide: true }],
    loads: [{ on: 'arm:side:top', force: [0, 0, -load] }],
};
return m;
` },
];
