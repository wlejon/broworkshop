// heap.js — a farm's brush pile: dead branches, forked, thrown on a heap from
// all round it, each lying where it fell, on the ground or on the others.
import { mulberry } from "/app/pile.js";

/**
 * A farm's brush pile at `at`, about `radius` m round, of `count` pieces: a
 * winter's prunings and fallen limbs. A branch is a stem (crooked: two
 * pieces, if long) and its side limbs, some with twigs of their own, a piece
 * each. Each is thrown in butt first from the heap's edge, its tip toward
 * the middle, set down where it first touches the ground or the branches
 * already there, and let go: a rigid body (its pieces boxes), it tips,
 * slides and rolls in a world of the heap's own until it lies still, held
 * where its supports bracket its weight. A few are thrown between settlings.
 * The heap's height is what its branches, propped on their limbs, make.
 * First in the list, `lights` handfuls of dry twigs pushed in at its foot on
 * the side the wind comes from, where a farmer lights it.
 */
export function brushPile(at, { radius = 2.0, count = 320, lights = 3, rand = mulberry(53) } = {}) {
    const laid = [], grid = new Map(), seen = [], t0 = Date.now();
    let stepped = 0;
    let stamp = 0;
    // (Cells G m square; a laid piece is listed in every cell within one of
    // its path, so a piece touching it finds it in the cell under its own.)
    const G = 0.3, cell = (x, z) => (Math.floor(x / G) + 2048) * 4096 + Math.floor(z / G) + 2048;
    const along = (s, fn) => {
        const n = Math.max(1, Math.ceil(Math.hypot(s.b[0] - s.a[0], s.b[2] - s.a[2]) / (0.5 * G)));
        for (let i = 0; i <= n; i++) fn(s.a[0] + (s.b[0] - s.a[0]) * i / n, s.a[2] + (s.b[2] - s.a[2]) * i / n);
    };
    const keep = (s) => {
        const id = laid.length, cells = new Set();
        laid.push(s);
        along(s, (x, z) => { for (let i = -1; i <= 1; i++) for (let k = -1; k <= 1; k++) cells.add(cell(x + i * G, z + k * G)); });
        for (const c of cells) { let l = grid.get(c); if (!l) grid.set(c, l = []); l.push(id); }
    };
    // How far a branch must rise to lie clear of the ground and of all laid.
    const liftOf = (segs) => {
        let need = -Infinity;
        for (const s of segs) {
            need = Math.max(need, at[1] + s.r - Math.min(s.a[1], s.b[1]));
            stamp++;
            along(s, (x, z) => {
                const l = grid.get(cell(x, z));
                if (l) for (const id of l) {
                    if (seen[id] === stamp) continue;
                    seen[id] = stamp;
                    const q = laid[id], R = s.r + q.r, [d, u, v] = closest2(s.a, s.b, q.a, q.b);
                    if (d >= R) continue;
                    const ys = s.a[1] + u * (s.b[1] - s.a[1]), yq = q.a[1] + v * (q.b[1] - q.a[1]);
                    need = Math.max(need, yq - ys + Math.sqrt(R * R - d * d));
                }
            });
        }
        return need;
    };

    // The heap's own world: the ground, and each branch a body of boxes (a
    // square stick of a round one's section), wood on snagging wood.
    const world = bro.dynamics.createWorld();
    world.setWorkers('auto');
    world.addBox({ position: [at[0], at[1] - 1, at[2]], half: [4 * radius + 5, 1, 4 * radius + 5], mass: 0, friction: 0.9 });
    const box = (s, mass) => {
        const d = sub(s.b, s.a), len = Math.hypot(...d);
        return { center: scale(add(s.a, s.b), 0.5), rotation: fromY(scale(d, 1 / len)), half: [0.886 * s.r, len / 2, 0.886 * s.r], mass };
    };
    const sticks = [], branches = [];
    const where = (br) => {
        const p = world.pose(br.body), q = [p[3], p[4], p[5], p[6]], o = [p[0], p[1], p[2]];
        return br.local.map((s) => ({ a: add(o, rot(q, s.a)), b: add(o, rot(q, s.b)), r: s.r }));
    };
    // Steps until all lie still, then knows the heap anew from where they lie.
    const settle = (most) => {
        let steps = 0;
        for (; steps < most; steps++) {
            world.step(1 / 60, 4);
            if (steps > 15 && world.counts.awake === 0) break;
        }
        stepped += steps;
        laid.length = 0;
        grid.clear();
        for (const st of sticks) keep(st.s);
        for (const br of branches) for (const s of where(br)) keep(s);
    };

    // Handfuls of dry twigs and dead grass pushed in under its edge, to light:
    // crossed layers of dry sticks to knee height, lit at the bottom layers.
    for (let k = 0; k < lights; k++) {
        const ang = -2.6 + 1.25 * (k - (lights - 1) / 2) + 0.2 * rand();
        const cx = at[0] + Math.cos(ang) * radius * 0.62, cz = at[2] + Math.sin(ang) * radius * 0.62;
        for (let i = 0; i < 14; i++) {
            const yaw = (i % 2) * Math.PI / 2 + 0.5 * rand() + ang, len = 0.45 + 0.25 * rand(), r = 0.006 + 0.004 * rand();
            const off = (i % 2 ? 1 : -1) * 0.07 + 0.05 * (rand() - 0.5);
            const c = [cx + Math.cos(yaw + Math.PI / 2) * off, at[1], cz + Math.sin(yaw + Math.PI / 2) * off];
            const dir = [Math.cos(yaw), 0.02, Math.sin(yaw)];
            const s = { a: add(c, scale(dir, -len / 2)), b: add(c, scale(dir, len / 2)), r };
            const up = liftOf([s]);
            s.a[1] += up; s.b[1] += up;
            keep(s);
            sticks.push({ s, extra: i < 4 ? { kindle: true } : {} });
            const b = box(s, 0);
            world.addBox({ position: b.center, rotation: b.rotation, half: b.half, mass: 0, friction: 0.9 });
        }
    }

    // A branch in its own frame: butt at the origin, stem along +x, its
    // limbs forking any way round it: what it lands on them, where they
    // plant as a tripod's legs do, holds it up.
    const fan = () => rand() * 2 * Math.PI;
    const branch = (L, r0, sides) => {
        const segs = [];
        let a = [0, 0, 0], dir = [1, 0, 0];
        if (L > 1.2) {
            // (Crooked where it grew round something: a kink part way.)
            const at1 = L * (0.35 + 0.3 * rand()), r1 = r0 * (1 - 0.25 * at1 / L);
            const b = scale(dir, at1);
            segs.push({ a, b, r: r0 });
            a = b; dir = off(dir, 0.12 + 0.2 * rand(), fan());
            segs.push({ a, b: add(a, scale(dir, L - at1)), r: Math.max(r1, 0.004) });
        } else segs.push({ a, b: scale(dir, L), r: r0 });
        const stems = segs.slice();
        for (let j = 0; j < sides; j++) {
            const t = 0.2 + 0.75 * rand();
            const st = stems.length > 1 && t * L > stems[0].b[0] ? stems[1] : stems[0];
            const sd = sub(st.b, st.a), sl = Math.hypot(...sd), base = add(st.a, scale(sd, Math.min(1, (t * L - (st === stems[0] ? 0 : stems[0].b[0])) / sl)));
            const ldir = off(scale(sd, 1 / sl), 0.4 + 0.55 * rand(), fan());
            const len = L * (0.22 + 0.3 * rand()) * (1 - 0.45 * t), r = Math.max(0.004, r0 * (0.3 + 0.3 * rand()) * (1 - 0.5 * t));
            const limb = { a: base, b: add(base, scale(ldir, len)), r };
            segs.push(limb);
            // (A twig or two off a long limb.)
            if (len > 0.5) for (let m = Math.floor(2 * rand()); m > 0; m--) {
                const tb = add(base, scale(ldir, len * (0.3 + 0.5 * rand())));
                const tl = len * (0.25 + 0.3 * rand());
                segs.push({ a: tb, b: add(tb, scale(off(ldir, 0.5 + 0.5 * rand(), fan()), tl)), r: Math.max(0.004, 0.5 * r) });
            }
        }
        return segs;
    };

    // The heap, thrown in from all round. Heavy limbs mostly first, the
    // brush, lighter, thrown on last and on top.
    let pieces = sticks.length;
    for (let tries = 0; pieces < count && tries < count * 4; tries++) {
        const f = pieces / count, kind = rand();
        const big = kind < 0.16 * (1 - f) + 0.04, small = !big && kind > 0.5 + 0.2 * f;
        const L = big ? 2.4 + 1.6 * rand() : small ? 0.6 + 0.7 * rand() : 1.3 + 1.1 * rand();
        const r0 = big ? 0.04 + 0.03 * rand() : small ? 0.008 + 0.008 * rand() : 0.018 + 0.017 * rand();
        const sides = big ? 3 + Math.floor(3 * rand()) : small ? 1 + Math.floor(2 * rand()) : 2 + Math.floor(3 * rand());
        const local = branch(L, r0, sides);
        // Its butt at the edge, its tip toward the middle (give or take).
        const th = rand() * 2 * Math.PI, rb = radius * (0.3 + 0.7 * Math.sqrt(rand()));
        const butt = [at[0] + rb * Math.cos(th), at[1], at[2] + rb * Math.sin(th)];
        const yaw = th + Math.PI + 0.75 * (rand() - 0.5) * 2;
        // As it was thrown: leaning up the heap, its spray about flat. Set
        // down where it first touches, and let go.
        const pitch = -0.1 + 0.6 * rand(), roll = (rand() < 0.5 ? 0 : Math.PI) + 1.3 * (rand() - 0.5);
        const segs = local.map((s) => ({ a: add(butt, turn(s.a, yaw, pitch, roll)), b: add(butt, turn(s.b, yaw, pitch, roll)), r: s.r }));
        const o = [butt[0], butt[1] + liftOf(segs) + 0.01, butt[2]];
        const body = segs.map((s) => ({ a: sub(add(s.a, [0, o[1] - butt[1], 0]), o), b: sub(add(s.b, [0, o[1] - butt[1], 0]), o), r: s.r }));
        branches.push({
            local: body, moisture: small ? 0.08 : 0.12 + 0.1 * rand(),
            body: world.addCompound({
                position: o, parts: body.map((s) => box(s, RHO * Math.PI * s.r * s.r * Math.hypot(...sub(s.b, s.a)))),
                // (Bark on bark snags: its twigs and stubs catch.)
                friction: 1.3, linearDamping: 0.1, angularDamping: 0.5, sleepThreshold: 0.05, events: false,
            }),
        });
        for (const s of body) keep({ a: add(s.a, o), b: add(s.b, o), r: s.r });
        pieces += body.length;
        // (Six thrown, from about the heap, then let lie.)
        if (branches.length % 6 === 0) settle(90);
    }
    settle(300);

    const out = [];
    const put = (s, moisture, extra) => {
        const d = sub(s.b, s.a), len = Math.hypot(...d);
        out.push({ length: len, radius: s.r, moisture, bushy: s.r < 0.012 ? 2.5 : 2, fixed: true, branch: true, ...extra,
            pose: [(s.a[0] + s.b[0]) / 2, (s.a[1] + s.b[1]) / 2, (s.a[2] + s.b[2]) / 2, ...fromY(scale(d, 1 / len))] });
    };
    for (const st of sticks) put(st.s, 0.05, st.extra);
    for (const br of branches) for (const s of where(br)) put(s, br.moisture, {});
    // What each rests on (by its place in the list, as `laid` is): the
    // pieces it touches below it, and those of its own branch it grows from
    // or bears; as they burn away, it no longer holds where it lies.
    const branchOf = [];
    for (const st of sticks) branchOf.push(-1);
    branches.forEach((br, b) => { for (const s of br.local) branchOf.push(b); });
    for (let i = 0; i < laid.length; i++) {
        const s = laid[i], rests = [];
        stamp++;
        seen[i] = stamp;
        along(s, (x, z) => {
            const l = grid.get(cell(x, z));
            if (l) for (const id of l) {
                if (seen[id] === stamp) continue;
                seen[id] = stamp;
                const q = laid[id], [d, u, v] = closest3(s.a, s.b, q.a, q.b);
                if (d > s.r + q.r + 0.015) continue;
                const kin = branchOf[i] >= 0 && branchOf[id] === branchOf[i];
                if (kin || q.a[1] + v * (q.b[1] - q.a[1]) < s.a[1] + u * (s.b[1] - s.a[1])) rests.push(id);
            }
        });
        out[i].rests = rests;
    }
    world.destroy();
    let top = 0;
    for (const s of laid) top = Math.max(top, s.a[1], s.b[1]);
    console.log(`heap: ${branches.length} branches, ${out.length} pieces, ${(top - at[1]).toFixed(2)} m high, laid in ${((Date.now() - t0) / 1000).toFixed(1)} s, ${stepped} steps`);
    return out;
}

