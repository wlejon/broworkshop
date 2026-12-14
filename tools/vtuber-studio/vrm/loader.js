// Full VRM 1.0 (`VRMC_vrm`) & VRM 0.x (`VRM`) avatar runtime for bro.scene:
//   - Unified glTF node hierarchy + topological world-matrix evaluation
//   - Pre-skinning GPU Morph Targets via `shaders/morph.bk` (`bro.kernel` -> `SkinnedMeshNode.setVertexBuffer`)
//   - VRM 1.0 MToon shading via `shaders/mtoon.bk` + front-culled inverted-hull outlines (`cullMode: 'front'`)
//   - 52 ARKit blendshape -> VRM 1.0 Expression + Perfect Sync morph mapper
//   - Humanoid head/neck/spine/eye/arm posing + SpringBone secondary physics

import { SpringBoneWorld } from './springbone.js';

const fs = require('fs');

function qFromEulerYXZ(pitch, yaw, roll) {
    const cx = Math.cos(pitch * 0.5), sx = Math.sin(pitch * 0.5);
    const cy = Math.cos(yaw * 0.5),   sy = Math.sin(yaw * 0.5);
    const cz = Math.cos(roll * 0.5),  sz = Math.sin(roll * 0.5);
    return [
        cy * sx * cz + sy * cx * sz,
        sy * cx * cz - cy * sx * sz,
        cy * cx * sz - sy * sx * cz,
        cy * cx * cz + sy * sx * sz,
    ];
}

function qMul(a, b) {
    const ax = a[0], ay = a[1], az = a[2], aw = a[3];
    const bx = b[0], by = b[1], bz = b[2], bw = b[3];
    return [
        aw * bx + ax * bw + ay * bz - az * by,
        aw * by - ax * bz + ay * bw + az * bx,
        aw * bz + ax * by - ay * bx + az * bw,
        aw * bw - ax * bx - ay * by - az * bz,
    ];
}

function trsToMat4(t, r, s, out) {
    const x = r[0], y = r[1], z = r[2], w = r[3];
    const xx = x * x, yy = y * y, zz = z * z;
    const xy = x * y, xz = x * z, yz = y * z;
    const wx = w * x, wy = w * y, wz = w * z;
    out[0]  = (1 - 2 * (yy + zz)) * s[0];
    out[1]  = (2 * (xy + wz)) * s[0];
    out[2]  = (2 * (xz - wy)) * s[0];
    out[3]  = 0;
    out[4]  = (2 * (xy - wz)) * s[1];
    out[5]  = (1 - 2 * (xx + zz)) * s[1];
    out[6]  = (2 * (yz + wx)) * s[1];
    out[7]  = 0;
    out[8]  = (2 * (xz + wy)) * s[2];
    out[9]  = (2 * (yz - wx)) * s[2];
    out[10] = (1 - 2 * (xx + yy)) * s[2];
    out[11] = 0;
    out[12] = t[0]; out[13] = t[1]; out[14] = t[2]; out[15] = 1;
}

function mulMat4(a, b, out) {
    for (let c = 0; c < 4; c++) {
        const b0 = b[c * 4 + 0], b1 = b[c * 4 + 1], b2 = b[c * 4 + 2], b3 = b[c * 4 + 3];
        out[c * 4 + 0] = a[0] * b0 + a[4] * b1 + a[8]  * b2 + a[12] * b3;
        out[c * 4 + 1] = a[1] * b0 + a[5] * b1 + a[9]  * b2 + a[13] * b3;
        out[c * 4 + 2] = a[2] * b0 + a[6] * b1 + a[10] * b2 + a[14] * b3;
        out[c * 4 + 3] = a[3] * b0 + a[7] * b1 + a[11] * b2 + a[15] * b3;
    }
}

