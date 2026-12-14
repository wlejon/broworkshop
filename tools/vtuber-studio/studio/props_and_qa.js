// Studio interactive features:
//   - Box3D (`bro.dynamics`) throwable physics props colliding with live avatar head/torso
//   - PipeWire alpha broadcast output (`bro.broadcast`)
//   - Real closed-loop Pre-Stream QA powered by `bro.eye` (DOM audit + Oklab measure + composition + 3D scene)

export class StudioProps {
    constructor(scene, onBonk = null) {
        this.scene = scene;
        this.onBonk = onBonk;
        this.world = bro.dynamics.createWorld({ gravity: [0, -9.8, 0] });
        this.props = [];
        this.recoil = { pitch: 0, yaw: 0, vp: 0, vy: 0 };
        this.bonkCount = 0;

        // Kinematic head & torso colliders driven by live avatar bones
        this.headBody = this.world.addSphere({
            kinematic: true,
            radius: 0.14,
            position: [0, 1.45, 0],
            restitution: 0.58,
        });
        this.torsoBody = this.world.addCapsule({
            kinematic: true,
            radius: 0.16,
            halfHeight: 0.22,
            position: [0, 1.05, 0],
            restitution: 0.42,
        });
    }

    throwProp(targetPos, kind = 'star') {
        if (kind === 'confetti') {
            const kinds = ['star', 'cube', 'ball', 'star', 'cube'];
            for (const k of kinds) this._spawnOne(targetPos, k, true);
            return;
        }
        this._spawnOne(targetPos, kind, false);
    }

    _spawnOne(targetPos, kind, isVolley) {
        const dirSign = (Math.random() > 0.5 ? 1 : -1);
        const side = dirSign * (0.34 + Math.random() * (isVolley ? 0.36 : 0.20));
        const start = [side, targetPos[1] + 0.08 + Math.random() * 0.22, 0.68 + Math.random() * 0.14];
        const dx = targetPos[0] - start[0] + (isVolley ? (Math.random() - 0.5) * 0.10 : 0);
        const dy = (targetPos[1] + 0.12) - start[1];
        const dz = targetPos[2] - start[2];

        const palettes = {
            star: { color: [1.0, 0.82, 0.24, 1.0], emissive: 1.4, emCol: [1.0, 0.78, 0.22], rough: 0.25, metal: 0.35 },
            cube: { color: [0.28, 0.88, 1.0, 1.0], emissive: 1.3, emCol: [0.24, 0.86, 1.0], rough: 0.22, metal: 0.45 },
            ball: { color: [1.0, 0.38, 0.64, 1.0], emissive: 0.65, emCol: [1.0, 0.38, 0.64], rough: 0.62, metal: 0.05 },
        };
        const pal = palettes[kind] || palettes.star;
        const scale = isVolley ? 0.78 : 1.0;

        let mesh;
        if (kind === 'cube') mesh = Mesh.box(0.058 * scale, 0.058 * scale, 0.058 * scale);
        else if (kind === 'star') mesh = Mesh.torus(0.044 * scale, 0.016 * scale, 20, 10);
        else mesh = Mesh.sphere(0.046 * scale, 18, 14);

        const node = this.scene.createMesh({
            mesh,
            color: pal.color,
            emissive: pal.emissive,
            emissiveColor: pal.emCol,
            roughness: pal.rough,
            metallic: pal.metal,
            position: start,
        });
        const speedMul = isVolley ? (2.5 + Math.random() * 0.6) : 2.85;
        const common = {
            position: start,
            mass: 0.30,
            restitution: 0.68,
            friction: 0.28,
            velocity: [dx * speedMul, dy * speedMul + 1.05, dz * speedMul],
            angular: [(Math.random() - 0.5) * 10, (Math.random() - 0.5) * 10, 5],
        };
        const body = kind === 'cube'
            ? this.world.addBox({ ...common, half: [0.029 * scale, 0.029 * scale, 0.029 * scale] })
            : this.world.addSphere({ ...common, radius: 0.046 * scale });

        this.props.push({ node, body, age: 0, bonked: false });
        while (this.props.length > 24) {
            const old = this.props.shift();
            if (old.node.parent) old.node.parent.remove(old.node);
            else this.scene.root.remove(old.node);
            this.world.removeBody(old.body);
        }
    }

