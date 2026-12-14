// main.js — a clearing at night: a fire laid in a ring of stones, a heap of
// wood beside it, and a box of matches. Carry wood to the fire, or lay
// another fire, and light it.
//
//   left drag    carry a piece of wood (Q / E turn it as it is carried)
//   F            strike a match on the wood under the pointer
//   right drag   look round; wheel nearer or further; W A S D walk
import { Piece } from "/lib/fire/wood.js";
import { createFires } from "/lib/fire/fires.js";
import { createLog } from "/lib/fire/logs.js";
import { teepee, woodpile, mulberry } from "/app/pile.js";
import { hook, Rows } from "/lib/nature/build.js";
import { stoneNode } from "/lib/nature/stones.js";
import { loadScan } from "/lib/nature/scans.js";

const RHO = 500;
const PHYSICS_STEP = 1 / 120;
const CARRY_AT = 0.65;   // m: what is carried, over the fire it is laid on

export async function start({ canvas = document.getElementById('stage'), lay = true, knobs = {} } = {}) {
    const fit = () => {
        canvas.setAttribute('width', String(window.innerWidth || 1600));
        canvas.setAttribute('height', String(window.innerHeight || 900));
    };
    fit();
    window.addEventListener('resize', fit);
    const scene = canvas.getContext('scene');
    // (The eye adapts to the fire, as it does at night, but no further than a dark clearing's.)
    // (Metered on the brightest tenth of the view, the fire when it is in it.)
    scene.setExposure({ mode: 'auto', minEv: 3, maxEv: 10, lowPercent: 0.9, highPercent: 0.995, compensation: 0, speedUp: 1.5, speedDown: 0.7 });
    scene.setToneMap({ mode: 'agx' });
    // (The flames are marched from a point jittered each render: gathered
    // over a dozen renders, their grain settles to their light.)
    scene.setTemporalAA({ scale: 1 });
    scene.setAmbient({ color: [0.25, 0.32, 0.5], intensity: 0.02 });
    scene.createLight({ type: 'directional', direction: [-0.3, -0.8, 0.5], color: [0.55, 0.65, 1.0], intensity: 0.08 });

    // The ground, its fire pit, its stones.
    // (Their matter scanned: earth, grit, rock.)
    const scans = Object.fromEntries(['earth', 'gravel', 'rock', 'moss'].map((n) => [n, loadScan(n)]));
    const ground = scene.createMesh({ name: 'ground', mesh: 'plane', halfW: 30, halfD: 30, color: [1, 1, 1, 1], roughness: 0.95 });
    await hook(ground, 'ground', { earth_size: scans.earth.size, grit_size: scans.gravel.size, pit: 0.44 },
        { earth: scans.earth.matter, earth_relief: scans.earth.relief, grit: scans.gravel.matter, grit_relief: scans.gravel.relief });
    const world = bro.dynamics.createWorld();
    world.addBox({ position: [0, -1, 0], half: [30, 1, 30], mass: 0, friction: 0.9 });
    // The ring: stones of three shapes, each its own size, turn and tone,
    // sunk a little in the earth, and black with smoke on their inner faces.
    const rand = mulberry(11), ring = [new Rows(), new Rows(), new Rows()];
    for (let i = 0; i < 11; i++) {
        const a = (i + 0.3 * rand()) / 11 * 2 * Math.PI, r = 0.54 + 0.04 * rand(), s = 0.075 + 0.035 * rand(), tone = 0.8 + 0.4 * rand();
        const at = [r * Math.cos(a), s * 0.3, r * Math.sin(a)];
        ring[i % 3].add(rand() * 6.283, 0.15 * (rand() - 0.5), 0.15 * (rand() - 0.5), s * 1.2, at[0], at[1], at[2], tone, tone * 0.97, tone * 0.93, s * 1.2);
        world.addSphere({ position: [at[0], s * 0.45, at[2]], radius: s * 0.8, mass: 0, friction: 0.8 });
    }
    for (const [k, rows] of ring.entries()) {
        const node = await stoneNode(scene, { name: `stones ${k}`, rows, seed: 70 + k, worn: 0.6, rings: [40, 18], reach: [3, 0],
            look: { size: scans.rock.size, fine: 0.5, moss_share: 0, hearth: [0, 0], sooted: 0.9, dry: 1 },
            maps: { rock: scans.rock.matter, rock_relief: scans.rock.relief, moss: scans.moss.matter } });
        node.castsShadow = true;
    }

    // The wood: what is laid in the pit, and the heap.
    const wood = [];
    // (A body as thick as the piece is now, as heavy as what is left of it:
    // char weighs a quarter of the wood it was.)
    // (`most`, if given, the thickest it may be: a piece broken from another
    // starts within the body it broke from, or the solver flings it out of
    // what that body lay on; and its ends a little short of its
    // neighbours'.)
    const bodyOf = (piece, pose, velocity = null, most = Infinity) => {
        // (No thinner than 6 mm: the solver holds nothing finer.)
        const r = Math.max(Math.min(piece.thickness, most), 0.006), each = piece.length / piece.n;
        const mass = piece.segs.reduce((a, s) => a + Math.PI * s.r * s.r * each * (s.char > 0.5 * s.r ? RHO / 4 : RHO), 0);
        return world.addCylinder({
            position: pose.slice(0, 3), rotation: pose.slice(3), radius: r, halfHeight: Math.max(piece.length / 2 - 0.002, 0.01), mass: Math.max(mass, 1e-3),
            friction: 0.85, angularDamping: 0.3, linearDamping: 0.1, material: 'wood',
            ...(velocity ? { velocity: Array.from(velocity.slice(0, 3)), angular: Array.from(velocity.slice(3, 6)) } : {}),
        });
    };
    const place = async (piece, pose, velocity = null, most = Infinity) => {
        const look = await createLog(scene, piece, rand() * 100);
        const w = { piece, body: bodyOf(piece, pose, velocity, most), bodyR: Math.min(piece.thickness, most), look, pose: pose.slice(), carried: false };
        look.place(pose);
        wood.push(w);
        return w;
    };
    const add = ({ length, radius, moisture, pose }) => place(new Piece({ length, radius, moisture }), pose);
    // A piece burnt through falls apart where it has; one burnt thinner
    // stands as thin as it is.
    const settle = (w) => {
        const parts = w.piece.breaks();
        if (parts) {
            const v = world.velocity(w.body);
            world.removeBody(w.body);
            w.look.node.destroy();
            wood.splice(wood.indexOf(w), 1);
            if (held === w) app.carry(null);
            // (Char snapping throws its sparks.)
            const hot = w.piece.segs.reduce((a, s) => Math.max(a, s.Ts), 0);
            if (hot > 800) fires.fling(w.pose.slice(0, 3), 12 + Math.floor(20 * Math.random()), hot, w.bodyR);
            for (const { piece, at } of parts) {
                const a = rotate(w.pose.slice(3), [0, at, 0]);
                place(piece, [w.pose[0] + a[0], w.pose[1] + a[1], w.pose[2] + a[2], ...w.pose.slice(3)], v, Math.max(w.bodyR, 0.006));
            }
        } else if (w.piece.thickness < 0.8 * w.bodyR && w.bodyR > 0.0075 && !w.carried) {
            const v = world.velocity(w.body);
            world.removeBody(w.body);
            w.body = bodyOf(w.piece, w.pose, v);
            w.bodyR = w.piece.thickness;
        }
    };
    if (lay) for (const p of teepee([0, 0, 0])) await add(p);
    for (const p of woodpile([1.6, 0, 0.9])) await add(p);
    // (What is heard: the fires' sounds, heard from the eye.)
    const audio = new AudioContext();
    const fires = await createFires({ scene, audio, knobs });

    // The view: about a point on the ground, from a little above it.
    const view = { at: [0.3, 0.25, 0.3], yaw: -0.6, pitch: 0.42, far: 2.6 };
    const look = () => {
        const c = Math.cos(view.pitch), eye = [view.at[0] + view.far * c * Math.sin(view.yaw), view.at[1] + view.far * Math.sin(view.pitch), view.at[2] + view.far * c * Math.cos(view.yaw)];
        scene.setCamera({ eye, target: view.at, fov: 55, near: 0.05 });
        audio.setListenerPosition(...eye);
        const f = [view.at[0] - eye[0], view.at[1] - eye[1], view.at[2] - eye[2]], n = Math.hypot(...f);
        audio.setListenerOrientation(f[0] / n, f[1] / n, f[2] / n, 0, 1, 0);
    };
    look();

    // Carrying, and matches.
    let held = null, heldYaw = 0, pointer = [0, 0];
    const ray = (x, y) => scene.unprojectLocal(x, y);
    const pick = (x, y) => {
        const r = ray(x, y);
        const hit = r && world.raycast(r.origin, r.dir, 20);
        return hit ? { w: wood.find((w) => w.body === hit.body), point: hit.point } : null;
    };
    const app = {
        scene, world, wood, fires, view, look,
        /** Hold `w` (or let it go, null). */
        carry(w) {
            if (held) held.carried = false;
            held = w;
            if (w) { w.carried = true; heldYaw = 0; }
        },
        /** Where what is carried goes: a point in the world. */
        holdAt: null,
        /** A match struck at segment `i` of `w`, or the one nearest `point`. */
        strike(w, point) {
            let best = 0, d = Infinity;
            w.piece.segs.forEach((_, i) => {
                const a = rotate(w.pose.slice(3), [0, w.piece.along(i), 0]), q = [w.pose[0] + a[0], w.pose[1] + a[1], w.pose[2] + a[2]];
                const e = point ? (q[0] - point[0]) ** 2 + (q[1] - point[1]) ** 2 + (q[2] - point[2]) ** 2 : Math.abs(i - (w.piece.n - 1) / 2);
                if (e < d) { d = e; best = i; }
            });
            w.piece.light(best);
        },
        t: 0,
        owed: 0,
        /** dt s on. */
        step(dt) {
            app.t += dt;
            if (held && app.holdAt) {
                const p = world.pose(held.body), to = app.holdAt;
                // (No faster than a hand carries wood, 2.5 m/s.)
                let v = [(to[0] - p[0]) * 8, (to[1] - p[1]) * 8, (to[2] - p[2]) * 8];
                const fast = Math.hypot(...v);
                if (fast > 2.5) v = v.map((c) => c * 2.5 / fast);
                // (Held level, turned as asked.)
                const want = mul([0, Math.sin(heldYaw / 2), 0, Math.cos(heldYaw / 2)], [0, 0, Math.SQRT1_2, Math.SQRT1_2]);
                const q = p.slice(3), dq = mul(want, [-q[0], -q[1], -q[2], q[3]]), s = dq[3] < 0 ? -1 : 1;
                world.setVelocity(held.body, v, [dq[0] * s * 20, dq[1] * s * 20, dq[2] * s * 20]);
            }
            // (In even steps, however the frames come: a stack of wood
            // stepped unevenly creeps and falls.)
            app.owed = Math.min(app.owed + dt, 0.1);
            while (app.owed >= PHYSICS_STEP) { world.step(PHYSICS_STEP, 2); app.owed -= PHYSICS_STEP; }
            for (const w of wood) {
                w.pose = Array.from(world.pose(w.body));
                w.look.place(w.pose);
            }
            fires.step(dt, wood);
            for (const w of [...wood]) {
                w.look.update(app.t);
                // (Wood in a fire has its flames all about it, lighting it from
                // every side: it throws no shadow of the fire's light.)
                w.look.node.castsShadow = !fires.fires.some((f) => Math.hypot(w.pose[0] - f.foot[0], w.pose[2] - f.foot[2]) < 0.5);
                if (!w.piece.left) {
                    world.removeBody(w.body);
                    w.look.node.destroy();
                    wood.splice(wood.indexOf(w), 1);
                    if (held === w) app.carry(null);
                } else settle(w);
            }
        },
    };

    // Input.
    const keys = new Set();
    const local = (e) => { const r = canvas.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; };
    const holdUnder = ([x, y]) => {
        const r = ray(x, y);
        if (!r || r.dir[1] > -0.02) return;
        // (Carried at hip height, over a laid fire, where the pointer's ray meets it.)
        const t = (CARRY_AT - r.origin[1]) / r.dir[1], g = (0.02 - r.origin[1]) / r.dir[1];
        app.holdAt = t > 0 ? [r.origin[0] + r.dir[0] * t, CARRY_AT, r.origin[2] + r.dir[2] * t] : [r.origin[0] + r.dir[0] * g, CARRY_AT, r.origin[2] + r.dir[2] * g];
    };
    let turning = null;
    canvas.addEventListener('mousedown', (e) => {
        pointer = local(e);
        if (e.button === 2) { turning = pointer; return; }
        if (e.button !== 0) return;
        const got = pick(...pointer);
        if (got?.w) { app.carry(got.w); holdUnder(pointer); }
    });
    window.addEventListener('mousemove', (e) => {
        const p = local(e);
        if (turning) {
            view.yaw -= (p[0] - turning[0]) * 0.006;
            view.pitch = Math.min(1.4, Math.max(0.08, view.pitch + (p[1] - turning[1]) * 0.005));
            turning = p;
            look();
        }
        pointer = p;
        if (held) holdUnder(p);
    });
    window.addEventListener('mouseup', (e) => {
        if (e.button === 2) turning = null;
        if (e.button === 0 && held) { app.carry(null); app.holdAt = null; }
    });
    canvas.addEventListener('contextmenu', (e) => e.preventDefault());
    canvas.addEventListener('wheel', (e) => { view.far = Math.min(8, Math.max(0.6, view.far * Math.exp(e.deltaY * 0.001))); look(); });
    window.addEventListener('keydown', (e) => {
        const k = e.key.toLowerCase();
        keys.add(k);
        if (k === 'f') { const got = pick(...pointer); if (got?.w) app.strike(got.w, got.point); }
    });
    window.addEventListener('keyup', (e) => keys.delete(e.key.toLowerCase()));

    let last = 0;
    const frame = (now) => {
        const dt = last ? Math.min((now - last) / 1000, 1 / 20) : 1 / 60;
        last = now;
        const walk = 1.2 * dt, f = [-Math.sin(view.yaw), -Math.cos(view.yaw)], side = [f[1], -f[0]];
        const step = (k, d) => { if (keys.has(k)) { view.at[0] += d[0] * walk; view.at[2] += d[1] * walk; look(); } };
        step('w', f); step('s', [-f[0], -f[1]]); step('d', [-side[0], -side[1]]); step('a', side);
        if (held && keys.has('q')) heldYaw += 2 * dt;
        if (held && keys.has('e')) heldYaw -= 2 * dt;
        app.step(dt);
        requestAnimationFrame(frame);
    };
    app.run = () => requestAnimationFrame(frame);
    return app;
}

function rotate([x, y, z, w], [vx, vy, vz]) {
    const tx = 2 * (y * vz - z * vy), ty = 2 * (z * vx - x * vz), tz = 2 * (x * vy - y * vx);
    return [vx + w * tx + (y * tz - z * ty), vy + w * ty + (z * tx - x * tz), vz + w * tz + (x * ty - y * tx)];
}

function mul([ax, ay, az, aw], [bx, by, bz, bw]) {
    return [aw * bx + ax * bw + ay * bz - az * by, aw * by - ax * bz + ay * bw + az * bx, aw * bz + ax * by - ay * bx + az * bw, aw * bw - ax * bx - ay * by - az * bz];
}
