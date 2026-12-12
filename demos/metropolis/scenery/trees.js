// The city's and the country's trees (scenery/tree_sites.js has where they
// stand, scenery/tree_meshes.js their shapes): drawn as instances of a few
// forms, in CHUNK-metre squares about the eye. A square's trees are made
// when it comes within reach, a slice of it a frame (none takes more than
// BUDGET ms of a frame), or all at once when the eye jumps (a pose set from
// afar: the set drawn is then the same however the eye came there). Squares
// that drop out of reach are hidden and kept a while, so turning back costs
// nothing.
//
// Each square holds up to nine nodes: trunks, poles (a conifer's or a
// pine's), broad crowns and conifer crowns, for the city's trees and the
// woods', and the street trees' grated pits in the paving (crowns in three levels of detail, wood in two, the engine's LOD
// bands crossfading them; each casts its shadow from its coarsest, a crown's
// shrunk inside it; the wood's bark by shaders/tree_bark.bk). They dither out by the engine's
// distance fade, the city's from CITY_FADE m, the woods' from WOOD_FADE
// (out by 1.35x); past that the ground's own canopy stands for them
// (country.bk's woods; the parks' and yards' cover in ground_mesh.bk).
// By night (setNight) the street lamps light the crowns over them from below,
// each by the lamps' light at its foot (street_props.js nearestRoad).
//
// A strike (impact()): the trees in its crater are gone; the blast front
// (FRONT m/s) reaching a tree pushes it over away from the strike, by how
// hard the air is moving there (`speed` at the crater's rim, falling as the
// square of the way out, as lib/impact/blast.js has it): flat and stripped
// bare near, leaning and thinned farther out, shaken beyond. The pall's dust
// settles on them as on the buildings and ground (facade.bk's dust_at).
// Every strike is kept: its fallen trees stay fallen, its crater empty.
//
//   const trees = await createTrees(scene, city, { terrainHeight });
//   trees.update(eye, simT);
//   trees.impact({ x, z, r0, depth, speed, wrecked, t0, front });
//   trees.setNight(n);

import { createTreeSites, CHUNK, REC, TREE, KIND, SPECIES } from "./tree_sites.js";
import { treeForms, CROWN_SHADE as FORM_CROWN_SHADE, TRUNK_SHADE as FORM_TRUNK_SHADE } from "./tree_meshes.js";
import { nearestRoad } from "./street_props.js";

const CITY_FADE = 620, WOOD_FADE = 380;
const REACH = CITY_FADE * 1.35 + 30, WOOD_REACH = WOOD_FADE * 1.35 + 30;
/** How much of a frame (ms) streaming may take while the eye flies. */
const BUDGET = 2.5;
/** An eye moved farther than this (m) between updates has jumped. */
const JUMP = 150;
/** Squares kept hidden once out of reach. */
const KEEP = 48;
/** The shading the crowns' vertex colours and their sprays' gaps (shaders/tree_crown.bk
 *  GAP_MEAN) average: a species' leaf colour is its crowns' mean. */
const CROWN_SHADE = FORM_CROWN_SHADE * 0.86, TRUNK_SHADE = FORM_TRUNK_SHADE;
const DUST = [0.47, 0.44, 0.39];

const now = () => (globalThis.perf?.now ? globalThis.perf.now() : performance.now());
const fs = require('fs');
const CROWN_HOOK = { module: fs.readFileSync(bro.resolvePath('/app/shaders/tree_crown.bk'), 'utf8'), file: 'shaders/tree_crown.bk',
    uniforms: { lamps: 0, pad0: 0, pad1: 0, pad2: 0 } };
const BARK_HOOK = { module: fs.readFileSync(bro.resolvePath('/app/shaders/tree_bark.bk'), 'utf8'), file: 'shaders/tree_bark.bk',
    uniforms: { pad0: 0, pad1: 0, pad2: 0, pad3: 0 } };
const crown = (G) => G.form === 'broad' || G.form === 'conifer';

