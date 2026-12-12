// Fly camera: WASD across, Space / C up and down, Shift faster, drag to look.
// Speed grows with height above the ground, so a street and a flyover both feel right.
// When a bro.dynamics world is attached (setWorld), movement slides along building
// facades, rooftops, graded streets, and craters via moveCapsule.

import { terrainHeight } from "/app/world/terrain_field.js";

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const CAM_CAPSULE = { a: [0, -0.4, 0], b: [0, 0.4, 0], radius: 0.75 };

export function createFlyCamera(canvas, scene, { fov: fov0 = 58 } = {}) {
    let fov = fov0;
    const pos = [0, 100, 0], fwd = [0, 0, -1], up = [0, 1, 0];
    let yaw = 0, pitch = 0, dragging = false;
    let physWorld = null, physMask = -1, groundBody = -1;
    const keys = new Set();
    window.addEventListener('keydown', (e) => keys.add(e.key.toLowerCase()));
    window.addEventListener('keyup', (e) => keys.delete(e.key.toLowerCase()));
    canvas.addEventListener('mousedown', () => { dragging = true; });
    window.addEventListener('mouseup', () => { dragging = false; });
    window.addEventListener('mousemove', (e) => {
        if (!dragging) return;
        yaw -= (e.movementX || 0) * 0.003;
        pitch = clamp(pitch - (e.movementY || 0) * 0.003, -1.5, 1.5);
    });

    function push() {
        const cp = Math.cos(pitch);
        fwd[0] = -Math.sin(yaw) * cp; fwd[1] = Math.sin(pitch); fwd[2] = -Math.cos(yaw) * cp;
        scene.setCamera({
            // (Far enough for the land past the city's ground, scenery/far_land.js.)
            fov, near: 0.2, far: 70000, position: pos,
            target: [pos[0] + fwd[0] * 50, pos[1] + fwd[1] * 50, pos[2] + fwd[2] * 50], up,
        });
    }

    function groundY(x, z) {
        return physWorld && groundBody >= 0 ? physWorld.sampleField(groundBody, x, z) : terrainHeight(x, z);
    }

    function moveBy(dx, dy, dz) {
        if (physWorld) {
            const r = physWorld.moveCapsule(pos, CAM_CAPSULE, [dx, dy, dz], [dx, dy, dz], physMask);
            pos[0] = r.position[0]; pos[1] = r.position[1]; pos[2] = r.position[2];
        } else {
            pos[0] += dx; pos[1] += dy; pos[2] += dz;
            pos[1] = Math.max(pos[1], groundY(pos[0], pos[2]) + 1.6);
        }
        push();
    }

    function update(dt) {
        const f = (keys.has('w') ? 1 : 0) - (keys.has('s') ? 1 : 0);
        const r = (keys.has('d') ? 1 : 0) - (keys.has('a') ? 1 : 0);
        const u = (keys.has(' ') ? 1 : 0) - (keys.has('c') ? 1 : 0);
        if (f || r || u) {
            const agl = Math.max(1, pos[1] - groundY(pos[0], pos[2]));
            const speed = (keys.has('shift') ? 4 : 1) * clamp(agl * 1.2, 6, 900);
            const rx = Math.cos(yaw), rz = -Math.sin(yaw);
            moveBy((fwd[0] * f + rx * r) * speed * dt, (fwd[1] * f + u) * speed * dt, (fwd[2] * f + rz * r) * speed * dt);
            return;
        }
        push();
    }

    return {
        update,
        moveBy,
        setWorld(world, { mask = -1, ground = -1 } = {}) { physWorld = world; physMask = mask; groundBody = ground; },
        setFov(f) { fov = f; push(); },
        setPose(p, y, pt) { pos[0] = p[0]; pos[1] = p[1]; pos[2] = p[2]; yaw = y; pitch = pt; push(); },
        state: () => ({ pos: [...pos], fwd: [...fwd], up: [...up], yaw, pitch, fov }),
    };
}
