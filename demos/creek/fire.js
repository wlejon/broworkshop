// fire.js — the small fire on the gravel bar: its ring of stones, its sticks
// and coals, its flames (flame.bk), the sparks off it and the light it gives.
// It is lit by dark, and cold by day.
import { grid, hook, program, Rows } from "/app/build.js";
import { random, noise, smooth, landAt, HEARTH } from "/app/land.js";
import { stoneMesh } from "/app/stones.js";
import { wanderer } from "/app/wind.js";

const CANDELA = 640; // at its height; the night it lights is day.js's, not a real one's

/** The sticks: a unit long along +y, burnt and hot at the end that lies in the fire. */
function stickMesh(seed) {
    const s = seed * 5.3;
    return grid(10, 36, (u, v, o) => {
        const a = u * 2 * Math.PI, end = Math.min(1, Math.min(v, 1 - v) / 0.02), y = Math.min(1, Math.max(0, (v - 0.02) / 0.96));
        // Eaten thin where it has burnt.
        const r = end * 0.055 * (1 - 0.45 * smooth(0.55, 1, y)) * (1 + 0.22 * noise(Math.cos(a) * 1.5 + s, y * 7, Math.sin(a) * 1.5));
        o.p[0] = r * Math.cos(a) + 0.05 * noise(y * 2.2, s, 1.5); o.p[1] = y; o.p[2] = r * Math.sin(a) + 0.05 * noise(y * 2.2, s, 8.5);
        o.uv[0] = u; o.uv[1] = y * 2.2;
        o.c[0] = smooth(0.3, 0.6, y); o.c[1] = smooth(0.62, 0.95, y); o.c[2] = 0.35 * smooth(0.8, 1, y);
    });
}

/** The bed: ash at its rim, coals heaped in its heart. */
function bedMesh(groundAt) {
    return grid(72, 26, (u, v, o) => {
        const a = u * 2 * Math.PI, r = 0.3 * v, x = r * Math.cos(a), z = -r * Math.sin(a);
        const heart = smooth(0.24, 0.04, r), lump = Math.max(0, noise(x * 26, 3, z * 26)) + 0.5 * Math.max(0, noise(x * 55, 9, z * 55)), strewn = 0.018 * noise(x * 19, 5, z * 19) + 0.012 * noise(x * 47, 2, z * 47);
        o.p[0] = x; o.p[2] = z;
        o.p[1] = groundAt(HEARTH.x + x, HEARTH.z + z) - groundAt(HEARTH.x, HEARTH.z) + 0.034 * smooth(0.3, 0.16, r) - 0.018 + strewn + heart * (0.02 + 0.035 * lump);
        o.uv[0] = x * 4; o.uv[1] = z * 4;
        o.c[0] = 1; o.c[1] = heart; o.c[2] = 0.75 - 0.5 * heart;
    });
}

