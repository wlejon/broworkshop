// night.js — what a lit screen costs eyes that have got used to the dark, said as what they would else have seen.
//
//   import { nightEyes } from '/lib/night.js';
//   const e = nightEyes(canvas, { nits: 12 });        // a screen whose white is 12 cd/m2
//   e.rods      // 0.004: how bright the picture is to the part of the eye that sees in the dark, cd/m2 as that part counts them
//   e.miles     // 9.4: from how far a light is seen just after looking here, that else is seen from 10
//
// At night one sees with the rods. They are hundreds of times more alive to blue-green than to deep red, so red costs least, for as much as can be read; but a screen's red is
// orange to them, some 5 times cheaper than its green and not free. Rods' light is taken from the colour by Larson's fit (Y (1.33 (1 + (Y + Z) / X) - 1.68)). How bright a point must
// be to be seen against a glow is the rule keepers of lighthouses use, 0.242e-6 (1 + sqrt(0.4 L))^2 lux, and how far that is, Allard's law in air one sees 10 miles through. The
// glow is that of the picture just left; the eye gets over so little light within some minutes, and over white paper under a lamp in half an hour, which this does not count.
const line = (v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4), LINE = Float64Array.from({ length: 256 }, (_, i) => line(i / 255));
/** A colour's light, 0 to 1 each: { eye } to the eye by day, { rods } by night, against white 1. */
export function lightOf(r, g, b) { const R = LINE[r], G = LINE[g], B = LINE[b], X = 0.4124 * R + 0.3576 * G + 0.1805 * B, Y = 0.2126 * R + 0.7152 * G + 0.0722 * B, Z = 0.0193 * R + 0.1192 * G + 0.9505 * B; return { eye: Y, rods: X > 0 ? Math.max(0, Y * (1.33 * (1 + (Y + Z) / X) - 1.68)) : 0 }; }
const needs = (glow) => 0.242e-6 * (1 + Math.sqrt(0.4 * glow)) ** 2, lux = (candela, miles, air) => candela * 0.05 ** (miles / air) / (miles * 1852) ** 2;
/** From how many miles a light is seen against a glow (cd/m2), that in the dark is seen from `miles`. */
export function seenFrom(miles, glow, { air = 10 } = {}) { const candela = needs(0) / lux(1, miles, air); let a = 0.001, b = miles; for (let i = 0; i < 50; i++) { const m = (a + b) / 2; if (lux(candela, m, air) > needs(glow)) a = m; else b = m; } return b; }
export function nightEyes(canvas, { nits = 100, miles = 10, air = 10 } = {}) {
    const d = canvas.getContext('2d').getImageData(0, 0, canvas.width, canvas.height).data; let eye = 0, rods = 0, top = 0; for (let i = 0; i < d.length; i += 4) { const l = lightOf(d[i], d[i + 1], d[i + 2]); eye += l.eye; rods += l.rods; if (l.eye > top) top = l.eye; }
    const n = d.length / 4 / nits; return { eye: eye / n, rods: rods / n, top: top * nits, miles: seenFrom(miles, rods / n, { air }) };
}
