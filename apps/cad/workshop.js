// workshop.js — programs to begin from that are made for one way of making: folded from
// sheet, and printed.

export const WORKSHOP = [
    { id: 'tray', title: 'Folded tray', code: `// From one sheet. "Fold" goes from the flat sheet to the part; DXF is what the laser cuts.
const wide = 140, deep = 90, high = 30, lip = 12;

const tray = sheetmetal.sheet({ thickness: 1.5, radius: 1.5, material: 'aluminium 5754', name: 'tray' });
tray.base(cad.rect(wide, deep));

// Heights and widths are over all. The front and back reach over the corners.
tray.flange('front', { height: high, reach: 'lap' }).flange('back', { height: high, reach: 'lap' });
tray.flange('left', { height: high, reach: 'butt' }).flange('right', { height: high, reach: 'butt' });
tray.flange('back:end', { height: lip, inset: 12, name: 'lip' });

// Seen from outside: x from the middle of the bend, y up from the outer face of the base.
tray.cut(cad.slot(30, 5), { on: 'front', at: [0, 17], name: 'window' });
for (const x of [-50, 50]) tray.cut(cad.circle(2.6), { at: [x, 0], name: 'screw' + x });

return tray;
` },
    { id: 'hook', title: 'Printed hook', code: `// To print: "Print" turns it the best way up, lays the beads, and says the time and the plastic.
const wide = 18, thick = 5, high = 60, reach = 42, lip = 18;
const screw = 4.5;

let hook = cad.box(thick, wide, high, { name: 'back' });
hook = hook.add(cad.box(reach, wide, 6, { at: [reach / 2, 0, 0], name: 'arm' }));
hook = hook.add(cad.box(thick, wide, lip, { at: [reach, 0, 0], name: 'lip' }));
hook = hook.fillet({ between: ['back:side:right', 'arm:top'] }, 6);

for (const z of [26, 50]) hook = hook.subtract(cad.cylinder(screw / 2, 20, { at: [-10, 0, z], axis: 'x', name: 'screw' }));

// The load pulls down along z, so the layers are not to lie across it.
return { solid: hook, print: { down: 'best', strong: 'z', plastic: 'PETG', walls: 4, infill: 0.25 } };
` },
];
