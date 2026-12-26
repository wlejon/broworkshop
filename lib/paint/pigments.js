// Pigments, by what they do to light along the spectrum and what they do in water.
//
// takes: where a full wash takes light up: [centre nm, half width nm, how much], or
//        for an end of the spectrum ['below' | 'above', nm, softness nm, how much]
// throws: how much it scatters: clear pigments hardly any, a gouache a great deal
// covers: the same when it is ground thick, as oil, gouache, pastel or a pencil's lead (body.js)
// rich: how much more it takes up when ground thick, if not RICH (the greys and white: no more)
// weight: how fast it settles; stain: how firmly it holds the paper once down
// grain: how it gathers in the paper's valleys, 0 (a smooth dye) to 1 (a gritty earth)
export const PIGMENTS = {
    lemon:       { takes: [['below', 478, 9, 3.2]], throws: 0.10, covers: 1.2, weight: 0.8, stain: 0.5, grain: 0.05 },
    gamboge:     { takes: [['below', 508, 11, 3.6]], throws: 0.06, covers: 0.9, weight: 0.7, stain: 0.6, grain: 0.05 },
    orange:      { takes: [['below', 556, 8, 3.6]], throws: 0.16, covers: 1.4, weight: 1.1, stain: 0.5, grain: 0.1 },
    ochre:       { takes: [['below', 520, 32, 2.0], [430, 200, 0.18]], throws: 0.22, covers: 1.1, weight: 1.1, stain: 0.4, grain: 0.35 },
    rawSienna:   { takes: [['below', 540, 40, 1.9], [500, 200, 0.16]], throws: 0.08, covers: 0.6, weight: 1.1, stain: 0.3, grain: 0.45 },
    burntSienna: { takes: [['below', 578, 20, 2.7], [560, 160, 0.28]], throws: 0.07, covers: 0.6, weight: 1.2, stain: 0.35, grain: 0.55 },
    umber:       { takes: [['below', 585, 45, 2.7], [600, 220, 0.75]], throws: 0.06, covers: 0.45, weight: 1.2, stain: 0.45, grain: 0.6 },
    vermilion:   { takes: [['below', 588, 9, 3.6]], throws: 0.16, covers: 1.2, weight: 1.1, stain: 0.5, grain: 0.15 },
    rose:        { takes: [[535, 38, 3.0], [500, 30, 1.2], [420, 40, 0.35]], throws: 0.02, covers: 0.2, weight: 0.5, stain: 0.8, grain: 0.02 },
    crimson:     { takes: [[530, 48, 3.9], [470, 60, 2.0], ['below', 440, 20, 1.0]], throws: 0.02, covers: 0.2, weight: 0.6, stain: 0.75, grain: 0.05 },
    ultramarine: { takes: [[604, 50, 3.0], [540, 40, 0.75], ['above', 640, 22, 1.3]], throws: 0.03, covers: 0.35, weight: 1.4, stain: 0.2, grain: 0.8 },
    cobalt:      { takes: [[600, 46, 2.4], [550, 30, 0.3], ['above', 650, 22, 0.7]], throws: 0.07, covers: 0.7, weight: 1.3, stain: 0.2, grain: 0.7 },
    cerulean:    { takes: [[630, 62, 2.0], [440, 26, 0.12]], throws: 0.16, covers: 1.1, weight: 1.6, stain: 0.2, grain: 0.95 },
    phthalo:     { takes: [[640, 74, 4.8], [560, 30, 0.6]], throws: 0.02, covers: 0.15, weight: 0.4, stain: 0.95, grain: 0.0 },
    viridian:    { takes: [[635, 70, 3.0], [420, 42, 1.9]], throws: 0.03, covers: 0.4, weight: 1.2, stain: 0.2, grain: 0.7 },
    sap:         { takes: [[655, 62, 2.6], ['below', 490, 22, 3.0], [560, 200, 0.3]], throws: 0.03, covers: 0.35, weight: 0.8, stain: 0.55, grain: 0.15 },
    violet:      { takes: [[565, 46, 3.6], [500, 40, 1.0]], throws: 0.02, covers: 0.2, weight: 0.6, stain: 0.75, grain: 0.1 },
    indigo:      { takes: [[620, 90, 3.6], [500, 200, 1.5]], throws: 0.03, covers: 0.3, weight: 0.8, stain: 0.7, grain: 0.15 },
    sepia:       { takes: [[520, 260, 3.0], ['below', 500, 60, 1.4]], throws: 0.03, covers: 0.35, weight: 0.8, stain: 0.6, grain: 0.3 },
    white:       { takes: [['below', 410, 8, 0.3]], throws: 7.0, covers: 7.0, rich: 1,weight: 1.0, stain: 0.3, grain: 0.05 },
    black:       { takes: [[550, 400, 4.2]], throws: 0.03, covers: 0.3, rich: 1, weight: 0.7,stain: 0.9, grain: 0.1 },
    graphite:    { takes: [[550, 400, 1.5]], throws: 0.2, covers: 0.7, rich: 1,weight: 1.0, stain: 0.3, grain: 0.5 },
};

// How much of `takes` a unit of paint is: { pigment: 1 } is a dark wash, not a layer from the tube.
const STRENGTH = 0.62;
// A unit of body paint is a film that all but hides what is under it.
const BODY = 4;
// How much more of `takes` there is in body paint than in a wash, beside what it throws back.
const RICH = 3;
const BANDS = 12, FROM = 400, STEP = 27.5;
const nm = (j) => FROM + j * STEP;

