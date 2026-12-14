// Studio interactive features:
//   - Box3D (`bro.dynamics`) throwable physics props colliding with live avatar head/torso
//   - PipeWire alpha broadcast output (`bro.broadcast`)

export class StudioProps {
    constructor(scene) {
        this.scene = scene;
        this.world = bro.dynamics.createWorld({ gravity: [0, -9.8, 0] });
        this.props = [];
        this.recoil = { pitch: 0, yaw: 0, vp: 0, vy: 0 };
        this.bonkCount = 0;

        // Kinematic head & torso colliders driven by live avatar bones
        this.headBody = this.world.addSphere({
            kinematic: true,
            radius: 0.14,
            position: [0, 1.45, 0],
            restitution: 0.55,
        });
        this.torsoBody = this.world.addCapsule({
            kinematic: true,
            radius: 0.16,
            halfHeight: 0.22,
            position: [0, 1.05, 0],
            restitution: 0.4,
        });
    }

    throwProp(targetPos, kind = 'star') {
        const side = (Math.random() - 0.5) * 0.65;
        const start = [side, targetPos[1] + 0.25, 1.15];
        const dx = targetPos[0] - start[0];
        const dy = (targetPos[1] + 0.14) - start[1];
        const dz = targetPos[2] - start[2];

        const colors = [
            [1.0, 0.38, 0.58, 1.0],
            [0.35, 0.88, 1.0, 1.0],
            [1.0, 0.82, 0.25, 1.0],
            [0.65, 0.50, 1.0, 1.0],
        ];
        const col = colors[this.props.length % colors.length];
        const mesh = kind === 'cube'
            ? Mesh.box(0.10, 0.10, 0.10)
            : Mesh.sphere(0.068, 16, 12);
        const node = this.scene.createMesh({
            mesh,
            color: col,
            roughness: 0.35,
            metallic: 0.15,
            position: start,
        });
        const common = {
            position: start,
            mass: 0.35,
            restitution: 0.65,
            friction: 0.3,
            velocity: [dx * 3.1, dy * 3.1 + 1.15, dz * 3.1],
            angular: [(Math.random() - 0.5) * 8, (Math.random() - 0.5) * 8, 4],
        };
        const body = kind === 'cube'
            ? this.world.addBox({ ...common, half: [0.05, 0.05, 0.05] })
            : this.world.addSphere({ ...common, radius: 0.068 });

        this.props.push({ node, body, age: 0 });
        if (this.props.length > 16) {
            const old = this.props.shift();
            if (old.node.parent) old.node.parent.remove(old.node);
            else this.scene.root.remove(old.node);
            this.world.removeBody(old.body);
        }
    }

    step(dt, headPos) {
        const stepDt = Math.min(Math.max(dt, 1 / 240), 1 / 30);
        this.world.moveTo(this.headBody, [headPos[0], headPos[1] + 0.06, headPos[2]], [0, 0, 0, 1], stepDt);
        this.world.moveTo(this.torsoBody, [headPos[0], headPos[1] - 0.36, headPos[2]], [0, 0, 0, 1], stepDt);
        this.world.step(stepDt);

        const hits = this.world.hits ? this.world.hits() : [];
        for (const h of hits) {
            if (h.a === this.headBody || h.b === this.headBody) {
                this.recoil.vp -= 4.2;
                this.recoil.vy += (Math.random() - 0.5) * 5.0;
                this.bonkCount++;
            }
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
