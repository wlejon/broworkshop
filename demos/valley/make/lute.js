// lute.js — what a figure (figure.js) plays, held before its belly: a lute, a
// fiddle or a drum, its part 'belly', sized to it. me.pose 'play' puts its
// hands where they belong.
const KNOWN = ['kind', 'tint'], KINDS = ['lute', 'fiddle', 'drum'];

/** Give the figure `b` (a recipe's beast) its instrument `o` with `kit`. */
export function lute(kit, o, b, want, say) {
    if (!o || typeof o !== 'object' || Array.isArray(o)) throw new TypeError(`lute: give its options in an object, not ${say(o)}`);
    for (const k of Object.keys(o)) if (!KNOWN.includes(k)) throw new TypeError(`lute has no option ${k}; it has ${KNOWN.join(', ')}`);
    const { kind = 'lute' } = o;
    if (!KINDS.includes(kind)) throw new TypeError(`lute's kind is ${KINDS.join(', ')}, not ${say(kind)}`);
    if (!b?.upright) throw new Error('lute: first kit.figure, who plays it, then kit.lute');
    const tint = o.tint ?? (kind === 'fiddle' ? [0.5, 0.2, 0.08] : kind === 'drum' ? [0.6, 0.16, 0.12] : [0.66, 0.42, 0.2]), m = b.high / 1.75, dark = [0.14, 0.09, 0.06];
    if (o.tint) want.color(o.tint, "lute's tint");
    // (What it plays, for who hears it: sounds/sound.js.)
    b.plays = kind;
    kit.part('belly', {}, (k) => {
        if (kind === 'drum') {
            k.turned([[0, -0.1 * m], [0.15 * m, -0.1 * m], [0.15 * m, 0.1 * m], [0, 0.1 * m]], { at: [0, -0.02 * m, 0.17 * m], of: 'paint', tint });
            k.turned([[0, 0], [0.158 * m, 0], [0.158 * m, 0.02 * m], [0.14 * m, 0.024 * m], [0, 0.024 * m]], { at: [0, 0.075 * m, 0.17 * m], of: 'hide', tint: [0.88, 0.82, 0.68] });
            k.turned([[0.153 * m, 0], [0.16 * m, 0], [0.16 * m, 0.02 * m], [0.153 * m, 0.02 * m]], { at: [0, -0.125 * m, 0.17 * m], of: 'oak', tint: dark });
            return;
        }
        // (Its neck goes up to its left hand: `at` is along it from the middle of its body, across it, and out from its face.)
        const lean = 0.5, c = Math.cos(lean), s = Math.sin(lean), small = kind === 'fiddle' ? 0.75 : 1, at = (l, w, out) => [(-0.05 + l * c - w * s) * m * small, (-0.04 + l * s + w * c) * m * small, (0.1 + out) * m];
        // Its body: round behind, flat before, its outline drawn in at the waist if it is a fiddle.
        const outline = Array.from({ length: 36 }, (_, i) => { const a = i / 36 * 2 * Math.PI, waist = kind === 'fiddle' ? 1 - 0.28 * Math.exp(-((Math.abs(Math.cos(a)) / 0.28) ** 2)) : 1; return [0.19 * Math.cos(a), 0.145 * Math.sin(a) * waist * (kind === 'fiddle' ? 1 : 1 - 0.32 * Math.max(0, Math.cos(a)) ** 1.5)]; });
        const face = (out, by, thick, of, colour) => k.plate(outline.map(([l, w]) => { const [x, y] = at(l * by, w * by, 0); return [x, y]; }), { at: [0, 0, (0.1 + out) * m], thick: thick * m, of, tint: colour });
        face(0.045, 1, 0.012, 'pine', kind === 'fiddle' ? tint : [0.8, 0.6, 0.34]);
        for (const [out, by] of kind === 'fiddle' ? [[0.015, 0.97]] : [[0.02, 0.97], [0, 0.86], [-0.02, 0.68], [-0.035, 0.42]]) face(out, by, kind === 'fiddle' ? 0.05 : 0.04, 'oak', tint);
        if (kind === 'lute') k.ball([0.042 * m, 0.042 * m, 0.004 * m], { at: at(0.05, 0, 0.052), of: 'oak', tint: dark });
        k.beam(at(-0.1, -0.04, 0.056), at(-0.1, 0.04, 0.056), { wide: 0.014 * m, thick: 0.012 * m, of: 'oak', tint: dark });
        // Its neck, its head bent back, its pegs and its strings.
        k.beam(at(0.14, 0, 0.04), at(0.56, 0, 0.04), { wide: 0.04 * m, thick: 0.024 * m, of: 'oak', tint: dark });
        k.beam(at(0.55, 0, 0.04), at(0.68, 0, kind === 'fiddle' ? 0.02 : -0.04), { wide: 0.045 * m, thick: 0.018 * m, of: 'oak', tint });
        for (const l of [0.59, 0.64]) k.beam(at(l, -0.045, 0.01), at(l, 0.045, 0.01), { wide: 0.01 * m, round: true, of: 'bone' });
        for (const w of [-0.012, -0.004, 0.004, 0.012]) k.tube([at(-0.1, w * 1.6, 0.064), at(0.55, w, 0.056)], 0.0012 * m, { of: 'bone' });
    });
}
