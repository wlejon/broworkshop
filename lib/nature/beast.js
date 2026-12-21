// beast.js — a hooved animal: its flesh (bro.creature.flesh) over its bones,
// ears and eyes, and the engine's creature rig to walk it (docs/creature-api.js):
// every hoof is set down on the land and stays where it is set till its next
// step, the leg over it bent to reach; its neck lets its head down to graze,
// lifts it to look about, and stretches out as it calls. Whoever drives it
// says how fast to go and turn, where to look, how far its head is down.

/**
 * Its frame, standing: +Z its way, +X its left, its hooves on 0 (m). `spine`
 * are bones [name, where it turns, which it hangs from (-1: none)], of which
 * there are pelvis, loin, chest, neck0, neck1, neck2, head, ear+, ear- and
 * tail; `fore` and `hind` a leg's joints on its left, down from the body, the
 * last two its fetlock and its hoof's tip. One with no `fore` goes on two legs
 * (a bird): it walks, jogs and runs a foot after the other, does not rock nose
 * to tail, and of the poses keeps only the bones it has (no ears, say). One
 * with a `mid` pair too (from its loin) goes on six: walking, a ripple up each
 * side; hurrying, alternate tripods. `neck` is how far neck0, 1, 2 and
 * the head are bent (radians) with its head `up` and with its lips in the
 * grass (`down`), and `short` how much shorter it stands than it is built
 * (each joint drawn that share of the way toward the one before); `stride`
 * how long a step it takes for a deer's. `swish`
 * is how far its tail twitches ([x, y, z] radians: a deer's short tail
 * flicks up, a horse's long one swings side to side as it hangs). A long
 * tail of bones tail, tail1, tail2, ... (each hanging from the one before)
 * swings on springs bone by bone: `tail` is { tip: where its end rests,
 * stiffness, damping, gravity } (docs/creature-api.js, CreatureSpring).
 * `run` is how it goes at speed: `back` how far its back bends galloping
 * (3 unless its frame says, some six degrees each way; a deer's 5.5, a cat's 7), `pump` how far
 * (radians) its neck pumps galloping (0.2 unless said; a cat's 0), `tail` how far (radians) each
 * bone of its tail is lifted, from its root, as it runs, and `level`
 * ({ pitch radians, lift m, speed m/s at which it is all of it }) how far one
 * that stands with its back sloped brings it level as it runs. `gaits` are its
 * own walk, trot and gallop by name, put over a deer's in rigOf (a hare's
 * hind feet come down together). `sway` is how far (radians) a lizard's
 * trunk bends side to side in step as it goes; `amble` how much a four-legged
 * one's hips and shoulders roll and swing as it walks (1 a deer's, a cat's
 * loose shoulders more). `step` is { fore, hind }, each
 * put over a deer's leg of that end in rigOf (CreatureLeg: a hare's long hind
 * foot trails from its heel as it lifts, `fold` +, where a deer's hind hoof
 * swings forward).
 */
export function frameOf({ spine, fore, mid, hind, neck, stride = 1, swish = [-0.6, 1.2, 0], tail = {}, run = {}, gaits = {}, sway = 0, step = {}, amble = 1, headSway = 0.1 }) {
    const bones = spine.map((b) => [...b]), of = Object.fromEntries(bones.map(([name], i) => [name, i]));
    // (One with no fore legs stands on two: a bird; one with a middle pair, on six.)
    const side = (s) => [[hind, s], ...(mid ? [[mid, s]] : []), [fore, s]];
    const lines = fore ? [...side(1), ...side(-1)] : [[hind, 1], [hind, -1]];
    const legs = lines.map(([line, side], i) => {
        const at = line.map(([x, y, z]) => [x * side, y, z]), bone = bones.length, isFore = line === fore, isMid = line === mid;
        for (let k = 0; k < 4; k++) bones.push([`leg${i}.${k}`, at[k], k ? bone + k - 1 : of[isFore ? 'chest' : isMid ? 'loin' : 'pelvis']]);
        return { at, bone, fore: isFore, mid: isMid, side };
    });
    for (const [name] of bones.slice(spine.length)) of[name] = bones.findIndex(([n]) => n === name);
    return { bones, legs, neck, stride, swish, tail, run: { back: 3, ...run }, gaits, sway, step, amble, headSway, of, at: bones.map(([, p]) => p) };
}

/**
 * A trunk or a neck as flesh parts swept through its sections, one part from
 * each to the next: a section is { at: [x, y, z] its middle on its axis, or
 * top / bottom (y) and z, hw its half width, widest (0 to 1: how far up from
 * its bottom it is widest; 0.5 an ellipse, lower an egg on end, a barrel's
 * belly), bone }; with top and bottom the axis runs at its widest. `more` is
 * given to every part (its melt, say). Returns the parts.
 */