function packBaseVertices(mesh) {
    const pos = mesh.positions;
    const norm = mesh.normals;
    const uv = mesh.uvs;
    const col = mesh.colors;
    const tan = mesh.tangents;
    const vc = mesh.vertexCount;
    const out = new Float32Array(vc * 16);
    for (let i = 0; i < vc; i++) {
        const b = i * 16;
        out[b + 0] = pos[i * 3 + 0];
        out[b + 1] = pos[i * 3 + 1];
        out[b + 2] = pos[i * 3 + 2];
        if (norm && norm.length >= (i + 1) * 3) {
            out[b + 3] = norm[i * 3 + 0];
            out[b + 4] = norm[i * 3 + 1];
            out[b + 5] = norm[i * 3 + 2];
        } else {
            out[b + 4] = 1.0;
        }
        if (uv && uv.length >= (i + 1) * 2) {
            out[b + 6] = uv[i * 2 + 0];
            out[b + 7] = uv[i * 2 + 1];
        }
        if (col && col.length >= (i + 1) * 4) {
            out[b + 8]  = col[i * 4 + 0];
            out[b + 9]  = col[i * 4 + 1];
            out[b + 10] = col[i * 4 + 2];
            out[b + 11] = col[i * 4 + 3];
        } else {
            out[b + 8] = 1; out[b + 9] = 1; out[b + 10] = 1; out[b + 11] = 1;
        }
        if (tan && tan.length >= (i + 1) * 4) {
            out[b + 12] = tan[i * 4 + 0];
            out[b + 13] = tan[i * 4 + 1];
            out[b + 14] = tan[i * 4 + 2];
            out[b + 15] = tan[i * 4 + 3];
        } else {
            out[b + 12] = 1; out[b + 15] = 1;
        }
    }
    return out;
}

export class VrmAvatar {
    constructor(scene, vrmPath, opts = {}) {
        this.scene = scene;
        this.path = vrmPath;
        this.enableOutlines = opts.outlines !== false;
        this.enableMToon = opts.mtoon !== false;

        const baseDir = opts.shaderDir || new URL('../shaders', import.meta.url).pathname;
        this.mtoonSource = fs.readFileSync(baseDir + '/mtoon.bk', 'utf8');
        this.morphSource = fs.readFileSync(baseDir + '/morph.bk', 'utf8');
        this.morphMod = bro.kernel.compile(this.morphSource, { file: 'morph.bk' });
        this.morphKernel = this.morphMod.kernel('morph_vertices');

        const gltf = Mesh.loadGLTF(vrmPath);
        if (!gltf.meshes || !gltf.meshes.length) {
            throw new Error('Failed to load VRM/glTF: ' + vrmPath);
        }
        this.gltf = gltf;
        this.json = gltf.rawJson ? JSON.parse(gltf.rawJson) : {};
        this.isVrm1 = Boolean(this.json?.extensions?.VRMC_vrm);
        this.isVrm0 = Boolean(this.json?.extensions?.VRM);
        this.meta = this.isVrm1 ? (this.json.extensions.VRMC_vrm.meta || {})
                                : (this.json.extensions?.VRM?.meta || {});

        // Node hierarchy state
        this.nodes = gltf.nodes || [];
        const N = this.nodes.length;
        this.restT = this.nodes.map((n) => Array.from(n.translation));
        this.restR = this.nodes.map((n) => Array.from(n.rotation));
        this.restS = this.nodes.map((n) => Array.from(n.scale));
        this.localT = this.restT.map((t) => t.slice());
        this.localR = this.restR.map((r) => r.slice());
        this.localS = this.restS.map((s) => s.slice());
        this.worldMats = Array.from({ length: N }, () => new Float32Array(16));
        this.topoOrder = this._buildTopoOrder();
        this.updateWorldMatrices();

        // Humanoid bone mapping: canonical name -> glTF node index
        this.humanoid = {};
        if (this.isVrm1) {
            const hb = this.json.extensions.VRMC_vrm.humanoid?.humanBones || {};
            for (const [k, v] of Object.entries(hb)) {
                if (v && typeof v.node === 'number') this.humanoid[k] = v.node;
            }
        } else if (this.isVrm0) {
            for (const hb of this.json.extensions.VRM.humanoid?.humanBones || []) {
                if (hb && hb.bone && typeof hb.node === 'number') this.humanoid[hb.bone] = hb.node;
            }
        }

        // Rest arm relaxation (natural A-pose instead of rigid T-pose!)
        this._relaxRestPose();
        this.updateWorldMatrices();

        // Build SpringBone physics
        this.springBones = new SpringBoneWorld(this.json, this.nodes, this.worldMats);

        // Precompute skin palettes and build SceneGraph SkinnedMeshNodes
        this.skinPalettes = gltf.skeletons.map((sk) => new Float32Array(sk.bones.length * 16));
        this.skinJointNodes = gltf.skinJointNodes || [];
        this.skinIBMs = gltf.skeletons.map((sk) => {
            const out = [];
            for (let b = 0; b < sk.bones.length; b++) {
                const j = sk.bones[b];
                out.push(new Float32Array(j.inverseBind));
            }
            return out;
        });

        this.renderables = [];
        this.outlineNodes = [];
        this.morphedPrims = []; // GPU morph-target compute pipelines
        this.morphWeightsByGltfMesh = new Map();
        this.adaptiveTint = [0.65, 0.85, 1.0, 0.35];
        this.adaptiveMix = 0.25;
        this.outlineWidth = 0.0022;

        this._buildRenderables();
        this._buildExpressions();
        this.update(1 / 60, null);
    }

