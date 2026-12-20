// tower.js — a tower from its proportions, put together of the kit's own
// pieces (kit.js): a laid wall round or square, with an arched door, slits
// going up it as its stair would, battlements or a pointed roof; or a ruin of
// one, broken down to one side with what fell lying under it. It finds its own
// footing.
const KNOWN = ['at', 'yaw', 'wide', 'high', 'thick', 'square', 'walls', 'tint', 'top', 'roof', 'roofTint', 'ruin', 'fallen', 'door', 'windows', 'course'];
const TOPS = ['battlements', 'roof', 'flat'], LAID = ['stone', 'sandstone', 'slate'];

/** What was asked for, whole and checked. */
function wanted(o, want, say) {
    if (!o || typeof o !== 'object' || Array.isArray(o)) throw new TypeError(`tower: give its proportions in an object, not ${say(o)}`);
    for (const k of Object.keys(o)) if (!KNOWN.includes(k)) throw new TypeError(`tower has no option ${k}; it has ${KNOWN.join(', ')}`);
    const n = (v, or, what, least, most) => want.number(v ?? or, `tower's ${what}`, least, most), group = (v, what, known) => {
        if (!v || typeof v !== 'object' || Array.isArray(v)) throw new TypeError(`${what} must be { ${known.join(', ')} }, not ${say(v)}`);
        for (const k of Object.keys(v)) if (!known.includes(k)) throw new TypeError(`${what} has no ${k}; it has ${known.join(', ')}`);
        return v;
    };
    const wide = n(o.wide, 5, 'wide', 2.4, 16), high = n(o.high, 9, 'high', 2.5, 40), ruin = n(o.ruin, 0, 'ruin', 0, 1), top = o.top ?? 'battlements', at = o.at ?? [0, 0], walls = want.of(o.walls, 'tower', 'stone');
    if (!TOPS.includes(top)) throw new TypeError(`tower's top must be ${TOPS.join(', ')}, not ${say(top)}`);
    if (!LAID.includes(walls)) throw new TypeError(`tower's walls must be ${LAID.join(', ')}, not ${say(walls)}`);
    const t = { x: n(at[0], 0, 'at x'), z: n(at.at(-1), 0, 'at z'), yaw: n(o.yaw, 0, 'yaw', -100, 100), wide, high, ruin, walls, square: !!o.square, thick: n(o.thick, Math.min(0.9, 0.16 * wide), 'thick', 0.2, 2), top, roof: want.of(o.roof, 'tower', 'slate'), tint: o.tint, roofTint: o.roofTint, fallen: n(o.fallen, Math.PI, 'fallen', -100, 100), course: n(o.course, 0.28, 'course', 0.1, 2), door: null };
    if (t.thick > 0.35 * wide) throw new RangeError(`tower's thick is ${t.thick}: at ${wide} m wide there is no room left in it`);
    if (o.door !== false && o.door !== null) { const d = group(o.door ?? {}, "tower's door", ['turn', 'wide', 'high', 'of', 'tint']); t.door = { turn: n(d.turn, 0, "door's turn", -100, 100), wide: n(d.wide, 1, "door's wide", 0.5, 0.4 * wide), high: n(d.high, 2.1, "door's high", 1, high - 0.6), of: want.of(d.of, "tower's door", 'oak'), tint: d.tint }; }
    // (As a stair goes up inside it: each a third of the way round from the last.)
    const windows = o.windows ?? Array.from({ length: Math.max(0, Math.floor((high - 1.6) / 2.4)) }, (_, i) => ({ turn: (t.door?.turn ?? 0) + 2.2 * (i + 1), up: 2.4 * (i + 1) }));
    if (o.windows !== false && (!Array.isArray(windows) || windows.length > 24)) throw new TypeError(`tower's windows must be a list of at most 24 { turn, up, wide, high }, not ${say(windows)}`);
    t.windows = (o.windows === false ? [] : windows).map((v, i) => { const w = group(v, `tower's window ${i}`, ['turn', 'up', 'wide', 'high']); return { turn: n(w.turn, 0, `window ${i}'s turn`, -100, 100), up: n(w.up, 2.4, `window ${i}'s up`, 0.2, high), wide: n(w.wide, 0.2, `window ${i}'s wide`, 0.08, 0.3 * wide), high: n(w.high, 1, `window ${i}'s high`, 0.15, 4) }; });
    return t;
}
/** Where a tower without a door, `R` m to its outside, has its floor at x, z. */
export function floorAt(kit, x, z, R, yaw = 0) {
    const under = Array.from({ length: 16 }, (_, k) => kit.ground(x + R * Math.sin(k * Math.PI / 8 + yaw), z + R * Math.cos(k * Math.PI / 8 + yaw)));
    return Math.min(Math.max(...under), Math.min(...under) + 1.1) + 0.06;
}
const near = (a) => Math.atan2(Math.sin(a), Math.cos(a));

