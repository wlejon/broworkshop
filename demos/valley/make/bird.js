// bird.js — a bird from its proportions, put together of the kit's own pieces
// (kit.js): a feathered body with its head, beak and fanned tail, wings of
// feathers laid one over another in two joints, wings folded along its sides
// for when it stands, and legs. Each is a part; how they go as it flies, stands
// and walks is winging()'s, at the pace of the one who draws it.
const GROUPS = { wings: ['wide', 'fingers'], tail: ['long', 'wide', 'fork', 'up'], neck: ['long'], beak: ['long', 'thick', 'hook', 'flat'], colors: ['back', 'belly', 'head', 'neck', 'face', 'wings', 'tips', 'tail', 'beak', 'legs', 'eyes', 'comb'] };
const KNOWN = ['span', 'long', 'stout', 'legs', 'stands', 'head', 'owlish', 'crest', 'comb', 'tint', ...Object.keys(GROUPS)];

/** Radians its head is turned down as it pecks. */
const BOWS = 1.25;

/** What was asked for, whole and checked. */
function wanted(o, want, say) {
    if (!o || typeof o !== 'object' || Array.isArray(o)) throw new TypeError(`bird: give its proportions in an object, not ${say(o)}`);
    for (const k of Object.keys(o)) if (!KNOWN.includes(k)) throw new TypeError(`bird has no option ${k}; it has ${KNOWN.join(', ')}`);
    for (const [g, known] of Object.entries(GROUPS)) {
        const v = o[g] ?? {};
        if (typeof v !== 'object' || Array.isArray(v)) throw new TypeError(`bird's ${g} must be { ${known.join(', ')} }, not ${say(v)}`);
        for (const k of Object.keys(v)) if (!known.includes(k)) throw new TypeError(`bird's ${g} has no ${k}; it has ${known.join(', ')}`);
    }
    if (o.span === undefined) throw new TypeError("bird: say its span, how wide it is from wing tip to wing tip, m: { span: 0.9 }");
    const n = (v, or, what, least, most) => want.number(v ?? or, `bird's ${what}`, least, most), span = n(o.span, 0, 'span', 0.12, 12), tint = o.tint ?? [0.3, 0.26, 0.22], c = o.colors ?? {};
    const darker = (t, by) => t.map((v) => v * by);
    want.color(tint, "bird's tint");
    for (const [k, v] of Object.entries(c)) want.color(v, `bird's ${k}`);
    if (o.owlish !== undefined && typeof o.owlish !== 'boolean') throw new TypeError(`bird's owlish is true or false, not ${say(o.owlish)}`);
    const wings = c.wings ?? tint;
    return {
        span, long: n(o.long, 0.5 * span, 'long', 0.2 * span, 2 * span), stout: n(o.stout, 1, 'stout', 0.5, 2.5), legs: n(o.legs, 0.22, 'legs', 0.05, 2), crest: n(o.crest, 0, 'crest', 0, 1),
        stands: n(o.stands, 0.42, 'stands', 0, 1.3), head: n(o.head, 1, 'head', 0.5, 2.5), owlish: o.owlish ?? false, comb: n(o.comb, 0, 'comb', 0, 1.5),
        wide: n(o.wings?.wide, 0.36, "wings' wide", 0.12, 0.8), fingers: n(o.wings?.fingers, 0.5, "wings' fingers", 0, 1),
        tail: { long: n(o.tail?.long, 0.32, "tail's long", 0.05, 2), wide: n(o.tail?.wide, 0.5, "tail's wide", 0, 1), fork: n(o.tail?.fork, 0, "tail's fork", 0, 1), up: n(o.tail?.up, 0, "tail's up", -0.5, 1.5) },
        neck: n(o.neck?.long, 0.12, "neck's long", 0, 1.5), beak: { long: n(o.beak?.long, 0.12, "beak's long", 0.02, 1), thick: n(o.beak?.thick, 1, "beak's thick", 0.3, 4), hook: n(o.beak?.hook, 0, "beak's hook", 0, 1), flat: n(o.beak?.flat, 0, "beak's flat", 0, 1) },
        colors: { back: tint, belly: tint, head: c.back ?? tint, neck: null, comb: [0.62, 0.03, 0.03], face: null, wings, tips: darker(wings, 0.55), tail: c.back ?? tint, beak: [0.25, 0.22, 0.18], legs: [0.35, 0.28, 0.2], eyes: [0.05, 0.04, 0.03], ...c },
    };
}

