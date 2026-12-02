// lib/mech/render.js — a compiled mech in a bro.scene: a node per segment,
// nested as the joints nest them and turned by their angles, a mesh per
// piece (a joint's two halves in the two segments it joins), hydraulic rams
// across the hinges drawn from the joint's own anchor points, and a
// translucent ghost of a piece for placing it.

import { qConj, qRot, qFromTo, qNorm, poseMul, poseApply, poseInv, jointRot, vSub, vLen } from "./compile.js";
import { buildPiece } from "./pieces.js";
import { MechGeo } from "./geo.js";
import { M } from "./materials.js";

const fs = require('fs');
let MECH_BK_SRC = null;
function mechShader() {
    if (!MECH_BK_SRC) MECH_BK_SRC = fs.readFileSync(bro.resolvePath('/lib/mech/shaders/mech.bk'), 'utf8');
    return MECH_BK_SRC;
}

// Per scene, a built piece's GPU geometry and BVH, shared by every instance of it.
const sceneCaches = new WeakMap();
function geomFor(scene, piece, which, ao) {
    let map = sceneCaches.get(scene);
    if (!map) { map = new WeakMap(); sceneCaches.set(scene, map); }
    let rec = map.get(piece);
    if (!rec) { rec = {}; map.set(piece, rec); }
    const k = `${which}|${ao}`;
    if (!rec[k]) {
        const g = which === 'out' ? piece.geoOut : piece.geo;
        const mesh = g.finish({ ao });
        const b = which === 'out' ? piece.boundsOut : piece.bounds;
        const size = Math.max(0.25, b.max[0] - b.min[0], b.max[1] - b.min[1], b.max[2] - b.min[2]);
        rec[k] = { geom: scene.createGeometry(mesh), bvh: mesh.buildBVH ? mesh.buildBVH(8) : null, detail: 1 / size };
    }
    return rec[k];
}

function shadedMesh(scene, geom, detail, name, ghost = false) {
    const node = scene.createMesh({
        geometry: geom, color: [1, 1, 1], vertexColorTint: true,
        castsShadow: !ghost, receivesShadow: !ghost, name,
    });
    node.setShader({
        module: mechShader(), file: 'lib/mech/shaders/mech.bk',
        uniforms: { detail, selected: 0, ghost: ghost ? 1 : 0, clash: 0, heat: 0, time: 0 },
    });
    return node;
}

// A ram's sleeve and rod, unit length along +Y, scaled to fit.
let ramGeo = null;
function ramGeometry(scene, palette) {
    const key = palette.hex.frame;
    if (ramGeo && ramGeo.key === key && ramGeo.scene === scene) return ramGeo;
    const sleeve = new MechGeo();
    sleeve.cyl(1, 0, 1, { axis: 'y', segs: 14, chamfer: 0.08, color: palette.frame, mat: M.CAST });
    const rod = new MechGeo();
    rod.cyl(0.55, 0, 1, { axis: 'y', segs: 12, color: palette.chrome, mat: M.CHROME });
    ramGeo = {
        key, scene,
        sleeve: scene.createGeometry(sleeve.finish({ ao: 0 })),
        rod: scene.createGeometry(rod.finish({ ao: 0 })),
    };
    return ramGeo;
}

/**
 * A live scene representation of `compiled`. Returns
 * { root, setPose, setAngles(articulation), setFrames(frames), setSelected(partId), setHeat,
 *   setTime, raycastParts(origin, dir, max), partWorldPose(key), destroy }.
 */