    _buildTopoOrder() {
        const N = this.nodes.length;
        const visited = new Uint8Array(N);
        const order = [];
        const visit = (i) => {
            if (visited[i]) return;
            const p = this.nodes[i].parent;
            if (p >= 0 && !visited[p]) visit(p);
            visited[i] = 1;
            order.push(i);
        };
        for (let i = 0; i < N; i++) visit(i);
        return order;
    }

    _relaxRestPose() {
        // Gently lower arms from T-pose into natural streaming A-pose
        const rotZ = (ang) => [0, 0, Math.sin(ang * 0.5), Math.cos(ang * 0.5)];
        const lArm = this.humanoid.leftUpperArm;
        const rArm = this.humanoid.rightUpperArm;
        if (lArm != null) this.restR[lArm] = qMul(this.restR[lArm], rotZ(-0.98));
        if (rArm != null) this.restR[rArm] = qMul(this.restR[rArm], rotZ(0.98));
        const lFore = this.humanoid.leftLowerArm;
        const rFore = this.humanoid.rightLowerArm;
        if (lFore != null) this.restR[lFore] = qMul(this.restR[lFore], [0, Math.sin(0.18), 0, Math.cos(0.18)]);
        if (rFore != null) this.restR[rFore] = qMul(this.restR[rFore], [0, Math.sin(-0.18), 0, Math.cos(-0.18)]);
        this.localR = this.restR.map((r) => r.slice());
    }

