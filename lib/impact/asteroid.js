// lib/impact/asteroid.js — an asteroid seen coming in and striking: a rock glowing at its front
// falling along its way to the ground, then the fireball where it struck, swelling and dying,
// and the dust it throws up: a column climbing from it and a surge rolling out over the city;
// and the fires its heat lights in what it wrecked, burning till its dust is gone.
//
// createAsteroid(scene, { target, radius, from, seconds, onStrike }) -> { update(dt), ignite(r0, r, ground), done (its strike over), gone (its dust too), destroy() }
//   target   [x, y, z] where it strikes
//   radius   the rock's, m (the fireball swells to about 6 radii)
//   from     the way it comes from, [x, y, z] (normalised; mostly up)
//   seconds  how long it is seen coming
//   night    0 by day .. 1 at night: how little the sun lights its dust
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

export function createAsteroid(scene, { target, radius = 60, from = [0.45, 0.85, 0.3], seconds = 2.0, night = 0, onStrike } = {}) {
    const fl = Math.hypot(...from), dir = from.map((v) => v / fl);
    const dist = 9000;
    const rock = scene.createMesh({ mesh: rockMesh(3.7), color: [0.16, 0.13, 0.11], roughness: 0.95,
                                    emissive: 3000, emissiveColor: [1.0, 0.45, 0.12], castsShadow: false, name: 'asteroid' });
    const fire = scene.createMesh({ mesh: bro.mesh.Mesh.sphere(1, 48, 32), color: [0.1, 0.08, 0.07], roughness: 1, emissive: 13500,
                                    emissiveColor: [1.0, 0.6, 0.12], castsShadow: false, name: 'asteroid_fire' });
    fire.visible = false;
    // (Its surface shaped by fireball.bk: a white core, a reddened limb, gas churning over it.
    // Compiled while the rock comes in.)
    fire.setShaderAsync({ module: require('fs').readFileSync(bro.resolvePath('/lib/impact/fireball.bk'), 'utf8'), file: 'fireball.bk',
                          uniforms: { t: 0, heat: 1 } }).catch((e) => console.error(`fireball shader: ${e.message}`));
    // (Its light on the city: a point at the fireball as bright as its glow over its disc (luminous
    // intensity, cd: luminance times pi r^2; 5e9 at its height, 5000 lux a kilometre off, a
    // night street lit as by day), off while it is not burning. Shadowed by what stands at night
    // alone: by day it is a twentieth of the sun's light or less, its shadows lost in the sun's,
    // and moving every frame it redrew all six faces' pages every frame, each taking in the city:
    // 1.5-3 ms of a 1080p frame from before the strike, 6-9 ms at its height.)
    const flash = scene.createLight({ type: 'point', position: target, range: 8000, intensity: 0, color: [1.0, 0.55, 0.2],
                                      castsShadow: night >= 0.5, radius: radius * 2 });
    // The dust: a column climbing out of the strike, and a surge rolling out low over the city
    // from it, both slowed by the air and thinning over seconds; and the column's foot aglow at
    // first. Few, and large, as a cloud is seen from a kilometre. (Its colour is its luminance,
    // cd/m^2, as the fireball's is: unlit, so as bright as sunlit dust, about 0.4 of the sun's
    // 30000 lux over pi.)
    // (At night (`night` 1) no sun lights it: as dark as the city's lamps leave it, 2 cd/m^2, the
    // fireball's light on it the glow's, which burns down with it. At a few percent of the day's
    // it stood white over the night's exposure for its 18 s.)
    const L = 7500 * (1 - night) + 2 * night, G = 9000;
    const dust = scene.createParticles3D({
        maxParticles: 900, rate: 0, autoplay: true, blend: 'normal', space: 'world',
        lifetime: { min: 10, max: 18 }, size: { start: radius * 3, end: radius * 13 },
        color: { start: [0.50 * L, 0.46 * L, 0.41 * L, 0.6], end: [0.64 * L, 0.62 * L, 0.59 * L, 0.0] },
        velocity: { direction: [0, 1, 0], spread: 30, speed: 150, speedSpread: 60 },
        // (Hot, it climbs: lift against the air's drag, about 50 m/s, a kilometre in its life.)
        gravity: [0, 25, 0], drag: 0.6, softness: radius * 2, rotation: { spinSpeed: 0, spinSpread: 12 },
    });
    // (The surge, its own: the dust a collapse rolls out over the streets, barely buoyant, where
    // the column's, hot, climbs away; its billows at the front for its first 20 s or so, then
    // thinning into the pall that hangs on over the city for minutes (pall.js, the app's). Left
    // a minute, they stood a grey smudge over the pall.)
    const haze = scene.createParticles3D({
        maxParticles: 400, rate: 0, autoplay: true, blend: 'normal', space: 'world',
        lifetime: { min: 14, max: 24 }, size: { start: radius * 3, end: radius * 14 },
        color: { start: [0.50 * L, 0.46 * L, 0.41 * L, 0.55], end: [0.64 * L, 0.62 * L, 0.59 * L, 0.0] },
        velocity: { direction: [1, 0, 0], spread: 30, speed: 150, speedSpread: 60 },
        gravity: [0, 1.2, 0], drag: 0.6, softness: radius * 3, rotation: { spinSpeed: 0, spinSpread: 4 },
    });
    const glow = scene.createParticles3D({
        maxParticles: 200, rate: 0, autoplay: true, blend: 'additive', space: 'world',
        lifetime: { min: 1.2, max: 2.6 }, size: { start: radius * 2.5, end: radius * 4 },
        color: { start: [3.0 * G, 1.2 * G, 0.3 * G, 1.0], end: [0.6 * G, 0.12 * G, 0.02 * G, 0.0] },
        velocity: { direction: [0, 1, 0], spread: 40, speed: 120, speedSpread: 50 },
        gravity: [0, 0, 0], drag: 0.6, softness: radius,
    });
    // The fires its heat lit in what it wrecked (ignite): each a flame (its light, additive, the
    // glow's scale: by night they are what lights the ruins) and a plume of smoke rising off it,
    // dark.
    // (Luminance, cd/m^2, as the fireball's: a daylit exposure wants it high; the night's, a
    // fifth of it, or the flames burnt white over the dark city.)
    const F = 1500 * (1 - night) + 300 * night;
    const flames = scene.createParticles3D({
        maxParticles: 1400, rate: 0, autoplay: true, blend: 'additive', space: 'world',
        lifetime: { min: 0.5, max: 1.3 }, size: { start: 11, end: 24 },
        color: { start: [2.6 * F, 1.0 * F, 0.22 * F, 1.0], end: [0.7 * F, 0.12 * F, 0.02 * F, 0.0] },
        velocity: { direction: [0, 1, 0], spread: 20, speed: 9, speedSpread: 4 },
        gravity: [0, 6, 0], drag: 0.8, softness: 4,
    });
    const smoke = scene.createParticles3D({
        maxParticles: 1600, rate: 0, autoplay: true, blend: 'normal', space: 'world',
        lifetime: { min: 9, max: 15 }, size: { start: 12, end: 70 },
        color: { start: [0.16 * L, 0.15 * L, 0.14 * L, 0.7], end: [0.3 * L, 0.29 * L, 0.28 * L, 0.0] },
        velocity: { direction: [0, 1, 0], spread: 15, speed: 10, speedSpread: 4 },
        gravity: [0, 2, 0], drag: 0.3, softness: 10, rotation: { spinSpeed: 0, spinSpread: 3 },
    });
    const fires = [];
    // (Their light on the ruins about them: a point at each of the first 64, unshadowed (the
    // engine's tiled local lights, no shadow pages), a burning building's 1e5 cd or so: 10 lux
    // a hundred metres off, as a street's lamps, flickering. Without it a flame lit nothing,
    // the rubble beside it as dark as any.)
    const LIT = 64, lights = [];
    let t = 0, struck = false, done = false, gone = false, column = 0, surge = 0, glowed = 0, seed = 17;
    // A shade for a few of the dust's particles, 0.65..1.3 (a fixed sequence: the same strike
    // looks the same).
    const shade = () => { seed = (seed * 16807) % 2147483647; return 0.65 + 0.65 * (seed / 2147483647); };
    const place = () => {
        const s = Math.max(0, 1 - t / seconds) * dist;
        rock.setPosition(target[0] + dir[0] * s, target[1] + dir[1] * s + radius * 0.5, target[2] + dir[2] * s);
        rock.setScale(radius, radius, radius);
        // (Coming in, it lights the city too: its glow over the sheath of air burning about it, four
        // of its radii across (1.8e8 cd for 70 m, 50 lux two kilometres off), the shadows of the
        // towers swinging round as it falls.)
        flash.setPosition(target[0] + dir[0] * s, target[1] + dir[1] * s + radius * 0.5, target[2] + dir[2] * s);
        flash.intensity = 3000 * Math.PI * 16 * radius * radius;
    };
    place();
    return {
        get done() { return done; },
        get gone() { return gone; },
        get struck() { return struck; },
        /** Fires lit by its heat in what it wrecked: `n` scattered by area between its crater's
         *  rim (`r0`) and `r` from it, on the ground `ground(x, z)` gives, each catching 0.5-4 s
         *  after the strike. */
        ignite(r0, r, ground, n = 120) {
            for (let i = 0; i < n; i++) {
                const th = 6.2832 * shade(), d = Math.sqrt(r0 * r0 + (r * r - r0 * r0) * (shade() - 0.65) / 0.65);
                const x = target[0] + Math.cos(th) * d, z = target[2] + Math.sin(th) * d;
                const f = { x, z, y: ground(x, z) + 4 + 14 * (shade() - 0.65), at: 0.5 + 3.5 * (shade() - 0.65) / 0.65, k: 0.5 + (shade() - 0.65) / 0.65, fl: 0, sm: 0, light: null, ph: 6.2832 * shade() };
                if (lights.length < LIT) {
                    f.light = scene.createLight({ type: 'point', position: [x, f.y + 6, z], range: 220, intensity: 0, color: [1.0, 0.45, 0.12], castsShadow: false });
                    lights.push(f.light);
                }
                fires.push(f);
            }
        },
        update(dt) {
            if (gone) return;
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
            if (fire.visible) {
                const r = radius * 6 * Math.min(1, Math.sqrt(a / 0.4)) * Math.sqrt(k);
                fire.setPosition(target[0], target[1] + r * 0.35 + a * 40, target[2]);
                fire.setScale(r, r * 0.8, r);
                // (Luminance, cd/m^2: a daylit scene's exposure wants thousands to glow.)
                fire.setMaterial({ emissive: 1500 + 12000 * k * k, emissiveColor: [1.0, 0.3 + 0.3 * k, 0.06 + 0.06 * k] });
                fire.setShaderUniform('t', a);
                fire.setShaderUniform('heat', k);
                flash.setPosition(target[0], target[1] + r * 0.35 + a * 40, target[2]);
                flash.intensity = k > 0 ? (1500 + 12000 * k * k) * Math.PI * r * r : 0;
                flash.color = [1.0, 0.3 + 0.3 * k, 0.06 + 0.06 * k];
                // (Burnt out, its light goes with it: a point light that casts, left on at nothing,
                // redrew its shadow for every moving caster each frame, the whole rubble's.)
                if (k <= 0) { fire.visible = false; flash.visible = false; }
            }
            // The column: 360 particles over its first 3 s, fewest last, up out of the strike.
            const colWant = Math.round(360 * Math.min(1, Math.sqrt(a / 3)));
            // (In twos, each pair its own shade: a cloud's billows lit and in shadow, not one
            // flat smudge.)
            for (; column < colWant; column += 2) {
                const s = shade();
                dust.emit({ count: 2, position: [target[0], target[1] + radius, target[2]],
                            direction: [0, 1, 0], spread: 28, speed: 250, speedSpread: 90, tint: [s, s * 0.98, s * 0.95, 1] });
            }
            // The surge: 360 particles over its first second, out along the ground every way,
            // in sixteen arms (each a cone about its way out).
            const surgeWant = Math.round(360 * Math.min(1, a / 1.0));
            for (; surge < surgeWant; surge += 6) {
                const th = (surge / 6) * 2.39996;
                const dx = Math.cos(th), dz = Math.sin(th), s = shade();
                haze.emit({ count: 6, tint: [s, s * 0.98, s * 0.95, 1], position: [target[0] + dx * radius * 3, target[1] + radius * 0.6, target[2] + dz * radius * 3],
                            direction: [dx, 0.12, dz], spread: 18, speed: 420, speedSpread: 140, sizeScale: 0.7 });
            }
            const glowWant = Math.round(160 * Math.min(1, a / 1.2));
            if (glowWant > glowed) {
                glow.emit({ count: glowWant - glowed, position: [target[0], target[1] + radius, target[2]],
                            direction: [0, 1, 0], spread: 50, speed: 110, speedSpread: 50 });
                glowed = glowWant;
            }
            // The fires: each caught at its time, burning at its own strength, dying down over
            // the haze's last 20 s.
            const die = Math.max(0, Math.min(1, (80 - a) / 20));
            for (const f of fires) {
                if (a < f.at) continue;
                const grow = Math.min(1, (a - f.at) / 3) * die;
                if (f.light) f.light.intensity = 1.2e5 * f.k * grow * (0.8 + 0.12 * Math.sin(a * 11 + f.ph) + 0.08 * Math.sin(a * 23.7 + 2 * f.ph));
                f.fl += dt * 6 * f.k * grow;
                f.sm += dt * 0.6 * f.k * grow;
                if (f.fl >= 1) {
                    const n = Math.floor(f.fl); f.fl -= n;
                    flames.emit({ count: n, position: [f.x + (shade() - 0.975) * 10, f.y, f.z + (shade() - 0.975) * 10], direction: [0, 1, 0], spread: 25, speed: 9, speedSpread: 4, sizeScale: 0.6 + 0.6 * f.k });
                }
                if (f.sm >= 1) {
                    const n = Math.floor(f.sm); f.sm -= n;
                    const s = shade();
                    smoke.emit({ count: n, position: [f.x, f.y + 8, f.z], direction: [0, 1, 0], spread: 12, speed: 10, speedSpread: 4, tint: [s, s * 0.98, s * 0.95, 1], sizeScale: 0.6 + 0.6 * f.k });
                }
            }
            // (Done when the last of the dust has thinned away.)
            // (Done (another may come) when the column has thinned away; gone when the haze has.)
            if (a > 20) done = true;
            if (a > 80) gone = true;
        },
        destroy() { rock.destroy?.(); fire.destroy?.(); flash.destroy?.(); dust.destroy?.(); haze.destroy?.(); glow.destroy?.(); flames.destroy?.(); smoke.destroy?.(); for (const l of lights) l.destroy?.(); },
    };
}
