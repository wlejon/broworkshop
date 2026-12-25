// lib/elements/seals.js — lip seals for turning shafts and O-rings, with the grooves they are to have.

import { answer, mm, need, three, turned } from './say.js';

/** Lip seals (DIN 3760): shaft, housing, width. */
export const SEALS = { 8: [22, 7], 10: [22, 7], 12: [25, 7], 15: [30, 7], 17: [35, 7], 20: [35, 7], 25: [40, 7], 30: [47, 7], 35: [52, 7], 40: [55, 7], 45: [62, 8], 50: [68, 8] };
/** What seals are made of: how fast a shaft goes under a lip (m/s), from and to how many degrees C, kg/m3, and what for. */
export const RUBBERS = { NBR: [12, -30, 100, 1300, 'oil and grease'], FKM: [35, -20, 200, 1850, 'hot oil and fuel'], EPDM: [8, -45, 130, 1150, 'water and brake fluid, not oil'], silicone: [15, -55, 200, 1200, 'heat and food, not wear'] };

/**
 * A lip seal for a shaft, on z = 0. `rpm`, `heat` (degrees C of the oil) and `pressure` (bar) are looked at.
 * { outside, width, housing: 'H8', shaft: 'h11', ... }, and what its text says of the surfaces.
 */
export function lipSeal(shaft, { rpm = 0, heat = 60, pressure = 0, rubber = 'NBR' } = {}) {
    const [outside, width] = need(SEALS, shaft, 'lipSeal'), [fast, cold, hot, , use] = need(RUBBERS, rubber, 'lipSeal'), speed = Math.PI * shaft * rpm / 60000, r = shaft / 2, R = outside / 2, faults = [];
    // A lip is some 20 to 40 degrees hotter than the oil.
    if (speed > fast) faults.push(`its lip runs at ${three(speed)} m/s, and ${rubber} stands ${fast}`);
    if (heat + 2.5 * speed > hot || heat < cold) faults.push(`${rubber} is for ${cold} to ${hot} degrees, and its lip is at some ${Math.round(heat + 2.5 * speed)}`);
    if (pressure > 0.5) faults.push(`${pressure} bar lift its lip: 0.5 at the most, else a vent or a ring made for pressure`);
    let solid = null;
    const make = () => { const t = Math.min(1.5, (R - r) * 0.2), { cad } = bro; return turned(cad.path([r + 2, 0]).line([R, 0], 'back').line([R, width], 'housing').line([R - t, width], 'rim').line([R - t, t], 'inside').line([r + 2, t], 'web').line([r + 1.2, width * 0.55], 'lip').line([r, width * 0.6], 'lip').line([r + 0.6, width * 0.4], 'lip').close(), 'seal'); };
    return Object.assign({ get solid() { return (solid ||= make()); } }, answer({ bore: shaft, outside, width, speed, housing: 'H8', shaft: 'h11' }, [`Lip seal ${shaft}x${outside}x${width} ${rubber}, for ${use}: shaft h11, hard and ground without a lead (Ra 0.2 to 0.8), housing H8; its lip toward the oil.`], faults), { note: `seal ${shaft}x${outside}x${width} DIN 3760 ${rubber}`, options: { density: 1900 }, bought: true, what: 'seal' });
}

/** Cords O-rings are sold in (ISO 3601 and metric). */
export const CORDS = [1, 1.5, 1.78, 2, 2.5, 2.62, 3, 3.53, 4, 5, 5.33, 6.99];
/**
 * An O-ring and its groove: in a piston for a `bore`, in a housing round a `rod`, or in a flat `face` round an
 * opening of that diameter. `moving` pinches it less. `pressure` in bar, `cord` its thickness.
 *
 *   { inside, cord, squeeze (share), stretch (share), fill (share of the groove), groove: { diameter, depth, width, round },
 *     gap (mm, the most between the parts at that pressure) }
 */
export function oring({ bore, rod, face, cord, moving = false, pressure = 10, rubber = 'NBR' }) {
    const size = bore || rod || face, [, , , density] = need(RUBBERS, rubber, 'oring');
    if ([bore, rod, face].filter((v) => v > 0).length !== 1) throw new TypeError('elements.oring: one of bore, rod and face');
    const d = cord || (size < 10 ? 1.5 : size < 20 ? 2 : size < 50 ? 2.62 : size < 120 ? 3.53 : 5.33), squeeze = face ? 0.25 : moving ? 0.13 : 0.2, depth = +(d * (1 - squeeze)).toFixed(2), width = +(d * (face ? 1.35 : 1.4)).toFixed(2), faults = [];
    // In a piston it is stretched a little onto its groove; round a rod it lies against the groove's outside.
    const diameter = +(bore ? bore - 2 * depth : rod ? rod + 2 * depth : face + 1).toFixed(2), inside = +(bore ? diameter / 1.03 : rod ? rod + 2 * depth - 2 * d + 0.01 * rod : diameter).toFixed(1), stretch = bore ? diameter / inside - 1 : 0;
    const fill = Math.PI / 4 * d * d / (depth * width), gap = pressure <= 35 ? 0.2 : pressure <= 70 ? 0.13 : pressure <= 100 ? 0.08 : 0.05;
    if (bore && inside < 3 * d) faults.push(`a cord of ${d} is thick for a bore of ${bore}: a thinner one`);
    if (stretch > 0.05) faults.push(`it is stretched by ${three(stretch * 100)} %, and 5 is the most`);
    if (fill > 0.88) faults.push(`it fills ${three(fill * 100)} % of its groove, and needs room to swell`);
    if (pressure > 100) faults.push(`${pressure} bar press it into the gap: a backup ring of PTFE behind it`);
    let solid = null;
    return Object.assign({ get solid() { return (solid ||= bro.cad.torus((inside + d) / 2, d / 2, { at: [0, 0, d / 2], name: 'oring' })); } }, answer({ inside, cord: d, squeeze, stretch, fill, gap, groove: { diameter, depth, width, round: +(d * 0.1).toFixed(1) } }, [`O-ring ${mm(inside)}x${d} ${rubber}. Its groove is ${mm(width)} wide and ${mm(depth)} deep (${bore ? 'bottom' : rod ? 'bottom, in the housing,' : 'inner side'} ${mm(diameter)} across); no more than ${gap} mm between the parts, edges broken, 15 degrees where it goes in.`], faults), { note: `O-ring ${mm(inside)}x${d} ISO 3601 ${rubber}`, options: { density }, bought: true, what: 'seal' });
}
