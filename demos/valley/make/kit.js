// kit.js — what a thing is made of, and how it is put together. A thing's own
// `look(kit)` is handed createKit's kit and calls its makers; what comes of it
// is a recipe, plain data, each call checked as it is made. build() makes the
// meshes of a recipe, wherever it is needed: where the world goes on, to know
// where the thing is solid, and where it is drawn. So the one who draws it
// never runs the thing's code.
import { board, plate, put, turned, wire } from "/lib/nature/made.js";
import { random } from "/lib/nature/noise.js";
import { stoneMesh } from "/lib/nature/stones.js";
import { beastShoulders, wantBeast } from "/app/make/beast.js";
import { wantFigure } from "/app/make/figure.js";
import { balloon } from "/app/make/balloon.js";
import { bird } from "/app/make/bird.js";
import { bridge } from "/app/make/bridge.js";
import { engine, worksOf } from "/app/make/engine.js";
import { car } from "/app/make/car.js";
import { cart } from "/app/make/cart.js";
import { castle } from "/app/make/castle.js";
import { lute } from "/app/make/lute.js";
import { string } from "/app/make/string.js";
import { known, loft, propeller, seat, wheel, wing } from "/app/make/parts.js";
import { airship } from "/app/make/airship.js";
import { bike } from "/app/make/bike.js";
import { chest } from "/app/make/chest.js";
import { helicopter } from "/app/make/copter.js";
import { jet } from "/app/make/jet.js";
import { hat } from "/app/make/hats.js";
import { tractor } from "/app/make/tractor.js";
import { leverOf, muzzleOf } from "/app/make/levers.js";
import { fountain } from "/app/make/fountain.js";
import { musicbox, piano } from "/app/make/music.js";
import { chess, stall } from "/app/make/stall.js";
import { robot, walker } from "/app/make/robot.js";
import { helter, playslide, slide, zipwire } from "/app/make/slide.js";
import { broom, kart, saucer } from "/app/make/rides.js";
import { campfire, mushroom, snowman, well } from "/app/make/yard.js";
import { hovercraft } from "/app/make/hovercraft.js";
import { gates, lighthouse } from "/app/make/lighthouse.js";
import { carpet, trampoline } from "/app/make/play.js";
import { jukebox, rocket } from "/app/make/rocket.js";
import { submarine } from "/app/make/submarine.js";
import { tank } from "/app/make/tank.js";
import { treehouse } from "/app/make/treehouse.js";
import { forklift, goods } from "/app/make/forklift.js";
import { ballista, cannon, catapult } from "/app/make/gun.js";
import { crane } from "/app/make/crane.js";
import { digger } from "/app/make/digger.js";
import { carousel } from "/app/make/carousel.js";
import { chair } from "/app/make/chair.js";
import { clock } from "/app/make/clock.js";
import { swing, swingboat } from "/app/make/swing.js";
import { ferris } from "/app/make/ferris.js";
import { mill } from "/app/make/mill.js";
import { rails } from "/app/make/rails.js";
import { train } from "/app/make/train.js";
import { path } from "/app/make/path.js";
import { plane } from "/app/make/plane.js";
import { heap } from "/app/make/heap.js";
import { fence } from "/app/make/fence.js";
import { house } from "/app/make/house.js";
import { lantern } from "/app/make/lantern.js";
import { crystalOf, magic } from "/app/make/magic.js";
import { arch, bent, curve, paving, roundWall, wall } from "/app/make/masonry.js";
import { MATTERS } from "/app/make/matters.js";
import { bloomsOf, flowers, leavesOf, limbsOf, tree } from "/app/make/plants.js";
import { sheetOf } from "/app/make/sheet.js";
import { ship } from "/app/make/ship.js";
import { swarm, swarmOf } from "/app/make/swarm.js";
import { food, table } from "/app/make/table.js";
import { tower } from "/app/make/tower.js";
import { watermill } from "/app/make/watermill.js";
import { wingsOn } from "/app/make/wings.js";

/** The most a recipe may hold. */
export const MOST = { makes: 3000, lights: 6, airs: 4, parts: 24, triangles: 400000, reach: 60 };

const round = (v) => Math.round(v * 1e4) / 1e4;
/** Other names of matters, and the tint each has then if none is told. */
const CALLED = {
    brass: ['gold', [0.78, 0.6, 0.27]], copper: ['gold', [0.75, 0.42, 0.28]], metal: ['steel'], chrome: ['steel'], silver: ['steel', [0.82, 0.83, 0.85]], aluminium: ['steel', [0.7, 0.71, 0.73]], tin: ['steel', [0.62, 0.64, 0.66]], wood: ['oak'], wicker: ['thatch'], brick: ['sandstone', [0.6, 0.3, 0.22]],
    marble: ['plaster', [0.9, 0.89, 0.86]], concrete: ['plaster', [0.55, 0.55, 0.53]], rock: ['stone'], grass: ['turf'], velvet: ['cloth'], wool: ['cloth'], canvas: ['cloth', [0.78, 0.72, 0.6]], rope: ['cloth', [0.62, 0.52, 0.36]], paper: ['silk'], skin: ['hide'], plastic: ['enamel'], gem: ['crystal'], light: ['glow'], water: ['ice'], window: ['pane'],
};
const say = (v) => { if (typeof v === 'number') return String(v); try { return JSON.stringify(v)?.slice(0, 60) ?? String(v); } catch { return String(v); } };

/** A maker's arguments as they are checked: each says in words what it wanted. */
const want = {
    number(v, what, least = -1e3, most = 1e3) {
        if (typeof v !== 'number' || !Number.isFinite(v)) throw new TypeError(`${what} must be a number, not ${say(v)}`);
        if (v < least || v > most) throw new RangeError(`${what} is ${round(v)}; it goes from ${least} to ${most}`);
        return round(v);
    },
    at(v, what) {
        if (!Array.isArray(v) || v.length !== 3) throw new TypeError(`${what} must be a place [x, y, z], not ${say(v)}`);
        return v.map((c, i) => want.number(c, `${what}'s ${'xyz'[i]}`, -200, 200));
    },
    flat(v, what, least = 3) {
        // (A list within a list, as those of several holes are, will do for one.)
        if (Array.isArray(v) && v.length === 1 && Array.isArray(v[0]?.[0])) [v] = v;
        if (!Array.isArray(v) || v.length < least) throw new TypeError(`${what} must be at least ${least} points [x, y], not ${say(v)}`);
        if (v.length > 600) throw new RangeError(`${what} has ${v.length} points; 600 are the most`);
        return v.map((p, i) => {
            // (With a z of nothing it is flat all the same.)
            if (!Array.isArray(p) || (p.length !== 2 && !(p.length === 3 && v.every((q) => q?.[2] === p[2])))) throw new TypeError(`point ${i} of ${what} must be [x, y], not ${say(p)}`);
            return [want.number(p[0], `${what}'s point ${i} x`), want.number(p[1], `${what}'s point ${i} y`)];
        });
    },
    /** The colour of light, told as on a screen and kept as light is reckoned. */
    light(v, what) {
        if (!Array.isArray(v) || v.length !== 3) throw new TypeError(`${what} must be a colour [r, g, b], each 0 to 1, not ${say(v)}`);
        return v.map((c, i) => round(want.number(c, `${what}'s ${['red', 'green', 'blue'][i]}`, 0, 1) ** 2.2));
    },
    /**
     * The colour of a surface, told as it is to be seen by day. (The picture
     * is drawn brighter than what is in it, and its colours stronger: by so
     * much they are held back here, that half in the sun and half out of it
     * they are seen as they were told.)
     */
    color(v, what) {
        const c = want.light(v, what), grey = 0.3 * c[0] + 0.6 * c[1] + 0.1 * c[2];
        return c.map((u) => round(0.6 * (grey + 0.68 * (u - grey))));
    },
    /** A colour as it was told, once it is known for one: for a maker that gives it on to other makers, which each make of it what is seen. */
    tint(v, what) { want.light(v, what); return v; },
    /** A limb: [x, y, z, r] points along it, r how thick it is there; one point is a ball. */
    limb(v, what) {
        if (!Array.isArray(v) || !v.length || v.length > 60 || !Array.isArray(v[0])) throw new TypeError(`${what} must be a list of points [x, y, z, radius], not ${say(v)}`);
        return v.map((p, i) => {
            if (!Array.isArray(p) || p.length !== 4) throw new TypeError(`${what}'s point ${i} must be [x, y, z, radius], not ${say(p)}`);
            return [...want.at(p.slice(0, 3), `${what}'s point ${i}`), want.number(p[3], `${what}'s radius ${i}`, 0.001, 20)];
        });
    },
    /** How thick something is: next to nothing is as thin as it can be. */
    thick(v, what, least, most) { return want.number(typeof v === 'number' && v >= 0 && v < least ? least : v, what, least, most); },
    of(v, what, other) {
        const name = Object.hasOwn(CALLED, v) ? CALLED[v][0] : v ?? other;
        if (!MATTERS[name]?.is) throw new TypeError(`${what}: there is no matter ${say(name)}; there are ${Object.keys(MATTERS).filter((k) => MATTERS[k].is).join(', ')}`);
        return name;
    },
};

