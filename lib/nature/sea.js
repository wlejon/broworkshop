// sea.js — a sea, from the sand it runs up to the horizon: a swell from far
// off, in sets (swell.bk); the wind's own waves on it (chop.bk); and by the
// shore the water as it goes over the place's own bed, breaking and running
// up the beach and back (surf.bk). All of it is worked out on the GPU each
// frame, and drawn by sea.bk in tiles, finer the nearer (quads.js).
import { grid, hook, kernels } from "/lib/nature/build.js";
import { createChop } from "/lib/nature/chop.js";
import { quadsAbout } from "/lib/nature/quads.js";
import { random } from "/lib/nature/noise.js";

const REACH = 20480, LEVELS = 15, TILE = 32, CAPACITY = 1400;
/** The widths of the wind's waves' patches, m: none a multiple of another, nor near it. */
const SIDES = [61.3, 13.7, 3.07];
/**
 * What the water by the shore is moved on by, s, whatever the frames are: steps
 * that kept time with them would push its finest ripples as one pushes a swing.
 * How many parts of the shore are told of, and how often, s.
 */
const STEP = 1 / 110, PARTS = 64, TELL = 0.07;

/**
 * The sea over `laying`'s land (around.js), coming in toward +z. `grid` is
 * the water worked out by the shore: { x, z (its corner), nx, nz, cell (m) };
 * its far edge, at `z`, is to be in water swell.bk's DEPTH deep or more (a deeper bed is taken as that deep).
 * `swell`: { height (m, of its greater waves from trough to crest), period
 * (s), heading (radians off +z) }. `wind`: the same of the wind's waves'
 * { length (m), heading }. Gives { node, update(dt, eye, breeze), shore (what
 * a hook of the land's reads it by: uniforms and textures), breakers (the
 * crests that are going over, breakers.bk's, for lip.js and spray.js), parts
 * and edgeAt (how it breaks along the shore, and how far up it has run) }.
 */