    _buildRenderables() {
        const s = this.gltf;
        const rawMats = this.json.materials || [];
        const rootScale = this.isVrm0 ? -1 : 1; // VRM 0.x faces -Z, VRM 1.0 faces +Z

        for (let i = 0; i < s.meshes.length; i++) {
            const mesh = s.meshes[i];
            const skin = s.skins[i];
            const skIdx = s.meshSkeleton[i];
            const matIdx = s.meshMaterial[i];
            const mat = matIdx >= 0 ? s.materials[matIdx] : null;
            const rawMat = matIdx >= 0 ? rawMats[matIdx] : null;
            const mtoon = rawMat?.extensions?.VRMC_materials_mtoon || null;

            const opts = {
                mesh,
                skin: skIdx >= 0 ? skin : undefined,
                twoSided: mat ? Boolean(mat.doubleSided) : false,
                color: mat ? Array.from(mat.baseColorFactor) : [1, 1, 1, 1],
                metallic: 0.0,
                roughness: 0.9,
            };
            if (mat && mat.alphaMode === 'MASK') {
                opts.alphaCutoff = mat.alphaCutoff ?? 0.5;
            } else if (mat && mat.alphaMode === 'BLEND') {
                // Trigger bro.scene's 8-layer per-pixel OIT sorting for anime hair/lashes
                opts.color[3] = Math.min(opts.color[3], 0.995);
            }
            if (mat && mat.baseColorTexture >= 0 && s.images[mat.baseColorTexture]) {
                const img = s.images[mat.baseColorTexture];
                opts.texture = { data: img.data, width: img.width, height: img.height };
            }

            const node = skIdx >= 0 ? this.scene.createSkinnedMesh(opts) : this.scene.createMesh(opts);
            if (rootScale < 0) node.setRotation(0, Math.PI, 0);

            // Apply MToon 1.0 shader hook
            const shadeFactor = mtoon?.shadeColorFactor || [0.76, 0.72, 0.80];
            const shift = mtoon?.shadingShiftFactor ?? -0.05;
            const toony = mtoon?.shadingToonyFactor ?? 0.88;
            const rimColor = mtoon?.parametricRimColorFactor || [0.95, 0.96, 1.0];
            const rimPower = mtoon?.parametricRimFresnelPowerFactor ?? 3.8;
            const rimLift = mtoon?.parametricRimLiftFactor ?? 0.08;

            if (this.enableMToon) {
                node.setShader(this.mtoonSource, 'mtoon.bk');
                node.setShaderUniform('params.shade_color', [shadeFactor[0], shadeFactor[1], shadeFactor[2], 1.0]);
                node.setShaderUniform('params.rim_color', [rimColor[0], rimColor[1], rimColor[2], 0.28]);
                node.setShaderUniform('params.toon_params', [shift, toony, rimPower, rimLift]);
                node.setShaderUniform('params.outline', [0.0, 0.0, this.adaptiveMix, 0.34]);
                node.setShaderUniform('params.outline_color', [0.10, 0.08, 0.14, 1.0]);
                node.setShaderUniform('params.adaptive_tint', this.adaptiveTint);
            }

            // Optional GPU pre-skinning morph targets via shaders/morph.bk
            const targets = s.meshMorphTargets[i] || [];
            let morphEntry = null;
            if (targets.length > 0 && bro.kernel.gpu) {
                const vc = mesh.vertexCount;
                const nt = targets.length;
                const basePacked = packBaseVertices(mesh);
                const deltaFlat = new Float32Array(nt * vc * 3);
                for (let t = 0; t < nt; t++) {
                    const dp = targets[t].deltaPositions;
                    if (dp && dp.length === vc * 3) {
                        deltaFlat.set(dp, t * vc * 3);
                    }
                }
                const weightsArr = new Float32Array(nt);
                const baseBuf = bro.kernel.createBuffer(basePacked);
                const deltaBuf = bro.kernel.createBuffer(deltaFlat);
                const weightsBuf = bro.kernel.createBuffer(weightsArr);
                const outBuf = bro.kernel.createBuffer(basePacked);
                node.setVertexBuffer(outBuf);

                const gltfMeshIdx = s.meshGltfIndex[i];
                if (!this.morphWeightsByGltfMesh.has(gltfMeshIdx)) {
                    this.morphWeightsByGltfMesh.set(gltfMeshIdx, {
                        weights: new Float32Array(nt),
                        targetNames: targets.map((t) => t.name),
                    });
                }
                morphEntry = {
                    gltfMeshIdx,
                    vc,
                    nt,
                    baseBuf,
                    deltaBuf,
                    weightsBuf,
                    outBuf,
                    lastHash: -1,
                };
                this.morphedPrims.push(morphEntry);
            }

            // Optional front-culled inverted-hull outline pass (using our new cullMode: 'front'!)
            let outlineNode = null;
            const wantsOutline = this.enableOutlines &&
                (!mat || mat.alphaMode === 'OPAQUE') &&
                (mtoon?.outlineWidthMode !== 'none');
            if (wantsOutline && skIdx >= 0) {
                outlineNode = this.scene.createSkinnedMesh({
                    mesh,
                    skin,
                    cullMode: 'front',
                    castsShadow: false,
                    receivesShadow: false,
                    color: [0.12, 0.09, 0.16, 1.0],
                });
                if (rootScale < 0) outlineNode.setRotation(0, Math.PI, 0);
                outlineNode.setShader(this.mtoonSource, 'mtoon.bk');
                outlineNode.setShaderUniform('params.shade_color', [0.12, 0.09, 0.16, 1.0]);
                outlineNode.setShaderUniform('params.rim_color', [0, 0, 0, 0]);
                outlineNode.setShaderUniform('params.toon_params', [0, 0.9, 4, 0]);
                outlineNode.setShaderUniform('params.outline', [this.outlineWidth, 1.0, 0.0, 0.0]);
                outlineNode.setShaderUniform('params.outline_color', [0.09, 0.07, 0.13, 1.0]);
                outlineNode.setShaderUniform('params.adaptive_tint', [0, 0, 0, 0]);
                if (morphEntry) outlineNode.setVertexBuffer(morphEntry.outBuf);
                this.outlineNodes.push(outlineNode);
            }

            this.renderables.push({ node, outlineNode, skIdx, primIdx: i });
        }
    }