/** A feather of `k`, lying flat, from (x, y, z) `long` back and `out` radians away from straight back toward +x; or its end `up` radians. */
const feather = (k, [x, y, z], l, wide, out, tint, thin, up = 0) => {
    const w = wide / 2;
    k.plate([[0.3 * w, 0], [0.85 * w, 0.2 * l], [w, 0.6 * l], [0.72 * w, 0.86 * l], [0.1 * w, l], [-0.6 * w, 0.88 * l], [-w, 0.6 * l], [-0.85 * w, 0.2 * l], [-0.3 * w, 0]], { at: [x, y, z], tilt: up - Math.PI / 2, yaw: -out, thick: thin, of: 'feather', tint });
};

/**
 * The parts 'left wing', 'left tip' and the right ones: feathered wings held out from `shoulder`, the right
 * one's [x, y, z], in two joints `arm` and `hand` m long, `chord` m deep. Colours: wings and tips.
 */
export function spreadWings(kit, { shoulder, arm, hand, chord, thin, r, fingers, colors: C }) {
    const pale = C.wings.map((v) => Math.min(1, 1.12 * v));
    // Its wings spread: the arm with its coverts and flight feathers, and the hand with the long ones.
    for (const s of [-1, 1]) {
        const side = s < 0 ? 'left' : 'right', out = (k, p, long, wide, way, tint) => feather(k, [p[0] * s, p[1], p[2]], long, wide, way * s, tint, thin), N = 7;
        kit.part(`${side} wing`, { at: [s * shoulder[0], shoulder[1], shoulder[2]] }, (k) => {
            for (let i = 0; i < N; i++) out(k, [arm * (i + 0.4) / N, -thin * (0.4 + 0.25 * i), -0.18 * chord], 0.78 * chord * (1 - 0.05 * Math.abs(i - 3)), 1.5 * arm / N, 0.1 * i / N, C.wings);
            for (let i = 0; i < N - 1; i++) out(k, [arm * (i + 0.5) / (N - 1), thin * (1 + 0.2 * i), 0.02 * chord], 0.46 * chord, 1.5 * arm / (N - 1), 0.12, pale);
            k.tube([[-0.5 * shoulder[0] * s, -0.1 * r, 0], [0.4 * arm * s, 0, 0.06 * chord], [arm * s, 0, 0.08 * chord]], [0.34 * r, Math.max(thin, 0.07 * chord), Math.max(thin, 0.05 * chord)], { of: 'feather', tint: C.wings });
        });
        kit.part(`${side} tip`, { at: [s * (shoulder[0] + arm), shoulder[1], shoulder[2]] }, (k) => {
            const n = 9;
            for (let i = 0; i < n; i++) {
                const u = i / (n - 1), from = 0.46 * hand * u, way = 0.15 + 1.2 * u ** 0.85, long = (0.8 + 0.05 * u) * chord * (1 - u) + (0.58 * hand) * u;
                out(k, [from, -thin * (2 + 0.3 * i), 0.02 * chord - 0.14 * chord * (1 - u)], long, (1.5 - 0.75 * fingers * u) * 0.6 * hand / n + 0.05 * chord, way, i < 2 ? C.wings : i < 4 ? C.tips.map((v, q) => 0.5 * (v + C.wings[q])) : C.tips);
            }
            for (let i = 0; i < 5; i++) out(k, [0.42 * hand * (i + 0.2) / 5, thin * (1 + 0.2 * i), 0.04 * chord], 0.42 * chord * (1 - 0.08 * i), 0.14 * hand, 0.25 + 0.17 * i, pale);
            k.tube([[0, 0, 0.08 * chord], [0.3 * hand * s, 0, 0.06 * chord], [0.52 * hand * s, 0, 0]], [Math.max(thin, 0.05 * chord), Math.max(thin, 0.04 * chord), thin], { of: 'feather', tint: C.wings });
        });
    }
}

