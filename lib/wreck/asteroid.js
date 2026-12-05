// lib/wreck/asteroid.js — an asteroid seen coming in and striking: a rock glowing at its front
// falling along its way to the ground, then the fireball where it struck, swelling and dying.
//
// createAsteroid(scene, { target, radius, from, seconds, onStrike }) -> { update(dt), done, destroy() }
//   target   [x, y, z] where it strikes
//   radius   the rock's, m (the fireball swells to about 6 radii)
//   from     the way it comes from, [x, y, z] (normalised; mostly up)
//   seconds  how long it is seen coming
//   onStrike called once, the frame it strikes

function rockMesh(seed) {
    const m = bro.mesh.Mesh.sphere(1, 48, 32);
    const P = m.positions;
    const h = (x, y, z) => {
        // A few octaves of lumps over the sphere.
        let s = 0, a = 0.18, f = 1.7;
        for (let o = 0; o < 4; o++) {
            s += a * Math.sin(f * x * 3.1 + seed + o) * Math.sin(f * y * 2.7 + 2 * o) * Math.sin(f * z * 3.3 + 1.3 * o);
            a *= 0.5; f *= 2.1;
        }
        return 1 + s;
    };
    const out = new Float32Array(P.length);
    for (let i = 0; i < P.length; i += 3) {
        const k = h(P[i], P[i + 1], P[i + 2]);
        out[i] = P[i] * k; out[i + 1] = P[i + 1] * k * 0.85; out[i + 2] = P[i + 2] * k;
    }
    const rock = new bro.mesh.Mesh({ positions: out, indices: m.indices });
    rock.computeNormals();
    return rock;
}

export function createAsteroid(scene, { target, radius = 60, from = [0.45, 0.85, 0.3], seconds = 2.0, onStrike } = {}) {
    const fl = Math.hypot(...from), dir = from.map((v) => v / fl);
    const dist = 9000;
    const rock = scene.createMesh({ mesh: rockMesh(3.7), color: [0.16, 0.13, 0.11], roughness: 0.95,
                                    emissive: 3000, emissiveColor: [1.0, 0.45, 0.12], castsShadow: true, name: 'asteroid' });
    const fire = scene.createMesh({ mesh: bro.mesh.Mesh.sphere(1, 48, 32), color: [0.1, 0.08, 0.07], roughness: 1, emissive: 13500,
                                    emissiveColor: [1.0, 0.6, 0.12], castsShadow: false, name: 'asteroid_fire' });
    fire.visible = false;
    let t = 0, struck = false, done = false;
    const place = () => {
        const s = Math.max(0, 1 - t / seconds) * dist;
        rock.setPosition(target[0] + dir[0] * s, target[1] + dir[1] * s + radius * 0.5, target[2] + dir[2] * s);
        rock.setScale(radius, radius, radius);
    };
    place();
    return {
        get done() { return done; },
        get struck() { return struck; },
        update(dt) {
            if (done) return;
            t += dt;
            if (!struck) {
                place();
                if (t >= seconds) {
                    struck = true;
                    rock.visible = false;
                    fire.visible = true;
                    onStrike?.();
                }
                return;
            }
            // The fireball: out to 6 radii in 0.4 s, then burning down to nothing over 1.6 s,
            // reddening as it cools.
            const a = t - seconds;
            const k = Math.max(0, 1 - Math.max(0, a - 0.4) / 1.6);
            const r = radius * 6 * Math.min(1, Math.sqrt(a / 0.4)) * Math.sqrt(k);
            fire.setPosition(target[0], target[1] + r * 0.35 + a * 40, target[2]);
            fire.setScale(r, r * 0.8, r);
            // (Luminance, cd/m^2: a daylit scene's exposure wants thousands to glow.)
            fire.setMaterial({ emissive: 1500 + 12000 * k * k, emissiveColor: [1.0, 0.3 + 0.3 * k, 0.06 + 0.06 * k] });
            if (k <= 0) { fire.visible = false; done = true; }
        },
        destroy() { rock.destroy?.(); fire.destroy?.(); },
    };
}
