// call.js — a wooden spoon tapped twice on the thing that wants somebody, so that one knows from the next room which it is.
//
//   import { call } from '/lib/supper/call.js';
//   call('pot');      // 2 s of mono at 48 kHz, 0.35 at its loudest: low iron for the pot, bright steel for the tin, a board for what lies on one
import { bar, cup, disc, knock, panel } from '/lib/foley/touch.js';
const spoon = bar({ of: 'wood', long: 0.3, wide: 0.03, thick: 0.009 }), wood = panel({ of: 'wood', long: 0.4, wide: 0.28, thick: 0.03, rests: 0.12 }), made = new Map();
const RINGS = { pot: cup({ of: 'iron', wide: 0.26, tall: 0.18, thick: 0.004, full: 0.5 }), pan: cup({ of: 'steel', wide: 0.17, tall: 0.09, thick: 0.002 }), tin: disc({ of: 'steel', wide: 0.34, thick: 0.0012, arch: 2 }), bowl: cup({ of: 'china', wide: 0.24, tall: 0.1, thick: 0.005 }), pears: cup({ of: 'china', wide: 0.27, tall: 0.07, thick: 0.007 }), plates: disc({ of: 'china', wide: 0.27, thick: 0.005 }) };
export function call(thing) {
    const name = RINGS[thing] ? thing : 'board'; if (!made.has(name)) { const one = knock(RINGS[thing] ?? wood, spoon, { speed: 0.5, mass: 0.05, round: 0.006, held: [0.01, 0.1], seconds: 1.4, seed: 4 }), out = new Float32Array(96000); one.forEach((v, i) => { out[i] += v; if (i + 14400 < out.length) out[i + 14400] += v * 0.7; }); let top = 0; for (const v of out) top = Math.max(top, Math.abs(v)); made.set(name, out.map((v) => v * 0.35 / top)); }
    return made.get(name);
}