/** The options every maker takes: where it goes and what it is of. */
function common(o, what, of) {
    const { at = [0, 0, 0], yaw = 0, tilt = 0, roll = 0 } = o, named = CALLED[o.of];
    // (What is to glow in a colour is of that light, or a stone with it in it.)
    const c = { at: want.at(at, `${what}'s at`), of: o.glow && o.of !== 'crystal' ? 'glow' : want.of(o.of, what, of) }, tint = (Array.isArray(o.glow) ? o.glow : null) ?? o.tint ?? named?.[1] ?? null;
    for (const [k, v] of Object.entries({ yaw, tilt, roll })) { const a = want.number(v, `${what}'s ${k}`, -100, 100); if (a) c[k] = a; }
    if (tint) c.tint = want[c.of === 'glow' ? 'light' : 'color'](tint, `${what}'s tint`);
    // (What has no hair has none, whatever is asked of it.)
    const long = MATTERS[c.of].hair ? o.hair ?? MATTERS[c.of].hair : 0;
    if (want.number(long, `${what}'s hair`, 0, 0.4)) c.hair = round(long);
    return c;
}
const options = (o, what, known) => {
    if (o === undefined) return {};
    if (o === null || typeof o !== 'object' || Array.isArray(o)) throw new TypeError(`${what}'s options must be an object, not ${say(o)}`);
    const all = ['at', 'yaw', 'tilt', 'roll', 'of', 'tint', 'hair', 'seed', ...known];
    for (const k of Object.keys(o)) if (!all.includes(k) && k !== 'glow') throw new TypeError(`${what} has no option ${k}; it has ${all.join(', ')}`);
    return o;
};

/**
 * A kit for one thing. `ground(x, z)` is the height of the ground there and
 * `water` of the stream's surface, both as the thing has it: from its own
 * place, turned as it is. recipe() is what was made.
 */