// Dry wood's density, kg/m³.
const RHO = 500;

/** Least distance between segments ab and cd, and where along each. */
function closest3(a, b, c, d) {
    const u = sub(b, a), v = sub(d, c), w = sub(a, c);
    const A = dot(u, u), B = dot(u, v), C = dot(v, v), D = dot(u, w), E = dot(v, w);
    const den = A * C - B * B, clamp = (x) => Math.min(Math.max(x, 0), 1);
    let s = den > 1e-9 ? clamp((B * E - C * D) / den) : 0;
    const t = C > 1e-9 ? clamp((B * s + E) / C) : 0;
    s = A > 1e-9 ? clamp((B * t - D) / A) : 0;
    return [Math.hypot(...sub(add(w, scale(u, s)), scale(v, t))), s, t];
}

function dot(a, b) { return a[0] * b[0] + a[1] * b[1] + a[2] * b[2]; }

/** `v` turned by unit quaternion `q` [x, y, z, w]. */
function rot(q, v) {
    const t = scale(cross(q, v), 2);
    return add(add(v, scale(t, q[3])), cross(q, t));
}

/** Least distance between segments ab and cd seen from above, and where along each. */
function closest2(a, b, c, d) {
    const ux = b[0] - a[0], uz = b[2] - a[2], vx = d[0] - c[0], vz = d[2] - c[2], wx = a[0] - c[0], wz = a[2] - c[2];
    const A = ux * ux + uz * uz, B = ux * vx + uz * vz, C = vx * vx + vz * vz, D = ux * wx + uz * wz, E = vx * wx + vz * wz;
    const den = A * C - B * B, clamp = (x) => Math.min(Math.max(x, 0), 1);
    let s = den > 1e-9 ? clamp((B * E - C * D) / den) : 0;
    const t = C > 1e-9 ? clamp((B * s + E) / C) : 0;
    s = A > 1e-9 ? clamp((B * t - D) / A) : 0;
    return [Math.hypot(wx + ux * s - vx * t, wz + uz * s - vz * t), s, t];
}