/** The part 'folded': feathered wings along the sides of a body `trunk` m long and `r` m about, `high` m up; `far`: how far back they reach, 1 a long-winged one's. */
export function foldedWings(kit, { high, trunk, r, thin, hair, far = 1, colors: C }) {
    const pale = C.wings.map((v) => Math.min(1, 1.12 * v));
    kit.part('folded', { at: [0, high, 0] }, (k) => {
        for (const s of [-1, 1]) {
            k.flesh([[[0.66 * r * s, 0.3 * r, 0.28 * trunk, 0.3 * r], [0.78 * r * s, 0.2 * r, 0.05 * trunk, 0.36 * r], [0.6 * r * s, 0.24 * r, -0.26 * trunk, 0.24 * r]]], { hair: 0.4 * hair, tint: C.wings, fine: 45 });
            /** A feather laid against its side: from `y` and `z` back, `down` radians, drawing in toward the tail. */
            const laid = (x, y, z, l, wide, down, tint, into = 0.05) => { const w = wide / 2; k.plate([[0.3 * w, 0], [w, 0.3 * l], [0.9 * w, 0.75 * l], [0.1 * w, l], [-0.7 * w, 0.85 * l], [-w, 0.5 * l], [-0.5 * w, 0]], { at: [x * s, y, z], yaw: s * (Math.PI / 2 + into), roll: -s * (Math.PI / 2 + down), thick: thin, of: 'feather', tint }); };
            for (let i = 0; i < 4; i++) laid(1.14 * r - 0.02 * r * i, (0.02 + 0.13 * i) * r, (-0.1 - 0.05 * i) * trunk, (0.56 + 0.06 * i) * far * trunk, 0.34 * r, 0.05 - 0.03 * i, C.tips, 0.18);
            for (let i = 0; i < 5; i++) laid((1.18 + 0.06 * Math.min(2, i)) * r, (0.52 - 0.17 * i) * r, (0.13 + 0.012 * i) * trunk, 0.34 * trunk, 0.34 * r, 0.1, C.wings);
            for (let i = 0; i < 4; i++) laid((1.22 + 0.06 * Math.min(2, i)) * r, (0.46 - 0.17 * i) * r, (0.25 + 0.012 * i) * trunk, 0.22 * trunk, 0.3 * r, 0.12, pale);
        }
    });
}

/**
 * Make the bird `o` with `kit`. It stands on its own place and looks along +z.
 * Returns what winging() goes by: { span, high: of its body over its feet,
 * arm, shoulder: [x, y, z] of the right one }, all m.
 */