/** One pigment's [taken up, thrown back] at each of the twelve bands; `body`: ground thick. */
function bands(p, body = false) {
    const out = new Float32Array(BANDS * 2), most = Math.max(...p.takes.map((t) => t[t.length - 1])), much = STRENGTH * (body ? BODY : 1);
    // Ground thick, a pigment takes its own part of the light far more than it throws any back, and
    // little beside it: a yellow keeps hardly any blue, and a blue leaves the green for a yellow to show.
    const rich = body ? p.rich ?? RICH : 1, broad = body ? 0.85 : 1.25;
    for (let j = 0; j < BANDS; j++) {
        let k = 0;
        for (const t of p.takes) {
            if (t[0] === 'below') k += t[3] / (1 + Math.exp((nm(j) - t[1]) / t[2]));
            else if (t[0] === 'above') k += t[3] / (1 + Math.exp((t[1] - nm(j)) / t[2]));
            else k += t[2] * Math.exp(-0.5 * ((nm(j) - t[0]) / (t[1] * broad)) ** 2);
        }
        // (No pigment is pure: each takes a little everywhere, by how strong it is.)
        k = k * rich + 0.01 + (body ? 0.012 : 0.045) * most;
        out[j * 2] = k * much;
        out[j * 2 + 1] = (body ? p.covers : p.throws) * much;
    }
    return out;
}

/** One pigment's light by name, for mixing by numbers (palette.js). */
export function lightOf(name, body = false) {
    if (!PIGMENTS[name]) throw new TypeError(`no pigment '${name}'; there are ${Object.keys(PIGMENTS).join(', ')}`);
    return bands(PIGMENTS[name], body);
}

/** The eight pigments named, for the kernels: light as a wash, light as body paint, and ways in water. */
export function pigmentTable(names) {
    if (names.length > 8) throw new RangeError(`a wash takes eight pigments at most, not ${names.length}: dry() and load() others`);
    const light = new Float32Array(8 * BANDS * 2), body = new Float32Array(8 * BANDS * 2), ways = { weight: [], stain: [], grain: [], roll: [] };
    for (let i = 0; i < 8; i++) {
        const p = PIGMENTS[names[i]];
        if (names[i] && !p) throw new TypeError(`no pigment '${names[i]}'; there are ${Object.keys(PIGMENTS).join(', ')}`);
        if (p) { light.set(bands(p), i * BANDS * 2); body.set(bands(p, true), i * BANDS * 2); }
        ways.weight.push(p?.weight ?? 0);
        ways.stain.push(p?.stain ?? 0);
        ways.grain.push(p?.grain ?? 0);
        ways.roll.push((p?.grain ?? 0) * (p?.weight ?? 0) * 0.07);
    }
    return { light, body, ways };
}

/** The paper's own colour, on each band: a warm white, a little less in the blue; or `color`, [r, g, b] of linear light, as a sheet dyed in the pulp. */
export function paperBands(warmth = 0.5, color = null) {
    if (color) {
        // As even a spectrum as looks like that: what is over or under grey is shared out by how much each band does for it.
        const eye = eyeTable(), want = color.map((v) => Math.max(0, (v - 0.022) / 0.978)), out = new Float32Array(BANDS).fill(want[0] * 0.3 + want[1] * 0.5 + want[2] * 0.2), much = [0, 1, 2].map((c) => { let s = 0; for (let j = 0; j < BANDS; j++) s += eye[j * 4 + c] ** 2; return s; });
        for (let n = 0; n < 400; n++) for (let c = 0; c < 3; c++) { let s = 0; for (let j = 0; j < BANDS; j++) s += eye[j * 4 + c] * out[j]; const off = (want[c] - s) / much[c]; for (let j = 0; j < BANDS; j++) out[j] = Math.min(0.97, Math.max(0.004, out[j] + eye[j * 4 + c] * off)); }
        return out;
    }
    return Float32Array.from({ length: BANDS }, (_, j) => 0.945 - warmth * 0.075 / (1 + Math.exp((nm(j) - 470) / 28)));
}

// Daylight on each band through the eye's three curves, as linear sRGB (a vec4
// a band), so that a perfect white is 1, 1, 1.
export function eyeTable() {
    const lobe = (x, m, a, b) => Math.exp(-0.5 * ((x - m) / (x < m ? a : b)) ** 2);
    const rows = [];
    for (let j = 0; j < BANDS; j++) {
        const s = [0, 0, 0];
        for (let d = -13; d <= 13; d++) {
            const w = nm(j) + d;
            const light = 1 + 0.12 * Math.exp(-0.5 * ((w - 460) / 40) ** 2) - 0.0009 * (w - 560);   // about D65
            s[0] += light * (1.056 * lobe(w, 599.8, 37.9, 31) + 0.362 * lobe(w, 442, 16, 26.7) - 0.065 * lobe(w, 501.1, 20.4, 26.2));
            s[1] += light * (0.821 * lobe(w, 568.8, 46.9, 40.5) + 0.286 * lobe(w, 530.9, 16.3, 31.1));
            s[2] += light * (1.217 * lobe(w, 437, 11.8, 36) + 0.681 * lobe(w, 459, 26, 13.8));
        }
        const [x, y, z] = s;
        rows.push([3.2406 * x - 1.5372 * y - 0.4986 * z, -0.9689 * x + 1.8758 * y + 0.0415 * z, 0.0557 * x - 0.204 * y + 1.057 * z]);
    }
    const sum = [0, 1, 2].map((c) => rows.reduce((t, r) => t + r[c], 0));
    const out = new Float32Array(BANDS * 4);
    rows.forEach((r, j) => r.forEach((v, c) => { out[j * 4 + c] = v / sum[c]; }));
    return out;
}