export function loft(sections, more = {}) {
    const S = sections.map((s) => {
        const widest = s.widest ?? 0.5;
        if (s.at) return { ...s, widest, c: s.at, r: s.r, flat: s.hw / s.r };
        const r = (s.top - s.bottom) / 2;
        return { ...s, widest, c: [s.x ?? 0, s.bottom + widest * (s.top - s.bottom), s.z], r, flat: s.hw / r };
    });
    const parts = [];
    for (let i = 0; i + 1 < S.length; i++) {
        const [p, q] = [S[i], S[i + 1]], w = (p.widest + q.widest) / 2;
        parts.push({ bone: p.bone, a: p.c, b: q.c, ra: p.r, rb: q.r, flat: (p.flat + q.flat) / 2, down: 2 * w, up: 2 * (1 - w), ...more });
    }
    return parts;
}

/**
 * Its mesh and skin, over `parts` (bro.creature.flesh's). `coat(at, normal)`
 * is the colour of a place on it and how hairy it is, 0 to 1. `more(tools)`
 * adds to it: vertex(at, normal, color, hair, bone) gives its number,
 * sheet(rows of them, flip) joins them, ear({ side, way, wide, long, half,
 * cup, point, inner(u), outer }) is a leaf curled along its length on the ear's bone
 * (point 0 rounds its end off, 1 narrows it to a tip),
 * its colours [r, g, b], and ball(at, radii, color, ahead) an eye on the head
 * (`ahead`: looking forward, as an owl's do, not out to its side).
 */
export function skinned(frame, parts, { cell = 0.0125, melt = 0.011, share, coat, more, clay }) {
    // (Its bones' parents, so each limb's skin is held by its own line of bones alone, never by another limb across the gap.)
    const made = bro.creature.flesh(parts, { cell, melt, share, parents: frame.bones?.map(([, , p]) => p) }), n = made.normals, colors = [], uvs = [], { of, at: AT } = frame;
    const p = [...made.positions], indices = [...made.indices], weights = [...made.weights], bones = [...made.bones];
    // Its uv in metres: along it (its hair lies back along u) and up.
    const uv = (at) => uvs.push(at[2] + 0.35 * at[0], at[1]);
    for (let i = 0; i < p.length; i += 3) {
        const at = [p[i], p[i + 1], p[i + 2]], normal = [n[i], n[i + 1], n[i + 2]];
        colors.push(...coat(at, normal));
        uv(at, normal);
    }
    const normals = [...n];
    // (`clay`, a colour: its ears, eyes and horns all of it too, as its coat is drawn plain.)
    const vertex = (at, normal, color, hair, bone) => {
        p.push(...at); normals.push(...normal); colors.push(...(clay ?? color), hair); uv(at, normal);
        bones.push(bone, 0, 0, 0); weights.push(1, 0, 0, 0);
        return p.length / 3 - 1;
    };
    const sheet = (rows, flip) => {
        for (let j = 0; j + 1 < rows.length; j++) for (let i = 0; i + 1 < rows[j].length; i++) {
            const [a, b, c, d] = [rows[j][i], rows[j][i + 1], rows[j + 1][i], rows[j + 1][i + 1]];
            indices.push(...(flip ? [a, c, b, b, c, d] : [a, b, c, b, d, c]));
        }
    };
    const ear = ({ side, way, wide, long, half: most, cup: deep, point = 0, inner: within, outer }) => {
        const bone = side > 0 ? of['ear+'] : of['ear-'], foot = AT[bone];
        const out = [way[1] * wide[2] - way[2] * wide[1], way[2] * wide[0] - way[0] * wide[2], way[0] * wide[1] - way[1] * wide[0]].map((v) => v * side);
        for (const inner of [true, false]) {
            const rows = Array.from({ length: 8 }, (_, j) => {
                // (Widest a third of the way out; with `point`, narrowing to a tip rather than rounding off.)
                const t = j / 7, round = Math.sin(Math.PI * Math.min(1, 0.2 + 0.8 * t)) ** 0.75, sharp = Math.min(1, 1.6 * Math.sin(Math.PI * Math.min(1, 0.2 + 0.8 * t) ** 0.7)) * (1 - t) ** 0.6;
                const half = most * (round + (sharp - round) * point) * (t === 1 ? 0.05 : 1);
                return [-1, -0.5, 0, 0.5, 1].map((u) => {
                    const cup = deep * (u * u - 1) * (1 - 0.5 * t) + (inner ? 0 : -0.003), at = foot.map((v, i) => v + way[i] * long * t + wide[i] * half * u - out[i] * cup);
                    const normal = out.map((v, i) => (inner ? -1 : 1) * (v - wide[i] * u * 0.8)), l = Math.hypot(...normal);
                    // (Its hair short, 0.3 of a coat's: a sheet's shells would stand out past its rim.)
                    return vertex(at, normal.map((v) => v / l), inner ? within(u) : typeof outer === 'function' ? outer(t) : outer, 0.3, bone);
                });
            });
            // (Wound to face as its normals do, `out` for its outer sheet: wound the other way, the inner
            // sheet was the one seen from outside, lit from behind, and every ear was dark.)
            sheet(rows, (side > 0) !== inner);
        }
    };
    // (An eye's hair is -1, wet; its uv is where on it, forward and up from
    // its middle as one looks at it from the side, -1 to 1; one looking
    // `ahead` (an owl's) is looked at from in front, outward and up.)
    const ball = (at, radii, color, ahead = false) => sheet(Array.from({ length: 11 }, (_, j) => Array.from({ length: 17 }, (_, i) => {
        const a = j / 10 * Math.PI, b = i / 16 * 2 * Math.PI, d = [Math.sin(a) * Math.cos(b), Math.cos(a), Math.sin(a) * Math.sin(b)];
        const k = vertex(at.map((v, k) => v + d[k] * radii[k]), d, color, -1, of.head);
        uvs[2 * k] = ahead ? d[0] * Math.sign(at[0] || 1) : d[2]; uvs[2 * k + 1] = d[1];
        return k;
    })), false);
    // Locks of long hair (a mane, a tail's hair): `count` ribbons, both sides drawn, rooted along
    // root(t) for t 0 to 1, each going way(t, r) (r its own 0 to 1) for long(t, r) m, dropping by
    // `droop` of its length toward its tip as it hangs, `half` m wide at its root and narrowing to its
    // tip, on bone(t, at) (each point of it on the bone where it is, a tail's hair on its bones down it).
    // Each has two of its own, r and q, 0 to 1: root(t, q), and its breadth across(t, q), along its root
    // path unless given (a tail's hair, hanging down its dock, given one around it). (Hair 0.3 of a coat's:
    // matt, a little light through it.)
    const locks = ({ count, root, way, long, half, droop = 0, color, bone, across: wide, seed = 7 }) => {
        let s = seed * 9973;
        const rnd = () => (s = (s * 16807) % 2147483647) / 2147483647;
        const unit = (v) => { const l = Math.hypot(...v) || 1; return v.map((x) => x / l); };
        const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
        for (let k = 0; k < count; k++) {
            const t = (k + rnd()) / count, r = rnd(), q = rnd(), from = root(t, q), d = unit(way(t, r, q)), L = long(t, r), w = half * (0.7 + 0.6 * rnd());
            const across = unit(wide ? wide(t, q) : root(Math.min(1, t + 0.01), q).map((v, i) => v - root(Math.max(0, t - 0.01), q)[i]));
            const at = (u) => from.map((v, i) => v + d[i] * L * u - (i === 1 ? droop * L * u * u : 0));
            for (const face of [1, -1]) {
                const rows = Array.from({ length: 6 }, (_, j) => {
                    const u = j / 5, along = unit(at(Math.min(1, u + 0.05)).map((v, i) => v - at(Math.max(0, u - 0.05))[i]));
                    const normal = unit(cross(across, along)).map((v) => v * face), wide = w * (1 - u) ** 0.7 + 0.0008;
                    return [-1, 1].map((e) => vertex(at(u).map((v, i) => v + across[i] * wide * e), normal, color(t, u), 0.3, bone(t, at(u))));
                });
                sheet(rows, face < 0);
            }
        }
    };
    more?.({ vertex, sheet, ear, ball, locks });
    const inverse = new Float32Array(16 * AT.length);
    for (const [i, at] of AT.entries()) { for (const d of [0, 5, 10, 15]) inverse[16 * i + d] = 1; for (const j of [0, 1, 2]) inverse[16 * i + 12 + j] = -at[j]; }
    return {
        mesh: new Mesh({ positions: new Float32Array(p), normals: new Float32Array(normals), colors: new Float32Array(colors), uvs: new Float32Array(uvs), indices: new Uint32Array(indices) }),
        skin: new bro.rigging.SkinData({ boneWeights: new Float32Array(weights), boneIndices: new Uint32Array(bones), inverseBindMatrices: inverse, boneCount: AT.length }),
    };
}