export function createKit({ ground, water = 0, seed = 1 }) {
    const makes = [], lights = [], airs = [], ladders = [], slides = [], parts = {}, levers = {}, spots = {}, chance = random(seed * 6151 + 5);
    let nightly = false, part = null, seeds = seed * 100, beast = null, flier = null, works = null, track = null, hums = null;
    const add = (make, c, more) => {
        if (makes.length >= MOST.makes) throw new RangeError(`a thing is made of ${MOST.makes} pieces at most`);
        makes.push({ make, ...(part ? { part } : {}), ...c, ...more });
    };
    const air = (a) => {
        if (airs.length >= MOST.airs) throw new RangeError(`a thing has ${MOST.airs} fires, smokes, waters and veils at most`);
        airs.push({ ...(part ? { part } : {}), ...a });
    };
    const seedOf = (o, what) => (o.seed === undefined ? ++seeds : want.number(o.seed, `${what}'s seed`, 0, 1e6));

    const kit = {
        ground(x, z) { return round(ground(want.number(x, "ground's x"), want.number(z, "ground's z"))); },
        water: round(water),
        chance,
        /** A block or board, [wide (x), high (y), deep (z)], its middle at `at`. */
        box(size, o) {
            o = options(o, 'box', ['ease']);
            if (!Array.isArray(size) || size.length !== 3) throw new TypeError(`box: its size must be [wide, high, deep], not ${say(size)}`);
            add('box', common(o, 'box', 'oak'), { size: size.map((v, i) => want.thick(v, `box's ${['width', 'height', 'depth'][i]}`, 0.002, 60)), ease: want.number(o.ease ?? 0.006, "box's ease", 0, 1) });
        },
        /** A beam, plank, post or rafter from one place to another, its grain along it. */
        beam(from, to, o) {
            // (Its two ends in one list, as a tube's points are, will do.)
            if (Array.isArray(from?.[0]) && from.length === 2) [from, to, o] = [...from, o ?? (Array.isArray(to) ? undefined : to)];
            o = options(o, 'beam', ['wide', 'thick', 'round', 'ease']);
            const a = want.at(from, "beam's from"), b = want.at(to, "beam's to"), wide = want.thick(o.wide ?? 0.15, "beam's wide", 0.004, 5);
            if (Math.hypot(...a.map((v, i) => v - b[i])) < 0.01) throw new RangeError('beam: it goes from a place to the same place');
            add('beam', common(o, 'beam', 'oak'), { from: a, to: b, wide, thick: want.thick(o.thick ?? wide, "beam's thick", 0.004, 5), ...(o.round ? { round: true } : {}) });
        },
        /** A limb, rope, pipe or rail along `points`, of one radius, or of one for each point. */
        tube(points, radius, o) {
            o = options(o, 'tube', ['closed']);
            if (!Array.isArray(points) || points.length < 2 || points.length > 400) throw new TypeError("tube: its points must be 2 to 400 places [x, y, z]");
            const p = points.map((v, i) => want.at(v, `tube's point ${i}`)), r = Array.isArray(radius) ? radius.map((v, i) => want.thick(v, `tube's radius ${i}`, 0.0005, 5)) : want.thick(radius ?? 0.05, "tube's radius", 0.0005, 5);
            if (Array.isArray(r) && r.length !== p.length) throw new TypeError(`tube: ${r.length} radii for ${p.length} points; give one, or one for each`);
            add('tube', common(o, 'tube', 'bark'), { points: p, radius: r, ...(o.closed ? { closed: true } : {}) });
        },
        /** Turned on a lathe about y: `profile`, [radius, height] from its foot's outside up to its top. */
        turned(profile, o) {
            o = options(o, 'turned', []);
            add('turned', common(o, 'turned', 'oak'), { profile: want.flat(profile, "turned's profile", 2).map(([r, y]) => [want.number(r, "turned's radius", 0, 30), y]) });
        },
        /** A smooth ball or egg, its middle at `at`: a radius, or [x, y, z] radii. */
        ball(size, o) {
            o = options(o, 'ball', []);
            add('ball', common(o, 'ball', 'plaster'), { size: (Array.isArray(size) ? size : [size, size, size]).map((v) => want.thick(v, "ball's radius", 0.0005, 30)) });
        },
        /**
         * One smooth body grown over `limbs`, each [x, y, z, radius] points along it, run together where they meet
         * as softly as `melt` (m). `cuts` are limbs carved out of it; `marks` are { on: limb, tint }, what lies in
         * that limb of another colour.
         */
        flesh(limbs, o) {
            o = options(o, 'flesh', ['melt', 'cuts', 'marks', 'fine']);
            if (!Array.isArray(limbs) || !limbs.length || limbs.length > 80) throw new TypeError(`flesh: give 1 to 80 limbs, each a list of points [x, y, z, radius], not ${say(limbs)}`);
            const marks = (o.marks ?? []).map((m, i) => ({ on: want.limb(m?.on, `flesh's mark ${i}'s on`), tint: want.color(m.tint, `flesh's mark ${i}'s tint`) }));
            if (marks.length > 12) throw new RangeError('flesh: 12 marks are the most');
            add('flesh', common(o, 'flesh', 'fur'), { limbs: limbs.map((l, i) => want.limb(l, `flesh's limb ${i}`)), cuts: (o.cuts ?? []).map((l, i) => want.limb(l, `flesh's cut ${i}`)), marks, melt: want.number(o.melt ?? 0.03, "flesh's melt", 0.001, 3), ...(o.fine === undefined ? {} : { fine: want.number(o.fine, "flesh's fine", 20, 110) }) });
        },
        /** A boulder or stone about `size` m across, its middle at `at`; `worn` 0 (broken) to 1 (river-worn). */
        rock(size, o) {
            o = options(o, 'rock', ['worn']);
            add('rock', common(o, 'rock', 'stone'), { size: want.number(size, "rock's size", 0.02, 20), worn: want.number(o.worn ?? 0.4, "rock's worn", 0, 1), seed: seedOf(o, 'rock') });
        },
        /**
         * A wall of laid stone to `outline`, [x, y] points in order round it, `thick` (z) about its middle.
         * With `round`, it goes round an upright axis at `at`, so far from it, its x measured along it from the front.
         */
        wall(outline, o) {
            o = options(o, 'wall', ['thick', 'course', 'dry', 'holes', 'round']);
            add('wall', common(o, 'wall', 'stone'), { outline: want.flat(outline, "wall's outline"), thick: want.number(o.thick ?? 0.4, "wall's thick", 0.05, 20), course: want.number(o.course ?? 0.22, "wall's course", 0.04, 2), dry: !!o.dry, seed: seedOf(o, 'wall'), ...(o.round ? { round: want.number(o.round, "wall's round", 0.4, 60) } : {}), ...(o.holes?.length ? { holes: o.holes.map((h, i) => want.flat(h, `wall's hole ${i}`)) } : {}) });
        },
        /** The under side of an arch as [x, y] points, left springing to right: for a wall's outline over it. */
        curve(span, rise) { return curve(want.number(span, "curve's span", 0.2, 60), want.number(rise, "curve's rise", 0.05, 40), 32).map(([x, y]) => [round(x), round(y)]); },
        /** The ring of wedge stones of an arch: its springings at `at` and level, `ring` thick, `deep` (z) about its middle. */
        arch(o) {
            o = options(o, 'arch', ['span', 'rise', 'ring', 'deep', 'round']);
            add('arch', common(o, 'arch', 'stone'), { span: want.number(o.span, "arch's span", 0.2, 60), rise: want.number(o.rise ?? o.span / 2, "arch's rise", 0.05, 40), ring: want.number(o.ring ?? 0.32, "arch's ring", 0.05, 3), deep: want.number(o.deep ?? 0.5, "arch's deep", 0.05, 30), seed: seedOf(o, 'arch'), ...(o.round ? { round: want.number(o.round, "arch's round", 0.4, 60) } : {}) });
        },
        /** Setts along a way: `line`, [x, y] as it rises and falls, `wide` (z) about its middle; the line is their top. */
        paving(line, o) {
            o = options(o, 'paving', ['wide', 'size', 'thick', 'plank']);
            add('paving', common(o, 'paving', 'stone'), { line: want.flat(line, "paving's line", 2), wide: want.number(o.wide ?? 2, "paving's wide", 0.1, 30), size: want.number(o.size ?? 0.2, "paving's size", 0.05, 2), thick: want.number(o.thick ?? 0.12, "paving's thick", 0.02, 1), seed: seedOf(o, 'paving'), ...(o.plank ? { plank: true } : {}) });
        },
        /** Cut from sheet, `thick` (z): an outline [x, y], and holes in it. */
        plate(outline, o) {
            o = options(o, 'plate', ['thick', 'holes']);
            add('plate', common(o, 'plate', 'oak'), { outline: want.flat(outline, "plate's outline"), holes: (o.holes ?? []).map((h, i) => want.flat(h, `plate's hole ${i}`)), thick: want.thick(o.thick ?? 0.03, "plate's thick", 0.001, 10) });
        },
        /** A skin over `rows` of points, all the rows as long as each other, seen from both its sides (make/sheet.js). */
        sheet(rows, o) {
            o = options(o, 'sheet', ['thick', 'smooth', 'torn']);
            const bad = !Array.isArray(rows) || rows.length < 2 || rows.length > 80 || rows.some((r) => !Array.isArray(r) || r.length !== rows[0].length || r.length < 2 || r.length > 80 || !Array.isArray(r[0]));
            if (bad) throw new TypeError(`sheet: give 2 to 80 rows, each a list of as many places [x, y, z], 2 to 80, as the others: [[[x,y,z], [x,y,z]], [[x,y,z], [x,y,z]]], not ${say(rows)}`);
            add('sheet', common(o, 'sheet', 'cloth'), { rows: rows.map((r, i) => r.map((p, j) => want.at(p, `sheet's row ${i}'s point ${j}`))), thick: want.thick(o.thick ?? 0.012, "sheet's thick", 0.001, 1), smooth: o.smooth !== false, torn: want.number(o.torn ?? 0, "sheet's torn", 0, 1), seed: seedOf(o, 'sheet') });
        },
        /** A place on it where another thing can be, by name: `at` is under its feet, `yaw` the way it faces there, and `seat` how high over `at` it sits, if it does (world.ride in core.js). */
        spot(name, at, o) {
            // (Told inside a part it is on that, and measured from its pivot as all else there is.)
            if (part) [at, o] = [want.at(at, `spot ${name}'s at`).map((v, i) => v + parts[part].at[i]), { ...o, part }];
            if (typeof name !== 'string' || !/^[\w -]{1,40}$/.test(name)) throw new TypeError(`spot: its name must be a word or a few, not ${say(name)}`);
            if (Object.keys(spots).length >= 24) throw new RangeError('a thing has 24 spots at most');
            for (const k of Object.keys(o ?? {})) if (!['yaw', 'seat', 'part', 'shoots', 'speed', 'way'].includes(k)) throw new TypeError(`spot has no option ${k}; it has yaw, seat, part, shoots, speed, way`);
            // (On a part, made before it, it goes where that goes.)
            if (o?.part !== undefined && !parts[o.part]) throw new Error(`spot ${name} is on the part ${say(o.part)}, and there is none of that name yet`);
            spots[name] = { at: want.at(at, `spot ${name}'s at`), yaw: want.number(o?.yaw ?? 0, `spot ${name}'s yaw`, -100, 100), ...(o?.seat === undefined ? {} : { seat: want.number(o.seat, `spot ${name}'s seat`, 0, 3) }), ...(o?.part === undefined ? {} : { part: o.part }), ...muzzleOf(name, o ?? {}, spots, want, say) };
        },
        /** A vessel, a rowing boat to a galleon (make/ship.js). Returns its heights. */
        ship(o) {
            nightly = true;
            if (part) throw new Error(`a ship is not made inside a part (${part})`);
            return ship(kit, o ?? {}, want, say);
        },
        /** A cart or a wagon whose wheels turn (make/cart.js). Returns how high its floor is and how far before it it is hitched. */
        cart(o) {
            if (part) throw new Error(`a cart is not made inside a part (${part})`);
            return cart(kit, o ?? {}, want, say);
        },
        /** A motor car, its wheels on the ground (make/car.js). Returns its heights. */
        car(o) {
            nightly = true;
            if (part) throw new Error(`a car is not made inside a part (${part})`);
            return car(kit, o ?? {}, want, say);
        },
        /** An aeroplane (make/plane.js). Returns how high its pilot's eyes are. */
        plane(o) {
            if (part) throw new Error(`a plane is not made inside a part (${part})`);
            const { style = 'prop', ...rest } = o ?? {};
            if (style !== 'prop' && style !== 'jet') throw new TypeError(`plane's style must be 'prop' or 'jet', not ${say(style)}`);
            const got = style === 'jet' ? jet(kit, rest, want, say) : plane(kit, rest, want, say);
            works = { ...works, flies: true, ...(style === 'jet' ? { tucks: true } : {}) };
            return got;
        },
        /** A helicopter (make/copter.js), which hangs from its rotor. Returns how high that is, and how long its blades are. */
        helicopter(o) {
            if (part) throw new Error(`a helicopter is not made inside a part (${part})`);
            const got = helicopter(kit, o ?? {}, want, say);
            works = { ...works, flies: true, prop: { r: got.r, blades: got.blades, rotor: true } };
            return got;
        },
        /** An airship (make/airship.js), which floats. Returns how high its top is, and its gondola's floor. */
        airship(o) {
            nightly = true;
            if (part) throw new Error(`an airship is not made inside a part (${part})`);
            const got = airship(kit, o ?? {}, want, say);
            works = { ...works, floats: true };
            return got;
        },
        /** A motorcycle or a bicycle, on its two wheels (make/bike.js). Returns how high one sits. */
        bike(o) {
            nightly = true;
            if (part) throw new Error(`a bike is not made inside a part (${part})`);
            return bike(kit, o ?? {}, want, say);
        },
        /** A train's engine, a carriage or a wagon (make/train.js). Returns how long it is. */
        train(o) {
            nightly = true;
            if (part) throw new Error(`a train is not made inside a part (${part})`);
            return train(kit, o ?? {}, want, say, { crank: (n, how) => { parts[n].crank = how; } });
        },
        /** A steam roller, a traction engine or a farm's tractor (make/tractor.js). Returns how long it is. */
        tractor(o) {
            nightly = true;
            if (part) throw new Error(`a tractor is not made inside a part (${part})`);
            return tractor(kit, o ?? {}, want, say, { crank: (n, how) => { parts[n].crank = how; }, round: (n, r) => { parts[n].r = r; } });
        },
        /** A tower crane, worked from its cab (make/crane.js). Returns { high, reach }. */
        crane(o) {
            nightly = true;
            if (part) throw new Error(`a crane is not made inside a part (${part})`);
            return crane(kit, o ?? {}, want, say);
        },
        /** A digger on its tracks, with its arm (make/digger.js). Returns how long it is. */
        digger(o) {
            nightly = true;
            if (part) throw new Error(`a digger is not made inside a part (${part})`);
            return digger(kit, o ?? {}, want, say, { round: (n, r) => { parts[n].r = r; } });
        },
        /** A fork lift (make/forklift.js): it lifts as it is driven. Returns { long, high }. */
        forklift(o) {
            nightly = true;
            if (part) throw new Error(`a forklift is not made inside a part (${part})`);
            return forklift(kit, o ?? {}, want, say);
        },
        /** A crate, a barrel or a pallet of sacks (make/forklift.js). Returns { top }. */
        goods(o) { if (part) throw new Error(`goods are not made inside a part (${part})`); return goods(kit, o ?? {}, want, say); },
        /** A cannon on its carriage, and a catapult, that are laid and fired from their seat (make/gun.js). Each returns how long it is. */
        cannon(o) { if (part) throw new Error(`a cannon is not made inside a part (${part})`); return cannon(kit, o ?? {}, want, say); },
        ballista(o) { if (part) throw new Error(`a ballista is not made inside a part (${part})`); return ballista(kit, o ?? {}, want, say); },
        catapult(o) { if (part) throw new Error(`a catapult is not made inside a part (${part})`); return catapult(kit, o ?? {}, want, say); },
        /** Rails over the ground, for a train to run on (make/rails.js). Returns how long they are. */
        rails(o) {
            if (part) throw new Error(`rails are not laid inside a part (${part})`);
            if (track) throw new Error('a thing is one line of rails: lay each as a thing of its own');
            const got = rails(kit, o ?? {}, want, say);
            track = got.track;
            return { long: got.long };
        },
        /** A wheel with its tyre, a part that turns as the thing goes (make/parts.js). Returns its part's name. */
        wheel(o) { return wheel(kit, o ?? {}, want, say, { inside: part, taken: (n) => n in parts, born: (n, more) => Object.assign(parts[n], more) }); },
        /** A propeller, a part that spins as the thing goes (make/parts.js). Returns its part's name. */
        propeller(o) { return propeller(kit, o ?? {}, want, say, { inside: part, taken: (n) => n in parts, born: (more) => { works = { ...works, ...more }; } }); },
        /** What it runs on (make/engine.js), by whose numbers it pulls and is heard. Returns its size, and where its exhaust ends. */
        engine(o) { return engine(kit, o ?? {}, want, say, { inside: part, taken: (n) => n in parts, born: (more) => { works = { ...works, ...more }; } }); },
        /** A seat, with a place to sit by the name it is given (make/parts.js). */
        seat(o) { seat(kit, o ?? {}, want, say); },
        /** A smooth hull over [z, wide, high, y] sections (make/parts.js). Returns { point(z, u, side) }: a place on it, u 0 (under it) to 1 (its top). */
        loft(sections, o) { return loft(kit, sections, o ?? {}, want, say); },
        /** A wing, or a fin (make/parts.js). */
        wing(o) { wing(kit, o ?? {}, want, say); },
        /** A hot air balloon with its basket (make/balloon.js). Returns its heights. */
        balloon(o) {
            if (part) throw new Error(`a balloon is not made inside a part (${part})`);
            return balloon(kit, o ?? {}, want, say);
        },
        /** A light: `bright` 1 is a lantern's, `reach` m; it goes with the part it is made in. */
        light(o) {
            o = options(o, 'light', ['color', 'bright', 'reach']);
            if (lights.length >= MOST.lights) throw new RangeError(`a thing has ${MOST.lights} lights at most`);
            lights.push({ ...(part ? { part } : {}), at: want.at(o.at ?? [0, 1, 0], "light's at"), color: want.light(o.color ?? [1, 0.79, 0.56], "light's color"), bright: want.number(o.bright ?? 1, "light's bright", 0, 20), reach: want.number(o.reach ?? 8, "light's reach", 0.5, 40) });
        },
        /** Smoke or steam going up from `at`, `wide` m across there and gone `tall` m up (airs.js). */
        smoke(o) {
            o = options(o, 'smoke', ['wide', 'tall', 'thick', 'dark', 'steam']);
            const steam = want.number(o.steam ?? 0, "smoke's steam", 0, 1), thick = want.number(o.thick ?? 0.7, "smoke's thick", 0.02, 3);
            air({ kind: 'smoke', at: want.at(o.at ?? [0, 0, 0], "smoke's at"), wide: want.number(o.wide ?? 0.2, "smoke's wide", 0.02, 3), tall: want.number(o.tall ?? 5, "smoke's tall", 0.2, 14), thick: round(thick * (1 - steam)), steam: round(thick * steam), dark: want.number(o.dark ?? 0.15, "smoke's dark", 0, 1) });
        },
        /** What it runs on hums, higher the faster it goes (sounds/motions.js). */
        hum(o) {
            o = known(o ?? {}, 'hum', ['pitch', 'loud'], say);
            hums = { pitch: want.number(o.pitch ?? 1, "hum's pitch", 0.3, 3), loud: want.number(o.loud ?? 1, "hum's loud", 0.1, 3) };
        },
        /** Flames standing on `at`, `wide` m across and `tall` m high, or blown that far along `way` ([x, y, z]), with the light they give. */
        fire(o) {
            o = options(o, 'fire', ['wide', 'tall', 'way']);
            let way = null;
            if (o.way) { const v = want.at(o.way, "fire's way"), l = Math.hypot(...v); if (!l) throw new RangeError("fire's way goes nowhere"); way = v.map((c) => round(c / l)); }
            const wide = want.number(o.wide ?? 0.4, "fire's wide", 0.01, 4);
            air({ kind: 'fire', at: want.at(o.at ?? [0, 0, 0], "fire's at"), wide, tall: want.number(o.tall ?? 1.6 * wide, "fire's tall", 0.02, way ? 12 : 6), ...(way ? { way } : {}) });
        },
        /** Water thrown `tall` m up from `at`, `wide` m across, that comes down `out` m round it and `falls` m under it; or over the edge of a bowl `round` m from its middle (flows.js). */
        pour(o) {
            o = options(o, 'pour', ['wide', 'tall', 'falls', 'round', 'out']);
            air({ kind: 'water', at: want.at(o.at ?? [0, 0, 0], "pour's at"), wide: want.number(o.wide ?? 0.1, "pour's wide", 0.01, 2), tall: want.number(o.tall ?? (o.round ? 0.02 : 1), "pour's tall", 0, 12), falls: want.number(o.falls ?? 0, "pour's falls", 0, 20), round: want.number(o.round ?? 0, "pour's round", 0, 10), out: want.number(o.out ?? 0.2, "pour's out", 0, 8) });
        },
        /** The light that hangs in a portal, `wide` and `tall` about its middle `at`, facing `way` (flows.js). */
        veil(o) {
            o = options(o, 'veil', ['wide', 'tall', 'way', 'color']);
            const v = want.at(o.way ?? [0, 0, 1], "veil's way"), l = Math.hypot(...v);
            if (!l) throw new RangeError("veil's way goes nowhere");
            const wide = want.number(o.wide ?? 2, "veil's wide", 0.1, 20);
            air({ kind: 'veil', at: want.at(o.at ?? [0, 1, 0], "veil's at"), wide, tall: want.number(o.tall ?? wide, "veil's tall", 0.1, 20), way: v.map((c) => round(c / l)), color: want.light(o.color ?? [0.35, 0.6, 1], "veil's color") });
        },
        /** A fountain, its water running (make/fountain.js). Returns { top }. */
        fountain(o) { if (part) throw new Error(`a fountain is not made inside a part (${part})`); return fountain(kit, o ?? {}, want, say); },
        /** A ladder from its foot `from` to where one steps off it, `to`, `wide` m; one climbs it (world/ladders.js). One that stands upright faces `yaw`. */
        ladder(o) {
            o = options(o, 'ladder', ['from', 'to', 'wide', 'rope']);
            if (part) throw new Error(`a ladder is not made inside a part (${part})`);
            const a = want.at(o.from, "ladder's from"), b = want.at(o.to, "ladder's to"), w = want.number(o.wide ?? 0.44, "ladder's wide", 0.25, 2) / 2;
            if (b[1] - a[1] < 0.5) throw new RangeError("ladder: its 'to', the top of it, must be at least 0.5 over its 'from'");
            const lean = [b[0] - a[0], b[2] - a[2]], l = Math.hypot(...lean), yaw = l > 0.1 ? Math.atan2(...lean) : want.number(o.yaw ?? 0, "ladder's yaw", -100, 100), way = [Math.sin(yaw), Math.cos(yaw)], long = Math.hypot(l, b[1] - a[1]), P = (t, s) => [a[0] + t * (b[0] - a[0]) + s * way[1], a[1] + t * (b[1] - a[1]), a[2] + t * (b[2] - a[2]) - s * way[0]];
            const look = { of: want.of(o.of, 'ladder', 'oak'), ...(o.tint ? { tint: want.tint(o.tint, "ladder's tint") } : {}) }, many = Math.max(2, Math.round(long / 0.28)), past = 1 + 0.75 / long;
            // (Its sides go on over the top, for one's hands.)
            for (const s of [-w, w]) if (o.rope) kit.tube([P(-0.02, s), P(past, s)], 0.014, { of: 'cloth', tint: [0.55, 0.46, 0.32] }); else kit.beam(P(-0.03, s), P(past, s), { wide: 0.045, thick: 0.07, ...look });
            for (let i = 0; i < many; i++) kit.beam(P((i + 0.6) / many, -w - 0.01), P((i + 0.6) / many, w + 0.01), { wide: 0.034, round: true, ...look });
            ladders.push({ from: a, to: b, way: way.map(round) });
        },
        /** A chute, or with `wire` a wire, that one slides down along `line`, its top first (make/slide.js, world/slides.js). */
        slide(o) {
            if (part) throw new Error(`a slide is not made inside a part (${part})`);
            const line = slide(kit, o ?? {}, want, say).map((p) => p.map(round));
            slides.push({ line, ...(o.wire ? { wire: true } : {}) });
        },
        playslide(o) { return playslide(kit, o ?? {}, want, say); },
        stall(o) { nightly = true; return stall(kit, o ?? {}, want, say); },
        chess(o) { return chess(kit, o ?? {}, want, say); },
        robot(o) { return robot(kit, o ?? {}, want, say); },
        walker(o) { return walker(kit, o ?? {}, want, say); },
        helter(o) { nightly = true; return helter(kit, o ?? {}, want, say); },
        zipwire(o) { return zipwire(kit, o ?? {}, want, say); },
        /** A tank (make/tank.js). Returns how high it is. */
        tank(o) { if (part) throw new Error(`a tank is not made inside a part (${part})`); return tank(kit, o ?? {}, want, say, { round: (n, r) => { parts[n].r = r; } }); },
        /** A rocket on its pad, and a jukebox (make/rocket.js). Each returns how high it is. */
        rocket(o) { if (part) throw new Error(`a rocket is not made inside a part (${part})`); return rocket(kit, o ?? {}, want, say); },
        jukebox(o) { if (part) throw new Error(`a jukebox is not made inside a part (${part})`); return jukebox(kit, o ?? {}, want, say); },
        /** A campfire with logs round it, a wishing well, a snowman and a great mushroom (make/yard.js). */
        campfire(o) { if (part) throw new Error(`a campfire is not made inside a part (${part})`); return campfire(kit, o ?? {}, want, say); },
        well(o) { if (part) throw new Error(`a well is not made inside a part (${part})`); return well(kit, o ?? {}, want, say); },
        snowman(o) { if (part) throw new Error(`a snowman is not made inside a part (${part})`); return snowman(kit, o ?? {}, want, say); },
        mushroom(o) { if (part) throw new Error(`a mushroom is not made inside a part (${part})`); return mushroom(kit, o ?? {}, want, say); },
        /** A witch's broom, a flying saucer and a go-kart (make/rides.js). */
        broom(o) { if (part) throw new Error(`a broom is not made inside a part (${part})`); return broom(kit, o ?? {}, want, say); },
        saucer(o) { if (part) throw new Error(`a saucer is not made inside a part (${part})`); return saucer(kit, o ?? {}, want, say); },
        kart(o) { if (part) throw new Error(`a kart is not made inside a part (${part})`); return kart(kit, o ?? {}, want, say); },
        /** A music box with its dancer, and an upright piano (make/music.js). Each returns how high it is. */
        musicbox(o) { if (part) throw new Error(`a music box is not made inside a part (${part})`); return musicbox(kit, o ?? {}, want, say); },
        piano(o) { if (part) throw new Error(`a piano is not made inside a part (${part})`); return piano(kit, o ?? {}, want, say); },
        /** A trampoline, and a flying carpet (make/play.js). */
        trampoline(o) { if (part) throw new Error(`a trampoline is not made inside a part (${part})`); return trampoline(kit, o ?? {}, want, say); },
        carpet(o) { if (part) throw new Error(`a carpet is not made inside a part (${part})`); return carpet(kit, o ?? {}, want, say); },
        /** A hovercraft, which goes over water as over land (make/hovercraft.js). Returns how high it is. */
        hovercraft(o) {
            if (part) throw new Error(`a hovercraft is not made inside a part (${part})`);
            const got = hovercraft(kit, o ?? {}, want, say);
            works = { ...works, skims: true };
            return got;
        },
        /** A lighthouse, and a pair of gates (make/lighthouse.js). */
        lighthouse(o) { if (part) throw new Error(`a lighthouse is not made inside a part (${part})`); nightly = true; return lighthouse(kit, o ?? {}, want, say); },
        gates(o) { if (part) throw new Error(`gates are not made inside a part (${part})`); return gates(kit, o ?? {}, want, say); },
        /** A submarine, afloat (make/submarine.js). Returns how high her tower is. */
        submarine(o) { if (part) throw new Error(`a submarine is not made inside a part (${part})`); return submarine(kit, o ?? {}, want, say); },
        /** A house in a tree, on its deck, with a ladder up to it (make/treehouse.js). Returns { deck, top }. */
        treehouse(o) { if (part) throw new Error(`a treehouse is not made inside a part (${part})`); return treehouse(kit, o ?? {}, want, say); },
        /** The thing is a four-legged animal of these proportions (make/beast.js), which walks as step() moves it. */
        beast(o) {
            if (beast) throw new Error('a thing is one beast or figure: make each a thing of its own');
            if (o?.wings && part) throw new Error(`a beast with wings is not made inside a part (${part})`);
            beast = wantBeast(o, want, say);
            if (beast.wings) Object.assign(beast.wings, wingsOn(kit, beast.wings, beastShoulders(beast)));
        },
        /** The thing goes on two legs, of these proportions (make/figure.js), and walks and takes its poses as step() says. */
        figure(o) {
            if (beast) throw new Error('a thing is one beast or figure: make each a thing of its own');
            beast = wantFigure(o, want, say);
            if (o.hat && part) throw new Error(`a figure with a hat is not made inside a part (${part})`);
            if (o.hat) beast.hat = hat(kit, o.hat, { size: beast.high * (beast.head?.size ?? 0.145), wide: beast.head?.wide ?? 1, hair: beast.hair }, want, say);
        },
        /** A bridge over the stream, along own x (make/bridge.js). Returns where its way goes. */
        bridge(o) {
            if (part) throw new Error(`a bridge is not made inside a part (${part})`);
            return bridge(kit, o ?? {}, want, say);
        },
        /** The thing is a bird of these proportions (make/bird.js), which flies and walks as step() moves it. */
        bird(o) {
            if (part) throw new Error(`a bird is not made inside a part (${part})`);
            if (flier || beast) throw new Error('a thing is one bird: make one, and copy it for a flock');
            flier = bird(kit, o ?? {}, want, say);
        },
        /** A house from its proportions (make/house.js), its door the part 'door'. Returns its heights. */
        house(o) {
            nightly = true;
            if (part) throw new Error(`a house is not made inside a part (${part})`);
            return house(kit, o ?? {}, want, say);
        },
        /** A tower or the ruin of one from its proportions (make/tower.js). Returns its heights. */
        tower(o) {
            nightly = true;
            if (part) throw new Error(`a tower is not made inside a part (${part})`);
            return tower(kit, o ?? {}, want, say);
        },
        /** A merry-go-round (make/carousel.js). Returns its heights and how many horses it has. */
        carousel(o) {
            nightly = true;
            if (part) throw new Error(`a carousel is not made inside a part (${part})`);
            return carousel(kit, o ?? {}, want, say);
        },
        /** A fair's big wheel (make/ferris.js). Returns its heights and how many cars hang on it. */
        ferris(o) {
            nightly = true;
            if (part) throw new Error(`a ferris wheel is not made inside a part (${part})`);
            return ferris(kit, o ?? {}, want, say);
        },
        /** A garden swing, or a row of them (make/swing.js). Returns how high its beam is, and how many seats it has. */
        swing(o) {
            if (part) throw new Error(`a swing is not made inside a part (${part}): its seats are some`);
            return swing(kit, o ?? {}, want, say);
        },
        /** A fair's swing boat (make/swing.js). Returns how high it hangs, how long it is, and how many seats it has. */
        swingboat(o) {
            nightly = true;
            if (part) throw new Error(`a swingboat is not made inside a part (${part})`);
            return swingboat(kit, o ?? {}, want, say);
        },
        /** A chair, a bench or a rocking chair (make/chair.js). Returns how high its seat is, and how many sit on it. */
        chair(o) {
            if (part) throw new Error(`a chair is not made inside a part (${part}): make one with kit.seat there`);
            return chair(kit, o ?? {}, want, say);
        },
        /** A clock that tells the valley's hour (make/clock.js). Returns how high its face is, and how many it has. */
        clock(o) {
            nightly = true;
            if (part) throw new Error(`a clock is not made inside a part (${part}): its hands are some`);
            return clock(kit, o ?? {}, want, say);
        },
        /** A mill at the stream with its wheel in it (make/watermill.js). Returns its heights, and which bank it is on. */
        watermill(o) {
            nightly = true;
            if (part) throw new Error(`a watermill is not made inside a part (${part})`);
            return watermill(kit, o ?? {}, want, say);
        },
        /** A windmill (make/mill.js). Returns its heights, and how long its sails are. */
        mill(o) {
            if (part) throw new Error(`a mill is not made inside a part (${part})`);
            return mill(kit, o ?? {}, want, say);
        },
        /** A castle with its walls,towers, gates and keep, or the ruin of one (make/castle.js). Returns its heights. */
        castle(o) {
            nightly = true;
            if (part) throw new Error(`a castle is not made inside a part (${part})`);
            return castle(kit, o ?? {}, want, say);
        },
        /** A table with its benches and what is laid on it (make/table.js). Returns how high it is and how many seats it has. */
        table(o) {
            if (part) throw new Error(`a table is not made inside a part (${part})`);
            return table(kit, o ?? {}, want, say);
        },
        /** One thing to eat or drink, standing on `at` (make/table.js). */
        food(kind, o) { food(kit, kind, o ?? {}, want, say); },
        /** A tree of any kind, every leaf of it (make/plants.js). Returns { top, bough }: how high it is, and where something can hang. */
        tree(o) { return tree(kit, o ?? {}, want, say, add); },
        /** Flowers over a piece of ground (make/plants.js). Returns { spots }: where some of them bloom. */
        flowers(o) { return flowers(kit, o ?? {}, want, say, add); },
        /** Bees, butterflies, dragonflies or fireflies (make/swarm.js): a part of their own. */
        swarm(o) { return swarm(kit, o ?? {}, want, say, add, { inside: part, taken: (n) => n in parts, born: (n, when) => { parts[n].when = when; } }); },
        /** Paper lanterns or flags on a line between posts (make/string.js). Returns how high it is and where each hangs. */
        string(o) {
            if (part) throw new Error(`a string of lanterns is not made inside a part (${part})`);
            nightly ||= o?.hang !== 'flags';
            return string(kit, o ?? {}, want, say);
        },
        /** One of `list`, by chance. */
        pick(list) { if (!Array.isArray(list) || !list.length) throw new TypeError(`pick: give it a list to pick from, not ${say(list)}`); return list[Math.floor(chance() * list.length)]; },
        /** A staff, a wand, crystals, a cauldron, an orb, a circle of runes, a gong or a target (make/magic.js). Returns where its spells come from, its place 'tip', and the name of what of it moves. */
        magic(o) {
            const got = magic(kit, o ?? {}, want, say, { inside: part, taken: (n) => n in parts, chance, crystal: (m, c) => add('crystal', { ...c, of: 'crystal' }, m) });
            if (!part && !spots.tip) kit.spot('tip', got.tip);
            return got;
        },
        /** A chest whose lid, the part 'lid', opens (make/chest.js). Returns { inside }. */
        chest(o) {
            if (part) throw new Error(`a chest is not made inside a part (${part}): its lid is one`);
            return chest(kit, o ?? {}, want, say, { name: 'lid' });
        },
        /** What a figure plays: a lute, a fiddle or a drum (make/lute.js). */
        lute(o) { return lute(kit, o ?? {}, beast, want, say); },
        /** A fence along the [x, z] points of `line`, over the ground (make/fence.js). */
        fence(line, o) { return fence(kit, line, o ?? {}, want, say, { inside: part, taken: (n) => n in parts }); },
        /** A path of flat stones over the ground, through the [x, z] points of `line` (make/path.js). Returns how long it is. */
        path(line, o) {
            if (part) throw new Error(`a path is not made inside a part (${part})`);
            return path(kit, line, o ?? {}, want, say);
        },
        /** A heap of coins, lumps or logs (make/heap.js). Returns how high its top is. */
        heap(o) {
            if (part) throw new Error(`a heap is not made inside a part (${part})`);
            return heap(kit, o ?? {}, want, say);
        },
        /** A lantern that shines, on a post or hung by its ring (make/lantern.js). Returns its part's name and where its flame is. */
        lantern(o) { nightly = true; return lantern(kit, o ?? {}, want, say, { inside: part, taken: (name) => name in parts }); },
        /** A piece that can move: what `make` makes is about its pivot `at`, and step() moves it as me.parts[name]. */
        part(name, o, make) {
            if (typeof o === 'function') [o, make] = [{}, o];
            if (typeof name !== 'string' || !/^[\w -]{1,40}$/.test(name)) throw new TypeError(`part: its name must be a word or a few, not ${say(name)}`);
            if (typeof make !== 'function') throw new TypeError(`part ${name}: give a function that makes it`);
            if (part) throw new Error(`part ${name} is inside part ${part}; parts do not hold parts`);
            if (parts[name]) throw new Error(`there are two parts called ${name}`);
            if (Object.keys(parts).length >= MOST.parts) throw new RangeError(`a thing has ${MOST.parts} moving parts at most`);
            parts[name] = { at: want.at(o?.at ?? [0, 0, 0], `part ${name}'s at`) };
            const lever = leverOf(name, o ?? {}, parts, levers, want, say);
            if (lever) parts[name].lever = lever;
            part = name;
            try { make(kit); } finally { part = null; }
        },
    };
    // (What is told of one piece in two objects, kit.heap({ kind }, { at }), is told of it all the same.)
    const plain = (v) => v && typeof v === 'object' && !Array.isArray(v);
    for (const [name, make] of Object.entries(kit)) {
        const last = typeof make === 'function' ? make.length - 1 : -1;
        if (last >= 0) kit[name] = (...a) => make(...(a.length > last + 1 && a.slice(last).every(plain) ? [...a.slice(0, last), Object.assign({}, ...a.slice(last))] : a));
    }
    // (What goes wrong within one that is made of others is told as of it, from where it was
    // called: whoever wrote the call has never heard of the beam inside, and an error's
    // trace does not reach back through many of them to the line.)
    let depth = 0;
    const within = new WeakSet();
    for (const [name, make] of Object.entries(kit)) if (typeof make === 'function' && !['part', 'ground', 'chance', 'pick'].includes(name)) kit[name] = (...a) => {
        depth++;
        try { return make(...a); } catch (e) {
            if (depth > 1) { if (e && typeof e === 'object') within.add(e); throw e; }
            if (!within.has(e)) throw e;
            throw new e.constructor(`kit.${name}, as it was asked for: ${e.message}`);
        } finally { depth--; }
    };
    // (A maker that is not there says which are.)
    const told = new Proxy(kit, { get(k, name) { if (name in k || typeof name === 'symbol') return k[name]; throw new TypeError(`kit has no ${name}; it has ${Object.keys(k).join(', ')}`); } });
    return { kit: told, recipe: () => ({ makes, lights, parts, ...(Object.keys(levers).length ? { levers } : {}), ...(airs.length ? { airs } : {}), ...(hums ? { hums } : {}), ...(slides.length ? { slides } : {}), ...(ladders.length ? { ladders } : {}), ...(beast ? { beast } : {}), ...(flier ? { bird: flier } : {}), ...(works ? { works: worksOf(works) } : {}), ...(nightly ? { nightly } : {}), ...(track ? { track } : {}), ...(Object.keys(spots).length ? { spots } : {}) }) };
}