    _buildExpressions() {
        this.expressions = new Map();
        if (this.isVrm1) {
            const ex = this.json.extensions.VRMC_vrm.expressions || {};
            const addGroup = (group) => {
                for (const [name, def] of Object.entries(group || {})) {
                    const binds = [];
                    for (const mb of def.morphTargetBinds || []) {
                        const nd = this.nodes[mb.node];
                        if (nd && nd.mesh >= 0) {
                            binds.push({ gltfMeshIdx: nd.mesh, index: mb.index, weight: mb.weight ?? 1.0 });
                        }
                    }
                    this.expressions.set(name, binds);
                }
            };
            addGroup(ex.preset);
            addGroup(ex.custom);
        } else if (this.isVrm0) {
            const groups = this.json.extensions.VRM.blendShapeMaster?.blendShapeGroups || [];
            for (const g of groups) {
                const binds = [];
                for (const b of g.binds || []) {
                    binds.push({ gltfMeshIdx: b.mesh, index: b.index, weight: (b.weight ?? 100) / 100 });
                }
                const key = (g.presetName && g.presetName !== 'unknown') ? g.presetName : g.name;
                this.expressions.set(key, binds);
            }
        }
    }

    setAdaptiveRimTint(r, g, b, strength = 0.45, mix = 0.45) {
        this.adaptiveTint = [r, g, b, strength];
        this.adaptiveMix = mix;
        for (const item of this.renderables) {
            if (!this.enableMToon) continue;
            item.node.setShaderUniform('params.adaptive_tint', this.adaptiveTint);
            item.node.setShaderUniform('params.outline', [0.0, 0.0, this.adaptiveMix, 0.34]);
        }
    }

    setOutlineWidth(w) {
        this.outlineWidth = w;
        for (const on of this.outlineNodes) {
            on.setShaderUniform('params.outline', [w, 1.0, 0.0, 0.0]);
            on.setVisible(w > 0.0001);
        }
    }

    reloadMToonShader(newSource) {
        this.mtoonSource = newSource;
        this.scene.reloadShaders({ 'mtoon.bk': newSource });
    }

    updateWorldMatrices() {
        const tmp = new Float32Array(16);
        for (let k = 0; k < this.topoOrder.length; k++) {
            const i = this.topoOrder[k];
            trsToMat4(this.localT[i], this.localR[i], this.localS[i], tmp);
            const p = this.nodes[i].parent;
            if (p >= 0) {
                mulMat4(this.worldMats[p], tmp, this.worldMats[i]);
            } else {
                this.worldMats[i].set(tmp);
            }
        }
    }