/**
 * Its body as `scene` draws it for every one made from it: skinned() at each
 * of `levels` ([how much coarser its cells, out to how far it draws (m)]),
 * as shared skinned geometry. Give it to the Beast as its body ({ name, ...it }).
 * `opts.hair` is its coat of hair (the creature's `coat`, docs/creature-api.js),
 * drawn near it over what its coat() says is hairy.
 */
export function bodyOf(scene, frame, parts, opts, levels = [[1, 14], [2, 45], [4, Infinity]]) {
    const { cell = 0.0125, melt = 0.011, hair } = opts;
    return {
        // (Lit as flesh: its hook's subsurface says how much, an ear the most.)
        flesh: true,
        ...(hair ? { coat: hair } : {}),
        lods: levels.map(([k, maxDist]) => {
            const { mesh, skin } = skinned(frame, parts, { ...opts, cell: cell * k, melt: melt * Math.sqrt(k) });
            return { geometry: scene.createGeometry(mesh, { skin }), maxDist, vertices: mesh.vertexCount };
        }),
    };
}

/** Radians its gallop's rock lags: its nose lowest as its fores land and highest as its hinds
 * come down after its flight, not while its last fore foot stands, which lifted the shoulder past that leg's reach. */
const ROCK_LATE = 0.37;

/** The walking roll and swing of a four-legged trunk: a pose on the walk's cycle. Leg l is down
 * from its cycle's -phases[l] for `duty` of it; a swing peaks where its angle is π/2. (+z rolls its
 * left side up, +y turns its nose left.) */
