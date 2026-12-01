// Every piece of lib/mech/pieces.js at its defaults, in a grid under a studio
// light, shot to tests/out/shots/lib-tests-pieces.png. Not a test: a picture
// to judge the pieces by.
//
//   bro-headless --width 1600 --height 900 lib-tests lib/mech/tests/look_pieces.js [-- --only hinge,ball]

import { frames, shot } from "/lib/kit/test.js";
import { skyEnvironment } from "/lib/kit/sky.js";
import { PIECE_LIST, buildPiece } from "/lib/mech/pieces.js";
import { resolvePalette } from "/lib/mech/materials.js";

const fs = require('fs');
const MECH_BK = fs.readFileSync(bro.resolvePath('/lib/mech/shaders/mech.bk'), 'utf8');

const argv = bro.app.argv;
const arg = (f, d) => argv.includes(f) ? argv[argv.indexOf(f) + 1] : d;
const only = arg('--only', null);
const livery = arg('--livery', 'vanguard');
const list = only ? PIECE_LIST.filter((d) => only.split(',').includes(d.type)) : PIECE_LIST;

const canvas = document.createElement('canvas');
canvas.style.cssText = 'position:fixed;inset:0;width:100%;height:100%';
document.body.appendChild(canvas);
const scene = canvas.getContext('scene');
skyEnvironment(scene, { hdri: 'kloppenheim_06_puresky', intensity: 0.8, rotation: 2.1 });
scene.setEnvironment({ background: false });
scene.setAmbient([0.07, 0.08, 0.1]);
scene.setToneMap({ mode: 'aces' });
scene.setExposure({ mode: 'fixed', ev: 0.25 });
if (scene.setSSAO) scene.setSSAO({ enabled: true, radius: 0.5, intensity: 0.9, bias: 0.02 });
scene.createLight({ type: 'directional', direction: [-0.48, -0.82, -0.44], color: [1, 0.96, 0.9], intensity: 3.1, castsShadow: true });
scene.createLight({ type: 'directional', direction: [0.72, -0.35, 0.56], color: [0.52, 0.72, 1], intensity: 1.2 });
document.getElementById('out').hidden = true;
scene.createMesh({ mesh: Mesh.plane(400, 400, 2, 2), color: [0.32, 0.33, 0.35], roughness: 0.8, receivesShadow: true, castsShadow: false });

const pal = resolvePalette({ preset: livery });
// Six to a shot, in a row, each in a 2.6 m cell.
const per = 6, cell = 2.6;
const node = (geo, name, pos) => {
    const mesh = geo.finish({ ao: 18 });
    const n = scene.createMesh({ mesh, color: [1, 1, 1], vertexColorTint: true, castsShadow: true, receivesShadow: true, name, position: pos });
    n.setShader({ module: MECH_BK, file: 'lib/mech/shaders/mech.bk', uniforms: { detail: 1, selected: 0, ghost: 0, clash: 0, heat: 0, time: 0 } });
    return n;
};
list.forEach((def, k) => {
    const b = buildPiece(def.type, {}, { palette: pal, matGrade: def.defaultMat });
    const x = (k % per - (per - 1) / 2) * cell, z = -Math.floor(k / per) * 40;
    // Feet point +Y at the ground: shown sole down.
    const flip = b.role === 'foot';
    const lift = flip ? b.bounds.max[1] : 0;
    const n = node(b.geo, def.type, [x, lift, z]);
    if (flip) n.rotation = [1, 0, 0, 0];
    if (b.geoOut) {
        const o = node(b.geoOut, def.type + '_out', [0, 0, 0]);
        o.position = b.joint.pivot;
        // Seen at its rest pose, half a turn of its range shown on hinges.
        n.add(o);
    }
    console.log(`${def.type}: ${b.stats.massKg} kg, ${b.stats.cost} cr, draw ${b.stats.drawMW.toFixed(2)} MW, `
        + `power ${b.stats.powerMW} MW, armor ${b.stats.armor.toFixed(0)}, tris ${(b.geo.i.length / 3) | 0}`);
});
const name = only ? 'pieces-' + only.replace(/,/g, '_') : 'pieces';
for (let r = 0; r * per < list.length; r++) {
    const z = -r * 40;
    scene.setCamera({ eye: [2.5, 4.2, z + 9.5], target: [0, 0.5, z], fov: 42 });
    frames(20);
    shot(`${name}-${r}`);
}
