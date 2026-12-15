// main.js — a clearing at night: campfires and roaring bonfires laid in a
// ring of stones, a heap of wood beside it, and a box of matches.
//
// index.html's panel plays it: the fire to build, light it, start over, what
// a left click does (carry wood, or strike a match), the wind's strength and
// the way it blows, reset the view. The same from the keyboard:
//   1 … 6          switch fire preset (Campfire / Log Cabin / Big Bonfire / Giant Pyre / Brush Pile / Farm Bonfire)
//   left drag      carry a piece of wood (Q / E turn it as it is carried)
//   F              strike a match on the wood under the pointer
//   G              cycle breeze (calm / light / gusty)
//   right drag     orbit camera; wheel zoom; W A S D walk; H hide the panel
import { Piece } from "/lib/fire/wood.js";
import { createFires } from "/lib/fire/fires.js";
import { createLog, woodClock } from "/lib/fire/logs.js";
import { teepee, logCabin, bigBonfire, giantPyre, woodpile, mulberry } from "/app/pile.js";
import { brushPile } from "/app/heap.js";
import { buildClearing } from "/app/clearing.js";
import { hook, Rows } from "/lib/nature/build.js";
import { stoneNode } from "/lib/nature/stones.js";
import { loadScan } from "/lib/nature/scans.js";

const RHO = 500;
const CARRY_AT = 0.72;
// The fire's step, s of the wall clock (60 a second, whatever is drawn).
const TICK = 1 / 60;

export const PRESETS = {
    teepee: {
        label: 'Campfire',
        pit: 0.44,
        stoneRing: 0.56,
        stoneCount: 11,
        cell: 0.045,
        pileAt: [1.6, 0, 0.9],
        view: { at: [0.3, 0.28, 0.3], yaw: -0.6, pitch: 0.42, far: 2.6 },
        build: () => teepee([0, 0, 0]),
        lightCount: 2,
    },
    cabin: {
        label: 'Log Cabin',
        pit: 0.72,
        stoneRing: 0.88,
        stoneCount: 15,
        cell: 0.06,
        pileAt: [2.1, 0, 1.1],
        view: { at: [0.2, 0.52, 0.15], yaw: -0.62, pitch: 0.36, far: 3.6 },
        build: () => logCabin([0, 0, 0]),
        lightCount: 6,
    },
    bonfire: {
        label: 'Big Bonfire',
        pit: 0.82,
        stoneRing: 0.98,
        stoneCount: 16,
        cell: 0.068,
        pileAt: [2.3, 0, 1.2],
        view: { at: [0.15, 0.65, 0.1], yaw: -0.58, pitch: 0.34, far: 4.1 },
        build: () => bigBonfire([0, 0, 0]),
        lightCount: 9,
    },
    pyre: {
        label: 'Giant Pyre',
        pit: 1.05,
        stoneRing: 1.24,
        stoneCount: 20,
        cell: 0.08,
        pileAt: [2.8, 0, 1.4],
        view: { at: [0.1, 0.85, 0.1], yaw: -0.55, pitch: 0.30, far: 5.0 },
        build: () => giantPyre([0, 0, 0]),
        lightCount: 10,
    },
    brush: {
        label: 'Brush Pile',
        pit: 2.5,
        stoneRing: 0,
        stoneCount: 0,
        cell: 0.1,
        grid: [64, 96, 64],
        pileAt: [5.2, 0, 2.6],
        view: { at: [0, 1.4, 0], yaw: -0.58, pitch: 0.16, far: 9.5 },
        build: () => brushPile([0, 0, 0]),
        lightCount: 18,
    },
    farm: {
        label: 'Farm Bonfire',
        pit: 4.0,
        stoneRing: 0,
        stoneCount: 0,
        cell: 0.115,
        grid: [80, 128, 80],
        pileAt: [7.4, 0, 3.4],
        view: { at: [0, 2.8, 0], yaw: -0.58, pitch: 0.12, far: 10 },
        build: () => brushPile([0, 0, 0], { radius: 3.6, count: 1200, lights: 5 }),
        lightCount: 30,
    },
};