export function createMechVisual(scene, compiled, opts = {}) {
    const ao = opts.ao ?? 20;
    const root = scene.createNode({ name: `mech:${compiled.blueprint.name}` });
    const segNodes = compiled.segments.map((s) => scene.createNode({ name: `seg${s.index}` }));
    root.add(segNodes[0]);
    for (const s of compiled.segments) if (s.index > 0) segNodes[s.parent].add(segNodes[s.index]);

    const meshes = [];
    const parts = new Map();   // key -> { inst, base: {node, rec}, out?: {node, rec} }
    for (const inst of compiled.instances) {
        const rec = geomFor(scene, inst.piece, 'base', ao);
        const node = shadedMesh(scene, rec.geom, rec.detail, inst.key);
        node.position = inst.segPose.pos;
        node.quaternion = inst.segPose.rot;
        segNodes[inst.seg].add(node);
        meshes.push(node);
        const entry = { inst, base: { node, rec } };
        if (inst.piece.geoOut) {
            const r2 = geomFor(scene, inst.piece, 'out', ao);
            const n2 = shadedMesh(scene, r2.geom, r2.detail, inst.key + ':out');
            segNodes[inst.outSeg].add(n2);
            meshes.push(n2);
            entry.out = { node: n2, rec: r2 };
        }
        parts.set(inst.key, entry);
    }

    // Rams across each hinge: the sleeve in the parent segment, aimed at the
    // rod's end in the joint's output segment.
    const rams = [];
    const rg = ramGeometry(scene, compiled.palette);
    for (const inst of compiled.instances) {
        const ram = inst.piece.ram;
        if (!ram) continue;
        const sleeve = scene.createMesh({ geometry: rg.sleeve, color: [1, 1, 1], vertexColorTint: true, castsShadow: true, receivesShadow: true });
        const rod = scene.createMesh({ geometry: rg.rod, color: [1, 1, 1], vertexColorTint: true, castsShadow: true, receivesShadow: true });
        segNodes[inst.seg].add(sleeve);
        segNodes[inst.seg].add(rod);
        rams.push({ inst, ram, sleeve, rod });
    }

    let frames = compiled.restFrames;
    // A ram's two ends in its segment's frame.
    const ramEnds = (r, fr) => {
        const outInSeg = poseMul(poseInv(fr[r.inst.seg]), fr[r.inst.outSeg]);
        return [poseApply(r.inst.segPose, r.ram.base), poseApply(outInSeg, r.ram.end)];
    };
    for (const r of rams) {
        const [a, b] = ramEnds(r, compiled.restFrames);
        r.sleeveLen = Math.max(0.05, vLen(vSub(b, a)) * 0.62);
    }
    const updateRams = () => {
        for (const r of rams) {
            const [a, b] = ramEnds(r, frames);
            const d = vSub(b, a);
            const L = Math.max(1e-3, vLen(d));
            const q = qFromTo([0, 1, 0], d);
            const sl = Math.min(L * 0.92, r.sleeveLen);
            r.sleeve.position = a; r.sleeve.quaternion = q; r.sleeve.scale = [r.ram.r, sl, r.ram.r];
            r.rod.position = a; r.rod.quaternion = q; r.rod.scale = [r.ram.r, L, r.ram.r];
        }
    };

    const setFrames = (fr) => {
        frames = fr;
        for (const s of compiled.segments) {
            if (s.index === 0) continue;
            // A segment's frame relative to its parent's.
            const rel = poseMul(poseInv(fr[s.parent]), fr[s.index]);
            segNodes[s.index].position = rel.pos;
            segNodes[s.index].quaternion = rel.rot;
        }
        updateRams();
    };
    setFrames(compiled.restFrames);

    let rootPose = { pos: [0, 0, 0], rot: [0, 0, 0, 1] };
    const api = {
        root, parts, segNodes,
        setPose(pos, quat) {
            rootPose = { pos: pos.slice(), rot: quat.slice() };
            root.position = pos;
            root.quaternion = quat;
        },
        /** Turn the segments to an Articulation's angles. */
        setAngles(art) { setFrames(art.frames()); },
        /** Place the segments at frames (each in the mech's frame), as a body's parts stand. */
        setFrames(fr) { setFrames(fr); },
        restPose() { setFrames(compiled.restFrames); },
        frames() { return frames; },
        setSelected(partId) {
            for (const e of parts.values()) {
                const v = partId && e.inst.partId === partId ? 1 : 0;
                e.base.node.setShaderUniform('selected', v);
                if (e.out) e.out.node.setShaderUniform('selected', v);
            }
        },
        setHeat(h) { for (const m of meshes) m.setShaderUniform('heat', h); },
        setTime(t) { for (const m of meshes) m.setShaderUniform('time', t); },
        /** A part half's pose in the world. */
        partWorldPose(key, half = 'base') {
            const e = parts.get(key);
            const local = half === 'out' ? frames[e.inst.outSeg] : poseMul(frames[e.inst.seg], e.inst.segPose);
            return poseMul(rootPose, local);
        },
        /**
         * The nearest piece a ray hits: { key, partId, inst, half ('base' |
         * 'out'), distance, point, normal } or null.
         */
        raycastParts(origin, dir, maxDist = 200) {
            let best = null;
            for (const e of parts.values()) {
                for (const half of e.out ? ['base', 'out'] : ['base']) {
                    const rec = half === 'out' ? e.out.rec : e.base.rec;
                    if (!rec.bvh) continue;
                    const pose = api.partWorldPose(e.inst.key, half);
                    const inv = qConj(pose.rot);
                    const ro = qRot(inv, vSub(origin, pose.pos));
                    const rd = qRot(inv, dir);
                    const hit = rec.bvh.raycast(ro, rd, maxDist);
                    if (!hit || (best && hit.distance >= best.distance)) continue;
                    const n = qRot(pose.rot, hit.normal || [0, 1, 0]);
                    best = {
                        key: e.inst.key, partId: e.inst.partId, inst: e.inst, half,
                        distance: hit.distance,
                        point: [origin[0] + dir[0] * hit.distance, origin[1] + dir[1] * hit.distance, origin[2] + dir[2] * hit.distance],
                        normal: n,
                    };
                }
            }
            return best;
        },
        destroy() { root.destroy(); },
    };
    return api;
}