export async function createFire(scene, scans, field, water) {
    const rnd = random(515), { x, z } = HEARTH;
    const foot = [x, landAt(x, z) + 0.02, z];

    // The ring, sooty on its inner side for being so near.
    const stones = [new Rows(), new Rows()], around = 11;
    for (let i = 0; i < around; i++) {
        const a = (i + 0.25 * (rnd() - 0.5)) / around * 2 * Math.PI, size = 0.075 + 0.035 * rnd(), r = 0.37 + 0.03 * rnd();
        const sx = x + r * Math.cos(a), sz = z + r * Math.sin(a), l = 0.55 + 0.35 * rnd();
        stones[i % 2].add(rnd() * 6.283, (rnd() - 0.5) * 0.5, (rnd() - 0.5) * 0.5, size, sx, landAt(sx, sz) + 0.3 * size, sz, l, 0.96 * l, 0.92 * l, size);
    }
    for (const [k, rows] of stones.entries()) {
        const node = scene.createInstancedMesh({ name: `hearth ${k}`, mesh: stoneMesh(81 + k, 0.55, 40), capacity: rows.count, instances: rows.data });
        await hook(node, 'stone', { size: 0.45, fine: 0.5, moss_share: 0 }, { rock: scans.rock.matter, rock_relief: scans.rock.relief, moss: scans.moss.matter });
        node.hookStill = true;
    }

    const burns = { bark: scans.bark.matter, bark_relief: scans.bark.relief, field };
    const sticks = [new Rows(), new Rows(), new Rows()], count = 8;
    for (let i = 0; i < count; i++) {
        const a = (i + 0.5 * rnd()) / count * 2 * Math.PI, long = 0.3 + 0.13 * rnd(), tilt = 1.0 + 0.38 * rnd(), r = long * Math.sin(tilt) + 0.015;
        sticks[i % 3].add(Math.atan2(-Math.cos(a), -Math.sin(a)) + 0.35 * (rnd() - 0.5), tilt, 0, long, x + r * Math.cos(a), foot[1] + 0.005, z + r * Math.sin(a), 1, 1, 1, i);
    }
    const embers = [scene.createInstancedMesh({ name: 'coals', mesh: bedMesh(landAt), capacity: 1, instances: new Float32Array([1, 0, 0, foot[0], 0, 1, 0, foot[1], 0, 0, 1, foot[2], 1, 1, 1, 9]) })];
    for (const [k, rows] of sticks.entries()) embers.push(scene.createInstancedMesh({ name: `sticks ${k}`, mesh: stickMesh(k + 1), capacity: rows.count, instances: rows.data }));
    for (const node of embers) {
        await hook(node, 'ember', { t: 0, lit: 0 }, burns);
        node.hookStill = true;
    }

    const flames = scene.createMesh({ name: 'flames', mesh: 'box', color: [0, 0, 0, 0.5], castsShadow: false, position: [foot[0], foot[1] + 0.85, foot[2]], scale: [0.84, 1.7, 0.84] });
    flames.setShader(await program('fire', { foot, t: 0, lean: [0, 0], lit: 0, high: 1 }));
    flames.setShaderTexture('field', field);

    const p = [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]], motes = new Rows();
    for (let i = 1; i <= 64; i++) motes.add(0, 0, 0, 1, ...foot, ...foot, i <= 26 ? i * 1.37 : -i * 1.37);
    const sparks = scene.createInstancedMesh({
        name: 'sparks', capacity: motes.count, instances: motes.data, castsShadow: false,
        mesh: new Mesh({ positions: new Float32Array(p.flat()), normals: new Float32Array(p.flat()), uvs: new Float32Array(12), indices: new Uint32Array([0, 2, 4, 2, 1, 4, 1, 3, 4, 3, 0, 4, 2, 0, 5, 1, 2, 5, 3, 1, 5, 0, 3, 5]) }),
    });
    sparks.cullMargin = 4;
    await hook(sparks, 'spark', { lean: [0, 0], t: 0, since: 99, glow: 900 });

    const light = scene.createLight({ type: 'point', color: [1, 0.36, 0.08], intensity: 0, range: 40, radius: 0.16, castsShadow: true, position: [foot[0], foot[1] + 0.3, foot[2]] });

    const draw = wanderer(rnd, 1.3), flick = wanderer(rnd, 0.16), shiver = wanderer(rnd, 0.05);
    let since = 99, until = 3, t = 0, lean = [0, 0];
    const fire = {
        foot, light, flames,
        /** How far it is lit, 0 out to 1: day.js sets it. */
        lit: 0,
        /** Its light now, flickering about lit. */
        glow: 0,
        /** Called as a stick cracks, with how hard, 0 to 1. */
        onCrack: null,
        crack(hard) {
            since = 0;
            fire.onCrack?.(hard);
        },
        update(dt, breeze) {
            const { lit } = fire;
            flames.visible = sparks.visible = lit > 0.01;
            t += dt;
            since += dt;
            const high = 0.92 + 0.12 * draw(dt) + 0.05 * breeze.strength, flicker = 0.1 * flick(dt) + 0.04 * shiver(dt);
            fire.glow = lit * Math.max(0.3, high + flicker);
            light.intensity = CANDELA * fire.glow;
            for (const i of [0, 1]) lean[i] += (0.55 * breeze.strength * breeze.way[i] - lean[i]) * (1 - Math.exp(-dt / 0.5));
            for (const n of embers) { n.setShaderUniform('t', t); n.setShaderUniform('lit', lit); }
            for (const [k, v] of Object.entries({ t, lit, high, lean })) flames.setShaderUniform(k, v);
            for (const [k, v] of Object.entries({ fire_t: t, fire_lit: lit, fire_high: high, fire_lean: lean })) water.setShaderUniform(k, v);
            for (const [k, v] of Object.entries({ t, since, lean })) sparks.setShaderUniform(k, v);
            until -= dt;
            if (until > 0) return;
            until = 1.5 - 9 * Math.log(1 - rnd());
            if (lit > 0.5) fire.crack(0.3 + 0.7 * rnd());
        },
    };
    water.setShaderUniform('fire_foot', foot);
    return fire;
}