export function bird(kit, o, want, say) {
    const b = wanted(o, want, say), { span, colors: C } = b, trunk = b.long / (1 + b.tail.long + b.neck + b.beak.long) * 1.35, r = 0.155 * trunk * b.stout, low = trunk * (0.42 * Math.sin(b.stands) + b.tail.long * Math.sin(Math.max(0, b.stands - b.tail.up))), high = Math.max(b.legs * trunk + 0.85 * r, 0.92 * low), half = span / 2 - 0.6 * r, arm = 0.44 * half, hand = half - arm, chord = b.wide * half;
    const thin = Math.max(0.0022, 0.004 * span), hair = Math.min(0.02, Math.max(0.004, 0.018 * trunk)), shoulder = [0.6 * r, high + 0.4 * r, 0.2 * trunk];

    // Its body, measured from its middle.
    const tip = b.neck * trunk, skull = 0.54 * r * (1 + 0.15 / b.stout) * b.head, bill = b.beak.long * trunk, thick = 0.36 * Math.min(skull, 0.6 * r) * b.beak.thick, base = 0.56 * r, nape = [0, 0.3 * r, 0.42 * trunk];
    kit.part('body', { at: [0, high, 0] }, (k) => {
        k.flesh([[[0, 0.12 * r, -0.5 * trunk, 0.3 * r], [0, 0, -0.22 * trunk, 0.8 * r], [0, -0.04 * r, 0.06 * trunk, r], [0, 0.08 * r, 0.3 * trunk, 0.8 * r], [...nape, base]]], {
            hair, tint: C.back, melt: 0.35 * r, fine: 60,
            marks: [
                { on: [[0, -0.85 * r, -0.4 * trunk, 0.62 * r], [0, -1.0 * r, 0.06 * trunk, 0.95 * r], [0, -0.75 * r, 0.36 * trunk, 0.72 * r]], tint: C.belly },
                ...(C.neck ? [{ on: [[...nape, 1.5 * base]], tint: C.neck }] : []),
            ],
        });
        const n = 7, fan = 0.12 + 0.55 * b.tail.wide, long = b.tail.long * trunk;
        for (let i = 0; i < n; i++) { const u = i / (n - 1) * 2 - 1; feather(k, [0.14 * r * u, 0.16 * r + thin * (1 - Math.abs(u)) * 3, -0.42 * trunk], (long + 0.12 * trunk) * (1 - (b.tail.fork ? 0.5 * b.tail.fork * (1 - Math.abs(u)) : 0.12 * u * u)), 0.3 * long * (0.5 + 0.5 * b.tail.wide) + 0.1 * r, fan * u, C.tail, thin, b.tail.up * (1 - 0.15 * u * u)); }
    });

    // Its head, that goes by itself so that it is held level however its body is: measured from where its neck begins. One
    // with a long neck has another, held out before it, to fly with.
    const headed = (name, line, out) => kit.part(name, { at: [0, high + nape[1], nape[2]] }, (k) => {
        const [cx, cy, cz] = line.at(-1), thin = Math.min(0.52 * r, 0.75 * skull), neck = line.map(([x, y, z], i) => { const t = i / (line.length - 1); return [x, y, z, t === 1 ? thin : base * (1 - t) ** 1.5 + (tip > 0.4 * trunk ? 0.62 : 1) * thin * (1 - (1 - t) ** 1.5)]; }), at = (x, y, z) => [x * skull, cy + y * skull, cz + z * skull];
        k.flesh([
            neck,
            [[cx, cy, cz, skull], [...at(0, -0.12, b.owlish ? 0.2 : 0.5), (b.owlish ? 0.86 : 0.62) * skull]],
            ...(b.crest ? [[[...at(0, 0.7, 0), 0.35 * skull], [...at(0, 0.9 + b.crest, -0.6 - b.crest), 0.12 * skull]]] : []),
            ...(b.owlish ? [-1, 1].map((s) => [[...at(0.45 * s, 0.75, 0.25), 0.3 * skull], [...at(0.72 * s, 1.35, 0.1), 0.08 * skull]]) : []),
        ], {
            hair, tint: C.neck ?? C.back, melt: 0.35 * Math.min(r, skull), fine: 60,
            marks: [
                { on: [[0, -0.75 * r, 0.05 * trunk, 0.72 * r]], tint: C.belly },
                { on: [[cx, cy, cz, 1.35 * skull]], tint: C.head },
                ...(C.face ? (b.owlish ? [-1, 1].map((s) => ({ on: [[...at(0.4 * s, 0.05, 0.95), 0.5 * skull]], tint: C.face })) : [{ on: [[...at(0, -0.2, 0.85), 0.75 * skull]], tint: C.face }]) : []),
            ],
        });
        const root = at(0, -0.15, b.owlish ? 0.9 : 0.7), end = root[2] + 0.3 * skull + bill, beak = { of: 'bone', tint: C.beak };
        if (b.beak.flat > 0.3) {
            // (A duck's: broad and flat, broadest near its end.)
            const w = thick * (1 + 0.5 * b.beak.flat), h = thick * (1 - 0.55 * b.beak.flat), long = end - root[2];
            k.loft([[root[2] - 0.2 * long, 1.5 * w, 2.4 * h, root[1]], [root[2] + 0.3 * long, 1.5 * w, 1.5 * h, root[1] - 0.2 * h], [root[2] + 0.75 * long, 1.9 * w, 0.8 * h, root[1] - 0.5 * h], [end, 1.1 * w, 0.4 * h, root[1] - 0.5 * h]], beak);
        } else k.tube([root, [0, root[1] - 0.25 * b.beak.hook * thick, (root[2] + end) / 2 + 0.1 * bill], [0, root[1] - (0.12 + 0.8 * b.beak.hook) * thick * 1.6, end - 0.22 * b.beak.hook * bill]], [thick, 0.72 * thick, 0.12 * thick].map((v) => Math.max(0.0006, v)), beak);
        for (const s of [-1, 1]) {
            if (!b.owlish) { k.ball(0.2 * skull, { at: [(0.78 * skull + 0.5 * hair) * s, cy + 0.16 * skull, cz + 0.5 * skull + 0.3 * hair], of: 'glass', tint: C.eyes }); continue; }
            // (An owl looks before it.)
            const [x, y, z] = at(0.4 * s, 0.12, 0.93), d = 0.27 * skull;
            k.ball(d, { at: [x, y, z + 0.4 * hair], of: 'glass', tint: C.eyes });
            k.ball(0.58 * d, { at: [x * 1.02, y, z + 0.4 * hair + 0.56 * d], of: 'glass', tint: [0.01, 0.01, 0.01] });
        }
        if (b.comb) {
            const c = 0.75 * b.comb * Math.min(skull, 0.6 * r), red = { of: 'hide', tint: C.comb };
            k.plate([[-0.9, -0.35], [-1.0, 0.35], [-0.72, 0.3], [-0.6, 0.85], [-0.28, 0.5], [0, 1.1], [0.25, 0.5], [0.55, 0.85], [0.65, 0.2], [0.95, 0.2], [0.85, -0.35]].map(([z, y]) => [z * c, y * c]), { at: [0, cy + skull + 0.3 * hair, cz + 0.2 * skull], yaw: -Math.PI / 2, thick: 0.2 * c, ...red });
            for (const s of [-1, 1]) k.tube([[0.14 * c * s, root[1] - 0.5 * thick, root[2] + 0.1 * skull], [0.18 * c * s, root[1] - 0.5 * thick - 0.8 * c, root[2] + 0.06 * skull]], [0.12 * c, 0.26 * c], red);
        }
    });
    const long = b.neck > 0.4, over = 0.55 * skull + 0.2 * r;
    headed('head', long ? [[0, 0, 0], [0, 0.28 * tip, 0.2 * tip], [0, 0.62 * tip, 0.06 * tip], [0, 0.95 * tip, 0.0], [0, 1.08 * tip + over, 0.12 * tip + 0.3 * skull]] : [[0, 0, 0], [0, over + 0.8 * tip, 0.3 * r + 0.35 * tip]]);
    if (long) headed('reach', [[0, 0, 0], [0, 0.04 * tip, 0.5 * tip], [0, 0.1 * tip, 1.05 * tip + 0.5 * skull]]);

    spreadWings(kit, { span, shoulder, arm, hand, chord, thin, r, fingers: b.fingers, colors: C });
    foldedWings(kit, { high, trunk, r, thin, hair, far: Math.max(0.5, Math.min(1, span / (2.1 * b.long) - 0.2)), colors: C });
    // How far it bows: till its beak is at the ground.
    const [, cy, cz] = long ? [0, 1.08 * tip + over, 0.12 * tip + 0.3 * skull] : [0, over + 0.8 * tip, 0.3 * r + 0.35 * tip], beak = cz + skull + bill, lowest = (t) => high + nape[1] * Math.cos(t) - nape[2] * Math.sin(t) + Math.min(cy * Math.cos(BOWS) - beak * Math.sin(BOWS), cy * Math.cos(BOWS) - cz * Math.sin(BOWS) - skull);
    let bows = -b.stands;
    while (bows < 0.75 && lowest(bows + 0.02) > 0) bows += 0.02;
    // Its legs.
    const leg = high - 0.5 * r, rod = Math.max(0.0016, 0.07 * r);
    for (const s of [-1, 1]) kit.part(s < 0 ? 'left leg' : 'right leg', { at: [0.36 * r * s, leg, 0] }, (k) => {
        const toe = 0.42 * r + 0.1 * leg;
        k.tube([[0, 0, 0], [0, -0.45 * leg, -0.12 * leg], [0, -leg + rod, 0]], [2.2 * rod, rod, rod], { of: 'hide', tint: C.legs });
        for (const t of [-0.5, 0, 0.5, Math.PI]) k.tube([[0, -leg + rod, 0], [toe * Math.sin(t), -leg + rod, toe * Math.cos(t) * (t > 1 ? 0.6 : 1)]], [rod, Math.max(0.0006, 0.5 * rod)], { of: 'hide', tint: C.legs });
    });
    return { span, high, arm, shoulder, stands: b.stands, bows, nape: [nape[1], nape[2]], ...(long ? { reach: true } : {}), eye: high + r + tip };
}