/** A translucent piece to place, and its mirrored twin. */
export function createPlacementGhost(scene) {
    let key = null, nodes = [], meshes = [];
    const clear = () => { for (const n of nodes) n.destroy(); nodes = []; meshes = []; key = null; };
    const build = (type, params, palette, joint) => {
        const piece = buildPiece(type, params, { palette });
        const g = scene.createNode({ name: `ghost:${type}` });
        const a = geomFor(scene, piece, 'base', 0);
        const m = shadedMesh(scene, a.geom, a.detail, 'ghost', true);
        g.add(m); meshes.push(m);
        if (piece.geoOut) {
            const b = geomFor(scene, piece, 'out', 0);
            const n = shadedMesh(scene, b.geom, b.detail, 'ghost_out', true);
            n.position = piece.joint.pivot;
            if (joint !== false) n.quaternion = jointRot(piece.joint, [piece.joint.rest, piece.joint.rest2 || 0]);
            g.add(n); meshes.push(n);
        }
        g.visible = false;
        return g;
    };
    return {
        setType(type, palette, params = {}) {
            const k = type ? `${type}|${JSON.stringify(params)}` : null;
            if (k === key) return;
            clear();
            if (!type) return;
            key = k;
            nodes = [build(type, params, palette), build(type, params, palette)];
        },
        update(pos, rot, mirror, visible, time = 0) {
            if (!nodes.length) return;
            nodes[0].visible = !!visible;
            if (visible) { nodes[0].position = pos; nodes[0].quaternion = qNorm(rot); }
            const twin = !!(visible && mirror && Math.abs(pos[0]) > 0.05);
            nodes[1].visible = twin;
            if (twin) { nodes[1].position = [-pos[0], pos[1], pos[2]]; nodes[1].quaternion = qNorm([rot[0], -rot[1], -rot[2], rot[3]]); }
            for (const m of meshes) m.setShaderUniform('time', time);
        },
        hide() { for (const n of nodes) n.visible = false; },
        destroy: clear,
    };
}