function amble(frame, turn) {
    const walk = { duty: 0.66, phases: [0, 0.75, 0.5, 0.25], ...frame.gaits.walk }, d = walk.duty, p = walk.phases, k = frame.amble ?? 1;
    const mid = (l) => Math.PI / 2 - 2 * Math.PI * (d / 2 - p[l]), down = (l) => Math.PI / 2 + 2 * Math.PI * p[l];
    // (Its hips: the left up mid its left hind's stance, the left forward as it sets that foot down.)
    // (Its hips roll some 4.5 degrees each way, as a horse's pelvis is measured to walking: at 2.9 its
    // trunk hung level and square over its legs, a box carried on them to blind readers.)
    const roll = [0.08 * k, 0.055 * k], yaw = [0.055 * k, 0.04 * k];
    const hips = { swing: [0, -yaw[0], roll[0]], phase: [0, down(0), mid(0)] };
    const shoulders = { swing: [0, -yaw[1], roll[1]], phase: [0, down(1), mid(1)] };
    const less = (s, f) => ({ swing: s.swing.map((v) => -f * v), phase: s.phase });
    return { name: 'amble', follow: { gait: 'walk' }, ease: 4, clock: 'cycle', rate: 1, bones: [
        turn('pelvis', [0, 0, 0], hips),
        // (Its chest hangs from its loin, which hangs from its hips: each turn of theirs taken back from it.)
        turn('chest', [0, 0, 0], shoulders), turn('chest', [0, 0, 0], less(hips, 1)),
        // (Its neck and head take back so much of its shoulders' turn, `headSway` 0.1 of it kept: a horse
        // looks steadily ahead. A bear's 1.4: his low head swings with his shoulders and past them.)
        turn('neck0', [0, 0, 0], less(shoulders, (2 / 3) * (1 - (frame.headSway ?? 0.1)))), turn('head', [0, 0, 0], less(shoulders, (1 / 3) * (1 - (frame.headSway ?? 0.1)))),
    ] };
}