/** What winging() goes by of what flies and is no bird, over its span, how high it is, and its arm: it neither stands upright nor bows. */
export const NO_BIRD = { stands: 0, bows: 0, nape: [0, 0] };

/**
 * How the bird `b` (bird()'s) holds itself, dt s on: `now` is what is kept of
 * it from one time to the next ({} at first), `me` how the world has it:
 * me.air { bank, climb, flap } as world.fly leaves it, or none when it stands.
 * { tilt, roll } of all of it, and `parts`, each { x, y, z, tilt, roll, shown }.
 */
export function winging(b, now, me, dt) {
    const on = (rate) => Math.min(1, dt * rate), { air } = me, flies = !!air;
    now.bank = (now.bank ?? 0) + ((air?.bank ?? 0) - (now.bank ?? 0)) * on(4);
    now.climb = (now.climb ?? 0) + ((air?.climb ?? 0) - (now.climb ?? 0)) * on(3);
    now.flap = (now.flap ?? 0) + ((air?.flap ?? 0) - (now.flap ?? 0)) * on(3);
    now.bow = (now.bow ?? 0) + ((me.head ?? 0) - (now.bow ?? 0)) * on(9);
    // (A small one beats its wings fast, a great one slowly.)
    const beat = now.beat = ((now.beat ?? 0) + dt * 2 * Math.PI * Math.min(9, 3.1 / Math.sqrt(b.span)) * (0.8 + 0.3 * now.flap)) % (2 * Math.PI);
    const wide = 0.06 + 0.62 * now.flap, arm = 0.13 * (1 - 0.6 * now.flap) + wide * Math.sin(beat), hand = arm - 0.05 + 0.75 * wide * Math.sin(beat - 0.9), bob = -0.035 * b.span * now.flap * Math.sin(beat);
    const body = { tilt: flies ? 0 : -b.stands + (b.stands + b.bows) * now.bow, y: flies ? bob : 0 }, parts = { body, folded: { ...body, shown: !flies } };
    // Its head is where its neck begins, and level; nodding as it walks.
    const [up, fore] = b.nape, c = Math.cos(body.tilt), q = Math.sin(body.tilt), walks = !flies && (me.going ?? 0) > 0.05, head = { y: body.y + up * c - fore * q - up, z: up * q + fore * c - fore + (walks ? 0.07 * b.high * Math.sin(2 * (me.stride ?? 0) / Math.max(0.02, 0.55 * b.high)) : 0), tilt: flies ? (b.reach ? 0 : 0.3) : BOWS * now.bow };
    parts.head = { ...head, shown: !(flies && b.reach) };
    if (b.reach) parts.reach = { ...head, shown: flies };
    for (const s of [-1, 1]) {
        const side = s < 0 ? 'left' : 'right', stride = (me.stride ?? 0) / Math.max(0.02, 0.55 * b.high);
        parts[`${side} wing`] = { roll: s * arm, y: bob, shown: flies };
        parts[`${side} tip`] = { roll: s * hand, x: s * b.arm * (Math.cos(arm) - 1), y: bob + b.arm * Math.sin(arm), shown: flies };
        parts[`${side} leg`] = { tilt: (me.going ?? 0) > 0.05 ? 0.6 * Math.sin(stride + (s > 0 ? Math.PI : 0)) : 0, shown: !flies };
    }
    return { tilt: flies ? -0.8 * now.climb : 0, roll: -now.bank, parts };
}