    getHeadWorldPosition() {
        const idx = this.humanoid.head ?? this.humanoid.neck ?? 0;
        const m = this.worldMats[idx];
        return m ? [m[12], m[13], m[14]] : [0, 1.45, 0];
    }

    // Apply ARKit 52 blendshapes + head pose + eye gaze + audio visemes + SpringBones
    update(dt, tracking, manualOverride = null) {
        // 1. Reset local poses to rest
        for (let i = 0; i < this.nodes.length; i++) {
            this.localT[i][0] = this.restT[i][0];
            this.localT[i][1] = this.restT[i][1];
            this.localT[i][2] = this.restT[i][2];
            this.localR[i][0] = this.restR[i][0];
            this.localR[i][1] = this.restR[i][1];
            this.localR[i][2] = this.restR[i][2];
            this.localR[i][3] = this.restR[i][3];
        }

        // Subtle breathing idle on chest + shoulders
        const now = (performance.now() * 0.001);
        const breath = Math.sin(now * 1.9) * 0.015;
        if (this.humanoid.chest != null) {
            this.localR[this.humanoid.chest] = qMul(this.restR[this.humanoid.chest], qFromEulerYXZ(breath, 0, 0));
        }

        // 2. Apply tracked head/neck/spine pose + recoil impulse
        const pitch = (tracking?.headPitch ?? 0) + (manualOverride?.recoilPitch ?? 0);
        const yaw   = (tracking?.headYaw   ?? 0) + (manualOverride?.recoilYaw   ?? 0);
        const roll  = (tracking?.headRoll  ?? 0);

        const applyBoneRot = (boneName, p, y, r) => {
            const idx = this.humanoid[boneName];
            if (idx == null) return;
            this.localR[idx] = qMul(this.localR[idx], qFromEulerYXZ(p, y, r));
        };
        applyBoneRot('spine', pitch * 0.15, yaw * 0.18, roll * 0.15);
        applyBoneRot('neck',  pitch * 0.30, yaw * 0.32, roll * 0.30);
        applyBoneRot('head',  pitch * 0.55, yaw * 0.50, roll * 0.55);

        // Eye bone gaze
        const gx = Math.max(-1, Math.min(1, tracking?.gazeX ?? 0));
        const gy = Math.max(-1, Math.min(1, tracking?.gazeY ?? 0));
        applyBoneRot('leftEye',  gy * 0.18, gx * 0.24, 0);
        applyBoneRot('rightEye', gy * 0.18, gx * 0.24, 0);

        // 3. Evaluate world transforms, step SpringBone hair/ribbon physics, upload skinning matrices
        this.updateWorldMatrices();
        this.springBones.step(dt, this.nodes, this.localR, this.worldMats, () => this.updateWorldMatrices());

        const tmp = new Float32Array(16);
        for (let si = 0; si < this.skinPalettes.length; si++) {
            const pal = this.skinPalettes[si];
            const jNodes = this.skinJointNodes[si];
            const ibms = this.skinIBMs[si];
            for (let b = 0; b < jNodes.length; b++) {
                mulMat4(this.worldMats[jNodes[b]], ibms[b], tmp);
                pal.set(tmp, b * 16);
            }
        }
        for (const item of this.renderables) {
            if (item.skIdx >= 0) {
                item.node.setSkinningMatrices(this.skinPalettes[item.skIdx]);
                if (item.outlineNode) item.outlineNode.setSkinningMatrices(this.skinPalettes[item.skIdx]);
            }
        }

        // 4. Evaluate VRM expressions from 52 ARKit blendshapes + audio visemes + manual overrides
        const expr = this._mapTrackingToExpressions(tracking, manualOverride);
        for (const entry of this.morphWeightsByGltfMesh.values()) {
            entry.weights.fill(0);
        }
        for (const [exprName, val] of Object.entries(expr)) {
            if (val <= 0.0005) continue;
            const binds = this.expressions.get(exprName);
            if (!binds) continue;
            const clamped = Math.max(0, Math.min(1, val));
            for (const b of binds) {
                const entry = this.morphWeightsByGltfMesh.get(b.gltfMeshIdx);
                if (entry && b.index < entry.weights.length) {
                    entry.weights[b.index] = Math.min(1.0, entry.weights[b.index] + clamped * b.weight);
                }
            }
        }
        // Also directly bind ARKit 52 morph targets if the loaded VRM carries Perfect Sync targets
        const bs = tracking?.blendshapeMap;
        if (bs) {
            for (const entry of this.morphWeightsByGltfMesh.values()) {
                for (let t = 0; t < entry.targetNames.length; t++) {
                    const tn = entry.targetNames[t];
                    if (tn in bs) {
                        entry.weights[t] = Math.max(entry.weights[t], bs[tn]);
                    }
                }
            }
        }

        // 5. Dispatch pre-skinning GPU morph compute shader (`shaders/morph.bk`)
        for (const mp of this.morphedPrims) {
            const entry = this.morphWeightsByGltfMesh.get(mp.gltfMeshIdx);
            if (!entry) continue;
            mp.weightsBuf.write(entry.weights);
            this.morphKernel.dispatch(
                [mp.vc],
                mp.baseBuf,
                mp.deltaBuf,
                mp.weightsBuf,
                mp.outBuf,
                mp.vc,
                mp.nt,
            );
        }
    }