export async function createSea(scene, laying, { grid: { x, z, nx, nz, cell }, swell, wind }) {
    const { land } = laying, [chop, surf, laces, breaking] = await Promise.all([createChop({ sides: SIDES, ...wind }), ...['surf', 'lace', 'breakers'].map((n) => kernels(n))]);
    const buffer = (bytes) => bro.kernel.createBuffer(bytes), k = (m, name) => m.kernel(`k_${name}`);

    // The swell: four trains, near enough alike that sets come and go.
    const rnd = random(1207), G = 9.81, DEPTH = 4.2;
    const trains = [[1, 0, 0.34], [1.09, 0.2, 0.25], [0.93, -0.24, 0.25], [1.27, 0.07, 0.16]].map(([quick, off, share]) => {
        const w = 2 * Math.PI / swell.period * quick, n = w / Math.sqrt(G * DEPTH), h = swell.heading + off;
        return { w, n: [n * Math.sin(h), n * Math.cos(h)], high: share * swell.height / 2 / 0.6, at: rnd() * 6.283 };
    });
    const trainsAt = (time, much) => Object.fromEntries(trains.map((t, i) => ['abcd'[i], [...t.n, t.high * much, (t.at + t.w * time) % (2 * Math.PI)]]));

    // The water by the shore.
    const cells = nx * nz, size = [nx, nz], where = { nx, nz, cell, corner: [x + cell / 2, z + cell / 2] };
    const bed = buffer(4 * cells), flux = buffer(8 * cells), shown = buffer(48 * cells), heard = buffer(16 * PARTS);
    let now = buffer(16 * cells), next = buffer(16 * cells), spume = buffer(16 * cells), spumed = buffer(16 * cells), brim = buffer(16 * cells), brimmed = buffer(16 * cells);
    k(surf, 'bed').dispatch(size, land.worn, bed, where);
    k(surf, 'still').dispatch(size, bed, now, where);
    k(surf, 'dry').dispatch(cells, brim);
    const push = k(surf, 'push'), fill = k(surf, 'fill'), froth = k(surf, 'spume'), edge = k(surf, 'brim'), show = k(surf, 'show'), hear = k(surf, 'hear');
    // The crests that break in it: room for SLOTS in each of its columns, of WORDS vec4s.
    const SLOTS = 4, WORDS = 3, follow = k(breaking, 'follow');
    let crests = buffer(16 * nx * SLOTS * WORDS), followed = buffer(16 * nx * SLOTS * WORDS);
    k(breaking, 'none').dispatch(nx * SLOTS * WORDS, crests);
    /** s of `time` the water by the shore has not been moved on by yet. */
    let since = 0;
    const run = (dt, much) => {
        for (since += dt; since >= STEP; since -= STEP) {
            push.dispatch(size, bed, now, flux, next, where, STEP);
            fill.dispatch(size, bed, next, now, flux, where, STEP, trainsAt(time - since + STEP, much));
        }
        froth.dispatch(size, bed, now, spume, crests, spumed, where, dt);
        [spume, spumed] = [spumed, spume];
        edge.dispatch(size, bed, now, brim, brimmed, where, dt, since);
        [brim, brimmed] = [brimmed, brim];
        show.dispatch(size, bed, now, brim, spume, shown, where);
        follow.dispatch(nx, shown, crests, followed, where, dt);
        [crests, followed] = [followed, crests];
    };

    const lace = buffer(8 * laces.consts.N ** 2);
    k(laces, 'lace').dispatch([laces.consts.N, laces.consts.N], lace);
    const laceMap = new Float32Array(2 * laces.consts.N ** 2);
    lace.read(laceMap);
    lace.destroy();
    const net = { data: laceMap, width: laces.consts.N, height: laces.consts.N, channels: 2, repeat: true, mipmap: true, format: 'unorm8' };

    const node = scene.createInstancedMesh({
        name: 'sea', mesh: grid(TILE, TILE, (u, v, o) => { o.p[0] = u; o.p[2] = v; }), capacity: CAPACITY,
        color: [0.04, 0.05, 0.05, 0.5], roughness: 0.04, castsShadow: false, restless: true,
    });
    const shore = {
        uniforms: { shore_corner: [x, z], shore_size: [nx * cell, nz * cell], shore_sides: SIDES },
        textures: {
            surf: { buffer: shown, width: nx, height: nz, layers: 3, channels: 4 }, lace: net,
            lean: chop.maps.lean,
        },
    };
    await hook(node, 'sea', { ...trainsAt(0, 1), corner: [x, z], size: shore.uniforms.shore_size, sides: SIDES, cells: TILE, over: 2, stir: 1, along: [0, 1] }, {
        ...shore.textures,
        lie: chop.maps.lie,
    });
    node.setShaderBuffer('breakers', crests);
    node.setCullBounds([-REACH, -8, -REACH], [REACH, 8, REACH]);

    // (Squares that lie wholly inland have no sea in them.)
    const wet = new Map(), { landAt, REACH: FAR } = land;
    const wants = (x0, z0, side) => {
        if (side > 400 || x0 + side < -FAR || x0 > FAR || z0 + side < -FAR) return z0 < FAR;
        if (z0 > FAR) return false;
        const id = `${side},${x0},${z0}`;
        if (!wet.has(id)) {
            let low = false;
            const n = side > 60 ? 8 : 4;
            for (let i = 0; i <= n && !low; i++) for (let j = 0; j <= n && !low; j++) low = landAt(x0 + side * i / n, z0 + side * j / n) < 1.4;
            wet.set(id, low);
        }
        return wet.get(id);
    };
    // What each crest was when last looked at: vec4s of its front, height, how far it falls and for how long it has.
    let looked = null, crestsNow = null, crestsAge = null, down = [];
    const lookAtCrests = () => {
        if (looked?.ready) {
            looked.read(crestsNow); looked.release(); looked = null;
            for (let i = 0; i < nx * SLOTS; i++) {
                const at = 4 * WORDS * i, tall = crestsNow[at + 2], age = crestsNow[at + 3], due = Math.sqrt(2 * Math.max(tall, 0.05) / G);
                if (age >= due && crestsAge[i] >= 0 && crestsAge[i] < due) down.push([where.corner[0] + Math.floor(i / SLOTS) * cell, crestsNow[at], tall]);
                crestsAge[i] = age;
            }
        }
        looked ??= crests.readLater();
    };
    const rows = new Float32Array(16 * CAPACITY), balls = new Float32Array(4 * CAPACITY), spheres = buffer(16 * CAPACITY);
    let was = [NaN, NaN, NaN], time = 0, told = 0, asked = null;
    const lay = (eye) => {
        if (Math.hypot(eye[0] - was[0], eye[1] - was[1], eye[2] - was[2]) < 0.02) return;
        was = [...eye];
        const over = Math.max(0.1, Math.abs(eye[1]));
        node.setShaderUniform('over', over);
        let n = 0;
        quadsAbout(eye, over, { reach: REACH, levels: LEVELS, wants }, (level, i, j, side, x0, z0) => {
            if (n >= CAPACITY) return;
            rows.set([1, 0, 0, x0, 0, 1, 0, 0, 0, 0, 1, z0, 0, side, x0, z0], 16 * n);
            balls.set([x0 + side / 2, 0, z0 + side / 2, side * 0.72 + 3], 4 * n);
            n++;
        });
        node.setInstances(rows.subarray(0, 16 * n));
        spheres.write(balls.subarray(0, 4 * n));
        node.setInstanceCullSpheres(spheres);
        node.tiles = n;
    };

    const made = {
        node, shore,
        /** buffer() is this frame's; `corner` is the middle of the first column's first cell. */
        breakers: { buffer: () => crests, columns: nx, slots: SLOTS, cell, corner: where.corner },
        /** How full the swell runs: 1 as it was asked for. */
        fullness: 1,
        /** Along the shore from its -x end, by fours: how hard it breaks, how the wash runs, the z it breaks at, the z the water has run up to. */
        parts: new Float32Array(4 * PARTS),
        /** The x in the middle of part i. */
        partAt: (i) => x + (i + 0.5) * nx * cell / PARTS,
        /** The z the water has run up to at x1. */
        edgeAt(x1) {
            const u = Math.max(0, Math.min(PARTS - 1.001, (x1 - x) / (nx * cell) * PARTS - 0.5)), i = Math.floor(u), t = u - i;
            return made.parts[4 * i + 3] * (1 - t) + made.parts[4 * i + 7] * t;
        },
        /** Where the lip of a wave has come down since this was last asked: [x, z, how far it fell (m)] for each column of the water. It is looked for from the first asking on. */
        fallen() {
            if (!crestsNow) { crestsNow = new Float32Array(4 * nx * SLOTS * WORDS); crestsAge = new Float32Array(nx * SLOTS).fill(-1); }
            const got = down; down = [];
            return got;
        },
        lay,
        update(dt, breeze) {
            if (dt <= 0) return;
            time += dt;
            const stir = Math.min(1.5, 0.3 + 0.75 * breeze.strength);
            run(Math.min(dt, 0.1), made.fullness);
            chop.blow(time);
            node.setShaderBuffer('breakers', crests);
            for (const [name, v] of Object.entries({ ...trainsAt(time, made.fullness), stir, along: breeze.way })) node.setShaderUniform(name, v);
            if (asked?.ready) { asked.read(made.parts); asked.release(); asked = null; }
            if (!asked && time - told > TELL) { told = time; hear.dispatch(PARTS, spume, heard, where, PARTS); asked = heard.readLater(); }
            if (crestsNow) lookAtCrests();
        },
        /** Let the sea run for `s` seconds before it is seen. */
        settle(s) { for (let t = 0; t < s; t += 0.05) { time += 0.05; run(0.05, 1); } },
    };
    return made;
}