/** The trees, once their crowns' shader is compiled (a hidden node's, off the frame). */
export async function createTrees(scene, city, opts) {
    const probe = scene.createInstancedMesh({ name: 'trees_compile', mesh: bro.mesh.Mesh.sphere(1, 6, 4), instances: new Float32Array(16), alphaCutoff: 0.5, castsShadow: true, visible: false });
    await probe.setShaderAsync(CROWN_HOOK);
    probe.destroy?.();
    const probeB = scene.createInstancedMesh({ name: 'trees_compile_bark', mesh: bro.mesh.Mesh.sphere(1, 6, 4), instances: new Float32Array(16), castsShadow: true, visible: false });
    await probeB.setShaderAsync(BARK_HOOK);
    probeB.destroy?.();
    return treesOf(scene, city, opts);
}

/** A street tree's pit in the paving: soil under a round cast-iron grate 1.24 m across (its
 *  rim, an inner ring about the trunk, the bars between), lying on the ground. */
const PIT_FADE = 150;
function pitMesh() {
    const P = [], N = [], C = [], I = [];
    const SOIL = [0.075, 0.055, 0.04], IRON = [0.05, 0.048, 0.045];
    const v = (x, y, z, c) => { P.push(x, y, z); N.push(0, 1, 0); C.push(c[0], c[1], c[2], 1); return P.length / 3 - 1; };
    // (Both windings: the grate is seen from above only, whichever way the engine culls.)
    const quad = (a, b, c, d) => I.push(a, b, c, a, c, d, a, c, b, a, d, c);
    const SEG = 24, ring = (r0, r1, y, c) => {
        for (let k = 0; k < SEG; k++) {
            const a0 = (k / SEG) * 2 * Math.PI, a1 = ((k + 1) / SEG) * 2 * Math.PI;
            quad(v(Math.cos(a0) * r0, y, Math.sin(a0) * r0, c), v(Math.cos(a0) * r1, y, Math.sin(a0) * r1, c),
                v(Math.cos(a1) * r1, y, Math.sin(a1) * r1, c), v(Math.cos(a1) * r0, y, Math.sin(a1) * r0, c));
        }
    };
    ring(0, 0.6, 0.012, SOIL);
    ring(0.57, 0.62, 0.03, IRON);
    ring(0.3, 0.34, 0.03, IRON);
    for (let k = 0; k < 12; k++) {
        const a = (k / 12) * 2 * Math.PI, c = Math.cos(a), s = Math.sin(a), w = 0.014;
        quad(v(c * 0.34 - s * w, 0.03, s * 0.34 + c * w, IRON), v(c * 0.57 - s * w, 0.03, s * 0.57 + c * w, IRON),
            v(c * 0.57 + s * w, 0.03, s * 0.57 - c * w, IRON), v(c * 0.34 + s * w, 0.03, s * 0.34 - c * w, IRON));
    }
    return new bro.mesh.Mesh({ positions: new Float32Array(P), normals: new Float32Array(N), colors: new Float32Array(C), indices: new Uint32Array(I) });
}