    _mapTrackingToExpressions(tracking, manual) {
        const bs = tracking?.blendshapeMap || {};
        const v = tracking?.visemes || {};
        const clamp01 = (x) => Math.max(0, Math.min(1, x || 0));

        const smile = 0.5 * ((bs.mouthSmileLeft || 0) + (bs.mouthSmileRight || 0));
        const frown = 0.5 * ((bs.mouthFrownLeft || 0) + (bs.mouthFrownRight || 0));
        const browDown = 0.5 * ((bs.browDownLeft || 0) + (bs.browDownRight || 0));
        const browUp = (bs.browInnerUp || 0) * 0.6 + 0.2 * ((bs.browOuterUpLeft || 0) + (bs.browOuterUpRight || 0));
        const jaw = bs.jawOpen || 0;
        const pucker = bs.mouthPucker || 0;
        const funnel = bs.mouthFunnel || 0;
        const stretch = 0.5 * ((bs.mouthStretchLeft || 0) + (bs.mouthStretchRight || 0));

        // Fuse visual mouth shape + live audio/phoneme visemes cleanly
        const aa = clamp01(Math.max(jaw * 1.15 - pucker * 0.4, v.aa || 0));
        const ou = clamp01(Math.max(pucker * 1.1, v.ou || 0));
        const oh = clamp01(Math.max(funnel * 1.1 + jaw * 0.25, v.oh || 0));
        const ee = clamp01(Math.max(stretch * 0.8 + smile * 0.35 * jaw, v.ee || 0));
        const ih = clamp01(Math.max((bs.mouthUpperUpLeft || 0) * 0.5 + (bs.mouthUpperUpRight || 0) * 0.5, v.ih || 0) * 0.7);

        const out = {
            blinkLeft:  clamp01((bs.eyeBlinkLeft  || 0) * 1.15),
            blinkRight: clamp01((bs.eyeBlinkRight || 0) * 1.15),
            happy:      clamp01(smile * 0.45),
            angry:      clamp01(browDown * 0.9),
            sad:        clamp01(frown * 0.9),
            surprised:  clamp01(browUp * 0.85 + Math.max(0, jaw - 0.5) * 0.5),
            aa, ih, ou, ee, oh,
        };
        if (manual) {
            for (const [k, val] of Object.entries(manual)) {
                if (k.startsWith('recoil')) continue;
                if (val > 0) out[k] = Math.max(out[k] || 0, clamp01(val));
            }
        }
        return out;
    }
}