const ofGrid = (m, size) => {
    const s = { p: [], n: [], q: [], i: Array.from(m.indices) };
    for (let k = 0; k < m.positions.length; k++) { s.p.push(m.positions[k] * size); s.n.push(m.normals[k]); s.q.push(m.positions[k] * size); }
    return s;
};
const egg = (size, nu = 40, nv = 24) => {
    const s = { p: [], n: [], q: [], i: [] }, unit = (v) => { const l = Math.hypot(...v); return v.map((c) => c / l); };
    for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) {
        const a = i / nu * 2 * Math.PI, b = j / nv * Math.PI, d = [Math.sin(b) * Math.cos(a), Math.cos(b), Math.sin(b) * Math.sin(a)], p = d.map((c, k) => c * size[k]);
        s.p.push(...p); s.n.push(...unit(d.map((c, k) => c / size[k]))); s.q.push(...p);
    }
    for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) { const a = j * (nu + 1) + i, b = a + nu + 1; s.i.push(a, b, a + 1, b, b + 1, a + 1); }
    return s;
};
/** `shape`, made along y from 0, laid from `a` to `b`. */
function laid(shape, a, b) {
    const d = b.map((v, i) => v - a[i]), flat = Math.hypot(d[0], d[2]);
    return put(shape, a, { tilt: Math.atan2(flat, d[1]), yaw: flat > 1e-6 ? Math.atan2(d[0], d[2]) : 0 });
}