    clearProps() {
        for (const p of this.props) {
            if (p.node.parent) p.node.parent.remove(p.node);
            else this.scene.root.remove(p.node);
            this.world.removeBody(p.body);
        }
        this.props.length = 0;
    }

    step(dt, headPos) {
        const stepDt = Math.min(Math.max(dt, 1 / 240), 1 / 30);
        this.world.moveTo(this.headBody, [headPos[0], headPos[1] + 0.06, headPos[2]], [0, 0, 0, 1], stepDt);
        this.world.moveTo(this.torsoBody, [headPos[0], headPos[1] - 0.36, headPos[2]], [0, 0, 0, 1], stepDt);
        this.world.step(stepDt);

        const hits = this.world.hits ? this.world.hits() : [];
        let gotHit = false;
        for (const h of hits) {
            if (h.a === this.headBody || h.b === this.headBody) {
                this.recoil.vp -= 3.8;
                this.recoil.vy += (Math.random() - 0.5) * 4.8;
                this.bonkCount++;
                gotHit = true;
            }
        }
        if (gotHit && typeof this.onBonk === 'function') {
            this.onBonk(headPos);
        }

        // Spring-damped head recoil recovery
        const k = 45.0, damp = 9.0;
        this.recoil.vp += (-k * this.recoil.pitch - damp * this.recoil.vp) * stepDt;
        this.recoil.vy += (-k * this.recoil.yaw   - damp * this.recoil.vy) * stepDt;
        this.recoil.pitch += this.recoil.vp * stepDt;
        this.recoil.yaw   += this.recoil.vy * stepDt;

        for (let i = this.props.length - 1; i >= 0; i--) {
            const p = this.props[i];
            p.age += stepDt;
            const pose = this.world.pose(p.body);
            p.node.setPosition(pose[0], pose[1], pose[2]);
            if (p.node.setRotationQuat) p.node.setRotationQuat(pose[3], pose[4], pose[5], pose[6]);
            if (p.age > 4.5 || pose[1] < -2.0) {
                if (p.node.parent) p.node.parent.remove(p.node);
                else this.scene.root.remove(p.node);
                this.world.removeBody(p.body);
                this.props.splice(i, 1);
            }
        }
        return this.recoil;
    }
}

export class BroadcastController {
    constructor() {
        this.stream = null;
        this.enabled = false;
    }

    start(name = 'bro-vtuber-studio', width = 640, height = 640, fps = 30) {
        if (!bro.broadcast?.available) return null;
        this.stop();
        this.stream = bro.broadcast.createStream({ name, width, height, fps, alpha: true });
        this.enabled = true;
        return this.stream.stats();
    }

    pushScene(scene) {
        if (!this.enabled || !this.stream || !scene.captureFrame) return false;
        const f = scene.captureFrame();
        if (!f || !f.data) return false;
        return this.stream.pushFrame(f.data, f.width, f.height);
    }

    stats() {
        return this.stream ? this.stream.stats() : null;
    }

    stop() {
        if (this.stream) {
            this.stream.close();
            this.stream = null;
        }
        this.enabled = false;
    }
}

