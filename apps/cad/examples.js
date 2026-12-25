// examples.js — programs to begin from.

import { MACHINES } from './machines.js';
import { WORKSHOP } from './workshop.js';

const PARTS = [
    { id: 'bracket', title: 'Bracket', code: `// Drag a dimension, or change a number here.
const width = 80, depth = 50, thick = 8;
const boss = 28, bore = 12;

const plate = cad.extrude(cad.rect(width, depth, { radius: 6 }), thick, { name: 'plate' });
const post = cad.cylinder(boss / 2, 30, { name: 'post' });

let part = plate.add(post);
part = part.fillet({ between: ['post:side', 'plate:top'] }, 4);
part = part.hole({ on: 'post:top', diameter: bore, name: 'bore' });

const x = width / 2 - 8, y = depth / 2 - 8;
part = part.hole({ on: 'plate:top', at: [[-x, -y], [x, -y], [x, y], [-x, y]], diameter: 6.6, name: 'mount' });

return part;
` },
    { id: 'enclosure', title: 'Enclosure', code: `// A box to print: hollow, open at the top, with four posts for screws.
const width = 90, depth = 60, height = 28, wall = 2.4;
const post = 7, screw = 2.8;

const outside = cad.extrude(cad.rect(width, depth, { radius: 8 }), height, { name: 'case' });
let part = outside.shell(wall, { open: 'case:top' });

const x = width / 2 - 9, y = depth / 2 - 9;
for (const at of [[-x, -y], [x, -y], [x, y], [-x, y]]) {
    const tube = cad.cylinder(post / 2, height - 6, { at: [at[0], at[1], 1], name: 'post' })
        .subtract(cad.cylinder(screw / 2, height, { at: [at[0], at[1], 6], name: 'screw' }));
    part = part.add(tube);
}

// The way in for a cable.
return part.subtract(cad.box(14, 20, 8, { at: [0, depth / 2, 12], name: 'cable' }));
` },
    { id: 'flange', title: 'Flange', code: `const outside = 110, thick = 12;
const hub = 52, height = 40, bore = 30;
const ring = 84, bolts = 6, bolt = 9;

let part = cad.cylinder(outside / 2, thick, { name: 'disc' });
part = part.add(cad.cylinder(hub / 2, height, { name: 'hub' }));
part = part.fillet({ between: ['hub:side', 'disc:top'] }, 5);
part = part.hole({ on: 'hub:top', diameter: bore, name: 'bore' });

const drill = cad.cylinder(bolt / 2, thick * 3, { at: [ring / 2, 0, -thick], name: 'bolt' });
return part.circularPattern({ count: bolts, cut: drill });
` },
    { id: 'shaft', title: 'Shaft', code: `// Turned: its seats, a chamfer at each end, and a flat for a set screw.
const seat = 20, shoulder = 30, end = 14;

let part = cad.cylinder(shoulder / 2, 24, { name: 'shoulder' });
part = part.add(cad.cylinder(seat / 2, 40, { at: [0, 0, 24], name: 'seat' }));
part = part.add(cad.cylinder(end / 2, 30, { at: [0, 0, -30], name: 'end' }));
part = part.chamfer({ of: 'seat:top' }, 1.5);
part = part.chamfer({ of: 'end:bottom' }, 1);

return part.subtract(cad.box(20, 20, 18, { at: [0, 15.5, -27], name: 'flat' }));
` },
    { id: 'steps', title: 'Steps', code: `// The same as named steps over parameters.
const part = cad.part('lever', { length: 70, wide: 22, thick: 10, eye: 8 });

part.step('body', (p) => cad.extrude(cad.slot(p.length, p.wide / 2), p.thick))
    .step('eyes', (p, s) => s.hole({ on: 'body:top', at: [[-p.length / 2, 0], [p.length / 2, 0]], diameter: p.eye }))
    .step('edges', (p, s) => s.chamfer({ of: 'body:top', closed: false }, 1));

return part;
` },
];
export const EXAMPLES = [...PARTS, ...WORKSHOP, ...MACHINES];