/** What the creature rig is told of a beast of this frame (docs/creature-api.js, CreatureOptions). */
export function rigOf(frame) {
    const { bones, legs, neck: { up, down }, stride: S, at } = frame, NECK = ['neck0', 'neck1', 'neck2', 'head'];
    const turn = (bone, rot, more = {}) => ({ bone, rot, ...more });
    const tail = at[frame.of.tail];
    return {
        bones,
        // (A shoulder blade slides on the ribs as the fore leg reaches; the hip turns a little.)
        legs: legs.map(({ bone, fore, mid }) => ({ bones: [0, 1, 2, 3].map((k) => bone + k), lean: fore || mid ? 1 : 0.8, fold: fore || mid ? 1 : -0.35, slide: (fore || mid ? 0.07 : 0.04) * S, out: fore || mid || legs.length === 2 ? 0 : 0.06 * S, ...frame.step[fore ? 'fore' : mid ? 'mid' : 'hind'] })),
        // One leg after another at a walk; crosswise pairs together at a trot.
        gaits: (legs.length === 6 ? [
            // On six (each side's hind, middle, fore): walking, a ripple up each side, a leg a third of a
            // cycle after the one behind it, the sides half a cycle apart; hurrying, alternate tripods
            // (a side's hind and fore with the other's middle).
            { name: 'walk', speed: 0, duty: 0.72, phases: [0, 1 / 3, 2 / 3, 0.5, 5 / 6, 1 / 6], lift: 0.07, fold: 0.75, bob: 0.005, stride: [0.9 * S, 0.25 * S] },
            { name: 'trot', from: 1.6, speed: 2.4, duty: 0.52, phases: [0, 0.5, 0, 0.5, 0, 0.5], lift: 0.12, fold: 1.1, bob: 0.02, stride: [1.1 * S, 0.3 * S] },
            { name: 'gallop', from: 3.2, speed: 4.4, duty: 0.4, phases: [0, 0.5, 0, 0.5, 0, 0.5], lift: 0.16, fold: 1.3, bob: 0.03, stride: [1.2 * S, 0.3 * S] },
        ] : legs.length === 2 ? [
            // On two legs, a foot after the other: walking, one always down; jogging and
            // running, a spring from each with a moment off the ground between.
            { name: 'walk', speed: 0, duty: 0.62, phases: [0, 0.5], lift: 0.06, fold: 0.8, bob: 0.014, stride: [0.9 * S, 0.3 * S] },
            { name: 'trot', from: 1.4, speed: 2.2, duty: 0.42, phases: [0, 0.5], lift: 0.1, fold: 1.1, bob: 0.03, stride: [1.1 * S, 0.34 * S] },
            { name: 'gallop', from: 3, speed: 4.4, duty: 0.32, phases: [0, 0.5], lift: 0.14, fold: 1.3, bob: 0.04, stride: [1.2 * S, 0.34 * S] },
        ] : [
            // (Walking, each hind is followed down by the fore on its own side, a quarter of a cycle
            // after: hind, fore, other hind, other fore, as every hooved beast and cat walks; the
            // other way round, a hind followed by the fore across from it, is a primate's walk.)
            // (Its hips and its withers each rise and fall some 3 cm as it vaults over each leg, for a deer's size.)
            { name: 'walk', speed: 0, duty: 0.66, phases: [0, 0.75, 0.5, 0.25], lift: 0.07, fold: 0.75, bob: 0.015, stride: [0.9 * S, 0.25 * S] },
            // (Each fore down a little before its diagonal hind, as a trotter's is: the pair
            // push not quite together, and pitch its trunk between them.)
            // (Its fore cannons lying back at most some 55 degrees from straight down as they lift: at fold
            // 1.25, 75 and more, with its forearm still near upright, one lay flat back under its chest,
            // a cat's paw tucked.)
            // (Its strides quick and short, a deer's 1.4 m at 2.4 m/s, near two a second: at 2 m,
            // a little over one, its legs splayed long fore and aft with its body low between them,
            // and each side's fore and hind crossed under it; to blind readers it crept.)
            // (Its withers rising and falling some 4 cm each way, a deer's, as it springs from pair to pair:
            // at 2.8, blind readers saw it glide level.) (Its feet lifted a fifth of its height: at 0.16 its
            // forearm hung near upright, a walk to readers; at 0.26 its feet folded to its belly, a hackney's.)
            // (Each foot down a third of its stride, its flights 0.1 s a pair at 3 m/s: down 0.4, they were
            // 0.06 s, and blind readers saw no moment with all its feet off the ground.)
            { name: 'trot', from: 1.6, speed: 2.4, duty: 0.34, phases: [0, 0.54, 0.5, 0.04], lift: 0.2, fold: 0.7, bob: 0.05, stride: [0.6 * S, 0.32 * S] },
            // Running, it gallops: the hinds down one after the other, then the fores as the
            // hinds leave, then its one flight. (Faster, its stances shorten and a little gap
            // opens between its hinds and its fores.)
            { name: 'gallop', from: 3.2, speed: 4.2, duty: 0.33, phases: [0, 0.65, 0.1, 0.8], lift: 0.2, fold: 0.8, bob: 0.045, stride: [0.6 * S, 0.3 * S] },
        // (A frame's own gaits are put over these, by name; their strides, as these, for a deer's.
        // How high it rides in its flight is for its size, as its stride is: a leopard's half a deer's.)
        ]).map((g) => { const own = frame.gaits[g.name] ?? {}; return { ...g, bob: g.bob * S, ...own, ...(own.stride ? { stride: own.stride.map((v) => v * S) } : {}) }; }),
        // (It lets itself down as its legs reach out: most at a gallop.)
        dip: 0.1 * S,
        // (Running, its legs' pushes pitch its trunk about its middle: its nose lifted by its fores, its hips by its hinds.)
        // (run.gyration: its trunk's radius of gyration for the span of its feet; a hare's long hind feet span far.)
        pitchGyration: frame.run.gyration ?? 0.7,
        // (Its fores bear more of its weight than its hinds, its head and neck out before them: running, they push the harder.)
        foreLoad: frame.run.fore ?? 0.58,
        // (Its neck takes back most of that pitch, its eyes kept steady on where it goes.)
        headSteady: 0.8,
        // (Walking, its head nods twice a stride, down as its withers sink between its fores' strides.)
        headNod: frame.headNod ?? 0.2,
        poses: [
            // Its head up, and its breath.
            // (neck.short draws each of its neck's joints that much of the way toward the one before: a
            // neck shorter than it was built, its coat and its hook's marks where they were painted.)
            { name: 'stand', weight: 1, ease: 0, rate: 1.9 / (2 * Math.PI), bones: [...NECK.map((b, i) => turn(b, [up[i], 0, 0], i && frame.neck.short ? { offset: at[frame.of[b]].map((v, j) => -frame.neck.short * (v - at[frame.of[NECK[i - 1]]][j])) } : {})), turn('chest', [0, 0, 0], { swing: [0.004, 0, 0] })] },
            // Its lips in the grass, its back let down a little, its ears laid back; it crops.
            { name: 'graze', ease: 1.6, rate: 2.3 / (2 * Math.PI), bones: [
                // (Its neck stretched out straight to the grass, the curve it stands with, neck.short, let out of it.)
                // (neck.drop, [y, z] m: its neck's root let down and forward between its shoulders, as a
                // horse's is: its neck no longer than from its withers to its poll, turned straight down
                // its muzzle still hung 22 cm over the grass.)
                ...NECK.map((b, i) => turn(b, [down[i] - up[i], 0, 0], i && frame.neck.short ? { offset: at[frame.of[b]].map((v, j) => frame.neck.short * (v - at[frame.of[NECK[i - 1]]][j])) } : !i && frame.neck.drop ? { offset: [0, frame.neck.drop[0], frame.neck.drop[1]] } : {})),
                // (Its fore legs kept straight under it, its shoulders let down only a little.)
                turn('pelvis', [0.01, 0, 0], { offset: [0, -0.015, 0] }), turn('loin', [0.01, 0, 0]), turn('chest', [0.02, 0, 0]),
                turn('ear+', [0, -0.2, 0]), turn('ear-', [0, 0.2, 0]), turn('head', [0, 0, 0], { swing: [0.07, 0, 0] }),
            ] },
            // (Grazing, it sways its neck slowly from side to side.)
            { name: 'sway', ease: 1.6, rate: 0.05, bones: [turn('neck0', [0, 0, 0], { swing: [0, 0.12, 0] }), turn('neck1', [0, 0, 0], { swing: [0, 0.1, 0] }), turn('head', [0, 0, 0], { swing: [0, 0.15, 0], phase: [0, 1.3, 0] })] },
            // At a trot its neck goes out and its nose up.
            { name: 'trot', follow: { gait: 'trot' }, ease: 4, bones: [turn('neck0', [0.2, 0, 0]), turn('head', [-0.25, 0, 0])] },
            // Galloping, it stretches its neck out and lower still, its nose reaching on before it.
            // (run.reach: how far, for a horse's 1; a deer's upright neck goes much further. run.nose: radians
            // its nose is lifted more, out before it.)
            { name: 'reach', follow: { gait: 'gallop' }, ease: 3, bones: [turn('neck0', [0.3 * (frame.run.reach ?? 1), 0, 0]), turn('neck1', [0.05 * (frame.run.reach ?? 1), 0, 0]), turn('head', [-0.3 * (frame.run.reach ?? 1) - (frame.run.nose ?? 0), 0, 0])] },
            // Trotting, its neck dips a little after its body comes down at each footfall of
            // a pair, its head kept steadier. (Its back held stiff, as a trotter's is: a bend
            // here swung its trunk's middle, a fall in the air that was no fall.)
            { name: 'jog', follow: { gait: 'trot' }, ease: 4, clock: 'cycle', rate: 2, bones: [
                turn('neck0', [0, 0, 0], { swing: [0.025, 0, 0], phase: [0.8, 0, 0] }),
                turn('head', [0, 0, 0], { swing: [-0.02, 0, 0], phase: [0.8, 0, 0] }),
            ] },
            // Walking, its head nods with its steps: down as each fore foot takes its weight.
            { name: 'nod', follow: { gait: 'walk' }, ease: 4, clock: 'cycle', rate: 2, bones: [turn('neck0', [0, 0, 0], { swing: [0.09, 0, 0], phase: [1, 0, 0] }), turn('neck2', [0, 0, 0], { swing: [0.03, 0, 0], phase: [1, 0, 0] }), turn('head', [0, 0, 0], { swing: [-0.05, 0, 0], phase: [1, 0, 0] })] },
            // Galloping, it rocks: nose down onto its fore feet, then up as its hinds
            // reach under and drive; its back bends with it, and its neck pumps
            // with its fore feet, lower and further than its body. (The faster, the more: at
            // 5 m/s half what it is at 9, for a deer's size: a smaller one's speeds as its legs' length is, its square root.)
            { name: 'rock', follow: { gait: 'gallop', speed: 9 * Math.sqrt(S) }, ease: 4, clock: 'cycle', rate: 1, bones: [
                // (Its whole trunk is pitched by its legs' pushes, pitchGyration below; its back bends over that, its
                // hips turned on by half as much as its loin turns back, so the two do not cancel.)
                turn('pelvis', [0, 0, 0], { swing: [0.025 * frame.run.back, 0, 0], phase: [-1.26 - ROCK_LATE, 0, 0] }),
                turn('loin', [0, 0, 0], { swing: [-0.05 * frame.run.back, 0, 0], phase: [-1.26 - ROCK_LATE, 0, 0] }),
                turn('chest', [0, 0, 0], { swing: [-0.03 * frame.run.back, 0, 0], phase: [-0.6 - ROCK_LATE, 0, 0] }),
                // (Its neck takes back what its back bends past a deer's turns its shoulders by, at its loin and its
                // chest, its head kept as steady through it as a deer's.)
                turn('neck0', [0, 0, 0], { swing: [0.025 * (frame.run.back - 1), 0, 0], phase: [-1.26 - ROCK_LATE, 0, 0] }),
                turn('neck0', [0, 0, 0], { swing: [0.03 * (frame.run.back - 1), 0, 0], phase: [-0.6 - ROCK_LATE, 0, 0] }),
                // (Over that, its neck pumps: its head dropping as its trunk pitches down onto its fore feet,
                // and thrown up as its hinds drive. Held steady, it moved 3 cm over its withers a stride, and
                // blind readers saw its head high and still; now some 10, with its pitch. run.pump: how far,
                // radians; a cat's head is held still.)
                turn('neck0', [0, 0, 0], { swing: [frame.run.pump ?? 0.2, 0, 0], phase: [0.97, 0, 0] }),
                // (Its tail held out steady behind it as its hips rock, its root taking back most of their turn:
                // carried round with them, a cat's long tail whipped up and down through 60 degrees a stride.)
                turn('tail', [0, 0, 0], { swing: [-0.02 * frame.run.back, 0, 0], phase: [-1.26 - ROCK_LATE, 0, 0] }),
                // (Its back rounds and stretches about straight, not about the hump it stands with: so much of
                // its standing bend, at its loin, taken out, its neck taking it back. A stag's swung about its
                // standing 8 degrees and never once stretched.)
                ...(() => {
                    const p = (n) => frame.at[frame.bones.findIndex(([b]) => b === n)];
                    const [P, L, C] = ['pelvis', 'loin', 'chest'].map(p);
                    if (!P || !L || !C) return [];
                    const bend = Math.atan2(C[1] - L[1], C[2] - L[2]) - Math.atan2(L[1] - P[1], L[2] - P[2]), k = 0.8 * Math.min(0, bend);
                    return [turn('loin', [k, 0, 0]), turn('neck0', [-k, 0, 0])];
                })(),
            ] },
            // Its neck pumps with its gallop as much at any speed, a little after its withers,
            // so its head is carried through their rise and fall, not thrown with them.
            { name: 'pump', follow: { gait: 'gallop' }, ease: 4, clock: 'cycle', rate: 1, bones: [
                turn('neck0', [0, 0, 0], { swing: [0.045, 0, 0], phase: [-1.7 - ROCK_LATE, 0, 0] }),
                turn('neck1', [0, 0, 0], { swing: [0.015, 0, 0], phase: [-1.7 - ROCK_LATE, 0, 0] }),
                turn('head', [0, 0, 0], { swing: [-0.06, 0, 0], phase: [-1.7 - ROCK_LATE, 0, 0] }),
            ] },
            // Running, a long tail is carried out behind it (run.tail: each of its bones lifted by).
            ...(frame.run.tail ? [{ name: 'carry', follow: { speed: 4 }, ease: 3, bones: frame.run.tail.map((r, i) => turn(i ? `tail${i}` : 'tail', [r, 0, 0])) }] : []),
            // One that stands with its back sloped (a hare sitting up) brings it level as it runs, its hips lifted, its head kept up.
            ...(frame.run.level ? [{ name: 'level', follow: { speed: frame.run.level.speed ?? 4 }, ease: 3, bones: [
                turn('pelvis', [frame.run.level.pitch, 0, 0], { offset: [0, frame.run.level.lift, 0] }),
                turn('neck0', [-0.6 * frame.run.level.pitch, 0, 0]), turn('head', [-0.4 * frame.run.level.pitch, 0, 0]),
            ] }] : []),
            // Walking, its trunk goes with its legs: each hip rides up as its leg stands under it and
            // swings forward with its leg's reach, its shoulders the same with its fores, so its back
            // rolls and bends side to side between them; its neck takes most of it back, its head kept
            // on where it goes (amble: how much, a cat's loose-shouldered walk more than a deer's).
            ...(legs.length === 4 && !frame.sway ? [amble(frame, turn)] : []),
            // A lizard bends its trunk side to side in step as it goes, its hips one way as its shoulders go the other (sway, radians).
            ...(frame.sway ? [{ name: 'undulate', follow: { speed: 0.5 }, ease: 4, clock: 'cycle', rate: 1, bones: [
                turn('pelvis', [0, 0, 0], { swing: [0, frame.sway, 0] }), turn('chest', [0, 0, 0], { swing: [0, -2 * frame.sway, 0] }),
                turn('neck0', [0, 0, 0], { swing: [0, frame.sway, 0] }), ...(frame.of.tail1 ? [turn('tail', [0, 0, 0], { swing: [0, -frame.sway, 0], phase: [0, 0.6, 0] })] : []),
            ] }] : []),
            // On two legs, it goes with its steps: its hips turn and roll over each foot as it takes
            // its weight, its chest and neck turn back against them and its tail swings against its
            // hips (once a stride); its neck dips a little after its body comes down on each foot,
            // its head kept steadier, and its tail lifts as it lands (twice a stride). (Its first leg,
            // its left, is down from its cycle's start; mid-stance its swing peaks, at π/2.)
            ...(legs.length === 2 && !frame.sway ? (() => {
                const d = frame.gaits.trot?.duty ?? 0.42, mid = Math.PI / 2 - Math.PI * d, mid2 = Math.PI / 2 - 2 * Math.PI * d;
                return [
                    { name: 'strut', follow: { speed: 0.4 }, ease: 4, clock: 'cycle', rate: 1, bones: [
                        turn('pelvis', [0, 0, 0], { swing: [0, 0.07, 0.05], phase: [0, mid - 0.4, mid] }),
                        turn('chest', [0, 0, 0], { swing: [0, -0.1, -0.06], phase: [0, mid - 0.4, mid] }),
                        turn('neck0', [0, 0, 0], { swing: [0, 0.04, 0], phase: [0, mid - 0.4, 0] }),
                        turn('tail', [0, 0, 0], { swing: [0, -0.12, 0], phase: [0, mid - 0.9, 0] }),
                        turn('tail1', [0, 0, 0], { swing: [0, -0.08, 0], phase: [0, mid - 1.4, 0] }),
                    ] },
                    { name: 'pulse', follow: { speed: 1 }, ease: 4, clock: 'cycle', rate: 2, bones: [
                        turn('neck0', [0, 0, 0], { swing: [0.07, 0, 0], phase: [mid2 - 0.5, 0, 0] }),
                        turn('neck2', [0, 0, 0], { swing: [0.03, 0, 0], phase: [mid2 - 0.7, 0, 0] }),
                        turn('head', [0, 0, 0], { swing: [-0.06, 0, 0], phase: [mid2 - 0.5, 0, 0] }),
                        turn('tail', [0, 0, 0], { swing: [-0.06, 0, 0], phase: [mid2 - 0.3, 0, 0] }),
                        turn('tail1', [0, 0, 0], { swing: [-0.05, 0, 0], phase: [mid2 - 0.8, 0, 0] }),
                    ] },
                ];
            })() : []),
            // One with arms (arm+, fore+ and their right ones) swings each whole from its shoulder against the leg of its side,
            // the elbow giving as it comes forward; running, its elbows are bent square and driven.
            ...(frame.of['fore+'] ? [
                { name: 'arms', follow: { speed: 0.4 }, ease: 4, clock: 'cycle', rate: 1, bones: [
                    turn('arm+', [0, 0, 0], { swing: [0.32, 0, 0] }), turn('arm-', [0, 0, 0], { swing: [0.32, 0, 0], phase: [Math.PI, 0, 0] }),
                    turn('fore+', [-0.2, 0, 0], { swing: [0.18, 0, 0], phase: [-0.7, 0, 0] }), turn('fore-', [-0.2, 0, 0], { swing: [0.18, 0, 0], phase: [Math.PI - 0.7, 0, 0] }),
                ] },
                { name: 'drive', follow: { gait: 'gallop' }, ease: 3, bones: [turn('fore+', [-1.1, 0, 0]), turn('fore-', [-1.1, 0, 0])] },
            ] : []),
            // Calling, it stretches its neck out and lays its head back.
            { name: 'call', ease: 3.5, bones: [turn('neck0', [0.3, 0, 0]), turn('head', [-0.75, 0, 0])] },
        // (One that sways side to side as it goes, a lizard, or goes on two legs, does not rock nose to tail.)
        // (And of each pose, only the bones it has: a bird has no ears.)
        ].filter((p) => !((frame.sway || legs.length !== 4) && (p.name === 'jog' || p.name === 'rock' || p.name === 'pump')))
            .map((p) => ({ ...p, bones: p.bones.filter((b) => typeof b.bone !== 'string' || b.bone in frame.of) })),
        look: { bones: NECK, share: [0.25, 0.3, 0.25, 0.2], maxYaw: 1.3, ease: 3 },
        twitches: [
            { bone: 'ear+', amp: [0.2, 0.9, 0], seed: 0 },
            { bone: 'ear-', amp: [0.2, -0.9, 0], seed: 2 },
            { bone: 'tail', amp: frame.swish, seed: 4 },
        ].filter((t) => t.bone in frame.of),
        // (A tail of more bones, tail1, tail2, ... each from the one before, swings
        // bone by bone, each by where the next rests, the last by `tail.tip`.)
        springs: bones.filter(([name]) => /^tail\d*$/.test(name)).map(([name]) => {
            const i = frame.of[name], end = !bones.some(([, , p]) => p === i);
            const tip = !end ? undefined : frame.tail.tip ?? [tail[0], tail[1] - 0.15, tail[2] - 0.05];
            return { bone: name, ...(tip ? { tip } : {}), stiffness: frame.tail.stiffness ?? 70, damping: frame.tail.damping ?? 6, gravity: frame.tail.gravity ?? 0, drag: frame.tail.drag ?? 0 };
        }),
    };
}