export async function start({
    canvas = document.getElementById('stage'),
    lay = true,
    preset = 'teepee',
    knobs = {},
    onHud = null,
} = {}) {
    const fit = () => {
        canvas.setAttribute('width', String(window.innerWidth || 1600));
        canvas.setAttribute('height', String(window.innerHeight || 900));
    };
    fit();
    window.addEventListener('resize', fit);
    const scene = canvas.getContext('scene');
    if (!scene) return null;
    scene.setExposure({ mode: 'auto', minEv: 3.0, maxEv: 9.5, lowPercent: 0.82, highPercent: 0.99, compensation: -0.25, speedUp: 1.8, speedDown: 0.8 });
    scene.setToneMap({ mode: 'agx' });
    scene.setTemporalAA({ scale: 1, sharpness: 0.4 });
    scene.setStarfield({ starCount: 1200, starSize: 0.72 });
    scene.setFog({ color: [0.012, 0.018, 0.036], density: 0.030, start: 5.0, heightFalloff: 0.14, height: 0.0 });
    scene.setBloom({ threshold: 2.8, intensity: 0.20, radius: 1.0 });
    scene.setAmbient({ color: [0.22, 0.30, 0.48], intensity: 0.028 });
    scene.createLight({ type: 'directional', direction: [-0.3, -0.8, 0.5], color: [0.55, 0.65, 1.0], intensity: 0.09 });

    const scans = Object.fromEntries(['earth', 'gravel', 'rock', 'moss'].map((n) => [n, loadScan(n)]));
    const cfg0 = PRESETS[preset] ?? PRESETS.teepee;
    const ground = scene.createMesh({ name: 'ground', mesh: 'plane', halfW: 45, halfD: 45, color: [1, 1, 1, 1], roughness: 0.95 });
    const hearths = [
        [0, 0, cfg0.pit, 0],
        [0, 0, 0, 0],
        [0, 0, 0, 0],
        [0, 0, 0, 0],
    ];
    await hook(ground, 'ground', {
        hearth0: hearths[0], hearth1: hearths[1], hearth2: hearths[2], hearth3: hearths[3],
        earth_size: scans.earth.size, grit_size: scans.gravel.size, t: 0,
    }, { earth: scans.earth.matter, earth_relief: scans.earth.relief, grit: scans.gravel.matter, grit_relief: scans.gravel.relief });

    const world = bro.dynamics.createWorld();
    world.addBox({ position: [0, -1, 0], half: [45, 1, 45], mass: 0, friction: 0.9 });
    // (Its benches and stump set back from a big fire, within the trees.)
    const reach = Math.min(Math.max(cfg0.pit / 1.3, 1), 2.3);
    await buildClearing(scene, world, { reach, open: Math.max(1, 0.75 * reach) });

    let stoneNodes = [];
    let stoneBodies = [];
    const rand = mulberry(11);

    async function buildStoneRing(cfg) {
        for (const n of stoneNodes) n.destroy();
        for (const b of stoneBodies) world.removeBody(b);
        stoneNodes = [];
        stoneBodies = [];
        const rRand = mulberry(11);
        if (!cfg.stoneCount) return;
        const ring = [new Rows(), new Rows(), new Rows()];
        const count = cfg.stoneCount;
        for (let i = 0; i < count; i++) {
            const a = (i + 0.3 * rRand()) / count * 2 * Math.PI;
            const r = cfg.stoneRing + 0.045 * rRand();
            const s = (0.08 + 0.038 * rRand()) * Math.min(1.35, 0.85 + cfg.pit * 0.45);
            const tone = 0.8 + 0.4 * rRand();
            const at = [r * Math.cos(a), s * 0.3, r * Math.sin(a)];
            ring[i % 3].add(rRand() * 6.283, 0.15 * (rRand() - 0.5), 0.15 * (rRand() - 0.5), s * 1.2, at[0], at[1], at[2], tone, tone * 0.97, tone * 0.93, s * 1.2);
            stoneBodies.push(world.addSphere({ position: [at[0], s * 0.45, at[2]], radius: s * 0.8, mass: 0, friction: 0.8 }));
        }
        for (const [k, rows] of ring.entries()) {
            const node = await stoneNode(scene, {
                name: `stones ${k}`, rows, seed: 70 + k, worn: 0.6, rings: [32, 14], reach: [3, 0],
                look: { size: scans.rock.size, fine: 0.5, moss_share: 0, hearth: [0, 0], sooted: 0.9, dry: 1 },
                maps: { rock: scans.rock.matter, rock_relief: scans.rock.relief, moss: scans.moss.matter },
            });
            node.castsShadow = true;
            stoneNodes.push(node);
        }
    }

    await buildStoneRing(cfg0);

    const wood = [];
    // (`fixed`: held where it lies, as a branch wedged among the others of a
    // brush pile is, until it burns through and breaks; its pieces then fall.)
    const bodyOf = (piece, pose, velocity = null, most = Infinity, fixed = false) => {
        const r = Math.max(Math.min(piece.thickness, most), 0.006), each = piece.length / Math.max(1, piece.n);
        let mass = 0;
        for (const s of piece.segs) mass += Math.PI * s.r * s.r * each * (s.char > 0.5 * s.r ? RHO / 4 : RHO);
        return world.addCylinder({
            position: pose.slice(0, 3), rotation: pose.slice(3), radius: r, halfHeight: Math.max(piece.length / 2 - 0.002, 0.01),
            mass: fixed ? 0 : Math.max(mass, 1e-3),
            friction: 0.85, angularDamping: 0.35, linearDamping: 0.15, material: 'wood',
            ...(velocity ? { velocity: Array.from(velocity.slice(0, 3)), angular: Array.from(velocity.slice(3, 6)) } : {}),
        });
    };
    const place = async (piece, pose, velocity = null, most = Infinity, fixed = false, branch = false) => {
        const look = await createLog(scene, piece, rand() * 100, { branch });
        const pCopy = [pose[0], pose[1], pose[2], pose[3], pose[4], pose[5], pose[6]];
        const w = { piece, body: bodyOf(piece, pCopy, velocity, most, fixed), bodyR: Math.min(piece.thickness, most), look, pose: pCopy, carried: false, castsShadow: true, fixed, branch };
        look.place(pCopy);
        wood.push(w);
        return w;
    };
    const add = async ({ length, radius, moisture, bushy = 1, pose, fixed = false, branch = false, kindle = false, rests = null }) => {
        const w = await place(new Piece({ length, radius, moisture, bushy }), pose, null, Infinity, fixed, branch);
        w.kindle = kindle;
        w.rests = rests;
        return w;
    };
    // (A fixed piece lets go when most of what held it, the pieces under it
    // and those of its own branch, has burnt away, broken or fallen.)
    const unheld = (w) => {
        if (!w.rests || w.rests.length === 0) return false;
        let lost = 0;
        for (const o of w.rests) if (o.gone || !o.fixed) lost++;
        return lost * 2 > w.rests.length;
    };

    const audio = new AudioContext();
    let fires = await createFires({ scene, audio, cell: cfg0.cell, grid: cfg0.grid, knobs, anchors: [[0, 0, cfg0.pit]] });
    let activePreset = preset;

    const settle = (w) => {
        const parts = w.piece.breaks();
        if (parts) {
            const v = world.velocity(w.body);
            world.removeBody(w.body);
            w.look.dispose();
            w.gone = true;
            const idx = wood.indexOf(w);
            if (idx >= 0) wood.splice(idx, 1);
            if (held === w) app.carry(null);
            let hot = 0;
            for (const s of w.piece.segs) if (s.Ts > hot) hot = s.Ts;
            if (hot > 800) fires.fling(w.pose.slice(0, 3), 6 + Math.floor(12 * Math.random()), hot, w.bodyR);
            for (const { piece, at } of parts) {
                const a = rotate(w.pose.slice(3), [0, at, 0]);
                place(piece, [w.pose[0] + a[0], w.pose[1] + a[1], w.pose[2] + a[2], w.pose[3], w.pose[4], w.pose[5], w.pose[6]], v, Math.max(w.bodyR, 0.006), false, w.branch);
            }
        } else if (w.fixed && (unheld(w) || w.piece.segs.some((s) => s.char > 0.35 * s.r))) {
            // (Charred a third through, or what held it gone, it no longer
            // holds where it was wedged. It settles with the pile.)
            w.fixed = false;
            world.removeBody(w.body);
            w.body = bodyOf(w.piece, w.pose, null, w.bodyR);
        } else if (w.piece.thickness < 0.8 * w.bodyR && w.bodyR > 0.0075 && !w.carried) {
            const v = world.velocity(w.body);
            world.removeBody(w.body);
            w.body = bodyOf(w.piece, w.pose, v, Infinity, w.fixed);
            w.bodyR = w.piece.thickness;
        }
    };

    const layoutPieces = async (cfg, shouldLay) => {
        if (shouldLay) {
            const laid = [];
            for (const p of cfg.build()) laid.push(await add(p));
            for (const w of laid) if (w.rests) w.rests = w.rests.map((i) => laid[i]);
        }
        for (const p of woodpile(cfg.pileAt)) await add(p);
    };
    await layoutPieces(cfg0, lay);

    const view = { at: [...cfg0.view.at], yaw: cfg0.view.yaw, pitch: cfg0.view.pitch, far: cfg0.view.far };
    const look = () => {
        const c = Math.cos(view.pitch);
        const eye = [
            view.at[0] + view.far * c * Math.sin(view.yaw),
            view.at[1] + view.far * Math.sin(view.pitch),
            view.at[2] + view.far * c * Math.cos(view.yaw),
        ];
        scene.setCamera({ eye, target: view.at, fov: 55, near: 0.05 });
        audio.setListenerPosition(eye[0], eye[1], eye[2]);
        const fx = view.at[0] - eye[0], fy = view.at[1] - eye[1], fz = view.at[2] - eye[2];
        const n = Math.hypot(fx, fy, fz) || 1;
        audio.setListenerOrientation(fx / n, fy / n, fz / n, 0, 1, 0);
    };
    look();

    let held = null, heldYaw = 0, pointer = [0, 0];
    // Wind: how strong (m/s), and toward where (degrees round from +x toward +z).
    const windModes = [
        { name: 'Calm', speed: 0 },
        { name: 'Breeze', speed: 1.4 },
        { name: 'Gusty', speed: 3.0 },
    ];
    let windIdx = 0, windDir = 17;

    const ray = (x, y) => scene.unprojectLocal(x, y);
    const pick = (x, y) => {
        const r = ray(x, y);
        const hit = r && world.raycast(r.origin, r.dir, 24);
        return hit ? { w: wood.find((w) => w.body === hit.body), point: hit.point } : null;
    };

    let lastHearthSig = '';
    let loadingPreset = false;
    const fireHeartScratch = [0, 0.25, 0];

    const app = {
        scene, world, wood,
        get fires() { return fires; },
        view, look,
        get preset() { return activePreset; },
        get windName() { return windModes[windIdx].name; },
        windModes: windModes.map((m) => m.name),
        get windIndex() { return windIdx; },
        get windDir() { return windDir; },
        /** The wind as the panel sets it: `mode` an index of windModes, `dir` degrees. */
        setWind({ mode = windIdx, dir = windDir } = {}) {
            windIdx = Math.max(0, Math.min(windModes.length - 1, mode));
            windDir = ((dir % 360) + 360) % 360;
        },
        wind: [0, 0],
        /** What a left click does: 'carry' a piece, or 'match' (light the wood clicked). */
        tool: 'carry',
        /** The camera back where the preset puts it. */
        resetView() {
            const v = (PRESETS[activePreset] ?? PRESETS.teepee).view;
            view.at = [...v.at]; view.yaw = v.yaw; view.pitch = v.pitch; view.far = v.far;
            look();
        },

        carry(w) {
            if (held) held.carried = false;
            held = w;
            if (w?.fixed) {
                // (Pulled from the pile, it comes free.)
                w.fixed = false;
                world.removeBody(w.body);
                w.body = bodyOf(w.piece, w.pose, null, w.bodyR);
            }
            if (w) { w.carried = true; heldYaw = 0; }
        },
        holdAt: null,

        strike(w, point) {
            let best = 0, d = Infinity;
            const segs = w.piece.segs;
            for (let i = 0; i < segs.length; i++) {
                const a = rotate(w.pose.slice(3), [0, w.piece.along(i), 0]);
                const qx = w.pose[0] + a[0], qy = w.pose[1] + a[1], qz = w.pose[2] + a[2];
                const e = point
                    ? (qx - point[0]) ** 2 + (qy - point[1]) ** 2 + (qz - point[2]) ** 2
                    : Math.abs(i - (w.piece.n - 1) / 2);
                if (e < d) { d = e; best = i; }
            }
            w.piece.light(best);
        },

        /**
         * Light the fire laid. 'edge': where it was laid to be lit (a pile's
         * armfuls of dry sticks under its edge; it takes a minute or two to
         * climb through itself). 'ablaze': its heart too, so a big pile roars
         * within seconds.
         */
        ignitePreset({ how = 'edge' } = {}) {
            const cfg = PRESETS[activePreset] ?? PRESETS.teepee;
            const n = cfg.lightCount;
            // (Laid to be lit where it says, else its first pieces.)
            const marked = wood.filter((w) => w.kindle);
            const targets = marked.length ? marked : wood.slice(0, Math.min(n, wood.length));
            if (how === 'ablaze') {
                const r = cfg.pit;
                for (const w of wood) {
                    if (w.pose[1] < 0.35 * r && Math.hypot(w.pose[0], w.pose[2]) < 0.6 * r) targets.push(w);
                }
            }
            for (const w of targets) {
                for (let i = 0; i < w.piece.n; i++) {
                    w.piece.light(i, 65e3, 14);
                }
            }
        },

        /** Switch fire size preset on the fly (Campfire / Log Cabin / Big Bonfire / Giant Pyre). */
        async loadPreset(name, { ignite = true } = {}) {
            const cfg = PRESETS[name];
            if (!cfg || loadingPreset) return;
            loadingPreset = true;
            try {
                app.carry(null);
                app.holdAt = null;
                fires.destroy();
                for (const w of wood) {
                    world.removeBody(w.body);
                    w.look.dispose();
                }
                wood.length = 0;
                activePreset = name;
                hearths[0][0] = 0; hearths[0][1] = 0; hearths[0][2] = cfg.pit; hearths[0][3] = 0;
                for (let hi = 1; hi < 4; hi++) { hearths[hi][2] = 0; hearths[hi][3] = 0; }
                ground.setShaderUniform('hearth0', hearths[0]);
                ground.setShaderUniform('hearth1', hearths[1]);
                ground.setShaderUniform('hearth2', hearths[2]);
                ground.setShaderUniform('hearth3', hearths[3]);
                lastHearthSig = '';
                await buildStoneRing(cfg);
                fires = await createFires({ scene, audio, cell: cfg.cell, grid: cfg.grid, knobs, anchors: [[0, 0, cfg.pit]] });
                await layoutPieces(cfg, true);
                view.at = [...cfg.view.at];
                view.yaw = cfg.view.yaw;
                view.pitch = cfg.view.pitch;
                view.far = cfg.view.far;
                look();
                if (ignite) app.ignitePreset({ how: ignite === true ? 'edge' : ignite });
            } finally {
                loadingPreset = false;
            }
        },

        t: 0,
        owed: 0,
        /**
         * How many times faster than the wall clock the fire's time runs (1,
         * 2 or 4): 2 unless chosen, as a fire looks run so, its flames' licks
         * as quick as a real one's.
         */
        speed: 2,
        simOwed: 0,
        drawnT: 0,
        step(dt) {
            if (loadingPreset) return;
            app.t += dt;
            if (held && app.holdAt) {
                const p = world.pose(held.body), to = app.holdAt;
                let vx = (to[0] - p[0]) * 8, vy = (to[1] - p[1]) * 8, vz = (to[2] - p[2]) * 8;
                const fast = Math.hypot(vx, vy, vz);
                if (fast > 2.8) { const sc = 2.8 / fast; vx *= sc; vy *= sc; vz *= sc; }
                const want = mul([0, Math.sin(heldYaw / 2), 0, Math.cos(heldYaw / 2)], [0, 0, Math.SQRT1_2, Math.SQRT1_2]);
                const dq = mul(want, [-p[3], -p[4], -p[5], p[6]]), s = dq[3] < 0 ? -1 : 1;
                world.setVelocity(held.body, [vx, vy, vz], [dq[0] * s * 20, dq[1] * s * 20, dq[2] * s * 20]);
            }

            // Fixed-step physics: 1/120 while carrying or settling initially, 1/60 once calm (2x less CPU on 50-log pyres)
            const physStep = (held || app.t < 4.0) ? (1 / 120) : (1 / 60);
            app.owed = Math.min(app.owed + dt, 0.08);
            while (app.owed >= physStep - 1e-6) {
                world.step(physStep, 2);
                app.owed -= physStep;
            }

            for (let i = 0; i < wood.length; i++) {
                const w = wood[i];
                const bp = world.pose(w.body);
                const wp = w.pose;
                wp[0] = bp[0]; wp[1] = bp[1]; wp[2] = bp[2];
                wp[3] = bp[3]; wp[4] = bp[4]; wp[5] = bp[5]; wp[6] = bp[6];
                w.look.place(wp);
            }

            // Gusty wind modulation when wind > 0
            const sp = windModes[windIdx].speed, wa = windDir * Math.PI / 180;
            const wm = [sp * Math.cos(wa), sp * Math.sin(wa)];
            if (sp > 0) {
                const gust = 0.72 + 0.42 * Math.sin(app.t * 0.7) + 0.22 * Math.sin(app.t * 1.9 + 1.1);
                app.wind[0] = wm[0] * gust;
                app.wind[1] = wm[1] * gust;
            } else {
                app.wind[0] = 0;
                app.wind[1] = 0;
            }

            fires.step(dt, wood, app.wind).catch((e) => console.error(`fires.step: ${e?.stack ?? e}`));

            // Sync up to 4 dynamic hearths (main stone pit + any secondary fires lit elsewhere)
            const activeFires = fires.fires;
            let mainGlow = 0;
            const pitR = (PRESETS[activePreset] ?? PRESETS.teepee).pit;
            // Decay secondary hearths gently when their fire moves away or dies out
            for (let hi = 1; hi < 4; hi++) {
                hearths[hi][3] = Math.max(0, hearths[hi][3] - dt * 0.12);
            }
            for (let fi = 0; fi < activeFires.length; fi++) {
                const f = activeFires[fi];
                const dMain = Math.hypot(f.foot[0], f.foot[2]);
                if (dMain < pitR * 1.35) {
                    if (f.emberGlow > mainGlow) mainGlow = f.emberGlow;
                } else {
                    // Match existing secondary hearth or claim a free/coolest slot
                    let slot = -1;
                    for (let hi = 1; hi < 4; hi++) {
                        if (hearths[hi][2] > 0.01 && Math.hypot(f.foot[0] - hearths[hi][0], f.foot[2] - hearths[hi][1]) < 0.85) {
                            slot = hi; break;
                        }
                    }
                    if (slot < 0) {
                        slot = 1;
                        for (let hi = 1; hi < 4; hi++) {
                            if (hearths[hi][2] <= 0.01) { slot = hi; break; }
                            if (hearths[hi][3] < hearths[slot][3]) slot = hi;
                        }
                        hearths[slot][0] = f.foot[0];
                        hearths[slot][1] = f.foot[2];
                    }
                    hearths[slot][2] = Math.max(hearths[slot][2], Math.min(Math.max(f.gas.extent[0] * 0.30, 0.38), 0.95));
                    hearths[slot][3] = Math.max(hearths[slot][3], f.emberGlow);
                }
            }
            hearths[0][2] = pitR;
            hearths[0][3] = mainGlow;
            const anyGlow = hearths[0][3] > 0.01 || hearths[1][3] > 0.01 || hearths[2][3] > 0.01 || hearths[3][3] > 0.01;
            const sig = `${hearths[0][3].toFixed(2)}|${hearths[1][2].toFixed(2)},${hearths[1][3].toFixed(2)}|${hearths[2][2].toFixed(2)},${hearths[2][3].toFixed(2)}|${hearths[3][2].toFixed(2)},${hearths[3][3].toFixed(2)}`;
            if (sig !== lastHearthSig) {
                lastHearthSig = sig;
                ground.setShaderUniform('hearth0', hearths[0]);
                ground.setShaderUniform('hearth1', hearths[1]);
                ground.setShaderUniform('hearth2', hearths[2]);
                ground.setShaderUniform('hearth3', hearths[3]);
            }
            if (anyGlow) {
                ground.setShaderUniform('t', app.t);
            }

            for (let i = wood.length - 1; i >= 0; i--) {
                const w = wood[i];
                let inFire = false;
                let nearestFire = null;
                let nearestD2 = Infinity;
                for (let fi = 0; fi < activeFires.length; fi++) {
                    const f = activeFires[fi];
                    const dx = w.pose[0] - f.foot[0], dz = w.pose[2] - f.foot[2];
                    const d2 = dx * dx + dz * dz;
                    if (d2 < nearestD2) { nearestD2 = d2; nearestFire = f; }
                    if (d2 < f.shadowRadius * f.shadowRadius) inFire = true;
                }
                if (nearestFire) {
                    fireHeartScratch[0] = nearestFire.foot[0] + nearestFire.smoothHeart[0];
                    fireHeartScratch[1] = nearestFire.foot[1] + nearestFire.smoothHeart[1];
                    fireHeartScratch[2] = nearestFire.foot[2] + nearestFire.smoothHeart[2];
                    w.look.update(app.t, fireHeartScratch);
                } else {
                    w.look.update(app.t, null);
                }
                const wantShadow = !inFire;
                if (w.castsShadow !== wantShadow) {
                    w.castsShadow = wantShadow;
                    w.look.node.castsShadow = wantShadow;
                }
                if (!w.piece.left) {
                    world.removeBody(w.body);
                    w.look.dispose();
                    w.gone = true;
                    wood.splice(i, 1);
                    if (held === w) app.carry(null);
                } else {
                    settle(w);
                }
            }
        },
    };

    // Input
    const keys = new Set();
    const local = (e) => { const r = canvas.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; };
    const holdUnder = ([x, y]) => {
        const r = ray(x, y);
        if (!r || r.dir[1] > -0.02) return;
        const dy = Math.min(r.dir[1], -0.02);
        const t = (CARRY_AT - r.origin[1]) / dy, g = (0.02 - r.origin[1]) / dy;
        app.holdAt = t > 0
            ? [r.origin[0] + r.dir[0] * t, CARRY_AT, r.origin[2] + r.dir[2] * t]
            : [r.origin[0] + r.dir[0] * g, CARRY_AT, r.origin[2] + r.dir[2] * g];
    };
    let turning = null;
    canvas.addEventListener('mousedown', (e) => {
        pointer = local(e);
        if (e.button === 2) { turning = pointer; return; }
        if (e.button !== 0) return;
        const got = pick(...pointer);
        if (!got?.w) return;
        if (app.tool === 'match') app.strike(got.w, got.point);
        else { app.carry(got.w); holdUnder(pointer); }
    });
    window.addEventListener('mousemove', (e) => {
        const p = local(e);
        if (turning) {
            view.yaw -= (p[0] - turning[0]) * 0.006;
            view.pitch = Math.min(1.4, Math.max(0.06, view.pitch + (p[1] - turning[1]) * 0.005));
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
    canvas.addEventListener('wheel', (e) => { view.far = Math.min(12, Math.max(0.6, view.far * Math.exp(e.deltaY * 0.001))); look(); });
    window.addEventListener('keydown', (e) => {
        const k = e.key.toLowerCase();
        keys.add(k);
        if (k === 'f') { const got = pick(...pointer); if (got?.w) app.strike(got.w, got.point); }
        else if (k === '1') app.loadPreset('teepee');
        else if (k === '2') app.loadPreset('cabin');
        else if (k === '3') app.loadPreset('bonfire');
        else if (k === '4') app.loadPreset('pyre');
        else if (k === '5') app.loadPreset('brush');
        else if (k === '6') app.loadPreset('farm');
        else if (k === 'g') windIdx = (windIdx + 1) % windModes.length;
    });
    window.addEventListener('keyup', (e) => keys.delete(e.key.toLowerCase()));

    let last = 0, fpsFrames = 0, fpsLast = 0, fpsNow = 60;
    const frame = (now) => {
        const dt = last ? Math.min((now - last) / 1000, 1 / 20) : 1 / 60;
        last = now;
        fpsFrames++;
        if (!fpsLast) fpsLast = now;
        const elapsed = now - fpsLast;
        if (elapsed >= 500) {
            fpsNow = (fpsFrames * 1000) / Math.max(elapsed, 1);
            fpsFrames = 0;
            fpsLast = now;
            if (onHud) onHud({ fps: fpsNow, powerKW: fires.power / 1000, pieces: wood.length, preset: PRESETS[activePreset]?.label ?? activePreset, wind: app.windName });
        }
        const walk = 1.6 * dt, f = [-Math.sin(view.yaw), -Math.cos(view.yaw)], side = [f[1], -f[0]];
        const move = (k, d) => { if (keys.has(k)) { view.at[0] += d[0] * walk; view.at[2] += d[1] * walk; look(); } };
        move('w', f); move('s', [-f[0], -f[1]]); move('d', [-side[0], -side[1]]); move('a', side);
        if (held && keys.has('q')) heldYaw += 2 * dt;
        if (held && keys.has('e')) heldYaw -= 2 * dt;
        // (The fire, its wood and their bodies step 60 times a second of the
        // wall clock whatever the frame rate, each step `speed` times a
        // sixtieth of the fire's time; between steps a frame only draws: the
        // flames' clock and sparks run on, the wood breathes.)
        app.simOwed = Math.min(app.simOwed + dt, 3 * TICK);
        for (let n = 0; app.simOwed >= TICK - 1e-6 && n < 2; n++) {
            app.simOwed -= TICK;
            app.step(TICK * app.speed);
        }
        app.drawnT += dt * app.speed;
        fires.frame(dt * app.speed);
        woodClock(app.drawnT);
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