function treesOf(scene, city, { terrainHeight }) {
    const sites = createTreeSites(city, terrainHeight);
    const forms = treeForms();
    const meshOf = (g) => new bro.mesh.Mesh(g);
    // A crown's far form drawn smaller across (a broad crown about its middle, a conifer
    // about its axis): what casts its shadow.
    const shrunk = (g, k, ky, cy) => {
        const P = Float32Array.from(g.positions);
        for (let i = 0; i < P.length; i += 3) { P[i] *= k; P[i + 1] = cy + (P[i + 1] - cy) * ky; P[i + 2] *= k; }
        return { ...g, positions: P };
    };
    const shadowForm = { broad: shrunk(forms.broad[2], 0.82, 0.82, 0), conifer: shrunk(forms.conifer[2], 0.82, 1, 0) };
    // The nodes' level-of-detail chains (m): near, mid, far.
    const lods = (form, fade) => {
        if (form === 'pit') return undefined;
        const end = fade * 1.35;
        if (form === 'trunk' || form === 'pole') {
            const f = forms.trunk;
            // (The shadow is cast by one level for every tree, the cheapest.)
            return [
                { mesh: form === 'pole' ? f[1] : f[0], minDistance: 0, maxDistance: 60, fade: 3, castsShadow: false },
                { mesh: f[1], minDistance: 60, maxDistance: Math.min(end, 300), fade: 10, castsShadow: true },
            ];
        }
        const f = forms[form];
        // (The shadow is cast by a crown's far form shrunk inside the drawn one: the lumps of
        // the near forms stand out of the far ball in places and in others sink in, and cast
        // from it they would be shaded in spots wherever a light's shadow fell on them.)
        return [
            { mesh: f[0], minDistance: 0, maxDistance: 45, fade: 3, castsShadow: false },
            { mesh: f[1], minDistance: 45, maxDistance: 160, fade: 6, castsShadow: false },
            { mesh: f[2], minDistance: 160, maxDistance: end, fade: 12, castsShadow: false },
            { mesh: shadowForm[form], minDistance: 0, maxDistance: end, fade: 12, castsShadow: true, shadowOnly: true },
        ];
    };
    const baseMesh = { broad: meshOf(forms.broad[0]), conifer: meshOf(forms.conifer[0]), trunk: meshOf(forms.trunk[0]), pole: meshOf(forms.trunk[1]), pit: pitMesh() };
    // The nodes of a square: [trunk, pole (a conifer's), broad, conifer] for the city's trees,
    // then the same for the woods', then the street trees' pits in the paving.
    const GROUPS = [];
    for (const woods of [false, true]) for (const form of ['trunk', 'pole', 'broad', 'conifer']) GROUPS.push({ woods, form, fade: woods ? WOOD_FADE : CITY_FADE });
    const PIT = GROUPS.length;
    GROUPS.push({ woods: false, form: 'pit', fade: PIT_FADE });

    const chunks = new Map();   // key -> { ci, cj, recs, nodes[], next (sub-square being made), parts[], used }
    const key = (i, j) => i * 65536 + j;
    // The strikes (their blasts and dust, newest first) and their craters.
    const strikes = [], craters = [];
    let simT = 0, lastEye = null, building = null, lampsOn = 0;
    const stat = { chunks: 0, shown: 0, trees: 0, built: 0, worstMs: 0 };

    // ── A tree's instance rows ───────────────────────────────────────────────

    // What the strikes have done to a tree by now: { gone, tilt (rad), ax, az (the way it
    // falls), crown (its leaves' share left, 0 bare), dust (0..1), lift (m) }.
    const fate = { gone: false, tilt: 0, ax: 0, az: 0, crown: 1, dust: 0, lift: 0 };
    function fateOf(x, z) {
        fate.gone = false; fate.tilt = 0; fate.ax = 0; fate.az = 0; fate.crown = 1; fate.dust = 0; fate.lift = 0;
        // Every crater yet: none in it, the rim's raised ground under those about it (crater.bk lift).
        for (let k = 0; k < craters.length; k++) {
            const K = craters[k], d = Math.hypot(x - K.x, z - K.z);
            if (d < K.r0 * 1.06) { fate.gone = true; return fate; }
            if (d < K.r0 * 2.5) fate.lift = Math.max(fate.lift, K.depth * 0.15 * Math.exp(-(d / K.r0 - 1) * 3));
        }
        for (let k = 0; k < strikes.length; k++) {
            const S = strikes[k], dx = x - S.x, dz = z - S.z, d = Math.hypot(dx, dz);
            if (d > S.far) continue;
            const age = simT - S.t0;
            // The dust (facade.bk dust_at).
            if (S.wrecked > 0 && age > 0) {
                const r = S.wrecked, front = r * (0.3 + 2.7 * (1 - Math.exp(-age / 12))) + 4 * age;
                const passed = Math.min(1, Math.max(0, (front - d) / (0.5 * r)));
                const t = Math.min(1, Math.max(0, (d - r) / (2.5 * r))), sm = t * t * (3 - 2 * t);
                fate.dust = Math.max(fate.dust, 0.8 * passed * (1 - Math.exp(-age / 50)) * (1 + (0.25 - 1) * sm));
            }
            const v = S.speed * (S.r0 / d) ** 2;
            if (v < 2.5) continue;
            const ta = S.t0 + d / S.front, since = simT - ta;
            if (since <= 0) continue;
            const final = v >= 35 ? 1.52 : v >= 8 ? 0.35 + (v - 8) / 27 * 1.1 : 0.04 + (v - 2.5) / 5.5 * 0.31;
            const T = 0.5 + final * 0.7;
            const p = Math.min(1, since / T), ease = 1 - (1 - p) ** 3;
            // (Leaning ones spring back a little and ring down; the flattened lie still.)
            const ring = final < 1.2 ? final * 0.3 * Math.sin(since * 7) * Math.exp(-since * 1.6) : 0;
            const tilt = final * ease + ring;
            if (tilt > fate.tilt) { fate.tilt = tilt; fate.ax = dx / d; fate.az = dz / d; }
            const leaves = v >= 20 ? 0 : v >= 9 ? 0.55 : v >= 5 ? 0.85 : 1;
            fate.crown = Math.min(fate.crown, leaves);
        }
        return fate;
    }

    // Write one instance: basis Ry(yaw) diag(sx, sy, sz) at `t`, turned by the fate's tilt
    // about the tree's foot `r`, tinted `c`.
    const Q = [1, 0, 0, 0, 1, 0, 0, 0, 1], UPRIGHT = { tilt: 0 };
    function tiltBasis(F) {
        // Rotation by F.tilt about the horizontal axis across the way it falls (top goes along it).
        const a = F.tilt;
        if (a === 0) { Q[0] = 1; Q[1] = 0; Q[2] = 0; Q[3] = 0; Q[4] = 1; Q[5] = 0; Q[6] = 0; Q[7] = 0; Q[8] = 1; return; }
        const ux = F.az, uz = -F.ax;   // axis = up x dir
        const c = Math.cos(a), s = Math.sin(a), t = 1 - c;
        Q[0] = t * ux * ux + c; Q[1] = -s * uz;  Q[2] = t * ux * uz;
        Q[3] = s * uz;          Q[4] = c;        Q[5] = -s * ux;
        Q[6] = t * ux * uz;     Q[7] = s * ux;   Q[8] = t * uz * uz + c;
    }
    // (`cw`: the colour record's w, a crown's street lamps' light at its foot by night,
    // 1 + lux / 100, for shaders/tree_crown.bk.)
    function put(out, o, rx, ry, rz, yaw, sx, sy, sz, tx, ty, tz, cr, cg, cb, cw = 1) {
        const c = Math.cos(yaw), s = Math.sin(yaw);
        // B = Ry * S
        const b00 = c * sx, b02 = s * sz, b11 = sy, b20 = -s * sx, b22 = c * sz;
        const px = tx - rx, py = ty - ry, pz = tz - rz;
        for (let i = 0; i < 3; i++) {
            const q0 = Q[i * 3], q1 = Q[i * 3 + 1], q2 = Q[i * 3 + 2];
            out[o + i * 4] = q0 * b00 + q2 * b20;
            out[o + i * 4 + 1] = q1 * b11;
            out[o + i * 4 + 2] = q0 * b02 + q2 * b22;
        }
        out[o + 3] = rx + Q[0] * px + Q[1] * py + Q[2] * pz;
        out[o + 7] = ry + Q[3] * px + Q[4] * py + Q[5] * pz;
        out[o + 11] = rz + Q[6] * px + Q[7] * py + Q[8] * pz;
        out[o + 12] = cr; out[o + 13] = cg; out[o + 14] = cb; out[o + 15] = cw;
    }
    // Each square's trees' street-lamp light at their feet (lux), measured once.
    const luxes = new WeakMap();
    function luxOf(recs) {
        let L = luxes.get(recs);
        if (!L) {
            L = new Float32Array(recs.length / REC);
            for (let i = 0; i < L.length; i++) {
                if (recs[i * REC + TREE.kind] === KIND.woods) continue;
                L[i] = nearestRoad(city.ground, recs[i * REC], recs[i * REC + 2]).lux;
            }
            luxes.set(recs, L);
        }
        return L;
    }

    // A square's instance rows, one Float32Array a group (null where it has none).
    function rows(recs) {
        const n = recs.length / REC;
        const counts = new Int32Array(GROUPS.length);
        const groupOf = (i, part) => (recs[i * REC + TREE.kind] === KIND.woods ? 4 : 0) + part;
        const poled = (i) => recs[i * REC + TREE.form] === 1 || SPECIES[recs[i * REC + TREE.species]].pole === true;
        const pitted = (i) => recs[i * REC + TREE.kind] === KIND.street;
        for (let i = 0; i < n; i++) {
            counts[groupOf(i, poled(i) ? 1 : 0)]++;
            counts[groupOf(i, recs[i * REC + TREE.form] === 1 ? 3 : 2)]++;
            if (pitted(i)) counts[PIT]++;
        }
        const out = GROUPS.map((_, g) => new Float32Array(counts[g] * 16));
        const fill = new Int32Array(GROUPS.length);
        const lux = luxOf(recs);
        for (let i = 0; i < n; i++) {
            const o = i * REC;
            const x = recs[o], z = recs[o + 2];
            const F = fateOf(x, z);
            if (F.gone) continue;
            if (pitted(i)) {
                // (Level, whatever the tree does; dusted with it.)
                tiltBasis(UPRIGHT);
                const d = 1 + (DUST[0] / 0.4 - 1) * F.dust;
                put(out[PIT], fill[PIT]++ * 16, x, recs[o + 1] + F.lift, z, 0, 1, 1, 1, x, recs[o + 1] + F.lift, z, d, d, d);
            }
            tiltBasis(F);
            const y = recs[o + 1] + F.lift, h = recs[o + TREE.h], cr = recs[o + TREE.crownR], cb = recs[o + TREE.crownBase];
            const yaw = recs[o + TREE.yaw], sp = SPECIES[recs[o + TREE.species]], hash = recs[o + TREE.hash];
            const conifer = recs[o + TREE.form] === 1;
            const lx = recs[o + TREE.leanX], lz = recs[o + TREE.leanZ];
            // Each tree a little lighter or darker, warmer or cooler.
            const v = 0.85 + 0.3 * ((hash * 7.31) % 1), w = 0.94 + 0.12 * ((hash * 13.7) % 1);
            const dk = F.dust;
            const mixc = (c, k, shade) => c + (DUST[k] / shade - c) * dk;
            // The wood, in the crown's measure (tree_meshes.js wood): up to the crown's middle (a
            // conifer's or a pine's pole, most of the way up).
            const pole = poled(i);
            const top = pole ? h * 0.85 : cb + (h - cb) * 0.5;
            const tg = groupOf(i, pole ? 1 : 0), to = fill[tg]++ * 16;
            put(out[tg], to, x, y, z, yaw, cr, top + 0.3, cr, x + lx * 0.25, y - 0.3, z + lz * 0.25,
                mixc(sp.bark[0] / TRUNK_SHADE, 0, TRUNK_SHADE), mixc(sp.bark[1] / TRUNK_SHADE, 1, TRUNK_SHADE), mixc(sp.bark[2] / TRUNK_SHADE, 2, TRUNK_SHADE));
            // The crown (none when stripped).
            const k = F.crown;
            if (k <= 0) continue;
            const cg = groupOf(i, conifer ? 3 : 2), co = fill[cg]++ * 16;
            const lr = sp.leaf[0] / CROWN_SHADE * v * w, lg = sp.leaf[1] / CROWN_SHADE * v, lb = sp.leaf[2] / CROWN_SHADE * v / w;
            // (Thinned: browner, the green torn off.)
            const brown = 1 - k;
            const r0 = lr + (0.09 - lr) * brown * 0.5, g0 = lg + (0.08 - lg) * brown * 0.5, b0 = lb;
            if (conifer) {
                const ch = h - cb;
                put(out[cg], co, x, y, z, yaw, cr * k, ch, cr * k, x, y + cb, z, mixc(r0, 0, CROWN_SHADE), mixc(g0, 1, CROWN_SHADE), mixc(b0, 2, CROWN_SHADE), 1 + lux[i] * 0.01);
            } else {
                const ry = (h - cb) / 2;
                const s = 0.75 + 0.25 * k;
                put(out[cg], co, x, y, z, yaw, cr * s, ry * s, cr * s, x + lx, y + cb + ry, z + lz, mixc(r0, 0, CROWN_SHADE), mixc(g0, 1, CROWN_SHADE), mixc(b0, 2, CROWN_SHADE), 1 + lux[i] * 0.01);
            }
        }
        return out.map((a, g) => (a.length ? a.subarray(0, fill[g] * 16) : null));
    }

    // ── Squares ──────────────────────────────────────────────────────────────

    function makeNodes(C) {
        C.fresh = simT;
        const R = rows(C.recs);
        C.nodes = GROUPS.map((G, g) => {
            if (!R[g] || !R[g].length) return null;
            const node = scene.createInstancedMesh({
                name: `trees_${G.woods ? 'woods' : 'city'}_${G.form}`,
                mesh: baseMesh[G.form],
                instances: R[g],
                lods: lods(G.form, G.fade),
                color: [1, 1, 1],
                vertexColorTint: true,
                roughness: crown(G) ? 0.75 : 0.9,
                castsShadow: G.form !== 'pit',
                receivesShadow: true,
                alphaCutoff: crown(G) ? 0.5 : undefined,
            });
            if (crown(G)) { node.setShader(CROWN_HOOK); node.setShaderUniform('lamps', lampsOn); }
            else if (G.form !== 'pit') node.setShader(BARK_HOOK);
            node.fadeOutDist = G.fade;
            node.visible = false;   // (show() shows it)
            return node;
        });
    }
    function refresh(C) {
        if (!C.nodes) return;
        C.fresh = simT;
        const t0 = now();
        const R = rows(C.recs);
        C.nodes.forEach((node, g) => { if (node) node.setInstances(R[g] ?? new Float32Array(0)); });
        stat.refreshMs = Math.max(stat.refreshMs ?? 0, now() - t0);
    }
    // Whether a strike has moved or dusted square C's trees since they were last made (its
    // trees fall, then its dust settles, over SETTLE s).
    const SETTLE = 362;
    function struckSince(C) {
        const cx = (C.ci + 0.5) * CHUNK, cz = (C.cj + 0.5) * CHUNK;
        for (const S of strikes) if (C.fresh < Math.min(simT, S.t0 + SETTLE) && Math.hypot(cx - S.x, cz - S.z) < S.far + CHUNK * 0.71) return true;
        return false;
    }
    // Square C's nodes shown or hidden; its woods' only while `woods` (they fade out sooner, and
    // every tree a node holds casts its shadow, near or far).
    function show(C, on, woods = on) {
        if (!C.nodes || (C.shown === on && C.woodsShown === woods)) return;
        // (Shown again after a strike changed it while it was hidden: as the strike left it.)
        if (on && !C.shown && struckSince(C)) refresh(C);
        C.shown = on; C.woodsShown = woods;
        C.nodes.forEach((n, g) => { if (n) n.visible = enabled && (GROUPS[g].woods ? woods : on); });
    }
    // All drawn or none (the trees' cost measured against none).
    let enabled = true;
    function setEnabled(on) {
        enabled = on;
        for (const C of chunks.values()) if (C.nodes) C.nodes.forEach((n, g) => { if (n) n.visible = on && (GROUPS[g].woods ? C.woodsShown : C.shown); });
    }
    function drop(C) {
        if (C.nodes) for (const n of C.nodes) n?.destroy?.();
        chunks.delete(key(C.ci, C.cj));
    }

    // Make some of square C (one 64 m sub-square at a time) until `until` (ms clock); true once done.
    const SUB = 64, SUBS = (CHUNK / SUB) ** 2;
    function make(C, until) {
        while (C.next < SUBS) {
            const i = C.next % (CHUNK / SUB), j = Math.floor(C.next / (CHUNK / SUB));
            C.parts.push(sites.tile(C.ci, C.cj, C.ci * CHUNK + i * SUB, C.cj * CHUNK + j * SUB, SUB));
            C.next++;
            if (now() > until) return false;
        }
        if (!C.recs) {
            let n = 0; for (const p of C.parts) n += p.length;
            C.recs = new Float32Array(n);
            let o = 0; for (const p of C.parts) { C.recs.set(p, o); o += p.length; }
            C.parts = null;
            stat.built++;
        }
        if (!C.nodes) { makeNodes(C); C.shown = false; C.woodsShown = false; }
        return true;
    }

    // The squares within reach of an eye: [{ci, cj, d}] nearest first.
    function wanted(eye) {
        const agl = Math.max(0, eye[1] - terrainHeight(eye[0], eye[2]));
        const out = [];
        if (agl > REACH) return out;
        const rh = Math.sqrt(REACH * REACH - agl * agl);
        const rw = agl < WOOD_REACH ? Math.sqrt(WOOD_REACH * WOOD_REACH - agl * agl) : -1;
        for (let ci = Math.floor((eye[0] - rh) / CHUNK); ci <= Math.floor((eye[0] + rh) / CHUNK); ci++) {
            for (let cj = Math.floor((eye[2] - rh) / CHUNK); cj <= Math.floor((eye[2] + rh) / CHUNK); cj++) {
                const nx = Math.max(ci * CHUNK, Math.min(eye[0], (ci + 1) * CHUNK)), nz = Math.max(cj * CHUNK, Math.min(eye[2], (cj + 1) * CHUNK));
                const d = Math.hypot(nx - eye[0], nz - eye[2]);
                if (d < rh) out.push({ ci, cj, d, woods: d < rw });
            }
        }
        return out.sort((a, b) => a.d - b.d);
    }

    /** Stream the squares about `eye` ([x, y, z]); `t` the physics' clock (s) for the strikes. */
    function update(eye, t = simT) {
        const t0 = now();
        if (t !== undefined) simT = t;
        const jumped = !lastEye || Math.hypot(eye[0] - lastEye[0], eye[1] - lastEye[1], eye[2] - lastEye[2]) > JUMP;
        lastEye = [eye[0], eye[1], eye[2]];
        const want = wanted(eye);
        const inReach = new Set();
        const until = jumped ? Infinity : t0 + BUDGET;
        for (const w of want) {
            const k = key(w.ci, w.cj);
            inReach.add(k);
            let C = chunks.get(k);
            if (!C) { C = { ci: w.ci, cj: w.cj, recs: null, nodes: null, next: 0, parts: [], shown: false, woodsShown: false, used: 0 }; chunks.set(k, C); }
            C.used = t0;
            if (!C.nodes && now() < until) make(C, until);
            show(C, true, w.woods);
        }
        // Out of reach: hidden, the least lately wanted dropped past KEEP.
        const out = [];
        for (const [k, C] of chunks) if (!inReach.has(k)) { show(C, false); out.push(C); }
        if (out.length > KEEP) { out.sort((a, b) => a.used - b.used); for (let i = 0; i < out.length - KEEP; i++) drop(out[i]); }
        strikeWork();
        const ms = now() - t0;
        stat.worstMs = Math.max(stat.worstMs, ms);
        stat.chunks = chunks.size;
    }

    // ── Strikes ──────────────────────────────────────────────────────────────

    // While a strike's front is out among the trees, the shown squares it reaches are made again,
    // the longest unmade first, for up to STRIKE_MS a frame; while its dust settles, a square
    // every quarter second, round. (Hidden squares are made as they are shown again.)
    const STRIKE_MS = 3;
    let dustTurn = 0, dustAt = 0;
    function strikeWork() {
        if (!strikes.length) return;
        const S = strikes[0], age = simT - S.t0;
        const reach = S.r0 * Math.sqrt(S.speed / 2.5);
        const shaking = age < reach / S.front + 3;
        const near = [];
        for (const C of chunks.values()) {
            if (!C.nodes || !C.shown) continue;
            const cx = (C.ci + 0.5) * CHUNK, cz = (C.cj + 0.5) * CHUNK, d = Math.hypot(cx - S.x, cz - S.z);
            if (d < Math.max(reach, S.wrecked * 3.5) + CHUNK) near.push({ C, d });
        }
        if (shaking) {
            // (The squares the front is passing through, and those it passed in the last 3 s,
            // whose trees are still falling or ringing down.)
            const fr = age * S.front, half = CHUNK * 0.71, until = now() + STRIKE_MS;
            const moving = near.filter(({ C, d }) => d - half < fr && d + half > fr - 3 * S.front && d - half < reach && C.fresh < simT);
            moving.sort((a, b) => a.C.fresh - b.C.fresh);
            for (const { C } of moving) { refresh(C); if (now() > until) break; }
        } else if (age < SETTLE && simT - dustAt > 0.25 && near.length) {
            dustAt = simT;
            refresh(near[dustTurn++ % near.length].C);
        }
    }

    /** A strike at (x, z): crater radius r0 (depth `depth`), the air `speed` m/s at its rim, its
     *  front `front` m/s, its wreckage out to `wrecked` m, at `t0` on the physics' clock. */
    function impact(S) {
        // (Out to `far` its blast moves trees or its dust falls on them.)
        strikes.unshift({ ...S, far: Math.max(S.r0 * Math.sqrt(S.speed / 2.5), S.wrecked * 3.5) });
        craters.push({ x: S.x, z: S.z, r0: S.r0, depth: S.depth });
        // The crater's trees, gone at once (and those on its rim, raised).
        for (const C of chunks.values()) {
            const nx = Math.max(C.ci * CHUNK, Math.min(S.x, (C.ci + 1) * CHUNK)), nz = Math.max(C.cj * CHUNK, Math.min(S.z, (C.cj + 1) * CHUNK));
            if (Math.hypot(nx - S.x, nz - S.z) < S.r0 * 2.5) refresh(C);
        }
    }

    function stats() {
        let shown = 0, trees = 0;
        for (const C of chunks.values()) if (C.shown && C.recs) { shown++; trees += C.recs.length / REC; }
        return { chunks: chunks.size, shown, trees, built: stat.built, worstMs: +stat.worstMs.toFixed(1), refreshMs: +(stat.refreshMs ?? 0).toFixed(1) };
    }
    function destroy() { for (const C of [...chunks.values()]) drop(C); }

    /** Night `n` (0 day .. 1): the street lamps on from dusk light the crowns over them. */
    function setNight(n) {
        lampsOn = n > 0.5 ? 1 : 0;
        for (const C of chunks.values()) for (const [g, nd] of (C.nodes ?? []).entries()) if (nd && crown(GROUPS[g])) nd.setShaderUniform('lamps', lampsOn);
    }

    return { update, impact, stats, destroy, setEnabled, setNight, resetWorst() { stat.worstMs = 0; stat.refreshMs = 0; }, sites, get strikes() { return strikes; },
        /** What the strikes did to a tree at (x, z) by now: { gone, tilt (rad), crown, dust, lift }. */
        fate: (x, z) => ({ ...fateOf(x, z) }) };
}