export function runStudioPreStreamQa({ scene, avatar, tracker, broadcast }) {
    const checks = [];
    const addCheck = (label, ok, detail) => checks.push({ label, ok, detail });

    const rigOk = avatar.isCrt
        ? (avatar.renderables.length > 0 && Boolean(avatar.screenNode))
        : (avatar.renderables.length > 0 && avatar.morphedPrims.length > 0);
    addCheck(
        avatar.isCrt ? 'Retro CRT Rig & Phosphor GPU' : 'VRM 1.0 Rig & GPU Morphs',
        rigOk,
        avatar.isCrt
            ? `${avatar.meta.name} · ${avatar.renderables.length} SDF/PBR parts · GPU CRT shader · antenna spring`
            : `${avatar.meta.name || 'Avatar'} · ${avatar.renderables.length} prims · ${avatar.morphedPrims.length} GPU morphs · ${avatar.springBones.joints.length} springs`,
    );

    const maeOk = tracker.state.gtBsMae === null || tracker.state.gtBsMae < 0.035;
    addCheck(
        'Vulkan GPU Face Tracker',
        Boolean(tracker.tracker) && maeOk,
        `${tracker.trackerDevice} · ${tracker.state.latencyMs.toFixed(1)} ms` +
        (tracker.state.gtBsMae !== null ? ` · bsMAE ${tracker.state.gtBsMae.toFixed(4)} / lmkMAE ${tracker.state.gtLmkMae.toFixed(4)}` : ''),
    );

    addCheck(
        'Neural Phoneme Lip-Sync',
        Boolean(tracker.kwsReady),
        tracker.kwsReady ? 'english.bpm active (IPA -> VRM visemes)' : 'energy/ZCR spectral fallback',
    );

    addCheck(
        'Broadcast & I/O',
        Boolean(bro.broadcast?.available),
        `${bro.broadcast?.backend || 'none'} (native=${Boolean(bro.broadcast?.nativeAvailable)}) · ` +
        `${bro.camera?.devices().length ?? 0} cams · mic=${bro.mic?.backend?.() || 'none'}`,
    );

    let eyeAudit = null, eyeScene = null, eyeMeasure = null, eyeCompose = null;
    if (bro.eye?.available) {
        try {
            eyeAudit = bro.eye.audit();
            addCheck(
                'bro.eye DOM & Contrast Audit',
                eyeAudit.errorCount === 0,
                `errors=${eyeAudit.errorCount} warnings=${eyeAudit.warningCount}` +
                (eyeAudit.issues?.length ? ` (${eyeAudit.issues[0].kind})` : ' (clean)'),
            );
        } catch (err) {
            addCheck('bro.eye DOM Audit', false, err.message);
        }
        try {
            eyeMeasure = bro.eye.measure(scene);
            eyeCompose = bro.eye.compose(scene);
            const luma = eyeMeasure.meanLuma ?? eyeMeasure.lumaMean ?? 0;
            const sharp = eyeMeasure.sharpness ?? 0;
            addCheck(
                'bro.eye Stage Lookdev & Composition',
                luma > 0.04 && luma < 0.88,
                `L=${luma.toFixed(2)} · sharp=${sharp.toFixed(2)}` +
                (eyeCompose?.score != null ? ` · compose=${eyeCompose.score.toFixed(2)}` : ''),
            );
        } catch (err) {
            addCheck('bro.eye Stage Measure', false, err.message);
        }
        try {
            eyeScene = bro.eye.scene(scene, { checkStability: false, checkFraming: false });
            const depthOk = (eyeScene.meshDrawn ?? 0) > 0 && (eyeScene.farDist ?? 0) > (eyeScene.nearDist ?? 0);
            addCheck(
                'bro.eye 3D Scene & Depth',
                depthOk,
                `meshes=${eyeScene.meshDrawn ?? 0} · depth=${(eyeScene.nearDist ?? 0).toFixed(2)}–${(eyeScene.farDist ?? 0).toFixed(2)}m · sky=${((eyeScene.skyRatio ?? 0) * 100).toFixed(0)}%`,
            );
        } catch (err) {
            addCheck('bro.eye 3D Scene', false, err.message);
        }
    }

    return {
        ok: checks.every((c) => c.ok),
        checks,
        eyeAudit,
        eyeMeasure,
        eyeCompose,
        eyeScene,
    };
}
