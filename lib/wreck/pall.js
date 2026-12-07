// lib/wreck/pall.js — the dust pall an impact leaves over a city (pall.bk, a scene volume): the
// surge of dust its blast and its falling buildings raise, rolling out along the ground from the
// strike, past what it wrecked, deepening as it goes and thinning as it spreads and settles,
// over minutes. Seen from inside, a street a couple of kilometres off goes brown and dim, the
// sun a disc through it.
//
// createPall(scene) -> { strike(at, reach), update(age), setGlow(rgb), destroy() }
//   strike   at [x, y, z] the strike, reach how far it wrecked (m)
//   update   its age, s since the strike (the physics' clock: it settles as the rubble falls)
//   setGlow  the fires' light on its underside at night (radiance over pi)

export function createPall(scene) {
    const src = require('fs').readFileSync(bro.resolvePath('/lib/wreck/pall.bk'), 'utf8');
    const node = scene.createVolume({ module: src, file: 'lib/wreck/pall.bk', name: 'impact_pall',
                                      uniforms: { centre: [0, 0, 0, 0], shape: [0, 0, 0, 0], glow: [0, 0, 0, 0], kick: [0, 0, 0, 0] } });
    let at = null, reach = 0, glow = [0, 0, 0], front = 0, top = 0, sigma = 0, sunLeft = 1;
    return {
        node,
        strike(p, r) { at = p.slice(); reach = r; },
        /** The share of the sun's light the pall lets through to `eye` from `toSun` (unit, up):
         *  pall.bk's dust over it to its top, its billows taken at their mean. (A volume casts
         *  no shadow: inside it the city stood in hard sunlight, under a sky of dust.) */
        sunThrough(eye, toSun) {
            if (!at || sigma <= 0) return 1;
            const h = eye[1] - at[1], d = Math.hypot(eye[0] - at[0], eye[2] - at[2]);
            if (d > front || h > top) return 1;
            const ss = (e0, e1, x) => { const t = Math.max(0, Math.min(1, (x - e0) / (e1 - e0))); return t * t * (3 - 2 * t); };
            const dens = (1 - ss(0.75, 1, d / front)) * (1.4 - 0.7 * d / front) * 0.7;
            // (Its dust to its top, as the shader takes it: the low part dense, the roof thinning.)
            const above = Math.max(0, top * 0.7 - Math.max(h, 0));
            return Math.exp(-sigma * dens * above / Math.max(toSun[1], 0.08));
        },
        update(a) {
            if (!at || a < 0) return;
            // The front: out at the blast's wind at first, slowing as a current of dense air does,
            // a few metres a second at the last (its spread, and the breeze). Its top climbing as
            // it mixes the air in.
            front = reach * (0.3 + 2.7 * (1 - Math.exp(-a / 12))) + 4 * a;
            top = 40 + 170 * (1 - Math.exp(-a / 20));
            // Its dust, as much as a 120 m layer over the wrecked holds (extinction 0.5/m: a few
            // metres seen through it), spread over what it covers (a street's length at 45 s,
            // 2 km out), settling out over minutes (and gone at 6).
            sigma = a > 360 ? 0 : 0.5 * (reach * reach * 120) / (front * front * top) * Math.exp(-a / 90) * Math.min(1, (360 - a) / 60);
            node.setShaderUniform('centre', [at[0], at[1], at[2], reach]);
            node.setShaderUniform('shape', [front, top, sigma, a]);
            node.setShaderUniform('glow', [glow[0], glow[1], glow[2], sunLeft]);
            // The skirt the blast's front tears up off the ground (pall.bk), out at 500 m/s to
            // five wrecked reaches, 0.015/m where thickest (200 m seen through it), gone a
            // minute on.
            node.setShaderUniform('kick', [a < 60 ? Math.min(500 * a, 5 * reach) : 0, 0.015, 0, 0]);
        },
        setGlow(rgb) { glow = rgb.slice(); },
        /** The share of the sun the app left on its sun light (sunThrough at the eye): the
         *  scene's sun and sky light carry it, and the pall divides it back out. */
        setSunLeft(s) { sunLeft = s; },
        destroy() { node.destroy?.(); },
    };
}