/** How far `p` is from the skin of `limb` (below 0 inside it). */
function offLimb(limb, p) {
    let least = 1e9;
    for (let k = 0; k < Math.max(1, limb.length - 1); k++) {
        const a = limb[k], b = limb[k + 1] ?? a, d = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], l = d[0] * d[0] + d[1] * d[1] + d[2] * d[2];
        const t = l ? Math.max(0, Math.min(1, ((p[0] - a[0]) * d[0] + (p[1] - a[1]) * d[1] + (p[2] - a[2]) * d[2]) / l)) : 0;
        least = Math.min(least, Math.hypot(p[0] - a[0] - t * d[0], p[1] - a[1] - t * d[1], p[2] - a[2] - t * d[2]) - a[3] - t * (b[3] - a[3]));
    }
    return least;
}
/** Limbs run together, by the engine's own hand (bro.creature.flesh): a shape for each colour of it, { tint } if it is a mark's. */
function flesh({ limbs, cuts, marks, melt, fine = 110 }) {
    const parts = [], least = [1e9, 1e9, 1e9], most = [-1e9, -1e9, -1e9];
    for (const [of, cut] of [[limbs, false], [cuts, true]]) for (const limb of of) for (let k = 0; k < Math.max(1, limb.length - 1); k++) {
        const a = limb[k], b = limb[k + 1] ?? [a[0], a[1], a[2] + 1e-3, a[3]];
        parts.push({ a: a.slice(0, 3), b: b.slice(0, 3), ra: a[3], rb: b[3], bone: 0, ...(cut ? { cut: true } : {}) });
        if (!cut) for (const e of [a, b]) for (let i = 0; i < 3; i++) { least[i] = Math.min(least[i], e[i] - e[3]); most[i] = Math.max(most[i], e[i] + e[3]); }
    }
    // (As fine as it needs for its size: some hundred cells along it, or `fine`.)
    const cell = Math.max(0.0025, Math.max(...most.map((v, i) => v - least[i])) / fine), { positions: p, normals: n, indices } = bro.creature.flesh(parts, { cell, melt });
    const kinds = [null, ...marks.map((m) => m.tint)].map((tint) => ({ tint, p: [], n: [], q: [], i: [], at: new Map() }));
    const near = [0, 0, 0];
    for (let t = 0; t < indices.length; t += 3) {
        for (let k = 0; k < 3; k++) near[k] = (p[3 * indices[t] + k] + p[3 * indices[t + 1] + k] + p[3 * indices[t + 2] + k]) / 3;
        // (The last mark that has it.)
        let kind = kinds[0];
        for (const [m, { on }] of marks.entries()) if (offLimb(on, near) < 0) kind = kinds[m + 1];
        for (let c = 0; c < 3; c++) {
            const v = indices[t + c];
            let own = kind.at.get(v);
            if (own === undefined) {
                kind.at.set(v, own = kind.p.length / 3);
                const x = p[3 * v], y = p[3 * v + 1], z = p[3 * v + 2];
                kind.p.push(x, y, z); kind.n.push(n[3 * v], n[3 * v + 1], n[3 * v + 2]);
                // (Laid along it, so that its hair lies back, and never edge on.)
                kind.q.push(z + 0.25 * x, y + 0.45 * Math.abs(x), x);
            }
            kind.i.push(own);
        }
    }
    return kinds.filter((k) => k.i.length);
}