/**
 * Make the tower `o` with `kit`. A `turn` is radians round it from its front,
 * +z. Returns { floor, top: the height one stands at on it (of a ruin, its
 * highest stone), radius: to its walls' outside }.
 */
export function tower(kit, o, want, say) {
    const t = wanted(o, want, say), R = t.wide / 2, r = R - t.thick / 2, inner = R - t.thick, tint = t.tint ? { tint: t.tint } : {}, whole = t.ruin < 0.05;
    const P = (a, out, y) => [t.x + out * Math.sin(a + t.yaw), y, t.z + out * Math.cos(a + t.yaw)];
    const under = Array.from({ length: 16 }, (_, k) => { const [x, , z] = P(k * Math.PI / 8, R, 0); return kit.ground(x, z); }), sill = t.door ? (([x, , z]) => kit.ground(x, z))(P(t.door.turn, R + 0.4, 0)) : Math.min(...under);
    const floor = Math.min(Math.max(...under, sill), sill + 1.1) + 0.06, foot = Math.min(...under) - 0.5, walk = floor + t.high;

    // Its walls unrolled: one all the way round it, or four; each `along` m from its middle is `turnOf` round the tower.
    const faces = t.square
        ? [0, 1, 2, 3].map((k) => { const half = k % 2 ? R - t.thick : R; return { half, way: k * Math.PI / 2, turnOf: (u) => k * Math.PI / 2 + Math.atan2(u, r), along: (turn) => { const a = near(turn - k * Math.PI / 2); return Math.abs(a) <= Math.PI / 4 + 1e-6 ? 0 : null; } }; })
        : [{ half: Math.PI * r, way: 0, turnOf: (u) => u / r, along: (turn) => near(turn) * r }];
    /** How high the wall is left `turn` round it, over its floor. */
    const left = (turn) => (whole ? t.high : t.high * (1 - Math.min(0.94, 0.15 * t.ruin + 0.85 * t.ruin ** 0.55 * (0.5 + 0.5 * Math.cos(near(turn - t.fallen))) ** (2.2 - 1.7 * t.ruin))));
    // (The larger it is the larger its stones, so that there are never more than some hundreds.)
    const course = Math.max(t.course, Math.sqrt(2 * Math.PI * r * (walk - foot) / 1600));
    const merlon = 1.15, crest = whole && t.top === 'battlements';
    let highest = 0;
    for (const f of faces) {
        const steps = [], holes = [], rings = [];
        if (crest) {
            const n = Math.max(2, Math.round(2 * f.half / 1.35)), each = 2 * f.half / n;
            for (let k = 0; k < n; k++) { const a = -f.half + k * each; steps.push([a, a + 0.2 * each, walk + 0.5], [a + 0.2 * each, a + 0.8 * each, walk + merlon], [a + 0.8 * each, a + each, walk + 0.5]); }
        } else if (whole) steps.push([-f.half, f.half, walk]);
        else for (let a = -f.half; a < f.half - 1e-3;) { const b = f.half - a < 0.7 ? f.half : a + 0.3 + 0.5 * kit.chance(), h = Math.max(0.25, left(f.turnOf((a + b) / 2)) + (kit.chance() - 0.5) * 1.4 * t.ruin); steps.push([a, b, floor + h]); a = b; }
        highest = Math.max(highest, ...steps.map((s) => s[2]));
        const over = (u, half) => Math.min(...steps.filter(([a, b]) => b > u - half && a < u + half).map((s) => s[2]));
        if (t.door) {
            const u = f.along(t.door.turn), { wide, high } = t.door, rise = Math.min(wide / 2, high * 0.4), spring = floor + high - rise;
            if (u !== null && over(u, wide / 2 + 0.3) > floor + high + 0.35) {
                holes.push([[u - wide / 2, floor], [u + wide / 2, floor], [u + wide / 2, spring], ...kit.curve(wide, rise).slice(1, -1).reverse().map(([x, y]) => [u + x, spring + y]), [u - wide / 2, spring]]);
                rings.push({ u, span: wide, rise, spring });
            } else if (u !== null) {
                // (Broken down lower than its door, it has a gap there.)
                const l = u - wide / 2, g = u + wide / 2, rest = steps.flatMap(([a, b, y]) => [[a, Math.min(b, l), y], [Math.max(a, g), b, y]].filter(([p, q]) => q - p > 1e-3));
                steps.splice(0, steps.length, ...[...rest, [l, g, floor]].sort((a, b) => a[0] - b[0]));
            }
        }
        for (const w of t.windows) {
            const u = f.along(w.turn), from = floor + w.up;
            if (u === null || Math.abs(u) > f.half - w.wide / 2 - 0.15 || over(u, w.wide / 2 + 0.2) < from + w.high + 0.3) continue;
            if (t.door && Math.abs(u - (f.along(t.door.turn) ?? 1e9)) < (w.wide + t.door.wide) / 2 + 0.2 && w.up < t.door.high + 0.4) continue;
            holes.push([[u - w.wide / 2, from], [u + w.wide / 2, from], [u + w.wide / 2, from + w.high], [u - w.wide / 2, from + w.high]]);
            if (whole) kit.box([w.wide + 0.06, w.high + 0.06, 0.03], { at: P(t.square ? f.way : w.turn, R - 0.65 * t.thick, from + w.high / 2), yaw: t.yaw + (t.square ? f.way : w.turn), of: 'glow', tint: [1, 0.72, 0.4] });
        }
        const line = [[-f.half, foot], [f.half, foot]];
        for (const [a, b, y] of steps.reverse()) line.push([b, y], [a, y]);
        const how = { thick: t.thick, course, of: t.walls, holes, ...tint, ...(t.square ? { at: P(f.way, r, 0), yaw: t.yaw + f.way } : { at: [t.x, 0, t.z], yaw: t.yaw, round: r }) };
        kit.wall(line, how);
        // (The ring of an arched door, in the wall and a little proud of it.)
        for (const { u, span, rise, spring } of rings) {
            const a = t.square ? f.way : u / r;
            kit.arch({ span, rise, ring: 0.28, deep: t.thick + 0.18, of: t.walls, ...tint, ...(t.square ? { at: P(a, r, spring), yaw: t.yaw + a } : { at: [t.x, spring, t.z], yaw: t.yaw + a, round: r }) });
        }
    }

    const disc = (y, out, thick, of) => (t.square ? kit.box([2 * out, thick, 2 * out], { at: [t.x, y - thick / 2, t.z], yaw: t.yaw, of }) : kit.turned([[out, 0], [out, thick], [0, thick]], { at: [t.x, y - thick, t.z], yaw: t.yaw, of }));
    disc(floor, inner + 0.03, floor - foot, whole ? 'stone' : 'earth');
    if (whole) disc(walk, inner + 0.05, 0.16, 'oak');
    if (t.door && whole) {
        const d = t.door, w = d.wide - 0.04, n = Math.max(3, Math.round(w / 0.2)), a = d.turn + t.yaw, c = Math.cos(a), s = Math.sin(a), face = t.square ? d.turn - near(d.turn - Math.round(d.turn / (Math.PI / 2)) * Math.PI / 2) : d.turn, rise = Math.min(d.wide / 2, d.high * 0.4);
        const hinge = P(face, R - 0.55 * t.thick, floor + 0.015);
        hinge[0] -= c * w / 2; hinge[2] += s * w / 2;
        kit.part('door', { at: hinge }, (k) => {
            for (let i = 0; i < n; i++) { const u = (i + 0.5) * w / n, h = d.high - rise - 0.03 + rise * Math.sqrt(Math.max(0, 1 - ((Math.abs(u - w / 2) + w / n / 2) / (d.wide / 2)) ** 2)); k.box([w / n - 0.006, h, 0.06], { at: [u * c, h / 2, -u * s], yaw: a, of: d.of, ...(d.tint ? { tint: d.tint } : {}) }); }
            for (const y of [0.18, 0.62]) k.box([w * 0.9, 0.07, 0.016], { at: [w / 2 * c + 0.04 * s, y * d.high, -w / 2 * s + 0.04 * c], yaw: a, of: 'iron' });
        });
        for (let i = 0; i < 12; i++) {
            const p = P(face, R + 0.2 + 0.34 * i, 0), low = kit.ground(p[0], p[2]), y = floor - 0.02 - 0.18 * i, bottom = Math.min(low, y - 0.1) - 0.3;
            if (i && y < low + 0.04) break;
            kit.box([d.wide + 0.5, y - bottom, 0.5], { at: [p[0], (y + bottom) / 2, p[2]], yaw: t.yaw + face, of: t.walls, ease: 0.025, ...tint });
        }
    }

    let top = whole ? walk : highest;
    if (whole && t.top === 'roof') {
        // Slates or the like, ring upon ring, each lying on the one under it.
        // (The larger the roof, the larger they are: twelve rows or so at most.)
        const out = R + 0.35, rise = 1.35 * R, slope = Math.atan2(rise, out), long = Math.hypot(out, rise), slate = Math.max(0.42, long / 12), rows = Math.ceil(long / slate), each = long / rows, how = { of: t.roof, ease: 0.004, ...(t.roofTint ? { tint: t.roofTint } : {}) }, sides = t.square ? 4 : 0;
        if (sides) for (let k = 0; k < 4; k++) for (let j = 0; j < rows; j++) {
            const wide = 2 * out * (1 - (j + 0.4) / rows), n = Math.max(1, Math.round(wide / (1.07 * slate))), far = out * (1 - (j + 0.5) / rows), a = k * Math.PI / 2 + t.yaw;
            for (let i = 0; i < n; i++) { const u = ((i + 0.5) / n - 0.5) * wide * 0.985; kit.box([wide / n - 0.006, 0.03, each * 1.2], { at: [t.x + far * Math.sin(a) + u * Math.cos(a), walk + (j + 0.5) / rows * rise + 0.03, t.z + far * Math.cos(a) - u * Math.sin(a)], yaw: a, tilt: slope - 0.05, ...how }); }
        } else for (let j = 0; j < rows; j++) {
            const far = out * (1 - (j + 0.5) / rows), n = Math.max(6, Math.round(2 * Math.PI * far / (0.95 * slate))), wide = 2 * Math.tan(Math.PI / n) * (far + each * 0.5 * Math.cos(slope));
            for (let i = 0; i < n; i++) { const a = (i + 0.5 * (j % 2)) * 2 * Math.PI / n; kit.box([wide, 0.03, each * 1.2], { at: P(a, far, walk + (j + 0.5) / rows * rise + 0.03), yaw: t.yaw + a, tilt: slope - 0.05, ...how }); }
        }
        if (sides) kit.box([2 * out - 0.06, 0.08, 2 * out - 0.06], { at: [t.x, walk + 0.03, t.z], yaw: t.yaw, of: 'oak' });
        if (sides) for (let k = 0; k < 4; k++) kit.beam(P((k + 0.5) * Math.PI / 2, out * Math.SQRT2 + 0.1, walk), P(0, 0, walk + rise + 0.08), { wide: 0.24, thick: 0.14, of: t.roof, ...(t.roofTint ? { tint: t.roofTint } : {}) });
        else {
            // (Its foot boarded over, which lies on the wall and bears the rest.)
            kit.turned([[out - 0.08, 0], [0, rise - 0.05]], { at: [t.x, walk, t.z], of: 'oak' });
            kit.turned([[0, 0], [out - 0.06, 0], [out - 0.06, 0.08], [0, 0.08]], { at: [t.x, walk - 0.01, t.z], of: 'oak' });
        }
        kit.turned([[0.14, 0], [0.05, 0.18], [0.07, 0.26], [0.02, 0.36], [0.008, 0.9], [0, 0.92]], { at: [t.x, walk + rise - 0.1, t.z], of: 'iron' });
        top = walk + rise + 0.8;
    }
    // What came down lies where it fell, the most of it close under the breach.
    if (!whole) for (let k = 0, n = Math.round(8 + 34 * t.ruin); k < n; k++) {
        const q = kit.chance(), inside = k % 4 === 0, a = t.fallen + (kit.chance() - 0.5) * (inside ? 5 : 2.1), far = inside ? inner * 0.75 * Math.sqrt(kit.chance()) : R + 0.15 + q * q * (1.2 + 0.45 * t.high), p = P(a, far, 0), size = (0.7 - 0.35 * q) * (0.7 + 0.6 * kit.chance());
        kit.rock(size, { at: [p[0], (inside ? floor : kit.ground(p[0], p[2])) + 0.16 * size, p[2]], yaw: 6 * kit.chance(), tilt: 0.5 * (kit.chance() - 0.5), worn: 0.12, of: t.walls, ...tint });
    }
    return { floor, top, radius: R };
}
