// fire.js — the small fire on the gravel bar: its ring of stones, its sticks
// and coals, its flames (burn.js), the sparks off it and the light it gives.
// It is lit by dark, and cold by day unless one lights it; rain puts it out.
import { grid, hook, program, Rows } from "/lib/nature/build.js";
import { random, noise, smooth, landAt, HEARTH } from "/app/land.js";
import { stoneMesh } from "/lib/nature/stones.js";
import { createBurn } from "/app/burn.js";

const CANDELA = 640; // at its height; the night it lights is day.js's, not a real one's

/** s after the last of a shower that it is lit again. */
const DRIES = 40;
/** How high its smoke goes (m) before it is gone, and over how long (s) it smokes less once it is out. */
const SMOKE = 4.4, SMOULDERS = 34;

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

    const burn = await createBurn();
    const flames = scene.createMesh({ name: 'flames', mesh: 'box', color: [0, 0, 0, 0.5], castsShadow: false, position: [foot[0], foot[1] + 0.72, foot[2]], scale: [0.8, 1.44, 0.8] });
    flames.setShader(await program('fire', { foot, t: 0, lit: 0 }));
    for (const n of [flames, water]) n.setShaderTexture('gas', burn.texture);
    const plume = scene.createMesh({ name: 'smoke', mesh: 'box', color: [0, 0, 0, 0.5], castsShadow: false, position: [foot[0], foot[1] + SMOKE / 2, foot[2]], scale: [SMOKE, SMOKE, SMOKE] });
    await hook(plume, 'smoke', { foot, tall: SMOKE, t: 0, smoke: 0, steam: 0, glow: 0, lean: [0, 0], shape: [0.1, 0.17, 0.12], soot: 0, grey: 0 }, { field });
    plume.visible = false;

    const p = [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]], motes = new Rows();
    for (let i = 1; i <= 64; i++) motes.add(0, 0, 0, 1, ...foot, ...foot, i <= 26 ? i * 1.37 : -i * 1.37);
    const sparks = scene.createInstancedMesh({
        name: 'sparks', capacity: motes.count, instances: motes.data, castsShadow: false,
        mesh: new Mesh({ positions: new Float32Array(p.flat()), normals: new Float32Array(p.flat()), uvs: new Float32Array(12), indices: new Uint32Array([0, 2, 4, 2, 1, 4, 1, 3, 4, 3, 0, 4, 2, 0, 5, 1, 2, 5, 3, 1, 5, 0, 3, 5]) }),
    });
    sparks.cullMargin = 4;
    await hook(sparks, 'spark', { lean: [0, 0], t: 0, since: 99, glow: 900 });

    const light = scene.createLight({ type: 'point', color: [1, 0.43, 0.13], intensity: 0, range: 20, radius: 0.16, castsShadow: true, position: [foot[0], foot[1] + 0.3, foot[2]] });

    let since = 99, until = 3, t = 0, lean = [0, 0], shown = 0, dry = DRIES;
    const fire = {
        foot, light, flames, burn, plume,
        /** How far the hour would have it lit, 0 out to 1: day.js sets it. */
        dusk: 0,
        /** Whether one has asked for it lit (1) or out (0), till the hour would have it so; else null. */
        asked: null,
        /** How far the rain has put it out, 0 to 1: it is lit again a while after. */
        doused: 0,
        /** How far it is lit, 0 out to 1. */
        lit: 0,
        /** How hard it hisses under the rain, 0 to 1. */
        hiss: 0,
        /** How thick the smoke goes up from it, as it goes out and after, and the steam, 0 to 1. */
        smoke: 0, steam: 0,
        /** Light it, or put it out, whatever the hour. */
        kindle(on = (fire.asked ?? fire.lit) < 0.5) {
            shown = fire.lit;
            fire.asked = on ? 1 : 0;
            if (on) { dry = DRIES; if (fire.doused === 1) shown = 0; fire.doused = 0; }
        },
        /** Its light now, flickering about lit. */
        glow: 0,
        /** How hot the wind has blown its coals, 0 in a calm to 1. */
        heat: 0.5,
        /** Called as a stick cracks, with how hard, 0 to 1. */
        onCrack: null,
        crack(hard) {
            since = 0;
            fire.onCrack?.(hard);
        },
        update(dt, breeze, rain = 0) {
            if (fire.asked !== null) {
                shown += Math.max(-dt / 3, Math.min(dt / 3, fire.asked - shown));
                if (fire.asked === fire.dusk && shown === fire.asked) fire.asked = null;
            }
            // Rain puts it out in a quarter of a minute, hissing; somebody lights it again once it has been dry a while.
            dry = rain > 0.1 ? 0 : dry + dt;
            if (rain > 0.1) fire.doused = Math.min(1, fire.doused + dt * rain / 11);
            else if (dry > DRIES) fire.doused = Math.max(0, fire.doused - dt / 8);
            const was = fire.lit, lit = fire.lit = (fire.asked === null ? fire.dusk : shown) * (1 - smooth(0, 1, fire.doused));
            // As it goes out it smokes, and a while after; what rain falls on hot coals is steam.
            fire.smoke = Math.min(1, fire.smoke * Math.exp(-dt / SMOULDERS) + 1.5 * Math.max(0, was - lit));
            fire.steam += (fire.hiss - fire.steam) * (1 - Math.exp(-dt / (fire.hiss > fire.steam ? 1.5 : 5)));
            fire.hiss = Math.min(1, rain * 1.5) * smooth(0, 0.4, lit) * (0.4 + 0.6 * smooth(0, 0.5, fire.doused));
            flames.visible = sparks.visible = lit > 0.01;
            t += dt;
            since += dt;
            if (lit > 0.01) burn.step(dt, lit, breeze.way.map((w) => 0.9 * breeze.strength * w));
            // Half its light is the coals', which hold steady under the flames.
            fire.glow = lit * (0.5 + 0.5 * Math.min(1.8, burn.light));
            light.intensity = CANDELA * fire.glow;
            for (const i of [0, 1]) lean[i] += (0.55 * breeze.strength * breeze.way[i] - lean[i]) * (1 - Math.exp(-dt / 0.5));
            plume.visible = fire.smoke + fire.steam > 0.02;
            // (Where it rains the sky is closed.)
            if (plume.visible) for (const [k, v] of Object.entries({ t, smoke: fire.smoke, steam: fire.steam, glow: light.intensity, lean: lean.map((v) => 0.9 * v), grey: Math.min(1, 2 * rain) })) plume.setShaderUniform(k, v);
            for (const n of embers) { n.setShaderUniform('t', t); n.setShaderUniform('lit', lit); }
            for (const [k, v] of Object.entries({ t, lit })) flames.setShaderUniform(k, v);
            water.setShaderUniform('fire_lit', lit);
            for (const [k, v] of Object.entries({ t, since, lean })) sparks.setShaderUniform(k, v);
            // Coals take a few seconds to come up or die down.
            fire.heat += (Math.min(1, breeze.strength) - fire.heat) * (1 - Math.exp(-dt / 2.5));
            until -= dt * (0.5 + 1.8 * fire.heat);
            if (until > 0) return;
            until = 1.5 - 9 * Math.log(1 - rnd());
            if (lit > 0.5) fire.crack(0.3 + 0.7 * rnd());
        },
    };
    water.setShaderUniform('fire_foot', foot);
    return fire;
}