/**
 * Into how many sides what is round and `r` m across its half is cut, at least `least` and at most `most`: so
 * many that it is nowhere flatter than it should be by more than a fifth of a millimetre and the 300th part of it.
 */
const roundIn = (r, least, most) => Math.max(least, Math.min(most, Math.ceil(Math.PI / Math.acos(Math.max(0, 1 - (0.0002 + 0.003 * r) / Math.max(r, 1e-4))))));
/** The angle between `a` and `b`. */
const apart = (a, b) => { const l = Math.hypot(...a) * Math.hypot(...b); return l < 1e-12 ? 0 : Math.acos(Math.max(-1, Math.min(1, (a[0] * b[0] + a[1] * b[1] + a[2] * b[2]) / l))); };

/** What each maker's line in a recipe comes to: [shapes, mortar], a shape of its piece's own tint unless it has one. */
const SHAPES = {
    box({ size: [w, h, d], ease, of }) {
        const s = board(w, h, d, { ease: Math.min(ease, w / 3, h / 3, d / 3), ...(of === 'thatch' ? { grain: 'x' } : {}) });
        // (Straw lies down the slope of a roof, or down what stands.)
        if (of === 'thatch' && h < d) for (let v = 0; v < s.q.length; v += 3) [s.q[v + 1], s.q[v + 2]] = [s.q[v + 2], s.q[v + 1]];
        return [[s]];
    },
    beam({ from, to, wide, thick, round: log }) {
        const long = Math.hypot(...to.map((v, i) => v - from[i])), ease = Math.min(0.012, wide * 0.12, thick * 0.12);
        return [[laid(log ? turned([[0, 0], [wide / 2 - ease, 0], [wide / 2, ease], [wide / 2 * 0.97, long / 2], [wide / 2, long - ease], [wide / 2 - ease, long], [0, long]], roundIn(wide / 2, 8, 32)) : put(board(wide, long, thick, { ease, grain: 'y' }), [0, long / 2, 0]), from, to)]];
    },
    tube({ points, radius, closed }) {
        // (Eased through its points, so that a few are enough.)
        const fine = [], radii = [], n = points.length, of = (k) => points[closed ? (k + n) % n : Math.max(0, Math.min(n - 1, k))], rOf = (k) => (Array.isArray(radius) ? radius[closed ? (k + n) % n : Math.max(0, Math.min(n - 1, k))] : radius);
        for (let k = 0; k < (closed ? n : n - 1); k++) {
            const [a, b, c, d] = [of(k - 1), of(k), of(k + 1), of(k + 2)], on = c.map((v, i) => v - b[i]), r = Math.max(rOf(k), rOf(k + 1));
            // (In as many steps as it bends there, till a step is off the curve by no more than a tenth of how thick it is.)
            const bends = apart(c.map((v, i) => v - a[i]), on) + apart(on, d.map((v, i) => v - b[i])), each = Math.max(1, Math.min(n > 60 ? 2 : 6, Math.ceil(Math.max(bends / 0.3, Math.sqrt(Math.hypot(...on) * bends / 8 / (0.0004 + 0.1 * r))))));
            for (let j = 0; j < each; j++) {
                const t = j / each;
                fine.push(b.map((_, i) => 0.5 * (2 * b[i] + (c[i] - a[i]) * t + (2 * a[i] - 5 * b[i] + 4 * c[i] - d[i]) * t * t + (3 * b[i] - a[i] - 3 * c[i] + d[i]) * t * t * t)));
                radii.push(rOf(k) + (rOf(k + 1) - rOf(k)) * t);
            }
        }
        if (!closed) { fine.push(of(n - 1)); radii.push(rOf(n - 1)); }
        return [[wire(fine, (t) => radii[Math.min(radii.length - 1, Math.round(t * (radii.length - 1)))], roundIn(Math.max(...radii), 6, Math.max(...radii) > 0.12 ? 24 : 16), closed)]];
    },
    turned: ({ profile }) => [[turned(profile, roundIn(Math.max(...profile.map(([r]) => r)), 10, 48))]],
    ball({ size }) { const n = Math.ceil(0.8 * roundIn(Math.max(...size), 12, 60)); return [[egg(size, n, Math.ceil(0.55 * n))]]; },
    flesh: (m) => [flesh(m)],
    rock: ({ size, worn, seed }, plain) => [[ofGrid(stoneMesh(seed, worn, Math.max(6, Math.round((size > 0.5 ? 40 : size > 0.3 ? 22 : 12) * [1, 0.6, 0.4, 0.25][plain])), null, size), size / 2)]],
    wall(m, plain) { const how = { ...m, course: m.course * [1, 1.3, 1.7, 2.3][plain] }, { stones, mortar } = m.round ? roundWall(m.outline, m.thick, m.round, how) : wall(m.outline, m.thick, how); return [stones, mortar]; },
    arch(m) { const ring = arch(m.span, m.rise, m.ring, m.deep, m); return [m.round ? ring.map((s) => bent(s, m.round)) : ring]; },
    crystal: (m) => [[crystalOf(m)]],
    limbs: (m) => [[limbsOf(m)]],
    leaves: (m) => [[leavesOf(m)]],
    blooms: (m) => [bloomsOf(m)],
    swarm: (m) => [swarmOf(m, (c) => want.color(c, 'tint'))],
    sheet: (m) => [[sheetOf(m)]],
    paving: (m) => [paving(m.line, m.wide, m)],
    plate: ({ outline, holes, thick }) => [[plate([outline, ...holes], thick, { ease: Math.min(0.004, thick / 4) })]],
};