/** Unit `d` turned `ang` off itself, toward azimuth `phi` about it. */
function off(d, ang, phi) {
    const p = Math.abs(d[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0];
    const e1 = norm(cross(d, p)), e2 = cross(d, e1);
    const ca = Math.cos(ang), sa = Math.sin(ang), cp = Math.cos(phi), sp = Math.sin(phi);
    return norm([0, 1, 2].map((i) => ca * d[i] + sa * (cp * e1[i] + sp * e2[i])));
}

/** `v` rolled about x, pitched up about z, then turned `yaw` about y (toward +z as yaw grows). */
function turn(v, yaw, pitch, roll) {
    const cr = Math.cos(roll), sr = Math.sin(roll), cp = Math.cos(pitch), sp = Math.sin(pitch), cy = Math.cos(yaw), sy = Math.sin(yaw);
    const x0 = v[0], y0 = cr * v[1] - sr * v[2], z0 = sr * v[1] + cr * v[2];
    const x1 = cp * x0 - sp * y0, y1 = sp * x0 + cp * y0;
    return [cy * x1 - sy * z0, y1, sy * x1 + cy * z0];
}

/** The rotation taking +y to unit `d`. */
function fromY(d) {
    const w = 1 + d[1];
    if (w < 1e-6) return [1, 0, 0, 0];
    const q = [d[2], 0, -d[0], w], l = Math.hypot(...q);
    return q.map((v) => v / l);
}

function add(a, b) { return [a[0] + b[0], a[1] + b[1], a[2] + b[2]]; }
function sub(a, b) { return [a[0] - b[0], a[1] - b[1], a[2] - b[2]]; }
function scale(a, k) { return [a[0] * k, a[1] * k, a[2] * k]; }
function cross(a, b) { return [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]; }
function norm(v) { const l = Math.hypot(v[0], v[1], v[2]) || 1; return [v[0] / l, v[1] / l, v[2] / l]; }