/**
 * One on the land, walked by the creature rig. Whoever drives it sets `going`
 * (m/s), `turn` (rad/s), `down` (its head, 0 up to 1 in the grass), `look`
 * (radians to its left) and `calling` (s), then step(dt); the rest of its
 * fields are theirs: to, way, face, run, left.
 */
export class Beast {
    /** `body` is { name, mesh, skin }; `footing` a lib/nature/footing.js. */
    constructor(scene, body, frame, footing, x, z, { yaw = 0, height = 0 } = {}) {
        footing.cover(x, z, 6);
        this.creature = scene.createCreature({ ...body, castsShadow: true, ...rigOf(frame), ground: footing.ground, at: [x, z], yaw, step: 'manual' });
        this.creature.height = height;
        Object.assign(this, { node: this.creature.node, frame, footing, going: 0, turn: 0, down: 1, look: 0, left: 0, calling: 0, to: null });
    }
    get x() { return this.creature.x; }
    get z() { return this.creature.z; }
    get yaw() { return this.creature.yaw; }
    get speed() { return this.creature.speed; }
    get high() { return this.creature.y; }
    /** How far its head is down, as it comes to `down` (0 up, 1 in the grass). */
    get head() { return this.creature.poseWeight('graze'); }
    /** Its feet: { at, lifted }, each. */
    get feet() { return this.creature.feet; }
    /** Stand it at (x, z), at once. */
    put(x, z) {
        this.footing.cover(x, z, 6);
        this.creature.place(x, z);
        Object.assign(this, { to: null, way: null, face: null, run: false });
    }
    /** Move it aside by (dx, dz), its hooves where they stand. */
    shift(dx, dz) { this.creature.shift(dx, dz); }
    /** Go on dt s as it is told, and pose it. */
    step(dt) {
        const c = this.creature;
        this.footing.cover(c.x + 2 * Math.sin(c.yaw) * c.speed, c.z + 2 * Math.cos(c.yaw) * c.speed, 4);
        c.going = this.going;
        c.turn = this.turn;
        c.pose('graze', this.down);
        c.pose('sway', this.down);
        this.calling -= dt;
        c.pose('call', this.calling > 0 && this.down < 0.5 ? 1 : 0);
        c.lookYaw = this.look * Math.max(0, 1 - 2 * this.down);
        c.step(dt);
    }
}