/** Growing arrays of numbers, for meshes of some hundred thousand corners. */
class Heap {
    constructor(Kind) { this.a = new Kind(1 << 14); this.n = 0; }
    room(more) { if (this.n + more > this.a.length) { const b = new this.a.constructor(Math.max(this.a.length * 2, this.n + more)); b.set(this.a); this.a = b; } }
    get done() { return this.a.slice(0, this.n); }
}

/**
 * The meshes of a recipe: { groups: [{ part, at, tint, hair, data }], triangles,
 * spans: for each make, what it has of them, [[group, corners from, to, indices from, to]] },
 * a group for each moving part (null: what stands still), tint and length of hair (m). `data` is as
 * Mesh takes it, its colour as shaders/stuff.bk reads it: the matter's number,
 * the third of where it lies in its piece, and the piece's own number.
 */
export function build(recipe) {
    // (What would be too much of it is made again of larger stones and plainer rocks.)
    for (let plain = 0; ; plain++) { const made = meshed(recipe, plain); if (made) return made; }
}
const PLAINEST = 3;

/** build()'s, its stones and rocks the plainer the greater `plain` is; null if it is too much and can be plainer. */
function meshed({ makes, parts }, plain) {
    const groups = new Map(), spans = [];
    let triangles = 0, number = 0;
    const cost = {}, strewn = makes.filter((m) => m.make === 'rock').length > 40 ? 1 : 0;
    // (Not if what cannot be made plainer is too much by itself.)
    const over = () => triangles > MOST.triangles && plain < PLAINEST && triangles - (cost.wall?.of ?? 0) - (cost.rock?.of ?? 0) <= MOST.triangles;
    for (const m of makes) {
        const mine = [];
        spans.push(mine);
        if (over()) return null;
        const [shapes, mortar] = SHAPES[m.make](m, m.make === 'rock' ? Math.min(PLAINEST, plain + strewn) : plain);
        for (const [shape, of] of [...shapes.map((s) => [s, MATTERS[m.of].number]), ...(mortar ? [[mortar, MATTERS.mortar.number]] : [])]) {
            // (What is seen through is drawn by itself.)
            const tint = shape.tint ?? m.tint ?? null, hair = m.hair ?? 0, clear = of === MATTERS.pane.number ? MATTERS.pane.clear : 0, key = `${m.part ?? ''}|${tint ?? ''}|${hair}|${clear}`;
            if (!groups.has(key)) groups.set(key, { part: m.part ?? null, at: m.part ? parts[m.part].at : [0, 0, 0], tint, hair, clear, p: new Heap(Float32Array), n: new Heap(Float32Array), uv: new Heap(Float32Array), c: new Heap(Float32Array), i: new Heap(Uint32Array) });
            const g = groups.get(key);
            const { p, n, q, i } = put(shape, m.at, m), count = p.length / 3, from = g.p.n / 3, own = ((shape.twin ? number : ++number) * 0.618034) % 1;
            triangles += i.length / 3;
            const c = cost[m.make] ??= { n: 0, of: 0, last: null };
            if (c.last !== m) { c.last = m; c.n++; }
            c.of += i.length / 3;
            g.p.room(3 * count); g.n.room(3 * count); g.uv.room(2 * count); g.c.room(4 * count); g.i.room(i.length);
            mine.push([[...groups.keys()].indexOf(key), from, from + count, g.i.n, g.i.n + i.length]);
            g.p.a.set(p, g.p.n); g.n.a.set(n, g.n.n);
            for (let v = 0; v < count; v++) { g.uv.a[g.uv.n++] = q[3 * v]; g.uv.a[g.uv.n++] = q[3 * v + 1]; g.c.a[g.c.n++] = of; g.c.a[g.c.n++] = q[3 * v + 2]; g.c.a[g.c.n++] = own; g.c.a[g.c.n++] = 1; }
            g.p.n += 3 * count; g.n.n += 3 * count;
            for (let t = 0; t < i.length; t += 3) {
                const [a, b, c] = [3 * i[t], 3 * i[t + 1], 3 * i[t + 2]];
                // (Each wound the way its corners face.)
                const ux = p[b] - p[a], uy = p[b + 1] - p[a + 1], uz = p[b + 2] - p[a + 2], wx = p[c] - p[a], wy = p[c + 1] - p[a + 1], wz = p[c + 2] - p[a + 2];
                const on = (uy * wz - uz * wy) * (n[a] + n[b] + n[c]) + (uz * wx - ux * wz) * (n[a + 1] + n[b + 1] + n[c + 1]) + (ux * wy - uy * wx) * (n[a + 2] + n[b + 2] + n[c + 2]);
                g.i.a[g.i.n++] = from + a / 3; g.i.a[g.i.n++] = from + (on < 0 ? c : b) / 3; g.i.a[g.i.n++] = from + (on < 0 ? b : c) / 3;
            }
        }
    }
    if (over()) return null;
    // (Told by what it went on, so that whoever made it knows what to have fewer of.)
    if (triangles > MOST.triangles) throw new RangeError(`a thing is drawn with ${MOST.triangles} triangles at most, and this takes ${triangles}: ${Object.entries(cost).sort((a, b) => b[1].of - a[1].of).slice(0, 3).map(([make, { n, of }]) => `${of} for its ${n} ${make}${n > 1 ? 's' : ''}`).join(', ')}. Have fewer of those, or simpler, or make some of it a thing of its own`);
    return {
        triangles, spans,
        groups: [...groups.values()].map(({ part, at, tint, hair, clear, p, n, uv, c, i }) => ({ part, at, tint, hair, clear, data: { positions: p.done, normals: n.done, uvs: uv.done, colors: c.done, indices: i.done } })),
    };
}
