// A starter design (designs.js) compiled and drawn at rest under a studio
// light, its telemetry, errors and warnings logged, shot from four sides to
// tests/out/shots/lib-tests-design-<id>-<view>.png. Not a test: pictures to
// judge a design by.
//
//   bro-headless --width 1280 --height 960 lib-tests lib/mech/tests/look_design.js -- --design warden [--livery arctic]

import { frames, shot } from "/lib/kit/test.js";
import { skyEnvironment } from "/lib/kit/sky.js";
import { getDesign, DESIGN_ORDER } from "/lib/mech/designs.js";
import { compileMech } from "/lib/mech/compile.js";
import { createMechVisual } from "/lib/mech/render.js";

const argv = bro.app.argv;
const arg = (f, d) => argv.includes(f) ? argv[argv.indexOf(f) + 1] : d;
const ids = (arg('--design', DESIGN_ORDER.join(','))).split(',');
const views = (arg('--views', 'front,side,back,top')).split(',');

document.getElementById('out').hidden = true;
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
scene.createMesh({ mesh: Mesh.plane(400, 400, 2, 2), color: [0.3, 0.31, 0.33], roughness: 0.85, receivesShadow: true, castsShadow: false });

for (const id of ids) {
    const bp = getDesign(id);
    if (arg('--livery', null)) bp.livery = { preset: arg('--livery') };
    const c = compileMech(bp);
    const t = c.telemetry;
    console.log(`${id}: ${t.archetype}, ${t.massTons.toFixed(1)} t, ${t.cost} cr (${t.costClassLabel}), ${t.instanceCount} pieces, `
        + `${t.height.toFixed(1)} m tall; power ${t.supplyMW} MW supply, move ${t.moveMW.toFixed(1)} combat ${t.combatMW.toFixed(1)} peak ${t.peakMW.toFixed(1)}; `
        + `legs ${t.legCount} load ${(t.legLoad * 100).toFixed(0)}% walk ${t.walkSpeedMs.toFixed(1)} m/s wheels ${t.wheelCount} ${t.wheelSpeedMs.toFixed(1)} m/s; twr ${t.twr.toFixed(2)}; `
        + `support margin ${t.supportMarginM.toFixed(2)} m, righting ${(t.rightingNm / 1000).toFixed(0)} kNm / tipping ${(t.tippingNm / 1000).toFixed(0)} kNm; caps ${t.capabilities.join(',')}`);
    for (const e of c.errors) console.log(`  error: ${e}`);
    for (const w of c.warnings) console.log(`  warning: ${w}`);
    if (argv.includes('--verbose')) {
        for (const j of c.groups.joints) if (j.loadRatio) console.log(`  ${j.key} ${j.label}: load ${(j.loadRatio * 100).toFixed(0)}%`);
        console.log(`  com ${t.com.map((x) => x.toFixed(2))} support ${c.support.map((p) => p.map((x) => x.toFixed(2)).join(',')).join(' | ')}`);
        for (const l of c.legs) console.log(`  leg ${l.foot.key}: contact ${l.contact.map((x) => x.toFixed(2))} hip ${l.hip.map((x) => x.toFixed(2))} ankle ${l.ankle ? l.ankle.key : '-'}`);
    }
    const v = createMechVisual(scene, c);
    const b = c.bounds, cy = (b.min[1] + b.max[1]) / 2, r = c.extent * 1.75 + 2;
    const at = { front: [0.45, 0.25, -1], side: [1, 0.2, 0.05], back: [-0.4, 0.3, 1], top: [0.3, 1.4, -0.6] };
    for (const view of views) {
        const d = at[view], l = Math.hypot(...d);
        scene.setCamera({ eye: [d[0] / l * r, cy + d[1] / l * r, d[2] / l * r], target: [0, cy, 0], fov: 40 });
        frames(12);
        shot(`design-${id}-${view}`);
    }
    v.destroy();
}
